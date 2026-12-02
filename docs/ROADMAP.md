# Contextarium roadmap

## Current baseline (0.5.33)

- Native GitHub Copilot Canvas plugin (`contextarium@contextarium`, Canvas ID `contextarium-experiment`) with standalone browser demo, Planetarium Dome SVG emblem & favicon, single-file **Export playable HTML** (Silent or built-in Browser Voice), and `/cx-narrate` auto-export + OS-agnostic neural MP3 narration (`runtime/narrate.py` via `edge-tts`).
- Session-owned authoritative workspace (`runtime/workspace.mjs`) with generation/revision/freshness fencing, idempotent removals (`removeIfPresent` / `ignoreMissingRemovals`), manual import/export, separate browser-owned presentation state, passive render diagnostics (`script-error`, `missing-focus-target`, `overflow`), and on-demand `capture_canvas` visual verification (`runtime/capture.mjs`).
- Shared-document HTML/CSS/SVG/JavaScript spatial renderer with `z` layering, semantic theme tokens (`--ct-bg`, `--ct-surface`, `--ct-fg`, `--ct-fg-muted`, `--ct-border`, `--ct-accent`) + `.ct-panel`, turnkey `.ct-lod-stack` semantic zoom, cross-panel linked brushing (`lifecycle.emit`/`on`/`select`/`focus(id, { select })`, `data-select`), smooth GPU-composited live transitions, `data-focus` spatial portals, and auto-routing interactive `links`.
- Guided Story Beats (`Prev / Next` + cinematic Play/Pause film mode), clickable update invitations, directional off-screen update compass, active-work progress sweep + live elapsed timer + ambient dust drift, and streamlined quiet navigation chrome.
- Focused `/cx*` skills (`/cx`, `/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-bridge`, `/cx-narrate`, `/cx-feedback`), instant zero-worker `control_canvas` actions, artifact-triggered `smart` automatic mode, opt-in token-gated `/api/*` loopback bridge with persistent `.bridge.json` manifests + auto-reconnecting runner (`bridges.mjs`), and built-in data-driven hybrid graph + ontology + table + timeline renderers with persistent item-level diff/recency cues (`graph-renderer.mjs`).
- Two-stage fast first paint (`seed` → optional `enrich`) on empty workspaces, pre-warmed fast-model catalog lookup with automatic fallback to inherited routing when catalogs are empty, live drafting empty state, and deterministic Node 24 + headless Edge + Python regression suites.
- Visual Studio Code extension (`ericslandry.contextarium`, Contextarium Canvas) published to Visual Studio Marketplace via OIDC Trusted Publishing with unified `v*` GitHub Releases, CSP-locked Webview with loopback `portMapping`, `@contextarium` Copilot Chat participant (`/brief`, `/lab`, `/compare`, `/pr`, `/bridge`, `/clear`), 4 Language Model Tools, and per-workspace board persistence via `workspaceState`.

---

## Autonomous `/goal` protocol (including 5-hour quota resume)

Follow this loop whenever running `/goal` against Track A:

1. **Pre-arm the 5-hour quota recovery timer first:** At the start of a `/goal` run (and whenever resuming after a timer fires), call `schedule` with `DurationSeconds: 18000` (5 hours) and a resume prompt: *"Read docs/ROADMAP.md (Autonomous checkpoint status and Track A), check git status/log, and resume from the next unchecked `[ ]` Track A task."* If an older recovery timer is still active, replace it cleanly. Because a hard 5-hour quota blocks further tool calls, pre-arming guarantees automatic pickup 5 hours later.
2. **Execute one atomic Track A task at a time:** Pick the top unchecked `[ ]` item in Track A, mark it `[/]`, implement it cleanly, preserve all `AGENTS.md` and `docs/ARCHITECTURE.md` invariants, and keep all documentation free of em-dashes.
3. **Verify before every commit:** Run the full deterministic suite (`node --test tests/*.test.mjs`; on Windows without `node` on PATH, run via `ELECTRON_RUN_AS_NODE=1` with the Antigravity Electron binary) and require 100% pass.
4. **Checkpoint & push immediately:** Mark the task `[x]` in `docs/ROADMAP.md`, append any decisions needing human confirmation under **Ready for your review**, update **Autonomous checkpoint status**, and commit + push to both `main` and `copilot-plugin`.
5. **Respect one-way doors:** Never bump or publish a new Visual Studio Marketplace release (`v0.5.34+`), never submit live Copilot chat prompts, and never execute Track B items without explicit user approval.
6. **Handle blockers & completion:** If a Track A task hits an unexpected external blocker, mark it `[!]` with a short note under **Ready for your review** and continue to the next independent `[ ]` task. When every Track A task is `[x]` (or `[!]`), cancel the active 5-hour recovery timer via `manage_task` and present a concise summary of **Ready for your review**.

