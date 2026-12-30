# Last Ferry

A complete 3D chase game in the browser. Record tides have drowned the fences on Harrow Key. You are Wren, night-shift mechanic, with an untested old park Jeep, a Tyrannosaurus on your scent, and twelve minutes to reach the last ferry.

Models, animation, music and sound are generated in code. Ground, bark, rock, leaf, metal, plank and concrete textures are baked from CC0 scans by Poly Haven: sources are in `public/assets/forest/CREDITS.md`, and `node scripts/bake-forest.mjs <cacheDir>` rebuilds them. The menu fonts (Stardos Stencil, Barlow Condensed) are bundled under the SIL Open Font License; the licences sit next to them in `public/assets/fonts/`.

## Run it

```
npm install
npm run dev        # http://localhost:5173
npm run build      # static build in dist/, works offline from any web server
npm run preview    # serve the build
npm test           # rules, saves, generation, and 20 seeds driven end to end
npm run test:e2e   # Playwright against the production build (first time: npx playwright install chromium)
```

## Controls

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Drive, steer | WASD or arrows | Triggers and left stick | Left thumb stick |
| Boost | Shift | A | BOOST |
| Handbrake | Space | B | BRAKE |
| Flare | F | X | FLARE |
| Horn | H | Y | HORN |
| Look behind | Hold Q | Right stick click | LOOK |
| Camera | C | Back | CAM |
| Recover when stuck | R | D-pad up | RECOVER |
| Pause | Esc | Start | II |

Keys can be changed in Settings, Controls.

## Tuning

Every gameplay number is in `src/config.ts`: vehicle handling, damage, each creature, the director, pickups, scoring and ranks, difficulty, upgrades, zone lengths, and quality presets. Text is in `src/ui/story.ts`, achievements in `src/scoring/achievements.ts`.

## Debug and measuring tools

- `?debug=1` opens a panel: zone jump, god mode, freeze AI, autopilot, spawn creature, give pickup, colliders, fps, draw calls, triangles.
- `?view=rex` (or `raptor`, `trike`, `sauropod`, `ptera`, `ornithopod`) is a creature turntable.
- `scripts/sim.sh scripts/simrun.ts 8 0 900 0 ranger 0.7` plays 8 seeds on both routes without a renderer and prints times, damage and retries. Arguments: seeds, trace, time limit, god mode, difficulty, pace.
- `scripts/sim.sh scripts/metrics.ts 4` measures acceleration, foot planting and floating.
- `node scripts/soak.mjs <url>` plays one full, mortal, rendered Story Run in real time and reports frame times.

## Layout

`core` loop, simulation, input, saves, flow · `world` route, terrain, props · `vehicle` physics, meters, model, autopilot · `creatures` base rig and one file per species · `director` pacing and hazards · `pickups` · `scoring` · `audio` synthesis and music · `fx` weather, materials, particles · `ui` HUD, menus, text · `debug`

The simulation never touches the renderer, so the same code runs the game, the tests and the balance sweeps.
