'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'chapter-2', 'game.js'), 'utf8');
const baseline = process.env.YARD_BASELINE && fs.readFileSync(process.env.YARD_BASELINE, 'utf8');
const trace = `
window.firstTrace = () => {
  reset(); mode='play';
  const frames=[];
  for(let i=0;i<600&&mode==='play';i++){
    run.player.shield=run.time+100;
    update(.05);
    if(i%120===119)frames.push(JSON.stringify({player:run.player,guards:run.guards,lights:run.lights,mail:run.mail,time:run.time}));
  }
  return frames;
};
`;
const hooks = `
window.yardTest = {
 snapshot:()=>({mode,secondHalf,midpointTime,hull:run.player.hull,macUses:run.macUses,count:run.count,
  mail:run.mail.map(m=>({x:m.x,y:m.y,taken:m.taken})),player:{x:run.player.x,y:run.player.y},
  companion:run.rudolph&&{x:Math.round(run.rudolph.x),y:Math.round(run.rudolph.y),waiting:run.rudolph.waiting},
  target:run.guards.indexOf(nearestGuard(run.player)),macTarget:run.mac&&run.guards.indexOf(run.mac.target)}),
 oldEnd:(elapsed=0)=>{
  run.time=elapsed;
  run.mail.forEach(item=>item.taken=true);run.count=run.mail.length;
  run.player.x=depot.x;run.player.y=depot.y;run.player.shield=run.time+100;
  update(0);
  if(mode==='escape'){
   last=100;
   for(let i=1;i<=55&&mode==='escape';i++)frame(100+i*40);
  }
 },
 fail:()=>{
  run.player.hull=1;run.player.shield=0;
  const p=run.player;
  run.guards=[makeGuard([[p.x,p.y],[p.x+50,p.y]])];
  update(0);
 },
 blockCompanion:()=>{
  const r=run.rudolph;run.player.x=r.x+100;
  run.lights[0].x=r.x;run.lights[0].y=r.y;
  run.lights[0].route=[[r.x,r.y],[r.x,r.y]];run.lights[0].index=1;
  update(.05);
 },
 freeCompanion:()=>{
  run.lights[0].x=1000;run.lights[0].y=100;
  run.lights[0].route=[[1000,100],[1000,100]];run.lights[0].index=1;
  update(.05);
 },
 drive:(limit,firstOnly=false)=>{
  let waypoint=null,previous=null,nextPlan=0,elapsed=0,escort=false;
  for(let i=0;i<limit*20&&mode==='play';i++){
   const p=run.player;
   p.shield=run.time+5;
   if(secondHalf&&stable&&run.rudolph&&run.rudolph.waiting&&run.macUses>0&&!run.mac&&run.guards.some(g=>!g.fleeing&&distance(g,run.rudolph)<95))sendMac();
   if(secondHalf&&stable&&run.rudolph){
    if(distance(p,activeDepot)<35&&distance(run.rudolph,activeDepot)>=65)escort=true;
    if(distance(p,run.rudolph)<65)escort=false;
   }
   const chaser=secondHalf&&stable&&run.guards.find(g=>g.spotlightChase&&!g.fleeing&&distance(g,run.rudolph)<140);
   const target=chaser||(run.mail.find(m=>!m.taken)||(escort?run.rudolph:activeDepot));
   if(target!==previous||run.time>=nextPlan||!waypoint||distance(p,waypoint)<8){
    waypoint=clearPath(p,target,radius)?target:nextWaypoint(p,target,radius);
    nextPlan=run.time+.4;previous=target;
   }
   const dx=waypoint.x-p.x,dy=waypoint.y-p.y,d=Math.hypot(dx,dy);
   stick=d>8?{dx:dx/d,dy:dy/d}:null;
   update(.05);elapsed+=.05;
   if(firstOnly&&mode==='escape'){
    escapeTime=2;finishDelivery();elapsed+=2;
   }
   if(firstOnly&&secondHalf)break;
  }
  stick=null;render();
  return elapsed;
 },
 targetForMac:()=>run.guards.indexOf(nearestGuard(run.player)),
 takeBone:()=>{run.player.x=run.bones[0].x;run.player.y=run.bones[0].y;update(0);}
};
`;
const injected = source + trace + hooks;
const mime = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
 const url = new URL(req.url, 'http://127.0.0.1');
 if (url.pathname === '/test-parent') {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{width:844px;height:390px;border:0}</style>' +
   '<script>window.messages=[];addEventListener("message",e=>messages.push({origin:e.origin,data:e.data}))</script>' +
   '<iframe src="/chapter-2/?stage=freight-gate&runId=test-run"></iframe>');
  return;
 }
 if (url.pathname === '/chapter-2/game.js') {
  res.writeHead(200, { 'Content-Type': 'application/javascript' });
  res.end(baseline && (req.headers.referer || '').includes('baseline=1') ? baseline + trace : injected);
  return;
 }
 const requested = path.resolve(root, '.' + decodeURIComponent(url.pathname));
 if (requested !== root && !requested.startsWith(root + path.sep)) return res.writeHead(403).end();
 const target = fs.existsSync(requested) && fs.statSync(requested).isDirectory()
  ? path.join(requested, 'index.html') : requested;
 fs.readFile(target, (error, data) => {
  if (error) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' });
  res.end(data);
 });
});
async function start(page) {
 await page.locator('#start').tap();
 await page.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
 await page.waitForFunction(() => yardTest.snapshot().mode === 'play', null, { polling: 50 });
}
(async () => {
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const browser = await webkit.launch({ headless: true });
 try {
  const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 844, height: 390 } });
  await context.addInitScript(() => {
   window.requestAnimationFrame = () => 0;
   Object.defineProperty(window, 'orientation', { value: 0, writable: true, configurable: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  if (baseline) {
   for (const stage of ['freight-gate', '', 'the-stable-escape']) {
    const before = await context.newPage(), after = await context.newPage();
    await before.goto(`${base}/chapter-2/?stage=${stage}&baseline=1`);
    await after.goto(`${base}/chapter-2/?stage=${stage}`);
    assert.deepEqual(await after.evaluate(() => firstTrace()), await before.evaluate(() => firstTrace()));
    await before.close(); await after.close();
   }
   for (const stage of ['freight-gate', '', 'the-stable-escape']) {
    const page = await context.newPage();
    await page.goto(`${base}/chapter-2/?stage=${stage}`);
    await start(page);
    const first = await page.evaluate(() => yardTest.drive(240,true));
    const state = await page.evaluate(() => yardTest.snapshot());
    assert.equal(state.secondHalf,true,JSON.stringify(state));
    const second = await page.evaluate(() => yardTest.drive(240));
    assert.equal((await page.evaluate(() => yardTest.snapshot())).mode,'won', JSON.stringify(await page.evaluate(() => yardTest.snapshot())));
    console.log(`Pacing ${stage || 'main yard'}: first ${first.toFixed(1)}s, second ${second.toFixed(1)}s, ratio ${(second/first).toFixed(2)} (invulnerable route bot).`);
    await page.close();
   }
   console.log('Special Delivery first-half simulations match the supplied baseline.');
  }
  for (const stage of ['freight-gate', '', 'the-stable-escape']) {
   const page = await context.newPage(), errors = [];
   page.on('pageerror', error => errors.push(error.message));
   await page.goto(`${base}/chapter-2/?stage=${stage}`);
   await start(page);
   await page.evaluate(() => { window.completionEvents=0;addEventListener('special-delivery:complete',()=>completionEvents++);yardTest.oldEnd(37); });
   let state = await page.evaluate(() => yardTest.snapshot());
   assert.equal(state.secondHalf, true, JSON.stringify(state));
   assert.equal(state.hull, 3);
   assert.equal(state.macUses, stage === 'the-stable-escape' ? 4 : 2);
   assert.equal(await page.evaluate(() => completionEvents), 0);
   await page.locator('#pause').tap();
   await page.locator('#start').tap();
   await page.evaluate(() => yardTest.fail());
   assert.equal(await page.locator('#start').textContent(), 'Retry checkpoint');
   await page.locator('#start').tap();
   state = await page.evaluate(() => yardTest.snapshot());
   assert.equal(state.secondHalf, true);
   assert.equal(state.hull, 3);
   assert.equal(state.count, 0);
   assert.equal(state.midpointTime, 37);
   const duration = await page.evaluate(() => yardTest.drive(240));
   state = await page.evaluate(() => yardTest.snapshot());
   assert.equal(state.mode, 'won', JSON.stringify(state));
   assert.equal(await page.evaluate(() => completionEvents), 1);
   console.log(`Special Delivery ${stage || 'main yard'} second half: ${duration.toFixed(1)}s (invulnerable route bot).`);
   assert.deepEqual(errors, []);
   await page.close();
  }
  const mac = await context.newPage();
  await mac.goto(`${base}/chapter-2/?practiceHalf=second`);
  await start(mac);
  const target = await mac.evaluate(() => yardTest.targetForMac());
  assert.equal(await mac.locator('#mac-target').textContent(), 'MAC TARGET: GUARD ' + (target + 1));
  await mac.locator('#send-mac').tap();
  assert.equal((await mac.evaluate(() => yardTest.snapshot())).macTarget, target);
  await mac.evaluate(() => yardTest.takeBone());
  assert.equal((await mac.evaluate(() => yardTest.snapshot())).macUses, 2);
  await mac.close();
  const rudolph = await context.newPage();
  await rudolph.goto(`${base}/chapter-2/?stage=the-stable-escape&practiceHalf=second`);
  await start(rudolph);
  await rudolph.evaluate(() => yardTest.blockCompanion());
  assert.equal((await rudolph.evaluate(() => yardTest.snapshot())).companion.waiting, true);
  await rudolph.evaluate(() => yardTest.freeCompanion());
  assert.equal((await rudolph.evaluate(() => yardTest.snapshot())).companion.waiting, false);
  await rudolph.close();
  const parent = await context.newPage();
  await parent.goto(`${base}/test-parent`);
  const frame = parent.frame({ url: /\/chapter-2\/\?/ });
  await frame.locator('#start').tap();
  await frame.evaluate(() => { window.orientation=90;window.dispatchEvent(new Event('orientationchange')); });
  await frame.waitForFunction(() => yardTest.snapshot().mode === 'play', null, { polling: 50 });
  await frame.evaluate(() => yardTest.oldEnd());
  assert.equal(await parent.evaluate(() => messages.filter(m => m.data.type === 'special-delivery:complete').length), 0);
  await frame.evaluate(() => yardTest.drive(240));
  await parent.waitForFunction(() => messages.some(m => m.data.type === 'special-delivery:complete'), null, { polling: 50 });
  const completed = await parent.evaluate(() => messages.filter(m => m.data.type === 'special-delivery:complete'));
  assert.equal(completed.length, 1);
  assert.equal(completed[0].origin, base);
  assert.equal(completed[0].data.runId, 'test-run');
  assert.equal(completed[0].data.detail.postcards, 6);
  await parent.close();
  await context.route(/\.(mp3|mp4|wav|m4a)(\?.*)?$/, route => route.fulfill({ status: 204 }));
  const menu = await context.newPage(), menuErrors = [];
  menu.on('pageerror', error => menuErrors.push(error.message));
  await menu.setViewportSize({ width: 390, height: 844 });
  await menu.goto(`${base}/`);
  await menu.locator('#pin').fill(await menu.evaluate(() => TEST_PIN));
  await menu.locator('#campaign-start').click();
  await menu.locator('#test-mode').click();
  const row = menu.locator('.chapter-menu-row').nth(4);
  const savedPin = await menu.evaluate(() => localStorage.getItem(PIN_KEY));
  for (let level = 0; level < 3; level++) {
   for (const half of ['first', 'second']) {
    await row.locator('.chapter-level').selectOption(String(level));
    await row.locator('.chapter-half').selectOption(half);
    await row.locator('.chapter-minigame').click();
    await menu.evaluate(() => introDone());
    await menu.waitForFunction(value => {
     const frame = document.querySelector('#game');
     return frame.contentWindow && frame.contentWindow.location.search.includes('practiceHalf=' + value);
    }, half, { polling: 50 });
    const game = menu.frames().find(frame => frame.url().includes('practiceHalf=' + half));
    await game.locator('#start').tap();
    await menu.setViewportSize({ width: 844, height: 390 });
    await menu.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
    await game.waitForFunction(() => yardTest.snapshot().mode === 'play', null, { polling: 50 });
    assert.equal((await game.evaluate(() => yardTest.snapshot())).secondHalf, half === 'second');
    const finish = half === 'first' ? game.evaluate(() => yardTest.oldEnd()) : game.evaluate(() => yardTest.drive(240));
    await finish.catch(async error => {
     if (!await menu.getByRole('heading', { name: 'Chapter menu' }).isVisible()) throw error;
    });
    await menu.getByRole('heading', { name: 'Chapter menu' }).waitFor();
    assert.equal(await menu.evaluate(() => localStorage.getItem(PIN_KEY)), savedPin);
    await menu.setViewportSize({ width: 390, height: 844 });
    await menu.evaluate(() => { window.orientation = 0; window.dispatchEvent(new Event('orientationchange')); });
   }
  }
  assert.deepEqual(menuErrors, []);
  await menu.close();
  await context.close();
  console.log('Special Delivery iPhone-sized WebKit continuation tests passed.');
 } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
