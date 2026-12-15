'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'switch-tower', 'game.js'), 'utf8');
const baseline = process.env.TOWER_BASELINE && fs.readFileSync(process.env.TOWER_BASELINE, 'utf8');
const trace = `
window.firstTrace = () => {
  let seed=123456; Math.random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
  beginRun(); const frames=[];
  for(let i=0;i<600;i++){
    levers=currentPattern().slice(); updateTrain(.05);
    soldiers.forEach(s=>updateSoldier(s,.05));
    if(i%100===99)frames.push(JSON.stringify({state,patternIndex,departures,misses,trainX,levers,soldiers}));
  }
  return frames;
};`;
const hooks = `
window.towerTest = {
 snapshot:()=>({state,secondHalf,patternIndex,departures,misses,missLimit,levers:levers.slice(),
  pattern:currentPattern().slice(),patterns:PATTERNS.map(p=>p.slice()),trainX,highlightedLever,highlightTime,
  soldiers:soldiers.map(s=>({lever:s.lever,timer:s.timer}))}),
 step:(dt=.05)=>{if(playingMotion())updateTrain(dt);soldiers.forEach(s=>updateSoldier(s,dt));renderHud();},
 oldEnd:()=>{while(!secondHalf&&state!=='win'){state='depart';trainX=VIEW_W+31;updateTrain(0)}renderHud();},
 finish:()=>{while(state!=='win'){state='depart';trainX=VIEW_W+31;updateTrain(0)}renderHud();},
 fail:()=>{misses=missLimit-1;state='approach';trainX=SWITCH_X-TRAIN_W;switchGrace=0;
  levers=currentPattern().slice();levers[0]=1-levers[0];updateTrain(0);updateTrain(1);renderHud();},
 depart:()=>{state='depart';trainX=VIEW_W+31;updateTrain(0);renderHud();},
 guard:()=>{soldiers.forEach(s=>{s.timer=.5;s.lever=-1;updateSoldier(s,.01)});renderHud();},
 drive:()=>{
  let first=0,second=0;
  while(state!=='win'&&first+second<500){
   const wasSecond=secondHalf;levers=currentPattern().slice();updateTrain(.05);
   soldiers.forEach(s=>updateSoldier(s,.05));
   if(wasSecond)second+=.05;else first+=.05;
  }
  renderHud();return {first,second,state};
 }
};`;
function inject(code, additions) {
 const end = code.lastIndexOf('})();');
 assert.notEqual(end, -1);
 return code.slice(0, end) + additions + '\n' + code.slice(end);
}
const mime = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
 const url = new URL(req.url, 'http://127.0.0.1');
 if (url.pathname === '/test-parent') {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><iframe style="width:844px;height:390px;border:0" src="/switch-tower/?stage=clear-the-points&runId=test-run"></iframe>' +
   '<script>window.messages=[];addEventListener("message",e=>messages.push({origin:e.origin,data:e.data}))</script>');
  return;
 }
 if (url.pathname === '/switch-tower/game.js') {
  res.writeHead(200, { 'Content-Type': 'application/javascript' });
  const isBaseline = baseline && (req.headers.referer || '').includes('baseline=1');
  res.end(inject(isBaseline ? baseline : source, trace + (isBaseline ? '' : hooks)));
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
 await page.locator('#start').tap();
 await page.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
 await page.waitForFunction(() => towerTest.snapshot().state === 'approach');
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
  await context.route(/\.(mp3|mp4|wav|m4a)(\?.*)?$/, route => route.fulfill({ status: 204 }));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const stage of ['clear-the-points', '', 'send-the-rescue-train']) {
   if (baseline) {
    const before = await context.newPage(), after = await context.newPage();
    await before.goto(`${base}/switch-tower/?stage=${stage}&baseline=1`);
    await after.goto(`${base}/switch-tower/?stage=${stage}`);
    assert.deepEqual(await after.evaluate(() => firstTrace()), await before.evaluate(() => firstTrace()));
    await before.close(); await after.close();
   }
   const page = await context.newPage(), errors = [];
   page.on('pageerror', error => errors.push(error.message));
   await page.goto(`${base}/switch-tower/?stage=${stage}&sequence=1&runId=test-run&bonus=2`);
   await start(page);
   await page.evaluate(() => { window.events=0;addEventListener('switch-tower:complete',()=>events++);towerTest.oldEnd(); });
   let state = await page.evaluate(() => towerTest.snapshot());
   assert.equal(state.secondHalf, true);
   assert.equal(state.misses, 0);
   assert.equal(state.missLimit, stage === 'send-the-rescue-train' ? 6 : 5);
   assert.equal(await page.evaluate(() => events), 0);
   await page.locator('#pause').tap();
   await page.locator('#restart').tap();
   assert.equal((await page.evaluate(() => towerTest.snapshot())).secondHalf, true);
   await page.evaluate(() => towerTest.fail());
   assert.equal(await page.locator('#lose-copy').textContent(), `${state.missLimit} trains lost. Retry from the checkpoint.`);
   await page.locator('#retry-lose').tap();
   state = await page.evaluate(() => towerTest.snapshot());
   assert.equal(state.secondHalf, true);
   assert.equal(state.misses, 0);
   assert.equal(state.departures, 0);
   await page.evaluate(() => towerTest.finish());
   assert.equal(await page.evaluate(() => events), 1);
   assert.deepEqual(errors, []);
   await page.close();

   const pacing = await context.newPage();
   await pacing.goto(`${base}/switch-tower/?stage=${stage}`);
   await start(pacing);
   const result = await pacing.evaluate(() => towerTest.drive());
   assert.equal(result.state, 'win');
   console.log(`Switch Tower ${stage || 'tower-routes'} auto-match: ${result.first.toFixed(1)}s / ${result.second.toFixed(1)}s, ratio ${(result.second/result.first).toFixed(2)}.`);
   await pacing.close();
  }
  const inspection = await context.newPage();
  await inspection.goto(`${base}/switch-tower/?stage=clear-the-points&practiceHalf=second`);
  await start(inspection);
  const inspectionState = await inspection.evaluate(() => towerTest.snapshot());
  const differences = inspectionState.patterns.slice(1).map((p, i) => p.filter((v, j) => v !== inspectionState.patterns[i][j]).length);
  assert.deepEqual(differences, [1, 1, 2]);
  await inspection.locator('#lever-0').tap();
  assert.equal((await inspection.evaluate(() => towerTest.snapshot())).highlightedLever, 0);
  assert.ok((await inspection.evaluate(() => towerTest.snapshot())).highlightTime > 0);
  await inspection.close();
  const preview = await context.newPage();
  await preview.goto(`${base}/switch-tower/?practiceHalf=second`);
  await start(preview);
  const initialPreview = await preview.locator('#next-pattern').textContent();
  await preview.evaluate(() => towerTest.step(.05));
  assert.equal(await preview.locator('#next-pattern').textContent(), initialPreview);
  const previousPattern = (await preview.evaluate(() => towerTest.snapshot())).pattern;
  await preview.evaluate(() => towerTest.depart());
  assert.notEqual(await preview.locator('#next-pattern').textContent(), initialPreview);
  const diffCount = (await preview.evaluate(() => towerTest.snapshot())).pattern.filter((v, i) => v !== previousPattern[i]).length;
  assert.ok(diffCount >= 1);
  await preview.close();
  const rescue = await context.newPage();
  await rescue.goto(`${base}/switch-tower/?stage=send-the-rescue-train&practiceHalf=second`);
  await start(rescue);
  let r = await rescue.evaluate(() => towerTest.snapshot());
  assert.deepEqual(r.levers, r.pattern);
  assert.equal(r.soldiers.length, 2);
  await rescue.evaluate(() => {towerTest.depart();towerTest.depart();towerTest.depart();towerTest.guard();});
  r = await rescue.evaluate(() => towerTest.snapshot());
  assert.equal(r.soldiers.length, 2);
  assert.ok(r.soldiers.every(s => s.lever >= 0));
  assert.notEqual(r.soldiers[0].lever, r.soldiers[1].lever);
  assert.match(await rescue.locator('#sabotage-warning').textContent(), /GUARD 1: LEVER \d · GUARD 2: LEVER \d · LAMP OUT/);
  await rescue.evaluate(() => {towerTest.depart();towerTest.guard();});
  assert.match(await rescue.locator('#sabotage-warning').textContent(), /LAMP RESTORED/);
  await rescue.evaluate(() => {towerTest.depart();towerTest.depart();});
  assert.equal(await rescue.locator('#rescue-alert').isVisible(), true);
  await rescue.close();
  const parent = await context.newPage();
  await parent.goto(`${base}/test-parent`);
  const frame = parent.frame({ url: /switch-tower/ });
  await start(frame);
  await frame.evaluate(() => towerTest.oldEnd());
  assert.equal(await parent.evaluate(() => messages.filter(m => m.data.type === 'switch-tower:complete').length), 0);
  await frame.evaluate(() => towerTest.finish());
  await parent.waitForFunction(() => messages.some(m => m.data.type === 'switch-tower:complete'), null, { polling: 50 });
  const messages = await parent.evaluate(() => messages.filter(m => m.data.type === 'switch-tower:complete'));
  assert.equal(messages.length, 1);
  assert.equal(messages[0].origin, base);
  assert.equal(messages[0].data.runId, 'test-run');
  await parent.close();
  const menu = await context.newPage(), menuErrors = [];
  menu.on('pageerror', error => menuErrors.push(error.message));
  await menu.setViewportSize({ width: 390, height: 844 });
  await menu.goto(`${base}/`);
  await menu.locator('#pin').fill(await menu.evaluate(() => TEST_PIN));
  await menu.locator('#campaign-start').click();
  await menu.locator('#test-mode').click();
  const row = menu.locator('.chapter-menu-row').nth(5);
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
    await game.waitForFunction(() => towerTest.snapshot().state === 'approach', null, { polling: 50 });
    assert.equal((await game.evaluate(() => towerTest.snapshot())).secondHalf, half === 'second');
    await game.evaluate(value => value === 'first' ? towerTest.oldEnd() : towerTest.finish(), half).catch(async error => {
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
  console.log('Switch Tower iPhone-sized WebKit continuation tests passed.');
 } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
