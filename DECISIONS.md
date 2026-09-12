# Decisions

- Runtime dependencies are the specified Three.js and Howler only. The authored dialogue uses a small graph runtime, so Ink is unnecessary.
- Vite and TypeScript are required development tools. Type declarations have no shipped runtime cost. Tests use Node's built-in runner and TypeScript stripping; no test dependency.
- Render at 480×270, including postprocessing. Procedural pixel textures and an atlas avoid external art downloads. Buildings and sprites are instanced.
- Optional ambient enrichment uses a configurable same-origin `/api/ambient` proxy. No API key is stored in browser code. Static barks are immediately available.
- Manual cycle advance remains deliberate even when dice are exhausted; upkeep happens exactly once upon advance.
- The map offers travel within the one district. Other districts are visible but unavailable.
- Hardware-specific and external-playtester acceptance cannot be certified without those devices and people. Local checks are recorded separately in VALIDATION.md.

- Optional Anthropic proxy uses the official Messages API with server-held credentials and an explicitly configured model. API reference: https://platform.claude.com/docs/en/api/messages/create. The proxy is localhost-only, bounds request bodies and output, and caps calls at eight per process; the browser separately caps the session at eight. No hosted endpoint or credentials are provisioned automatically.
- Browser enrichment defaults off; set VITE_AMBIENT_ENDPOINT=/api/ambient to enable the optional adapter. Thirty static barks provide the complete default experience.

- The authored district uses seed 73 for a repeatable slice; new shifts reset the deterministic dice sequence. Ten other district seeds are exercised by connectivity tests.
- Foreground buildings temporarily cut down to 0.7m around the player to keep the walking sprite legible. This affects rendering only, never the navigation footprint. Interiors are cached to avoid GPU leaks on repeated visits.
- Simulation snapshots are copied only on commands; rendering uses the latest delivered snapshot. The player position interpolates between fixed simulation steps.
- Audio is original generated WAV data, authored by scripts/generate-audio.mjs. No remote art/audio assets or extra runtime packages were added.
- The original single-file scaffold has been expanded into modular systems. Small architecture helpers that did not need separate classes remain in their owning module (e.g. upkeep in Resources, slot dispatch in Cycle).
- Browser automation uses the externally bundled Playwright installation, not a shipped dependency. Public hosting, hardware qualification, and human playtests remain external release steps.
