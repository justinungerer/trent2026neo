'use strict';
const canvas=document.querySelector('canvas');
const ctx=canvas.getContext('2d');
const pad=document.getElementById('pad');
const knob=document.getElementById('knob');
const ui=Object.fromEntries(['status','panel','title','copy','start','pause','send-mac'].map(id=>[id,document.getElementById(id)]));
const macButton=ui['send-mac'];
const macTarget=document.getElementById('mac-target');
const MAC_CHASE_SECONDS=5;
const MAC_SPEED=205;
const FLEE_RANGE=145;
const GUARD_RADIUS=12;
const params=new URLSearchParams(location.search);
const stage=params.get('stage');
const practiceHalf=params.get('practiceHalf');
const freight=stage==='freight-gate';
const stable=stage==='the-stable-escape';
const MAC_USES=stable?4:2;
document.getElementById('mac-starting-uses').textContent=MAC_USES;
const yardSize={w:1080,h:720};
const YARD_ZOOM=1.25;
const world={w:yardSize.w*2,h:yardSize.h*2};
const [southwest,northwest,southeast,northeast]=[
 {x:0,y:yardSize.h},{x:0,y:0},{x:yardSize.w,y:yardSize.h},{x:yardSize.w,y:0}
];
const yardSections=[southwest,northwest,southeast,northeast];
const inSection=(point,section)=>({...point,x:point.x+section.x,y:point.y+section.y});
const inEachSection=items=>yardSections.flatMap(section=>items.map(item=>inSection(item,section)));
const routeInSection=(route,section)=>route.map(([x,y])=>[x+section.x,y+section.y]);
const depot=inSection(stable?{x:982,y:602}:{x:981,y:94},northeast);
const firstShelves=inEachSection(freight?[
 {x:185,y:486,w:250,h:68},{x:528,y:468,w:261,h:72},
 {x:343,y:225,w:170,h:72},{x:699,y:267,w:250,h:70}
]:stable?[
 {x:235,y:443,w:240,h:76},{x:538,y:486,w:225,h:70},
 {x:321,y:260,w:310,h:67},{x:772,y:247,w:174,h:75}
]:[
 {x:215,y:497,w:185,h:64},{x:450,y:465,w:180,h:64},{x:759,y:518,w:155,h:64},
 {x:129,y:267,w:215,h:64},{x:451,y:233,w:161,h:64},{x:725,y:266,w:190,h:64}
]);
let shelves=firstShelves;
const spawn=inSection({x:95,y:613},southwest);
const localCaches=freight?[{x:472,y:581},{x:818,y:201},{x:850,y:480}]
 :stable?[{x:194,y:149},{x:695,y:192},{x:100,y:330},{x:920,y:430},{x:760,y:140},{x:390,y:610},{x:500,y:390}]
 :[{x:145,y:142},{x:534,y:359},{x:942,y:598},{x:100,y:390},{x:868,y:160}];
const cacheSections=freight?[northwest,southeast,northeast]
 :stable?[northwest,southeast,southwest,northeast,northwest,southeast,northeast]
 :[southwest,northwest,southeast,southwest,northeast];
const caches=localCaches.map((point,index)=>inSection(point,cacheSections[index]));
const hearts=[
 inSection({x:150,y:564},southwest),
 inSection({x:560,y:370},northwest),
 inSection({x:935,y:510},northeast)
];
const macBones=[
 inSection({x:680,y:650},southwest),
 inSection({x:300,y:125},northwest),
 inSection({x:760,y:398},southeast)
];
const localPatrols=freight?[
 [[115,508],[115,367],[455,367],[455,508]],
 [[520,580],[968,580],[968,388],[520,388]],
 [[195,180],[910,180],[910,95],[195,95]],
 [[550,236],[550,412],[647,412],[647,236]]
]:stable?[
 [[104,509],[104,240],[290,240],[290,416]],
 [[370,192],[950,192],[950,98],[370,98]],
 [[503,388],[913,388],[913,584],[503,584]],
 [[339,585],[931,585],[931,644],[339,644]],
 [[144,110],[306,110],[306,230],[144,230]],
 [[656,230],[656,435],[778,435],[778,361]],
 [[116,400],[209,400],[209,543],[116,543]],
 [[866,357],[1008,357],[1008,494],[866,494]]
]:[
 [[108,150],[108,450],[380,450],[380,150]],
 [[660,140],[660,400],[1000,400],[1000,140]],
 [[415,610],[960,610],[960,370],[672,370],[672,610]],
 [[480,120],[760,120],[760,180],[480,180]],
 [[400,390],[680,390]],
 [[220,590],[740,590]]
];
const stablePatrolOmissions=[
 [0,6], // Southwest
 [1,4], // Northwest
 [3,5], // Southeast
 [7]    // Northeast
];
const patrols=yardSections.flatMap((section,sectionIndex)=>{
 const omitted=stablePatrolOmissions[sectionIndex];
 return localPatrols.filter((_,index)=>!stable||!omitted.includes(index)).map(route=>routeInSection(route,section));
});
const mines=inEachSection([
 {x:500,y:430},{x:590,y:120},{x:900,y:470},
 {x:210,y:210},{x:680,y:430},{x:150,y:360}
]);
const localBeams=[
 {route:[[220,200],[480,200],[480,360],[220,360]],r:58,speed:64},
 {route:[[700,180],[990,180],[990,360],[700,360]],r:58,speed:58},
 {route:[[280,600],[860,600]],r:52,speed:90}
];
const beams=yardSections.flatMap(section=>localBeams.map(beam=>({...beam,route:routeInSection(beam.route,section)})));
const trentSpeed=178;
const guardPace=freight?.9:stable?1.15:1;
const guardSpeedRatio=0.75*guardPace;
const sightRange=200;
const sightHalf=0.85*0.75;
const sightDot=Math.cos(sightHalf);
const lampOffset=21;
const mineReach=26;
const mineStunSeconds=2;
const macRadius=11;
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
const keys=new Set(), camera={x:0,y:0};
const art=Object.fromEntries(['yard','elf','guard','shelf','mail','painted-mine','painted-mail-hatch',
 'painted-heart','painted-mac','painted-mac-bone','painted-shock',
 'painted-trent-stride','painted-guard-stride','painted-mac-stride'].concat(stable?['rudolph','painted-stable-gate']:[]).map(name=>{
 const image=new Image();
 const file=name==='yard'?(stable?'stable-yard':freight?'inspection-yard':name):name;
 image.src='./art/'+file+'.webp';return [name,image];
}));
const clamp=(n,low,high)=>Math.max(low,Math.min(high,n));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const radius=14;
let mode='intro',run,stick,last=0;
let secondHalf=false,activeDepot=depot,midpointTime=0;
let escapeTime=0;
const goal=freight?'Collect all three pieces of Intel and reach the freight office.'
 :stable?'Find Rudolph’s stall, the gate key, and five supply parcels, then reach the service gate.'
 :'Find Buddy’s five dispatches';
