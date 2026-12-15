'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const game = require('./course.js');

function step(run, seconds, input = { brake: false, steer: 0 }) {
  for (let elapsed = 0; elapsed < seconds; elapsed += 0.05) game.step(run, 0.05, input);
}

test('midpoint and retries restore bonus lives and rebuild second-half state', () => {
  for (let index = 0; index < 3; index++) {
    const run = game.createRun(index, 2);
    run.damage = 4;
    run.collected.add(0);
    game.beginSecondHalf(run);
    assert.equal(run.secondHalf, true);
    assert.equal(run.damage, 0);
    assert.equal(run.fallLimit, 5);
    assert.equal(run.z, 0);
    assert.equal(run.collected.size, 0);
    const freshMarkers = run.course.markers.map(marker => [marker.z, marker.x]);
    run.damage = 3;
    run.collected.add(0);
    run.craters.push({ z: 2, x: 1 });
    run.course.attacks[0].resolved = true;
    game.retryCheckpoint(run);
    assert.equal(run.damage, 0);
    assert.ok(run.collected.has(0));
    game.beginSecondHalf(run);
    assert.equal(run.collected.size, 0);
    assert.deepEqual(run.craters, []);
    assert.equal(run.course.attacks[0].resolved, undefined);
    assert.deepEqual(run.course.markers.map(marker => [marker.z, marker.x]), freshMarkers);
  }
});

test('dispatch forks are signed and a missed pouch returns to its fork with earlier pouches', () => {
  const run = game.createRun(0, 0, true);
  for (const marker of run.course.markers) {
    const fork = run.level.forks.find(item => marker.z > item.start && marker.z < item.end &&
      Math.sign(marker.x - game.center(0, marker.z, true)) === item.side);
    assert.ok(fork);
    assert.ok(run.course.objects.some(item => item.type === 'sign' && item.objective &&
      item.z >= fork.start - 40 && item.z < fork.end));
    assert.equal(game.trails(0, marker.z, true).length, 3);
  }
  const missed = run.course.markers[1];
  const fork = run.level.forks.find(item => missed.z > item.start && missed.z < item.end);
  run.collected.add(0);
  run.z = missed.z + 163;
  run.x = game.center(0, run.z, true);
  run.target = run.x;
  game.step(run, 0.05, { brake: false, steer: 0 });
  assert.ok(run.pendingReturn);
  step(run, 2.1);
  assert.ok(run.z < fork.start);
  assert.ok(run.collected.has(0));
  assert.equal(run.collected.has(missed.id), false);
});

test('relay handoff requires releasing the steering and overshoots are recoverable', () => {
  const run = game.createRun(1, 0, true);
  const marker = run.course.markers[0];
  assert.ok(run.course.attacks.every(attack => Math.abs(attack.z - marker.z) >= 145));
  assert.ok(run.course.obstacles.every(obstacle => Math.abs(obstacle.z - marker.z) >= 110));
  run.z = marker.z;
  run.x = marker.x;
  run.target = marker.x;
  run.speed = 0;
  step(run, 0.7, { brake: false, steer: 1 });
  assert.equal(run.collected.size, 0);
  run.z = marker.z;
  run.x = marker.x;
  run.target = marker.x;
  run.speed = 0;
  step(run, 0.65);
  assert.ok(run.collected.has(marker.id));
  assert.ok(run.handoffFlashUntil > run.elapsed);

  const second = run.course.markers[1];
  run.z = second.z + 163;
  run.x = game.center(1, run.z, true);
  run.target = run.x;
  const damage = run.damage;
  game.step(run, 0.05, { brake: false, steer: 0 });
  assert.ok(run.pendingReturn);
  assert.equal(run.damage, damage);
  step(run, 2.1);
  assert.ok(run.z < second.z);
  assert.ok(run.collected.has(marker.id));
});

test('runway bombs warn, leave persistent craters and keep active rifle/offroad pressure', () => {
  const run = game.createRun(2, 0, true);
  const craters = run.course.attacks.filter(attack => attack.runwayCrater);
  assert.equal(craters.length, 8);
  assert.ok(run.course.attacks.some(attack => attack.kind === 'gun'));
  const bomb = craters[0];
  assert.ok(craters.every((attack, index, list) => index === 0 || attack.z - list[index - 1].z > 1000));
  run.z = bomb.z - 200;
  run.x = game.center(2, bomb.z, true) - bomb.side * game.RUNWAY_HALF * 0.6;
  run.target = run.x;
  run.speed = 0;
  game.step(run, 0.05, { brake: true, steer: 0 });
  assert.ok(bomb.startedAt);
  assert.equal(run.craters.length, 0);
  step(run, 1.7, { brake: true, steer: 0 });
  assert.equal(run.craters.length, 0);
  run.z = bomb.z - 110;
  game.step(run, 0.05, { brake: true, steer: 0 });
  assert.equal(run.craters.length, 1);
  assert.equal(run.closedLane.side, bomb.side);
  const crater = run.craters[0];
  run.z = bomb.z - 1;
  run.x = game.center(2, bomb.z, true) - bomb.side * game.RUNWAY_HALF * 0.6;
  run.target = run.x;
  run.speed = 80;
  run.grace = 0;
  game.step(run, 0.05, { brake: false, steer: 0 });
  assert.equal(run.damage, 0);
  assert.equal(run.craters[0], crater);
  run.z = bomb.z - 1;
  run.x = crater.x;
  run.target = crater.x;
  run.speed = 80;
  run.grace = 0;
  game.step(run, 0.05, { brake: false, steer: 0 });
  assert.equal(run.damage, 1);
  game.beginSecondHalf(run);
  assert.equal(run.craters.length, 0);
  assert.equal(run.closedLane, null);
});

