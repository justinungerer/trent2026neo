'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'frosted-skies', 'game.js'), 'utf8');
const baseline = process.env.FROSTED_BASELINE && fs.readFileSync(process.env.FROSTED_BASELINE, 'utf8');
const traceHook = `
window.firstHalfTrace = () => {
  state = 'playing';
  reset();
  const snapshots = [];
  for (let i = 0; i < 1800; i++) {
    player.shield = 100;
    update(1/60);
    if (i % 300 === 299) snapshots.push(JSON.stringify({time, score, player, enemies, shots, bolts, parcels, wave, bossAt, nextWave, nextTarget}));
  }
  return snapshots;
};
`;
const injected = source + `
window.skyTest = {
  snapshot: () => ({ state, secondHalf, time, score, hull: player.hull, stack: player.stack.slice(),
    enemies: enemies.map(e => ({kind:e.kind, hp:e.hp, scout:!!e.continuationScout, wings:e.wings})),
    marks: defense && defense.marks, completed: defense && defense.completed, phase: ui.phase.textContent,
    bossSpawned, x: player.x, intercepted: scouts && continuation && continuation.intercepted }),
  midpoint: () => { score = 123; player.hull = 1; player.stack.push('flame'); bossesCleared = true; clearAt = time; update(1/60); },
  collisionMidpoint: () => {
    player.hull = 1; player.shield = 0; bossesCleared = true; clearAt = null;
    bolts = Array.from({length: 4}, () => ({x: player.x, y: player.y, vx: 0, vy: 0}));
    update(1/60);
  },
  fail: () => { bossesCleared = false; player.shield = 0; player.hull = 1; hit(); },
  tick: (seconds, mode) => {
    for (let i = 0; i < seconds * 60 && state === 'playing'; i++) {
      player.shield = 100;
      if ((mode === 'defend' || mode === 'miss') && defense) {
        const bossNow = enemies.find(e => largeCraft(e.kind) && e.hp > 0);
        if (mode === 'defend' && bossNow) {
          player.y = 315;
          player.x = clamp(bossNow.x, 25, 455);
        } else {
          const group = defense.active ? defense.launched - 1 : defense.launched;
          const lane = defenseLane(Math.min(group, defense.total - 1));
          player.x = mode === 'defend' ? (lane ? 360 : 120) : (lane ? 25 : 455);
        }
      }
      const scout = enemies.find(e => e.continuationScout && e.hp > 0 && !e.escaped);
      if (mode === 'scout' && scout) {
        player.y = 315;
        player.x = clamp(scout.x + scout.direction * 10, 25, 455);
      }
      const boss = enemies.find(e => largeCraft(e.kind) && e.hp > 0);
      if (mode === 'first') {
        const target = enemies.find(e => e.objective && e.hp > 0) || boss;
        if (target) { player.y = 315; player.x = clamp(target.x, 25, 455); }
      }
      if (mode === 'until-flagship' && boss && boss.wings) break;
      if ((mode === 'boss' || mode === 'until-flagship' || mode === 'laser-only') && boss) {
        player.y = 315;
        const offset = boss.wings && boss.wings[0] > 0 ? -55 : boss.wings && boss.wings[1] > 0 ? 55 : 0;
        player.x = clamp(boss.x + offset, 25, 455);
      }
      if (mode === 'laser-only') parcels = [];
      const before = time;
      update(1/60);
      if (mode === 'first' && secondHalf) {
        window.firstDuration = before + 1/60;
        break;
      }
      if (mode === 'laser-only' && boss && boss.wings) {
        window.wingEvidence = boss.wings.slice();
      }
    }
  },
  wingShot: (side) => {
    const enemy = enemies.find(e => e.wings);
    harm(enemy, 60, enemy.x + (side ? 55 : -55), enemy.y);
  },
  patternCount: pattern => {
    const enemy = enemies.find(e => e.wings);
    bolts = [];
    enemy.mode = pattern;
    shoot(enemy);
    return bolts.length;
  }
};
` + traceHook;
const mime = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/test-parent') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{width:390px;height:844px;border:0}</style><script>window.messages=[];addEventListener("message",e=>messages.push({origin:e.origin,data:e.data}))</script>' +
      '<iframe src="/frosted-skies/?stage=the-scout-screen&runId=test-run&bonus=2"></iframe>');
    return;
  }
  if (url.pathname === '/frosted-skies/game.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end(baseline && (req.headers.referer || '').includes('baseline=1') ? baseline + traceHook : injected);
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

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await webkit.launch({ headless: true });
  try {
    const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => {
      window.requestAnimationFrame = () => 0;
      Object.defineProperty(window, 'orientation', { value: 0, writable: true, configurable: true });
      let seed = 123456;
      Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    if (baseline) {
      for (const stage of ['the-scout-screen', 'workshop-approach', '']) {
        const before = await context.newPage();
        const after = await context.newPage();
        await before.goto(`${base}/frosted-skies/?stage=${stage}&baseline=1`);
        await after.goto(`${base}/frosted-skies/?stage=${stage}`);
        assert.deepEqual(await after.evaluate(() => firstHalfTrace()), await before.evaluate(() => firstHalfTrace()));
        await before.close();
        await after.close();
      }
      console.log('First-half simulations match the supplied baseline.');
    }
    for (const stage of ['the-scout-screen', 'workshop-approach', '']) {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/frosted-skies/?stage=${stage}&bonus=2`);
      await page.locator('#action').tap();
      assert.equal((await page.evaluate(() => skyTest.snapshot())).secondHalf, false);
      await page.evaluate(() => skyTest.midpoint());
      let state = await page.evaluate(() => skyTest.snapshot());
      assert.equal(state.secondHalf, true);
      assert.equal(state.hull, 5);
      assert.deepEqual(state.stack, ['laser']);
      assert.equal(state.score, 123);
      await page.evaluate(() => {
        const canvas = document.querySelector('canvas');
        const box = canvas.getBoundingClientRect();
        const touch = (x, y) => ({ identifier: 7, target: canvas, clientX: x, clientY: y });
        const fire = (type, item) => {
          const event = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperty(event, 'changedTouches', { value: [item] });
          canvas.dispatchEvent(event);
        };
        fire('touchstart', touch(box.left + box.width / 2, box.top + box.height * .8));
        fire('touchmove', touch(box.left + box.width * .75, box.top + box.height * .8));
        fire('touchend', touch(box.left + box.width * .75, box.top + box.height * .8));
        skyTest.tick(.5);
      });
      assert.ok((await page.evaluate(() => skyTest.snapshot())).x > 300);
      await page.locator('#pause').tap();
      await page.locator('#action').tap();
      assert.equal((await page.evaluate(() => skyTest.snapshot())).secondHalf, true);
      await page.evaluate(() => skyTest.fail());
      assert.equal((await page.evaluate(() => skyTest.snapshot())).state, 'lost');
      await page.locator('#action').tap();
      state = await page.evaluate(() => skyTest.snapshot());
      assert.equal(state.secondHalf, true);
      assert.equal(state.hull, 5);
      assert.equal(state.score, 123);
      assert.deepEqual(state.stack, ['laser']);
      if (stage === 'workshop-approach') assert.equal(state.marks, 3);
      assert.deepEqual(errors, []);
      await page.close();
    }
    const simultaneous = await context.newPage();
    await simultaneous.goto(`${base}/frosted-skies/?stage=the-scout-screen&bonus=2`);
    await simultaneous.locator('#action').tap();
    await simultaneous.evaluate(() => skyTest.collisionMidpoint());
    const collision = await simultaneous.evaluate(() => skyTest.snapshot());
    assert.equal(collision.secondHalf, true);
    assert.equal(collision.hull, 5);
    await simultaneous.close();
    for (const mode of ['scout', 'miss']) {
      const page = await context.newPage();
      await page.goto(`${base}/frosted-skies/?stage=the-scout-screen&practiceHalf=second`);
      await page.locator('#action').tap();
      await page.evaluate(mode => skyTest.tick(22, mode), mode);
      const state = await page.evaluate(() => skyTest.snapshot());
      assert.ok(state.bossSpawned, JSON.stringify(state));
      assert.equal(state.intercepted, mode === 'scout');
      await page.close();
    }
    const defense = await context.newPage();
    await defense.goto(`${base}/frosted-skies/?stage=workshop-approach&practiceHalf=second`);
    await defense.locator('#action').tap();
    await defense.evaluate(() => skyTest.tick(18, 'miss'));
    assert.equal((await defense.evaluate(() => skyTest.snapshot())).marks, 2);
    await defense.evaluate(() => skyTest.tick(100, 'miss'));
    const overrun = await defense.evaluate(() => skyTest.snapshot());
    assert.equal(overrun.state, 'lost', JSON.stringify(overrun));
    assert.equal(overrun.marks, 0);
    assert.equal(overrun.hull, 3);
    await defense.locator('#action').tap();
    assert.equal((await defense.evaluate(() => skyTest.snapshot())).marks, 3);
    await defense.evaluate(() => {
      window.completionEvents = 0;
      addEventListener('frosted-skies:complete', () => window.completionEvents++);
    });
    await defense.evaluate(() => skyTest.tick(100, 'defend'));
    const defended = await defense.evaluate(() => skyTest.snapshot());
    assert.equal(defended.state, 'cleared', JSON.stringify(defended));
    assert.equal(defended.marks, 3);
    assert.equal(await defense.evaluate(() => window.completionEvents), 1);
    await defense.close();

    const boss = await context.newPage();
    await boss.goto(`${base}/frosted-skies/?practiceHalf=second`);
    await boss.locator('#action').tap();
    await boss.evaluate(() => skyTest.tick(40, 'until-flagship'));
    let bossState = await boss.evaluate(() => skyTest.snapshot());
    assert.ok(bossState.enemies.some(e => e.wings), JSON.stringify(bossState));
    assert.equal(await boss.evaluate(() => skyTest.patternCount(1)), 4);
    assert.equal(await boss.evaluate(() => skyTest.patternCount(2)), 6);
    await boss.evaluate(() => skyTest.wingShot(0));
    assert.equal(await boss.evaluate(() => skyTest.patternCount(1)), 0);
    assert.equal(await boss.evaluate(() => skyTest.patternCount(2)), 6);
    await boss.evaluate(() => skyTest.wingShot(1));
    assert.equal(await boss.evaluate(() => skyTest.patternCount(2)), 0);
    await boss.evaluate(() => skyTest.tick(120, 'boss'));
    bossState = await boss.evaluate(() => skyTest.snapshot());
    assert.equal(bossState.state, 'cleared', JSON.stringify(bossState));
    await boss.close();
    const laser = await context.newPage();
    await laser.goto(`${base}/frosted-skies/?practiceHalf=second`);
    await laser.locator('#action').tap();
    await laser.evaluate(() => skyTest.tick(180, 'laser-only'));
    const laserState = await laser.evaluate(() => skyTest.snapshot());
    assert.equal(laserState.state, 'cleared', JSON.stringify(laserState));
    assert.deepEqual(laserState.stack, ['laser']);
    assert.deepEqual(await laser.evaluate(() => window.wingEvidence), [0, 0]);
    await laser.close();

    for (const [stage, mode] of [['the-scout-screen', 'boss'], ['workshop-approach', 'defend'], ['', 'boss']]) {
      const pacing = await context.newPage();
      await pacing.goto(`${base}/frosted-skies/?stage=${stage}`);
      await pacing.locator('#action').tap();
      await pacing.evaluate(() => skyTest.tick(360, 'first'));
      const first = await pacing.evaluate(() => window.firstDuration);
      assert.ok(first > 0, `First half did not complete: ${stage}`);
      await pacing.evaluate(mode => skyTest.tick(240, mode), mode);
      const end = await pacing.evaluate(() => skyTest.snapshot());
      assert.equal(end.state, 'cleared', JSON.stringify(end));
      console.log(`Pacing ${stage || 'frosted-skies'}: first ${first.toFixed(1)}s, second ${end.time.toFixed(1)}s, ratio ${(end.time / first).toFixed(2)} (invulnerable bot).`);
      await pacing.close();
    }

    const parent = await context.newPage();
    await parent.goto(`${base}/test-parent`);
    const frame = parent.frame({ url: /\/frosted-skies\/\?/ });
    await frame.locator('#action').tap();
    await frame.waitForFunction(() => skyTest.snapshot().state === 'playing', null, { timeout: 5000, polling: 50 });
    await frame.evaluate(() => skyTest.midpoint());
    assert.equal(await parent.evaluate(() => messages.filter(m => m.data.type === 'frosted-skies:complete').length), 0);
    await frame.evaluate(() => skyTest.tick(120, 'boss'));
    assert.equal((await frame.evaluate(() => skyTest.snapshot())).state, 'cleared');
    await frame.locator('#action').tap();
    assert.equal((await frame.evaluate(() => skyTest.snapshot())).state, 'won');
    await parent.waitForFunction(() => messages.some(m => m.data.type === 'frosted-skies:complete'), null, { timeout: 5000, polling: 50 });
    const completed = await parent.evaluate(() => messages.filter(m => m.data.type === 'frosted-skies:complete'));
    assert.equal(completed.length, 1);
    assert.equal(completed[0].origin, base);
    assert.equal(completed[0].data.runId, 'test-run');
    await parent.close();

    await context.route(/\.(mp3|mp4|wav|m4a)(\?.*)?$/, route => route.fulfill({ status: 204 }));
    const menu = await context.newPage();
    const menuErrors = [];
    menu.on('pageerror', error => menuErrors.push(error.message));
    await menu.goto(`${base}/`);
    await menu.locator('#pin').fill(await menu.evaluate(() => TEST_PIN));
    await menu.locator('#campaign-start').click();
    await menu.locator('#test-mode').click();
    const row = menu.locator('.chapter-menu-row').nth(2);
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
        await game.locator('#action').tap();
        assert.equal((await game.evaluate(() => skyTest.snapshot())).secondHalf, half === 'second');
        if (half === 'first') await game.evaluate(() => skyTest.midpoint());
        else await game.evaluate(mode => skyTest.tick(180, mode), level === 1 ? 'defend' : 'boss');
        assert.equal((await game.evaluate(() => skyTest.snapshot())).state, 'cleared');
        await game.locator('#action').tap();
        await menu.getByRole('heading', { name: 'Chapter menu' }).waitFor();
        assert.equal(await menu.evaluate(() => localStorage.getItem(PIN_KEY)), savedPin);
      }
    }
    assert.deepEqual(menuErrors, []);
    await menu.close();
    await context.close();
    console.log('Frosted Skies iPhone WebKit checkpoint and encounter tests passed.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
