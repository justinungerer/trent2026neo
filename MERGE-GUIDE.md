# Selective Merge Guide: Second-Half Expansions (`trent2026neo` → `trent2026`)

This guide explains how the 30 second-half level expansions in `justinungerer/trent2026neo` were built on top of the original first halves from `justinungerer/trent2026` (branched from `f8f4fe4`), so another AI or developer can merge **all** chapters, **individual** chapters, or **selected levels** piece by piece without overwriting unrelated changes in the original repository.

---

## 1. Core Design & Invariants

1. **First halves are preserved:** Every original level remains the first half of its expanded stage. First-half layouts, hazards, controls, tuning, objectives, quiz bonuses, and failure behavior were kept intact—verified against baseline snapshots from `f8f4fe4` / each prior commit.
   - **Sole first-half exception:** In **Chapter 10 Level 3 (`road-to-the-sleigh`)**, the boxing guard at the end of the original roof course is suppressed during the first half (`(secondHalf || finalFightOnly)`), and reaching `GUARD_X` on the first course transitions to the rooftop continuation checkpoint instead of starting the fight early. The boxing fight now happens at the end of the continuation roof course.
   - **Chapter 9 (`wrapping-line/`) is unchanged** (`git diff f8f4fe4 HEAD -- wrapping-line` is empty).
   - **Audio (`assets/audio/`) is unchanged**; all cues reuse `TrentSfx` and existing art. Note: any local untracked `.m4a` file in `assets/audio/christmas-metal/` must never be staged.
2. **In-memory midpoint checkpoint:**
   - Crossing the original finish enters the second half (`secondHalf = true`) **without** emitting a completion event (`<game>:complete` / `trent:complete`) or incrementing campaign progression.
   - Entering the checkpoint or retrying after a second-half loss restores **full level-start resources** (health/lives/hull/stamina including the earned quiz bonus, and starting ammo—never duplicating the bonus) and resets second-half state/objectives/timers/projectiles cleanly, while keeping first-half objectives marked complete.
   - Midpoint state lives **only in memory** for the active attempt (not in `localStorage`). Reloading, returning to menu, or choosing "Restart Minigame" starts from the first half. Pausing and rotating preserve the checkpoint.
3. **Completion & iframe security boundaries:**
   - Every game still validates `runId`, parent `origin`, and `source` before posting `<mission>:complete` (or `trent:complete` v1 in `shelf-escape`). Never bypass or weaken those checks.
   - Completion fires **once** only when the second half is won (or at the old end when `practiceHalf=first`).
4. **Master-password Test Mode (`practiceHalf`) & `fnalboss`:**
   - `campaign.js` adds a per-row half selector (`all` / `first` / `second`) visible when Test mode is enabled.
   - Passing `practiceHalf=first` ends the level at the original midpoint and returns to the Chapter menu without changing campaign progress.
   - Passing `practiceHalf=second` starts directly at the checkpoint.
   - Levels without `"secondHalf": true` in `levels.js` keep `"Second half (not available)"` disabled in Test mode—making `levels.js` the clean feature flag for selective merges.
   - Entering `fnalboss` (case-insensitive via existing normalization) on the start screen launches the two-round boxing fight as **practice** (`launchFinalFight(byId('chimney'), showStart)`) without overwriting `localStorage` continue PINs or triggering the campaign ending.

---

## 2. Commit Topology: Whole-Chapter vs. Selective Per-Level Merging

Commits from `f8f4fe4..HEAD` on `trent2026neo` fall into two chronological passes:
1. **Initial expansions** (`66245d8` through `969c057`, plus Chapter 10 in `45b4589`): added checkpoint transitions, `practiceHalf` routing, UI hooks, `levels.js` flags, and WebKit test harnesses.
2. **Phase 2 gameplay overhauls** (`be45245` through `45b4589`): restored full obstacle/enemy/hazard density, fixed rendering seams/map dimensions, and implemented the deeper `MINIGAME-VARIETY-PLAN.md` mechanics.

