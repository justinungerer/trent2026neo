'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {webkit, devices} = require('playwright');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'chimney-road', 'game.js'), 'utf8');
const baseline = process.env.ROOF_BASELINE && fs.readFileSync(process.env.ROOF_BASELINE, 'utf8');
const trace = `
window.firstTrace=()=>{
 beginRun();held.right=true;const frames=[];
 for(let i=0;i<600;i++){
  played+=.02;update(.02);
  if(i%100===99)frames.push(JSON.stringify({state,body,falls,cp,stood,objectives,gunfire,hostileShots}));
 }
 return frames;
};`;
const hooks = `
window.roofTest={
 snap:()=>({state,secondHalf,falls,played,jumpBonus,goal:GOAL,first:firstRoad.platforms,
  objectives:objectives.map(o=>({x:o.x,y:o.y,taken:!!o.taken})),
  roofs:PLATFORMS.slice(firstRoad.platforms).map(r=>({x:r.x,y:r.y,w:r.w,permanent:r.permanent,destroyed:r.destroyed})),
  player:{x:body.x,y:body.y},boxing:fight&&fight.state()?fight.state().mode:null}),
 midpoint:()=>{objectives.forEach(o=>o.taken=true);body.x=escapeMode?GUARD_X:SLEIGH_X;
  body.y=PLATFORMS[GOAL].y;checkBoarding()},
 fail:()=>{drop();drop();drop()},
 finish:()=>{objectives.forEach(o=>o.taken=true);body.x=escapeMode?GUARD_X:SLEIGH_X;body.y=PLATFORMS[GOAL].y;checkBoarding()},
 finishRound:()=>{fight.begin();let bout=fight.state();bout.enemy=6;bout.phase='guard';bout.timer=8;bout.guardSide=-1;
  fight.punch('right');fight.update(.3);fight.update(1.3)},
 finishFight:()=>{for(let round=0;round<2;round++)window.roofTest.finishRound()},
 render:()=>{render(.02);renderHud()},
 bomb:()=>{
  const weak=PLATFORMS.findIndex((r,i)=>i>=firstRoad.platforms&&!r.permanent);
  if(weak<0)throw Error('Missing weak connector');
  const target=PLATFORMS[weak];body.x=target.x+target.w/2;body.y=target.y;stood=weak;
  bombNext=played;updateBombing(0);
  const warning=fallingBomb&&fallingBomb.roof===target&&fallingBomb.due>played;
  played=fallingBomb.due;updateBombing(0);
  return {warning,destroyed:target.destroyed,permanent:PLATFORMS.slice(firstRoad.platforms).some(r=>r.permanent&&r.destroyed)};
 },
 route:(origin,mask)=>{
  const start=firstRoad.platforms;
  let weak=0;
  PLATFORMS.forEach((r,i)=>{if(i>=start&&!r.permanent)r.destroyed=mask===undefined||!!(mask&(1<<weak++))});
  const savedSleigh=SLEIGH_X,savedGuard=GUARD_X;
  SLEIGH_X=Infinity;GUARD_X=Infinity;
  const permanent=PLATFORMS.map((r,i)=>({r,i})).filter(p=>p.i>=start&&p.r.permanent);
  const markerRoofs=objectives.slice(firstRoad.objectives).map(o=>PLATFORMS.findIndex((r,i)=>i>=start&&r.permanent&&r.y===o.y&&o.x>=r.x&&o.x<=r.x+r.w));
  const initial=origin===undefined?start:markerRoofs[origin];
  if(initial<start)throw Error('Marker is not on a permanent roof');
  const reached=new Set([initial]),queue=[initial];let trials=0;
  for(let q=0;q<queue.length;q++){
   const source=PLATFORMS[queue[q]];
   const candidates=permanent.filter(p=>!reached.has(p.i)&&p.r.y-source.y>=-190&&p.r.y-source.y<=900&&
     Math.max(source.x-(p.r.x+p.r.w),p.r.x-(source.x+source.w),0)<270);
   for(const candidate of candidates)for(const variant of [0,1]){
    const target=candidate.r;trials++;state='play';falls=0;placeOn(queue[q]);hurt=999;gunfire=null;hostileShots=[];bombNext=Infinity;fallingBomb=null;
    let center=target.x+target.w/2;
    const overlap=target.y>source.y&&target.x<source.x+source.w&&target.x+target.w>source.x;
    const outward=variant?1:target.x+target.w>source.x+source.w?1:-1;
    body.x=overlap?(outward>0?source.x+source.w-18:source.x+18):clamp(center,source.x+18,source.x+source.w-18);
    body.y=source.y;body.ground=true;held.climb=false;let second=false,departed=false,capJump=false;
    if(!overlap)requestJump();
    for(let frame=0;frame<350;frame++){
     let aim=center;if(overlap&&body.y<source.y+18)aim=outward>0?source.x+source.w+30:source.x-30;
     const dx=aim-body.x-body.vx*.1;held.left=dx<-10;held.right=dx>10;
     if(!overlap&&!second&&!body.ground&&body.vy>-70){requestJump();second=true;}
     held.climb=!!body.climbing||!!nearChimney();
     if(body.ground&&body.y<source.y-10&&!capJump){held.climb=false;requestJump();second=false;capJump=true;}
     played+=.01;update(.01);
     if(!body.ground||stood!==queue[q])departed=true;
     if(departed&&body.ground&&stood!==queue[q]&&PLATFORMS[stood].permanent&&stood>=start){
      if(!reached.has(stood)){reached.add(stood);queue.push(stood)}break;
     }
     if(falls)break;
    }
   }
  }
  SLEIGH_X=savedSleigh;GUARD_X=savedGuard;
  const markers=objectives.slice(firstRoad.objectives).map(o=>[...reached].some(i=>PLATFORMS[i].y===o.y&&o.x>=PLATFORMS[i].x&&o.x<=PLATFORMS[i].x+PLATFORMS[i].w));
  return {goal:reached.has(GOAL),markers,reached:[...reached].map(i=>PLATFORMS[i].name),trials};
 }
};`;
const pacingHooks = `
window.roofPace = (second) => {
 const saved={blocks:ROOF_BLOCKS,lights:SEARCHLIGHTS,ice:ICE_PATCHES,wind:WIND_ZONES,smoke:smokeStacks,crate:crateBox};
 ROOF_BLOCKS=[];SEARCHLIGHTS=[];ICE_PATCHES=[];WIND_ZONES=[];smokeStacks=[];
 crateBox=()=>({x:-10000,y:-10000,w:0,h:0});
 try {
  beginRun();if(second){checkpointPlayed=0;beginContinuation()}
  ROOF_BLOCKS=[];SEARCHLIGHTS=[];ICE_PATCHES=[];WIND_ZONES=[];smokeStacks=[];
  let startTime=played;
  function snap(){
   return {body:{...body},cp,stood,played,falls,objectives:objectives.map(o=>!!o.taken),
    airJumps,airBuffer,coyote,jumpQueued,onCrate,climbIndex:PLATFORMS.indexOf(climbRoof),climbSide,
    tutorialReachedTop,tutorialAttempt,tutorialDoubleJumpHint,tutorialPassed,stepTime,stepDirection};
  }
  function restore(s){
   Object.assign(body,s.body);cp=s.cp;stood=s.stood;played=s.played;falls=s.falls;
   objectives.forEach((o,i)=>o.taken=s.objectives[i]);airJumps=s.airJumps;airBuffer=s.airBuffer;coyote=s.coyote;
   jumpQueued=s.jumpQueued;onCrate=s.onCrate;climbRoof=PLATFORMS[s.climbIndex]||null;climbSide=s.climbSide;
   tutorialReachedTop=s.tutorialReachedTop;tutorialAttempt=s.tutorialAttempt;
   tutorialDoubleJumpHint=s.tutorialDoubleJumpHint;tutorialPassed=s.tutorialPassed;
   stepTime=s.stepTime;stepDirection=s.stepDirection;held.left=held.right=held.climb=false;
   state='play';gunfire=null;hostileShots=[];fallingBomb=null;bombNext=Infinity;hurt=999;
  }
  function done(){return second ? state==='win'||state==='boxing' : secondHalf}
  function step(input,actions){
   held.left=input.left;held.right=input.right;held.climb=input.climb;
   if(input.jump)requestJump();
   actions.push([+held.left,+held.right,+held.climb,+!!input.jump]);
   hurt=999;gunfire=null;hostileShots=[];fallingBomb=null;bombNext=Infinity;played+=.02;update(.02);
  }
  function key(s){
   const r=PLATFORMS[s.stood],bucket=Math.max(0,Math.min(3,Math.floor((s.body.x-r.x)/r.w*4)));
   return s.stood+':'+bucket+':'+s.objectives.map(Number).join('');
  }
  const queue=[{s:snap(),actions:[]}],seen=new Set([key(queue[0].s)]);let attempts=0;const pointFailures=[];
  for(let q=0;q<queue.length&&q<350;q++){
   const node=queue[q],source=PLATFORMS[node.s.stood];
   const sameRoof=objectives.map((o,i)=>({o,i})).filter(v=>!node.s.objectives[v.i]&&Math.abs(v.o.y-source.y)<=40&&v.o.x>=source.x&&v.o.x<=source.x+source.w);
   const destinations=sameRoof.map(v=>({kind:'point',x:v.o.x})).concat(node.s.stood===GOAL?[{kind:'point',x:escapeMode?GUARD_X:SLEIGH_X}]:[]);
   PLATFORMS.forEach((target,i)=>{
    if(i===node.s.stood||target.destroyed||target.y-source.y < -190||target.y-source.y>900)return;
    if(Math.max(source.x-(target.x+target.w),target.x-(source.x+source.w),0)>245)return;
    destinations.push({kind:'roof',i});
   });
   for(const destination of destinations){
    restore(node.s);const actions=[];attempts++;
    const target=destination.kind==='roof'?PLATFORMS[destination.i]:null;
    const overlap=target&&target.y>source.y&&target.x<source.x+source.w&&target.x+target.w>source.x;
    const outward=target&&target.x+target.w>source.x+source.w?1:-1;
    let launch=target?overlap?(outward>0?source.x+source.w-18:source.x+18):
      clamp(target.x+target.w/2,source.x+18,source.x+source.w-18):destination.x;
    let jumping=false,doubled=false,departed=false,climbed=false;
    for(let frame=0;frame<420&&state==='play'&&!done();frame++){
     let input={left:false,right:false,climb:false,jump:false};
     if(destination.kind==='point'){
      const dx=launch-body.x-body.vx*.12;
      input.left=dx<-7;input.right=dx>7;
      const cap=nearChimney();
      if(body.climbing){input.climb=true;climbed=true}
      else if(climbed&&body.ground&&body.y<source.y-10&&!jumping){input.jump=true;jumping=true}
      else if(!climbed&&cap&&Math.abs(dx)>12&&((dx>0&&body.x<capX(cap)+22)||(dx<0&&body.x>capX(cap)+20))){input.climb=true;climbed=true}
      if(jumping&&!doubled&&!body.ground&&body.vy>-70){input.jump=true;doubled=true}
     } else if(!jumping){
      if(body.climbing){input.climb=true;climbed=true}
      else if(climbed&&body.ground&&body.y<source.y-10){jumping=true;input.jump=true}
      else {
       const dx=launch-body.x-body.vx*.10;
       input.left=dx<-7;input.right=dx>7;
       const cap=nearChimney();
       if(cap&&Math.abs(dx)>12&&((dx>0&&body.x<capX(cap)+22)||(dx<0&&body.x>capX(cap)+20))){input.climb=true;climbed=true}
       else if(Math.abs(dx)<9&&body.ground){
        if(overlap){input.left=outward<0;input.right=outward>0;jumping=true}
        else {input.jump=true;jumping=true}
       }
      }
     }
     if(jumping&&target){
      const aim=overlap&&body.y<source.y+18?(outward>0?source.x+source.w+30:source.x-30):target.x+target.w/2;
      const dx=aim-body.x-body.vx*.1;input.left=dx<-10;input.right=dx>10;
      if(!overlap&&!doubled&&!body.ground&&body.vy>-70){input.jump=true;doubled=true}
     }
     step(input,actions);
     if(!body.ground||stood!==node.s.stood)departed=true;
     if(done())break;
     if(falls!==node.s.falls||state!=='play')break;
     if(destination.kind==='point'&&node.s.objectives.some((taken,i)=>!taken&&objectives[i].taken))break;
     if(destination.kind==='roof'&&departed&&body.ground&&stood!==node.s.stood)break;
    }
    if(done()){
     const script=node.actions.concat(actions),seconds=script.length*.02;
     beginRun();if(second){checkpointPlayed=0;beginContinuation()}
     ROOF_BLOCKS=[];SEARCHLIGHTS=[];ICE_PATCHES=[];WIND_ZONES=[];smokeStacks=[];
     const replay=[];
     for(const input of script){
      step({left:!!input[0],right:!!input[1],climb:!!input[2],jump:!!input[3]},replay);
      if(done())break;
     }
     if(!done()||falls)throw Error('Continuous replay failed: '+JSON.stringify({second,state,falls,played,x:body.x,y:body.y}));
     return {ok:true,seconds:replay.length*.02,attempts,visited:queue.length};
    }
    if(destination.kind==='point'&&!node.s.objectives.some((taken,i)=>!taken&&objectives[i].taken))
     pointFailures.push({roof:source.name,start:node.s.body.x,x:body.x,y:body.y,state,falls,tutorialPassed,climbing:body.climbing});
    if(state!=='play'||falls!==node.s.falls)continue;
    if(destination.kind==='roof'&&(!departed||!body.ground||stood===node.s.stood))continue;
    if(destination.kind==='point'&&!node.s.objectives.some((taken,i)=>!taken&&objectives[i].taken))continue;
    const next=snap(),id=key(next);
    if(!seen.has(id)){seen.add(id);queue.push({s:next,actions:node.actions.concat(actions)})}
   }
  }
  const furthest=queue.reduce((a,b)=>a.s.body.x>b.s.body.x?a:b);
  return {ok:false,attempts,visited:queue.length,furthest:furthest.s.body.x,roof:PLATFORMS[furthest.s.stood].name,objectives:furthest.s.objectives,start:startTime,pointFailures,objectiveStates:[...new Set(queue.map(n=>n.s.objectives.map(Number).join('')))].map(bits=>({bits,furthest:Math.max(...queue.filter(n=>n.s.objectives.map(Number).join('')===bits).map(n=>n.s.body.x))})),reached:[...new Set(queue.map(n=>PLATFORMS[n.s.stood].name))],
   objectiveRoofs:objectives.map(o=>({x:o.x,y:o.y,roofs:queue.filter(n=>Math.abs(PLATFORMS[n.s.stood].y-o.y)<1&&o.x>=PLATFORMS[n.s.stood].x&&o.x<=PLATFORMS[n.s.stood].x+PLATFORMS[n.s.stood].w).map(n=>({name:PLATFORMS[n.s.stood].name,x:n.s.body.x,y:n.s.body.y}))}))};
 } finally {
  ROOF_BLOCKS=saved.blocks;SEARCHLIGHTS=saved.lights;ICE_PATCHES=saved.ice;
  WIND_ZONES=saved.wind;smokeStacks=saved.smoke;crateBox=saved.crate;
 }
};`;
function inject(code, extra) {return code.replace(/\}\)\(\);\s*$/, extra + '\n})();')}
(async()=>{
 const browser=await webkit.launch();
 try {
  const context=await browser.newContext({...devices['iPhone 13'],viewport:{width:844,height:390}});
  await context.addInitScript(()=>{window.requestAnimationFrame=()=>0;Object.defineProperty(window,'orientation',{value:0,writable:true,configurable:true});let seed=12345;Math.random=()=>{seed=seed*16807%2147483647;return (seed-1)/2147483646}});
  await context.route('http://localhost/**',route=>{
   const url=new URL(route.request().url()), pathname=url.pathname;
   const file=path.join(root,pathname.endsWith('/')?pathname+'index.html':pathname);
   if(pathname.endsWith('/chimney-road/game.js')){
    const old=baseline&&(route.request().headers().referer||'').includes('baseline=1');
    return route.fulfill({contentType:'application/javascript',body:inject(old?baseline:source,trace+(old?'':hooks+pacingHooks))});
   }
   if(/\.(mp3|mp4|wav|m4a)$/.test(pathname))return route.fulfill({status:204});
   return fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
  });
  for(const stage of ['the-eaves','above-the-lanterns','']){
   if(baseline){
    const old=await context.newPage(),updated=await context.newPage();
    await old.goto('http://localhost/chimney-road/?stage='+stage+'&practiceHalf=first&baseline=1');
    await updated.goto('http://localhost/chimney-road/?stage='+stage+'&practiceHalf=first');
    assert.deepEqual(await updated.evaluate(()=>firstTrace()),await old.evaluate(()=>firstTrace()));
    await old.close();await updated.close();
   }
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.setViewportSize({width:390,height:844});
   await page.goto('http://localhost/chimney-road/?stage='+stage+'&bonus=2&sequence=1&runId=test');
   await page.locator('#start').tap();
   await page.setViewportSize({width:844,height:390});
   await page.evaluate(()=>{window.orientation=90;dispatchEvent(new Event('orientationchange'))});
   await page.waitForFunction(()=>roofTest.snap().state==='play',null,{polling:50});
   await page.evaluate(()=>{window.events=0;addEventListener('chimney-road:complete',()=>events++);roofTest.midpoint()});
   let state=await page.evaluate(()=>roofTest.snap());
   assert.equal(state.secondHalf,true);assert.equal(state.falls,0);assert.equal(await page.evaluate(()=>events),0);
   assert.equal(state.jumpBonus,.08);
   if(process.env.ROOF_SCREENSHOT&&stage==='above-the-lanterns'){
    await page.evaluate(()=>roofTest.render());
    await page.screenshot({path:process.env.ROOF_SCREENSHOT});
   }
   assert.ok(state.objectives.slice(0,stage==='the-eaves'?1:stage==='above-the-lanterns'?2:0).every(o=>o.taken));
   await page.evaluate(()=>roofTest.fail());assert.equal((await page.evaluate(()=>roofTest.snap())).state,'lost');
   await page.locator('#retry-lose').tap();
   state=await page.evaluate(()=>roofTest.snap());assert.equal(state.secondHalf,true);assert.equal(state.falls,0);assert.equal(state.jumpBonus,.08);
   const route=await page.evaluate(()=>roofTest.route());
   console.log(stage||'escape',route);
   assert.equal(route.goal,true);assert.ok(route.markers.every(Boolean));
   if(stage==='above-the-lanterns')for(const origin of [0,1]){
    const reverse=await page.evaluate(value=>roofTest.route(value),origin);
    assert.equal(reverse.goal,true);assert.ok(reverse.markers.every(Boolean));
   }
   if(!stage)for(let mask=0;mask<32;mask++){
    const pattern=await page.evaluate(value=>roofTest.route(undefined,value),mask);
    assert.equal(pattern.goal,true,'unreachable collapse pattern '+mask);
   }
   await page.evaluate(()=>roofTest.fail());await page.locator('#retry-lose').tap();
   if(!stage)assert.deepEqual(await page.evaluate(()=>roofTest.bomb()),{warning:true,destroyed:true,permanent:false});
   await page.evaluate(()=>roofTest.finish());
   if(stage)assert.equal(await page.evaluate(()=>events),1);
   else assert.equal((await page.evaluate(()=>roofTest.snap())).state,'boxing');
   if(process.env.ROOF_PACE){
    for(const half of [false,true]){
     const result=await page.evaluate(value=>{const out=roofPace(value);delete out.script;return out},half);
     console.log('PACE',stage||'escape',half?'second':'first',JSON.stringify(result));
    }
   }
   assert.deepEqual(errors,[]);await page.close();
  }
  const menu=await context.newPage(),menuErrors=[];menu.on('pageerror',e=>menuErrors.push(e.message));
  await menu.setViewportSize({width:390,height:844});await menu.goto('http://localhost/');
  await menu.locator('#pin').fill(await menu.evaluate(()=>TEST_PIN));
  await menu.locator('#campaign-start').click();await menu.locator('#test-mode').click();
  const row=menu.locator('.chapter-menu-row').nth(10),savedPin=await menu.evaluate(()=>localStorage.getItem(PIN_KEY));
  for(let level=0;level<3;level++)for(const half of ['first','second']){
   await row.locator('.chapter-level').selectOption(String(level));await row.locator('.chapter-half').selectOption(half);
   await row.locator('.chapter-minigame').click();await menu.evaluate(()=>introDone());
   await menu.waitForFunction(value=>document.querySelector('#game').contentWindow.location.search.includes('practiceHalf='+value),half,{polling:50});
   const game=menu.frames().find(frame=>frame.url().includes('practiceHalf='+half));
   await game.locator('#start').tap();
   await menu.setViewportSize({width:844,height:390});await menu.evaluate(()=>{window.orientation=90;dispatchEvent(new Event('orientationchange'))});
   await game.waitForFunction(()=>roofTest.snap().state==='play',null,{polling:50});
   assert.equal((await game.evaluate(()=>roofTest.snap())).secondHalf,half==='second');
   await game.evaluate(value=>{
    if(value.half==='first')roofTest.midpoint();
    else {roofTest.finish();if(value.level===2)roofTest.finishFight();}
   },{half,level}).catch(async error=>{if(!await menu.getByRole('heading',{name:'Chapter menu'}).isVisible())throw error});
   await menu.getByRole('heading',{name:'Chapter menu'}).waitFor();
   assert.equal(await menu.evaluate(()=>localStorage.getItem(PIN_KEY)),savedPin);
   await menu.setViewportSize({width:390,height:844});await menu.evaluate(()=>{window.orientation=0;dispatchEvent(new Event('orientationchange'))});
  }
  await menu.evaluate(()=>{
   window.roofMessages=[];addEventListener('message',e=>{if(e.data&&e.data.type==='chimney-road:complete')roofMessages.push(e.data)});
   active={chapter:byId('chimney'),score:10,levels:TrentLevels.chimney,levelIndex:2,seen:new Set(),practice:false,returnToMenu:null};
   openMissionLevel(active,null);
  });
  await menu.frameLocator('#game').locator('#start').waitFor();
  const campaign=menu.frames().find(frame=>frame.url().includes('chimney-road/'));
  await campaign.locator('#start').tap();
  await menu.setViewportSize({width:844,height:390});await menu.evaluate(()=>{window.orientation=90;dispatchEvent(new Event('orientationchange'))});
  await campaign.waitForFunction(()=>roofTest.snap().state==='play',null,{polling:50});
  await campaign.evaluate(()=>{roofTest.midpoint();roofTest.finish();roofTest.finishRound()});
  assert.equal((await campaign.evaluate(()=>roofTest.snap())).boxing,'intro');
  assert.equal(await menu.evaluate(()=>roofMessages.length),0);
  await campaign.evaluate(()=>roofTest.finishRound()).catch(async error=>{if(!await menu.locator('.pin-code').isVisible())throw error});
  await menu.locator('.pin-code').waitFor();
  assert.equal(await menu.evaluate(()=>roofMessages.length),1);
  assert.equal(await menu.locator('.pin-code').textContent(),await menu.evaluate(()=>COMPLETION_PIN));
  assert.deepEqual(menuErrors,[]);await menu.close();
  await context.close();
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
