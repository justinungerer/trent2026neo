'use strict';
const $=id=>document.getElementById(id);
const canvas=$('world'),g=canvas.getContext('2d'),H=540;
let W=960;
const params=new URLSearchParams(location.search);
const cell=params.get('stage')==='out-of-the-cell';
const dispatch=params.get('stage')==='the-last-dispatch';
const alternate=cell||dispatch;
const routeEnd=cell?6340:dispatch?8030:14100;
const firstWorldEnd=alternate?routeEnd+250:14300;
let worldEnd=firstWorldEnd;
const exitX=cell?185:dispatch?worldEnd/2:routeEnd;
const secretPackageX=2160;
const exitKeyX=routeEnd-195;
const dispatchBellX=1880;
const lowShotY=420,highShotY=334;
const playerSpeed=285;
const hitInvincibility=3,hitPoseTime=.35;
const chargerSpeed=140,chargerSight=480,chargerReach=32;
const dispatchBays=[
 {pages:[600,1430],diverterX:1650,ledgerX:1040,latchX:2250},
 {pages:[2800,3290],diverterX:3720,ledgerX:2990,latchX:4550},
 {pages:[5100,5630],diverterX:5980,ledgerX:5330,latchX:6880}
];
const dispatchRadioX=7440;
const dispatchAerials=[7700,6600];
const depotAerials=[9700];
let packageFound=false,exitKeyFound=false;
const maxAmmo=25;
const startingAmmo=params.get('weapon')==='locked'?0:params.get('charges')==='2'?6:12;
const damage=params.get('ribbon')==='plain'?1:2;
const reload=params.get('reload')==='slow'?.57:.27;
const art=Object.fromEntries(['elf-idle','elf-walk','elf-fire','elf-hurt','elf-die','guard-idle','guard-walk','guard-attack','guard-hurt'].map(name=>{const img=new Image();img.src='./art/animated/'+name+'.png';return [name,img]}));
const props=Object.fromEntries(['alarm-bell','depot-key','ammo-box','wood-crate','order-page','rail-switch','cipher-book','generator','signal-fuse','gift-parcel','radio-aerial','field-radio','padlock','mail-hatch','wrapped-guard','depot-wall','guard-types','buddy-painted-atlas','alternate-objectives','buddy-duck-atlas','sorting-shutters'].map(name=>{const img=new Image();img.src='./art/props/'+name+'.webp';return [name,img]}));
const stageScenery=new Image();
stageScenery.src=cell?'./art/intake-rooms.webp':dispatch?'./art/sorting-annex-aligned.webp':'./art/freight-depot.webp';
const rifleRate=1.25;
const firingRate=rifleRate*(dispatch?2:1);
const rifleFirstAimScale=.5625,rifleWindupScale=.75,rifleIntervalScale=2;
const alertedFire=3.5/1.3/firingRate*rifleIntervalScale,calmFire=5/1.3/firingRate*rifleIntervalScale;
const firstHurdles=(cell?[1350,3280,4880]:dispatch?[890,1940,2860,3500,4780,5850,7090]:[1180,3920,5880,8360]).map(x=>({x,half:24,clear:52}));
let hurdles=firstHurdles;
const bellY=188;
const wrapDuration=.7;
const ammoDropTime=.28;
const keys=new Set(),sticks={move:{id:null,x:0,y:0}};
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const snow=Array.from({length:80},(_,i)=>({x:(i*197.37)%W,y:(i*113.91)%H,size:0.6+i%3*.45,speed:14+i%4*11,depth:i%2?.28:.65}));
let endWall=worldEnd-36;
const firstCrates=alternate?[405,890,1510,2150,2670,3050,3850,4450,5050,5750,6150].filter(x=>x<routeEnd):[420,1000,1600,2300,3000,3500,4200,5000,5750,6300,7000,7800,8500,9200,9800,10400,11200,12200,13200,13800];
let crates=firstCrates;
let lowCover=[...crates.map(x=>({x,half:35})),...hurdles];
/* Half the old box density: every 500 px, then keep every third candidate. */
const firstSupplies=Array.from({length:Math.floor((routeEnd-450)/500)+1},(_,index)=>{
 let x=300+index*500;
 while(crates.some(box=>Math.abs(box-x)<72)||hurdles.some(box=>Math.abs(box.x-x)<72))x+=84;
 return x;
}).filter(x=>x<routeEnd-60)
 .filter((_,index,original)=>index%3===0&&index/3<Math.round(original.length/3));
