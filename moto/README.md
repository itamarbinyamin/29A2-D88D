# Moto Riders

A 3D motorbike game for phones, played in the browser: open city, wheelies, police chases, a garage with eight bikes, and an island race. Friends join with a 6-character room code or an invite link.

## Play

Serve this folder with any static server over HTTPS (or `localhost`) and open `index.html`.

| | Phone | Keyboard |
|---|---|---|
| Steer | arrows, slider or tilt (Settings) | A/D or arrows |
| Throttle / brake | twist grip / brake disc on the right | W/S or arrows |
| Wheelie / stoppie | bike icons above the throttle | Shift or F / E |
| Rear brake (drift) | small disc | X |
| Slow motion (solo only) | clock on the left | G |
| Camera / back to road / pause | buttons at the top | C / R / P |

A gamepad works too. Stunts in the city pay cash for bikes, paint, rims and tuning. Speeding near police starts a chase.

## How multiplayer works

There is no game server. `src/net.js` runs two paths at once and drops duplicates:

1. **Direct WebRTC links** between phones. The public PeerJS server only introduces them.
2. **An encrypted relay** over public MQTT brokers, for friends a direct link cannot reach. The key comes from the room code, so anyone who has the code can join and read the room.

These are free public services with no uptime guarantee. Messages carry the nickname, bike, its colours and riding state. A direct link shows each player's IP address to the others in the room.

Test switches: `?nop2p` (relay only), `?norelay` (direct only), `?mqtt=ws://host:port` (own broker), `?q=low|mid|high`.

## Code

`game.js` is the bundled build of `src/`. Rebuild with `npm install && npm run build`.

- `track.js`: circuit, terrain and guard rails (deterministic, so every player gets the same world)
- `city.js`, `cityworld.js`: city map and its rendering
- `traffic.js`, `score.js`: cars, police, stunts and cash
- `bikes.js`: bike list, prices and tuning
- `world.js`: rendering of terrain, road, trees, sea, sky and props
- `physics.js`: motorcycle dynamics, crashes and computer riders
- `bike.js`: bike and rider models, rider posing
- `net.js`, `audio.js`, `input.js`, `main.js`: rooms, synthesised sound, controls, game flow and UI

## Assets

- Motorbikes, cars and building fronts: made for this game in Blender. The first bike was designed for this game as CAD, then textured and optimised in Blender.
- Rider and helmet: modelled for this game in Blender.
- Ground, road, rock and leather textures, skies, boulder, and the trees and grass the billboards were rendered from: [Poly Haven](https://polyhaven.com), CC0.
- Font: Rubik, SIL Open Font License 1.1. Libraries: three.js, PeerJS and MQTT.js, MIT.
