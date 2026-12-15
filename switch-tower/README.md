# Chapter 5 — The Switch Tower

A route puzzle in a small snowy yard. Trent throws five track levers so the right train can leave. The sky, the yard, the destination board, the levers, the train, and Trent are original painted pictures in `art/`. Snow specks are still drawn on the canvas. There are no third-party assets, no downloaded images, and no build step.

## Open it

Serve the repository root (the folder that contains `switch-tower/`), then open the switch-tower path. Links are relative, so the same files work on GitHub Pages under a repository subpath.

```bash
python -m http.server 8080
```

Open `http://localhost:8080/switch-tower/`.

On GitHub Pages that is the site's `/switch-tower/` path, for example `https://<user>.github.io/<repo>/switch-tower/`.

Landscape is the intended orientation. A portrait visit shows a short "turn sideways" note with a Dismiss button.

## Controls

Touch first. Nothing you need is hover-only.

- The five buttons along the bottom control levers 1 through 5. Each tap flips that lever between left and right and plays Trent's pull.
- Pause also opens when the page is hidden. Resume continues the same run. Start the puzzle over returns to the first throw and does not count as sending the train out.

Buttons are at least 48 pixels. The lever buttons are larger so a thumb can hit them.

If the device asks for reduced motion, a wrong route does not shake the picture.

## Rules

Four inspection trains or seven tower/rescue trains roll in from the left, one after another, at one and a half times the original pace. The wooden board shows the current route: one picture per lever. Match every lever before the train reaches the switch.

A wrong pattern explodes that train and costs one miss. The puzzle restarts after three misses in Levels 1 and 2 or four misses in Level 3, plus any quiz bonuses. That run does not count as a win.

In the tower level, after two trains get away, a soldier throws a random lever about every two seconds. In the rescue level, guards start interfering immediately. Put the levers back before the train arrives.

After the original train sequence, a checkpoint restores your misses and starts a second sequence. Losing there retries that sequence with the quiz-adjusted miss allowance; restarting the minigame starts over. The inspection continuation highlights the rail when a lever changes. The tower continuation previews the next route while the board shows the current route. In the rescue continuation, the last train is marked and guard warnings name their target levers.

## Victory event

On a win the page shows a short card and dispatches a `CustomEvent` named `switch-tower:complete` on `window` once. The detail is `{ seconds }`: whole seconds on the puzzle, not counting time spent paused.

A wrong route, reaching the miss limit, pausing, the midpoint, and starting the puzzle over do not dispatch the event. It is sent once after the second sequence, or after the selected half in Test mode.

## Art

The paintings in `art/` were generated for this chapter. `art/ART-SOURCES.md` records the frame sizes, the order, and the anchor points. Trent is the same young man as the prologue: brown wool coat, red scarf, round helmet, brown boots.
