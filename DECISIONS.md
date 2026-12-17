# Decisions

Every call the brief leaves open, and every dependency, with what it costs (brief §8).

## Dependencies

| Package | Kind | Version | Why | Shipped cost |
|---|---|---|---|---|
| three | runtime | 0.187.0 | Renderer (brief §2) | tree-shaken, measured at M9 |
| howler | runtime | 2.2.4 | Audio (brief §7 M8) | ~10 KB gz |
| typescript | dev | 7.0.2 | Brief §2 | 0 |
| vite | dev | 8.4.4 | Brief §2 | 0 |
| vitest | dev | 5.1.2 | Unit tests (brief §7 M4 makes them mandatory). Replaces nothing; Node's runner lacks Vite's JSON/TS resolution. | 0 |
| @types/three, @types/howler, @types/node | dev | latest | Types only | 0 |

inkjs is not used: the dialogue runtime is hand-written (brief §6).
There is no ESLint: `tools/check-no-any.ts` enforces "no `any`" with a regex scan, and `tsc --strict` does the rest.

## Project-level

- **No React.** The brief (§2) overrides the React default in the owner's global CLAUDE.md.
- **Commits** are left to the owner, so milestone gates are logged in `docs/GATES.md` instead of commits.

## Rendering

- **Scale:** 16 screen pixels per world meter (PPM). Sprites are 16 texels per meter, so one texel is one low-res pixel. The view is 30 × 16.875 m.
- **Camera:** yaw 45°, pitch 35°. It looks from +X+Z toward −X−Z, so only the +X and +Z faces of a building are visible. Doors and signs go on those faces only.
- **One world pass:** a single multi-render-target pass writes color (attachment 0), emissive (attachment 1) and depth at 480×270. Bloom reads attachment 1, so neon costs no extra draw calls.
- **No built-in materials in the world pass:** nothing rendered into it uses a built-in Three material, because built-ins write only attachment 0.
- **Instancing:** buildings and sprites are `InstancedMesh`. `instanceMatrix` carries translation and scale, and extra instanced attributes carry UVs and parameters.
- **Upscale:** aspect-preserving letterbox with fractional nearest scaling (exactly 4× at 1080p).
- **Occlusion:** geometry between the camera and the player is cut away in a dithered circle.

## Simulation (plan open questions; the owner approved the defaults)

- **Condition** runs 0–100. When upkeep leaves Energy at 0, Condition loses `upkeep.starvingConditionLoss` (10). The brief's literal "−1" would never cost a die on that scale.
- **Last die:** spending it doesn't end the cycle. The player ends the shift deliberately (§4.1, "deliberate player action").
- **Time of day:** each cycle is a night shift that starts at 20:00. Each die spent moves the clock 2 h, and the grade follows the hour.

## UI

- **DOM overlay:** the UI is plain CSS over the canvas, not drawn in-canvas, for readable prose. No fonts are downloaded: prose uses a system serif stack, labels use a system monospace, and in-world signs use a 5×7 bitmap font drawn in code.

## Bark layer

- **Dependency: `@anthropic-ai/sdk` (devDependency, proxy only).** It replaces a hand-written `fetch` to the Messages API, bringing typed errors, retries and request types. **Bundle cost: 0 bytes**: only `proxy/bark-proxy.ts` imports it, and that runs in Node and is never bundled (`npm run build` reports the same 0.19 MB).
- **Model:** `claude-opus-5-5` at `effort: "low"`, with structured output (a JSON schema for `{barks: [{archetype, text}]}`) and server-side refusal fallback (`fallbacks: "default"`). The brief names no model. To trade quality for cost, change the `MODEL` constant in `proxy/bark-proxy.ts`.
- **Shape:** the game posts `{mood, hour, archetypes, count}` and nothing else. The proxy validates that against the same vocabulary (`src/narrative/barks.ts`), caps itself at 8 upstream calls per process, and binds to 127.0.0.1. In dev, Vite forwards `/api` to it. A production build has no proxy, so the game runs on the static barks.
- **Never load-bearing:** every bark passes `sanitizeBark` (no numbers next to cred or dice, no "clock" or "drive", no control characters, 100 characters at most), and every failure resolves to static barks with a console warning.
