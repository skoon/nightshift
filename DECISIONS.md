# Decisions

- Runtime dependencies are the specified Three.js and Howler only. The authored dialogue uses a small graph runtime, so Ink is unnecessary.
- Vite and TypeScript are required development tools. Type declarations have no shipped runtime cost. Tests use Node's built-in runner and TypeScript stripping; no test dependency.
- Render at 480×270, including postprocessing. Procedural pixel textures and an atlas avoid external art downloads. Buildings and sprites are instanced.
- Optional ambient enrichment uses a configurable same-origin `/api/ambient` proxy. No API key is stored in browser code. Static barks are immediately available.
- Manual cycle advance remains deliberate even when dice are exhausted; upkeep happens exactly once upon advance.
- The map offers travel within the one district. Other districts are visible but unavailable.
- Hardware-specific and external-playtester acceptance cannot be certified without those devices and people. Local checks are recorded separately in VALIDATION.md.