---

## Track A: Autonomous `/goal` queue (two-way doors)

### Wave 1: CI & structural hygiene

- [x] **A1. GitHub Actions CI & Node 24 Actions upgrade:** Add `.github/workflows/ci.yml` running deterministic tests (`tests/*.test.mjs` and `tests/test_narrate.py`) on pushes to `main` and pull requests, and upgrade `actions/checkout`, `actions/setup-node`, and `actions/upload-artifact` in `.github/workflows/publish-vscode.yml` to eliminate the Node 20 runner deprecation warning. *(Confirm later: verify the first GitHub Actions CI run passes on `ubuntu-latest`.)*
- [x] **A2. Remove redundant `skills/contextarium` skill & relocate shared authoring guide:** Move the shared authoring instructions out of `skills/contextarium/SKILL.md` into `runtime/AUTHORING.md` (body only, no skill frontmatter), delete `skills/contextarium/`, and repoint loaders, tests, and docs (`plugins/contextarium/extensions/contextarium/extension.mjs`, `vscode/controller.mjs`, `vscode/scripts/stage.mjs`, `tests/*.test.mjs`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `runtime/README.md`). *(Confirm later: confirm `runtime/AUTHORING.md` as the canonical authoring guide path.)*

### Wave 2: VS Code extension parity & polish

- [x] **A3. VS Code active-editor context for `@contextarium`:** Automatically pass the active editor path, language ID, current selection (or capped file excerpt), and active file diagnostics into `@contextarium` prompts (`/brief`, `/lab`, `/compare`, and plain-English requests) in `vscode/extension.cjs` and `vscode/controller.mjs`, with deterministic unit tests in `tests/vscode-extension.test.mjs`. *(Confirm later: default excerpt line/byte cap and automatic diagnostics inclusion.)*
- [x] **A4. VS Code live-polling `@contextarium /pr` watch mode:** Upgrade `@contextarium /pr` in `vscode/controller.mjs` and `vscode/extension.cjs` to support live background polling alongside `--once`, add `@contextarium /pr stop`, and show a VS Code status-bar indicator that clicks to stop/inspect (stopping cleanly on `/clear` and dispose), with mocked tests in `tests/vscode-extension.test.mjs`. *(Confirm later: default 15s poll interval and status-bar wording.)*
- [x] **A5. VS Code theme sync & Getting Started Walkthrough:** Sync `vscode.window.activeColorTheme` (Light, Dark, High Contrast) with the canvas renderer theme tokens in `vscode/extension.cjs` and `runtime/environment.mjs`, and add a 3-step `contributes.walkthroughs` onboarding flow in `vscode/package.json`. *(Confirm later: check Light and High Contrast legibility and walkthrough copy in live VS Code.)*

### Wave 3: Core spatial canvas & persistence (shared across Copilot app & VS Code)

