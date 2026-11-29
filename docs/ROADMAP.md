# Contextarium roadmap

## Current baseline (0.6.0)

- Native GitHub Copilot Canvas plugin (`cx@contextarium`, Canvas ID `contextarium-experiment`) with standalone browser demo, single-file **Export playable HTML** (self-contained offline spatial explainer with embedded fonts, Story Play mode, semantic zoom, links, and interactive JS), and optional OS-agnostic neural MP3 narration (`prototype/runtime/narrate.py` via `edge-tts`) synced to Story Beats via HTML5 `<audio>`.
- Session-owned authoritative workspace (`prototype/runtime/workspace.mjs`) with generation/revision/freshness fencing, manual import/export, and separate browser-owned presentation state.
- Shared-document HTML/CSS/SVG/JavaScript spatial renderer with `z` layering, zero-overhead `data-lod` semantic zoom, opt-in `.ct-*` defaults, smooth GPU-composited live transitions, `data-focus` spatial portals, and auto-routing interactive `links` (clickable labels, curves, and endpoint dots).
- Guided Story Beats (`Prev / Next` + cinematic Play/Pause film mode), clickable update invitations, directional off-screen update compass, active-work progress sweep + live elapsed timer + ambient dust drift, and streamlined quiet navigation chrome.
- Clean modular `/cx:*` skills (`/cx:go`, `/cx:pr`, `/cx:bridge`, `/cx:narrate`, `/cx:feedback`, plus shared `/cx:contextarium` authoring instructions), instant zero-worker `control_canvas` actions, artifact-triggered `smart` automatic mode, and opt-in token-gated `/api/*` external loopback bridge + deterministic CLI watcher generation + `push.mjs` CLI.
- Two-stage fast first paint (`seed` → optional `enrich`) on empty workspaces, pre-warmed fast-model catalog lookup with automatic fallback to inherited routing when catalogs are empty, live drafting empty state, and deterministic Node 24 + headless Edge regressions including 30-panel narrow-sidebar (`360×640`) performance, keyboard/ARIA accessibility, and 50-revision reconnect/cancellation stress tests (`prototype/tests/stress-a11y.test.mjs`).

## Next work

- **Live Copilot session validation & model benchmarks:** Measure paired time-to-useful-visual and visual quality across fast models using `dev/background-model-benchmark.mjs`.
- **Human curation affordances (as needed):** Pin/dismiss signals on the canvas if long multi-turn sessions accumulate clutter despite skill guidance.
- **Spatial quick jump:** Keyboard filterable jump (`/` or `Ctrl+K`) for larger workspaces.
- **Provenance & host docs:** Document ambient WebView host boundaries and verify Spatial Explainer derivative licensing before wider redistribution.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