### Critical Warning About `git cherry-pick`
- **You CAN cherry-pick or copy a whole chapter** cleanly if you port both its initial expansion commit and its Phase 2 overhaul commit (excluding unrelated `levels.js` lines for chapters you are skipping, and adapting `index.html` query-string cache busters carefully).
- **You CANNOT blindly `git cherry-pick` a chapter commit to merge only 1 of its 3 levels.** All 3 levels of a chapter share one `<chapter>/game.js` file (and `blackout-run/course.js` for Chapter 1). To merge **only one or two levels** from a chapter:
  1. Port the shared lifecycle/checkpoint infrastructure in that `<chapter>/game.js`.
  2. Port only the stage-specific branch inside `beginContinuation()` / `setupContinuation()` / `makeContinuation()` (using the stage flag table in Section 4 below) and guard midpoint interception on that stage flag (e.g., `if (!secondHalf && practiceHalf !== 'first' && isExpandedStage)`).
  3. Set `"secondHalf": true` in `levels.js` **only** on the level objects you actually ported.

---

## 3. Shared Infrastructure Files (Port These First)

If you want half-level practice in Test mode or `fnalboss` start-screen routing in the target repo, port these shared hunks before (or alongside) individual chapters. Inspect diffs against `f8f4fe4` before applying so you don't clobber newer upstream edits:

| File | What Was Added | Where to Inspect |
|---|---|---|
| `campaign.js` | Test-mode `.chapter-half` picker (`all`/`first`/`second`), `levels[i].secondHalf === true` gating, `practiceHalf` URL param forwarding, `FNALBOSS` start-screen branch, `'Start screen'` return label | `git diff f8f4fe4 45b4589 -- campaign.js` |
| `quiz.js` | Forwards `level.practiceHalf` to `shelf-escape` URL | `git diff f8f4fe4 66245d8 -- quiz.js` |
| `campaign.css` | Styling for `.chapter-half` selector in Test mode | `git diff f8f4fe4 66245d8 -- campaign.css` |
| `index.html` | Cache-busting query versions for `campaign.js`, `levels.js`, `quiz.js`, `campaign.css` | `git diff f8f4fe4 HEAD -- index.html` (merge manually—do not blind-overwrite!) |
| `levels.js` | `"secondHalf": true` boolean on each expanded level entry | Add **only** for levels you merge |
| `levels.test.js` | Tests for `practiceHalf` propagation and rejecting unavailable second halves | `git diff f8f4fe4 45b4589 -- levels.test.js` |

> **Selective merge without `practiceHalf` UI:** Every game checks `var practiceHalf = params.get('practiceHalf')`. If you skip `campaign.js`'s Test-mode selector, `practiceHalf` defaults to `null` and normal campaign/standalone play still runs first half → checkpoint → second half seamlessly.

---

## 4. Chapter-by-Chapter & Level-by-Level Porting Reference

For every chapter below, run `git diff f8f4fe4 HEAD -- <file>` (or inspect the two listed commits) to see the exact final diff with both the checkpoint wiring and Phase 2 overhaul combined.

### 0 · Prologue — Landing at Normandy
- **Commits:** `66245d8` (initial), `be45245` (overhaul)
- **Files:** `prologue/game.js`, `prologue/index.html`, `prologue/README.md`, `tools/test-prologue-expansion.cjs`
- **Stage flags (`stage` URL param):**
  - Level 1 (`ramp-and-rally`): `rally === true`
  - Level 2 (`normandy-crossing`, default): `!rally && !breach`
  - Level 3 (`through-the-seawall`): `breach === true`
