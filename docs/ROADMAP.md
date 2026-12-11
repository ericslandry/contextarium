# Contextarium Roadmap

What's planned next, in priority order. For what's already shipped, see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

---

## Phase 1: Reliability, Hygiene & Developer Safety Net (Implemented)

*Goal: Keep the repo clean, catch bugs on Windows and Linux before release, and fix multi-window edge cases.*

- [x] **Clean up repo clutter & show how we test:**
  - Deleted stale merged/QA remote branches and unused preview images/prototype (`dev/demo.mjs`), while preserving historical evidence on `docs/redesign-validation` and `release/contextarium-0.2.0`.
  - Documented self-testing practices (`AGENTS.md`, `capture_canvas`, doc parity tests, `dev/hill-climb/`) in [docs/ARCHITECTURE.md](ARCHITECTURE.md#testing--verification) linked from [README.md](../README.md#learn-more).
- [x] **Test on Windows + older Node in CI, with faster error checks:**
  - Added Node 20 RFC 6455 loopback fallback (`runtime/cdp-ws.mjs`) and removed `Promise.withResolvers()`.
  - Updated CI (`.github/workflows/ci.yml`) to a 2x2 matrix (`ubuntu-latest` + `windows-latest` × Node `20` + `24`) plus fast `check` job (`tsc --noEmit` + Biome lint via `npm run check`) and `--test-concurrency=1` parity in `package.json`.
- [x] **Support multiple IDE windows at once:**
  - Upgraded `~/.contextarium/active-bridge.json` (`runtime/bridges.mjs` v2) with per-window entries, workspace path + focus ranking, lock-safe atomic writes, symlink guards, dead-PID pruning, and fallback across unreachable windows.
- **Resource telemetry & upstream Copilot verification:**
  - [x] Added `collectRuntimeMetrics` (`runtime/server.mjs`), `dev/measure-resources.mjs`, and `/cx-feedback` diagnostic reporting.
  - [ ] **Manual check:** Confirm GitHub Copilot app `1.5.0` fixes the `/clear` blank-tab bug ([github/app#6367](https://github.com/github/app/issues/6367)) interactively in a live session.

---

## Phase 2: First-Time User Experience & Examples (Implemented)

*Goal: Make sure new users understand how Contextarium works on day one, with accurate wording and smooth stepping-stone examples.*

- [x] **Fix "automatic vs. explicit update" wording:**
  - Updated `docs/examples/about-contextarium.json` (and re-narrated `.html`), [Copilot App guide](tools/copilot-app.md), [Copilot CLI guide](tools/copilot-cli.md), and [Advanced Features](ADVANCED.md) to state clearly that explicit prompting is the default and automatic mode defaults to `off`.
- [x] **Audit setup & doc parity across all supported tools:**
  - Audited all 11 host guides (`docs/tools/*.md`) for explicit-prompt wording, multi-window bridge behavior, and doc/command parity.
  - *(Note: interactive walkthroughs on live proprietary desktop apps such as Cursor, Windsurf, and Copilot app remain optional manual smoke checks.)*
- [x] **Add 3 stepping-stone example boards** (plus neural MP3 narration and gallery links in [docs/examples/](examples/index.html)):
  1. **Ways to Ask Your Agent** (`ways-to-ask.html`)
  2. **A Real Session, Turn by Turn** (`real-session.html`)
  3. **Live Boards with Zero AI** (`zero-ai-live-boards.html`)
- [x] **Rewrite `docs/examples/one-canvas-every-ide.html` (and `.json`):**
  - Refocused on the user workflow across IDEs, desktop apps, and CLIs rather than internal HTTP plumbing, accurately noting per-host `127.0.0.1` servers, Copilot CLI, Antigravity App, and Cursor/Windsurf bridge persistence.

---

## Phase 3: Launch Polish & Benchmarks (Prepared — User-Gated Items Remaining)

*Goal: Show the finished product clearly in action and finish pre-launch checks.*

- **Record side-by-side chat + canvas demos:**
  - [x] Added `dev/prepare-demo-gif.mjs` (capture presets and ffmpeg palette helper for `docs/preview-canvas.gif`).
  - [ ] **Manual capture:** Record live side-by-side chat + canvas sessions in GitHub Copilot app, VS Code, and Antigravity, and replace `docs/preview-canvas.gif` in `README.md`.
- **Finish licensing review:**
  - [x] Documented dev tooling inventory in [docs/PROVENANCE.md](PROVENANCE.md).
  - [ ] **Maintainer sign-off:** Review and sign off Track B in [docs/PROVENANCE.md](PROVENANCE.md).
- **Benchmark fast vs. hybrid models (`dev/background-model-benchmark.mjs`):**
  - [x] Verified `--preflight` mode (0 live prompts) and harness unit tests.
  - [ ] **Opt-in live run:** Run `--live` only with explicit approval in a live Copilot session.

---

## Phase 4: Codebase Cleanup & Next-Gen `/pr` (Implemented)

*Goal: Make the codebase smaller per file, easier for both humans and AI agents to edit safely, and rethink how live PR boards fit into coding workflows.*

- [x] **Split up `runtime/spatial.mjs`:** Refactored the browser renderer into cohesive modules under `runtime/spatial/` (`manifest.mjs`, `state.mjs`, `host-copy.mjs`, `camera.mjs`, `links.mjs`, `panels.mjs`, `story.mjs`, `quick-jump.mjs`, `gestures.mjs`, `live.mjs`) with collision-free concatenation in `runtime/export-html.mjs` so zero-dependency HTML exports keep working cleanly.
- [x] **Upgrade `/pr` (Safe Review Companion) & extract inline templates:**
  - Extracted PR, Graph, Table, and Timeline HTML/CSS/JS templates from `runtime/push.mjs` and `runtime/graph-renderer.mjs` into `runtime/templates/` with `loadTemplate()`.
  - Added adaptive layout for small healthy PRs vs. larger/failing PRs, best-effort ANSI-stripped failed CI log tails via `gh`, browser-local *"Copy for chat"* prompts (`navigator.clipboard`, zero host dispatch), `Live` vs. `Snapshot` mode pill, structured `prContext` exposed via `inspect_workspace`, and `/cx-pr stop` ergonomics.
- [x] **Keep skills in sync & strengthen VS Code tests:**
  - Added `dev/skills-source/catalog.mjs` and `dev/sync-skills.mjs` (`--check` enforced in CI and `tests/docs-coherence.test.mjs`) to generate `skills/` and `.agents/skills/` without losing host-specific instructions.
  - Added real VS Code Extension Host integration tests (`@vscode/test-electron`) in `vscode/tests/integration/` (`npm --prefix vscode run test:integration` and `vscode-integration` CI job).

---

## Deferred (Not Planned Soon)

Cloud sync, remote hosting/auth, multi-user collaboration, direct drag-and-drop visual editing of panels, and letting canvas scripts trigger native host commands.
