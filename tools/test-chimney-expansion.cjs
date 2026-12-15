const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {webkit}=require('playwright');
const root=path.resolve(__dirname,'..'),hook=String.raw`
window.testExpansion=()=>{
 beginRun();hurt=999;
 if(!crateBox().w||!snowball().r||!lanternBob().r||!ICE_PATCHES.length||!WIND_ZONES.length||!smokeList().length||
   !ROOF_BLOCKS.length||!SEARCHLIGHTS.length||!PLATFORMS.some(roof=>roof.cap)||!PLATFORMS.some(roof=>!roof.permanent))
  throw Error('Missing rooftop obstacle family');
 for(const zone of [...ICE_PATCHES,...WIND_ZONES])
   if(zone.x<zone.roof.x||zone.x+zone.w>zone.roof.x+zone.roof.w)throw Error('Terrain obstacle overhang');
 if(eaves)return {stage,unchangedWidth:WORLD_W};
 const scale=flags?2:4;
 if(WORLD_BOTTOM-WORLD_TOP!==1740*scale)throw Error('Wrong vertical size');
 for(const roof of expansion.authored)if(Math.abs(roof.y-(300+(roof.authoredY-300)*scale))>.01)throw Error('Roof not vertically repositioned');
 if(escapeMode&&WORLD_W!==12870)throw Error('Escape not 1.5 times horizontal length');
 for(const item of objectives)if(!PLATFORMS.some(r=>Math.abs(r.y-item.y)<1&&item.x>=r.x&&item.x<=r.x+r.w))throw Error('Marker not on roof');
 if(flags&&(!crateBox().w||!snowball().r||smokeList().length!==2||!lanternBob().r))throw Error('Level 2 missing obstacle families');
 const smoke=smokeList(),icicles=[firstIcicle(),secondIcicle()];
 if(smoke.length!==2||Math.abs(smoke[0].x-smoke[1].x)<400)throw Error('Smoke stacks are too close together');
 if(smoke.some(stack=>icicles.some(ice=>Math.abs(stack.x-ice.x)<80)))throw Error('A smoke stack overlaps an icicle');
 for(const stack of smoke){
  if(!PLATFORMS.some(roof=>roof.y===stack.y&&stack.x-20>=roof.x&&stack.x+20<=roof.x+roof.w))
   throw Error('A smoke stack does not fit on its roof');
 }
 if(escapeMode){
  const a=smokeStacks[0].roof;
  a.destroyed=true;
  const remaining=smokeList();
  a.destroyed=false;
  if(remaining.length!==1||remaining[0].x!==smoke[1].x)throw Error('Bombing one stack removed both');
 }
 if(flags&&(PLATFORMS.length!==expansion.authored.length+2||PLATFORMS.some(roof=>roof.permanent&&roof.w<250)))throw Error('Level 2 still contains narrow generated roofs');
 if(escapeMode){
  if(PLATFORMS.some(roof=>roof.permanent&&roof.w<230))throw Error('Level 3 still contains narrow permanent platforms');
  if(PLATFORMS.filter(roof=>!roof.permanent).length<8)throw Error('Level 3 needs bombable roof sections');
  for(const roof of PLATFORMS.filter(r=>!r.permanent)){
   body.x=roof.x+roof.w/2;body.y=roof.y;stood=PLATFORMS.indexOf(roof);
   played=bombNext;updateBombing(0);
   if(!fallingBomb)throw Error('Bomb did not target roof');
   played=fallingBomb.due;updateBombing(0);
   if(!roof.destroyed)throw Error('Weak roof did not collapse');
  }
  if(PLATFORMS.some(r=>r.permanent&&r.destroyed))throw Error('Bomb destroyed permanent route');
  for(const point of expansion.route)if(point.roof.destroyed)throw Error('Route broken after every weak roof destroyed');
 }
 return {stage:stage||'escape',width:WORLD_W,height:WORLD_BOTTOM-WORLD_TOP,platforms:PLATFORMS.length,route:expansion.route.length};
};
window.testTierAndTracer=()=>{
 beginRun();
 const terraces=PLATFORMS.filter(r=>r.name==='Upper terrace'||r.name==='Lower terrace');
 if(eaves?terraces.length<5||!terraces.some(r=>r.cap):terraces.length!==0)throw Error('Unexpected terrace and chimney layout');
 for(const a of PLATFORMS)for(const b of PLATFORMS)
   if(a!==b&&Math.abs(a.y-b.y)<.001&&Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.001)
     throw Error('Overlapping roof surfaces '+a.name+' / '+b.name);
 const roof=PLATFORMS[0];
 gunfire=null;hurt=999;
 hostileShots=[{x:roof.x+25,y:roof.y+25,vx:0,vy:-265,age:0}];
 updateGunfire(.2);
 if(hostileShots.length!==1||hostileShots[0].y>=roof.y)throw Error('Tracer did not penetrate roof');
 fireHostileShot({fired:0,light:{x:body.x,y:body.y+120,left:body.x-50,right:body.x+50}});
 if(Math.abs(Math.hypot(hostileShots[1].vx,hostileShots[1].vy)-265)>.01)throw Error('Tracer speed');
 {
   const gap=PLATFORMS.find(r=>r.section&&!r.permanent&&r.w>72&&PLATFORMS.some(other=>other.permanentRoute&&other.y===r.y&&Math.abs(other.x-r.x-r.w)<.001));
   if(!gap)throw Error('No hole between surviving roof sections');
   body.x=gap.x+gap.w/2;body.y=gap.y;body.vx=body.vy=0;body.ground=true;
   stood=PLATFORMS.indexOf(gap);played=bombNext;updateBombing(0);
   if(!fallingBomb||fallingBomb.roof!==gap)throw Error('Bomb did not target one section');
   played=fallingBomb.due;updateBombing(0);
   for(let i=0;i<5;i++)update(.02);
   if(!gap.destroyed||body.y<=gap.y||falls)throw Error('Bomb hole did not allow Trent to fall through');
 }
 return {terraces:terraces.length,tracerSpeed:265};
};
window.testSearchlightContact=()=>{
 beginRun();gunfire=null;hostileShots=[];shotSerial=0;
 const light=SEARCHLIGHTS[0];played=(8-light.phase%8)%8;light.spottedCycle=-1;
 body.x=light.x;body.y=light.labelY+78;body.vx=body.vy=0;body.ground=false;hurt=999;
 camX=body.x-200;camY=body.y-250;
 if(!inSearchlight(light))throw Error('Visible character not detected by beam');
 update(0);
 if(!gunfire||shotSerial!==1)throw Error('Touching searchlight did not fire immediately');
 played+=3;
 for(let i=0;i<50;i++){if(searchlightState(light).active)throw Error('Searchlight break shorter than five seconds');played+=.0999;}
 return {touchStartsFire:true,firstShotImmediate:true,fiveSecondBreak:true};
};
window.testPersistentGunfire=()=>{
 beginRun();gunfire=null;hostileShots=[];shotSerial=0;hurt=999;
 const light=SEARCHLIGHTS[0];light.spottedCycle=-1;body.x=light.x;body.y=light.labelY+78;camX=body.x-200;camY=body.y-250;
 startGunfire(light);const start=played;
 for(let second=0;second<=9;second++){played=start+second;updateGunfire(0);}
 if(shotSerial!==5||!gunfire)throw Error('Expected one immediate shot and a shot every two seconds');
 body.x=gunfire.screen.right+200;updateGunfire(0);
 if(gunfire||shotSerial!==5)throw Error('Soldiers kept firing after leaving screen');
 return {stage:stage||'escape',shotsWhileVisible:5,stopsOutside:true};
};
window.testPermanentRoutePhysics=()=>{
 if(!escapeMode)return;
 beginRun();PLATFORMS.forEach(r=>{if(!r.permanent)r.destroyed=true});bombNext=Infinity;
 const permanent=PLATFORMS.map((r,i)=>({r,i})).filter(p=>p.r.permanent),reached=new Set([0]),queue=[0];let trials=0;
 for(let q=0;q<queue.length;q++){
  const source=PLATFORMS[queue[q]];
  const candidates=permanent.filter(p=>!reached.has(p.i)&&p.r.y-source.y>=-190&&p.r.y-source.y<=900&&Math.max(source.x-(p.r.x+p.r.w),p.r.x-(source.x+source.w),0)<270)
    .sort((a,b)=>Math.abs(a.r.y-source.y)+Math.abs(a.r.x-source.x)-Math.abs(b.r.y-source.y)-Math.abs(b.r.x-source.x)).slice(0,24);
  for(const candidate of candidates){
   const target=candidate.r;
   for(const variant of [0,1]){
    trials++;state='play';falls=0;placeOn(queue[q]);hurt=999;gunfire=null;hostileShots=[];bombNext=Infinity;fallingBomb=null;
    let center=target.x+target.w/2;
    const downOverlap=target.y>source.y&&target.x<source.x+source.w&&target.x+target.w>source.x;
    const outward=variant?1:target.x+target.w>source.x+source.w?1:-1;
    body.x=downOverlap?(outward>0?source.x+source.w-18:source.x+18):clamp(center,source.x+18,source.x+source.w-18);body.y=source.y;body.ground=true;
    held.left=held.right=held.climb=false;if(!downOverlap)requestJump();let second=false,departed=false;
    for(let tick=0;tick<260;tick++){
     let aim=center;if(downOverlap&&body.y<source.y+18)aim=outward>0?source.x+source.w+30:source.x-30;
     const dx=aim-body.x-body.vx*.1;held.left=dx<-10;held.right=dx>10;
     if(!downOverlap&&!second&&!body.ground&&body.vy>-70){requestJump();second=true;}
     played+=.01;update(.01);
     if(state==='boxing'||secondHalf)return {reachablePermanent:reached.size,trials,goalReached:true};
     if(!body.ground||stood!==queue[q])departed=true;
     if(departed&&body.ground&&stood!==queue[q]&&PLATFORMS[stood].permanent){
      if(!reached.has(stood)){reached.add(stood);queue.push(stood);}
      if(stood===GOAL)return {reachablePermanent:reached.size,trials,goalReached:true};
      break;
     }
     if(falls)break;
    }
   }
  }
 }
 throw Error('No physical permanent-only route to goal '+JSON.stringify({reached:reached.size,trials,maxX:Math.max(...[...reached].map(i=>PLATFORMS[i].x)),goal:PLATFORMS[GOAL].x}));
};
window.testIncomingBoxingDamage=()=>{
 if(!escapeMode)return;
 const results=[];
 const combinations=[
  {attack:'left',loss:1},
  {attack:'right',loss:1},
  {attack:'straight',loss:1},
  {attack:'upper',loss:2},
  {attack:'left',dodge:1,loss:0},
  {attack:'right',dodge:-1,loss:0},
  {attack:'left',dodge:-1,loss:1},
  {attack:'upper',dodge:1,loss:0},
  {attack:'straight',block:true,loss:0},
  {attack:'right',block:true,loss:0},
  {attack:'upper',block:true,stamina:0,loss:0},
  {attack:'upper',dodge:1,stamina:0,loss:0}
 ];
 for(const sample of combinations){
  beginRun();if(!finalFightOnly)beginContinuation();body.x=GUARD_X;body.y=PLATFORMS[GOAL].y;checkBoarding();fight.begin();
  const bout=fight.state();
  bout.phase='tell';bout.attack=sample.attack;bout.timer=.12;
  if(sample.stamina===0)bout.stamina=0;
  if(sample.dodge)fight.dodge(sample.dodge);
  if(sample.block)bout.block=true;
  for(let i=0;i<8;i++)fight.update(.02);
  if(bout.max-bout.hp!==sample.loss)throw Error('Unexpected damage for '+JSON.stringify(sample));
  const badge=document.getElementById('box-player-hit');
  if(sample.loss&&(badge.hidden||badge.textContent!=='−'+sample.loss+' HP'))throw Error('Player damage feedback was not shown');
  if(!sample.loss&&!badge.hidden)throw Error('Damage feedback shown for a successful defense');
  const expectedBlur=sample.loss ? {straight:1,left:2,right:2,upper:3}[sample.attack] : 0;
  if(bout.hitVisionDuration!==expectedBlur)throw Error('Incorrect blur duration for '+JSON.stringify(sample));
  render(0);
  if(Boolean(canvas.style.filter)!==Boolean(expectedBlur))throw Error('Blur rendered without a hit or missing after impact');
  if(expectedBlur){
   bout.phase='stun';bout.timer=5;
   fight.update(bout.hitVision-.05);
   render(0);
   if(!canvas.style.filter)throw Error('Blur ended early');
   fight.update(.06);
   render(0);
   if(canvas.style.filter)throw Error('Blur persisted after the hit effect ended');
  }
  results.push(sample);
 }
 return {attackAndDefenseCases:results.length};
};
window.testBoxing=()=>{
 if(!escapeMode)return;
 beginRun();if(!finalFightOnly)beginContinuation();body.x=GUARD_X;body.y=PLATFORMS[GOAL].y;checkBoarding();
 if(state!=='boxing'||fight.state().mode!=='intro')throw Error('Guard contact did not start boxing intro');
 fight.begin();let bout=fight.state(),guardHp=bout.enemy;
 const tap=(button)=>document.getElementById(button).click();
 const step=(ticks)=>{for(let i=0;i<ticks;i++)fight.update(.02);};
 const heldGuard=()=>{bout.phase='guard';bout.timer=8;};
 heldGuard();
 tap('box-uppercut');step(12);
 if(bout.punch||bout.stars||bout.enemy!==guardHp)throw Error('Uppercut available before three clean hits');
 tap('box-punch-left');step(16);
 if(bout.enemy!==guardHp||!bout.cue.startsWith('He dodged'))throw Error('First covered punch was not dodged');
 tap('box-punch-left');step(16);
 if(bout.enemy!==guardHp||!bout.cue.startsWith('He dodged'))throw Error('Second covered punch was not dodged');
 tap('box-punch-right');step(19);
 if(bout.enemy!==guardHp-6||bout.punchStreak!==1)throw Error('Open right punch did not deal double damage');
 tap('box-punch-left');step(16);
 if(bout.punchStreak||bout.stars)throw Error('A missed punch did not reset the streak');
 tap('box-punch-right');step(19);
 bout.phase='tell';bout.attack='left';bout.timer=.02;step(2);
 if(bout.punchStreak||bout.stars||bout.hp!==bout.max-1)throw Error('An incoming hit did not reset the streak');
 heldGuard();
 tap('box-punch-right');step(19);
 const adaptedHp=bout.enemy;
 tap('box-punch-right');step(19);
 if(bout.enemy!==adaptedHp||bout.punchStreak||bout.sameSideHits!==3)throw Error('Fourth hit on a repeated side was not dodged');
 for(let hit=1;hit<=3;hit++){
  const rightOpen=document.getElementById('box-punch-right').classList.contains('open-side');
  tap(rightOpen?'box-punch-right':'box-punch-left');step(19);
  if(bout.stars!==Number(hit===3)||bout.punchStreak!==hit%3)throw Error('Uppercut charge did not match consecutive hit count '+hit);
 }
 const chargedHp=bout.enemy;
 tap('box-uppercut');step(12);
 if(bout.enemy!==chargedHp-18||bout.phase!=='stun'||bout.stars!==0||bout.timer!==3||bout.punchStreak)throw Error('Uppercut did not deal triple damage and stun');
 const trentHealth=bout.hp;
 step(12);
 for(let hit=1;hit<=4;hit++) { tap('box-punch-left');step(16); }
 if(bout.enemy!==chargedHp-34||bout.hp!==trentHealth||bout.phase!=='stun')throw Error('Repeated punches must land during the stun');
 while(bout.timer>.04)step(1);
 if(bout.phase!=='stun')throw Error('Stun ended before three seconds');
 step(3);
 if(bout.phase!=='guard'||bout.stunCooldown<2.95||bout.stunCooldown>3)throw Error('A three-second cooldown must start on waking');
 tap('box-punch-left');step(16);
 if(bout.enemy!==chargedHp-34||!bout.cue.startsWith('He dodged'))throw Error('Boss did not resume repeat-side dodges on waking');
 tap('box-punch-right');step(19);
 if(bout.enemy!==chargedHp-40||bout.lastImpact!=='right')throw Error('Adaptive guard did not leave the opposite side open');
 heldGuard();
 bout.stars=1;
 tap('box-uppercut');step(12);
 if(bout.enemy!==chargedHp-58||bout.phase==='stun'||bout.stunCooldown<=0)throw Error('Uppercut re-stunned the boss during cooldown');
 while(bout.stunCooldown>0)step(1);
 bout.stars=1;
 tap('box-uppercut');step(12);
 if(bout.phase!=='stun'||bout.timer!==3)throw Error('Uppercut did not stun after cooldown expired');
 let ticks=0,leftHits=0,rightHits=0,upperHits=0,previousHp=bout.enemy;
 while(fight.state().mode==='fight'&&ticks++<30000){
  bout=fight.state();
  if(bout.phase==='tell'&&bout.dodgeCool<=0&&bout.timer<.27)fight.dodge(bout.attack==='left'?1:-1);
  const dodgingTight=bout.phase==='tell'&&bout.timer<.46;
  if(!bout.punch&&bout.stamina>=17&&!dodgingTight){
   if(bout.stars&&bout.phase!=='stun'&&bout.dodgeTime===0)tap('box-uppercut');
   else if(bout.phase!=='tell'||bout.dodgeTime===0) {
    const rightOpen=document.getElementById('box-punch-right').classList.contains('open-side');
    tap(rightOpen?'box-punch-right':'box-punch-left');
   }
  }
  fight.update(.02);
  if(bout.enemy<previousHp){
   if(bout.lastImpact==='left')leftHits++;
   if(bout.lastImpact==='right')rightHits++;
   if(bout.lastImpact==='upper')upperHits++;
   previousHp=bout.enemy;
  }
 }
 if(!leftHits||!rightHits||!upperHits)throw Error('Missing a successful hit type');
 const seconds=fight.state().time;
 if(fight.state().enemy!==0||seconds<80||seconds>190)throw Error('Bout balance or counters failed '+JSON.stringify({seconds,mode:fight.state().mode,hp:fight.state().hp,enemy:fight.state().enemy}));
 fight.update(1.3);
 if(state!=='boxing'||fight.state().mode!=='intro'||fight.state().enemy!==guardHp||fight.state().hp!==fight.state().max||
    !document.getElementById('box-clock').textContent.includes('Round 2'))throw Error('Round two did not reset both fighters');
 fight.begin();
 for(let i=0;i<10000&&fight.state().mode==='fight';i++)fight.update(.02);
 if(fight.state().mode!=='lost')throw Error('Cannot lose round two');
 fight.begin();
 if(fight.state().enemy!==guardHp||fight.state().hp!==fight.state().max||
    !document.getElementById('box-clock').textContent.includes('Round 2'))throw Error('Round two retry did not retain the round');
 bout=fight.state();bout.enemy=6;bout.phase='guard';bout.timer=8;bout.guardSide=-1;
 tap('box-punch-right');step(19);fight.update(1.3);
 if(state!=='win'||!bossBeaten)throw Error('Defeating round two did not win');
 beginRun();if(!finalFightOnly)beginContinuation();body.x=GUARD_X;body.y=PLATFORMS[GOAL].y;checkBoarding();fight.begin();
 for(let i=0;i<10000&&fight.state().mode==='fight';i++)fight.update(.02);
 if(fight.state().mode!=='lost')throw Error('Cannot lose boss fight');
 fight.begin();if(fight.state().enemy!==guardHp||fight.state().hp!==fight.state().max||fight.state().time!==0||fight.state().stars||fight.state().punchStreak)throw Error('Retry is not a fresh continuous bout');
 document.getElementById('box-pause').click();const time=fight.state().time;fight.update(5);
 if(fight.state().time!==time)throw Error('Boxing pause failed');fight.begin();
 return {seconds,leftHits,rightHits,upperHits,continuous:true,fullRetry:true};
};
window.previewExpansion=()=>{
 beginRun();if(escapeMode){body.x=GUARD_X-190;body.y=PLATFORMS[GOAL].y;stood=GOAL;}
 else if(flags){body.x=objectives[0].x-200;body.y=objectives[0].y+200;}
 camSnap=true;render(.02);renderHud();
};
window.testTouchStep=(reset)=>{
 if(reset)beginRun();
 else for(let i=0;i<40;i++)update(.01);
 return body.x;
};
window.testTerrainHazards=()=>{
 const sample=(zone,time)=>{
  beginRun();hurt=999;gunfire=null;hostileShots=[];bombNext=Infinity;
  body.x=zone.x+zone.w/2;body.y=zone.y;body.vx=body.vy=0;body.ground=true;
  stood=PLATFORMS.indexOf(zone.roof);visualTime=time;held.right=true;update(.04);
  return body.vx;
 };
 const ice=sample(ICE_PATCHES[0],0);
 const clear=sample(WIND_ZONES[0],0);
 const gust=sample(WIND_ZONES[0],3);
 if(!(ice>0&&ice<clear&&gust<0))throw Error('Terrain did not affect movement '+[ice,clear,gust]);
 return {ice,clear,gust};
};
window.testWideRoofStart=()=>{
 if(eaves)return;
 beginRun();held.right=true;
 for(let i=0;i<90;i++){played+=.01;update(.01);}
 held.right=false;
 if(body.x<290||stood!==0||falls)throw Error('Trent cannot walk across the starting roof '+body.x);
 return {x:Math.round(body.x),clear:true};
};
window.testMarkerRoutePhysics=()=>{
 if(!flags)return;
 beginRun();PLATFORMS.forEach(r=>{if(!r.permanent)r.destroyed=true});bombNext=Infinity;
 const permanent=PLATFORMS.map((r,i)=>({r,i})).filter(p=>p.r.permanent),reached=new Set([0]),queue=[0];let trials=0;
 for(let q=0;q<queue.length;q++){
  const source=PLATFORMS[queue[q]];
  const candidates=permanent.filter(p=>!reached.has(p.i)&&p.r.y-source.y>=-190&&p.r.y-source.y<=900&&Math.max(source.x-(p.r.x+p.r.w),p.r.x-(source.x+source.w),0)<270)
    .sort((a,b)=>Math.abs(a.r.y-source.y)+Math.abs(a.r.x-source.x)-Math.abs(b.r.y-source.y)-Math.abs(b.r.x-source.x)).slice(0,24);
  for(const candidate of candidates){
   const target=candidate.r;
   for(const variant of [0,1]){
    trials++;state='play';falls=0;placeOn(queue[q]);hurt=999;gunfire=null;hostileShots=[];bombNext=Infinity;fallingBomb=null;
    let center=target.x+target.w/2;
    const downOverlap=target.y>source.y&&target.x<source.x+source.w&&target.x+target.w>source.x;
    const outward=variant?1:target.x+target.w>source.x+source.w?1:-1;
    body.x=downOverlap?(outward>0?source.x+source.w-18:source.x+18):clamp(center,source.x+18,source.x+source.w-18);body.y=source.y;body.ground=true;
    held.left=held.right=held.climb=false;if(!downOverlap)requestJump();let second=false,departed=false,capJump=false;
    for(let tick=0;tick<440;tick++){
     let aim=center;if(downOverlap&&body.y<source.y+18)aim=outward>0?source.x+source.w+30:source.x-30;
     const dx=aim-body.x-body.vx*.1;held.left=dx<-10;held.right=dx>10;
     if(!downOverlap&&!second&&!body.ground&&body.vy>-70){requestJump();second=true;}
     held.climb=!!body.climbing||!!nearChimney();if(body.ground&&body.y<source.y-10&&!capJump){held.climb=false;requestJump();second=false;capJump=true;}played+=.01;update(.01);
     if(state==='boxing')return {reachablePermanent:reached.size,trials,goalReached:true};
     if(!body.ground||stood!==queue[q])departed=true;
     if(departed&&body.ground&&stood!==queue[q]&&PLATFORMS[stood].permanent){
      if(!reached.has(stood)){reached.add(stood);queue.push(stood);}
      if(reached.has(GOAL)&&objectives.every(item=>[...reached].some(i=>Math.abs(PLATFORMS[i].y-item.y)<1&&item.x>=PLATFORMS[i].x&&item.x<=PLATFORMS[i].x+PLATFORMS[i].w)))return {reachablePermanent:reached.size,trials,goalAndMarkersReached:true};
      break;
     }
     if(falls)break;
    }
   }
  }
 }
 throw Error('No physical permanent-only route to goal '+JSON.stringify({reached:reached.size,trials,maxX:Math.max(...[...reached].map(i=>PLATFORMS[i].x)),goal:PLATFORMS[GOAL].x}));
};
window.testLanternGuide=()=>{
 beginRun();
 const label=ctx.fillText.bind(ctx),rotate=ctx.rotate.bind(ctx);
 let shown,angle,labelX;
 ctx.fillText=(text,...args)=>{if(text==='LANTERN'){shown=true;labelX=args[0];}return label(text,...args);};
 ctx.rotate=value=>{angle=value;return rotate(value);};
 const sample=()=>{shown=false;angle=0;drawObjectiveGuides();return {shown,angle};};
 try{
  if(!eaves){if(sample().shown)throw Error('Lantern guide appeared on another level');return;}
  if(!sample().shown||labelX!==VIEW_W/2)throw Error('Lantern guide missing from the middle at start');
  body.x=SLEIGH_X;body.y=PLATFORMS[GOAL].y;
  checkBoarding();if(state!=='boarding')throw Error('Missing lantern did not block takeoff');
  document.getElementById('close-boarding').click();
  if(body.x!==SLEIGH_X)throw Error('Lantern guide moved the player');
  camX=body.x-310;camY=body.y-230;
  const distant=sample();
  if(!distant.shown||Math.cos(distant.angle)>=0)throw Error('Lantern guide did not point back across the roofs');
  const lantern=objectives[0];
  camX=lantern.x-VIEW_W/2;camY=lantern.y-VIEW_H/2-100;
  const nearby=sample();
  if(!nearby.shown||Math.sin(nearby.angle)<.99)throw Error('Lantern guide did not point down to the visible lantern');
  body.x=lantern.x;body.y=lantern.y;body.ground=true;stood=lantern.roof;
  update(0);
  if(!lantern.taken||sample().shown)throw Error('Lantern guide did not clear after pickup');
  body.x=SLEIGH_X;body.y=PLATFORMS[GOAL].y;checkBoarding();
  if(state!=='play'||!secondHalf)throw Error('Lantern did not unlock the continuation');
  beginRun();
  if(lantern.taken||!sample().shown||labelX!==VIEW_W/2)throw Error('Retry did not restore the centered lantern guide');
  return true;
 }finally{ctx.fillText=label;ctx.rotate=rotate;}
};
window.testFlagGuides=()=>{
 if(!flags)return;
 beginRun();
 resize();
 const draw=ctx.fillText.bind(ctx);
 let labels=[];
 ctx.fillText=(label,x,y)=>{if(label.startsWith('FLAG'))labels.push([label,x,y]);return draw(label,x,y);};
 try{
  drawObjectiveGuides();
  if(labels.length!==2||labels[0][0]!=='FLAG 1'||labels[1][0]!=='FLAG 2'||labels[0][1]+labels[1][1]!==VIEW_W||labels.some(label=>label[2]!==VIEW_H-26))
   throw Error('Flag guides did not appear at the bottom center at start');
  const bounds=canvas.getBoundingClientRect();
  const controlBounds=['left','right','climb','jump'].map(id=>document.getElementById(id).getBoundingClientRect());
  for(const [,x,y] of labels){
   const left=bounds.left+view.ox+(x-57)*view.s;
   const right=bounds.left+view.ox+(x+57)*view.s;
   const top=bounds.top+view.oy+(y-50)*view.s;
   const bottom=bounds.top+view.oy+(y+14)*view.s;
   if(bottom>bounds.bottom||controlBounds.some(rect=>left<rect.right&&right>rect.left&&top<rect.bottom&&bottom>rect.top))
    throw Error('Flag guide overlap or clipping: '+JSON.stringify({left,right,top,bottom,bounds,controlBounds}));
  }
  const flag=objectives[0];body.x=flag.x;body.y=flag.y;body.ground=true;update(0);
  labels=[];drawObjectiveGuides();
  if(labels.length!==1||labels[0][0]!=='FLAG 2'||(labels[0][1]!==VIEW_W/2||labels[0][2]!==VIEW_H-26))throw Error('Flag guides did not update after pickup');
  return true;
 }finally{ctx.fillText=draw;}
};
window.testFallProtection=()=>{
 beginRun();
 body.y=WORLD_BOTTOM;body.ground=false;update(0);
 if(falls!==1||hurt!==3)throw Error('A missed roof did not activate three seconds of protection');
 for(let i=0;i<59;i++)update(0.05);
 const fireAtTrent=()=>{
  hostileShots=[{x:body.x,y:body.y-30,vx:0,vy:0,age:0}];
  updateGunfire(0);
 };
 fireAtTrent();
 if(!(hurt>0&&hurt<0.06)||falls!==1)throw Error('A bullet landed before three seconds elapsed');
 hostileShots=[];
 update(0.06);
 fireAtTrent();
 if(falls!==2||hurt!==3)throw Error('A hit after three seconds did not fall and renew protection');
 body.y=WORLD_BOTTOM;body.ground=false;update(0);
 if(levelParams.has('sequence')){
  if(state!=='lost')throw Error('The campaign did not show the retry screen');
  document.getElementById('retry-lose').click();
 }
 if(state!=='play'||falls!==0||hurt!==3)throw Error('Three falls did not grant protection on restart');
 return true;
};
window.boxAssetsReady=()=>!fight||fight.ready();window.previewBoss=()=>{beginRun();state="boxing";fight.start();fight.begin();render(.02)};window.refreshPreview=()=>render(.02);
`;
(async()=>{const browser=await webkit.launch();try{
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message)});
 await page.addInitScript(()=>window.requestAnimationFrame=()=>0);
 await page.route('http://localhost/**',route=>{
  const pathname=new URL(route.request().url()).pathname,file=path.join(root,pathname.endsWith('/')?pathname+'index.html':pathname);
  if(pathname.endsWith('/chimney-road/game.js'))return route.fulfill({contentType:'application/javascript',body:fs.readFileSync(file,'utf8').replace(/\}\)\(\);\s*$/,hook+'})();')});
  if(/\.(mp3|wav)$/.test(pathname))return route.fulfill({status:204});
  return fs.existsSync(file)?route.fulfill({path:file}):route.fulfill({status:404});
 });
 for(const stage of ['the-eaves','above-the-lanterns','']){
  await page.setViewportSize({width:390,height:844});
  await page.goto('http://localhost/chimney-road/?stage='+stage);
  await page.locator('#start').click();
  await page.setViewportSize({width:844,height:390});
  await page.locator('#start-sheet').waitFor({state:'hidden'});
  if(stage==='above-the-lanterns'){
   const start=await page.evaluate(()=>testTouchStep(true));
   await page.locator('#left').tap();
   const left=await page.evaluate(()=>testTouchStep());
   await page.locator('#right').tap();
   const right=await page.evaluate(()=>testTouchStep());
   assert.ok(left<start-10&&right>left+5,'quick on-screen taps must move Trent in either direction');
  }
  console.log('LANTERN GUIDE',await page.evaluate(()=>testLanternGuide()));
  console.log('FLAG GUIDES',await page.evaluate(()=>testFlagGuides()));
  console.log('FALL PROTECTION',await page.evaluate(()=>testFallProtection()));
  console.log('MAP',await page.evaluate(()=>testExpansion()));
  console.log('TIERS',await page.evaluate(()=>testTierAndTracer()));
  console.log('CONTACT',await page.evaluate(()=>testSearchlightContact()));
  console.log('FIRE',await page.evaluate(()=>testPersistentGunfire()));
  console.log('TERRAIN',await page.evaluate(()=>testTerrainHazards()));
  console.log('STARTING ROOF',await page.evaluate(()=>testWideRoofStart()));
  console.log('MARKER ROUTE',await page.evaluate(()=>testMarkerRoutePhysics()));
  console.log('ROUTE',await page.evaluate(()=>testPermanentRoutePhysics()));
  console.log('INCOMING',await page.evaluate(()=>testIncomingBoxingDamage()));
  console.log('BOSS',await page.evaluate(()=>testBoxing()));
 }
 await page.setViewportSize({width:320,height:568});
 await page.goto('http://localhost/chimney-road/?stage=above-the-lanterns&sequence=1');
 await page.locator('#start').click();
 await page.setViewportSize({width:568,height:320});
 await page.locator('#start-sheet').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>testFlagGuides()),true);
 assert.equal(await page.evaluate(()=>testFallProtection()),true);
 assert.deepEqual(errors,[]);
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
