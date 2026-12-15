'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { webkit, devices } = require('playwright');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'holding-camp', 'game.js'), 'utf8');
const baseline = process.env.CAMP_BASELINE && fs.readFileSync(process.env.CAMP_BASELINE, 'utf8');
const trace = `
window.firstTrace = () => {
  beginRun(); held.right = true; const result = [];
  for (let i = 0; i < 600; i++) {
    played += .02; update(.02);
    if (i % 100 === 99) result.push(JSON.stringify({santa, foes, keyTaken, played, cam,
      waves: waves.map(w => ({at:w.at, spawned:w.spawned, sent:w.sent, pending:w.pending, members:w.members}))}));
  }
  return result;
};`;
const hooks = `
window.campTest = {
  snap: () => ({state, secondHalf, keyTaken, hp:santa.hp, stamina:santa.stamina, weapon:santa.weapon,
    played, nextSectionAt, santa:{x:santa.x,y:santa.y}, gate:GATE_X,
    waves:waves.map(w => ({at:w.at, spawned:w.spawned, signalAt:w.signalAt, pending:w.pending.length,
      restAfter:w.restAfter, restHandled:w.restHandled, foes:w.foes, members:w.members.map(e=>({kind:e.kind,state:e.state}))})),
    foes:foes.map(e=>({kind:e.kind,state:e.state})), lights:searchlights()}),
  midpoint: () => {
    santa.hp=1; santa.stamina=0; santa.weapon={kind:'club',hits:1};
    waves.forEach(w=>{w.spawned=true;w.sent=w.batches;w.pending=[];w.members.forEach(e=>e.state='gone')});
    keyTaken=true; santa.x=cellPassage?EXIT_X:GATE_X; santa.y=cellPassage?EXIT_Y:santa.y; update(0);
  },
  fail: () => { santa.hp=1; santa.iframe=0; hurtSanta({x:santa.x-1,y:santa.y}); update(1.3); },
  finish: () => {
    waves.forEach(w=>{w.spawned=true;w.sent=w.batches;w.pending=[];w.members.forEach(e=>e.state='gone')});
    santa.x=GATE_X; update(0);
  },
  tick: seconds => {for(let t=0;t<seconds;t+=.05){played+=.05;update(.05)}},
  signal: () => {santa.x=START_X+waves[0].at*WALK; played+=.01;considerSpawns()},
  clearCurrent: () => {const w=waves.find(w=>w.spawned&&!waveClear(w));
    if(!w)throw Error('no active wave'); w.sent=w.batches;w.pending=[];w.members.forEach(e=>e.state='gone');},
  stageWave: index => {waves.slice(0,index).forEach(w=>{w.spawned=true;w.sent=w.batches;w.pending=[];w.restHandled=true;w.members.forEach(e=>e.state='gone')});
    santa.x=START_X+waves[index].at*WALK; played+=.05;considerSpawns();},
  bossCue: () => {const a=foes.find(e=>e.kind==='warden'),b=foes.find(e=>e.kind==='enforcer');
    a.x=b.x=santa.x+40;a.y=b.y=santa.y;a.cool=b.cool=0;a.state=b.state='go';
    updateFoe(a,.01);updateFoe(b,.01);return [a.state,b.state]},
  render: () => render(),
  reset: () => beginContinuation(),
  battle: () => {const w=waves[0];w.spawned=true;w.sent=1;w.pending=[];spawnFoe(w,0);
    const e=w.members[0];e.x=santa.x+55;e.y=santa.y;e.cool=100;
    requestAttack('upper');for(let i=0;i<30;i++){played+=.05;update(.05)}
    return {hp:e.hp,state:e.state}},
  breather: () => {
    for(let i=0;i<3;i++){
      const w=waves[i];santa.x=START_X+w.at*WALK;played+=.05;considerSpawns();
      played+=1.3;considerSpawns();w.sent=w.batches;w.pending=[];w.members.forEach(e=>e.state='gone');
    }
    played+=.05;considerSpawns();
    return {until:nextSectionAt,now:played,spawned:waves[3].spawned};
  },
  cover: () => {const light=searchlights()[0];santa.x=light.x;santa.y=light.y;obstacles=[];
    const exposed=inSearchlight(); obstacles=[{x:light.x+100,y:light.y}];return [exposed,inSearchlight()]},
  drive: () => {
    let first=0,second=0,previous=secondHalf;
    for(let i=0;i<60000&&state==='play';i++){
      santa.iframe=2;
      foes.forEach(e=>{e.state='gone';e.hp=0});
      held.left=cellPassage&&!secondHalf&&keyTaken;held.right=!held.left;
      let targetY=cellPassage&&!secondHalf?EXIT_Y:BAND_TOP+BAND_H*.55;
      const crate=obstacles.find(c=>Math.abs(c.x-santa.x)<150&&
        (held.right?c.x>santa.x-75:c.x<santa.x+75)&&Math.abs(c.y-targetY)<70);
      if(crate)targetY=clamp(crate.y+(targetY<crate.y?-70:70),BAND_TOP+12,BAND_BOT-8);
      held.up=santa.y>targetY+3;held.down=santa.y<targetY-3;
      played+=.05;update(.05);
      if(previous)second+=.05;else first+=.05;
      previous=secondHalf;
    }
    return {state,first,second};
  }
};`;
function inject(code, extra) {
  const end = code.lastIndexOf('})();');
  assert.notEqual(end, -1);
  return code.slice(0, end) + extra + '\n' + code.slice(end);
}
const mime = { '.js':'application/javascript', '.html':'text/html', '.css':'text/css', '.webp':'image/webp' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/test-parent') {
    res.writeHead(200, {'Content-Type':'text/html'});
    return res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><script>window.messages=[];addEventListener("message",e=>messages.push({origin:e.origin,data:e.data}))</script><iframe style="width:844px;height:390px;border:0" src="/holding-camp/?stage=the-cell-passage&bonus=2&sequence=1&runId=test-run"></iframe>');
  }
  if (url.pathname === '/holding-camp/game.js') {
    const old = baseline && (req.headers.referer || '').includes('baseline=1');
    res.writeHead(200, {'Content-Type':'application/javascript'});
    return res.end(inject(old ? baseline : source, trace + (old ? '' : hooks)));
  }
  const requested = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (requested !== root && !requested.startsWith(root + path.sep)) return res.writeHead(403).end();
  const target = fs.existsSync(requested) && fs.statSync(requested).isDirectory() ? path.join(requested,'index.html') : requested;
  fs.readFile(target, (error,data) => {
    if (error) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type':mime[path.extname(target)] || 'application/octet-stream'}); res.end(data);
  });
});
async function start(page) {
  await page.locator('#start').tap();
  await page.evaluate(() => {window.orientation=90;dispatchEvent(new Event('orientationchange'))});
  await page.waitForFunction(() => campTest.snap().state === 'play', null, {polling:50});
}
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await webkit.launch({headless:true});
  try {
    const context = await browser.newContext({...devices['iPhone 13'], viewport:{width:844,height:390}});
    await context.addInitScript(() => {
      window.requestAnimationFrame = () => 0;
      Object.defineProperty(window, 'orientation', {value:0,writable:true,configurable:true});
      let seed=12345; Math.random=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646};
    });
    await context.route(/\.(mp3|mp4|wav|m4a)(\?.*)?$/, route => route.fulfill({status:204}));
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const stage of ['the-cell-passage','hold-the-gate','']) {
      if (baseline) {
        const before=await context.newPage(), after=await context.newPage();
        await before.goto(`${base}/holding-camp/?stage=${stage}&practiceHalf=first&baseline=1`);
        await after.goto(`${base}/holding-camp/?stage=${stage}&practiceHalf=first`);
        assert.deepEqual(await after.evaluate(()=>firstTrace()),await before.evaluate(()=>firstTrace()));
        await before.close(); await after.close();
      }
      const page=await context.newPage(), errors=[];
      page.on('pageerror', error=>errors.push(error.message));
      await page.goto(`${base}/holding-camp/?stage=${stage}&bonus=2&sequence=1&runId=test-run`);
      await start(page);
      await page.evaluate(()=>{window.events=0;addEventListener('holding-camp:complete',()=>events++);campTest.midpoint()});
      let s=await page.evaluate(()=>campTest.snap());
      assert.equal(s.secondHalf,true); assert.equal(s.hp,7); assert.equal(s.stamina,10);
      assert.equal(s.weapon,null); assert.equal(s.keyTaken,stage==='the-cell-passage');
      assert.equal(await page.evaluate(()=>events),0);
      await page.evaluate(()=>campTest.fail());
      assert.equal((await page.evaluate(()=>campTest.snap())).state,'lose');
      await page.locator('#retry-lose').tap();
      s=await page.evaluate(()=>campTest.snap());
      assert.equal(s.secondHalf,true); assert.equal(s.hp,7); assert.equal(s.stamina,10);
      await page.evaluate(()=>campTest.signal());
      s=await page.evaluate(()=>campTest.snap());
      assert.ok(s.waves[0].signalAt>s.played); assert.equal(s.foes.length,0);
      await page.evaluate(()=>campTest.tick(1.3));
      assert.ok((await page.evaluate(()=>campTest.snap())).foes.length);
      await page.locator('#pause').tap(); await page.locator('#give-up').tap();
      assert.equal((await page.evaluate(()=>campTest.snap())).secondHalf,true);
      await page.evaluate(()=>campTest.finish());
      assert.equal(await page.evaluate(()=>events),1);
      assert.deepEqual(errors,[]);
      await page.close();

      const bot=await context.newPage();
      await bot.goto(`${base}/holding-camp/?stage=${stage}`);await start(bot);
      const result=await bot.evaluate(()=>campTest.drive());
      assert.equal(result.state,'win',JSON.stringify(result));
      console.log(`Camp ${stage||'yard'}: first ${result.first.toFixed(1)}s, second ${result.second.toFixed(1)}s, ratio ${(result.second/result.first).toFixed(2)} (movement bot, guards disabled).`);
      await bot.close();
    }
    const yard=await context.newPage();
    await yard.goto(`${base}/holding-camp/?practiceHalf=second`);await start(yard);
    assert.equal((await yard.evaluate(()=>campTest.battle())).hp,0);
    await yard.evaluate(()=>campTest.reset());
    assert.deepEqual(await yard.evaluate(()=>campTest.cover()),[true,false]);
    const oldLights=(await yard.evaluate(()=>campTest.snap())).lights;
    await yard.evaluate(()=>campTest.tick(1));
    assert.notDeepEqual((await yard.evaluate(()=>campTest.snap())).lights,oldLights);
    const last=(await yard.evaluate(()=>campTest.snap())).waves.length-1;
    await yard.evaluate(index=>campTest.stageWave(index),last);
    await yard.evaluate(()=>campTest.tick(1.3));
    assert.deepEqual(await yard.evaluate(()=>campTest.bossCue()),['wind','go']);
    if (process.env.CAMP_SCREENSHOT) {
      await yard.evaluate(()=>campTest.render());
      await yard.screenshot({path:process.env.CAMP_SCREENSHOT});
    }
    await yard.close();

    const gate=await context.newPage();
    await gate.goto(`${base}/holding-camp/?stage=hold-the-gate&practiceHalf=second`);await start(gate);
    const breather=await gate.evaluate(()=>campTest.breather());
    assert.equal(breather.spawned,false);assert.ok(breather.until>breather.now);
    await gate.evaluate(()=>campTest.tick(2.1));
    const finalWave=(await gate.evaluate(()=>campTest.snap())).waves.length-1;
    await gate.evaluate(index=>campTest.stageWave(index),finalWave);
    await gate.evaluate(()=>campTest.tick(1.3));
    assert.deepEqual((await gate.evaluate(()=>campTest.snap())).foes.filter(e=>e.state!=='gone').map(e=>e.kind),['enforcer']);
    await gate.close();

    const parent=await context.newPage();await parent.goto(`${base}/test-parent`);
    const frame=parent.frame({url:/holding-camp/});await start(frame);await frame.evaluate(()=>campTest.midpoint());
    assert.equal(await parent.evaluate(()=>messages.filter(m=>m.data.type==='holding-camp:complete').length),0);
    await frame.evaluate(()=>campTest.finish());
    await parent.waitForFunction(()=>messages.some(m=>m.data.type==='holding-camp:complete'),null,{polling:50});
    const messages=await parent.evaluate(()=>messages.filter(m=>m.data.type==='holding-camp:complete'));
    assert.equal(messages.length,1); assert.equal(messages[0].origin,base); assert.equal(messages[0].data.runId,'test-run');
    await parent.close();
    const menu=await context.newPage(), menuErrors=[];
    menu.on('pageerror',error=>menuErrors.push(error.message));
    await menu.setViewportSize({width:390,height:844});await menu.goto(`${base}/`);
    await menu.locator('#pin').fill(await menu.evaluate(()=>TEST_PIN));
    await menu.locator('#campaign-start').click();await menu.locator('#test-mode').click();
    const row=menu.locator('.chapter-menu-row').nth(8), savedPin=await menu.evaluate(()=>localStorage.getItem(PIN_KEY));
    for(let level=0;level<3;level++)for(const half of ['first','second']){
      await row.locator('.chapter-level').selectOption(String(level));await row.locator('.chapter-half').selectOption(half);
      await row.locator('.chapter-minigame').click();await menu.evaluate(()=>introDone());
      await menu.waitForFunction(value=>document.querySelector('#game').contentWindow.location.search.includes('practiceHalf='+value),half,{polling:50});
      const game=menu.frames().find(frame=>frame.url().includes('practiceHalf='+half));
      await game.locator('#start').tap();
      await menu.setViewportSize({width:844,height:390});await menu.evaluate(()=>{window.orientation=90;dispatchEvent(new Event('orientationchange'))});
      await game.waitForFunction(()=>campTest.snap().state==='play',null,{polling:50});
      assert.equal((await game.evaluate(()=>campTest.snap())).secondHalf,half==='second');
      await game.evaluate(value=>value==='first'?campTest.midpoint():campTest.finish(),half).catch(async error=>{
        if(!await menu.getByRole('heading',{name:'Chapter menu'}).isVisible())throw error;
      });
      await menu.getByRole('heading',{name:'Chapter menu'}).waitFor();
      assert.equal(await menu.evaluate(()=>localStorage.getItem(PIN_KEY)),savedPin);
      await menu.setViewportSize({width:390,height:844});await menu.evaluate(()=>{window.orientation=0;dispatchEvent(new Event('orientationchange'))});
    }
    assert.deepEqual(menuErrors,[]);await menu.close();
    await context.close();
    console.log('Camp iPhone-sized WebKit continuation tests passed.');
  } finally { await browser.close(); server.close(); }
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
