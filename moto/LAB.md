# Performance lab copy

An isolated copy of the game (branch `claude/moto-perf-lab`). The game itself is untouched; its backup is the branch `claude/moto-backup-7072a71`.

## Testing on an iPhone 17

1. Charge above 50%, unplug, turn Low Power Mode off, let the phone cool down for a few minutes, close other tabs.
2. Open the lab link in Safari with `?diag=1` at the end. Hold the phone sideways.
3. Tap the green numbers at the top. Tap **BENCHMARK 3 MIN** and leave the phone alone. The bike rides a fixed route: city, island, speed strip, a minute each.
4. Tap **COPY REPORT** and keep the text.
5. Tap **USE ORIGINAL TEXTURES**. The page reloads. Let the phone cool for five minutes and repeat steps 3 and 4. If Safari closes the page by itself, write that down: it ran out of memory.
6. Go back with **USE NEW TEXTURES**, tap **ENDURANCE 10 MIN** and copy that report too.

What to look at: `fps avg`, `1% low`, and in the endurance run the change between `first part` and `last part`. A clear drop means the phone got warm.
Not available in Safari: JavaScript memory, temperature, and possibly GPU time (shown as `–`).
`quality step` above 0 during ordinary play means the game lowered its quality to keep up. During a benchmark it stays at full quality on purpose.

## Switches

- `?diag=1` or Settings > Diagnostics: measuring tools. Off by default; then no WebGL call is wrapped.
- `?tex=orig`: original pictures and the original memory behaviour, for comparison.

## What changed

- `src/diag.js` (new): overlay, benchmark, endurance run, report; counts what is allocated at the WebGL calls.
- `src/texload.js` (new): one loader for all pictures of the worlds, shared between maps, with KTX2 copies and a way back to the originals.
- `src/world.js`, `src/cityworld.js`: one-channel height maps, shadow maps without unused colour bytes, pictures released when leaving a map.
- `src/garage.js`: two small glass props no longer force a second drawing of the whole room.
- `src/main.js`, `index.html`, `style.css`: wiring and the setting.
- `assets/*.ktx2`, `assets/street.k.glb`, `assets/room.k.glb`: new files next to the originals. No asset was deleted.

UASTC (ASTC 4x4 on an iPhone, 1 byte a pixel) is used for normal maps, cut-out pictures, skies, clothes and the ground close to the camera; ETC1S (ETC2, half a byte) for other colour pictures. Left alone: small pictures, baked light maps, the light volume, garage normal maps and the sign sheet, where compression showed.

## Allocated by the game (desktop browser, 1748x804, High; a count of WebGL requests, not of iPhone memory)

| | textures before | after | multisample buffers before | after |
|---|---|---|---|---|
| Garage | 338 MB | 188 MB | 166 MB | 67 MB |
| City | 985 MB | 381 MB | 166 MB | 64 MB |
| then Island | 1216 MB | 199 MB | 166 MB | 64 MB |
| then Speed strip | 1361 MB | 186 MB | 166 MB | 64 MB |

The price is a larger download: about 38 MB instead of 18 MB up to the first ride in the city.

# Graphics upgrade

Measured in a desktop browser on a software renderer. Only the comparison between the columns means something; none of this is iPhone performance.

| | before | after |
|---|---|---|
| Draw calls, city / island | 477 / 238 | 504 / 288 |
| Triangles, city / island | 2.26M / 1.37M | 2.29M / 1.46M |
| Work for one frame, city / island / strip | 100% | 103% / 123% / 119% |
| Textures, garage / city / island / strip | 188 / 381 / 199 / 186 MB | 191 / 398 / 219 / 209 MB |
| Downloaded up to the first city ride | 38 MB | 45 MB |

- `src/scatter.js`: rocks and plants, two levels of detail, fewer when the governor steps down.
- `src/ridefx.js`: dust, stones, mud, ruts, spray, exhaust; `DIRT` in `src/detail.js` is the dirt that stays on the bike (gone after a visit to the garage).
- `src/detail.js`: running chain, carbon weave, braided hoses, stitched seats, lettering.
- `src/world.js`: cliffs, sand, road wear, concrete, two new times of day and a new sunset sky.
- `src/strip.js`: cracked salt, paddock.
- `src/garage.js`: look round the bike with one finger, closer with two, blurred background.

Known weak spots: bikes of other riders still use the older light model; street trees and people in the city are unchanged; rocks on steep cliffs have no collision of their own.