if(freight||stable){
 ui.title.textContent=freight?'Freight Gate':'The Stable Escape';
 ui.copy.textContent=goal;
}
if(practiceHalf==='second'){
 ui.copy.textContent=stable?'Guide Rudolph through two searchlights to the exit. He waits when danger is near.'
  :freight?'Collect three new Intel pieces. Use the shelves as cover and watch the patrol loops.'
  :'Collect the new Intel. A ring shows which guard Mac will chase; a bone lies on the safer detour.';
}
function placeKnob(x,y){knob.style.transform='translate(calc(-50% + '+x+'px), calc(-50% + '+y+'px))';}
function releaseStick(){stick=null;placeKnob(0,0);}
function makeGuard(route){
 const angle=Math.atan2(route[1][1]-route[0][1],route[1][0]-route[0][0]);
 return {x:route[0][0],y:route[0][1],route,index:1,angle,chase:false,moving:false,stride:0};
}
function reset(notice){
 keys.clear();releaseStick();
 run={player:{...spawn,dirX:1,dirY:0,hull:3,shield:0,stunnedUntil:0,moving:false,stride:0},
  mines:mines.map(mine=>({...mine,spent:false})),
  guards:patrols.map(makeGuard),
  lights:beams.map(beam=>({route:beam.route,r:beam.r,speed:beam.speed,x:beam.route[0][0],y:beam.route[0][1],index:1})),
  hearts:hearts.map(p=>({...p,taken:false})),
  bones:macBones.map(p=>({...p,taken:false})),
  mail:caches.map(p=>({...p,taken:false})),prints:[],count:0,macUses:MAC_USES,mac:null,time:0,inSpotlight:false,flash:notice?0.45:0,
  notice:notice||goal,noticeUntil:notice?3.5:5};
 camera.x=spawn.x;camera.y=spawn.y;sync();
}
function beginContinuation(savedTime=0){
 reset();
 secondHalf=true;
 midpointTime=savedTime;
 shelves=freight?[
  {x:220,y:440,w:210,h:68,shelter:true},{x:580,y:240,w:180,h:68},
  {x:350,y:170,w:170,h:64},{x:890,y:340,w:200,h:68},
  {x:260,y:920,w:220,h:70},{x:720,y:860,w:190,h:70,shelter:true},
  {x:1080,y:960,w:210,h:70},{x:1260,y:250,w:190,h:68},
  {x:1580,y:420,w:200,h:70,shelter:true},{x:1640,y:880,w:210,h:70},
  {x:1380,y:1120,w:220,h:68},{x:560,y:1160,w:190,h:66},
  {x:1680,y:215,w:180,h:62},{x:940,y:580,w:175,h:66}
 ]:stable?[
  {x:260,y:460,w:200,h:68},{x:490,y:585,w:125,h:58,shelter:true},
  {x:430,y:220,w:210,h:68},{x:820,y:410,w:190,h:70},
  {x:830,y:850,w:200,h:70},{x:1160,y:590,w:125,h:58,shelter:true},
  {x:1140,y:240,w:200,h:68},{x:1480,y:420,w:195,h:70},
  {x:1470,y:870,w:200,h:70},{x:1760,y:600,w:120,h:58,shelter:true},
  {x:300,y:940,w:220,h:70},{x:1740,y:220,w:195,h:68},
  {x:1740,y:1020,w:195,h:68},{x:760,y:1120,w:210,h:66}
 ]:[
  {x:280,y:430,w:200,h:68},{x:360,y:190,w:190,h:68},
  {x:720,y:320,w:190,h:68},{x:800,y:780,w:200,h:70},
  {x:340,y:910,w:210,h:70},{x:740,y:1110,w:220,h:68},
  {x:1160,y:240,w:200,h:68},{x:1160,y:580,w:185,h:68},
  {x:1180,y:980,w:200,h:70},{x:1620,y:300,w:200,h:68},
  {x:1620,y:840,w:200,h:70},{x:1520,y:1130,w:200,h:66},
  {x:1650,y:55,w:180,h:52},{x:1850,y:540,w:140,h:66}
 ];
 activeDepot=stable?{x:1980,y:180}:{x:2055,y:720};
 run.player.x=stable?130:105;run.player.y=stable?1240:720;
 run.mines=[
  {x:540,y:510},{x:640,y:290},{x:890,y:630},{x:1080,y:360},
  {x:1090,y:1120},{x:1380,y:760},{x:1490,y:290},{x:1840,y:440},
  {x:1840,y:980},{x:590,y:1040}
 ].map(m=>({...m,spent:false}));
 run.guards=(freight?[
  [[240,350],[560,350],[560,120],[240,120]],
  [[660,470],[910,470],[910,160],[660,160]],
  [[440,1040],[780,1040],[780,760],[440,760]],
  [[960,1230],[1320,1230],[1320,1060],[960,1060]],
  [[1120,440],[1460,440],[1460,140],[1120,140]],
  [[1480,340],[1890,340],[1890,190],[1480,190]],
  [[1420,990],[1890,990],[1890,770],[1420,770]],
  [[1040,790],[1340,790],[1340,510],[1040,510]],
  [[180,820],[480,820],[480,620],[180,620]],
  [[1740,620],[1980,620],[1980,460],[1740,460]]
 ]:stable?[
  [[320,380],[650,380],[650,150],[320,150]],
  [[360,840],[700,840],[700,560],[360,560]],
  [[720,490],[1050,490],[1050,210],[720,210]],
  [[760,1030],[1140,1030],[1140,770],[760,770]],
  [[1120,430],[1420,430],[1420,160],[1120,160]],
  [[1240,860],[1580,860],[1580,550],[1240,550]],
  [[1460,390],[1700,390],[1700,190],[1460,190]],
  [[1520,1060],[1860,1060],[1860,850],[1520,850]],
  [[1380,680],[1560,680],[1560,520],[1380,520]],
  [[480,1240],[980,1240]]
 ]:[
  [[260,350],[610,350],[610,130],[260,130]],
  [[650,470],[980,470],[980,190],[650,190]],
  [[460,1030],[760,1030],[760,740],[460,740]],
  [[760,920],[1110,920],[1110,650],[760,650]],
  [[1040,440],[1420,440],[1420,160],[1040,160]],
  [[1460,440],[1880,440],[1880,190],[1460,190]],
  [[1380,980],[1860,980],[1860,740],[1380,740]],
  [[980,1240],[1460,1240],[1460,1060],[980,1060]],
  [[190,1220],[620,1220]],
  [[1680,710],[1980,710],[1980,490],[1680,490]]
 ]).map(makeGuard);
 run.lights=[
  {route:[[660,500],[660,920]],r:58,speed:78,x:660,y:500,index:1},
  {route:[[1320,490],[1320,930]],r:58,speed:74,x:1320,y:490,index:1},
  {route:[[1680,480],[1680,940]],r:56,speed:82,x:1680,y:480,index:1},
  {route:[[320,250],[640,250]],r:54,speed:68,x:320,y:250,index:1},
  {route:[[960,260],[1240,260]],r:54,speed:70,x:960,y:260,index:1},
  {route:[[520,1130],[940,1130]],r:54,speed:76,x:520,y:1130,index:1},
  {route:[[1220,1150],[1640,1150]],r:54,speed:72,x:1220,y:1150,index:1},
  {route:[[1720,300],[1720,560]],r:52,speed:68,x:1720,y:300,index:1}
 ];
 run.hearts=[{x:650,y:1120,taken:false},{x:1140,y:480,taken:false},{x:1500,y:1120,taken:false}];
 run.bones=[{x:430,y:1190,taken:false},{x:1380,y:1260,taken:false}];
 const points=stable?[{x:380,y:180},{x:1620,y:1220}]:[{x:450,y:120},{x:1020,y:1185},{x:1730,y:140}];
 run.mail=points.map(point=>({...point,taken:false}));
 run.count=0;
 run.rudolph=stable?{x:85,y:1240,angle:0,waypoint:null,pathDue:0,waiting:false}:null;
 camera.x=run.player.x;camera.y=run.player.y;
 announce(stable?'Checkpoint · Guide Rudolph through the searchlights and patrols.'
  :freight?'Checkpoint · Infiltrate all three compounds for the new Intel.'
  :'Checkpoint · Find the new Intel and plan Mac’s target.');
 sync();
}
function sync(){
 paintStatus();
 const macAction=run.mac?.returning?'MAC RETURNING':run.mac?'MAC CHASING':'SEND MAC';
 macButton.textContent=macAction+' · '+run.macUses;
 macButton.disabled=mode!=='play'||run.macUses===0||Boolean(run.mac);
 paintMacTarget();
}
function paintStatus(){
 let objective=run.count+'/'+run.mail.length;
 if(secondHalf&&stable&&run.rudolph){
  const companion=run.rudolph;
  const dx=companion.x-run.player.x,dy=companion.y-run.player.y;
  const direction=Math.abs(dx)>Math.abs(dy)?(dx<0?'W':'E'):(dy<0?'N':'S');
  objective='RUDOLPH '+(companion.waiting?'WAIT':'FOLLOW')+' '+direction+' '+Math.round(Math.hypot(dx,dy)/50)*50;
 }
 const text='♥'.repeat(run.player.hull)+'♡'.repeat(3-run.player.hull)+' · '+objective;
 if(ui.status.textContent!==text)ui.status.textContent=text;
}
function paintMacTarget(){
 const target=secondHalf&&!freight&&!stable&&mode==='play'&&!run.mac&&run.macUses>0?nearestGuard(run.player):null;
 macTarget.hidden=!target;
 if(target){
  const text='MAC TARGET: GUARD '+(run.guards.indexOf(target)+1);
  if(macTarget.textContent!==text)macTarget.textContent=text;
 }
}
function announce(message){run.notice=message;run.noticeUntil=run.time+3.5;}
function show(next,title,copy,label){
 mode=next;keys.clear();releaseStick();
 ui.title.textContent=title;ui.copy.textContent=copy;ui.start.textContent=label;ui.panel.hidden=false;sync();
 const restart=document.getElementById('restart-sequence');
 if(restart)restart.hidden=next!=='paused'&&next!=='lost';
}
function pause(){if(mode==='play')show('paused','Hold the mail','Trent stops to check whether the stamps have diplomatic immunity.','Resume');}
ui.start.onclick=()=>{
 if(mode!=='paused'){
  if((mode==='lost'&&secondHalf)||practiceHalf==='second')beginContinuation(secondHalf?midpointTime:0);
  else{secondHalf=false;midpointTime=0;shelves=firstShelves;activeDepot=depot;reset();}
 }
 mode='play';ui.panel.hidden=true;document.getElementById('help').hidden=true;sync();
};
ui.pause.onclick=pause;
function blocked(x,y,r,obstacles=shelves){
 if(x<r||y<r||x>world.w-r||y>world.h-r)return true;
 return obstacles.some(s=>Math.hypot(x-clamp(x,s.x,s.x+s.w),y-clamp(y,s.y,s.y+s.h))<r);
}
function lineBlocked(a,b){
 const steps=12;
 for(let i=1;i<steps;i++){
  const t=i/steps,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
  if(shelves.some(s=>x>=s.x&&x<=s.x+s.w&&y>=s.y&&y<=s.y+s.h))return true;
 }
 return false;
}
function lampPoint(guard){
 return {x:guard.x+Math.cos(guard.angle)*lampOffset,y:guard.y+Math.sin(guard.angle)*lampOffset};
}
function sees(guard,target){
 const origin=lampPoint(guard);
 const dx=target.x-origin.x,dy=target.y-origin.y,dist=Math.hypot(dx,dy);
 if(dist>sightRange||dist<1)return false;
 const facing=(Math.cos(guard.angle)*dx+Math.sin(guard.angle)*dy)/dist;
 return facing>=sightDot&&!lineBlocked(origin,target);
}
function walk(actor,dx,dy,r){
 if(!blocked(actor.x+dx,actor.y,r))actor.x+=dx;
 if(!blocked(actor.x,actor.y+dy,r))actor.y+=dy;
}
function along(actor,speed,dt,r){
 const d=distance(actor,actor.aim);
 if(d<=5)return false;
 const step=Math.min(d,speed*dt);
 actor.angle=Math.atan2(actor.aim.y-actor.y,actor.aim.x-actor.x);
 walk(actor,Math.cos(actor.angle)*step,Math.sin(actor.angle)*step,r);
 return true;
}
function glide(actor,speed,dt){
 const d=distance(actor,actor.aim);
 if(d<=4)return false;
 const step=Math.min(d,speed*dt);
 actor.x+=(actor.aim.x-actor.x)/d*step;
 actor.y+=(actor.aim.y-actor.y)/d*step;
 return true;
}
function steer(actor,heading,speed,dt,bodyRadius){
 const step=speed*dt;
 for(const offset of [0,.55,-.55,1.05,-1.05,1.55,-1.55,2.1,-2.1]){
  const angle=heading+offset,dx=Math.cos(angle),dy=Math.sin(angle);
  if(blocked(actor.x+dx*Math.max(step,13),actor.y+dy*Math.max(step,13),bodyRadius))continue;
  actor.angle=angle;
  walk(actor,dx*step,dy*step,bodyRadius);
  return;
 }
}
function sendMac(){
 if(mode!=='play'||!run.macUses||run.mac)return;
 const p=run.player;
 const target=nearestGuard(p);
 if(!target)return;
 run.mac={x:p.x,y:p.y,angle:Math.atan2(target.y-p.y,target.x-p.x),
  chaseUntil:run.time+MAC_CHASE_SECONDS,target,waypoint:null,pathDue:0,retreat:null,
  returning:false,scared:false,moving:false,stride:0};
 run.macUses--;
 announce('Mac is after the guards.');if(window.TrentSfx)window.TrentSfx.play('bark');
 sync();
}
macButton.addEventListener('pointerdown',event=>{
 if(event.button!==0)return;
 event.preventDefault();
 sendMac();
});
macButton.addEventListener('click',event=>{
 if(event.detail===0)sendMac();
});