let supplies=firstSupplies;
const parcels=[{x:1880,y:292,need:52,found:false},{x:4680,y:276,need:64,found:false},{x:7420,y:300,need:48,found:false},{x:11920,y:284,need:58,found:false}];
let state='intro',player,guards,shots,guardShots,particles,wraps,ammoDrops,relays,documents,gates,locks,terminal,elapsed,camera,ammo,shotsUsed,nextShot,transmit,finished,session,collectedSupplies,alarmNotice,fireQueued=false,spaceWasDown=false,jumpQueued=false,pendingFire=null;
let secondHalf=false,continuation=null,checkpointElapsed=0,checkpointShots=0;
const practiceHalf=params.get('practiceHalf');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const addAmmo=amount=>{ammo=Math.min(maxAmmo,ammo+amount);};
const origin=params.get('parentOrigin');
if(parent!==window&&origin){try{const u=new URL(origin);if(u.origin===origin&&(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))){
 window.addEventListener('message',e=>{if(e.source===parent&&e.origin===origin&&e.data?.type==='trent:init'&&e.data.version===1&&typeof e.data.runId==='string')session={origin,runId:e.data.runId}});
 parent.postMessage({type:'trent:ready',version:1,mission:'shelf-escape'},origin);
}}catch{}}
function clearInput(){
 keys.clear();fireQueued=false;spaceWasDown=false;jumpQueued=false;pendingFire=null;
 Object.assign(sticks.move,{id:null,x:0,y:0});$('move').querySelector('span').style.transform='';
}
const movePad=$('move'),moveStick=sticks.move;
function movePointer(e){
 if(moveStick.id!==e.pointerId)return;
 const r=movePad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
 const scale=Math.max(r.width*.36,Math.hypot(x,y));
 moveStick.x=x/scale;moveStick.y=y/scale;
 const travel=r.width*.28;
 movePad.querySelector('span').style.transform=`translate(${moveStick.x*travel}px,${moveStick.y*travel}px)`;
}
movePad.addEventListener('pointerdown',e=>{
 if(state!=='playing'||moveStick.id!==null)return;
 moveStick.id=e.pointerId;movePad.setPointerCapture(e.pointerId);movePointer(e);
});
movePad.addEventListener('pointermove',movePointer);
for(const type of ['pointerup','pointercancel','lostpointercapture'])movePad.addEventListener(type,e=>{
 if(moveStick.id!==e.pointerId)return;
 Object.assign(moveStick,{id:null,x:0,y:0});movePad.querySelector('span').style.transform='';
});
function queueFire(){if(state==='playing'&&ammo>0&&elapsed>=nextShot)fireQueued=true;}
$('fire').addEventListener('pointerdown',e=>{
 if(state!=='playing'||pendingFire!==null||ammo<=0||elapsed<nextShot)return;
 pendingFire=e.pointerId;$('fire').setPointerCapture(e.pointerId);
});
$('fire').addEventListener('pointerup',e=>{
 if(pendingFire!==e.pointerId)return;
 pendingFire=null;queueFire();
});
for(const type of ['pointercancel','lostpointercapture'])$('fire').addEventListener(type,e=>{
 if(pendingFire===e.pointerId)pendingFire=null;
});
$('fire').addEventListener('click',e=>{if(e.detail===0)queueFire();});
function queueJump(){if(state==='playing'&&(player.y<=0||(secondHalf&&player.onPlatform)))jumpQueued=true;}
$('jump').addEventListener('pointerdown',queueJump);
$('jump').addEventListener('click',e=>{if(e.detail===0)queueJump();});
function clearRiflePosition(x){
 const clear=position=>!lowCover.some(box=>Math.abs(position-box.x)<box.half+24);
 if(clear(x))return x;
 for(let offset=8;offset<=128;offset+=8){
  if(x-offset>=35&&clear(x-offset))return x-offset;
  if(x+offset<=worldEnd-30&&clear(x+offset))return x+offset;
 }
 return x;
}
function reset(){
 worldEnd=firstWorldEnd;endWall=worldEnd-36;hurdles=firstHurdles;crates=firstCrates;supplies=firstSupplies;
 lowCover=[...crates.map(x=>({x,half:35})),...hurdles];
 exitKeyFound=false;
 player={x:100,y:0,vy:0,hp:3,shield:0,face:1,fire:0,dying:0,moving:false,duckPose:0};
 const baseline=cell?3:dispatch?4:16;
 guards=Array.from({length:Math.ceil(baseline*1.5)},(_,index)=>{
  const laneX=450+index*(routeEnd-1050)/(Math.ceil(baseline*1.5)-1);
  const x=index%2?laneX:clearRiflePosition(laneX);
  return {x,home:x,hp:index%2?1:2,kind:index%2?'charger':'rifleman',dir:index%2?1:-1,stun:0,attack:0,cooldown:(1.8+index%3*.4)*(index%2?1:rifleFirstAimScale/firingRate)};
 });
 shots=[];guardShots=[];particles=[];wraps=[];ammoDrops=[];
 documents=[{x:1600,name:'transport orders',found:false,pages:[{x:1350,found:false},{x:2250,found:false}]},{x:4300,name:'switchyard key',found:false,routes:[3150,4850],route:0},{x:7000,name:'radio cipher',found:false,power:[7700,6600],step:0}];
 relays=[950,3500,6200].map(x=>({x,progress:0,done:false}));gates=[2600,5400,8100];locks=[10650,12650].map(x=>({x,done:false}));terminal={x:9000};elapsed=0;camera=0;ammo=startingAmmo;shotsUsed=0;nextShot=0;transmit=0;finished=false;collectedSupplies=new Set();alarmNotice=0;for(const parcel of parcels)parcel.found=false;clearInput();
 if(alternate){
  packageFound=false;
  documents=[{found:true,pages:[]},{found:true,routes:[]},{found:true,power:[]}];
  relays=[];gates=[];locks=[];terminal={x:-1000};
 }
 if(dispatch){
  documents=dispatchBays.map(({pages,diverterX,ledgerX})=>({
   pages:pages.map(x=>({x,found:false})),diverterX,ledgerX,diverted:false,alarmCleared:false,stamped:false
  }));
  locks=dispatchBays.map(bay=>({x:bay.latchX,done:false}));
  terminal={x:dispatchRadioX};
 }
 if(secondHalf)setupContinuation();
 updateHud();
}
function overlay(mode,title,brief,label){
 state=mode;clearInput();$('title').textContent=title;
 if(Array.isArray(brief))$('brief').innerHTML='<ul class="game-steps">'+brief.map(line=>'<li>'+line+'</li>').join('')+'</ul>';
 else $('brief').textContent=brief;
 $('equipment').textContent=`${startingAmmo} shots · ${reload===.27?'fast':'slow'} reload · ${damage===2?'enchanted':'plain'} ribbon`;
 $('action').textContent=label;$('sheet').hidden=false;
 const restart=$('restart-sequence');if(restart)restart.hidden=mode!=='paused'&&mode!=='lost';
}
function start(){
 if(state==='intro'||state==='won'){secondHalf=practiceHalf==='second';checkpointElapsed=0;checkpointShots=0;reset()}
 else if(state==='lost')reset();
 state='playing';$('sheet').hidden=true;clearInput()
}
$('action').onclick=()=>{if(state==='won'&&session){if(!finished){finished=true;parent.postMessage({type:'trent:complete',version:1,mission:'shelf-escape',runId:session.runId,seconds:Math.round(elapsed),chargesUsed:shotsUsed},session.origin)}}else start()};
function pause(){if(state==='playing')overlay('paused','HOLD POSITION','Buddy calls this a tactical pause. The depot can wait.','Resume mission')}
$('pause').onclick=pause;
window.addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('keydown',e=>{const key=e.key.toLowerCase();if([' ','arrowleft','arrowright','arrowup','arrowdown','w','a','s','d'].includes(key)){if(state==='playing')e.preventDefault();keys.add(key)}if(key==='escape'&&!e.repeat){if(state==='paused')start();else pause()}});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
function burst(x,y,color,n=12){for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,v=30+Math.random()*110;particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.35+Math.random()*.35,color})}}
function lockReady(index){return dispatch?documents[index].stamped:transmit===4}
function exitTarget(title,hint){
 return exitKeyFound?{x:exitX,title,hint}:{x:exitKeyX,title:'Find the exit key',hint:'EXIT KEY'};
}
function dispatchTarget(){
 const bay=locks.findIndex(lock=>!lock.done);
 if(bay<0){
  if(transmit<dispatchAerials.length)return {
   x:dispatchAerials[transmit],title:'Connect the radio aerial',hint:`AERIAL ${transmit+1}/${dispatchAerials.length}`
  };
  if(transmit<4)return {x:terminal.x,title:'Radio the recovered camp route',hint:'FIELD RADIO'};
  return exitTarget('Reach the Allied drop box','DROP BOX');
 }
 const doc=documents[bay];
 const page=doc.pages.find(item=>!item.found);
 if(page)return {x:page.x,title:'Collect the route papers',hint:'ROUTE PAPERS'};
 if(!doc.diverted)return {x:doc.diverterX,title:'Set the mail diverter',hint:'MAIL DIVERTER'};
 if(!doc.alarmCleared)return {x:dispatchBellX,title:'Return to the first alarm bell and jump to silence it',hint:'ALARM RELAY'};
 if(!doc.stamped)return {x:doc.ledgerX,title:'Return to the ledger to stamp the route papers',hint:'ROUTE LEDGER'};
 return {x:locks[bay].x-120,title:'Shoot the shutter latch',hint:'SHUTTER LATCH',action:'shoot'};
}
function missionTarget(){
 if(secondHalf)return continuationTarget();
 if(dispatch)return dispatchTarget();
 if(cell){
  if(!packageFound)return {x:secretPackageX,title:'The secret package is hidden in the workshop',hideMarker:true};
  return exitKeyFound?exitTarget('Return to the exit at the start','EXIT')
   :{x:exitKeyX,title:'Find the exit key at the far end',hint:'EXIT KEY'};
 }
 const count=relays.filter(r=>r.done).length,doc=documents[count];
 if(count===0&&!doc.found){const page=doc.pages.find(p=>!p.found);return {x:page.x,title:'Collect the transport orders',hint:`ORDER PAGES ${doc.pages.filter(p=>p.found).length}/${doc.pages.length}`}}
 if(count===1&&doc.found&&doc.route<doc.routes.length)return {x:doc.routes[doc.route],title:'Set the rail switches',hint:`SWITCH ${doc.route+1}/${doc.routes.length}`};
 if(count===2&&doc.found&&doc.step<doc.power.length)return {x:doc.power[doc.step],title:doc.step?'Install the signal fuse':'Start the generator',hint:doc.step?'SIGNAL FUSE':'GENERATOR'};
 if(count<3)return doc.found?{x:relays[count].x,title:'Jump to the alarm relay',hint:'ALARM RELAY'}:{x:doc.x,title:`Find the ${doc.name}`,hint:doc.name.toUpperCase()};
 if(transmit<depotAerials.length)return {x:depotAerials[transmit],title:'Connect the radio aerial',hint:'AERIAL'};
 if(transmit<4)return {x:terminal.x,title:'Send the transport orders',hint:'RADIO'};
 const lock=locks.find(l=>!l.done);if(lock)return {x:lock.x-120,title:'Free the mail train',hint:`SHOOT LOCK ${locks.filter(l=>l.done).length+1}/${locks.length}`,action:'shoot'};
 return exitTarget('Reach the mail hatch','MAIL HATCH');
}
function updateHud(){
 const count=relays.filter(r=>r.done).length,target=missionTarget();
 $('objective').textContent=target.title;
 $('progress').textContent=secondHalf?continuation.progress:dispatch?`Sorting bays ${locks.filter(lock=>lock.done).length} / ${dispatchBays.length} · Papers ${documents.reduce((total,doc)=>total+doc.pages.filter(page=>page.found).length,0)} / 6`
  :cell?(exitKeyFound?'Exit unlocked':packageFound?'Secret package recovered':'Find the secret package')
  :alarmNotice>0?'ALARM · REINFORCEMENT INBOUND':count<3?`${['Freight yard','Switchyard','Signal yard'][count]} · ${count} / 3 relays`:transmit<depotAerials.length?'Find the radio aerial' :transmit<4?'Return to the radio':locks.some(l=>!l.done)?`${locks.filter(l=>l.done).length} / ${locks.length} locks`:exitKeyFound?'Exit is open':'Find the exit key';
 $('health').textContent='♥'.repeat(player.hp)+'♡'.repeat(3-player.hp);
 $('ammo').textContent=ammo+' SHOTS';
 $('hint').hidden=Boolean(target.hideMarker);
 if(!target.hideMarker)$('hint').innerHTML=`${target.x<player.x?'‹':'›'} ${target.hint} <span>${target.x<player.x?'‹':'›'}</span>`;
}
function tryEscape(title,copy){
 if(!exitKeyFound&&Math.abs(player.x-exitKeyX)<32){
  exitKeyFound=true;
  interact(exitKeyX,376,'#f9d487',18);
 }
 const reachedExit=alternate?Math.abs(player.x-exitX)<32:player.x>=exitX-4;
 if(!exitKeyFound||!reachedExit)return false;
 if(!secondHalf&&practiceHalf!=='first'){
  checkpointElapsed=elapsed;checkpointShots=shotsUsed;secondHalf=true;reset();
  return true;
 }
 overlay('won',title,copy,session?'Continue the story':'Play again');
 return true;
}
function setupContinuation(){
 worldEnd=cell?6400:dispatch?8600:9200;endWall=worldEnd-36;
 hurdles=(cell?[1550,2450,3850,5150]:dispatch?[2950,3950,5050,6150,7250]:[1800,3200,4500,5900,7400]).map(x=>({x,half:24,clear:52}));
 crates=(cell?[720,1750,2450,3000,3650,4450,5350]:dispatch?[2750,3850,4900,5950,7050,7650]:[1700,2600,3500,4700,5600,6600,7700]).slice();
 lowCover=[...crates.map(x=>({x,half:35})),...hurdles];
 supplies=cell?[700,1900,3100,4300,5300]:dispatch?[2600,3850,4950,6050,7150]:[1600,2900,4100,5400,6700,7900];
 relays=[];gates=[];locks=[];terminal={x:-1000};
 packageFound=cell;exitKeyFound=true;
 const rifle=x=>({x,home:x,hp:2,kind:'rifleman',dir:-1,stun:0,attack:0,cooldown:1.3,highOnly:cell&&x===1150});
 const charger=x=>({x,home:x,hp:1,kind:'charger',dir:-1,stun:0,attack:0,cooldown:1.1});
 if(cell)guards=[rifle(1150),charger(1950),rifle(2750),charger(3550),rifle(4350),charger(5050),rifle(5450)];
 else if(dispatch)guards=[rifle(2950),charger(3750),rifle(4450),charger(5250),rifle(5850),charger(6550),rifle(7150),charger(7650)];
 else guards=[rifle(2150),charger(2900),rifle(3650),charger(4400),rifle(5200),charger(5950),rifle(6700),charger(7450),rifle(8200)];
 continuation={
  time:0,progress:'CHECKPOINT',exit:dispatch?2200:185,
  key:cell?5700:dispatch?7950:null,keyFound:false,
  packageFound:false,orders:[false,false],bell:false,shortcut:false,returnSpawned:false,
  platform:!cell&&!dispatch?{left:1100,right:6900,height:110}:null,
  shutters:dispatch?[3400,4550,5700,6850].map((x,i)=>({x,offset:i*.9})):[],
  parcels:(cell?[{x:1550,y:285},{x:3850,y:285},{x:5150,y:285}]:dispatch?[{x:3950,y:285},{x:5050,y:285},{x:7250,y:285}]:[{x:3100,y:265},{x:4700,y:265},{x:6100,y:265},{x:7400,y:285}]).map(p=>({...p,found:false})),
  highShot:cell
 };
 player.x=dispatch?2200:185;camera=Math.max(0,player.x-W*.32);
 elapsed=checkpointElapsed;shotsUsed=checkpointShots;
}
function continuationTarget(){
 if(cell){
  if(!continuation.packageFound)return {x:3000,title:'Find the new workshop package',hint:'PACKAGE'};
  if(!continuation.keyFound)return {x:continuation.key,title:'Find the new exit key',hint:'EXIT KEY'};
  return {x:continuation.exit,title:'Return to the workshop exit',hint:'EXIT'};
 }
 if(dispatch){
  if(!continuation.keyFound)return {x:continuation.key,title:'Cross the shutters and find the key',hint:'EXIT KEY'};
  return {x:continuation.exit,title:'Return through the shutters to the central exit',hint:'EXIT'};
 }
 if(!continuation.orders[0])return {x:2400,title:'Collect the covered-route order',hint:'LOW ORDER'};
 if(!continuation.orders[1])return {x:6500,title:'Collect the upper-route order',hint:'UPPER ORDER'};
 if(!continuation.bell)return {x:1000,title:'Jump to the return alarm bell',hint:'ALARM RELAY'};
 return {x:continuation.exit,title:'Return to the depot exit',hint:'EXIT'};
}
function shutterPhase(shutter){
 const cycle=dispatch&&continuation&&continuation.bell?5.2:6;
 const openEnd=dispatch&&continuation&&continuation.bell?3.6:2.8;
 const warnEnd=dispatch&&continuation&&continuation.bell?4.4:4.2;
 const t=(continuation.time+shutter.offset)%cycle;
 return t<openEnd?'open':t<warnEnd?'warning':'closed';
}
function updateContinuation(dt){
 continuation.time+=dt;
 if(cell){
  if(!continuation.packageFound&&Math.abs(player.x-3000)<38&&player.y>=48){
   continuation.packageFound=true;interact(3000,320,'#f9d487',18);
   if(window.TrentSfx)window.TrentSfx.play('paper');
  }
 }else if(dispatch){
  if(!continuation.bell&&Math.abs(player.x-4150)<36&&player.y>=108){
   continuation.bell=true;interact(4150,bellY,'#8feafa',24);
   if(window.TrentSfx)window.TrentSfx.play('bell');
   guards.push({x:5250,home:5250,hp:1,kind:'charger',dir:-1,stun:0,attack:0,cooldown:.9});
  }
 }else{
  if(!continuation.orders[0]&&Math.abs(player.x-2400)<38&&player.y<60){
   continuation.orders[0]=true;interact(2400,370,'#f9d487',18);
   if(window.TrentSfx)window.TrentSfx.play('paper');
  }
  if(!continuation.orders[1]&&Math.abs(player.x-6500)<38&&player.y>=90){
   continuation.orders[1]=true;interact(6500,280,'#f9d487',18);
   if(window.TrentSfx)window.TrentSfx.play('paper');
  }
  if(continuation.orders.every(Boolean)&&!continuation.shortcut&&Math.abs(player.x-6800)<55
   &&(sticks.move.y>.5||keys.has('s')||keys.has('arrowdown'))){
   continuation.shortcut=true;player.x=1450;player.y=0;player.vy=0;player.onPlatform=false;camera=Math.max(0,player.x-W*.32);
   interact(player.x,390,'#8feafa',18);
  }
  if(continuation.orders.every(Boolean)&&!continuation.bell&&Math.abs(player.x-1000)<34&&player.y>=108){
   continuation.bell=true;interact(1000,bellY,'#8feafa',24);
   if(window.TrentSfx)window.TrentSfx.play('bell');
  }
 }
 if(continuation.key!==null&&!continuation.keyFound&&(!cell||continuation.packageFound)&&Math.abs(player.x-continuation.key)<32){
  continuation.keyFound=true;interact(continuation.key,376,'#f9d487',18);
  if(window.TrentSfx)window.TrentSfx.play('paper');
  if(!continuation.returnSpawned&&(cell||dispatch)){
   continuation.returnSpawned=true;
   const xA=cell?3600:5400,xB=cell?2100:4100;
   guards.push({x:xA,home:xA,hp:1,kind:'charger',dir:1,stun:0,attack:0,cooldown:.9},
    {x:xB,home:xB,hp:2,kind:'rifleman',dir:1,stun:0,attack:0,cooldown:1.1});
  }
 }
 if(continuation.parcels)for(const parcel of continuation.parcels){
  if(!parcel.found&&Math.abs(player.x-parcel.x)<36&&player.y>=45){
   parcel.found=true;if(player.hp<3)player.hp++;else addAmmo(2);
   interact(parcel.x,parcel.y,'#f9d487',14);
   if(window.TrentSfx)window.TrentSfx.play('life');
  }
 }
 const ready=cell?continuation.packageFound&&continuation.keyFound:dispatch?continuation.keyFound:continuation.bell;
 continuation.progress=cell?(continuation.keyFound?'Return to EXIT':continuation.packageFound?'Package secured · find key':'CHECKPOINT · workshop')
  :dispatch?(continuation.keyFound?'Key secured · return to EXIT':'CHECKPOINT · watch the shutters')
   :`Orders ${continuation.orders.filter(Boolean).length} / 2 · ${continuation.bell?'bell cleared':'return to the bell'}`;
 if(ready&&Math.abs(player.x-continuation.exit)<32){
  overlay('won','ROUTE COMPLETE','Buddy reached the new exit.','Continue the story');
  if(!session)$('action').textContent='Play again';
  return true;
 }
 return false;
}
function updateDispatch(){
 const bay=locks.findIndex(lock=>!lock.done);
 if(bay>=0){
  const doc=documents[bay];
  for(const page of doc.pages){
   if(page.found||Math.abs(player.x-page.x)>=35)continue;
   page.found=true;
   interact(page.x,360,'#f9d487',16);
  }
  if(!doc.pages.every(page=>page.found))return false;
  if(!doc.diverted&&Math.abs(player.x-doc.diverterX)<30){
   doc.diverted=true;
   interact(doc.diverterX,350,'#8feafa',12);
  }
  if(doc.diverted&&!doc.alarmCleared&&Math.abs(player.x-dispatchBellX)<34&&player.y>=108){
   doc.alarmCleared=true;
   interact(dispatchBellX,bellY,'#8feafa',24);
  }
  if(doc.alarmCleared&&!doc.stamped&&Math.abs(player.x-doc.ledgerX)<30){
   doc.stamped=true;
   interact(doc.ledgerX,356,'#f9d487',18);
  }
  return false;
 }
 if(transmit<dispatchAerials.length){
  const x=dispatchAerials[transmit];
  if(Math.abs(player.x-x)<30){
   transmit++;
   interact(x,324,'#8feafa',18);
  }
  return false;
 }
 if(transmit<4&&Math.abs(player.x-terminal.x)<28){
  transmit=4;
  interact(terminal.x,350,'#8feafa',20);
 }
 return transmit===4&&tryEscape('DISPATCH DELIVERED','The camp route is in Allied hands.');
}
function update(dt){
 elapsed+=dt;alarmNotice=Math.max(0,alarmNotice-dt);player.shield=Math.max(0,player.shield-dt);player.fire=Math.max(0,player.fire-dt);
 if(player.dying){player.dying+=dt;if(player.dying>.8){updateHud();overlay('lost','SEASONAL SETBACK','A guard puts Buddy back on display. The label reads: “Interactive. Batteries confiscated.”','Retry the mission')}return}
 const stickDown=sticks.move.y>.5&&Math.abs(sticks.move.x)<.35;
 const axis=(stickDown?0:sticks.move.x)+(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);
 player.moving=Math.abs(axis)>.1;
 if(Math.abs(axis)>.1){const before=player.x;let next=clamp(player.x+clamp(axis,-1,1)*playerSpeed*dt,35,endWall-16);for(let i=0;i<gates.length;i++)if(!relays[i].done&&before<gates[i]&&next>=gates[i]-20)next=gates[i]-20;for(let i=0;i<locks.length;i++){const barrier=locks[i].x+270;if(!locks[i].done&&before<barrier&&next>=barrier-20)next=barrier-20}for(const box of hurdles){const left=box.x-box.half-16,right=box.x+box.half+16;if(player.y<box.clear&&next>left&&next<right)next=before<box.x?Math.min(next,left):Math.max(next,right)}if(secondHalf)for(const shutter of continuation.shutters){if(shutterPhase(shutter)!=='closed')continue;if(before<shutter.x&&next>=shutter.x-20)next=shutter.x-20;else if(before>shutter.x&&next<=shutter.x+20)next=shutter.x+20}player.x=next;player.face=Math.sign(axis)}
 const up=jumpQueued||keys.has('w')||keys.has('arrowup');jumpQueued=false;
 if(secondHalf&&continuation.platform){
  const platform=continuation.platform,previousY=player.y;
  let dropped=false;
  if(player.onPlatform&&(player.x<platform.left||player.x>platform.right))player.onPlatform=false;
  if(player.onPlatform){
   if(up){player.vy=760;player.onPlatform=false}
   else if(stickDown||keys.has('s')||keys.has('arrowdown')){player.onPlatform=false;player.y=platform.height-.1;player.vy=-60;dropped=true}
   else player.vy=0;
  }
  else if(player.y<=0){if(up)player.vy=760}else player.vy-=2300*dt;
  player.y+=player.vy*dt;
  if(!dropped&&!player.onPlatform&&player.vy<=0&&previousY>=platform.height&&player.y<=platform.height&&player.x>=platform.left&&player.x<=platform.right){player.y=platform.height;player.vy=0;player.onPlatform=true}
  if(player.y<=0){player.y=0;player.vy=0;player.onPlatform=false}
 }else{if(player.y<=0){if(up)player.vy=760}else player.vy-=2300*dt;player.y+=player.vy*dt;if(player.y<=0){player.y=0;player.vy=0}}
 for(const box of hurdles){const reach=box.half+16;if(player.y<box.clear&&Math.abs(player.x-box.x)<reach)player.x=player.x<box.x?box.x-reach:box.x+reach}
 const down=stickDown||keys.has('s')||keys.has('arrowdown');
 player.ducking=down&&player.y<=0;
 player.duckPose=clamp(player.duckPose+dt*(player.ducking?1:-1),0,.18);
 player.hidden=player.ducking&&!player.moving&&!keys.has(' ')&&pendingFire===null&&!fireQueued
  &&crates.some(x=>Math.abs(player.x-x)<35);
 const count=relays.filter(r=>r.done).length;
 if(secondHalf){
  if(updateContinuation(dt))return;
 }else if(dispatch){
  if(updateDispatch())return;
 }else if(cell){
  if(!packageFound&&Math.abs(player.x-secretPackageX)<36&&player.y>48){
   packageFound=true;transmit=4;burst(secretPackageX,350,'#f9d487',18);
  }
  if(packageFound&&tryEscape('WORKSHOP ESCAPED','Buddy made it back to the exit with the secret package.'))return;
 }else if(count<3){const doc=documents[count],r=relays[count];
  if(count===0){for(const p of doc.pages)if(!p.found&&Math.abs(player.x-p.x)<35){p.found=true;interact(p.x,360,'#f9d487',16)}if(!doc.found&&doc.pages.every(p=>p.found)){doc.found=true;raiseAlarm(0,1190)}}
  else if(!doc.found&&Math.abs(player.x-doc.x)<35){doc.found=true;interact(doc.x,360,'#f9d487',25);raiseAlarm(count,count===1?3800:6700)}
  else if(count===1&&doc.found&&doc.route<doc.routes.length&&Math.abs(player.x-doc.routes[doc.route])<30){interact(player.x,350,'#8feafa',12);doc.route++}
  else if(count===2&&doc.found&&doc.step<doc.power.length&&Math.abs(player.x-doc.power[doc.step])<30){interact(player.x,350,'#8feafa',12);doc.step++}
  const ready=doc.found&&(count!==1||doc.route===doc.routes.length)&&(count!==2||doc.step===doc.power.length);
  if(ready&&!r.done&&Math.abs(player.x-r.x)<34&&player.y>=108){r.done=true;r.progress=1.2;interact(r.x,bellY,'#8feafa',24)}}
 if(!secondHalf&&!alternate&&count===3&&transmit<depotAerials.length&&Math.abs(player.x-depotAerials[transmit])<28){interact(player.x,350,'#8feafa',12);transmit++}
 if(!secondHalf&&!alternate&&count===3&&transmit===depotAerials.length&&Math.abs(player.x-terminal.x)<28){transmit=4;interact(player.x,350,'#8feafa',20)}
 if(!secondHalf&&!alternate&&count===3&&transmit===4&&locks.every(l=>l.done)
  &&tryEscape('MESSAGE RECEIVED','Buddy slips out with Santa’s orders and a stolen stapler. Command calls that a successful extraction.'))return;
 supplies.forEach((x,index)=>{
  if(collectedSupplies.has(index)||Math.abs(player.x-x)>=28)return;
  collectedSupplies.add(index);
  if(window.TrentSfx)window.TrentSfx.play('paper');
  addAmmo(2);
  if(player.hp<3)player.hp++;
  interact(x,390,'#c7e9ae',8);
 });
 if(!secondHalf)for(const parcel of parcels)if(!parcel.found&&Math.abs(player.x-parcel.x)<36&&player.y>=parcel.need){parcel.found=true;if(player.hp<3)player.hp++;else addAmmo(2);interact(parcel.x,parcel.y,'#f9d487',14)}
 const spaceDown=keys.has(' '),wantsShot=fireQueued||(spaceDown&&!spaceWasDown);spaceWasDown=spaceDown;fireQueued=false;
 if(wantsShot&&elapsed>=nextShot&&ammo>0){
  const y=394-player.y;
  const shot={x:player.x+player.face*24,y,vx:player.face*560};
  if(secondHalf&&player.onPlatform)shot.vy=180;
  shots.push(shot);
  if(window.TrentSfx)window.TrentSfx.play('whiz');
  ammo--;shotsUsed++;nextShot=elapsed+reload;player.fire=.35;
  burst(player.x+player.face*25,y,'#ffd895',5);
 }
 for(const shot of shots){
  shot.x+=shot.vx*dt;
  if(shot.vy)shot.y+=shot.vy*dt;
  for(const guard of guards)if(guard.hp>0&&Math.abs(shot.x-guard.x)<23&&shot.y>340&&shot.y<450){guard.hp-=damage;guard.stun=.35;guard.attack=0;guard.windup=0;shot.y=-100;if(guard.hp<=0){wraps.push({guard,x:guard.x,age:0,facing:guardFacing(guard)});ammoDrops.push({x:guard.x,age:0});}burst(guard.x,380,guard.hp<=0?'#f8cb7b':'#9aeaf0',guard.hp<=0?24:7);break}
  const lock=locks.find((lock,index)=>lockReady(index)&&!lock.done&&Math.abs(shot.x-lock.x)<23&&shot.y>365&&shot.y<425);if(lock){lock.done=true;shot.y=-100;interact(lock.x,394,'#ffd895',20)}
 }
 shots=shots.filter(s=>s.y>0&&s.y<H&&s.x>0&&s.x<worldEnd);
 for(const guard of guards){
  if(guard.hp<=0)continue;guard.stun=Math.max(0,guard.stun-dt);guard.attack=Math.max(0,(guard.attack||0)-dt);
  guard.cooldown=Math.max(0,(guard.cooldown||0)-dt);
  if(guard.kind==='charger'){
   const distance=player.x-guard.x,reach=Math.abs(distance);
   if(!player.hidden&&reach<chargerSight)guard.chasing=true;
   if(guard.chasing){
    guard.dir=Math.sign(distance)||guard.dir;
    const travel=Math.max(0,reach-chargerReach);
    guard.moving=travel>.01;
    guard.x+=guard.dir*Math.min(travel,chargerSpeed*dt);
    if(reach<50&&guard.cooldown<=0){
     guard.attack=.48;guard.cooldown=1.4;
     if(player.y<10)hurtBuddy();
    }
   }else{
    const patrolStart=Math.max(35,guard.home-90),patrolEnd=Math.min(worldEnd-30,guard.home+90);
    if(guard.x<=patrolStart)guard.dir=1;
    else if(guard.x>=patrolEnd)guard.dir=-1;
    guard.moving=!guard.stun;
    if(guard.moving)guard.x=clamp(guard.x+guard.dir*chargerSpeed*dt,patrolStart,patrolEnd);
   }
   continue;
  }
  guard.moving=false;
  const distance=Math.abs(player.x-guard.x),sector=guard.home<2600?0:guard.home<5400?1:guard.home<8100?2:3;
  const alerted=secondHalf||alternate||sector===3||!relays[sector].done;
  const inRange=distance<(alerted?440:275);
  const aimTime=(alerted?.8:1.2)*rifleWindupScale/rifleRate;
  if(guard.windup>0){
   guard.windup=Math.max(0,guard.windup-dt);
   if(guard.windup===0&&!player.hidden){
    fireGuardShot(guard);
    // Reload only after firing. The next windup accounts for the rest of the shot interval.
    guard.cooldown=Math.max(0,(alerted?alertedFire:calmFire)*2/3-aimTime);
   }
  }
  if(!guard.stun&&!guard.windup&&guard.cooldown<=0&&!player.hidden&&inRange)guard.windup=guard.hasFired?aimTime:aimTime*rifleFirstAimScale/rifleWindupScale;
 }
 if(player.y<65&&player.shield<=0&&guards.some(guard=>guard.hp>0&&Math.abs(guard.x-player.x)<22)){
  hurtBuddy();
  if(player.dying)return;
 }
 ammoDrops=ammoDrops.filter(drop=>{
  drop.age+=dt;
  if(drop.age<ammoDropTime||player.y>36||Math.abs(player.x-drop.x)>=28)return true;
  addAmmo(2);
  burst(drop.x,418,'#c7e9ae',8);
  return false;
 });
 updateGuardShots(dt);
 for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.life-=dt}particles=particles.filter(p=>p.life>0);
 camera+=(clamp(player.x-W*.32,0,worldEnd-W)-camera)*Math.min(1,dt*4);
 updateDefeatedGuards(dt);
 updateHud();
}
function fireGuardShot(guard){
 guard.hasFired=true;
 if(window.TrentSfx)window.TrentSfx.play('rifle');
 guard.attack=.48;
 const facing=guardFacing(guard),y=guard.highOnly||guard.shotInCycle?highShotY:lowShotY;
 guard.shotFacing=facing;
 guard.shotHeight=y;
 guard.shotInCycle=((guard.shotInCycle||0)+1)%3;
 guardShots.push({x:guard.x,y,vx:facing*340});
 burst(guard.x,y,'#ffd895',4);
}
function updateGuardShots(dt){
 const top=(player.ducking?406:330)-player.y,bottom=430-player.y;
 for(const bullet of guardShots){
  const old=bullet.x;
  bullet.x+=bullet.vx*dt;
  const start=Math.min(old,bullet.x),end=Math.max(old,bullet.x);
  const buddyHit=player.shield<=0&&bullet.y>=top&&bullet.y<bottom&&player.x>=start&&player.x<=end;
  let impactX;
  let nearest=buddyHit?Math.abs(player.x-old):Infinity;
  const checkCover=(left,right)=>{
   if(end<left||start>right)return;
   const x=clamp(old,left,right),distance=Math.abs(x-old);
   if(distance>nearest)return;
   impactX=x;
   nearest=distance;
  };
  if(bullet.y===lowShotY){
   for(const box of lowCover)checkCover(box.x-box.half,box.x+box.half);
  }
  for(const [index,x] of gates.entries()){
   if(!relays[index].done)checkCover(x-7,x+7);
  }
  for(const lock of locks){
   if(!lock.done)checkCover(lock.x+263,lock.x+277);
  }
  if(impactX!==undefined){
   bullet.dead=true;
   burst(impactX,bullet.y,'#f4d18e',3);
  }else if(buddyHit){bullet.dead=true;hurtBuddy();}
 }
 guardShots=guardShots.filter(bullet=>!bullet.dead&&bullet.x>0&&bullet.x<worldEnd);
}
function hurtBuddy(){
 if(player.shield>0||player.dying)return;
 if(window.TrentSfx)window.TrentSfx.play('body');
 player.hp--;player.shield=hitInvincibility;
 burst(player.x,400-player.y,'#f7c37a',12);
 if(player.hp<=0){player.dying=.001;clearInput();}
}
function raiseAlarm(sector,x){if(relays[sector].done)return;if(!(sector%2))x=clearRiflePosition(x);guards.push({x,home:x,hp:2,kind:sector%2?'charger':'rifleman',dir:1,stun:0,attack:0,cooldown:sector%2?1.2:1.2*rifleFirstAimScale});alarmNotice=3}
function updateDefeatedGuards(dt){
 const offscreen=x=>x<camera-90||x>camera+W+90;
 wraps=wraps.filter(wrap=>{
  wrap.age+=dt;
  const guard=wrap.guard;
  if((!dispatch&&wrap.age<wrapDuration)||!offscreen(wrap.x)||!offscreen(guard.home))return true;
  Object.assign(guard,{x:guard.home,hp:guard.kind==='charger'?1:2,stun:0,attack:0,
   windup:0,moving:false,chasing:false,hasFired:false,cooldown:calmFire/rifleIntervalScale*(guard.kind==='charger'?1:rifleFirstAimScale)});
  return false;
 });
}
function interact(x,y,color,n=12){burst(x,y,color,n)}
function painted(name,x,y,w,h){const img=props[name];if(!img.complete||!img.naturalWidth)return false;g.drawImage(img,x-w/2,y-h/2,w,h);return true}
function glow(x,y,r,color){const gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,color);gr.addColorStop(1,'#0000');g.fillStyle=gr;g.fillRect(x-r,y-r,r*2,r*2)}
function paintedFrame(name,frame,columns,rows,x,y,w,h){
 const image=props[name];
 if(!image.complete||!image.naturalWidth)return false;
 const sw=image.naturalWidth/columns,sh=image.naturalHeight/rows;
 g.drawImage(image,frame%columns*sw,Math.floor(frame/columns)*sh,sw,sh,x-w/2,y-h/2,w,h);
 return true;
}
function pickupGlow(x,y,r,color='#ffd274'){
 const pulse=reduceMotion.matches?.26:.26+.08*Math.sin(elapsed*2);
 g.save();
 g.globalAlpha=pulse;
 glow(x,y,r,color);
 g.restore();
}
function guardFacing(guard){return Math.sign(player.x-guard.x)||guard.dir}
function drawPaintedGuard(guard,motion,facing,fold=0){
 const image=props['guard-types'];
 if(!image.complete||!image.naturalWidth)return false;
 const sw=image.naturalWidth/2,sh=image.naturalHeight/2;
 const running=guard.moving&&!fold;
 const charging=guard.kind==='charger';
 const frame=charging?(running&&Math.floor(motion*10)%2?3:1):(guard.windup||guard.attack?2:0);
 const stride=charging&&running&&motion?Math.sin(motion*20)*3:0;
 g.save();
 g.translate(guard.x,445+stride);
 g.rotate(facing*fold*.95);
 const scale=1-fold*.48;
 g.scale(facing>0?-scale:scale,scale);
 g.globalAlpha=fold?1-fold:guard.stun?.65:1;
 g.drawImage(image,frame%2*sw,Math.floor(frame/2)*sh,sw,sh,-117,-152.5,234,154);
 g.restore();
 return true;
}
function sprite(name,x,y,frame,flip=false,scale=1){const img=art[name];if(!img.complete||!img.naturalWidth)return;const count=img.naturalWidth/192,width=name.startsWith('elf-')?123:192;g.save();g.translate(x,y);if(flip)g.scale(-1,1);g.drawImage(img,(Math.floor(frame)%count)*192,0,width,160,-96*scale,-155*scale,width*scale,160*scale);g.restore()}
function buddyOpacity(){
 if(player.dying||player.shield<=0)return 1;
 if(reduceMotion.matches)return .72;
 return Math.floor((hitInvincibility-player.shield)*8)%2===0?.35:1;
}
function drawBuddy(motion){
 const timeSinceHit=hitInvincibility-player.shield;
 const hurt=timeSinceHit<hitPoseTime;
 let frame=0;
 if(player.dying)frame=player.dying<.3?6:7;
 else if(hurt)frame=5;
 else if(player.fire)frame=4;
 else if(player.y>0)frame=3;
 else if(player.moving&&!reduceMotion.matches)frame=[1,0,2,0][Math.floor(motion*12)%4];
 g.save();
 const bob=reduceMotion.matches?0:player.moving&&player.y===0?Math.sin(motion*24)*1.5:0;
 g.translate(player.x,445-player.y+bob);
 g.scale(player.face,1);
 const crouching=!player.dying&&player.y===0&&(player.ducking||player.duckPose>0);
 const duckFrame=reduceMotion.matches?2:Math.min(2,Math.floor(player.duckPose/.06));
 const painted=(crouching&&paintedFrame('buddy-duck-atlas',duckFrame,3,1,0,-72,149,149))
  ||paintedFrame('buddy-painted-atlas',crouching?7:frame,4,2,0,-72,149,149);
 g.restore();
 if(painted)return;
 const pose=player.dying?'die':hurt?'hurt':player.fire?'fire':player.moving?'walk':'idle';
 const poseFrame=player.dying?Math.min(4,player.dying*6):pose==='hurt'?timeSinceHit*14:pose==='fire'?(.35-player.fire)*14:motion*(pose==='walk'?9:5);
 sprite('elf-'+pose,player.x,445-player.y,poseFrame,player.face<0,.85);
 launcher();
}
function launcher(){
 if(player.dying)return;
 g.save();g.translate(player.x+player.face*13,397-player.y);g.scale(player.face,1);g.lineWidth=3;g.strokeStyle='#553e33';
 g.fillStyle='#885c3c';g.fillRect(-6,4,9,16);g.strokeRect(-6,4,9,16);
 g.fillStyle='#d9ad55';g.fillRect(-10,-8,40,17);g.strokeRect(-10,-8,40,17);
 g.fillStyle='#ba5950';g.fillRect(22,-6,12,13);g.strokeRect(22,-6,12,13);
 g.fillStyle='#e7d08b';g.beginPath();g.arc(5,-9,9,0,7);g.fill();g.stroke();g.strokeStyle='#b35c51';g.lineWidth=3;g.beginPath();g.moveTo(-2,-9);g.lineTo(12,-9);g.stroke();g.restore();
}
function building(x,y,w,h,roof){
 g.fillStyle='#192e43';g.strokeStyle='#102333';g.lineWidth=5;g.fillRect(x,y,w,h);g.strokeRect(x,y,w,h);
 g.fillStyle=roof;g.beginPath();g.moveTo(x-12,y);g.lineTo(x+w/2,y-54);g.lineTo(x+w+12,y);g.closePath();g.fill();g.stroke();
 g.strokeStyle='#d9eced';g.lineWidth=7;g.beginPath();g.moveTo(x-5,y-3);g.lineTo(x+w/2,y-51);g.lineTo(x+w+5,y-3);g.stroke();
 for(let a=x+23;a<x+w-12;a+=46){g.fillStyle='#f3c76e';g.fillRect(a,y+27,24,35);g.strokeStyle='#855e45';g.lineWidth=3;g.strokeRect(a,y+27,24,35);g.beginPath();g.moveTo(a+12,y+27);g.lineTo(a+12,y+62);g.moveTo(a,y+44);g.lineTo(a+24,y+44);g.stroke()}
}
function drawAlignedInterior(){
 const width=H*stageScenery.naturalWidth/stageScenery.naturalHeight;
 // Mirror alternate panels so the same wall and floor edges meet as the room scrolls.
 for(let tile=Math.floor(camera/width);tile*width<camera+W;tile++){
  const mirrored=tile%2===1;
  g.save();
  g.translate(tile*width-camera+(mirrored?width:0),0);
  if(mirrored)g.scale(-1,1);
  g.drawImage(stageScenery,0,0,width,H);
  g.restore();
 }
}
function scenery(){
 if(stageScenery.complete&&stageScenery.naturalWidth){
  if(alternate){drawAlignedInterior();return;}
  const width=Math.max(W,H*stageScenery.naturalWidth/stageScenery.naturalHeight);
  const height=width*stageScenery.naturalHeight/stageScenery.naturalWidth;
  const offset=(camera*.34)%width;
  for(let i=-1;i<=1;i++)g.drawImage(stageScenery,i*width-offset,(H-height)*.83,width+1,height);
  return;
 }
 const sky=g.createLinearGradient(0,0,0,360);sky.addColorStop(0,'#1b385c');sky.addColorStop(1,'#7896a4');g.fillStyle=sky;g.fillRect(0,0,W,H);
 g.fillStyle='#f8e6ab';g.beginPath();g.arc(758,72,29,0,7);g.fill();
 g.fillStyle='#314d62';g.beginPath();g.moveTo(0,275);for(let x=0;x<=W+100;x+=120)g.lineTo(x,215+Math.sin((x+camera*.08)/170)*34);g.lineTo(W,390);g.lineTo(0,390);g.fill();
 const shift=(camera*.28)%330;for(let i=-1;i<5;i++)building(i*330-shift,191+(i%2)*18,280,198,i%2?'#844c4a':'#5f4b52');
 g.save();g.translate(-camera*.62,0);
 for(let x=70;x<worldEnd*.62+1000;x+=630){if(x<camera*.62-550||x>camera*.62+W+100)continue;
  g.fillStyle='#234d55';g.strokeStyle='#132b35';g.lineWidth=5;g.fillRect(x,260,430,105);g.strokeRect(x,260,430,105);
  g.fillStyle='#42747a';g.fillRect(x+12,270,406,18);for(let j=0;j<5;j++){g.fillStyle='#f3cb7c';g.fillRect(x+26+j*76,300,48,31);g.strokeRect(x+26+j*76,300,48,31)}
  g.fillStyle='#284851';g.fillRect(x-70,292,70,72);g.strokeRect(x-70,292,70,72);g.fillStyle='#406b6d';g.fillRect(x-82,307,45,57);g.strokeRect(x-82,307,45,57);g.fillStyle='#284851';g.fillRect(x-65,268,17,28);g.fillStyle='#dcebea';g.fillRect(x-70,264,27,5);g.fillStyle='#f7d58d';g.beginPath();g.arc(x-77,320,8,0,7);g.fill();
  g.fillStyle='#1b2b36';for(let j=0;j<4;j++){g.beginPath();g.arc(x+55+j*105,370,15,0,7);g.fill();g.fillStyle='#90aeb0';g.beginPath();g.arc(x+55+j*105,370,6,0,7);g.fill();g.fillStyle='#1b2b36'}
  g.fillStyle='#e7f2ef';g.fillRect(x+8,254,414,8);
 }
 g.restore();
 g.fillStyle='#dcebea';g.fillRect(0,373,W,13);
}
function drawDispatchObjectives(){
 for(const doc of documents){
  for(const page of doc.pages){
   if(page.found||page.x<camera-60||page.x>camera+W+60)continue;
   pickupGlow(page.x,370,52);
   if(!paintedFrame('alternate-objectives',1,2,2,page.x,370,58,55))painted('order-page',page.x,370,46,48);
  }
  if(!doc.diverted)pickupGlow(doc.diverterX,348,44);
  painted('rail-switch',doc.diverterX,348,34,62);
  const ledgerReady=doc.alarmCleared&&!doc.stamped;
  if(ledgerReady)pickupGlow(doc.ledgerX,358,48);
  painted('cipher-book',doc.ledgerX,358,48,52);
 }
 if(locks.every(lock=>lock.done)){
  for(const [index,x] of dispatchAerials.entries()){
   if(transmit===index)pickupGlow(x,323,48);
   painted('radio-aerial',x,318,36,86);
  }
 }
}
function drawLocationSign(x,y,text){
 g.save();
 g.font='bold 20px system-ui';
 g.textAlign='center';
 g.textBaseline='middle';
 const width=g.measureText(text).width+24;
 g.fillStyle='#17201d';
 g.fillRect(x-width/2,y-15,width,30);
 g.strokeStyle='#e1c189';
 g.lineWidth=2;
 g.strokeRect(x-width/2,y-15,width,30);
 g.fillStyle='#fff4d8';
 g.fillText(text,x,y);
 g.restore();
}
function drawContinuation(){
 const c=continuation;
 if(c.platform){
  for(let px=c.platform.left+60;px<c.platform.right;px+=360){
   if(px<camera-60||px>camera+W+60)continue;
   g.fillStyle='#3b2d24';g.fillRect(px-6,440-c.platform.height+12,12,c.platform.height-12);
   g.fillStyle='#594437';g.fillRect(px-2,440-c.platform.height+12,4,c.platform.height-12);
  }
  g.fillStyle='#5c4435';g.fillRect(c.platform.left,440-c.platform.height,c.platform.right-c.platform.left,14);
  g.fillStyle='#916c52';g.fillRect(c.platform.left,440-c.platform.height,c.platform.right-c.platform.left,5);
  g.fillStyle='#dcebea';g.fillRect(c.platform.left,440-c.platform.height-3,c.platform.right-c.platform.left,4);
  drawLocationSign(c.platform.left+120,305,'UPPER ROUTE · DOWN TO DROP');
  drawLocationSign(2400,300,'LOW ORDER');drawLocationSign(6500,225,'UPPER ORDER');
  if(!c.orders[0]){pickupGlow(2400,370,42);painted('order-page',2400,370,40,46)}
  if(!c.orders[1]){pickupGlow(6500,280,42);painted('order-page',6500,280,40,46)}
  drawLocationSign(6800,250,'DOWN: RETURN CHUTE');
  painted('alarm-bell',1000,bellY,64,86);
 }else if(cell){
  drawLocationSign(780,260,'DUCK UNDER HIGH SHOTS');
  drawLocationSign(1550,270,'JUMP THE BOX');
  if(!c.packageFound){pickupGlow(3000,305,45);painted('gift-parcel',3000,305,46,48)}
 }else if(dispatch){
  drawLocationSign(4150,150,c.bell?'RETURN TIMING SET':'BELL: WIDEN SHUTTERS');
  painted('alarm-bell',4150,bellY,64,86);
 }
 if(c.parcels)for(const parcel of c.parcels)if(!parcel.found){
  pickupGlow(parcel.x,parcel.y,38);
  if(!painted('gift-parcel',parcel.x,parcel.y,34,34)){g.fillStyle='#f7e7c2';g.fillRect(parcel.x-12,parcel.y-14,24,24);g.fillStyle='#d4534c';g.fillRect(parcel.x-12,parcel.y-4,24,5);g.fillRect(parcel.x-3,parcel.y-14,6,24)}
 }
 for(const shutter of c.shutters){
  const phase=shutterPhase(shutter);
  g.fillStyle='#3d3a38';g.fillRect(shutter.x-13,240,26,18);
  g.fillStyle=phase==='closed'?'#9a4a4b':phase==='warning'?'#f2bd58':'#6aac8c';
  g.fillRect(shutter.x-9,phase==='closed'?254:254,18,phase==='closed'?190:36);
  if(phase==='closed'){
   g.fillStyle='#2a2422';
   for(let sy=266;sy<436;sy+=22)g.fillRect(shutter.x-8,sy,16,3);
  }
  drawLocationSign(shutter.x,220,phase==='closed'?'CLOSED':phase==='warning'?'CLOSING':'OPEN');
  g.fillStyle='#98c8bd';g.fillRect(shutter.x-90,442,56,5);g.fillRect(shutter.x+34,442,56,5);
 }
 if(c.key!==null&&!c.keyFound&&(!cell||c.packageFound)){
  pickupGlow(c.key,373,53);painted('depot-key',c.key,373,34,56);
 }
 drawLocationSign(c.exit,254,'EXIT');
 painted('mail-hatch',c.exit,380,60,80);
}
function render(){
 scenery();
 const sceneryReady=stageScenery.complete&&stageScenery.naturalWidth;
 const motion=reduceMotion.matches?0:elapsed;
 for(const flake of snow){
  const x=((flake.x-camera*flake.depth+Math.sin(motion*.7+flake.y)*6)%W+W)%W;
  const y=(flake.y+motion*flake.speed)%H;
  g.fillStyle=flake.depth>.5?'#d9f4f4aa':'#d7e9ef66';
  g.beginPath();g.ellipse(x,y,flake.size,flake.size*1.5,.15,0,Math.PI*2);g.fill();
 }
 if(!reduceMotion.matches){
  const width=630,shift=(camera*.62)%width;
  for(let i=-1;i<4;i++){
   const base=i*width-shift+14;
   for(let j=0;j<4;j++){
    const phase=(elapsed*.19+j*.25+i*.12+10)%1;
    g.globalAlpha=Math.sin(phase*Math.PI)*.22;
    g.fillStyle='#edf8ef';g.beginPath();g.ellipse(base+Math.sin(phase*4+i)*12,255-phase*100,12+phase*18,7+phase*12,0,0,Math.PI*2);g.fill();
   }
  }
  g.globalAlpha=1;
 }
 g.save();g.translate(-camera,0);
 if(sceneryReady&&!alternate){
  const tileWidth=H*stageScenery.naturalWidth/stageScenery.naturalHeight;
  const sourceY=stageScenery.naturalHeight*.72;
  for(let tile=Math.floor(camera/tileWidth);tile*tileWidth<camera+W+tileWidth;tile++){
   const mirrored=secondHalf&&Math.abs(tile)%2===1;
   g.save();
   g.translate(tile*tileWidth+(mirrored?tileWidth:0),0);
   if(mirrored)g.scale(-1,1);
   g.drawImage(stageScenery,0,sourceY,stageScenery.naturalWidth,stageScenery.naturalHeight-sourceY,0,386,tileWidth+1,154);
   g.restore();
  }
 }else if(!sceneryReady){
 g.fillStyle='#769598';g.fillRect(0,386,worldEnd,154);g.fillStyle='#b8d2cf';g.fillRect(0,386,worldEnd,13);g.strokeStyle='#506e73';g.lineWidth=4;
 for(let x=0;x<worldEnd;x+=86){if(x<camera-100||x>camera+W)continue;g.beginPath();g.moveTo(x,454);g.lineTo(x+76,454);g.stroke()}g.fillStyle='#4b686e';g.fillRect(0,471,worldEnd,7);g.fillRect(0,509,worldEnd,7);
 }

 if(!sceneryReady){
 for(let x=160;x<worldEnd;x+=470){if(x<camera-500||x>camera+W+50)continue;
  g.fillStyle='#5e4140';g.fillRect(x,170,11,214);g.fillStyle='#a7754a';g.fillRect(x-19,185,49,12);g.fillStyle='#f7d58d';g.fillRect(x-10,197,30,30);glow(x+5,213,50,'#f9d77544');
  g.strokeStyle='#d7e9e1';g.lineWidth=3;g.beginPath();g.moveTo(x+4,170);g.quadraticCurveTo(x+235,220,x+474,170);g.stroke();
  for(let j=1;j<10;j++){const px=x+j*47,py=170+Math.sin(j*Math.PI/10)*23;g.fillStyle=(j+Math.floor(motion*2))%3?'#f2c56f':'#e86f72';g.beginPath();g.arc(px,py+5,4,0,7);g.fill()}
 }
 for(let x=190;x<worldEnd;x+=760){if(x<camera-150||x>camera+W)continue;g.fillStyle='#694b3c';g.fillRect(x,330,125,55);g.fillStyle='#916548';g.fillRect(x+5,335,115,46);g.strokeStyle='#49392f';g.strokeRect(x,330,125,55);g.fillStyle='#d7bd86';g.fillRect(x+38,335,10,46);g.fillRect(x+85,335,10,46);g.fillStyle='#f1d8a2';g.font='bold 11px system-ui';g.fillText('NORTH DEPOT',x+20,362)}
 }
 const visibleRelays=secondHalf?[]:dispatch?[{x:dispatchBellX,done:missionTarget().hint!=='ALARM RELAY'}]:relays;
 for(const r of visibleRelays){g.strokeStyle=r.done?'#5d6e66':'#5c4034';g.lineWidth=5;g.beginPath();g.moveTo(r.x+16,bellY+28);g.lineTo(r.x+16,404);g.stroke();glow(r.x,bellY,58,r.done?'#86d2a433':'#ff6a5588');if(!painted('alarm-bell',r.x,bellY,64,86)){g.fillStyle=r.done?'#6e7a72':'#d23b32';g.beginPath();g.arc(r.x,bellY-8,16,Math.PI,0);g.fill();g.fillStyle=r.done?'#8d7848':'#e2b44a';g.beginPath();g.moveTo(r.x-20,bellY-6);g.lineTo(r.x+20,bellY-6);g.lineTo(r.x+14,bellY+16);g.lineTo(r.x-14,bellY+16);g.closePath();g.fill();g.fillStyle='#c4322c';g.beginPath();g.arc(r.x,bellY+26,5,0,7);g.fill()}}
 if(!secondHalf&&!alternate){
 for(const p of documents[0].pages)if(!p.found){pickupGlow(p.x,352,47);if(!painted('order-page',p.x,352,40,46)){g.fillStyle='#f4e2b8';g.fillRect(p.x-14,336,28,32);g.fillStyle='#c4453a';g.beginPath();g.arc(p.x,352,6,0,7);g.fill()}}
 if(!documents[1].found){pickupGlow(documents[1].x,358,48);if(!painted('depot-key',documents[1].x,358,28,48)){g.strokeStyle='#e2b44a';g.fillStyle='#e2b44a';g.lineWidth=4;g.beginPath();g.arc(documents[1].x,342,8,0,7);g.stroke();g.fillRect(documents[1].x-2,348,4,22);g.fillRect(documents[1].x-2,364,8,3);g.fillRect(documents[1].x-2,370,6,3)}}
 if(!documents[2].found){pickupGlow(documents[2].x,356,48);if(!painted('cipher-book',documents[2].x,356,40,46)){g.fillStyle='#2f6a52';g.fillRect(documents[2].x-16,338,32,38);g.fillStyle='#d7b15a';g.fillRect(documents[2].x+6,346,8,16)}}
 for(let i=0;i<documents[1].routes.length;i++){const x=documents[1].routes[i];if(!painted('rail-switch',x,348,34,62)){g.fillStyle='#5c534c';g.fillRect(x-12,368,24,8);g.fillRect(x-2,332,5,38);g.fillStyle=i<documents[1].route?'#5eac80':'#d23b32';g.beginPath();g.arc(x,328,6,0,7);g.fill()}}
 for(let i=0;i<documents[2].power.length;i++){const x=documents[2].power[i];if(i){if(documents[2].found&&documents[2].step===i)pickupGlow(x,360,45);if(!painted('signal-fuse',x,360,52,18)){g.fillStyle='#d7b15a';g.fillRect(x-22,354,10,12);g.fillRect(x+12,354,10,12);g.fillStyle='#d5e7ef';g.fillRect(x-12,356,24,8);g.fillStyle='#f0b14a';g.fillRect(x-8,359,16,2)}}else if(!painted('generator',x,352,52,52)){g.fillStyle='#5f6b3e';g.fillRect(x-22,336,44,40);g.fillStyle='#e2b44a';g.beginPath();g.arc(x,328,7,0,7);g.fill();g.strokeStyle='#2c2a28';g.lineWidth=3;g.beginPath();g.arc(x+16,354,7,0,7);g.stroke()}}
 }
 if(dispatch&&!secondHalf)drawDispatchObjectives();
 if(secondHalf)drawContinuation();
 const marker=missionTarget();
 if(!secondHalf&&marker.hint==='EXIT KEY'){
  pickupGlow(exitKeyX,373,53);
  painted('depot-key',exitKeyX,373,34,56);
 }if(!marker.hideMarker&&marker.x!==terminal.x&&marker.x!==14100){const markerX=marker.action==='shoot'?locks.find(l=>!l.done).x:marker.x;const markerTop=marker.hint==='ALARM RELAY'?bellY-58:305;glow(markerX,markerTop,50,'#ffe29166');g.fillStyle='#ff3030';g.beginPath();g.moveTo(markerX,markerTop+29);g.lineTo(markerX-20,markerTop-7);g.lineTo(markerX+20,markerTop-7);g.closePath();g.fill()}
 for(const [supplyIndex,x] of supplies.entries()){if(collectedSupplies.has(supplyIndex))continue;pickupGlow(x,418,38,'#c7e9ae');if(!painted('ammo-box',x,418,62,46)){g.fillStyle='#6d5a32';g.fillRect(x-24,404,48,30);g.strokeStyle='#d7b15a';g.lineWidth=2;g.strokeRect(x-24,404,48,30);g.strokeStyle='#c4453a';g.beginPath();g.moveTo(x-14,412);g.quadraticCurveTo(x,424,x+14,412);g.stroke()}}
 for(const drop of ammoDrops){
  const fall=Math.min(1,drop.age/ammoDropTime);
  const y=382+36*fall*fall;
  pickupGlow(drop.x,y,31,'#c7e9ae');
  painted('ammo-box',drop.x,y,40,34);
 }
 if(!secondHalf)for(const parcel of parcels)if(!parcel.found){pickupGlow(parcel.x,parcel.y,40);if(!painted('gift-parcel',parcel.x,parcel.y,36,36)){g.fillStyle='#f7e7c2';g.fillRect(parcel.x-12,parcel.y-14,24,24);g.fillStyle='#d4534c';g.fillRect(parcel.x-12,parcel.y-4,24,5);g.fillRect(parcel.x-3,parcel.y-14,6,24)}}
 for(const box of hurdles){if(!painted('wood-crate',box.x,445-box.clear/2,box.half*2+22,box.clear+10)){g.fillStyle='#8c5c3b';g.fillRect(box.x-box.half,445-box.clear,box.half*2,box.clear);g.strokeStyle='#3d2a22';g.strokeRect(box.x-box.half,445-box.clear,box.half*2,box.clear)}}
 for(let i=0;i<gates.length;i++){const x=gates[i];g.fillStyle=relays[i].done?'#5c8b74':'#9a4a4b';g.fillRect(x-7,250,14,relays[i].done?140:195);g.fillStyle=relays[i].done?'#97e4a4':'#f6b36a';g.beginPath();g.arc(x,249,10,0,7);g.fill();if(!relays[i].done){g.strokeStyle='#e9aa81';g.lineWidth=5;g.beginPath();g.moveTo(x-60,370);g.lineTo(x+60,370);g.stroke()}}
 glow(terminal.x,348,70,'#87eadb55');if(!painted('field-radio',terminal.x,356,78,52)){g.fillStyle='#4e6840';g.fillRect(terminal.x-28,338,56,36);g.fillStyle='#1d2420';g.fillRect(terminal.x-18,346,18,16);g.fillStyle='#e6d3a4';g.beginPath();g.arc(terminal.x+12,354,8,0,7);g.fill()}
 if(!alternate&&relays.every(r=>r.done)&&transmit<depotAerials.length){for(let i=0;i<depotAerials.length;i++){const x=depotAerials[i],active=transmit===i;if(active)glow(x,330,48,'#ffe29188');if(!painted('radio-aerial',x,318,36,86)){g.strokeStyle=active?'#ffe291':'#8aa9a5';g.lineWidth=4;g.beginPath();g.moveTo(x,360);g.lineTo(x,286);g.moveTo(x-12,304);g.lineTo(x+12,304);g.moveTo(x-9,292);g.lineTo(x+9,292);g.stroke()}}}
 if(!secondHalf&&cell&&!packageFound&&!paintedFrame('alternate-objectives',0,2,2,secretPackageX,305,58,55)){
  painted('gift-parcel',secretPackageX,305,46,48);
 }
 if(alternate&&!secondHalf){
  if(exitKeyFound)pickupGlow(exitX,393,74);
  if(!paintedFrame('alternate-objectives',cell?2:3,2,2,exitX,cell?376:398,cell?142:82,cell?138:94))painted(dispatch?'mail-hatch':'wood-crate',exitX,356,70,84);
  if(cell)drawLocationSign(exitX,254,'EXIT');
 }
 for(const {x,done} of locks){
  if(!done&&!painted('padlock',x,392,30,40)){
   g.fillStyle='#e2b44a';g.fillRect(x-10,386,20,22);g.strokeStyle='#e2b44a';g.lineWidth=4;
   g.beginPath();g.arc(x,384,8,Math.PI,0);g.stroke();
  }
  const barrier=x+270;
  if(dispatch&&paintedFrame('sorting-shutters',done?1:0,2,1,barrier,340,142,210))continue;
  g.fillStyle=done?'#5c8b74':'#9a4a4b';g.fillRect(barrier-7,250,14,done?140:195);
  g.fillStyle=done?'#97e4a4':'#f6b36a';g.beginPath();g.arc(barrier,249,10,0,7);g.fill();
 }
 if(!secondHalf&&!alternate&&!painted('mail-hatch',14108,318,58,84)){g.fillStyle=transmit>=4&&locks.every(l=>l.done)?'#2f6a52':'#243e40';g.beginPath();g.arc(14108,300,26,Math.PI,0);g.fill();g.fillRect(14082,300,52,64)}
 for(const guard of guards){
  if(guard.hp<=0)continue;
  g.fillStyle='#071a1a77';g.beginPath();g.ellipse(guard.x,447,32,8,0,0,7);g.fill();
  const facing=guardFacing(guard);
  if(!drawPaintedGuard(guard,motion,facing)){
   const anim=guard.stun?'hurt':guard.attack?'attack':guard.moving?'walk':'idle';
   const frame=guard.stun?(.35-guard.stun)*25:guard.attack?(.48-guard.attack)*20:motion*(guard.moving?9:5);
   sprite('guard-'+anim,guard.x,445,frame,facing<0,.82);
  }
  if(guard.attack>.39&&guard.shotHeight){
   const flashX=guard.x+guard.shotFacing*22;
   glow(flashX,guard.shotHeight,21,'#ffd887dd');
   g.fillStyle='#fff1bf';g.beginPath();g.ellipse(flashX,guard.shotHeight,7,3,0,0,7);g.fill();
  }
  if(guard.windup>0){g.fillStyle='#ffe18b';g.font='bold 20px system-ui';g.fillText(guard.highOnly||guard.shotInCycle?'DUCK':'!',guard.x-4,318)}
 }
 for(const wrap of wraps){
  const progress=reduceMotion.matches?1:Math.min(1,wrap.age/wrapDuration);
  if(progress<.8)drawPaintedGuard(wrap.guard,motion,wrap.facing,progress/.8);
  const scale=clamp((progress-.45)/.55,0,1);
  if(scale>0)painted('wrapped-guard',wrap.x,444-20*scale,48*scale,40*scale);
 }
 g.fillStyle='#071a1a88';g.beginPath();g.ellipse(player.x,447,Math.max(14,33-player.y*.1),8,0,0,7);g.fill();
 g.save();g.globalAlpha=buddyOpacity();drawBuddy(motion);g.restore();
 for(const x of crates){if(!painted('wood-crate',x,424,74,50)){g.fillStyle='#8c5c3b';g.strokeStyle='#533c34';g.lineWidth=4;g.fillRect(x-35,406,70,42);g.strokeRect(x-35,406,70,42);g.beginPath();g.moveTo(x-30,410);g.lineTo(x+30,444);g.moveTo(x+30,410);g.lineTo(x-30,444);g.stroke()}}
 if(endWall-camera<W+50){
  painted('depot-wall',endWall-78,285,186,323);
  g.fillStyle='#352e30';g.fillRect(endWall,92,worldEnd-endWall,355);
  g.strokeStyle='#82716a';g.lineWidth=2;
  for(let row=0;row<15;row++){const y=96+row*23;g.beginPath();g.moveTo(endWall,y);g.lineTo(worldEnd,y);g.stroke()}
  g.fillStyle='#242228';g.fillRect(endWall,92,5,355);
 }
 if(player.hidden){g.fillStyle='#e8f7e9';g.font='bold 12px system-ui';g.fillText('HIDDEN',player.x-25,330)}
 for(const s of shots){glow(s.x,s.y,18,'#8cf8ff88');g.fillStyle='#d8ffff';g.beginPath();g.arc(s.x,s.y,4,0,7);g.fill()}
 for(const s of guardShots){g.fillStyle='#ffd38a';g.beginPath();g.ellipse(s.x,s.y,s.y===highShotY?8:6,3,0,0,7);g.fill()}
 for(const p of particles){g.globalAlpha=clamp(p.life*2,0,1);g.fillStyle=p.color;g.fillRect(p.x,p.y,4,4)}g.globalAlpha=1;
 g.restore();
 const vignette=g.createRadialGradient(W/2,H/2,180,W/2,H/2,600);vignette.addColorStop(0,'#0000');vignette.addColorStop(1,'#06101caa');g.fillStyle=vignette;g.fillRect(0,0,W,H);
}
function resize(){
 const rect=canvas.getBoundingClientRect();
 const ratio=Math.min(window.devicePixelRatio||1,2);
 W=H*rect.width/Math.max(1,rect.height);
 canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);
 g.setTransform(ratio,0,0,ratio,0,0);
}
window.addEventListener('resize',resize);
resize();
const missionSteps=practiceHalf==='second'?(cell?[
 'Dodge the high shots and jump the box. Find the new package and key, then return to EXIT.'
]:dispatch?[
 'Cross the marked shutters when they open. Take the key and return to the central EXIT.'
]:[
 'Collect an order on the lower route and one on the upper route.',
 'Crouch at the far return chute for a shortcut, then jump to the alarm bell and reach EXIT.'
]):cell?[
 'Find the secret package hidden in the workshop. Jump to collect it.',
 'Find the key at the far end, then return to the door marked EXIT.'
]:dispatch?[
 'In each bay, collect two papers and set the diverter. Return to the first bell and jump to silence it.',
 'Stamp the papers at the ledger and shoot the shutter latch.',
 'Connect both aerials and use the radio. Bring the far-end key back to the center drop box.'
]:[
 'Collect the orders, key, and cipher. Jump into the alarm bells to open the yards.',
 'Connect the aerial, use the radio, and shoot both train locks.',
 'Find the exit key and reach the hatch.'
];
reset();
overlay('intro',cell?'Out of the Cell':dispatch?'The Last Dispatch':'Operation Ribbonfall',[
 ...missionSteps,
 'Move with the stick. Tap Jump to clear crates. Tap Fire to shoot straight ahead.',
 'Pull down when you see DUCK. Ammo boxes and defeated guards give two shots.'
],'Begin escape');
let last=0;
function frame(now){let remaining=last?clamp((now-last)/1000,0,.25):0;last=now;while(state==='playing'&&remaining>0&&!window.TrentGameOrientation?.blocked()){const dt=Math.min(remaining,1/60);update(dt);remaining-=dt}render();requestAnimationFrame(frame)}
requestAnimationFrame(frame);
