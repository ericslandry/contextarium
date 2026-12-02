# Contextarium roadmap

## Current baseline (0.5.33)

- Native GitHub Copilot Canvas plugin (`contextarium@contextarium`, Canvas ID `contextarium-experiment`) with standalone browser demo, Planetarium Dome SVG emblem & favicon, single-file **Export playable HTML** (Silent or built-in Browser Voice), and `/cx-narrate` auto-export + OS-agnostic neural MP3 narration (`runtime/narrate.py` via `edge-tts`).
- Session-owned authoritative workspace (`runtime/workspace.mjs`) with generation/revision/freshness fencing, idempotent removals (`removeIfPresent` / `ignoreMissingRemovals`), manual import/export, separate browser-owned presentation state, passive render diagnostics (`script-error`, `missing-focus-target`, `overflow`), and on-demand `capture_canvas` visual verification (`runtime/capture.mjs`).
- Shared-document HTML/CSS/SVG/JavaScript spatial renderer with `z` layering, semantic theme tokens (`--ct-bg`, `--ct-surface`, `--ct-fg`, `--ct-fg-muted`, `--ct-border`, `--ct-accent`) + `.ct-panel`, turnkey `.ct-lod-stack` semantic zoom, cross-panel linked brushing (`lifecycle.emit`/`on`/`select`/`focus(id, { select })`, `data-select`), smooth GPU-composited live transitions, `data-focus` spatial portals, and auto-routing interactive `links`.
- Guided Story Beats (`Prev / Next` + cinematic Play/Pause film mode), clickable update invitations, directional off-screen update compass, active-work progress sweep + live elapsed timer + ambient dust drift, and streamlined quiet navigation chrome.
- Focused `/cx*` skills (`/cx`, `/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-bridge`, `/cx-narrate`, `/cx-feedback`), instant zero-worker `control_canvas` actions, artifact-triggered `smart` automatic mode, opt-in token-gated `/api/*` loopback bridge with persistent `.bridge.json` manifests + auto-reconnecting runner (`bridges.mjs`), and built-in data-driven hybrid graph + ontology + table + timeline renderers with persistent item-level diff/recency cues (`graph-renderer.mjs`).
- Two-stage fast first paint (`seed` → optional `enrich`) on empty workspaces, pre-warmed fast-model catalog lookup with automatic fallback to inherited routing when catalogs are empty, live drafting empty state, and deterministic Node 24 + headless Edge + Python regression suites.
- Visual Studio Code extension (`ericslandry.contextarium`, Contextarium Canvas) published to Visual Studio Marketplace via OIDC Trusted Publishing with unified `v*` GitHub Releases, CSP-locked Webview with loopback `portMapping`, `@contextarium` Copilot Chat participant (`/brief`, `/lab`, `/compare`, `/pr`, `/bridge`, `/clear`), 4 Language Model Tools, and per-workspace board persistence via `workspaceState`.

## Next work

- **Project intent & north star (`docs/INTENT.md`):** Capture why Contextarium was created, the core problem it solves, and the long-term vision as a guiding north star for design and roadmap decisions.
- **Quick Start, docs & full-context media (Copilot app + VS Code):** Improve onboarding (intro, purpose, setup, and everyday usage) with dedicated docs and media (screenshots/videos) for both the GitHub Copilot app and VS Code, showing Contextarium working inside its bigger chat-and-workspace context rather than only isolated canvas output.
- **Better persistence & multi-board snapshots:** Move beyond ephemeral sessions and basic single-board memory so canvases persist reliably across restarts and repos in both the Copilot app and VS Code, with support for saving and switching between named boards (e.g., architecture maps, active PRs, deep dives) across multi-day work.
- **Triage with Jev:** Review vision, priorities, and next-milestone sequencing with Jev.
- **VS Code active-editor context:** Automatically pass the active editor file, selection, and diagnostics into `@contextarium` prompts (`/brief`, `/lab`, `/compare`) so users can visualize open code without copy-pasting.
- **VS Code live-polling `/pr` watch mode:** Upgrade `@contextarium /pr` from one-shot `--once` sync to a live background watcher with a status-bar toggle for parity with `/cx-pr`.
- **VS Code theme sync & Marketplace polish:** Sync with VS Code's light, dark, and high-contrast themes automatically, add a live VS Code screenshot/GIF to `vscode/README.md`, and add a built-in Getting Started Walkthrough (`contributes.walkthroughs`).
- **Open VSX Registry publishing:** Publish the same `.vsix` to Open VSX alongside Visual Studio Marketplace so Cursor, Windsurf, and VSCodium users can install `ericslandry.contextarium` natively.
- **CI & release hygiene:** Add a GitHub Actions workflow running `tests/*.test.mjs` on pushes and PRs, keep unified `v*` GitHub Releases synced when `plugin.json` bumps, and upgrade Actions (`checkout`, `setup-node`, `upload-artifact`) ahead of GitHub's Node 20 runner deprecation.
- **Copilot app host `/clear` follow-up (`github/app#6367`):** Track GitHub Copilot app `1.5.0`'s WebView reload blank-tab bug and evaluate a soft-reset fallback if needed.
- **Remove redundant `skills/contextarium` skill:** `skills/contextarium` (currently hidden via `user-invocable: false`) overlaps with `skills/cx`. Relocate its shared authoring instructions out of `skills/` (e.g., into `runtime/AUTHORING.md`) or consolidate with `skills/cx`, and update the loader paths in the Copilot extension, VS Code extension/staging script, `AGENTS.md`, and `docs/ARCHITECTURE.md`.
- **Live Copilot session validation & model benchmarks:** Measure paired time-to-useful-visual and visual quality across fast models using `dev/background-model-benchmark.mjs`.
- **Human curation affordances (as needed):** Pin/dismiss signals on the canvas if long multi-turn sessions accumulate clutter despite skill guidance.
- **Spatial quick jump:** Keyboard filterable jump (`/` or `Ctrl+K`) for larger workspaces.
- **Provenance & host docs:** Document ambient WebView host boundaries and verify Spatial Explainer derivative licensing before wider redistribution.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
