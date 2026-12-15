'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'white-rail', 'game.js'), 'utf8');
const baseline = process.env.RAIL_BASELINE && fs.readFileSync(process.env.RAIL_BASELINE, 'utf8');
const trace = `
window.firstTrace = function () {
  beginRun();
  var frames = [];
  for (var i = 0; i < 1500 && state === 'play'; i++) {
    if (i % 17 === 0) { pumpHeld = true; pumpTapLeft = PUMP_TAP_SECONDS; doPump(); }
    hitProtection = 100;
    updatePlay(.02);
    if (playing()) updateFlyovers(.02);
    if (i % 300 === 299) frames.push(JSON.stringify({ distance, speed, slips, fromLane, toLane,
      obstacles, tanks, tankShots, bombs, flyovers, nextFlyover, pumpRate }));
  }
  return frames;
};
`;
const hooks = `
window.railTest = {
  snapshot: function () { return { state: state, secondHalf: secondHalf, distance: distance, speed: speed,
    slips: slips, limit: slipLimit, lane: occupiedLane(), targetLane: toLane, obstacles: obstacles.map(function (o) { return {lane:o.lane,x:o.x,kind:o.kind}; }),
    wagons: wagons.map(function (w) { return {lane:w.lane,visualLane:w.visualLane,x:w.x}; }),
    tanks: tanks.map(function (t) { return {x:t.x,shots:t.shotsFired}; }), shots: tankShots.length, flyovers: flyovers.length }; },
  midpoint: function () { slips = 2; distance = FINISH; checkRailObjective(); },
  fail: function () { slips = slipLimit; state = 'slip'; slipT = .42; updateSlip(.02); },
  place: function (x, lane, v) { distance=x; fromLane=toLane=lane; laneT=1; speed=v; },
  step: function (seconds, mode) {
    var elapsed = 0;
    for (var i = 0; i < seconds * 50 && playing(); i++) {
      if ((mode === 'fast' || mode === 'shoulder' || mode === 'bypass') && laneT >= 1) {
        var look = Math.max(30, speed * 0.44);
        var bombLook = Math.max(65, speed * 0.72);
        var shotOnLane = tankShots.some(function (s) { return s.lane === toLane && !s.evaded; });
        var bombOnLane = bombs.some(function (b) { return b.lane === toLane && b.x + b.w > distance - 1 && b.x - distance < bombLook; });
        var wagonOnLane = wagons.some(function (w) { return Math.abs(w.visualLane - toLane) < 0.5 && w.x + 5 > distance - 1 && w.x - distance < look; });
        var danger = obstacles.find(function (o) { return o.lane === toLane && !o.cleared && o.x + o.w > distance - 1 && o.x - distance < look; });
        if (shotOnLane || bombOnLane || wagonOnLane || danger) {
          var order = mode === 'fast' ? [1, 2, 3, 4, 0] : [0, 1, 2, 3, 4];
          var adj = order.filter(function (l) { return l >= 0 && l < TRACK_COUNT && Math.abs(l - toLane) === 1; });
          var open = adj.find(function (l) {
            return !tankShots.some(function (s) { return s.lane === l; }) &&
              !bombs.some(function (b) { return b.lane === l && b.x + b.w > distance - 1 && b.x - distance < bombLook; }) &&
              !wagons.some(function (w) { return Math.abs(w.visualLane - l) < 0.5 && w.x + 5 > distance - 1 && w.x - distance < look; }) &&
              !obstacles.some(function (o) { return o.lane === l && !o.cleared && o.x + o.w > distance - 1 && o.x - distance < look; });
          });
          if (open === undefined) {
            open = adj.filter(function (l) { return !tankShots.some(function (s) { return s.lane === l; }); })
              .sort(function (a, b) {
                var nextA = Math.min(...obstacles.filter(function (o) { return o.lane === a && !o.cleared && o.x + o.w > distance; }).map(function (o) { return o.x; }), 9999);
                var nextB = Math.min(...obstacles.filter(function (o) { return o.lane === b && !o.cleared && o.x + o.w > distance; }).map(function (o) { return o.x; }), 9999);
                return nextB - nextA;
              })[0];
          }
          if (open !== undefined) changeLane(open > toLane ? 1 : -1);
        } else if ((mode === 'shoulder' || mode === 'bypass') && toLane > 0) {
          var salvoBusy = mode === 'shoulder' && tanks.some(function (t) { return t.shotsFired === 1; });
          var returnLook = Math.max(90, speed * 1.25);
          var shoulderSafe = !salvoBusy && !tankShots.some(function (s) { return s.lane === toLane - 1; }) &&
            !bombs.some(function (b) { return b.lane === toLane - 1 && b.x + b.w > distance - 1 && b.x - distance < returnLook; }) &&
            !obstacles.some(function (o) { return o.lane === toLane - 1 && !o.cleared && o.x + o.w > distance - 1 && o.x - distance < returnLook; });
          if (shoulderSafe) changeLane(-1);
        }
      }
      if (mode !== 'coast' && mode !== 'brake' && i % 7 === 0) {
        pumpHeld = true; pumpTapLeft = PUMP_TAP_SECONDS; doPump();
      }
      brakeHeld = mode === 'brake';
      if (state === 'play') updatePlay(.02); else updateSlip(.02);
      if (playing()) updateFlyovers(.02);
      elapsed += .02;
      if (mode === 'first' && secondHalf) break;
    }
    renderHud();
    render();
    return elapsed;
  },
  disableHazards: function () { obstacles=[]; tanks=[]; flyovers=[]; nextFlyover=BOMBER_COUNT; },
  switchLane: function (dir) { changeLane(dir); },
  firstFinish: function () { distance=FINISH; checkRailObjective(); }
};
`;
function inject(text, extra) {
  assert.match(text, /\}\)\(\);\s*$/);
  return text.replace(/\}\)\(\);\s*$/, extra + '\n})();\n');
}
const injected = inject(source, trace + hooks);
const mime = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/test-parent') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{width:844px;height:390px;border:0}</style>' +
      '<script>window.messages=[];addEventListener("message",e=>messages.push({origin:e.origin,data:e.data}))</script>' +
      '<iframe src="/white-rail/?stage=siding-signals&runId=test-run&bonus=2"></iframe>');
    return;
  }
  if (url.pathname === '/white-rail/game.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end(baseline && (req.headers.referer || '').includes('baseline=1') ? inject(baseline, trace) : injected);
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
  await page.waitForFunction(() => railTest.snapshot().state === 'play', null, { polling: 50 });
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
      for (const stage of ['siding-signals', '', 'the-loading-spur']) {
        const before = await context.newPage();
        const after = await context.newPage();
        await before.goto(`${base}/white-rail/?stage=${stage}&baseline=1`);
        await after.goto(`${base}/white-rail/?stage=${stage}`);
        assert.deepEqual(await after.evaluate(() => firstTrace()), await before.evaluate(() => firstTrace()));
        await before.close(); await after.close();
      }
      console.log('White Rail first-half simulations match the supplied baseline.');
    }
    for (const stage of ['siding-signals', '', 'the-loading-spur']) {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/white-rail/?stage=${stage}&bonus=2`);
      await start(page);
      await page.evaluate(() => railTest.midpoint());
      let state = await page.evaluate(() => railTest.snapshot());
      assert.equal(state.secondHalf, true);
      assert.equal(state.slips, 0);
      assert.equal(state.limit, 5);
      assert.equal(state.distance, 0);
      assert.equal(await page.locator('#route-instruction').isVisible(), true);
      await page.locator('#track-up').tap();
      assert.equal((await page.evaluate(() => railTest.snapshot())).targetLane, stage === 'the-loading-spur' ? 1 : 0);
      await page.locator('#pause').tap();
      await page.locator('#resume').tap();
      await page.evaluate(() => { window.orientation = 0; window.dispatchEvent(new Event('orientationchange')); });
      assert.equal((await page.evaluate(() => railTest.snapshot())).state, 'pause');
      await page.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
      assert.equal((await page.evaluate(() => railTest.snapshot())).state, 'play');
      await page.evaluate(() => railTest.fail());
      assert.equal(await page.locator('#retry-lose').textContent(), 'Retry checkpoint');
      await page.locator('#retry-lose').tap();
      state = await page.evaluate(() => railTest.snapshot());
      assert.equal(state.secondHalf, true);
      assert.equal(state.slips, 0);
      assert.equal(state.distance, 0);
      assert.deepEqual(errors, []);
      await page.close();
    }
    for (const mode of ['bypass', 'fast']) {
      const page = await context.newPage();
      await page.goto(`${base}/white-rail/?stage=siding-signals&practiceHalf=second`);
      await start(page);
      await page.evaluate(mode => railTest.step(500, mode), mode);
      const state = await page.evaluate(() => railTest.snapshot());
      assert.equal(state.state, 'win', mode + ' ' + JSON.stringify(state));
      await page.close();
    }
    const gap = await context.newPage();
    await gap.goto(`${base}/white-rail/?stage=siding-signals&practiceHalf=second`);
    await start(gap);
    await gap.evaluate(() => { railTest.place(155, 1, 0); railTest.step(0, 'coast'); });
    await gap.evaluate(() => { railTest.place(209, 1, 25); railTest.step(.1, 'coast'); });
    assert.equal((await gap.evaluate(() => railTest.snapshot())).slips, 2);
    await gap.close();
    const tank = await context.newPage();
    await tank.goto(`${base}/white-rail/?practiceHalf=second`);
    await start(tank);
    await tank.evaluate(() => { railTest.place(185, 0, 0); railTest.step(4, 'shoulder'); });
    let tankState = await tank.evaluate(() => railTest.snapshot());
    assert.equal(tankState.tanks[0].shots, 2);
    assert.equal(tankState.slips, 0, JSON.stringify(tankState));
    assert.equal(tankState.flyovers, 0);
    await tank.evaluate(() => railTest.step(500, 'shoulder'));
    tankState = await tank.evaluate(() => railTest.snapshot());
    assert.equal(tankState.state, 'win', JSON.stringify(tankState));
    await tank.close();
    const wagonCheck = await context.newPage();
    await wagonCheck.goto(`${base}/white-rail/?stage=the-loading-spur&practiceHalf=second`);
    await start(wagonCheck);
    await wagonCheck.evaluate(() => { railTest.place(575, 0, 18); railTest.step(2.5, 'coast'); });
    const wagonState = await wagonCheck.evaluate(() => railTest.snapshot());
    assert.equal(wagonState.wagons.length, 2);
    assert.ok(wagonState.wagons[0].visualLane > wagonState.wagons[0].lane, JSON.stringify(wagonState.wagons));
    await wagonCheck.close();
    const crossing = await context.newPage();
    await crossing.goto(`${base}/white-rail/?practiceHalf=second`);
    await start(crossing);
    await crossing.evaluate(() => { railTest.place(185, 1, 0); railTest.step(.1, 'coast'); });
    assert.ok((await crossing.evaluate(() => railTest.snapshot())).shots > 0);
    await crossing.evaluate(() => { railTest.switchLane(-1); railTest.step(2, 'coast'); railTest.switchLane(1); railTest.step(2, 'coast'); });
    const crossingState = await crossing.evaluate(() => railTest.snapshot());
    assert.equal(crossingState.tanks[0].shots, 2);
    assert.equal(crossingState.lane, 1);
    assert.equal(crossingState.slips, 0);
    await crossing.close();
    for (const [speed, text] of [[3, 'Clean arrival'], [40, 'long runout']]) {
      const page = await context.newPage();
      await page.goto(`${base}/white-rail/?stage=the-loading-spur&practiceHalf=second`);
      await start(page);
      await page.evaluate(speed => { railTest.place(1559.9, 0, speed); railTest.step(1, 'coast'); }, speed);
      assert.equal((await page.evaluate(() => railTest.snapshot())).state, 'win');
      assert.match(await page.locator('#rail-win-copy').textContent(), new RegExp(text, 'i'));
      await page.close();
    }
    for (const [stage, mode] of [['siding-signals', 'bypass'], ['', 'shoulder'], ['the-loading-spur', 'shoulder']]) {
      const page = await context.newPage();
      await page.goto(`${base}/white-rail/?stage=${stage}`);
      await start(page);
      await page.evaluate(() => railTest.disableHazards());
      const first = await page.evaluate(() => railTest.step(500, 'first'));
      assert.equal((await page.evaluate(() => railTest.snapshot())).secondHalf, true);
      const second = await page.evaluate(mode => railTest.step(500, mode), mode);
      assert.equal((await page.evaluate(() => railTest.snapshot())).state, 'win');
      console.log(`Pacing ${stage || 'white-rail'}: first ${first.toFixed(1)}s without hazards, second ${second.toFixed(1)}s, ratio ${(second / first).toFixed(2)} (automated pumping).`);
      await page.close();
    }
    const parent = await context.newPage();
    await parent.goto(`${base}/test-parent`);
    const frame = parent.frame({ url: /\/white-rail\/\?/ });
    await frame.locator('#start').tap();
    await frame.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
    await frame.waitForFunction(() => railTest.snapshot().state === 'play', null, { polling: 50 });
    await frame.evaluate(() => railTest.midpoint());
    assert.equal(await parent.evaluate(() => messages.filter(m => m.data.type === 'white-rail:complete').length), 0);
    await frame.evaluate(() => railTest.step(500, 'bypass'));
    await parent.waitForFunction(() => messages.some(m => m.data.type === 'white-rail:complete'), null, { polling: 50 });
    const completed = await parent.evaluate(() => messages.filter(m => m.data.type === 'white-rail:complete'));
    assert.equal(completed.length, 1);
    assert.equal(completed[0].origin, base);
    assert.equal(completed[0].data.runId, 'test-run');
    await parent.close();

    await context.route(/\.(mp3|mp4|wav|m4a)(\?.*)?$/, route => route.fulfill({ status: 204 }));
    const menu = await context.newPage();
    const menuErrors = [];
    menu.on('pageerror', error => menuErrors.push(error.message));
    await menu.setViewportSize({ width: 390, height: 844 });
    await menu.goto(`${base}/`);
    await menu.locator('#pin').fill(await menu.evaluate(() => TEST_PIN));
    await menu.locator('#campaign-start').click();
    await menu.locator('#test-mode').click();
    const row = menu.locator('.chapter-menu-row').nth(3);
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
        await game.waitForFunction(() => railTest.snapshot().state === 'play', null, { polling: 50 });
        assert.equal((await game.evaluate(() => railTest.snapshot())).secondHalf, half === 'second');
        const finish = half === 'first'
          ? game.evaluate(() => railTest.firstFinish())
          : game.evaluate(mode => railTest.step(500, mode), level === 0 ? 'bypass' : 'shoulder');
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
    console.log('White Rail iPhone-sized WebKit checkpoint and route tests passed.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
