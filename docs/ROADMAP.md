# Contextarium roadmap

## Current baseline (0.5.23)

- Native GitHub Copilot Canvas plugin (`contextarium@contextarium`, Canvas ID `contextarium-experiment`) with standalone browser demo, Planetarium Dome SVG emblem & favicon, single-file **Export playable HTML** (Silent or built-in Browser Voice), and `/cx-narrate` auto-export + OS-agnostic neural MP3 narration (`prototype/runtime/narrate.py` via `edge-tts`).
- Session-owned authoritative workspace (`prototype/runtime/workspace.mjs`) with generation/revision/freshness fencing, idempotent removals (`removeIfPresent` / `ignoreMissingRemovals`), manual import/export, separate browser-owned presentation state, and passive render diagnostics (`script-error`, `missing-focus-target`, `overflow`).
- Shared-document HTML/CSS/SVG/JavaScript spatial renderer with `z` layering, semantic theme aliases (`--ct-bg`, `--ct-surface`, `--ct-fg`, `--ct-fg-muted`, `--ct-border`, `--ct-accent`) + `.ct-panel`, turnkey `.ct-lod-stack` semantic zoom, cross-panel linked brushing (`lifecycle.emit`/`on`/`select`/`focus(id, { select })`, `data-select`), smooth GPU-composited live transitions, `data-focus` spatial portals, and auto-routing interactive `links`.
- Guided Story Beats (`Prev / Next` + cinematic Play/Pause film mode), clickable update invitations, directional off-screen update compass, active-work progress sweep + live elapsed timer + ambient dust drift, and streamlined quiet navigation chrome.
- Focused `/cx*` skills (`/cx`, `/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-bridge`, `/cx-narrate`), instant zero-worker `control_canvas` actions, artifact-triggered `smart` automatic mode, opt-in token-gated `/api/*` loopback bridge with persistent `.bridge.json` manifests + auto-reconnecting runner (`bridges.mjs`), and built-in data-driven hybrid graph + ontology + table + timeline renderers with persistent item-level diff/recency cues (`graph-renderer.mjs`).
- Two-stage fast first paint (`seed` → optional `enrich`) on empty workspaces, pre-warmed fast-model catalog lookup with automatic fallback to inherited routing when catalogs are empty, live drafting empty state, and deterministic Node 24 + headless Edge + Python regression suites.

## Next work

- **On-demand visual capture (`capture_canvas`):** Optional bounded screenshot verification for agents before presenting complex layouts.

- **Live Copilot session validation & model benchmarks:** Measure paired time-to-useful-visual and visual quality across fast models using `dev/background-model-benchmark.mjs`.
- **Human curation affordances (as needed):** Pin/dismiss signals on the canvas if long multi-turn sessions accumulate clutter despite skill guidance.
- **Spatial quick jump:** Keyboard filterable jump (`/` or `Ctrl+K`) for larger workspaces.
- **Provenance & host docs:** Document ambient WebView host boundaries and verify Spatial Explainer derivative licensing before wider redistribution.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
