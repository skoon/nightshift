# NIGHTSHIFT — Claude entry: design

Date: 2026-12-15. Approved in conversation ("Yes, build fresh").

## Intent

Claude's entry in a side-by-side comparison of coding agents. Gemini, GPT and
Freebuff each built `docs/nightshift-build-prompt.md` from scratch on their own
branch of `skoon/nightshift`. This entry is an independent build from the same
brief, judged next to the others. The brief is the spec; this document records
only what the conversation added to it.

## Goals, non-goals, anti-goals

Goals and non-goals are the brief's (§1, §2, §7), unchanged.

Anti-goals: borrowing from the other entries (code, content or the purchased
art pack in the Gemini folder); placeholder prose; claiming acceptance results
that weren't measured.

## Approaches considered

1. **Fresh, independent build on its own orphan branch** (picked). Matches how
   the other three entries were made, so the comparison is fair.
2. Continue or fix Gemini's build. Rejected: that would edit another entry and
   measure review skill rather than building skill.
3. Start from another entry's scaffold. Rejected for the same reason.

## Decisions made in conversation

- Location: `D:\source\nightshiftclaude`, a new git repo on orphan branch
  `claude`, remote `git@github.com:skoon/nightshift.git`. Pushing stays with
  the user (SSH auth to GitHub isn't available from the agent's shell).
- The other entries' code is not read.
- All art is drawn in code (pixel sprites, facade and ground textures,
  portraits, signs). Audio is synthesized to WAV and played through Howler.
- Ambient barks go through a small local Node proxy that holds the Anthropic
  key in an environment variable. Without it the game runs on the static
  bark table (brief §6).
- All three story threads are written in full by the agent.
- Commits are left to the user (their global CLAUDE.md), so gates are recorded
  in a gate log instead of commits.
- An implementation plan (`implementation_plan.md`) and checklist (`task.md`)
  are approved by the user before any code.

## Known limits

- 30 FPS on Intel Iris Xe can't be certified; frame timings are measured on the
  build machine and reported as measured.
- "Three external playtesters" (M9) can't be arranged by the agent.

## Left to the builder

Everything else, each call recorded in `DECISIONS.md` (brief §8).