- **How second half attaches:**
  - `win()` intercepts completion (`if (!secondHalf && practiceHalf !== 'first') { beginSecondHalf(); return; }`).
  - `beginSecondHalf()` extends `MIN_X = firstGoalX + 30`, `GOAL_X = firstGoalX + span`, rebuilds full-density `obstacles`, `mines`, `smokes`, `puffs`, `packs`, `hearts`, `dispatches`, and calls `resetWorld()`.
  - Second-half `lose()` updates `#lose-sheet` to retry from the checkpoint (`beginRun()` calls `resetWorld()` directly when `secondHalf` is already true? Wait: note `beginRun()` calls `if (practiceHalf === 'second' && !secondHalf) beginSecondHalf(); else resetWorld();`—because `beginSecondHalf()` already configured `GOAL_X`, `obstacles`, etc. for the second half!).
- **Selective per-level isolation:** In `win()`, guard `beginSecondHalf()` by stage (`if (!secondHalf && practiceHalf !== 'first' && <selectedStageFlag>)`), and only keep the chosen `if (rally)` / `if (!rally && !breach)` / `else` branch in `beginSecondHalf()`, `updateSurf()`, `updatePlay()`, and `drawContinuationCues()`.
- **Validation:** `node tools/test-prologue-expansion.cjs` (requires Playwright WebKit).

### 1 · Blackout Run
- **Commits:** `dfd1232` (initial), `7142b2d` (overhaul)
- **Files:** `blackout-run/course.js`, `blackout-run/game.js`, `blackout-run/index.html`, `blackout-run/README.md`, `blackout-run/course.test.js`, `tools/test-blackout-expansion.cjs`
- **Stage index (`run.index`):** `0` = `the-broken-dispatch`, `1` = `lights-across-the-valley`, `2` = `beat-the-blackout`
- **How second half attaches:**
  - `course.js` defines `continuations[0..2]` and exports `beginSecondHalf(run)`.
  - `blackout-run/game.js` intercepts `run.finished` in `tick()`: `if (run.finished && !run.secondHalf && practiceHalf !== 'first') { beginSecondHalf(run); ... }` and hooks `#restart-level` to `beginSecondHalf(run)` when `run.secondHalf` is true.
  - Level `0`: twin forks with dispatches inside the faster fork line; missing returns before the fork.
  - Level `1`: `0.55s` thumb-lift handoff ring at lantern pockets (`run.handoff`), blind-bend gunfire (`bendLead`), non-fatal overshoot loop.
  - Level `2`: active riflemen + off-road bombs alongside 8 `runwayCrater` bombs creating persistent craters + `closedLane` barriers, plus backup lanterns (`backupLit`) in darkness.
- **Selective per-level isolation:** Gate `if (run.finished && !run.secondHalf && ... && <allowedIndex>)` in `blackout-run/game.js`, and keep `continuations[index]` + `secondHalf && index === <n>` blocks only for selected indices.
- **Validation:** `node --test blackout-run/course.test.js` and `node tools/test-blackout-expansion.cjs`.

### 2 · Frosted Skies
- **Commits:** `897bbb3` (initial), `5d6cafd` (overhaul)
- **Files:** `frosted-skies/game.js`, `frosted-skies/index.html`, `frosted-skies/README.md`, `tools/test-frosted-expansion.cjs`
- **Stage flags:** `scouts` (`the-scout-screen`), `workshop` (`workshop-approach`), `!intercept` (`defend-the-workshop`)
- **How second half attaches:**
  - `clearFlight(result)` intercepts first-half finish (`if (!secondHalf && practiceHalf !== 'first') { beginSecondHalf(score); return; }`).
  - `beginSecondHalf(savedScore)` resets hull to `MAX_HULL` (with quiz bonus), restores starting `laser` stack, preserves `midpointScore`, and configures `continuation` (`scouts` / `!intercept`) or `defense` (`workshop`).
  - Regular waves (`nextWave`) and weapon drops (`PODS`) stay active. `workshop` adds 9 escorted two-lane bomber groups (`defense`) + `Workshop Siege Commander` (`boss`); `!intercept` adds `wings: [60, 60]` armor bars on the Flagship (`Left Cannon` & `Right Spread`).
- **Validation:** `node tools/test-frosted-expansion.cjs`.

