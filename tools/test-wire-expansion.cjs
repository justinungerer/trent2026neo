'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {webkit,devices} = require('playwright');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'listening-wire','game.js'),'utf8');
const baseline=process.env.WIRE_BASELINE&&fs.readFileSync(process.env.WIRE_BASELINE,'utf8');
const trace=`
window.firstTrace=()=>{
 beginRun();key.forward=true;const frames=[];
 for(let i=0;i<600;i++){
  update(.02);
  if(i%100===99)frames.push(JSON.stringify({state,player,enemies,pickups,health,armor,ammo,dispatchesFound,hasCellKey,rudolphFreed}));
 }
 return frames;
};`;
const hooks=`
window.wireTest={
 snapshot:()=>({state,secondHalf,health,armor,ammo,played,dispatchesFound,dispatchesNeeded,hasCellKey,rudolphFreed,
  discovered:[...discovered],mapWidth:MAP_W,firstMapWidth,continuationWidth:LEVEL.width||firstMapWidth,exit:{x:EXIT_X,y:EXIT_Y},
  player:{x:player.x,y:player.y},follower:continuation&&continuation.follower,
  objectives:pickups.filter(p=>p.kind==='dispatch'||p.kind==='key'),
  shortcutOpen:LEVEL.shortcutOpen,unlocked:exitUnlocked(),shots:shots.length,enemies:enemies.map(e=>({x:e.x,y:e.y}))}),
 midpoint:()=>{discovered.add('1,1');health=1;ammo=0;dispatchesFound=dispatchesNeeded;hasCellKey=true;rudolphFreed=true;player.x=EXIT_X;player.y=EXIT_Y;enemies=[];update(0)},
 fail:()=>{health=1;hurt()},
 finish:()=>{enemies=[];dispatchesFound=dispatchesNeeded;hasCellKey=true;rudolphFreed=true;player.x=EXIT_X;player.y=EXIT_Y;
  if(secondHalf&&continuation.follower){continuation.follower.x=EXIT_X;continuation.follower.y=EXIT_Y;continuation.follower.trail=[]}update(0)},
 render:()=>render(),
 drive:(goal,activeGuards=false)=>{
  const sx=Math.floor(player.x),sy=Math.floor(player.y),tx=Math.floor(goal.x),ty=Math.floor(goal.y);
  const q=[[sx,sy]],seen=new Map([[sx+','+sy,null]]);
  for(let n=0;n<q.length;n++){
   const [x,y]=q[n];if(x===tx&&y===ty)break;
   for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const nx=x+dx,ny=y+dy,id=nx+','+ny;
    if(nx<0||ny<0||nx>=MAP_W||ny>=MAP_H||MAP[ny][nx]===1||seen.has(id))continue;
    seen.set(id,[x,y]);q.push([nx,ny]);
   }
  }
  const end=tx+','+ty;if(!seen.has(end))throw Error('unreachable '+end);
  const route=[];let cur=[tx,ty];
  while(cur){route.push(cur);cur=seen.get(cur[0]+','+cur[1])}route.reverse();
  const startingHalf=secondHalf;let time=0;
  for(const [x,y] of route){
   let count=0;
   while(state==='play'&&secondHalf===startingHalf&&Math.hypot(x+.5-player.x,y+.5-player.y)>.03&&count++<200){
    const dx=x+.5-player.x,dy=y+.5-player.y,d=Math.hypot(dx,dy),dt=Math.min(.04,d/2.55);
    aim(dx/d,dy/d);key.forward=true;
    if(activeGuards){hurtT=10;ammo=0}else enemies=[];
    update(dt);time+=dt;
    if(secondHalf&&continuation.follower&&solid(continuation.follower.x,continuation.follower.y,.10))throw Error('follower entered wall');
   }
   if(count>=200)throw Error('blocked '+x+','+y);
   if(state!=='play'||secondHalf!==startingHalf)break;
  }
  key.forward=false;
  return time;
 },
 objectiveList:()=>pickups.filter(p=>p.kind==='dispatch'||p.kind==='key').map(p=>({x:p.x,y:p.y,kind:p.kind,opensShortcut:p.opensShortcut})),
 cell:()=>LEVEL.cell,
 pauseToWait:()=>{key.forward=false;for(let i=0;i<120&&state==='play';i++){enemies=[];update(.05)}},
 shortcutTiles:()=>(LEVEL.shortcutTiles||[]).map(([y,x])=>MAP[y][x])
};`;
function inject(code,extra){const end=code.lastIndexOf('})();');assert.notEqual(end,-1);return code.slice(0,end)+extra+'\n'+code.slice(end)}
const mime={'.js':'application/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp','.png':'image/png'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 if(url.pathname==='/test-parent'){
  res.writeHead(200,{'Content-Type':'text/html'});
  res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><script>window.messages=[];addEventListener("message",e=>messages.push({origin:e.origin,data:e.data}))</script><iframe style="width:844px;height:390px;border:0" src="/listening-wire/?stage=the-listening-post&runId=test-run"></iframe>');return;
 }
 if(url.pathname==='/listening-wire/game.js'){
  const old=baseline&&(req.headers.referer||'').includes('baseline=1');
  res.writeHead(200,{'Content-Type':'application/javascript'});res.end(inject(old?baseline:source,trace+(old?'':hooks)));return;
 }
 const requested=path.resolve(root,'.'+decodeURIComponent(url.pathname));
 if(requested!==root&&!requested.startsWith(root+path.sep))return res.writeHead(403).end();
 const target=fs.existsSync(requested)&&fs.statSync(requested).isDirectory()?path.join(requested,'index.html'):requested;
 fs.readFile(target,(error,data)=>{if(error)return res.writeHead(404).end();res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream'});res.end(data)});
});
async function start(page){await page.locator('#start').tap();await page.evaluate(()=>{window.orientation=90;dispatchEvent(new Event('orientationchange'))});await page.waitForFunction(()=>wireTest.snapshot().state==='play',null,{polling:50})}
async function drive(page,point,activeGuards=false){return page.evaluate(value=>wireTest.drive(value.point,value.activeGuards),{point,activeGuards})}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await webkit.launch({headless:true});
 try{
  const context=await browser.newContext({...devices['iPhone 13'],viewport:{width:844,height:390}});
  await context.addInitScript(()=>{window.requestAnimationFrame=()=>0;Object.defineProperty(window,'orientation',{value:0,writable:true,configurable:true})});
  await context.route(/\.(mp3|mp4|wav|m4a)(\?.*)?$/,route=>route.fulfill({status:204}));
  const base=`http://127.0.0.1:${server.address().port}`;
  for(const stage of ['the-listening-post','','gatehouse-code']){
   if(baseline){
    const before=await context.newPage(),after=await context.newPage();
    await before.goto(`${base}/listening-wire/?stage=${stage}&practiceHalf=first&baseline=1`);
    await after.goto(`${base}/listening-wire/?stage=${stage}&practiceHalf=first`);
    assert.deepEqual(await after.evaluate(()=>firstTrace()),await before.evaluate(()=>firstTrace()));
    await before.close();await after.close();
   }
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.goto(`${base}/listening-wire/?stage=${stage}&lives=6&bonus=2&sequence=1&runId=test-run`);
   await start(page);
   await page.evaluate(()=>{window.events=0;addEventListener('listening-wire:complete',()=>events++);wireTest.midpoint()});
   let s=await page.evaluate(()=>wireTest.snapshot());
   assert.equal(s.secondHalf,true);assert.equal(s.health,7);assert.equal(s.ammo,6);
   assert.equal(s.discovered.includes('1,1'),true);
   assert.equal(await page.evaluate(()=>events),0);
   await page.locator('#map').tap();
   assert.equal(await page.locator('#maze-map').evaluate(el=>el.width),s.continuationWidth*24);
   await page.locator('#map-history').tap();
   assert.equal(await page.locator('#maze-map').evaluate(el=>el.width),s.firstMapWidth*24);
   await page.locator('#map-history').tap();await page.locator('#close-map').tap();
   await page.evaluate(()=>{wireTest.render();wireTest.fail()});
   assert.equal((await page.evaluate(()=>wireTest.snapshot())).state,'lose');
   await page.locator('#again').tap();
   s=await page.evaluate(()=>wireTest.snapshot());
   assert.equal(s.secondHalf,true);assert.equal(s.health,7);assert.equal(s.ammo,6);assert.equal(s.shots,0);
   assert.equal(s.discovered.includes('1,1'),true);
   await page.locator('#pause').tap();await page.locator('#give-up').tap();
   assert.equal((await page.evaluate(()=>wireTest.snapshot())).secondHalf,true);
   await page.evaluate(()=>wireTest.finish());
   assert.equal(await page.evaluate(()=>events),1);
   assert.deepEqual(errors,[]);
   await page.close();

   const bot=await context.newPage();
   await bot.goto(`${base}/listening-wire/?stage=${stage}`);
   await start(bot);
   let first=0,second=0;
   const firstObjectives=await bot.evaluate(()=>wireTest.objectiveList());
   for(const objective of firstObjectives)first+=await drive(bot,objective);
   if(stage==='gatehouse-code')first+=await drive(bot,await bot.evaluate(()=>wireTest.cell()));
   first+=await drive(bot,(await bot.evaluate(()=>wireTest.snapshot())).exit);
   let snap=await bot.evaluate(()=>wireTest.snapshot());
   assert.equal(snap.secondHalf,true,JSON.stringify(snap));
   const next=await bot.evaluate(()=>wireTest.objectiveList());
   if(stage==='')assert.deepEqual(await bot.evaluate(()=>wireTest.shortcutTiles()),[1]);
   for(const objective of next)second+=await drive(bot,objective);
   if(stage==='')assert.deepEqual(await bot.evaluate(()=>wireTest.shortcutTiles()),[0]);
   second+=await drive(bot,(await bot.evaluate(()=>wireTest.snapshot())).exit);
   await bot.evaluate(()=>wireTest.pauseToWait());
   snap=await bot.evaluate(()=>wireTest.snapshot());
   assert.equal(snap.state,'win',JSON.stringify(snap));
   console.log(`Corridor ${stage||'corridor-route'}: first ${first.toFixed(1)}s, second ${second.toFixed(1)}s, ratio ${(second/first).toFixed(2)} (movement bot, guards disabled).`);
   await bot.close();
  }
  const reverse=await context.newPage();
  await reverse.goto(`${base}/listening-wire/?practiceHalf=second`);
  await start(reverse);
  const startingGuards=(await reverse.evaluate(()=>wireTest.snapshot())).enemies;
  const reverseObjectives=await reverse.evaluate(()=>wireTest.objectiveList());
  for(const objective of reverseObjectives.reverse())await drive(reverse,objective,true);
  assert.equal((await reverse.evaluate(()=>wireTest.snapshot())).unlocked,true);
  assert.notDeepEqual((await reverse.evaluate(()=>wireTest.snapshot())).enemies,startingGuards);
  await drive(reverse,(await reverse.evaluate(()=>wireTest.snapshot())).exit,true);
  assert.equal((await reverse.evaluate(()=>wireTest.snapshot())).state,'win');
  await reverse.close();
  const parent=await context.newPage();await parent.goto(`${base}/test-parent`);
  const frame=parent.frame({url:/listening-wire/});await start(frame);await frame.evaluate(()=>wireTest.midpoint());
  assert.equal(await parent.evaluate(()=>messages.filter(m=>m.data.type==='listening-wire:complete').length),0);
  await frame.evaluate(()=>wireTest.finish());
  await parent.waitForFunction(()=>messages.some(m=>m.data.type==='listening-wire:complete'),null,{polling:50});
  const messages=await parent.evaluate(()=>messages.filter(m=>m.data.type==='listening-wire:complete'));
  assert.equal(messages.length,1);assert.equal(messages[0].origin,base);assert.equal(messages[0].data.runId,'test-run');
  await parent.close();
  const menu=await context.newPage(),menuErrors=[];menu.on('pageerror',error=>menuErrors.push(error.message));
  await menu.setViewportSize({width:390,height:844});await menu.goto(`${base}/`);
  await menu.locator('#pin').fill(await menu.evaluate(()=>TEST_PIN));await menu.locator('#campaign-start').click();await menu.locator('#test-mode').click();
  const row=menu.locator('.chapter-menu-row').nth(7),savedPin=await menu.evaluate(()=>localStorage.getItem(PIN_KEY));
  for(let level=0;level<3;level++)for(const half of ['first','second']){
   await row.locator('.chapter-level').selectOption(String(level));await row.locator('.chapter-half').selectOption(half);
   await row.locator('.chapter-minigame').click();await menu.evaluate(()=>introDone());
   await menu.waitForFunction(value=>document.querySelector('#game').contentWindow.location.search.includes('practiceHalf='+value),half,{polling:50});
   const game=menu.frames().find(frame=>frame.url().includes('practiceHalf='+half));await game.locator('#start').tap();
   await menu.setViewportSize({width:844,height:390});await menu.evaluate(()=>{window.orientation=90;dispatchEvent(new Event('orientationchange'))});
   await game.waitForFunction(()=>wireTest.snapshot().state==='play',null,{polling:50});
   assert.equal((await game.evaluate(()=>wireTest.snapshot())).secondHalf,half==='second');
   await game.evaluate(()=>wireTest.finish()).catch(async error=>{if(!await menu.getByRole('heading',{name:'Chapter menu'}).isVisible())throw error});
   await menu.getByRole('heading',{name:'Chapter menu'}).waitFor();
   assert.equal(await menu.evaluate(()=>localStorage.getItem(PIN_KEY)),savedPin);
   await menu.setViewportSize({width:390,height:844});await menu.evaluate(()=>{window.orientation=0;dispatchEvent(new Event('orientationchange'))});
  }
  assert.deepEqual(menuErrors,[]);await menu.close();await context.close();
  console.log('Corridor iPhone-sized WebKit continuation tests passed.');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
