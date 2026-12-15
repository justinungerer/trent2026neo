'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'blackout-run', 'game.js'), 'utf8');
const hook = `
window.blackoutTest = {
  state: () => ({ state, secondHalf: run.secondHalf, damage: run.damage, fallLimit: run.fallLimit,
    z: run.z, collected: run.collected.size, markerCount: run.course.markers.length, waitingForPortrait }),
  clear: () => {
    run.course.markers.forEach(marker => run.collected.add(marker.id));
    run.z = run.course.length - .01;
    run.x = center(run.index, run.z, run.secondHalf);
    run.target = run.x;
    run.speed = 100;
    run.grace = 3;
    lastFrame = 1;
    tick(66);
  },
  fail: () => {
    run.damage = run.fallLimit;
    run.recoverAtCheckpoint = true;
    run.lastCrash = -Infinity;
    lastFrame = 1;
    tick(66);
  }
};
`;
assert.match(source, /\}\)\(\);\s*$/);
const injected = source.replace(/\}\)\(\);\s*$/, hook + '\n})();\n');
const mime = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css',
  '.webp': 'image/webp', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/test-parent') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<script>window.messages=[];addEventListener("message",e=>messages.push({origin:e.origin,data:e.data}))</script>' +
      '<iframe src="/blackout-run/?stage=the-broken-dispatch&sequence=1&runId=test-run&bonus=2"></iframe>');
    return;
  }
  if (url.pathname === '/blackout-run/game.js') {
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
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const stage of ['the-broken-dispatch', 'lights-across-the-valley', 'beat-the-blackout']) {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/blackout-run/?stage=${stage}&bonus=2`);
      await page.locator('#start').click();
      await page.locator('#steer-right').tap();
      assert.equal(await page.locator('#steer-right').evaluate(button => button.classList.contains('held')), false);
      assert.equal((await page.evaluate(() => blackoutTest.state())).secondHalf, false);
      await page.evaluate(() => blackoutTest.clear());
      let state = await page.evaluate(() => blackoutTest.state());
      assert.equal(state.state, 'run');
      assert.equal(state.secondHalf, true);
      assert.equal(state.damage, 0);
      assert.equal(state.fallLimit, 5);
      assert.equal(state.collected, 0);
      assert.equal(state.z, 0);
      await page.setViewportSize({ width: 844, height: 390 });
      await page.evaluate(() => { window.orientation = 90; window.dispatchEvent(new Event('orientationchange')); });
      await page.waitForFunction(() => blackoutTest.state().waitingForPortrait);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => { window.orientation = 0; window.dispatchEvent(new Event('orientationchange')); });
      await page.waitForFunction(() => !blackoutTest.state().waitingForPortrait);
      assert.equal((await page.evaluate(() => blackoutTest.state())).secondHalf, true);
      await page.evaluate(() => blackoutTest.fail());
      assert.equal(await page.locator('#restart-level').textContent(), 'Retry from midpoint');
      await page.locator('#restart-level').click();
      state = await page.evaluate(() => blackoutTest.state());
      assert.equal(state.secondHalf, true);
      assert.equal(state.damage, 0);
      assert.equal(state.fallLimit, 5);
      assert.equal(state.z, 0);
      await page.evaluate(() => blackoutTest.clear());
      assert.equal((await page.evaluate(() => blackoutTest.state())).state, 'results');
      assert.deepEqual(errors, []);
      await page.close();
    }

    for (const half of ['first', 'second']) {
      const page = await context.newPage();
      await page.goto(`${base}/blackout-run/?stage=the-broken-dispatch&practiceHalf=${half}`);
      await page.locator('#start').click();
      assert.equal((await page.evaluate(() => blackoutTest.state())).secondHalf, half === 'second');
      await page.evaluate(() => blackoutTest.clear());
      assert.equal((await page.evaluate(() => blackoutTest.state())).state, 'results');
      await page.close();
    }

    const parent = await context.newPage();
    await parent.goto(`${base}/test-parent`);
    const frame = parent.frame({ url: /\/blackout-run\/\?/ });
    assert.ok(frame);
    await frame.locator('#start').click();
    await frame.evaluate(() => blackoutTest.clear());
    assert.equal(await parent.evaluate(() => messages.filter(message => message.data.type === 'blackout-run:complete').length), 0);
    await frame.evaluate(() => blackoutTest.clear());
    await parent.waitForFunction(() => messages.some(message => message.data.type === 'blackout-run:complete'));
    const completed = await parent.evaluate(() => messages.filter(message => message.data.type === 'blackout-run:complete'));
    assert.equal(completed.length, 1);
    assert.equal(completed[0].origin, base);
    assert.equal(completed[0].data.runId, 'test-run');
    await parent.close();

    await context.route(/\.(mp3|mp4|wav)(\?.*)?$/, route => route.fulfill({ status: 204 }));
    const menu = await context.newPage();
    const menuErrors = [];
    menu.on('pageerror', error => menuErrors.push(error.message));
    await menu.goto(`${base}/`);
    await menu.locator('#pin').fill(await menu.evaluate(() => TEST_PIN));
    await menu.locator('#campaign-start').click();
    await menu.locator('#test-mode').click();
    const row = menu.locator('.chapter-menu-row').nth(1);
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
        assert.ok(game);
        await game.locator('#start').click();
        assert.equal((await game.evaluate(() => blackoutTest.state())).secondHalf, half === 'second');
        await game.evaluate(() => blackoutTest.clear()).catch(async error => {
          if (!await menu.getByRole('heading', { name: 'Chapter menu' }).isVisible()) throw error;
        });
        await menu.getByRole('heading', { name: 'Chapter menu' }).waitFor();
        assert.equal(await menu.evaluate(() => localStorage.getItem(PIN_KEY)), savedPin);
      }
    }
    assert.deepEqual(menuErrors, []);
    await menu.close();
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