### 3 · White Rail
- **Commits:** `91847bc` (initial), `3793060` (overhaul)
- **Files:** `white-rail/game.js`, `white-rail/index.html`, `white-rail/style.css`, `white-rail/README.md`, `tools/test-rail-expansion.cjs`
- **Stage flags:** `siding` (`siding-signals`), `middleLevel` (`!siding && !loadingSpur`, `ride-to-the-yard`), `loadingSpur` (`the-loading-spur`)
- **How second half attaches:**
  - `win()` intercepts `distance >= FINISH` (`if (!secondHalf && practiceHalf !== 'first') { beginContinuation(); return; }`).
  - `beginContinuation()` resets slips/distance/protection, keeps `nextFlyover = 0` (bombers active; suppressed near tanks in `middleLevel`), builds `makeContinuationObstacles()`, `makeContinuationTanks()`, and `makeContinuationWagons()` (`loadingSpur`), and draws trackside boards (`drawContinuationBoards()`).
  - `middleLevel` tanks target `occupiedLane()` honestly (no lane-0 immunity), with post-tank shoulder barriers forcing lane switches. `loadingSpur` adds moving freight wagons rolling onto sidings and a speed-checked braking finish.
- **Validation:** `node tools/test-rail-expansion.cjs`.

### 4 · Special Delivery
- **Commits:** `f1d0e47` (initial), `a18b581` (overhaul)
- **Files:** `chapter-2/game.js`, `chapter-2/index.html`, `CHAPTER-2-HANDOFF.md`, `tools/test-yard-expansion.cjs`
- **Stage flags:** `freight` (`freight-gate`), `!freight && !stable` (`yard-dispatches`), `stable` (`the-stable-escape`)
- **How second half attaches:**
  - `finishDelivery()` intercepts completion (`if (!secondHalf && practiceHalf !== 'first') { beginContinuation(run.time); ... }`)—which happens **after** the first-half `stable` escape cutscene completes (`mode === 'escape'` → `finishDelivery()`).
  - `beginContinuation()` populates full `2160×1440` compound layouts (`shelves`, 10 `guards`, 8 `lights`, 10 `mines`, `hearts`, `bones`) and sets `activeDepot`.
  - `freight` has 3 landmarked compounds; `yard-dispatches` displays `#mac-target` on the nearest guard; `stable` spawns `run.rudolph` (`SW -> NW -> SE -> NE` across 2 service switches) who waits in cover when guards/lights threaten him.
- **Validation:** `node tools/test-yard-expansion.cjs`.

### 5 · Switch Tower
- **Commits:** `b405d26` (initial), `3a29fe3` (overhaul)
- **Files:** `switch-tower/game.js`, `switch-tower/index.html`, `switch-tower/style.css`, `switch-tower/README.md`, `tools/test-tower-expansion.cjs`
- **Stage flags:** `inspection` (`clear-the-points`), `!inspection && !rescue` (`tower-routes`), `rescue` (`send-the-rescue-train`)
- **How second half attaches:**
  - `win()` intercepts first-half finish (`if (!secondHalf && practiceHalf !== 'first') { beginContinuation(); return; }`).
  - `beginContinuation()` switches `PATTERNS = continuationPatterns`, resets misses/departures, keeps levers between trains (`if (!secondHalf)` in `armNextTrain()`), and shows `#next-pattern` (`tower-routes`), dynamic branch-rail highlight (`inspection`), or 2 saboteurs + canvas `TARGET` lever badges + Train 4 signal-lamp outage/Train 5 recovery + `RESCUE TRAIN` label (`rescue`).
- **Validation:** `node tools/test-tower-expansion.cjs`.

