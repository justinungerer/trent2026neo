# Chapter 4 — Special Delivery: Freight Yard

This is a free-roaming overhead stealth game. From the repo root run `python -m http.server 8080` and open
`http://localhost:8080/chapter-2/`. No build step or dependencies.

Complete each level's original objectives to reach a checkpoint. A loss in the
continuation retries from that checkpoint with starting health and Mac uses;
restarting the minigame starts over. Test mode can select either half without
changing campaign progress. Three hits end an attempt.

The Freight Gate continuation has three new Intel locations and patrol cover.
The main yard marks Mac's nearest guard and places a bone on a detour. In the
stable continuation, guide the already-freed Rudolph past two searchlights;
he waits when a light or guard blocks him and follows when the way clears.

- Phone: use the left thumb pad to move. Tap Send Mac to start a chase.

## Implementation and art

`chapter-2/game.js` owns free movement, collision, patrols, Mac's chase behavior,
and the tracking camera. It uses a new illustrated yard backdrop and reuses
painted art from the existing prototypes for the character placeholder,
patrols, shelving and dispatches. Movement uses sprite bob and facing changes.
The fenced map limits and shelf rectangles are gameplay geometry. There is
no timer to force a route. This is an exploration prototype.

## Copilot integration

The standalone game retains the `special-delivery:complete` window event and
`{postcards, hull, seconds}` payload. It emits exactly once per victory and
never on loss. Preserve that contract. In a campaign iframe, relay the event
with postMessage to the expected parent origin. Check exact source, origin,
and active run ID in the parent before recording success and entering
the campaign. Use project-relative paths for GitHub Pages.

Mobile Safari needs device testing. Playtest navigation, patrolling, Mac's chase,
and map readability before tuning the final chapter length.

## Art-direction pass

Movement animation now uses actual distance traveled, including when sliding
along a shelf, and stops when a wall blocks motion. Alternating footprints
fade in the snow. Reduced motion suppresses body sway, reduces snow density,
and replaces damage blinking with a steady outline. This pass uses the
existing project-generated assets and adds no external art to the branch.
