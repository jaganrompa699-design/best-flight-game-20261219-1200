# Saltwind Courier — fly the mail over the Ember Coast

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/jaganrompa699-design/best-flight-game-20261219-1200/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/jaganrompa699-design/best-flight-game-20261219-1200/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

A complete, original flight game that plays offline in a desktop browser.
You are the mail pilot of the Ember Coast, flying the little Kestrel K-2
out of runway 36: thread the glowing mail rings over the cliffs, parachute
a medicine crate onto the harbour cross, and bring her home before the
fuel — or the light — runs out.

## The sorties

1. **Morning Mail** — five rings around the west cliffs in early light.
2. **Harbour Medicine** — two rings east, a parachute drop on the harbour
   target (lead the target: the crate drifts with the wind), two rings home.
3. **Last Light** — six rings around the island spine at dusk, in a rising
   crosswind, with the runway lights lit for your return.

Every sortie is a small set of decisions: throttle discipline against the
fuel gauge, bank against the stall, a gentle touchdown against the hull.
Land too hard, ditch in the bay, or run the tanks dry short of home and
the sortie ends where you put her down.

## Flying her

- `W`/`S` throttle · `↑`/`↓` pitch · `A`/`D` bank · `Q`/`E` rudder
- `G` landing gear · `F` flaps · `B` wheel brake · `Space` drop the crate
- `C` chase / cockpit / tower camera · `M` mute · `P` pause · `R` restart
- Mouse: hold the button and steer toward the cursor

The cockpit view has six lit dials — airspeed, attitude, altimeter,
heading, vertical speed, fuel — and a yoke that moves with your hands.
The HUD keeps speed, altitude and heading tapes on screen in every view,
with a steering arrow and distance to the next gate.

## Play

```sh
node serve.ts          # then open http://localhost:8080
```

Or serve `game/` with any static file server. No network requests, no
libraries, no build step — plain ES modules and a software 3D renderer
on a 2D canvas. All sound is synthesized with WebAudio; there are no
asset files at all.

## Layout

- `game/index.html` — the page
- `game/src/world.js` — the island height field, runway, village, sorties
- `game/src/flight.js` — flight model, mission legs, crate drop, scoring
- `game/src/render.js` — painter-sorted 3D: terrain, sea, rings, clouds
- `game/src/plane.js` — the Kestrel K-2 model and cockpit prop blur
- `game/src/hud.js` — tapes, compass, gauges, cockpit dials, screens
- `game/src/input.js` — keyboard and mouse controls
- `game/src/audio.js` — synthesized engine, wind and warning voices
- `game/src/shots.js` — staged screenshot scenes (`?shot=cover|…`)
- `game/src/main.js` — game loop and state
- `main.ts` — hands the game in (copies `game/` + `screenshots/`, writes the dossier)

## Verify

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # deterministic, byte-identical
```

Screenshots in `screenshots/` are real renders of the staged scenes in
`game/src/shots.js` (`?shot=cover|cockpit|cargo|landing`), taken in
Chromium at 1280×720.

MIT licensed. Built for the make.fun best-flight-game bounty.