### 6 · Shelf Operative
- **Commits:** `b2a5a98` (initial), `25ae5cc` (overhaul)
- **Files:** `shelf-escape/game.js`, `shelf-escape/index.html`, `shelf-escape/README.md`, `shelf-escape/game.test.js`, `tools/test-shelf-expansion.cjs`
- **Stage flags:** `cell` (`out-of-the-cell`), `!alternate` (`depot-orders`), `dispatch` (`the-last-dispatch`)
- **Special integration note:** `shelf-escape` uses the `trent:ready` / `trent:init` / `trent:complete` v1 handshake with `campaign.js` and `quiz.js` (`parentOrigin` check). Keep `session.origin` and `session.runId` intact.
- **How second half attaches:**
  - `tryEscape()` intercepts first-half exit (`if (!secondHalf && practiceHalf !== 'first') { ... secondHalf = true; reset(); return true; }`), where `reset()` calls `setupContinuation()`.
  - `scenery()` mirrors odd floor tiles when `secondHalf && !alternate` to prevent tiling seams. `drawContinuation()` renders timber/snow gantry pillars (`c.platform`), bonus `gift-parcel`s, painted shutters, and alarm bells (`bell` at `1000` in `depot-orders`, and `4150` in `the-last-dispatch` widening shutter open windows).
- **Validation:** `node --test shelf-escape/game.test.js` and `node tools/test-shelf-expansion.cjs`.

### 7 · The Corridor
- **Commits:** `4242d34` (initial), `367abac` (overhaul)
- **Files:** `listening-wire/game.js`, `listening-wire/index.html`, `listening-wire/style.css`, `listening-wire/README.md`, `tools/test-wire-expansion.cjs`
- **Stage flags:** `listening` (`the-listening-post`), `!listening && !gatehouse` (`corridor-route`), `gatehouse` (`gatehouse-code`)
- **How second half attaches:**
  - `win()` intercepts exit (`if (!secondHalf && practiceHalf !== 'first') { checkpointDiscovered = Array.from(discovered); checkpointPlayed = played; beginContinuation(); return; }`).
  - `makeContinuation()` runs `buildMaze(maze.seed + 777)` at each stage's full `firstMapWidth × MAP_H` (`21×17`, `25×19`, `33×25`), keeping the first half's explored `discovered` tiles in a `Previous map` toggle (`#map-history`) while keeping the new wing fogged until explored.
  - Level `0`: loops past the Radio Room (`radioSpot`) and ends with `"Rudolph was recaptured."`
  - Level `1`: 3 dispatches across distinct branches, wall-footstep cues (`footstepCool`), and a dynamic wall shortcut (`LEVEL.shortcutTiles`).
  - Level `2`: `33×25` wing with `continuation.follower` (Rudolph) who pauses behind cover when enemies threaten nearby.
- **Validation:** `node tools/test-wire-expansion.cjs`.

### 8 · The Holding Camp
- **Commits:** `969c057` (initial), `953ac43` (overhaul)
- **Files:** `holding-camp/game.js`, `holding-camp/index.html`, `holding-camp/README.md`, `tools/test-camp-expansion.cjs`
- **Stage flags:** `cellPassage` (`the-cell-passage`), `gateFight` (`hold-the-gate`), `yardPassage` (`!cellPassage && !gateFight`, `escape-the-camp`)
- **How second half attaches:**
  - `win()` intercepts completion (`if (!secondHalf && practiceHalf !== 'first') { checkpointPlayed = played; beginContinuation(); return; }`), while `firstHalf` snapshot restores first-half constants in `beginRun()`.
  - `cellPassage`: keeps `keyTaken = true` and runs 9 tighter multi-side ambush waves ending with a Warden-lieutenant squad.
  - `gateFight`: 3 sections × 3 snappy (`0.55s` stagger) formations, 2s section breathers (`nextSectionAt`), stamina/weapon pockets (`PICK_PLAN`), and a solo `enforcer` duel.
  - `yardPassage`: moving searchlights summon a flanking reinforcement if Santa lingers exposed (`> 0.7s` out of crate cover), gate lamps (`GATE OPEN`/`GATE SEALED`), and staggered two-boss lane attack highlights (`drawBossWarning()`).
