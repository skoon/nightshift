# NIGHTSHIFT

A vertical slice of a cyberpunk survival RPG built around shift cycles. You are a worn-out chassis sleeping behind the vents in District 01, the Lantern Sump. Each shift you roll dice and spend them on work, favors and risks, then pay upkeep at the end. Three story threads run through the district, and one of them, "A Seat at the Counter", can be finished in about half an hour.

The renderer is HD-2D: a 480×270 pixel-art frame upscaled with nearest filtering. It is built on Three.js and WebGL2, written in strict TypeScript and bundled with Vite. All art is procedural and all sound is synthesized by a build step.

## Run it

You need Node 24.2 or later (the tools run `.ts` files directly and use `import.meta.main`) and npm.

```powershell
npm install
npm run dev
```

Then open http://localhost:5173. The `predev` step generates the sound files into `public/audio/` first; that takes about a second.

Controls: WASD to move, Shift to run, E or Enter to interact, R to roll, N to end the shift, Tab for drives, M for the map, V to mute.

## Test and build

```powershell
npm test
```

```powershell
npm run build
```

`npm test` runs the Vitest suite. `npm run build` type-checks, rejects any explicit `any`, builds into `dist/`, and checks that the gzipped JS and CSS stay under 3 MB. It also prints the transfer size and how long it takes at 20 Mbps. `dist/` is a static site, so any static host works; which one is your call. To serve the build locally:

```powershell
npm run preview
```

Other scripts: `npm run audio` regenerates the sounds, `npm run wordcount` counts the authored dialogue, and `npm run check` runs only the type and `any` checks.

URL switches for testing: `?newgame` skips the title and starts a fresh run (it ignores the save, and the next autosave overwrites it). `?seed=N` previews district generation, and `?bench=m1` runs the renderer stress bench.

## Optional: the bark proxy

Pedestrians mutter short ambient lines ("barks"). The game always has about 30 written barks to fall back on, and it never waits on the network. If the local proxy is running, it also asks Claude for fresh ones that fit the hour and the district's mood. This is optional: with the proxy down or the network blocked, the game plays exactly the same.

The proxy is a small Node server on 127.0.0.1:8787, and the dev server forwards `/api/barks` to it. It calls `claude-opus-5-5` through the Anthropic SDK, using at most 8 requests per session. It needs API credentials on your machine. The easiest way is the Console sign-in:

```powershell
ant auth login
```

Setting `ANTHROPIC_API_KEY` works too. Then run the proxy beside `npm run dev`:

```powershell
npm run proxy
```

Each request is billed to your Anthropic Console organization. The proxy never logs credentials. It accepts only a small validated JSON body, and the game sanitizes every bark before showing it (DECISIONS.md, "Bark layer"). A production `dist/` deploy has no proxy, so it uses the written barks.

## Where things are

| Path | What |
|---|---|
| `src/sim/` | the headless rules (dice, slots, clocks, drives, upkeep), driven by typed events |
| `src/content/district-01/` | all authored content: locations, slots, clocks, drives, dialogue (validated at build time) |
| `src/content/district-01/atmosphere.json` | the night's look: a base color grade and the 20:00–06:00 keyframes (fog, bloom, exposure, ambient light) |
| `src/content/district-01/district.json` | the street layout and props, including neon glow strengths (`props.emissive`) and sign flicker |
| `src/render/`, `src/world/` | the renderer and the procedural district |
| `src/narrative/`, `src/ui/` | dialogue runner, barks, and the DOM overlay |
| `src/audio/`, `tools/gen-audio.ts` | the sound system and its synthesizer |
| `proxy/` | the optional bark proxy |
| `docs/GATES.md` | each milestone's acceptance measurements and screenshots |
| `DECISIONS.md`, `CONTENT.md` | design decisions and the world and content bible |
