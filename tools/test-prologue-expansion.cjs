'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const hook = `
window.prologueTest = {
  state: () => ({ state, stage, secondHalf, firstGoalX, x: player.x, goal: GOAL_X,
    stumbles: player.stumbles, ammo,
    dispatches: dispatches.map(item => ({x:item.x,y:item.y,taken:!!item.taken})),
    windows: crossingWindows.length }),
  fail: () => { player.stumbles = 3; state = 'stumble'; stumbleT = STUMBLE_TIME; updateStumble(0); },
  mechanics: () => {
    const result = {};
    if (rally) {
      const zone = crossingWindows[0], savedX = player.x, savedY = player.y;
      seaTime = (8 - zone.phase % 8) % 8;
      waves = []; keyBrace = false;
      player.x = zone.x; player.y = zone.y + 200;
      updateSurf(.25); result.unsafePush = player.x < zone.x;
      player.x = zone.x; player.y = zone.y;
      updateSurf(.25); result.safeStrip = player.x === zone.x;
      player.x = zone.x; player.y = zone.y + 200; keyBrace = true;
      updateSurf(.25); result.brace = player.x === zone.x;
      player.x = savedX; player.y = savedY; keyBrace = false;
    }
    if (!rally && !breach) {
      const start = firstGoalX + 80, length = GOAL_X - start;
      result.crossings = [.31, .69].every(fraction => !blocked(start + length * fraction, 420));
      result.divider = blocked(start + length * .5, 420);
      const drifter = dispatches.find(d => d.drift);
      const yBefore = drifter ? drifter.y : null;
      if (drifter) { seaTime += 1.5; updatePlay(0); }
      result.drifts = Boolean(drifter) && Math.abs(drifter.y - yBefore) > 10;
    }
    if (breach) {
      const cover = obstacles.find(obstacle => obstacle.cover);
      const oldX = player.x, oldY = player.y;
      player.x = cover.x + 180; player.y = cover.y + 200;
      hazards = [{kind:'gunfire',x:cover.x-100,y:cover.y,vx:1000,vy:0,life:5}];
      updateHazards(.2); result.coverStopsShot = hazards.length === 0;
      player.x = GOAL_X - 1; player.y = 340; guideActive = false;
      updatePlay(0); result.missingPageGuide = guideActive && nearestDispatch() !== null;
      player.x = oldX; player.y = oldY; hazards = []; soldiers = [];
    }
    return result;
  },
  walk: (live = false) => {
    if (!live) { soldiers = []; hazards = []; waves = []; nextWave = Infinity; }
    keys.clear();
    const startingHalf = secondHalf;
    let activeSeconds = 0;
    function advanceTo(x, y) {
      if (!live) {
        const dx = (x - player.x) / 3, dy = (y - player.y) / 3;
        for (let k = 0; k < 3; k++) { tryMove(dx, dy); walked += Math.hypot(dx, dy); }
        if (Math.hypot(x - player.x, y - player.y) > 0.1) throw Error('Route blocked during movement');
        return;
      }
      for (let frame = 0; frame < 150; frame++) {
        if (state === 'lose' || state === 'win' || secondHalf !== startingHalf) return;
        const dx = x - player.x, dy = y - player.y, distance = Math.hypot(dx, dy);
        if (distance < 3) return;
        const dt = 1 / 30;
        const strength = Math.min(1, distance / (SPEED * dt));
        dragging = true;
        dragX = dx / distance * (16 + 56 * strength);
        dragY = dy / distance * (16 + 56 * strength);
        keyFire = true;
        seaTime += dt;
        activeSeconds += dt;
        frameCamera();
        if (state === 'play') updatePlay(dt);
        else if (state === 'stumble') updateStumble(dt);
      }
      return false;
    }
    const spacing = 30, x0 = player.x, y0 = 10;
    let walked = 0;
    const nx = Math.floor((GOAL_X - x0) / spacing) + 1;
    const ny = Math.floor((BEACH_W - y0) / spacing) + 1;
    const xAt = i => x0 + (i % nx) * spacing;
    const yAt = i => y0 + Math.floor(i / nx) * spacing;
    const nodes = nx * ny;
    function findPath(target, replans = 0) {
      const start = Math.round((player.x - x0) / spacing) +
        Math.round((player.y - y0) / spacing) * nx;
      const parent = new Int32Array(nodes); parent.fill(-2); parent[start] = -1;
      const queue = new Int32Array(nodes); queue[0] = start;
      let head = 0, tail = 1, end = -1;
      while (head < tail) {
        const i = queue[head++], x = xAt(i), y = yAt(i), col = i % nx, row = Math.floor(i / nx);
        if (target(x, y)) { end = i; break; }
        for (const [dc, dr] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const c = col + dc, r = row + dr;
          if (c < 0 || c >= nx || r < 0 || r >= ny) continue;
          const next = c + r * nx;
          if (parent[next] !== -2) continue;
          let clear = true;
          for (let k = 1; k <= 3; k++) {
            const px = x + dc * spacing * k / 3, py = y + dr * spacing * k / 3;
            if (blocked(px, py) || (live && [[12,0],[-12,0],[0,12],[0,-12]]
              .some(([ox, oy]) => blocked(px + ox, py + oy)))) clear = false;
          }
          if (!clear) continue;
          parent[next] = i; queue[tail++] = next;
        }
      }
      if (end < 0) throw Error('No walkable route to objective');
      const route = [];
      while (parent[end] !== -1) { route.push(end); end = parent[end]; }
      route.reverse();
      for (const node of route) {
        if (advanceTo(xAt(node), yAt(node)) === false) {
          if (replans >= 12) throw Error('Live route stalled near ' + Math.round(player.x) + ',' + Math.round(player.y));
          return findPath(target, replans + 1);
        }
        if (state === 'lose' || state === 'win' || secondHalf !== startingHalf) return;
      }
    }
    for (const item of dispatches) {
      if (item.taken) continue;
      for (let chase = 0; chase < 4 && !item.taken; chase++) {
        findPath((x, y) => Math.hypot(x - item.x, y - item.y) < 32);
        if (state === 'lose' || state === 'win' || secondHalf !== startingHalf) return { state, activeSeconds };
        updatePlay(0);
      }
      if (!item.taken) throw Error('Dispatch not collected through update loop');
    }
    findPath(x => GOAL_X - x < spacing);
    if (state === 'lose' || state === 'win' || secondHalf !== startingHalf) return { state, activeSeconds };
    advanceTo(GOAL_X, player.y);
    updatePlay(0);
    dragging = false; keyFire = false;
    return live ? { state, activeSeconds } : { state, movementSeconds: walked / SPEED };
  }
};
`;
const source = fs.readFileSync(path.join(root, 'prologue', 'game.js'), 'utf8');
assert.match(source, /\}\)\(\);\s*$/);
const injected = source.replace(/\}\)\(\);\s*$/, hook + '\n})();\n');
const types = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css',
  '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/test-parent') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<style>html,body{margin:0}iframe{width:100vw;height:100vh;border:0}</style>' +
      '<script>window.messages=[];addEventListener("message",e=>messages.push({origin:e.origin,data:e.data}))</script>' +
      '<iframe src="/prologue/?stage=ramp-and-rally&sequence=1&runId=test-run"></iframe>');
    return;
  }
  if (url.pathname === '/prologue/game.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end(injected);
    return;
  }
  const requested = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (requested !== root && !requested.startsWith(root + path.sep)) {
    res.writeHead(403).end(); return;
  }
  const target = fs.existsSync(requested) && fs.statSync(requested).isDirectory()
    ? path.join(requested, 'index.html') : requested;
  fs.readFile(target, (error, data) => {
    if (error) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' });
    res.end(data);
  });
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await webkit.launch({ headless: true });
  try {
    const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => {
      Object.defineProperty(window, 'orientation', { value: 0, writable: true, configurable: true });
    });
    for (const stage of ['ramp-and-rally', '', 'through-the-seawall']) {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const url = `http://127.0.0.1:${server.address().port}/prologue/${stage ? '?stage=' + stage : ''}`;
      await page.goto(url);
      await page.evaluate(() => {
        window.completionCount = 0;
        window.addEventListener('prologue:complete', () => { window.completionCount++; });
      });
      await page.locator('#start').click();
      await page.setViewportSize({ width: 844, height: 390 });
      await page.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
      await page.waitForFunction(() => prologueTest.state().state === 'play');
      const initial = await page.evaluate(() => prologueTest.state());
      assert.equal(initial.dispatches.length, 3);
      assert.equal(initial.stumbles, 0);
      assert.equal(initial.ammo, 10);
      await page.evaluate(() => prologueTest.fail());
      assert.equal((await page.evaluate(() => prologueTest.state())).state, 'lose');
      assert.equal(await page.evaluate(() => completionCount), 0);
      await page.locator('#retry').click();
      const firstWalk = await page.evaluate(() => prologueTest.walk());
      const midpoint = await page.evaluate(() => prologueTest.state());
      assert.equal(midpoint.state, 'play');
      assert.equal(midpoint.secondHalf, true);
      assert.equal(midpoint.stumbles, 0);
      assert.equal(midpoint.ammo, 10);
      assert.equal(midpoint.dispatches.length, 3);
      assert.ok(midpoint.dispatches.every(item => !item.taken));
      assert.equal(midpoint.windows, stage === 'ramp-and-rally' ? 3 : 0);
      assert.equal(await page.evaluate(() => completionCount), 0);
      await page.locator('#fire').tap();
      await page.waitForFunction(() => prologueTest.state().ammo === 9);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => { window.orientation = 0; window.dispatchEvent(new Event('orientationchange')); });
      await page.waitForFunction(() => prologueTest.state().state === 'pause');
      await page.setViewportSize({ width: 844, height: 390 });
      await page.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
      await page.waitForFunction(() => prologueTest.state().state === 'play');
      const mechanics = await page.evaluate(() => prologueTest.mechanics());
      assert.ok(Object.values(mechanics).every(Boolean), JSON.stringify(mechanics));
      await page.evaluate(() => prologueTest.fail());
      assert.equal((await page.evaluate(() => prologueTest.state())).state, 'lose');
      await page.locator('#retry').click();
      const retry = await page.evaluate(() => prologueTest.state());
      assert.equal(retry.secondHalf, true);
      assert.equal(retry.x, midpoint.x);
      assert.equal(retry.ammo, 10);
      assert.equal(retry.stumbles, 0);
      const secondWalk = await page.evaluate(() => prologueTest.walk());
      assert.equal(secondWalk.state, 'win');
      assert.equal(await page.evaluate(() => completionCount), 1);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ stage: stage || 'default', firstMovementSeconds: firstWalk.movementSeconds,
        secondMovementSeconds: secondWalk.movementSeconds, movementRatio: secondWalk.movementSeconds / firstWalk.movementSeconds }));
      await page.close();
    }
    for (const stage of ['ramp-and-rally', '', 'through-the-seawall']) {
      let completed = 0;
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        const live = await context.newPage();
        await live.addInitScript(initial => {
          let value = initial;
          Math.random = () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
          window.requestAnimationFrame = () => 0;
        }, seed);
        await live.goto(`http://127.0.0.1:${server.address().port}/prologue/${stage ? '?stage=' + stage : ''}`);
        await live.locator('#start').click();
        await live.setViewportSize({ width: 844, height: 390 });
        await live.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
        await live.waitForFunction(() => prologueTest.state().state === 'play');
        await live.evaluate(initial => {
          let value = initial;
          Math.random = () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
        }, seed);
        async function attempt() {
          try { return await live.evaluate(() => prologueTest.walk(true)); }
          catch (error) {
            if (!error.message.includes('Live route stalled')) throw error;
            return { state: 'stalled', reason: error.message.split('\\n')[0] };
          }
        }
        const first = await attempt();
        const atCheckpoint = await live.evaluate(() => prologueTest.state().secondHalf);
        const second = atCheckpoint && first.state === 'play'
          ? await attempt() : null;
        if (second && second.state === 'win') completed++;
        console.log(JSON.stringify({ stage: stage || 'default', seed, first, second,
          activeRatio: second && second.state === 'win' ? second.activeSeconds / first.activeSeconds : null }));
        await live.close();
      }
      assert.ok(completed > 0, `No successful active-hazard attempts for ${stage || 'default'}`);
    }
    const parent = await context.newPage();
    await parent.goto(`http://127.0.0.1:${server.address().port}/test-parent`);
    const frame = parent.frame({ url: /\/prologue\/\?/ });
    assert.ok(frame);
    await frame.locator('#start').click();
    await parent.setViewportSize({ width: 844, height: 390 });
    await frame.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
    await frame.waitForFunction(() => prologueTest.state().state === 'play', null, { timeout: 5000 }).catch(async error => {
      console.error('Embedded start:', await frame.evaluate(() => ({
        state: prologueTest.state(), orientation: window.orientation,
        blocked: TrentOrientation.blocked(true), ready: document.readyState,
        instructions: document.documentElement.classList.contains('reading-game-instructions')
      })));
      throw error;
    });
    await frame.evaluate(() => prologueTest.walk());
    assert.equal(await parent.evaluate(() => messages.filter(message => message.data.type === 'prologue:complete').length), 0);
    await frame.evaluate(() => prologueTest.walk());
    await parent.waitForFunction(() => messages.some(message => message.data.type === 'prologue:complete'));
    const completed = await parent.evaluate(() => messages.filter(message => message.data.type === 'prologue:complete'));
    assert.equal(completed.length, 1);
    assert.equal(completed[0].origin, `http://127.0.0.1:${server.address().port}`);
    assert.equal(completed[0].data.runId, 'test-run');
    await parent.close();

    await context.route(/\.(mp3|mp4|wav)(\?.*)?$/, route => route.fulfill({ status: 204 }));
    const menu = await context.newPage();
    const menuErrors = [];
    menu.on('pageerror', error => menuErrors.push(error.message));
    await menu.goto(`http://127.0.0.1:${server.address().port}/`);
    await menu.evaluate(() => {
      window.practiceMessages = [];
      window.addEventListener('message', event => {
        if (event.data && event.data.type === 'prologue:complete') practiceMessages.push(event.data);
      });
    });
    await menu.locator('#pin').fill(await menu.evaluate(() => TEST_PIN));
    await menu.locator('#campaign-start').click();
    const rows = menu.locator('.chapter-menu-row');
    const prologueRow = rows.nth(0);
    const half = prologueRow.locator('.chapter-half');
    assert.ok(await half.isHidden());
    await menu.locator('#test-mode').click();
    assert.ok(await half.isVisible());
    assert.equal(await half.inputValue(), 'all');
    assert.equal(await rows.nth(1).locator('.chapter-half option[value="second"]').isDisabled(), false);
    for (let i = 2; i < await rows.count(); i++) {
      const option = rows.nth(i).locator('.chapter-half option[value="second"]');
      const available = await menu.evaluate(index => TrentLevels[CHAPTERS[index].id][0].secondHalf === true, i);
      assert.equal(await option.isDisabled(), !available);
      if (!available) assert.match(await option.textContent(), /not available/);
    }
    const savedPin = await menu.evaluate(() => localStorage.getItem(PIN_KEY));
    for (let level = 0; level < 3; level++) {
      for (const selectedHalf of ['first', 'second']) {
        await prologueRow.locator('.chapter-level').selectOption(String(level));
        await half.selectOption(selectedHalf);
        await prologueRow.locator('.chapter-minigame').click();
        await menu.evaluate(() => introDone());
        await menu.waitForFunction(value => {
          const frame = document.querySelector('#game');
          return frame.contentWindow && frame.contentWindow.location.search.includes('practiceHalf=' + value);
        }, selectedHalf);
        const game = menu.frames().find(item => item.url().includes('practiceHalf=' + selectedHalf));
        assert.ok(game);
        await game.locator('#start').click();
        await menu.setViewportSize({ width: 844, height: 390 });
        await menu.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
        await game.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
        await game.waitForFunction(() => prologueTest.state().state === 'play', null, { timeout: 5000 }).catch(async error => {
          console.error('Practice start:', selectedHalf, level, await game.evaluate(() => ({
            state: prologueTest.state(), orientation: window.orientation,
            blocked: TrentOrientation.blocked(true), ready: document.readyState
          })), await menu.evaluate(() => ({ orientation: window.orientation, turn: !document.getElementById('turn-gate').hidden })));
          throw error;
        });
        const start = await game.evaluate(() => prologueTest.state());
        assert.equal(start.secondHalf, selectedHalf === 'second');
        if (selectedHalf === 'second') {
          assert.ok(start.x >= start.firstGoalX);
          await game.evaluate(() => prologueTest.fail());
          await game.locator('#retry').click();
          const retried = await game.evaluate(() => prologueTest.state());
          assert.equal(retried.secondHalf, true);
          assert.equal(retried.x, start.x);
        }
        await game.evaluate(() => prologueTest.walk()).catch(async error => {
          if (!await menu.getByRole('heading', { name: 'Chapter menu' }).isVisible()) throw error;
        });
        await menu.getByRole('heading', { name: 'Chapter menu' }).waitFor();
        assert.equal(await menu.evaluate(() => localStorage.getItem(PIN_KEY)), savedPin);
        await menu.setViewportSize({ width: 390, height: 844 });
        await menu.evaluate(() => { window.orientation = 0; window.dispatchEvent(new Event('orientationchange')); });
        await menu.locator('#turn-gate').waitFor({ state: 'hidden' });
      }
    }
    assert.equal(await menu.evaluate(() => practiceMessages.length), 6);
    assert.deepEqual(menuErrors, []);
    await menu.close();
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