- **Validation:** `node tools/test-camp-expansion.cjs`.

### 10 · Chimney Road (Special Case: Relocated Boss + Two-Round Fight + `fnalboss`)
- **Commit:** `45b4589`
- **Files:** `chimney-road/game.js`, `chimney-road/boxing.js`, `chimney-road/index.html`, `chimney-road/README.md`, `campaign.js` (`FNALBOSS`), `tools/test-chimney-expansion.cjs`, `tools/test-final-fight-menu.cjs`, `tools/test-roof-continuation.cjs`
- **Stage flags:** `eaves` (`the-eaves`), `flags` (`above-the-lanterns`), `escapeMode` (`!eaves && !flags`, `road-to-the-sleigh`), `finalFightOnly` (`stage=final-fight` / `#final-fight`)
- **How second half attaches:**
  - `firstRoad` and `firstHazards` snapshot all first-half platforms, objectives, bounds, ice, wind, crates, searchlights, and smoke stacks so `beginRun()` restores the first half verbatim.
  - `win()` and `checkBoarding()` (for `escapeMode`) intercept first-half completion to call `beginContinuation()`, while `first` practice ends at the midpoint.
  - `hazardRoof(kind)` maps snowball, lantern, crate, and icicles onto continuation roofs when `secondHalf` is true.
  - `eaves`: chimney climb, stepped descent to `Lower lantern ledge`, and hazard-populated climb back up.
  - `flags`: 5-section two-tier loop with swapped upper/lower hazards (`10d`) and two new flags collectable in either order.
  - `escapeMode`: 5 marked collapsible weak connectors alongside permanent upper/lower roofs (all 32 collapse combinations verified reachable), searchlights + gunfire, and a protected `Pre-boss sanctuary` roof (`sanctuary: true`) where gunfire & bombing stop before stepping onto the guarded sleigh roof.
  - `boxing.js`: two consecutive rounds with identical mechanics/difficulty, per-round retry (`Retry round N`), full health + quiz bonus reset between rounds, Round 1 modal displaying `Fight practice password: fnalboss`, and `onWin()` called only after Round 2.
- **Validation:**
  - `node tools/test-roof-continuation.cjs` (and with `ROOF_PACE=1` for continuous replay)
  - `node tools/test-chimney-expansion.cjs`
  - `node tools/test-final-fight-menu.cjs`

---

## 5. Precautions & Validation After Merging into `trent2026`

1. **Diff against `trent2026`'s current `main` first:** Before copying any shared file (`campaign.js`, `index.html`, `levels.js`, `quiz.js`), inspect `git diff` between `trent2026/main` and `f8f4fe4` to ensure `trent2026` has not received newer unrelated fixes since `f8f4fe4` that would be overwritten.
2. **Keep `levels.js` accurate:** Only set `"secondHalf": true` on levels whose second half you actually merged into `trent2026`. Never enable it globally if you only merged a subset of chapters.
3. **Never touch Chapter 9 or `assets/audio/`:** Verify `git diff --stat <target-base> HEAD -- wrapping-line assets/audio` stays empty, and never commit untracked `.m4a` scratch/music files.
4. **Run the verification suite after every selective merge:**
   ```powershell
   node --test levels.test.js orientation.test.js trivia.test.js shelf-escape\game.test.js blackout-run\course.test.js
   ```
   Plus the Playwright WebKit test(s) (`tools/test-*-expansion.cjs`, `tools/test-start-screen.cjs`, `tools/test-opening-credits.cjs`, `tools/test-final-fight-menu.cjs`) for every chapter you merged (`NODE_PATH` pointing to Playwright's `node_modules` and `PLAYWRIGHT_BROWSERS_PATH` pointing to `.playwright-browsers`).
5. **Physical-device note:** All automated browser verification in `trent2026neo` used Playwright WebKit iPhone 13 touch emulation (`844×390` / `390×844`). Real iOS Safari playtesting on a physical phone should still be done after merging.