function nearestGuard(actor){
 return run.guards.reduce((nearest,guard)=>!nearest||distance(actor,guard)<distance(actor,nearest)?guard:nearest,null);
}

function clearPath(a,b,bodyRadius){
 const left=Math.min(a.x,b.x)-bodyRadius,right=Math.max(a.x,b.x)+bodyRadius;
 const top=Math.min(a.y,b.y)-bodyRadius,bottom=Math.max(a.y,b.y)+bodyRadius;
 const nearby=shelves.filter(s=>s.x<right&&s.x+s.w>left&&s.y<bottom&&s.y+s.h>top);
 if(!nearby.length)return !blocked(b.x,b.y,bodyRadius,nearby);
 const steps=Math.max(1,Math.ceil(distance(a,b)/8));
 for(let i=1;i<=steps;i++){
  const t=i/steps;
  if(blocked(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,bodyRadius,nearby))return false;
 }
 return true;
}

function nextWaypoint(actor,target,bodyRadius){
 const pad=bodyRadius+4;
 const nodes=[actor,target,...shelves.flatMap(({x,y,w,h})=>[
  {x:x-pad,y:y-pad},{x:x+w+pad,y:y-pad},
  {x:x-pad,y:y+h+pad},{x:x+w+pad,y:y+h+pad}
 ].filter(point=>!blocked(point.x,point.y,bodyRadius)))];
 const costs=nodes.map(()=>Infinity), firstHop=[], visited=new Set();
 costs[0]=0;
 for(let step=0;step<nodes.length;step++){
  let current=-1;
  for(let i=0;i<nodes.length;i++){
   if(!visited.has(i)&&costs[i]<(current<0?Infinity:costs[current]))current=i;
  }
  if(current===1)return firstHop[current];
  if(current<0)break;
  visited.add(current);
  for(let i=1;i<nodes.length;i++){
   const cost=costs[current]+distance(nodes[current],nodes[i]);
   if(!visited.has(i)&&cost<costs[i]&&clearPath(nodes[current],nodes[i],bodyRadius)){
    costs[i]=cost;
    firstHop[i]=current===0?nodes[i]:firstHop[current];
   }
  }
 }
 return target;
}
function retreatPoint(guard,player){
 const away=Math.atan2(guard.y-player.y,guard.x-player.x);
 const choices=guard.route.map(([x,y])=>({x,y}));
 for(const angle of [away,away+.8,away-.8,away+1.6,away-1.6]){
  choices.push({x:clamp(guard.x+Math.cos(angle)*380,24,world.w-24),
   y:clamp(guard.y+Math.sin(angle)*380,24,world.h-24)});
 }
 return choices.filter(point=>!blocked(point.x,point.y,GUARD_RADIUS))
  .sort((a,b)=>distance(b,player)-distance(a,player))[0];
}

