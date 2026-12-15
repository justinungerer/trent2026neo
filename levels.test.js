'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = __dirname;
const campaign = fs.readFileSync(path.join(root, 'campaign.js'), 'utf8');
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(root, 'levels.js'), 'utf8'), { window });
const chapters = vm.runInNewContext(
  campaign.slice(campaign.indexOf('var CHAPTERS = '), campaign.indexOf('var PIN_TO_ID = ')) + 'CHAPTERS'
);

test('every campaign level plays its story before opening the correct game stage', () => {
  let intro, finishIntro, mission, music;
  const context = {
    window: {
      TrentMusic: { startLevel: (chapter, stage) => { music = { chapter, stage }; } },
      TrentChapter6: { startMission: (score, options) => { mission = { score, options }; } }
    },
    URL,
    location: { href: 'https://example.test/game/' },
    closeMission() {},
    playIntro(data, done) { intro = data; finishIntro = done; },
    openMissionFrame(url) { mission = new URL(url); }
  };
  vm.runInNewContext(campaign.slice(
    campaign.indexOf('function launchMissionLevel('),
    campaign.indexOf('function launchQuizPractice(')
  ), context);

  for (const chapter of chapters) {
    for (const [index, level] of window.TrentLevels[chapter.id].entries()) {
      assert.ok(level, `${chapter.id} level ${index + 1} has no story`);
      const extended = ['beat-the-blackout', 'the-listening-post'].includes(level.id);
      assert.equal(level.lines.length, extended ? 4 : 3);
      assert.ok(level.lines.every(line => typeof line === 'string' && line.length));
      assert.ok(fs.existsSync(path.join(root, 'assets', 'level-video', level.id + '.mp4')), level.id);
      const run = { chapter, levels: window.TrentLevels[chapter.id], levelIndex: index, score: 0, seen: new Set() };
      context.launchMissionLevel(run);
      assert.equal(intro.title, level.title);
      assert.equal(intro.filmSeconds, extended ? 34 : 24);
      assert.deepEqual(Array.from(intro.captionFrames), extended ? [0, 204, 408, 612] : [0, 192, 384]);
      assert.equal(intro.videoPath, './assets/level-video/' + level.id + '.mp4');
      assert.equal(intro.allowSkip, false);
      assert.equal(intro.musicLevel, level.original ? 'main' : level.id);
      finishIntro();
      const stage = level.original ? null : level.id;
      assert.equal(music.stage, stage || 'main');
      if (chapter.id === 'shelf') {
        assert.equal(mission.options.stage || null, stage);
        assert.equal(mission.options.sequence, index + 1);
      } else {
        assert.equal(mission.searchParams.get('stage'), stage);
        assert.equal(mission.searchParams.get('sequence'), String(index + 1));
      }
      context.launchMissionLevel(run);
      assert.equal(intro.allowSkip, true);
    }
  }
});

test('the standalone final fight still opens without a level intro', () => {
  let mission;
  const context = {
    window: {},
    URL,
    location: { href: 'https://example.test/game/' },
    openMissionFrame(url) { mission = new URL(url); }
  };
  vm.runInNewContext(campaign.slice(
    campaign.indexOf('function launchFinalFight('),
    campaign.indexOf('function launchQuizPractice(')
  ), context);
  context.launchFinalFight(chapters.find(chapter => chapter.id === 'chimney'), true);
  assert.equal(mission.searchParams.get('stage'), 'final-fight');
  assert.equal(mission.searchParams.has('sequence'), false);
});

test('half selection is practice-only and rejects unfinished second halves', () => {
  let run;
  const context = {
    window,
    testMode: true,
    launchMissionLevel(value) { run = value; }
  };
  vm.runInNewContext(campaign.slice(
    campaign.indexOf('function launchGame('),
    campaign.indexOf('function launchFinalFight(')
  ), context);
  const prologue = chapters.find(chapter => chapter.id === 'prologue');
  const night = chapters.find(chapter => chapter.id === 'night');
  const frost = chapters.find(chapter => chapter.id === 'frost');
  const rail = chapters.find(chapter => chapter.id === 'rail');
  const yard = chapters.find(chapter => chapter.id === 'yard');
  const tower = chapters.find(chapter => chapter.id === 'tower');
  const shelf = chapters.find(chapter => chapter.id === 'shelf');
  const wire = chapters.find(chapter => chapter.id === 'wire');
  const camp = chapters.find(chapter => chapter.id === 'camp');
  context.launchGame(prologue, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  assert.equal(run.levelIndex, 1);
  context.launchGame(night, 0, () => {}, 1, 'first');
  assert.equal(run.practiceHalf, 'first');
  context.launchGame(night, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  context.launchGame(frost, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  context.launchGame(rail, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  context.launchGame(yard, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  context.launchGame(tower, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  context.launchGame(shelf, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  context.launchGame(wire, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  context.launchGame(camp, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  const chimney = chapters.find(chapter => chapter.id === 'chimney');
  context.launchGame(chimney, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, 'second');
  const wrap = chapters.find(chapter => chapter.id === 'wrap');
  assert.throws(() => context.launchGame(wrap, 0, () => {}, 1, 'second'), /not available/);
  context.testMode = false;
  context.launchGame(prologue, 0, () => {}, 1, 'second');
  assert.equal(run.practiceHalf, null);
  assert.equal(run.levelIndex, 0);
});

test('practice half is passed to iframe and shelf mission without changing normal runs', () => {
  let mission;
  const context = {
    window: { TrentChapter6: { startMission: (score, options) => { mission = options; } } },
    URL,
    location: { href: 'https://example.test/game/' },
    openMissionFrame(url) { mission = new URL(url); }
  };
  vm.runInNewContext(campaign.slice(
    campaign.indexOf('function openMissionLevel('),
    campaign.indexOf('function launchQuizPractice(')
  ), context);
  const run = { chapter: chapters[0], score: 0, levels: [1, 2, 3], levelIndex: 0, practiceHalf: 'first' };
  context.openMissionLevel(run, 'ramp-and-rally');
  assert.equal(mission.searchParams.get('practiceHalf'), 'first');
  run.practiceHalf = null;
  context.openMissionLevel(run, 'ramp-and-rally');
  assert.equal(mission.searchParams.has('practiceHalf'), false);
  run.chapter = chapters.find(chapter => chapter.id === 'shelf');
  run.practiceHalf = 'first';
  context.openMissionLevel(run, 'stage');
  assert.equal(mission.practiceHalf, 'first');
});