# Visual overhaul

What made the last version still look like a browser game, worst first: flat light with little contrast; a bright red rider in the middle of the picture; neon colours; a high, distant camera; a cluttered garage; paint with nothing worth reflecting; plain sea; glowing green trees; no air in the distance; paper-white headlights.

- `src/main.js`: film-like tone curve (AgX based) and grading, air between near and far, lower camera with a longer lens that widens with speed, hot air over the road, glow only from real lights.
- `src/fx.js`: contact shadows, deeper ambient occlusion.
- `src/world.js`: sun, sky and haze set again for all six times of day; sea with depth, swell and surf; calmer foliage colours.
- `src/showroom.js` (new): the showroom, photographed once for the reflections in the paint. The first garage is still there: `?oldgarage`.
- `src/strip.js`: grandstands with a crowd, sponsor boards, timing tower, kerbs.
- `src/bike.js`, `src/detail.js`, `src/art.js`, `src/bikes.js`: LED and reflector headlights, cleaner metal, new factory colours and liveries. The rider starts in leather, jeans and a helmet; hoodie and shorts remain under CHARACTER.
- `b_superbike.glb`, `b_sport.glb`: new air vents in the fairing.

Fixed: bodywork with matte paint was not drawn at all in the previous lab version (Trekko 1200, Barrok Midnight).

Compared with the previous lab version, same desktop machine and software renderer (not iPhone performance):

| | previous | now |
|---|---|---|
| Work for one frame, city / island / strip | 100% | 102% / 89% / 105% |
| Draw calls, city / island | 504 / 288 | 487 / 267 |
| Triangles, city / island | 2.29M / 1.46M | 2.28M / 1.39M |
| Textures, garage / city / island / strip | 191 / 398 / 219 / 209 MB | 95 / 436 / 256 / 264 MB |
| Downloaded up to the first city ride | 45 MB | 32 MB |

Known limits: no frame rate from a real iPhone yet; shop fronts, passers-by and street trees are the same models as before in better light; other riders use the light bike model; grandstands and boards on the salt cannot be bumped into; Low quality has no film grading, reflections or depth of field.


## Models round: motorcycles, rider's gear, pits

- All eleven motorcycles are now licensed professional models (nine different sources and one shared by motocross and supermoto). The former ones are in git history (`git checkout de5b412 -- moto/assets/b_*.glb`), next to their poses in `src/bikes.js`.
- `src/gear.js`: leather jacket and boots skinned to the rider; `helmets.glb`: road and dirt helmets. Rider's colours still apply to them.
- Pit building with thirteen garages on the speed strip (`_pits`, `_pitBikes` in `src/strip.js`), menu pictures taken again.
- Sources, authors, licences and sizes: [ASSETS.md](ASSETS.md).
- `physics.js`, `missions.js` and `net.js` are the same files as in production.

Measured on a desktop with a software renderer (only the ratio to the round before, 228a9dc, means something; it is not an iPhone figure):

| | City | Island | Speed strip |
|---|---|---|---|
| Work per frame against 228a9dc | 104% | 92% | 97% |
| Texture memory asked for | 438 MB | 276 MB | 307 MB |
| Geometry memory | 30 MB | 43 MB | 47 MB |

Downloaded up to the first city ride: about 30 MB. No real device has been measured yet.

## Smoothness round

What made the ride stutter, and what was done (counted in a desktop browser with a software renderer; not an iPhone measurement):

| Cause | Before | Now |
|---|---|---|
| Physics ran in fixed 1/120 s steps with leftovers, so the bike moved unevenly even at a steady 60 frames | up to 70 cm between two frames at 150 km/h | 0.2 to 3.6 cm |
| Programs built and pictures sent to the chip after the ride had opened | 50 to 62 programs, 69 to 90 MB | done behind the loading picture (`src/warm.js`) |
| The same in the middle of a city ride | 6 programs, 22 MB | 1 small shadow program |
| The governor looked at the middle frame time and missed late frames | | counts late frames, remembers its level (`src/governor.js`) |
| Texture memory, city / island / strip | 438 / 276 / 307 MB | 347 / 219 / 237 MB |
| Main picture, four samples | 64 MB | 43 MB (packed colour, where the chip allows it) |
| Draw calls on the speed strip | 730 | 410 |

The first entry into a world therefore takes a little longer. Friends who join in the middle of a ride are prepared bit by bit. Physics results in the tests are unchanged.
