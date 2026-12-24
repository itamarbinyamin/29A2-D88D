# Moto Riders

A 3D motorbike game for phones, played in the browser: open city, wheelies, police chases, cash jobs, bike parkour, rain, a garage with 16 bikes, and an island race. Friends join with a 6-character room code or an invite link.

## Play

Serve this folder with any static server over HTTPS (or `localhost`) and open `index.html`.

| | Phone | Keyboard |
|---|---|---|
| Steer | arrows, slider or tilt (Settings) | A/D or arrows |
| Throttle / brake (hold the brake after stopping to back up) | twist grip / brake disc on the right | W/S or arrows |
| Wheelie / stoppie | bike icons above the throttle | Shift or F / E |
| Rear brake (drift) | small disc | X |
| Turbo | lightning on the left | T |
| Slow motion (solo only) | clock on the left | G |
| Camera / back to road / pause | buttons at the top | C / R / P |

A gamepad works too. Cash comes from the `$` jobs on the map, from stunts (a wheelie pays 5 a second, long ones pay extra), 2,000 for every five minutes played, and the yellow plus button. The dearer the bike, the faster it is: from 120 km/h to 352 km/h. Speeding near police starts a chase. The wheelie button lifts the front slowly; once it is up you can let go of it and the throttle alone holds the wheelie. Easing off or braking brings it down. With "Wheelie and jump help" off, the balance is up to you.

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
- `missions.js`: cash jobs and parkour gates
- `garage.js`, `tune.js`: garage room and the tuning screens
- `fx.js`: contact shade, wet-road reflections and rain
- `flora.js`: city trees and palms
- `bikes.js`: bike list, prices and tuning
- `world.js`: rendering of terrain, road, trees, sea, sky and props
- `physics.js`: motorcycle dynamics, crashes and computer riders
- `bike.js`: bike and rider models, rider posing
- `governor.js`: keeps full quality unless the phone really is too slow (a battery-saver 30 fps limit does not count)
- `assets/gi_*.webp`: light bounced round the town, worked out ahead from the building layout in `city.js` (bake again if the layout or the sun changes)
- `detail.js`: close-up materials (tyre tread and lettering, metal grain and road dirt, skin, eyes, layered hair, cloth in the wind)
- `assets/kit.*`: plants, roof cornices and window hoods cut from scans; `assets/fac_shops*`: eight shop interiors modelled and rendered ahead
- `strip.js`: the speed strip, an endless runway for top speed runs
- `ads.js`: ad breaks (garage, before a start) and rewards for watching. Shows the game's own posters until `AD_CLIENT` is filled in; `?noads` turns breaks off
- `shop.js`: the bike sold for real money. Fill in `PAYPAL_ID` (the public Client ID, never the Secret) and PayPal's own buttons appear in the shop and open the bike after payment; try a sandbox ID first. Codes work as well, and only their fingerprints are in the repository. The check runs in the browser; being sure of every sale needs a small server
- `people.js`: the crowd on the pavements, placed by the shared clock
- `nature.js`: scanned trees near the camera, blades of grass that travel with it
- `motion.js`: suspension at each wheel and the spring-driven rider body, worked out from the bike's motion so friends and rivals move the same way
- `net.js`, `audio.js`, `input.js`, `main.js`: rooms, synthesised sound, controls, game flow and UI

## Assets

- Motorbikes, cars and building fronts: made for this game in Blender. The bikes follow the proportions of real motorcycle classes, with invented names and no maker logos. Button pictures and mode cards are renders of the game's own models.
- Rider and helmet: modelled for this game in Blender.
- Ground, road, rock and leather textures, skies, boulder, the scanned trees behind both the near models and the far pictures, road cracks and the air conditioner: [Poly Haven](https://polyhaven.com), CC0.
- Graphics upgrade (lab copy): rocks and cliffs `namaqualand_boulder_02`, `namaqualand_boulder_04`, `namaqualand_cliff_01`, `rock_moss_set_01`; plants `fern_02`, `celandine_01`; surfaces `rock_face_03`, `aerial_rocks_02`, `mud_cracked_dry_03`, `coast_sand_01`, `rocky_trail`, `smooth_concrete_floor` (showroom floor); skies `qwantani_late_afternoon_puresky`, `belfast_sunset_puresky`, `kloofendal_overcast_puresky`: Poly Haven, CC0. Chains, bolts, hoses, lettering on the bikes, tents, containers, flags, cones, grandstands and the showroom: made for this game; every maker's name on them is invented.
- Street furniture, roof tiles, building facade kits, plants and shop goods: Poly Haven, CC0. Shop lettering: Google Fonts (OFL).
- `basis/`: Basis Universal transcoder from three.js, Apache 2.0.
- Passers-by and the rider (bodies, clothes, hair): MakeHuman community data as packed in `ara3d-data`, CC0.
- Street rider: body, clothes and shoes from MakeHuman, CC0.
- Fonts: Rubik, Squada One and Michroma, SIL Open Font License 1.1. Libraries: three.js, PeerJS and MQTT.js, MIT.
