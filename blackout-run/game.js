'use strict';

(() => {
  const { levels, DISTANCE, BOMB_RADIUS, BOMB_FLIGHT, RUNWAY_HALF, GUN_SHOT_SPACING, RIFLE_SWEEP, FALL_SECONDS, POST_RADIUS, POST_APPROACH, clamp, center, createRun, beginSecondHalf, retryCheckpoint, step } = BlackoutRun;
  const el = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const embedded = window.parent !== window && params.has('runId');
  const stage = levels.findIndex(level => level.id === params.get('stage'));
  const practiceHalf = params.get('practiceHalf');
  const bonus = /^[1-3]$/.test(params.get('bonus') || '') ? Number(params.get('bonus')) : 0;

  function sendToCampaign(type) {
    const target = location.origin === 'null' ? '*' : location.origin;
    window.parent.postMessage({ type, runId: params.get('runId') }, target);
  }
  const canvas = el('slope');
  const steerLeft = el('steer-left');
  const steerRight = el('steer-right');
  const ctx = canvas.getContext('2d');
  const ground = document.createElement('canvas');
  const groundCtx = ground.getContext('2d');
  const skierLayer = document.createElement('canvas');
  const skierPaint = skierLayer.getContext('2d');
  const groundTiles = [];
  const art = {};
  const scenery = ['valley', 'forest', 'airstrip'];
  const surfaces = ['powder-trail', 'relay-trail', 'runway-ice'];
  const surfaceTint = ['#9fa6c30a', '#3c58551f', '#19334b20'];
  const skiPoses = ['ski-glide', 'ski-tuck', 'ski-carve', 'ski-plant', 'ski-straight', 'ski-turn'];
  const fallPoses = [
    { name: 'ski-stumble', until: 0.19, height: 0.96 },
    { name: 'ski-tumble', until: 0.42, height: 0.79 },
    { name: 'ski-slide', until: 0.70, height: 0.53 },
    { name: 'ski-rise', until: 1, height: 0.82 }
  ];
  const bounds = {
    pine: [4.4, 6.4], rock: [1.95, 0.95], sign: [2.55, 3.5],
    satchel: [1.33, 1.1], post: [3.4, 4.5], cabin: [6.1, 4.7], hangar: [9, 4.9],
    lantern: [0.8, 1.3], rifleman: [2.6, 4.1], stump: [2.35, 1.65], log: [2, 1.85], snowbank: [4.6, 1.15], heart: [1.15, 1.15]
  };
  let selected = 0;
  let run = createRun(selected);
  let state = 'menu';
  let width, height, horizon, skiLine, focal;
  let paintTime = 0;
  let lastFrame = 0;
  let cameraX = 0;
  let lean = 0;
  let motionPhase = 0;
  let brakeBlend = 0;
  const key = { left: false, right: false };
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const flakes = Array.from({ length: 62 }, (_, i) => ({
    x: (i * 0.61803398875) % 1,
    y: (i * 0.41421356237) % 1,
    size: 0.8 + (i % 7) * 0.21,
    speed: 0.027 + (i % 11) * 0.004
  }));
  const selection = levels.map((level, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${index + 1} · ${level.title}`;
    button.addEventListener('click', () => choose(index));
    el('levels').append(button);
    return button;
  });

  function clearInput() {
    key.left = key.right = false;
    steerLeft.classList.remove('held');
    steerRight.classList.remove('held');
  }

  function show(next) {
    state = next;
    clearInput();
    el('start-sheet').hidden = state !== 'menu';
    el('steer-pad').hidden = state !== 'run';
    el('paused').hidden = state !== 'paused';
    el('results').hidden = state !== 'results';
    el('gameover').hidden = state !== 'gameover';
    el('hud').hidden = state !== 'run' && state !== 'paused';
    updateMissedWarning();
    if (next === 'paused') el('resume').focus({ preventScroll: true });
    if (next === 'results') el('next').focus({ preventScroll: true });
    if (next === 'gameover') el('restart-level').focus({ preventScroll: true });
  }

  function choose(index) {
    selected = index;
    run = createRun(index, bonus);
    cameraX = run.x;
    lean = 0;
    motionPhase = 0;
    brakeBlend = 0;
    el('briefing').textContent = levels[index].briefing;
    if (practiceHalf === 'second') {
      el('briefing').textContent = index === 0
        ? 'Start at the checkpoint. Follow the quick forks or the wider trail and recover the new pouches.'
        : index === 1
          ? 'Start at the checkpoint. Release the arrows in each gold zone to hand over the warning.'
          : 'Start at the checkpoint. Cross away from each warned runway lane and its crater.';
    }
    if (embedded) el('mode-label').textContent = `Chapter 1 · Level ${index + 1} · ${levels[index].title}`;
    el('briefing-bonus').hidden = bonus === 0;
    if (bonus) el('briefing-bonus').textContent = `Quiz bonus · ${bonus} extra ${bonus === 1 ? 'life' : 'lives'}.`;
    selection.forEach((button, i) => button.setAttribute('aria-pressed', String(index === i)));
    show('menu');
  }

  function start(index) {
    selected = index;
    run = createRun(index, bonus, practiceHalf === 'second');
    run.speed = 0;
    cameraX = run.x;
    lean = 0;
    motionPhase = 0;
    brakeBlend = 0;
    show('run');
    updateHud();
  }

  function finish() {
    el('result-title').textContent = run.index === 2 ? 'Warning delivered' : run.index === 1 ? 'Dispatch confirmed' : 'Dispatch recovered';
    const seconds = Math.round(run.elapsed);
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    el('result-details').textContent = `${time} on the trail · ${run.crashes} ${run.crashes === 1 ? 'fall' : 'falls'}`;
    el('next').textContent = run.index === 2 ? 'Playtest menu' : 'Next level';
    show('results');
    if (embedded) sendToCampaign('blackout-run:complete');
  }

  function gameOver() {
    el('gameover-copy').textContent = run.secondHalf
      ? 'Return to the midpoint with your starting lives.'
      : 'Rudolph was made into hamburgers.';
    el('restart-level').textContent = run.secondHalf ? 'Retry from midpoint' : 'Restart level';
    show('gameover');
  }

  const actions = {
    start: () => { if (state === 'menu') start(selected); },
    pause: () => show('paused'),
    resume: () => show('run'),
    checkpoint: () => { retryCheckpoint(run); show('run'); },
    choose: () => choose(selected),
    'menu-back': () => choose(selected),
    'restart-sequence': () => sendToCampaign('trent:restart-minigame'),
    replay: () => start(selected),
    'restart-level': () => {
      if (run.secondHalf) {
        beginSecondHalf(run);
        cameraX = run.x;
        show('run');
      } else start(selected);
    },
    next: () => selected === 2 ? choose(selected) : start(selected + 1)
  };
  for (const [id, handler] of Object.entries(actions)) el(id).addEventListener('click', handler);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'run') show('paused');
  });

  function skierSize() {
    return Math.min(height * 0.21, width * 0.36);
  }

  function viewPosition() {
    return run.x;
  }

  function holdSteer(button, direction) {
    button.addEventListener('pointerdown', event => {
      if (state !== 'run' || !event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      key[direction] = true;
      button.classList.add('held');
      button.setPointerCapture(event.pointerId);
    });
    const release = event => {
      if (event.pointerId !== undefined && button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
      key[direction] = false;
      button.classList.remove('held');
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('contextmenu', event => event.preventDefault());
  }
  holdSteer(steerLeft, 'left');
  holdSteer(steerRight, 'right');
  const bindings = { ArrowLeft: 'left', ArrowRight: 'right' };
  document.addEventListener('keydown', event => {
    if (state !== 'run' || !bindings[event.key]) return;
    event.preventDefault();
    key[bindings[event.key]] = true;
  });
  document.addEventListener('keyup', event => {
    if (bindings[event.key]) key[bindings[event.key]] = false;
  });

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, 2.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ground.width = Math.round(width);
    ground.height = Math.round(height);
    const spriteBounds = Math.ceil(skierSize() * 2.7);
    skierLayer.width = skierLayer.height = spriteBounds;
    horizon = height * 0.345;
    const padBottom = parseFloat(getComputedStyle(el('steer-pad')).bottom) || 8;
    skiLine = Math.min(height * 0.895, height - padBottom - 72);
    focal = Math.min(width * 0.043, height * 0.062);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  function project(x, distance, view) {
    const depth = 1 / (1 + distance / 61);
    return {
      x: width / 2 + (x - view) * focal * depth,
      y: horizon + (skiLine - horizon) * depth,
      scale: focal * depth
    };
  }

  function drawBackdrop(view) {
    const image = art[scenery[run.index]];
    ctx.fillStyle = '#223b58';
    ctx.fillRect(0, 0, width, height);
    if (!image) return;
    const aspectWidth = Math.max(width + 25, height * image.width / image.height);
    ctx.drawImage(image, (width - aspectWidth) / 2 - view * 1.1, 0, aspectWidth, height);
  }

  function drawGround(view) {
    const tile = groundTiles[run.index];
    if (tile) {
      groundCtx.clearRect(0, 0, width, height);
      const sourceHeight = tile.height / 3;
      const period = sourceHeight * 2;
      const phase = (period - run.z * 1.7 % period) % period;
      const span = tile.width * 0.78;
      const sourceLeft = (tile.width - span) * (0.5 + clamp(view / 70, -0.48, 0.48));
      groundCtx.drawImage(tile, sourceLeft, phase, span, sourceHeight * 0.72, 0, horizon, width, height - horizon);
      groundCtx.fillStyle = surfaceTint[run.index];
      groundCtx.fillRect(0, horizon, width, height - horizon);
      const blend = groundCtx.createLinearGradient(0, horizon + height * 0.045, 0, horizon + height * 0.16);
      blend.addColorStop(0, 'transparent');
      blend.addColorStop(1, 'white');
      groundCtx.globalCompositeOperation = 'destination-in';
      groundCtx.fillStyle = blend;
      groundCtx.fillRect(0, 0, width, height);
      groundCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(ground, 0, 0);
    }

  }

  function drawRunway(view) {
    const half = RUNWAY_HALF;
    const step = 48;
    const first = Math.ceil((run.z - 30) / step) * step;
    ctx.fillStyle = 'rgba(78, 86, 96, 0.42)';
    for (let mark = first; mark < run.z + 520; mark += step) {
      const near = mark - run.z;
      const far = near + step + 2;
      const beginX = center(run.index, mark, run.secondHalf);
      const endX = center(run.index, mark + step, run.secondHalf);
      const corners = [project(beginX - half, near, view), project(beginX + half, near, view),
        project(endX + half, far, view), project(endX - half, far, view)];
      ctx.beginPath();
      corners.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
    }
    const spacing = 102;
    const dash = Math.ceil((run.z - 28) / spacing) * spacing;
    ctx.fillStyle = '#eef3f8cc';
    for (let mark = dash; mark < run.z + 500; mark += spacing) {
      const near = mark - run.z;
      const far = near + 27;
      const beginX = center(run.index, mark, run.secondHalf);
      const endX = center(run.index, mark + 27, run.secondHalf);
      const corners = [project(beginX - 0.28, near, view), project(beginX + 0.28, near, view),
        project(endX + 0.28, far, view), project(endX - 0.28, far, view)];
      ctx.beginPath();
      corners.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawPostApproach(view) {
    for (const post of run.course.markers) {
      if (post.type !== 'post' || run.collected.has(post.id)) continue;
      const distance = post.z - run.z;
      if (distance < -POST_APPROACH || distance > 260) continue;
      const near = Math.max(-13, distance - POST_APPROACH);
      const far = distance + POST_APPROACH;
      const corners = [project(post.x - POST_RADIUS, near, view), project(post.x + POST_RADIUS, near, view),
        project(post.x + POST_RADIUS, far, view), project(post.x - POST_RADIUS, far, view)];
      ctx.save();
      ctx.fillStyle = '#f8ba4829';
      ctx.strokeStyle = '#ffd46cdb';
      ctx.lineWidth = 2;
      ctx.beginPath();
      corners.forEach(({ x, y }, i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawHandoff(view) {
    if (run.handoff > 0) {
      const post = run.course.markers.find(item => !run.collected.has(item.id) &&
        Math.abs(item.z - run.z) <= POST_APPROACH && Math.abs(item.x - run.x) <= POST_RADIUS);
      if (post) {
        const point = project(post.x, Math.max(-13, post.z - run.z), view);
        ctx.save();
        ctx.strokeStyle = '#fff2b0';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(point.x, point.y - 20, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, run.handoff / 0.55));
        ctx.stroke();
        ctx.restore();
      }
    }
    if (!reducedMotion.matches && run.elapsed < run.handoffFlashUntil) {
      ctx.save();
      ctx.strokeStyle = '#ffe49a';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, width - 8, height - 8);
      ctx.restore();
    }
  }

  function drawCraters(view) {
    for (const crater of run.craters) {
      const distance = crater.z - run.z;
      if (distance < -18 || distance > 395) continue;
      const point = project(crater.x, distance, view);
      ctx.save();
      ctx.fillStyle = '#252b33cc';
      ctx.strokeStyle = '#dfb17a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, Math.max(4, crater.radius * point.scale), Math.max(2, crater.radius * point.scale * .32), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawRunwayWarnings(view) {
    const active = run.course.attacks.find(attack => attack.runwayCrater && attack.startedAt && !attack.resolved);
    const lane = active || (run.closedLane && run.elapsed < run.closedLane.until ? run.closedLane : null);
    if (!lane) return;
    const middle = center(run.index, lane.z, true);
    const inner = middle;
    const outer = middle + lane.side * RUNWAY_HALF;
    const safeOuter = middle - lane.side * RUNWAY_HALF;
    const near = lane.z - run.z - 36;
    const far = lane.z - run.z + 36;
    const points = [project(inner, near, view), project(outer, near, view),
      project(outer, far, view), project(inner, far, view)];
    const safePoints = [project(inner, near, view), project(safeOuter, near, view),
      project(safeOuter, far, view), project(inner, far, view)];
    ctx.save();
    ctx.fillStyle = 'rgba(230, 81, 60, .42)';
    ctx.strokeStyle = '#ffcc84';
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(102, 214, 152, .22)';
    ctx.strokeStyle = '#9effc8';
    ctx.beginPath();
    safePoints.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawObject(object, view, edgePadding = 0) {
    if (object.type === 'heart' && object.taken) return;
    const distance = object.z - run.z;
    const hangar = object.type === 'hangar';
    const marker = object.type === 'satchel' || object.type === 'post';
    const keyMessage = marker || object.objective || object.type === 'cabin' || hangar;
    const messageReach = marker ? 580 : 500;
    if (distance < -18 || (object.id !== undefined && run.collected.has(object.id))) return;
    if (!hangar && distance > 395 && !(keyMessage && distance < messageReach)) return;
    const point = project(object.x, hangar ? Math.min(distance, 610) : distance, view);
    if (edgePadding) point.x = clamp(point.x, edgePadding, width - edgePadding);
    const dim = bounds[object.type];
    const image = art[object.art || object.type];
    if (!image || !dim) return;
    const scale = point.scale * (object.scale ?? 1);
    const landmark = hangar || object.type === 'post' || object.objective;
    const markerFloor = object.type === 'post' ? 0.075 * (object.scale ?? 1) : 0.075;
    const structureScale = landmark ? Math.max(scale, width * (hangar ? 0.105 : markerFloor) / dim[0]) : scale;
    const boxW = dim[0] * structureScale, boxH = dim[1] * structureScale;
    const ratio = object.type === 'log'
      ? 2 * object.radius * point.scale / image.width
      : Math.min(boxW / image.width, boxH / image.height);
    const w = image.width * ratio, h = image.height * ratio;
    const heading = keyMessage;
    const bob = marker && !reducedMotion.matches ? Math.sin(paintTime * 4) * scale * 0.22 : 0;
    ctx.save();
    if (object.type === 'lantern' && object.darkAt <= run.z) ctx.filter = 'brightness(0.30) saturate(0.55)';
    if (marker) {
      ctx.shadowColor = '#ffd36a';
      ctx.shadowBlur = scale * 2.4;
    }
    ctx.translate(point.x, point.y);
    if (object.flip) ctx.scale(-1, 1);
    ctx.drawImage(image, -w / 2, -h - bob, w, h);
    ctx.restore();
    if (heading && distance >= (object.type === 'post' ? -12 : 18) && distance < messageReach) {
      const caption = object.label ? `${object.direction < 0 ? '← ' : ''}${object.label}${object.direction > 0 ? ' →' : ''}`
        : marker ? (object.type === 'post' ? `Relay message ${object.id + 1}` : 'Dispatch pouch') : run.level.destination;
      ctx.save();
      const beacon = object.type === 'post' || object.objective;
      const fontSize = beacon ? 14 : 12;
      ctx.font = `800 ${fontSize}px system-ui`;
      ctx.textAlign = 'center';
      const padding = 8;
      const half = ctx.measureText(caption).width / 2 + padding;
      const labelX = clamp(point.x, half + 6, width - half - 6);
      const labelY = point.y - h - 10;
      ctx.fillStyle = beacon ? '#f8c665' : '#142b40e8';
      ctx.fillRect(labelX - half, labelY - fontSize - 4, half * 2, fontSize + 9);
      ctx.fillStyle = beacon ? '#1c2634' : '#ffe4ab';
      ctx.fillText(caption, labelX, labelY);
      ctx.restore();
    }
  }

  function drawAirRaid(attack, view) {
    const progress = clamp((run.elapsed - attack.startedAt) / BOMB_FLIGHT, 0, 1);
    const planeWidth = width * 0.32;
    const span = width + planeWidth;
    const along = -planeWidth * 0.5 + progress * span;
    const x = attack.side < 0 ? along : width - along;
    const y = horizon * 0.62;
    const plane = art.bomber;
    if (plane && progress < 1) {
      const planeHeight = planeWidth * plane.height / plane.width;
      ctx.save();
      ctx.translate(x, y);
      if (attack.side > 0) ctx.scale(-1, 1);
      ctx.drawImage(plane, -planeWidth / 2, -planeHeight / 2, planeWidth, planeHeight);
      ctx.restore();
    }
    const release = 0.42;
    if (progress > release && art.bomb) {
      const drop = clamp((progress - release) / (1 - release), 0, 1);
      const releaseAlong = -planeWidth * 0.5 + release * span;
      const origin = attack.side < 0 ? releaseAlong : width - releaseAlong;
      const impact = project(attack.x, Math.max(0, attack.z - run.z), view);
      const size = 10 + drop * 19;
      const dropX = origin + (impact.x - origin) * drop;
      const dropY = y + (impact.y - y) * drop ** 1.6;
      ctx.drawImage(art.bomb, dropX - size / 2, dropY - size * 1.5, size, size * 1.5);
    }
  }

  function drawRifleZone(attack, view) {
    const near = Math.max(0, attack.z - run.z);
    const far = Math.max(near, attack.z + GUN_SHOT_SPACING - run.z);
    const left = attack.bandLeft ?? attack.x - RIFLE_SWEEP;
    const right = attack.bandRight ?? attack.x + RIFLE_SWEEP;
    const corners = [project(left, far, view), project(right, far, view), project(right, near, view), project(left, near, view)];
    ctx.save();
    ctx.fillStyle = 'rgba(255, 214, 140, 0.06)';
    ctx.strokeStyle = 'rgba(255, 226, 170, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    corners.slice(1).forEach(point => ctx.lineTo(point.x, point.y));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawAttack(view) {
    const attack = run.attack;
    if (attack && attack.kind !== 'bomb') {
      const distance = attack.z - run.z;
      drawRifleZone(attack, view);
      const impactDistance = Math.max(0, (attack.impactZ ?? attack.z) - run.z);
      const target = project(attack.x, impactDistance, view);
      const radius = target.scale * 1.25;
      ctx.save();
      ctx.fillStyle = 'rgba(244, 96, 32, 0.62)';
      ctx.strokeStyle = '#ffe19a';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.ellipse(target.x, target.y, radius, Math.max(4, radius * 0.28), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      const padding = 18;
      drawObject({ type: 'rifleman', x: attack.shooterX, z: attack.z, flip: attack.side > 0 }, view, padding);
      const muzzle = project(attack.shooterX, distance, view);
      muzzle.x = clamp(muzzle.x, padding, width - padding) - attack.side * muzzle.scale * 0.53;
      muzzle.y -= muzzle.scale * 1.9;
      const age = run.elapsed - attack.startedAt;
      const cadence = 0.26;
      const roundsFired = Math.floor(age / cadence);
      for (let round = Math.max(0, roundsFired - 1); round <= roundsFired; round++) {
        const sinceShot = age - round * cadence;
        const progress = sinceShot / 0.34;
        if (progress >= 1) continue;
        const landing = impactDistance;
        const hit = project(attack.x, landing, view);
        const point = t => [muzzle.x + (hit.x - muzzle.x) * t, muzzle.y + (hit.y - muzzle.y) * t];
        if (sinceShot < 0.07) {
          ctx.fillStyle = '#ffe4a2';
          ctx.beginPath();
          ctx.arc(muzzle.x, muzzle.y, Math.max(2, 7 * (1 - sinceShot / 0.07)), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(...point(Math.max(0, progress - 0.30)));
        ctx.lineTo(...point(progress));
        ctx.strokeStyle = '#f69939';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = '#fff1aa';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    for (const bomb of run.course.attacks) {
      if (bomb.kind !== 'bomb' || !bomb.startedAt || run.elapsed - bomb.startedAt > BOMB_FLIGHT) continue;
      if (!bomb.resolved && bomb.z >= run.z - 8) {
        const distance = bomb.z - run.z;
        const target = project(bomb.x, Math.max(0, distance), view);
        const radius = target.scale * BOMB_RADIUS;
        ctx.save();
        ctx.fillStyle = '#f6504655';
        ctx.strokeStyle = '#ff9e83';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.ellipse(target.x, target.y, radius, Math.max(4, radius * 0.28), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      drawAirRaid(bomb, view);
    }
    const blast = run.lastBlast;
    if (!blast || blast.expires <= run.elapsed || !art.blast) return;
    const point = project(blast.x, Math.max(-25, blast.z - run.z), view);
    const fraction = clamp((blast.expires - run.elapsed) / 0.65, 0, 1);
    const size = point.scale * (4.4 + (1 - fraction) * 2);
    ctx.save();
    ctx.globalAlpha = fraction;
    ctx.drawImage(art.blast, point.x - size / 2, point.y - size * 0.84, size, size);
    ctx.restore();
  }

  function drawSkier(view) {
    const fallProgress = (run.elapsed - run.lastCrash) / FALL_SECONDS;
    const fall = fallProgress < 1 ? fallPoses.find(pose => fallProgress < pose.until) : null;
    const point = project(run.x, 0, view);
    const size = skierSize();
    const lowMotion = reducedMotion.matches;

    skierPaint.setTransform(1, 0, 0, 1, 0, 0);
    skierPaint.clearRect(0, 0, skierLayer.width, skierLayer.height);
    skierPaint.translate(skierLayer.width / 2, skierLayer.height / 2);
    skierPaint.globalCompositeOperation = 'source-over';
    function pose(name, heightScale = 1, anchor = 0.5, mirror = false) {
      const image = art[name];
      if (!image) return;
      const h = size * heightScale;
      const w = h * image.width / image.height;
      skierPaint.save();
      if (mirror) skierPaint.scale(-1, 1);
      skierPaint.drawImage(image, -w * anchor, -h, w, h);
      skierPaint.restore();
    }

    const stroke = (1 - Math.cos(motionPhase * Math.PI * 2)) / 2;
    const bob = fall || lowMotion ? 0 : (stroke - 0.5) * 3;
    const turn = clamp((Math.abs(lean) - 1.5) / 17, 0, 1);
    const mirror = lean < 0;
    if (fall) {
      pose(fall.name, fall.height);
    } else if (brakeBlend >= 0.35) {
      pose('ski-brake');
    } else if (turn >= 0.35) {
      if (!lowMotion) skierPaint.rotate(lean * 0.005);
      pose(turn > 0.72 && art['ski-turn'] ? 'ski-turn' : 'ski-carve', 0.96, 0.42, mirror);
    } else if (lowMotion) {
      pose('ski-glide');
    } else {
      const step = Math.floor(motionPhase * 4) % 4;
      const push = step === 0 || step === 2;
      pose(push ? 'ski-plant' : 'ski-glide', push ? 0.98 : 1, 0.5, step === 2);
    }
    ctx.drawImage(skierLayer, point.x - skierLayer.width / 2, point.y + bob - skierLayer.height / 2);
  }

  function drawSnowfall() {
    const still = reducedMotion.matches;
    const time = still ? 0 : paintTime;
    ctx.save();
    ctx.fillStyle = '#f4fbff';
    for (const flake of flakes) {
      const y = ((flake.y + time * flake.speed) % 1) * height;
      const x = ((flake.x + time * flake.speed * 0.57) % 1) * width;
      ctx.globalAlpha = 0.29 + flake.size * 0.17;
      ctx.beginPath();
      ctx.ellipse(x, y, flake.size * 0.67, flake.size * (still ? 0.8 : 1.23), -0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    const view = viewPosition();
    drawBackdrop(view);
    drawGround(view);
    if (run.index === 2) {
      drawRunway(view);
      if (run.secondHalf) drawRunwayWarnings(view);
    }
    if (run.index === 1) drawPostApproach(view);
    if (run.secondHalf && run.index === 2) drawCraters(view);
    const objects = run.course.objects;
    for (const object of objects) if (object.z >= run.z) drawObject(object, view);
    drawAttack(view);
    drawSkier(view);
    for (const object of objects) if (object.z < run.z) drawObject(object, view);
    if (run.secondHalf && run.index === 1) drawHandoff(view);
    drawSnowfall();
  }

  let livesShown = '';
  function paintLives(left) {
    const total = run.fallLimit;
    const key = left + '/' + total;
    const lives = el('lives');
    if (key === livesShown) return;
    livesShown = key;
    lives.replaceChildren();
    for (let i = 0; i < total; i++) {
      const mark = document.createElement('span');
      mark.textContent = '♥';
      if (i >= left) mark.className = 'spent';
      lives.append(mark);
    }
    lives.setAttribute('aria-label', `${left} of ${total} lives`);
  }

  function updateMissedWarning() {
    const warning = el('missed-warning');
    const missed = state === 'run' && run.pendingReturn?.marker;
    if (missed) {
      const message = missed.type === 'post'
        ? (run.secondHalf ? 'RELAY MISSED · ANOTHER APPROACH' : 'RELAY MESSAGE MISSED · 1 LIFE')
        : 'DISPATCH MISSED · 1 LIFE';
      if (warning.textContent !== message) warning.textContent = message;
    }
    warning.hidden = !missed;
  }

  function updateHud() {
    updateMissedWarning();
    el('level-name').textContent = `Level ${run.index + 1} · ${run.level.title}${run.secondHalf ? ' · After checkpoint' : ''}`;
    const progress = Math.floor(Math.min(run.z / run.course.length, 1) * 100);
    const falls = Math.max(0, run.fallLimit - run.damage);
    el('run-status').textContent = run.level.objective ? `${run.level.objective} ${run.collected.size}/${run.course.markers.length}` : 'Deliver the warning';
    paintLives(falls);
    el('progress').value = progress;
    el('progress').max = 100;
    const marker = run.course.markers.find(item => !run.collected.has(item.id));
    let hint = '';
    const fork = marker && run.level.forks.find(item => marker.z > item.start && marker.z < item.end);
    const sign = fork && run.course.objects.find(item => item.type === 'sign' && item.objective && item.z >= fork.start && item.z < fork.end);
    if (sign && run.z >= sign.z - 420 && run.z <= sign.z + 40) {
      hint = sign.direction < 0 ? '← Take the left fork at the sign' : 'Take the right fork at the sign →';
    } else if (marker && marker.z - run.z < 560) {
      const direction = marker.x - run.x;
      const arrow = Math.abs(direction) < 1.8 ? '↑' : direction < 0 ? '←' : '→';
      hint = marker.z < run.z ? 'Back before the split'
        : `${arrow} ${marker.type === 'post' ? (run.secondHalf ? 'Release arrows in the gold handoff zone' : 'Ski through the gold relay message') : 'Dispatch pouch ahead'}`;
    } else if (run.speed < 1 && !run.braking) hint = 'Hold an arrow to steer';
    else if (run.index === 2 && progress > 25 && progress < 95) {
      hint = 'Follow the trail lanterns';
    }
    const bombing = run.course.attacks.some(attack => attack.kind === 'bomb' && attack.startedAt && !attack.resolved);
    if (run.attack || bombing) {
      const bomb = run.course.attacks.find(attack => attack.kind === 'bomb' && attack.startedAt && !attack.resolved);
      hint = bombing ? (run.secondHalf && run.index === 2
        ? (bomb.side < 0 ? 'Left lane threatened. Cross right.' : 'Right lane threatened. Cross left.')
        : 'Bomber overhead. Leave the marked area.')
        : run.attack.locked ? 'The aim is fixed. Ski past the marked lane.'
          : 'Gunfire ahead. Steer clear of the marked lane.';
    }
    const hintElement = el('route-hint');
    hintElement.classList.toggle('danger', Boolean(run.attack) || bombing);
    if (hintElement.textContent !== hint) hintElement.textContent = hint;
    const notice = run.elapsed < run.noticeUntil ? run.notice : '';
    if (el('notice').textContent !== notice) el('notice').textContent = notice;
  }

  let waitingForPortrait = false;
  function syncOrientation() {
    const blocked = window.TrentOrientation.blocked(false);
    if (blocked !== waitingForPortrait) clearInput();
    waitingForPortrait = blocked;
    el('rotate').hidden = !blocked || window.TrentOrientation.embedded;
  }
  window.TrentOrientation.subscribe(syncOrientation);
  syncOrientation();

  function tick(now) {
    const dt = lastFrame ? Math.min(0.065, (now - lastFrame) / 1000) : 0;
    lastFrame = now;
    paintTime += dt;
    if (state === 'run' && !waitingForPortrait && dt > 0) {
      const steering = Number(key.right) - Number(key.left);
      step(run, dt, { brake: false, steer: steering });
      lean += (run.lateralVelocity - lean) * (1 - Math.exp(-dt * 7));
      brakeBlend += (Number(run.braking) - brakeBlend) * (1 - Math.exp(-dt * 8));
      motionPhase = (motionPhase + dt * (0.85 + run.speed / 85)) % 1;
      cameraX = run.x;
      updateHud();
      if (run.finished && !run.secondHalf && practiceHalf !== 'first') {
        beginSecondHalf(run);
        cameraX = run.x;
        clearInput();
        updateHud();
      } else if (run.finished) finish();
      else if (run.failed) gameOver();
    }
    draw();
    requestAnimationFrame(tick);
  }

  if (embedded) {
    el('levels').hidden = true;
    el('choose').hidden = true;
    el('restart-sequence').hidden = false;
    el('next').hidden = true;
    el('replay').hidden = true;
    el('menu-back').hidden = true;
  }
  choose(stage < 0 ? 0 : stage);
  const sources = Object.fromEntries([...scenery, ...surfaces, 'ski-brake', ...skiPoses, 'stump-alt', 'log-alt', ...fallPoses.map(pose => pose.name), ...Object.keys(bounds)]
    .map(name => [name, `art/${name}.webp`]));
  Object.assign(sources, {
    rifleman: '../listening-wire/art/guard-rifleman.webp',
    bomber: 'art/bomber-side.webp',
    bomb: '../chimney-road/art/painted-bomb.webp',
    blast: '../frosted-skies/art/painted-missile-explosion.webp',
    heart: '../chapter-2/art/painted-heart.webp'
  });
  el('start').disabled = true;
  Promise.all(Object.entries(sources).map(([name, source]) => {
    const image = new Image();
    image.src = source;
    return image.decode().then(() => { art[name] = image; });
  })).then(() => {
    for (const surface of surfaces) {
      const image = art[surface];
      const tile = document.createElement('canvas');
      tile.width = image.width;
      tile.height = image.height * 3;
      const layer = tile.getContext('2d');
      layer.drawImage(image, 0, 0);
      layer.drawImage(image, 0, 2 * image.height);
      layer.translate(0, 2 * image.height);
      layer.scale(1, -1);
      layer.drawImage(image, 0, 0);
      groundTiles.push(tile);
    }
    el('start').disabled = false;
  }).catch(() => {
    el('briefing').textContent = 'The painted course could not load. Reload to try again.';
  });
  requestAnimationFrame(tick);
})();
