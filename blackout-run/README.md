# Blackout Run

Open [index.html](index.html) directly in a browser, or serve this repository locally and visit /blackout-run/. Each level is available from the standalone playtest menu. In Chapter 1, the campaign opens each level in order after its story film. Quiz scores of eight, nine, and ten add one, two, or three falls between checkpoint retries. Hold either arrow to steer; Trent skis automatically. Pause opens the checkpoint retry and level selection.

The main trail is paced for about three minutes per level. Steer away from the marked areas when rifle fire starts or a bomber flies over. A return trail brings Trent back to a missed pouch or signal post. Ski through the gold area at each Allied signal post to confirm the dispatch. The checkpoint retry keeps completed objectives.

Each original finish is now a midpoint, restoring starting lives and the quiz bonus before the continuation. A full loss in the continuation retries from the midpoint; the existing pause-menu checkpoint retry still preserves collected objectives. In the first continuation, follow the signs to quick forks or take the wider trail and rejoin. In the second, release both arrows in each gold relay zone until the handoff ring fills. A missed relay offers another approach without costing a life. In the runway continuation, cross away from the warned lane: bombs leave craters and temporarily close that side.

In master-password Test mode, choose a level and then First half, Second half, or Entire level. Second-half practice starts at the midpoint and does not advance the campaign.

## Testing

Run `node --test blackout-run/course.test.js` for continuation mechanics. With Playwright and WebKit installed, run `node tools/test-blackout-expansion.cjs` for iPhone-sized WebKit lifecycle, touch, rotation and campaign-relay checks.

## Painted artwork

The rifleman, bomb, and explosion reuse painted artwork from the other minigames.

The built-in ImageGen tool generated the following source paintings for this prototype. The game uses WebP copies and transparent crops from the two sprite sheets.

- **Valley.** Gouache panorama of a blue-hour Alpine valley with a moon, snow-covered firs, and an open downhill slope.
- **Forest.** Painted view down a snowy Alpine valley with a teal twilight sky, ridge lights, and tiny cabins.
- **Airstrip.** Nighttime Alpine valley with a distant 1940s airstrip, golden runway lights, and shadowed pines.
- **Terrain.** Overhead paintings of wind-carved powder, packed snow and stone at the relay posts, and glazed runway ice.
- **Trail sprite sheet.** Three rear-view skiing poses, evergreen, boulder, courier satchel, relay cabin, and lantern sign.
- **Outpost sprite sheet.** Allied radio operator, snow-covered aircraft hangar, oil lantern, and ski-brake icon.
- **Bomber.** Painted orthographic side view of a 1940s twin-engine bomber in level flight.
- **Fall sprite sheet.** Four painted rear-view poses showing Trent stumbling, tumbling, sliding, and getting up.
- **Forest obstacles.** Painted snow-covered stumps and horizontal fallen trees in two variants.
- **Skiing sprite sheet.** Rear views of Trent gliding, tucking, carving, and planting a pole.
- **Airstrip snowbank.** A painted divider between the runway and its branches.