function moveAlongPath(actor,target,speed,dt,bodyRadius,stopDistance=3){
 if(clearPath(actor,target,bodyRadius))actor.waypoint=null;
 else if(!actor.waypoint||run.time>=actor.pathDue||distance(actor,actor.waypoint)<6){
  actor.waypoint=nextWaypoint(actor,target,bodyRadius);
  actor.pathDue=run.time+.25;
 }
 const aim=actor.waypoint||target;
 const gap=distance(actor,aim);
 if(gap<=(actor.waypoint?3:stopDistance))return;
 const heading=Math.atan2(aim.y-actor.y,aim.x-actor.x);
 if(!clearPath(actor,aim,bodyRadius)){
  steer(actor,heading,speed,dt,bodyRadius);
  return;
 }
 const step=Math.min(speed*dt,gap);
 actor.angle=heading;
 walk(actor,Math.cos(heading)*step,Math.sin(heading)*step,bodyRadius);
}

function updateMac(player,dt){
 const mac=run.mac;
 if(!mac)return;
 const target=mac.target;
 if(!mac.returning&&run.time+1e-9>=mac.chaseUntil){
  mac.returning=true;
  mac.waypoint=null;
  target.waypoint=null;
  announce('Mac is coming back.');
  sync();
 }
 const before={x:mac.x,y:mac.y};
 moveAlongPath(mac,mac.returning?player:target,MAC_SPEED,dt,macRadius,mac.returning?12:30);
 const traveled=distance(mac,before);
 mac.moving=traveled>.01;
 mac.stride+=traveled;
 if(mac.returning){
  if(distance(mac,player)>18)return;
  run.mac=null;
  if(!mac.scared){
   run.macUses++;
   announce('Mac couldn’t reach the guard. Attack returned.');
  }
  sync();
  return;
 }
 if(!mac.scared&&distance(target,mac)<FLEE_RANGE&&!lineBlocked(target,mac)){
  mac.scared=true;
  target.spotlightChase=false;
  mac.retreat=retreatPoint(target,player);
  target.waypoint=null;
  announce('Mac chased off the nearest guard.');
 }
}
const movement=['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'];
window.addEventListener('keydown',event=>{
 const key=event.key.toLowerCase();
 if(key==='escape'&&!event.repeat){if(mode==='paused')ui.start.click();else pause();return;}
 if(mode!=='play')return;
 if(movement.includes(key)){event.preventDefault();keys.add(key);}
 if(event.code==='Space'&&!event.repeat){event.preventDefault();sendMac();}
});
window.addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()));
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
function readStick(event){
 const rect=pad.getBoundingClientRect();
 const max=Math.max(16,(rect.width-knob.offsetWidth)/2-2);
 let x=event.clientX-(rect.left+rect.width/2),y=event.clientY-(rect.top+rect.height/2);
 const mag=Math.hypot(x,y)||1;
 const clipped=Math.min(mag,max);
 placeKnob(x/mag*clipped,y/mag*clipped);
 stick.dx=x/mag*Math.min(1,mag/max);
 stick.dy=y/mag*Math.min(1,mag/max);
}
pad.addEventListener('pointerdown',event=>{
 if(mode!=='play'||stick)return;
 event.preventDefault();
 stick={id:event.pointerId,dx:0,dy:0};
 pad.setPointerCapture(event.pointerId);
 readStick(event);
});
pad.addEventListener('pointermove',event=>{
 if(stick?.id!==event.pointerId)return;
 readStick(event);
});
for(const name of ['pointerup','pointercancel','lostpointercapture']){
 pad.addEventListener(name,event=>{if(stick?.id===event.pointerId)releaseStick();});
}
function alertHalf(){
 const activeMac=run.mac;
 const available=run.guards.filter(guard=>!(activeMac?.scared&&!activeMac.returning&&guard===activeMac.target));
 for(const guard of run.guards)guard.spotlightChase=false;
 const quota=Math.round(run.guards.length/2);
 for(let index=0;index<quota&&index<available.length;index++){
  const next=index+Math.floor(Math.random()*(available.length-index));
  [available[index],available[next]]=[available[next],available[index]];
  const guard=available[index];
  guard.spotlightChase=true;
  guard.waypoint=null;
 }
 announce('Spotlight! Half the guards are chasing you.');
}
function update(dt){
 run.time+=dt;
 if(run.flash>0)run.flash=Math.max(0,run.flash-dt);
 const p=run.player;
 const held=(a,b)=>Number(keys.has(a)||keys.has(b));
 let dx=held('d','arrowright')-held('a','arrowleft'),dy=held('s','arrowdown')-held('w','arrowup');
 if(stick){
  dx=Math.hypot(stick.dx,stick.dy)>0.2?stick.dx:0;
  dy=Math.hypot(stick.dx,stick.dy)>0.2?stick.dy:0;
 }
 const magnitude=Math.hypot(dx,dy);
 p.moving=magnitude>0&&p.stunnedUntil<=run.time;
 if(p.moving){
  const before={x:p.x,y:p.y};
  p.dirX=dx/magnitude;p.dirY=dy/magnitude;
  walk(p,p.dirX*trentSpeed*dt,p.dirY*trentSpeed*dt,radius);
  const traveled=distance(before,p);
  p.moving=traveled>.01;
  p.stride+=traveled;
  if(Math.floor(p.stride/16)!==Math.floor((p.stride-traveled)/16)){
   const side=Math.floor(p.stride/16)%2?1:-1;
   run.prints.push({x:p.x-p.dirY*side*5,y:p.y+p.dirX*side*5,angle:Math.atan2(p.dirY,p.dirX),until:run.time+3});
  }
 }
 const mine=p.stunnedUntil<=run.time&&run.mines.find(item=>!item.spent&&distance(p,item)<mineReach);
 if(mine){
  mine.spent=true;
  p.stunnedUntil=run.time+mineStunSeconds;
  p.moving=false;
  keys.clear();
  releaseStick();
  run.flash=.16;
  announce('Mine shock. Stunned for two seconds.');if(window.TrentSfx)window.TrentSfx.play('zap');
 }
 run.prints=run.prints.filter(print=>print.until>run.time);
 updateMac(p,dt);
 let inSpotlight=false;
 for(const light of run.lights){
  const [x,y]=light.route[light.index];
  light.aim={x,y};
  if(!glide(light,light.speed,dt))light.index=(light.index+1)%light.route.length;
  if(distance(light,p)<light.r)inSpotlight=true;
 }
 const enteredSpotlight=inSpotlight&&!run.inSpotlight;
 run.inSpotlight=inSpotlight;
 if(enteredSpotlight)alertHalf();
 let spotted=false;
 for(const guard of run.guards){
  const beforeX=guard.x,beforeY=guard.y;
  const mac=run.mac;
  guard.fleeing=Boolean(mac&&guard===mac.target&&mac.scared&&!mac.returning);
  if(guard.fleeing){
   guard.chase=false;
   if(mac.retreat&&distance(guard,mac.retreat)>9){
    moveAlongPath(guard,mac.retreat,155*guardPace,dt,GUARD_RADIUS,9);
   }else{
    steer(guard,Math.atan2(guard.y-p.y,guard.x-p.x),155*guardPace,dt,GUARD_RADIUS);
   }
  }else if(guard.spotlightChase){
   guard.chase=true;
   moveAlongPath(guard,p,trentSpeed*guardSpeedRatio,dt,GUARD_RADIUS);
   if(distance(guard,p)<29)guard.spotlightChase=false;
  }else if(sees(guard,p)){
   if(!guard.chase)spotted=true;
   guard.chase=true;
   guard.aim=p;
   along(guard,trentSpeed*guardSpeedRatio,dt,12);
  }else{
   guard.chase=false;
   const [x,y]=guard.route[guard.index];
   guard.aim={x,y};
   if(!along(guard,69*guardPace,dt,12))guard.index=(guard.index+1)%guard.route.length;
  }
  const traveled=Math.hypot(guard.x-beforeX,guard.y-beforeY);
  guard.moving=traveled>.01;
  guard.stride+=traveled;
  if(!guard.fleeing&&distance(guard,p)<29&&p.shield<=run.time){
   p.hull--;p.shield=run.time+1.8;announce('Inspector citation!');if(window.TrentSfx)window.TrentSfx.play('body');sync();
   if(!p.hull){
    show('lost','Return to sender',secondHalf?'Retry from the checkpoint with your starting health and Mac uses.':'The inspectors impounded Trent for unauthorized festivity.',
     secondHalf?'Retry checkpoint':'Try again');return;
   }
  }
 }
 if(secondHalf&&stable){
  const companion=run.rudolph;
  const danger=run.lights.some(light=>distance(light,companion)<light.r+55)
   ||run.guards.some(guard=>!guard.fleeing&&distance(guard,companion)<95);
  companion.waiting=danger;
  if(!danger&&distance(companion,p)>55)moveAlongPath(companion,p,165,dt,18,45);
  paintStatus();
 }
 if(spotted&&!enteredSpotlight)announce('An inspector spotted you');
 paintMacTarget();
 for(const item of run.hearts){
  if(!item.taken&&p.hull<3&&distance(p,item)<25){item.taken=true;p.hull++;announce('Heart recovered');if(window.TrentSfx)window.TrentSfx.play('life');sync();}
 }
 for(const bone of run.bones){
  if(bone.taken||distance(p,bone)>=25)continue;
  bone.taken=true;
  run.macUses++;
  announce('Dog bone found · +1 Mac attack');if(window.TrentSfx)window.TrentSfx.play('paper');
  sync();
 }
 for(const item of run.mail){
  if(stable&&!secondHalf&&item===run.mail[1]&&!run.mail[0].taken)continue;
  if(!item.taken&&distance(p,item)<30){
   item.taken=true;run.count++;
   announce(stable&&!secondHalf?(item===run.mail[0]?'Rudolph is here. Find the gate key and supply parcels.':item===run.mail[1]?'Gate key found. Collect the remaining supplies.':'Supply parcel found · '+run.count+'/'+run.mail.length)
    :stable&&secondHalf?(run.count===run.mail.length?'Service switches set. Escort Rudolph to the new exit.':'Service switch set · '+run.count+'/'+run.mail.length)
    :freight?(run.count===run.mail.length?'All Intel collected. Reach the freight office.':'Intel collected · '+run.count+'/'+run.mail.length)
    :run.count===run.mail.length?'All dispatches found. Head to the mail hatch.':'Dispatch found · '+run.count+'/'+run.mail.length);
   if(window.TrentSfx)window.TrentSfx.play('paper');
   sync();
  }
 }
 if(distance(p,activeDepot)<40&&run.count===run.mail.length){
  if(secondHalf&&stable&&distance(run.rudolph,activeDepot)>=65){
   announce('Wait for Rudolph at the exit.');
  }else if(stable&&!secondHalf){
   mode='escape';escapeTime=0;keys.clear();releaseStick();sync();
  }else finishDelivery();
 }
}
function finishDelivery(){
  if(!secondHalf&&practiceHalf!=='first'){
   beginContinuation(run.time);
   mode='play';sync();
   return;
  }
  show('won',stable?'Rudolph is free':freight?'Freight office reached':'Signed, sealed, escaped',
   stable?(secondHalf?'Rudolph follows Trent safely through the yard.':'Rudolph clears the service gate.'):freight?'The route through the inspection yard is clear.'
    :'Buddy’s dispatches identify the depot entrance. The last one says: “If captured, tell them I’m a decorative pepper mill.”','Explore again');
  const p=run.player;
  const deliveryDetail={postcards:run.count+(secondHalf?caches.length:0),hull:p.hull,seconds:Math.round(midpointTime+run.time)};
  window.dispatchEvent(new CustomEvent('special-delivery:complete',{detail:deliveryDetail}));
  if(window.parent!==window){
    const deliveryRelay={type:'special-delivery:complete',detail:deliveryDetail};
    try{const deliveryRun=new URLSearchParams(location.search).get('runId');if(deliveryRun)deliveryRelay.runId=deliveryRun;}catch(ignore){}
    window.parent.postMessage(deliveryRelay,(location.protocol==='http:'||location.protocol==='https:')?location.origin:'*');
  }
}
function sprite(name,x,y,w,h,flip=false){
 const image=art[name];
 if(!image.complete||!image.naturalWidth)return false;
 ctx.save();ctx.translate(x,y);if(flip)ctx.scale(-1,1);ctx.drawImage(image,-w/2,-h/2,w,h);ctx.restore();return true;
}
function paintedGait(name,actor,baseline,height,flip,running,strideLength){
 const image=art[name];
 if(!image.complete||!image.naturalWidth)return false;
 const moving=actor.moving&&!reducedMotion.matches;
 const phase=moving?Math.floor(actor.stride*4/strideLength)%4:0;
 const row=running&&moving?1:0;
 const frameW=image.naturalWidth/4,frameH=image.naturalHeight/2;
 const width=height*frameW/frameH;
 ctx.save();ctx.translate(actor.x,baseline);if(flip)ctx.scale(-1,1);
 ctx.drawImage(image,phase*frameW,row*frameH,frameW,frameH,
  -width/2,-height*.94,width,height);
 ctx.restore();
 return true;
}
function glow(x,y,r,color){
 const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
}
function label(text,x,y){
 ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='#151c2c';ctx.strokeText(text,x,y);
 ctx.fillStyle='#ffe8bf';ctx.fillText(text,x,y);
}
function visionReach(origin,angle){
 const dx=Math.cos(angle),dy=Math.sin(angle),steps=24;
 for(let i=1;i<=steps;i++){
  const dist=sightRange*i/steps,x=origin.x+dx*dist,y=origin.y+dy*dist;
  if(x<0||y<0||x>world.w||y>world.h)return sightRange*(i-1)/steps;
  if(shelves.some(s=>x>=s.x&&x<=s.x+s.w&&y>=s.y&&y<=s.y+s.h))return sightRange*(i-1)/steps;
 }
 return sightRange;
}
function drawVision(guard){
 const origin=lampPoint(guard),slices=18;
 ctx.save();
 ctx.beginPath();
 ctx.moveTo(origin.x,origin.y);
 for(let i=0;i<=slices;i++){
  const angle=guard.angle-sightHalf+(sightHalf*2)*i/slices;
  const dist=visionReach(origin,angle);
  ctx.lineTo(origin.x+Math.cos(angle)*dist,origin.y+Math.sin(angle)*dist);
 }
 ctx.closePath();
 ctx.clip();
 const beam=ctx.createRadialGradient(origin.x,origin.y,10,origin.x,origin.y,sightRange);
 if(guard.chase){
  beam.addColorStop(0,'rgba(255,110,40,0.62)');
  beam.addColorStop(1,'rgba(255,70,20,0.08)');
 }else{
  beam.addColorStop(0,'rgba(255,214,90,0.58)');
  beam.addColorStop(1,'rgba(255,190,60,0.1)');
 }
 ctx.fillStyle=beam;
 ctx.fillRect(origin.x-sightRange,origin.y-sightRange,sightRange*2,sightRange*2);
 ctx.restore();
 ctx.beginPath();
 ctx.moveTo(origin.x,origin.y);
 for(let i=0;i<=slices;i++){
  const angle=guard.angle-sightHalf+(sightHalf*2)*i/slices;
  const dist=visionReach(origin,angle);
  ctx.lineTo(origin.x+Math.cos(angle)*dist,origin.y+Math.sin(angle)*dist);
 }
 ctx.closePath();
 ctx.strokeStyle=guard.chase?'rgba(255,150,70,0.95)':'rgba(255,226,130,0.9)';
 ctx.lineWidth=2;
 ctx.stroke();
}
function drawMine(mine){
 if(sprite('painted-mine',mine.x,mine.y,36,33))return;
 ctx.fillStyle='#24180f';ctx.beginPath();ctx.arc(mine.x,mine.y,11,0,7);ctx.fill();
 ctx.strokeStyle='#efbd52';ctx.lineWidth=2;ctx.beginPath();ctx.arc(mine.x,mine.y,11,0,7);ctx.stroke();
 ctx.strokeStyle='#f3d48a';ctx.lineWidth=1.5;
 ctx.beginPath();ctx.moveTo(mine.x,mine.y-7);ctx.lineTo(mine.x,mine.y+7);ctx.moveTo(mine.x-7,mine.y);ctx.lineTo(mine.x+7,mine.y);ctx.stroke();
}
const snow=Array.from({length:60},(_,i)=>[i*137.7%world.w,i*97.3%world.h,1+i%3]);
const yardEdges=freight?[.22,.77,.2,.73]:stable?[.18,.85,.25,.76]:[.08,.92,.15,.83];
function drawYard(){
 const yard=art.yard;
 if(!yard.complete||!yard.naturalWidth){
  ctx.fillStyle='#465365';ctx.fillRect(0,0,world.w,world.h);
  return;
 }
 // Keep the perimeter artwork around the expanded yard, with clear crossings between sections.
 const [left,right,top,bottom]=yardEdges;
 const columns=[0,left,right,1],rows=[0,top,bottom,1];
 const x=[0,left*yardSize.w,world.w-(1-right)*yardSize.w,world.w];
 const y=[0,top*yardSize.h,world.h-(1-bottom)*yardSize.h,world.h];
 for(let row=0;row<3;row++){
  for(let col=0;col<3;col++){
   ctx.drawImage(yard,columns[col]*yard.naturalWidth,rows[row]*yard.naturalHeight,
    (columns[col+1]-columns[col])*yard.naturalWidth,(rows[row+1]-rows[row])*yard.naturalHeight,
    x[col],y[row],x[col+1]-x[col],y[row+1]-y[row]);
  }
 }
}
function render(){
 const width=canvas.width,height=canvas.height;
 const zoom=YARD_ZOOM*Math.max(Math.min(width/370,height/460),height/yardSize.h,width/yardSize.w);
 const vw=width/zoom,vh=height/zoom;
 const mac=run.mac;
 const focusX=run.player.x+(mac?clamp((mac.x-run.player.x)*.5,-vw*.26,vw*.26):0);
 const focusY=run.player.y+(mac?clamp((mac.y-run.player.y)*.5,-vh*.19,vh*.19):0);
 camera.x=clamp(focusX-vw/2,0,Math.max(0,world.w-vw));
 camera.y=clamp(focusY-vh/2,0,Math.max(0,world.h-vh));
 const offsetX=Math.max(0,(vw-world.w)/2),offsetY=Math.max(0,(vh-world.h)/2);
 ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#101624';ctx.fillRect(0,0,width,height);
 ctx.setTransform(zoom,0,0,zoom,(offsetX-camera.x)*zoom,(offsetY-camera.y)*zoom);
 drawYard();
 for(const s of shelves){
  ctx.fillStyle='#10162475';ctx.fillRect(s.x+4,s.y+9,s.w,s.h);
  if(!sprite('shelf',s.x+s.w/2,s.y+s.h/2,s.w,s.h)){ctx.fillStyle='#774b34';ctx.fillRect(s.x,s.y,s.w,s.h);}
  if(secondHalf&&s.shelter)label('COVER',s.x+s.w/2,s.y-10);
 }
 if(secondHalf&&freight){
  label('SIGNAL HUT',465,95);
  label('SUPPLY SHED',1020,1090);
  label('INSPECTION POST',1730,105);
 }
 for(const mine of run.mines)if(!mine.spent)drawMine(mine);
 for(const light of run.lights){
  glow(light.x,light.y,light.r,'#fff1b8aa');
  ctx.strokeStyle='#fff6c888';ctx.lineWidth=2;ctx.beginPath();ctx.arc(light.x,light.y,light.r,0,7);ctx.stroke();
 }
 const exitReady=run.count===run.mail.length&&(!secondHalf||!stable||distance(run.rudolph,activeDepot)<65);
 const exitLabel=secondHalf?'NEW EXIT':stable?'SERVICE GATE':freight?'FREIGHT OFFICE':'MAIL HATCH';
 glow(activeDepot.x,activeDepot.y,52,exitReady?'#72f7c8aa':'#cf903f84');
 if((!stable||mode!=='escape')&&!sprite(stable?'painted-stable-gate':'painted-mail-hatch',activeDepot.x,activeDepot.y,65,55)){ctx.fillStyle=exitReady?'#3c806b':'#5b4e44';ctx.fillRect(activeDepot.x-24,activeDepot.y-18,48,36);}
 label(exitLabel+(exitReady?(stable&&mode!=='escape'?' · READY':' OPEN')
  :secondHalf&&stable?' · WAIT FOR RUDOLPH':' · LOCKED'),activeDepot.x,activeDepot.y-24);
 for(const item of run.hearts){
  if(item.taken)continue;
  if(sprite('painted-heart',item.x,item.y,37,34))continue;
  ctx.save();ctx.translate(item.x,item.y);
  ctx.fillStyle='#f06471';ctx.strokeStyle='#761e3c';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(0,10);ctx.bezierCurveTo(-26,-9,-8,-20,0,-9);
  ctx.bezierCurveTo(8,-20,26,-9,0,10);ctx.fill();ctx.stroke();ctx.restore();
 }
 for(const bone of run.bones){
  if(bone.taken)continue;
  glow(bone.x,bone.y,32,'#ffd39488');
  if(!sprite('painted-mac-bone',bone.x,bone.y,45,23))label('BONE',bone.x,bone.y);
 }
 for(const item of run.mail){
  if(item.taken)continue;
  if(stable&&!secondHalf&&item===run.mail[1]&&!run.mail[0].taken)continue;
  const lift=Math.sin(run.time*5+item.x)*4;
  glow(item.x,item.y,41,'#69fbd18a');
  if(!sprite('mail',item.x,item.y+lift,36,29)){ctx.fillStyle='#96feda';ctx.fillRect(item.x-15,item.y-10,30,20);}
  if(secondHalf)label(stable?'SERVICE SWITCH':freight?'NEW INTEL':item===run.mail[0]?'PATROL INTEL':item===run.mail[1]?'DETOUR INTEL':'SHORTCUT INTEL',item.x,item.y-24);
  else if(stable||freight)label(freight?'INTEL':item===run.mail[0]?'RUDOLPH’S STALL':item===run.mail[1]?'GATE KEY':'SUPPLY PARCEL',item.x,item.y-24);
 }
 if(run.mac){
  const mac=run.mac;
  const flip=Math.cos(mac.angle)<0;
  ctx.fillStyle='#13192770';ctx.beginPath();ctx.ellipse(mac.x,mac.y+7,20,7,0,0,7);ctx.fill();
  if(!paintedGait('painted-mac-stride',mac,mac.y+8,52,flip,!mac.returning,mac.returning?46:64)
   &&!sprite('painted-mac',mac.x,mac.y-13,76,51,flip))label('MAC',mac.x,mac.y);
 }
 for(const print of run.prints){
  ctx.fillStyle='rgba(35,48,71,'+Math.min(.28,(print.until-run.time)*.12)+')';
  ctx.beginPath();ctx.ellipse(print.x,print.y,5,2.8,print.angle,0,7);ctx.fill();
 }
 const visibleGuards=run.guards.filter(g=>g.x>=camera.x-sightRange&&g.x<=camera.x+vw+sightRange
  &&g.y>=camera.y-sightRange&&g.y<=camera.y+vh+sightRange);
 for(const g of visibleGuards)if(!g.fleeing)drawVision(g);
 for(const g of visibleGuards){
  const lamp=lampPoint(g);
  const beam=g.chase?'#ff8a3d99':'#ffc16b80';
  const flip=Math.cos(g.angle)<0;
  glow(lamp.x,lamp.y,16,beam);
  if(!paintedGait('painted-guard-stride',g,g.y+10,59,flip,g.chase||g.fleeing,g.chase||g.fleeing?56:37)){
   sprite('guard',g.x,g.y-11,49,55,flip);
  }
 }
 if(secondHalf&&!freight&&!stable&&!run.mac&&run.macUses>0){
  const target=nearestGuard(run.player);
  if(target){
   ctx.strokeStyle='#ffdc7f';ctx.lineWidth=3;ctx.beginPath();ctx.arc(target.x,target.y,28,0,Math.PI*2);ctx.stroke();
   label('MAC TARGET '+(run.guards.indexOf(target)+1),target.x,target.y-45);
  }
 }
 const p=run.player;
 if(secondHalf&&stable&&run.rudolph){
  const companion=run.rudolph;
  sprite('rudolph',companion.x,companion.y-14,85,57,Math.cos(companion.angle)<0);
  label(companion.waiting?'RUDOLPH · WAITING':'RUDOLPH',companion.x,companion.y-43);
 }
 if(mode==='escape'){
  const phase=escapeTime/2;
  sprite('rudolph',depot.x-98+phase*150,depot.y-4-Math.abs(Math.sin(escapeTime*12))*8,100,67);
 }
 const stunned=p.stunnedUntil>run.time;
 if(stunned||p.shield<=run.time||reducedMotion.matches||Math.floor(run.time*12)%2===0){
  ctx.fillStyle='#13192791';ctx.beginPath();ctx.ellipse(p.x,p.y+10,18,7,0,0,7);ctx.fill();
  const flip=p.dirX<0;
  if(stunned){
   if(!sprite('painted-shock',p.x,p.y-18,59,68,flip))sprite('elf',p.x,p.y-14,68,45,flip);
  }else if(!paintedGait('painted-trent-stride',p,p.y+10,59,flip,false,48)){
   sprite('elf',p.x,p.y-14,68,45,flip);
  }
  if(reducedMotion.matches&&p.shield>run.time){
   ctx.strokeStyle='#ffce8b';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(p.x,p.y+10,20,9,0,0,7);ctx.stroke();
  }
 }
 for(const [x0,y0,r] of snow){
  if(reducedMotion.matches&&r>1)continue;
  const x=(x0+run.time*r*15)%world.w,y=(y0+run.time*r*24)%world.h;
  ctx.fillStyle='rgba(235,246,255,'+(.14+r*.13)+')';ctx.beginPath();ctx.arc(x,y,r*.65,0,7);ctx.fill();
 }
 if(run.flash>0){
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle='rgba(255,244,214,'+(run.flash*0.5)+')';
  ctx.fillRect(0,0,width,height);
 }
 if(run.noticeUntil>run.time){
  const css=canvas.getBoundingClientRect();
  const headerBottom=document.querySelector('header').getBoundingClientRect().bottom-css.top;
  const viewY=clamp((headerBottom/Math.max(css.height,1))*vh+16,20,vh-20);
  ctx.setTransform(zoom,0,0,zoom,0,0);label(run.notice,vw/2,viewY);
 }
}
function resize(){
 const b=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
 canvas.width=Math.max(1,Math.round(b.width*dpr));canvas.height=Math.max(1,Math.round(b.height*dpr));
}
window.addEventListener('resize',resize);
function frame(now){
 const dt=last?Math.min((now-last)/1000,.04):0;last=now;
 if(mode==='play'&&!window.TrentGameOrientation?.blocked())update(dt);
 if(mode==='escape'&&!window.TrentGameOrientation?.blocked()){
  escapeTime+=dt;
  if(escapeTime>=2)finishDelivery();
 }
 render();requestAnimationFrame(frame);
}
reset();resize();requestAnimationFrame(frame);
