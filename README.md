# NIGHTSHIFT

A desktop browser survival RPG set in one rain-soaked district. Work a night shift, spend dice, maintain your synthetic body, and find a place to stay.

## Run

Requires Node.js 22.18+ (Node 24+ recommended) and a desktop browser with WebGL2.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. For the production build:

```sh
npm test
npm run build
npm run preview -- --port 4173
```

The `dist/` directory is the complete static game. Upload its contents to a static host; assets use relative URLs, so a subdirectory is supported. No backend is required. The local production preview is available at `http://127.0.0.1:4173` while the preview server runs. Public hosting has not been provisioned.

## Play

- **WASD:** move relative to the camera. Movement is free.
- **M:** open the map and travel to any of twelve locations.
- **E:** talk at a nearby location. Walk into one of the three lit doorways to enter an interior.
- **Space:** reveal the current dialogue passage immediately.
- **Escape:** close the map, leave an interior, or pause at the title screen. During a conversation, Escape pauses without losing your place.
- Select a die, then a location action. The panel previews its outcome band and resource/clock effects.
- End a cycle deliberately. Unused dice are discarded after confirmation. Energy drops by one; if it reaches zero, condition drops by one.
- Food at Kudo’s costs 2 cred and a die. Resting at Vent Six, tending the garden, and making tea at the break room can restore energy without cred. Maintenance at Patch’s costs 12 cred and a die.
- Work at Kudo’s to begin **A Place to Stay**. Complete its three clocks and conversations for the slice ending. Patch and Iona offer two additional threads with substantial leads.

The intended first session is roughly 30 minutes with reading and exploration; this duration has not been verified with external players. The housing ending closes the run, so explore other threads before completing it if you want to see all the content.

## Saving

Progress automatically saves after actions, dialogue transitions, travel, interior transitions, and periodically while playing. **Save** explicitly records your current position. **Continue** restores the exact dice, random state, resources, clocks, flags, and conversation node. Saves are local to the browser and origin. Clearing browser data removes them. New Shift asks before replacing an existing save. Invalid or incompatible saves are ignored; a new run remains available. Storage failure leaves the current game playable and displays a notice.

## Optional ambient enrichment

Thirty authored fallback barks ship with the game. They work offline and contain no required information. Enrichment is disabled by default.

To enable the optional local Anthropic adapter, set `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` in the server environment, then run:

```sh
node scripts/ambient-proxy.mjs
```

Set `VITE_AMBIENT_ENDPOINT=/api/ambient` in `.env.local` and restart Vite. The Vite dev proxy forwards to localhost port 8787. The adapter uses the official [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages/create). Choose a model available to your account; no default paid model is selected. Never put the API key in a `VITE_` variable. For deployed enrichment, supply a separately managed same-origin endpoint. The included adapter binds only to localhost and is not a public hosting service.

The browser immediately uses fallback barks, requests batches of forty in the background, limits refill attempts to one every five cycles, and caps requests at eight per browser-tab session. The adapter additionally caps requests at eight per process. Invalid/failed responses never affect simulation.

## Validation and diagnostics

`npm test` uses Node’s built-in test runner; `npm run build` validates all authored content before strict TypeScript compilation. No React or game engine is used. Runtime dependencies are Three.js and Howler only.

- `?stress` renders 2,000 instanced sprites and 300 boxes through the full post chain.
- `?budgetTest` deliberately creates 200 unbatched cubes to trigger the draw-call alarm.
- The visible performance HUD reports frame interval, draws, triangles, allocated texture estimates, and active point/spot lights.
- Rendering and postprocessing stay at 480×270; the final quad upscales with nearest filtering. Physics updates at 60 Hz; render interpolation is independent of dice outcomes.

A production-browser regression script is included at `scripts/browser-check.mjs`. It uses an externally installed Playwright runner, keeping browser tooling out of the game dependency set. Start the production preview, then run `node scripts/browser-check.mjs`. Set `PLAYWRIGHT_PACKAGE` to the absolute `playwright/package.json` path if it is not locally resolvable; `GAME_URL` defaults to `http://127.0.0.1:4173/`. Results and screenshots go into ignored `work/`.

See [VALIDATION.md](VALIDATION.md) for measured results and remaining release checks. In particular, headless Chromium here uses SwiftShader software rendering; it cannot certify Intel Iris Xe frame rate. Hardware frame rate, real network load time, thirty-minute pacing, and three external playtests remain unverified.

## Content and architecture

Edit `src/content/district-01/` JSON files for dialogue, slots, clocks, resource balance, interiors, and fallback barks. Dialogue validation checks references, reachability, termination, effect shapes, and at least 4,000 authored words. Story stages require earlier conversations so they cannot appear out of order.

Simulation has no renderer/UI imports. Typed event buses carry simulation and movement commands. The world uses seeded block footprints, a half-meter navigation grid, instanced billboard sprites and buildings, an LRU light pool, low-resolution selective bloom, height fog, edge color separation, grain, and rain sheets. Foreground buildings cut away around the player without changing collision footprints. Interiors are cached and reused. Original audio can be regenerated with `node scripts/generate-audio.mjs`.

The build also enforces the compressed JavaScript budget, rejects explicit TypeScript `any`, and checks simulation-layer imports. `npm run test:browser:edges` runs the focused storage, small-window, throttled-load, stress, and draw-alarm checks with the same Playwright configuration.