- [x] **A6. Spatial quick jump (`/` or `Ctrl+K`):** Add a lightweight, accessible keyboard-filterable quick-jump overlay in `runtime/spatial.mjs` and `runtime/environment.mjs` (triggered by `/` or `Ctrl+K`/`Cmd+K` outside text inputs, `Esc` to dismiss, arrows + `Enter` to focus any panel or Story Beat while preserving human camera precedence), with headless browser tests in `tests/stress-a11y.test.mjs`. *(Confirm later: shortcut feel and overlay styling.)*
- [x] **A7. Better persistence & multi-board named snapshots:** Add a local host-side named board store (`runtime/boards.mjs`, stored under `~/.contextarium/boards/` with safe filenames and `0600` permissions, keeping workspace authority separate from browser presentation state) with save/switch/delete support in both VS Code (`contextarium.saveBoard`, `contextarium.switchBoard`, `@contextarium /boards`) and the Copilot app extension/loopback server, with full unit and integration tests. *(Confirm later: storage location `~/.contextarium/boards/`, naming UX, and retention defaults.)*
- [x] **A8. Human curation affordances (panel pin/dismiss signals):** Add subtle hover/focus pin and dismiss affordances on panels in `runtime/spatial.mjs` reported passively over `/presentation` (no browser-dispatched native operations), teaching the composer in `runtime/coordinator.mjs` and the authoring guide to respect pinned panels and handle dismissed items safely, with headless browser tests. *(Confirm later: confirm whether dismiss removes a panel immediately via host confirmation or flags it for the next composition.)*

### Wave 4: Drafts & boundary documentation (reversible)

- [x] **A9. Draft `docs/INTENT.md` & expanded Quick Start docs:** Create an editable first draft of `docs/INTENT.md` capturing why Contextarium exists, the core problem it solves, and its north star (with explicit `<!-- REVIEW: ... -->` prompts for personal author voice), and expand text Quick Start / usage guides for both the GitHub Copilot app and VS Code in `README.md`, `vscode/README.md`, and `docs/COPILOT-PLUGIN.md`. *(Confirm later: add personal story to `docs/INTENT.md` and pair docs with live full-context screen recordings.)*
- [x] **A10. Provenance & WebView host boundary docs:** Document ambient WebView host boundaries (GitHub Copilot app Canvas WebView vs. VS Code CSP-locked Webview `portMapping`) in `docs/ARCHITECTURE.md` and create `docs/PROVENANCE.md` inventorying third-party attributions and derivative inspiration (*Who Holds the Loop*, `edge-tts`, bundled assets) ahead of licensing review. *(Confirm later: final legal/licensing sign-off before wider redistribution.)*

---

## Track B: One-way doors & interactive sessions (parked)

Do **not** execute these during autonomous `/goal` runs:

- **Triage with Jev:** Interactive review of vision, priorities, and next-milestone sequencing.
- **Publish next unified Marketplace release (`v0.5.34+`):** One-way door (Visual Studio Marketplace versions cannot be unpublished or rolled back). Cut only after reviewing completed Track A work.
- **Open VSX Registry publishing (`ovsx`):** One-way door requiring external Eclipse Foundation / Open VSX account setup, `ericslandry` namespace claim, and publishing credentials so Cursor, Windsurf, and VSCodium users can install `ericslandry.contextarium`.
- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Requires explicit user approval per `AGENTS.md` before submitting live Copilot chat prompts.
- **Copilot app host `/clear` follow-up (`github/app#6367`):** External upstream fix in GitHub Copilot app `1.5.0` requiring live desktop verification.
- **Full-context screen recordings & final voice/licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app and VS Code (chat + canvas in context), finalize personal voice in `docs/INTENT.md`, and approve `docs/PROVENANCE.md` licensing notes.

---

## Ready for your review

