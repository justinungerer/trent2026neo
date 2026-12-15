'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'shelf-escape', 'game.js'), 'utf8');
const baseline = process.env.SHELF_BASELINE && fs.readFileSync(process.env.SHELF_BASELINE, 'utf8');
const trace = `
window.firstTrace=()=>{
 let seed=123456;Math.random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
 start();const frames=[];
 for(let i=0;i<600;i++){
  player.shield=100;keys.clear();keys.add('d');
  if(hurdles.some(h=>h.x>player.x&&h.x-player.x<80&&player.y<h.clear))keys.add('w');
  update(.02);
  if(i%100===99)frames.push(JSON.stringify({state,player,guards,shots,guardShots,documents,relays,elapsed,ammo}));
 }
 return frames;
};`;
const hooks = `
window.shelfTest={
 snapshot:()=>({state,secondHalf,player:{x:player.x,y:player.y,hp:player.hp,onPlatform:player.onPlatform},
  ammo,startingAmmo,elapsed,shotsUsed,continuation,guards:guards.length,session}),
 midpoint:()=>{exitKeyFound=true;player.x=exitX;tryEscape('old','old')},
 fail:()=>{player.hp=0;player.dying=.5;update(.4)},
 finish:()=>{guards=[];if(secondHalf){continuation.packageFound=true;continuation.keyFound=true;continuation.orders=[true,true];continuation.bell=true;player.x=continuation.exit;update(0)}
  else{exitKeyFound=true;player.x=exitX;tryEscape('old','old')}},
 step:(n=1)=>{for(let i=0;i<n;i++)update(.02)},
 setPlatform:()=>{guards=[];player.x=2000;player.y=110;player.vy=0;player.onPlatform=true},
 setLossResources:()=>{player.hp=1;ammo=0},
 drive:()=>{
  let first=0,second=0,steps=0;
  while(state==='playing'&&steps++<50000){
   guards=[];player.shield=10;ammo=maxAmmo;keys.clear();
   const target=missionTarget();let goal=target.x;
   if(secondHalf&&!cell&&!dispatch&&continuation.orders.every(Boolean)&&!continuation.shortcut&&player.x>6000)goal=6800;
   const dir=Math.sign(goal-player.x);if(Math.abs(goal-player.x)>3)keys.add(dir>0?'d':'a');
   if(hurdles.some(h=>Math.sign(h.x-player.x)===dir&&Math.abs(h.x-player.x)<85&&player.y<h.clear))keys.add('w');
   if((target.hint==='ALARM RELAY'&&Math.abs(player.x-target.x)<32)
    ||(!secondHalf&&cell&&!packageFound&&Math.abs(player.x-secretPackageX)<32)
    ||(secondHalf&&cell&&!continuation.packageFound&&Math.abs(player.x-3000)<32))keys.add('w');
   if(secondHalf&&!cell&&!dispatch){
    if(!continuation.orders[0]&&player.onPlatform)keys.add('s');
    if(continuation.orders[0]&&!continuation.orders[1]&&!player.onPlatform&&player.y===0
      &&player.x>continuation.platform.left&&player.x<continuation.platform.right)keys.add('w');
    if(goal===6800&&Math.abs(player.x-goal)<35)keys.add('s');
   }
   if(!secondHalf&&target.action==='shoot'&&Math.abs(player.x-target.x)<12&&!spaceWasDown)keys.add(' ');
   const wasSecond=secondHalf;update(.02);if(wasSecond)second+=.02;else first+=.02;
  }
  return {state,first,second,steps,x:player.x,target:missionTarget(),continuation};
 }
};`;
const mime = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((req, res) => {
 const url = new URL(req.url, 'http://127.0.0.1');
 if (url.pathname === '/test-parent') {
  const base = `http://127.0.0.1:${server.address().port}`;
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(`<meta name="viewport" content="width=device-width,initial-scale=1"><script>
   window.messages=[];addEventListener('message',e=>{messages.push({origin:e.origin,data:e.data});
    if(e.data.type==='trent:ready')e.source.postMessage({type:'trent:init',version:1,runId:'test-run'},e.origin)});
   </script><iframe style="width:844px;height:390px;border:0" src="/shelf-escape/?stage=out-of-the-cell&parentOrigin=${encodeURIComponent(base)}"></iframe>`);
  return;
 }
 if (url.pathname === '/shelf-escape/game.js') {
  const isBaseline = baseline && (req.headers.referer || '').includes('baseline=1');
  res.writeHead(200, { 'Content-Type': 'application/javascript' });
  res.end((isBaseline ? baseline : source) + trace + (isBaseline ? '' : hooks));
  return;
 }
 const requested = path.resolve(root, '.' + decodeURIComponent(url.pathname));
 if (requested !== root && !requested.startsWith(root + path.sep)) return res.writeHead(403).end();
 const target = fs.existsSync(requested) && fs.statSync(requested).isDirectory() ? path.join(requested, 'index.html') : requested;
 fs.readFile(target, (error, data) => {
  if (error) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' });
  res.end(data);
 });
});
async function start(page) {
 await page.locator('#action').tap();
 await page.evaluate(() => {window.orientation=90;window.dispatchEvent(new Event('orientationchange'));});
 await page.waitForFunction(() => shelfTest.snapshot().state === 'playing', null, {polling:50});
}
(async () => {
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const browser = await webkit.launch({headless:true});
 try {
  const context = await browser.newContext({...devices['iPhone 13'], viewport:{width:844,height:390}});
  await context.addInitScript(() => {
   window.requestAnimationFrame=()=>0;
   Object.defineProperty(window,'orientation',{value:0,writable:true,configurable:true});
  });
  await context.route(/\.(mp3|mp4|wav|m4a)(\?.*)?$/, route => route.fulfill({status:204}));
  const base=`http://127.0.0.1:${server.address().port}`;
  for(const stage of ['out-of-the-cell','','the-last-dispatch']){
   if(baseline){
    const before=await context.newPage(),after=await context.newPage();
    await before.goto(`${base}/shelf-escape/?stage=${stage}&practiceHalf=first&baseline=1`);
    await after.goto(`${base}/shelf-escape/?stage=${stage}&practiceHalf=first`);
    assert.deepEqual(await after.evaluate(()=>firstTrace()),await before.evaluate(()=>firstTrace()));
    await before.close();await after.close();
   }
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.goto(`${base}/shelf-escape/?stage=${stage}&charges=2&ribbon=plain`);
   await start(page);
   await page.evaluate(()=>{shelfTest.setLossResources();shelfTest.midpoint()});
   let s=await page.evaluate(()=>shelfTest.snapshot());
   assert.equal(s.secondHalf,true);assert.equal(s.player.hp,3);assert.equal(s.ammo,6);
   await page.evaluate(()=>shelfTest.fail());
   assert.equal((await page.evaluate(()=>shelfTest.snapshot())).state,'lost');
   await page.locator('#action').tap();
   s=await page.evaluate(()=>shelfTest.snapshot());
   assert.equal(s.secondHalf,true);assert.equal(s.player.hp,3);assert.equal(s.ammo,6);
   await page.locator('#pause').tap();
   await page.locator('#action').tap();
   assert.equal((await page.evaluate(()=>shelfTest.snapshot())).secondHalf,true);
   await page.evaluate(()=>shelfTest.finish());
   assert.equal((await page.evaluate(()=>shelfTest.snapshot())).state,'won');
   assert.deepEqual(errors,[]);
   await page.close();
   const pace=await context.newPage();
   await pace.goto(`${base}/shelf-escape/?stage=${stage}`);
   await start(pace);
   const timing=await pace.evaluate(()=>shelfTest.drive());
   assert.equal(timing.state,'won',JSON.stringify(timing));
   console.log(`Shelf ${stage || 'depot-orders'}: first ${timing.first.toFixed(1)}s, second ${timing.second.toFixed(1)}s, ratio ${(timing.second/timing.first).toFixed(2)} (movement bot, guards disabled).`);
   await pace.close();
  }
  const touch=await context.newPage();
  await touch.goto(`${base}/shelf-escape/?practiceHalf=second`);
  await start(touch);
  await touch.evaluate(()=>shelfTest.setPlatform());
  await touch.locator('#jump').tap();
  await touch.evaluate(()=>shelfTest.step());
  assert.ok((await touch.evaluate(()=>shelfTest.snapshot())).player.y>110);
  await touch.close();
  const parent=await context.newPage();
  await parent.goto(`${base}/test-parent`);
  const frame=parent.frame({url:/shelf-escape/});
  await start(frame);
  await frame.waitForFunction(()=>shelfTest.snapshot().session?.runId==='test-run',null,{polling:50});
  await frame.evaluate(()=>shelfTest.midpoint());
  assert.equal(await parent.evaluate(()=>messages.filter(m=>m.data.type==='trent:complete').length),0);
  await frame.evaluate(()=>shelfTest.finish());
  await frame.locator('#action').tap();
  await parent.waitForFunction(()=>messages.some(m=>m.data.type==='trent:complete'),null,{polling:50});
  const messages=await parent.evaluate(()=>messages.filter(m=>m.data.type==='trent:complete'));
  assert.equal(messages.length,1);assert.equal(messages[0].origin,base);assert.equal(messages[0].data.runId,'test-run');
  await parent.close();
  const menu=await context.newPage(),menuErrors=[];
  menu.on('pageerror',error=>menuErrors.push(error.message));
  await menu.setViewportSize({width:390,height:844});await menu.goto(`${base}/`);
  await menu.locator('#pin').fill(await menu.evaluate(()=>TEST_PIN));
  await menu.locator('#campaign-start').click();await menu.locator('#test-mode').click();
  const row=menu.locator('.chapter-menu-row').nth(6);
  const savedPin=await menu.evaluate(()=>localStorage.getItem(PIN_KEY));
  for(let level=0;level<3;level++)for(const half of ['first','second']){
   await row.locator('.chapter-level').selectOption(String(level));
   await row.locator('.chapter-half').selectOption(half);
   await row.locator('.chapter-minigame').click();await menu.evaluate(()=>introDone());
   await menu.waitForFunction(value=>document.querySelector('#game').contentWindow.location.search.includes('practiceHalf='+value),half,{polling:50});
   const game=menu.frames().find(frame=>frame.url().includes('practiceHalf='+half));
   await game.locator('#action').tap();
   await menu.setViewportSize({width:844,height:390});
   await menu.evaluate(()=>{window.orientation=90;window.dispatchEvent(new Event('orientationchange'));});
   await game.waitForFunction(()=>shelfTest.snapshot().state==='playing',null,{polling:50});
   assert.equal((await game.evaluate(()=>shelfTest.snapshot())).secondHalf,half==='second');
   await game.evaluate(()=>shelfTest.finish());
   await game.locator('#action').tap().catch(async error=>{
    if(!await menu.getByRole('heading',{name:'Chapter menu'}).isVisible())throw error;
   });
   await menu.getByRole('heading',{name:'Chapter menu'}).waitFor();
   assert.equal(await menu.evaluate(()=>localStorage.getItem(PIN_KEY)),savedPin);
   await menu.setViewportSize({width:390,height:844});
   await menu.evaluate(()=>{window.orientation=0;window.dispatchEvent(new Event('orientationchange'));});
  }
  assert.deepEqual(menuErrors,[]);
  await menu.close();await context.close();
  console.log('Shelf Operative iPhone-sized WebKit continuation tests passed.');
 } finally {await browser.close();server.close()}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