test('each warned runway pattern permits a timely crossover using real steering', () => {
  for (let index = 0; index < 8; index++) {
    const run = game.createRun(2, 0, true);
    const bomb = run.course.attacks.filter(attack => attack.runwayCrater)[index];
    assert.ok(run.course.obstacles.every(obstacle => obstacle.z < bomb.z - game.WARNING_DISTANCE - 100 || obstacle.z > bomb.z + 100));
    run.z = bomb.z - game.WARNING_DISTANCE + 1;
    run.x = game.center(2, run.z, true) + bomb.side * game.RUNWAY_HALF * .6;
    run.target = run.x;
    run.grace = 0;
    for (let frame = 0; frame < 100 && run.z <= bomb.z + 5 && !run.failed; frame++) {
      const desired = game.center(2, run.z + 150, true) - bomb.side * game.RUNWAY_HALF * .7;
      const difference = desired - run.target;
      game.step(run, .05, { brake: false, steer: difference > .7 ? 1 : difference < -.7 ? -1 : 0 });
    }
    assert.ok(run.z > bomb.z, `Did not pass bomb ${index + 1}`);
    assert.equal(run.damage, 0, `Crossover hit at bomb ${index + 1}`);
    assert.ok(run.craters.some(crater => crater.z === bomb.z));
  }
});

test('both halves have reachable objectives with continuous steering and hazards disabled', () => {
  for (let index = 0; index < 3; index++) {
    const times = [];
    for (const secondHalf of [false, true]) {
      const run = game.createRun(index, 0, secondHalf);
      run.course.obstacles = [];
      run.course.attacks = [];
      run.course.trees = [];
      for (let frames = 0; frames < 24000 && !run.finished && !run.failed; frames++) {
        const marker = run.course.markers.find(item => !run.collected.has(item.id));
        const fork = marker && (run.level.forks.find(item => marker.z > item.start && marker.z < item.end &&
          Math.sign(marker.x - game.center(index, marker.z, secondHalf)) === item.side) ||
          run.level.forks.find(item => marker.z > item.start && marker.z < item.end));
        const look = run.z + 250;
        const paths = game.trails(index, look, secondHalf);
        let target = paths[0].x;
        if (fork && look > fork.start && look < fork.end && marker.z > run.z - 50) {
          const branch = paths.find((item, lane) => lane && Math.sign(item.x - paths[0].x) === fork.side);
          if (branch) target = branch.x;
        }
        if (marker && Math.abs(marker.z - run.z) < 180) target = marker.x;
        const difference = target - run.target;
        let steer = difference > .7 ? 1 : difference < -.7 ? -1 : 0;
        if (index === 1 && secondHalf && marker &&
          Math.abs(marker.z - run.z) < game.POST_APPROACH && Math.abs(marker.x - run.x) < game.POST_RADIUS) steer = 0;
        game.step(run, .05, { brake: false, steer });
      }
      assert.equal(run.finished, true, `Level ${index + 1}, ${secondHalf ? 'second' : 'first'} half`);
      times.push(run.elapsed);
    }
    const ratio = times[1] / times[0];
    assert.ok(ratio >= .75 && ratio <= 1.25, `Level ${index + 1} hazard-free movement ratio: ${ratio}`);
  }
});

test('the quick forks reach the new dispatches and wider opposite turns fail cleanly before returning', () => {
  for (const useFork of [false, true]) {
    const run = game.createRun(0, 0, true);
    run.course.obstacles = [];
    run.course.attacks = [];
    run.course.trees = [];
    const visited = new Set();
    for (let frame = 0; frame < 24000 && !run.finished && !run.failed; frame++) {
      const marker = run.course.markers.find(item => !run.collected.has(item.id));
      const fork = marker && run.level.forks.find(item => marker.z > item.start && marker.z < item.end &&
        Math.sign(marker.x - game.center(0, marker.z, true)) === item.side);
      const paths = game.trails(0, run.z + 250, true);
      let target = paths[0].x;
      if (useFork && fork && run.z + 250 > fork.start && run.z + 250 < fork.end) {
        const branch = paths.find((item, lane) => lane && Math.sign(item.x - paths[0].x) === fork.side);
        if (branch) target = branch.x;
      }
      if (useFork && marker && Math.abs(marker.z - run.z) < 180) target = marker.x;
      const current = game.trails(0, run.z, true);
      if (fork && current[1] && Math.abs(current[1].x - current[0].x) > 25 &&
        current.some((lane, idx) => idx > 0 && Math.abs(run.x - lane.x) < lane.width / 2)) visited.add(fork.start);
      const difference = target - run.target;
      game.step(run, .05, { brake: false, steer: difference > .7 ? 1 : difference < -.7 ? -1 : 0 });
    }
    if (useFork) {
      assert.equal(run.finished, true);
      assert.equal(visited.size, 3);
    } else {
      assert.ok(run.loops > 0);
    }
  }
});