- **A1 (CI & Actions v7):** Added `.github/workflows/ci.yml` (Node 24 + Python 3.12 on `ubuntu-latest` with `--test-concurrency=2` and Linux CI Chrome flags) and upgraded `publish-vscode.yml` to `checkout@v7`, `setup-node@v7`, and `upload-artifact@v7`. Verified green on `ubuntu-latest` (`run 46946217763`).
- **A2 (Remove `skills/contextarium`):** Relocated the canonical authoring guide from `skills/contextarium/SKILL.md` to `runtime/AUTHORING.md`, deleted `skills/contextarium/`, and updated loaders (`extension.mjs`, `vscode/controller.mjs`, `vscode/scripts/stage.mjs`), docs, and tests. Confirm `runtime/AUTHORING.md` is your preferred path.
- **A3 (VS Code active-editor context):** Added `collectActiveEditorContext` in `vscode/extension.cjs` and wired it into `buildChatCompositionPrompt` in `vscode/controller.mjs` (relative file path, language ID, active selection or 160-line/8 KB cursor-centered excerpt, and up to 12 error/warning diagnostics). Confirm excerpt caps and diagnostics inclusion.
- **A4 (VS Code live `/pr` watch):** Upgraded `@contextarium /pr` to default to live 15s background polling (`startPrWatch` / `stopPrWatch` / `prWatchStatus` in `vscode/controller.mjs`), added `@contextarium /pr status`, `@contextarium /pr stop`, `--once`, and a clickable VS Code status bar item (`contextarium.stopPrWatch`) that stops cleanly on `/clear` and dispose. Confirm 15s interval and status-bar text.
- **A5 (VS Code theme sync & walkthrough):** Added live SSE + `?theme=` support for `dark`, `light`, `high-contrast`, and `high-contrast-light` across `runtime/spatial.css`, `runtime/environment.mjs`, `runtime/spatial.mjs`, `vscode/controller.mjs`, and `vscode/extension.cjs`, plus a 3-step `contextarium.gettingStarted` walkthrough in `vscode/package.json`. Confirm Light/HC legibility and walkthrough wording in live VS Code.
- **A6 (Spatial quick jump `/` & `Ctrl+K`):** Added an accessible keyboard-filterable `#quick-jump` palette in `runtime/index.html`, `runtime/spatial.css`, and `runtime/spatial.mjs` (filters Overview, visible panels, and Story Beats; arrows + Enter fly with human camera precedence; works in live sessions and exported offline HTML). Confirm shortcut feel and overlay styling.
- **A7 (Multi-board named snapshots):** Added `runtime/boards.mjs` (`~/.contextarium/boards/<slug>.board.json`, `0600` permissions, traversal-safe slugs) wired into VS Code (`contextarium.saveBoard`, `contextarium.switchBoard`, `contextarium.deleteBoard`, `@contextarium /boards`) and the Copilot app extension (`manage_boards` action + `inspect_workspace.savedBoards`). Confirm `~/.contextarium/boards/` path and board naming UX.
- **A8 (Human curation pin/dismiss signals):** Added subtle hover/focus `Pin` and `×` buttons on each live panel reported passively via `presentation.pinnedIds` and `presentation.dismissedIds` (no browser-initiated workspace mutations; dismissed panels dim cleanly and are undoable; automatic background curation protects pinned panels in `runtime/coordinator.mjs`, and `runtime/AUTHORING.md` instructs composers to preserve pinned panels and prune dismissed ones). Confirm whether passive dismiss dimming + composer pruning is the behavior you prefer over immediate removal.
- **A9 (`docs/INTENT.md` draft & Quick Start docs):** Drafted `docs/INTENT.md` with `<!-- REVIEW -->` prompts for your personal origin story and non-goal sign-off, and expanded Quick Start + everyday workflow guides across `README.md`, `docs/COPILOT-PLUGIN.md`, and `vscode/README.md`. Confirm your voice in `docs/INTENT.md` and pair with full-context screen recordings later (Track B).
- **A10 (Provenance & WebView host boundary docs):** Created `docs/PROVENANCE.md` inventorying MIT license, *Who Holds the Loop* / Spatial Explainer lineage, bundled SIL OFL 1.1 fonts, optional non-vendored `edge-tts`, and zero runtime npm dependencies, and added an **Ambient WebView host boundaries** comparison table to `docs/ARCHITECTURE.md`. Confirm final licensing sign-off before wider redistribution (Track B).

---

## Autonomous checkpoint status

- **State:** Track A complete (`A1`–`A10` all done; Track B parked for user)
- **Last completed task:** `A10`
- **Next task:** None (all Track A items complete; review **Ready for your review** before cutting `v0.5.34+` or starting Track B)
- **Last verified commit:** Pending final A10 commit
- **Active 5h recovery timer:** Cancelled on completion

---

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
