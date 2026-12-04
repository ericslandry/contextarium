# Contextarium roadmap

## Current baseline (0.5.37)

- Native GitHub Copilot Canvas plugin (`contextarium@contextarium`, Canvas ID `contextarium-experiment`) with standalone browser demo, Planetarium Dome SVG emblem & favicon, single-file **Export playable HTML** (Silent or built-in Browser Voice), and `/cx-narrate` auto-export + OS-agnostic neural MP3 narration (`runtime/narrate.py` via `edge-tts`).
- Visual Studio Code extension (`ericslandry.contextarium`, Contextarium Canvas) published to Visual Studio Marketplace via OIDC Trusted Publishing with unified `v*` GitHub Releases (`CHANGELOG.md` auto-extraction), CSP-locked Webview with loopback `portMapping`, `@contextarium` Copilot Chat participant (`/brief`, `/lab`, `/compare`, `/pr`, `/bridge`, `/boards`, `/clear`), automatic active-editor context (file, selection/excerpt, diagnostics), live-polling `/pr` watch mode with status-bar toggle, Light/Dark/High-Contrast theme sync, Getting Started walkthrough, 4 Language Model Tools, and per-workspace `workspaceState` persistence.
- Session-owned authoritative workspace (`runtime/workspace.mjs`) with generation/revision/freshness fencing, idempotent removals (`removeIfPresent` / `ignoreMissingRemovals`), manual import/export, local host-side named board snapshots (`runtime/boards.mjs` under `~/.contextarium/boards/`), separate browser-owned presentation state, passive render diagnostics (`script-error`, `css-error`, `missing-focus-target`, `overflow`), passive human curation signals (`Pin` / `×` via `pinnedIds` & `dismissedIds`), and on-demand `capture_canvas` visual verification (`runtime/capture.mjs`).
- Shared-document HTML/CSS/SVG/JavaScript spatial renderer with `z` layering, semantic theme tokens (`--ct-bg`, `--ct-surface`, `--ct-fg`, `--ct-fg-muted`, `--ct-border`, `--ct-accent`) + `.ct-panel`, turnkey `.ct-lod-stack` semantic zoom, cross-panel linked brushing (`lifecycle.emit`/`on`/`select`/`focus(id, { select })`, `data-select`), smooth GPU-composited live transitions, `data-focus` spatial portals, auto-routing interactive `links`, and `/` + `Ctrl+K` keyboard quick jump.
- Guided Story Beats (`Prev / Next` + cinematic Play/Pause film mode), clickable update invitations, directional off-screen update compass, active-work progress sweep + live elapsed timer + ambient dust drift, and streamlined quiet navigation chrome.
- Focused `/cx*` skills (`/cx`, `/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-bridge`, `/cx-narrate`, `/cx-feedback`), shared authoring guide (`runtime/AUTHORING.md`), instant zero-worker `control_canvas` and `manage_boards` actions, artifact-triggered `smart` automatic mode, opt-in token-gated `/api/*` loopback bridge with persistent `.bridge.json` manifests + auto-reconnecting runner (`bridges.mjs`), and built-in data-driven hybrid graph + ontology + table + timeline renderers with persistent item-level diff/recency cues (`graph-renderer.mjs`).
- Two-stage fast first paint (`seed` → optional `enrich`) on empty workspaces, pre-warmed fast-model catalog lookup with automatic fallback to inherited routing when catalogs are empty, live drafting empty state, project intent & provenance docs (`docs/INTENT.md`, `docs/PROVENANCE.md`, ambient WebView boundaries in `docs/ARCHITECTURE.md`), and deterministic Node 24 + headless Chromium/Edge + Python CI suites (`.github/workflows/ci.yml`).

## Next work

- improved observability (cx-feeback)
- verify performance (bgprocesses), 
- security
- **Triage with Jev:** Interactive review of vision, priorities, and next-milestone sequencing.
- **Open VSX Registry publishing (`ovsx`):** Set up Open VSX namespace and publishing credentials so Cursor, Windsurf, and VSCodium users can install `ericslandry.contextarium` natively.
- **Full-context screen recordings & final licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app and VS Code (chat + canvas in context), finalize `docs/INTENT.md`, and complete licensing review in `docs/PROVENANCE.md`.
- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Measure paired time-to-useful-visual and visual quality across fast models (requires explicit user approval before submitting live Copilot chat prompts).
- **Copilot app host `/clear` follow-up (`github/app#6367`):** Track the GitHub Copilot app `1.5.0` WebView reload blank-tab fix and verify in live desktop builds.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
