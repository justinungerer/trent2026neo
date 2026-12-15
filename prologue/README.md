# Prologue — The Seawall

D-Day, 6 June 1944. Trent walks from the landing craft on the left to the seawall on the right. The beach scrolls. A careful crossing stays well under three minutes.

The pictures are original generated paintings in `art/` (Trent, the dawn beach, the landing craft, the seawall, the hedgehogs, and the wire). They are not third-party assets. There is no build step.

## Open it

Serve the repository root (the folder that contains `prologue/`), then open the prologue path. Links are relative, so the same files work on GitHub Pages under a repository subpath.

```bash
python -m http.server 8080
```

Open `http://localhost:8080/prologue/`.

On GitHub Pages that is the site's `/prologue/` path, for example `https://<user>.github.io/<repo>/prologue/`.

Landscape is the intended orientation. A portrait visit shows a short "turn sideways" note with a Dismiss button.

## Controls

Touch first. Nothing you need is hover-only.

- Drag on the left half of the screen to walk. Up the sand is away from the water. Down the sand is toward the surf.
- Hold the Brace button on the lower right. It sits where a right thumb rests in landscape.
- Pause also opens when the page is hidden. Resume continues the same run.

Buttons are at least 48 pixels. Brace is larger so it is easy to hold.

## Win and lose

Reach the seawall to win.

Surf runs up the sand on a cycle. If Trent is in that water and he is not bracing, the wave shoves him backward and he stumbles: he falls, then gets up. Bracing holds him, with only a short shove. Wire, metal hedgehogs, and craters are solid. Walk around them. Smoke hides the path until he is close. The foam still shows through the smoke so a wave stays readable.

Each level continues past its original finish into a second section. The first section's finish is a checkpoint: it restores Trent's stumbles and starting bullets. Three stumbles in the second section offer a retry from that checkpoint; three in the first section still restart the level. A stumble is not a death. The page does not dispatch a victory event on failure.

The new sections use marked surf crossings in Ramp and Rally, wet and dry routes in Landing at Normandy, and shelter markers in Through the Seawall. Collect the new dispatches before reaching each section's exit.

## Victory event

On victory the page shows a continue card and dispatches a `CustomEvent` named `prologue:complete` on `window` once. The detail is `{ seconds }`: whole seconds on the sand, not counting time spent paused.

A failed run does not dispatch the event. Pressing Continue does not dispatch it again.

## Testing

With Playwright and its WebKit browser installed, run `node tools/test-prologue-expansion.cjs` from the repository root. The test covers checkpoint retries, the new routes, touch and rotation, and the campaign completion relay using iPhone-sized WebKit emulation.

In the master-password chapter menu, turn on Test mode and choose a level and either half. First-half practice ends at the original finish; second-half practice starts at its checkpoint. The entire level remains selectable. Second halves appear as unavailable until their chapter has been expanded.
