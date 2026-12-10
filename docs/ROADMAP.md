# Contextarium roadmap

For shipped capabilities and recent releases, see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

## Phase 1: Reliability & Performance (Active)

- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Measure paired latency, visual craft, and token/AIU cost (`getRunDetail` + `usage.getMetrics`) across fast and hybrid models (requires explicit user approval before submitting live Copilot chat prompts).
- **Performance & observability:** Verify background-process CPU/memory usage across hosts and improve diagnostics/reporting via `/cx-feedback`.
- **Copilot app host `/clear` follow-up (`https://github.com/github/app/issues/6367`):** Track the GitHub Copilot app `1.5.0` WebView reload blank-tab fix and verify in live desktop builds.

## Phase 2: Onboarding

- **Live desktop cold-start QA pass:** Run a manual "fresh install → first canvas" walkthrough in live desktop installs of VS Code, Antigravity, Cursor/Windsurf/VSCodium, and the GitHub Copilot app, folding any real-world friction back into the matching surface guide.
- **Interim examples gallery boards (bridging `about-contextarium.html` → `one-canvas-every-ide.html`):**
  - **Ways to Ask Your Agent:** Show the four everyday board patterns in plain English (guided tour, interactive lab, side-by-side comparison, iterative update) alongside the prompts that create them.
  - **A Real Session, Turn by Turn:** Walk through one concrete multi-turn session (map overview → zoom into detail → compare options → pin decision and fade discarded path) showing chat scrollback vs. a living board in action.
  - **Live Boards with Zero AI:** Show deterministic, zero-token workflows (live GitHub PR watching, local `git diff` maps, recurring CLI streams) as a natural bridge into local streaming and multi-surface setups.
- **Revise `docs/examples/one-canvas-every-ide.html` (and `.json`):** Reframe around the user's Agent + Surface experience rather than registry/protocol plumbing (`HTTP + SSE`, `POST /presentation`, raw MCP tool lists), fix factual nuances (each host runs its own local `127.0.0.1` server using the shared engine; include Copilot CLI and Antigravity App; clarify Cursor/Windsurf bridge setup and Copilot app session vs. project persistence), reduce overlap with `about-contextarium.html`, and align visuals with the updated dark-planetarium `.ct-plate`/`.ct-panel` framing.

## Phase 3: Triage & Launch Polish

- **Full-context screen recordings & final licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app, VS Code, and Antigravity (chat + canvas in context), and complete licensing review in `docs/PROVENANCE.md`.

## Phase 4: Copy & Expectation Polish

- **Clarify explicit-request vs. automatic updates in `docs/examples/about-contextarium.json` (and re-narrate `.html`):** Tighten phrasing in Panels 2–4 and Beats 4–7 (e.g., *"Evolves as You Talk"*, *"As you keep talking, follow-up turns..."*, *"Background updates invite you politely..."*) so new users clearly expect explicit agent prompts/commands to update the canvas by default rather than passive background chat monitoring.
- **Clarify automatic mode defaults in docs:** Note in `docs/tools/copilot-app.md` that automatic mode (`smart` / `always` / `off`) defaults to `off`, and tighten *"automatic curation updates"* / *"automatic composer pruning"* wording in `docs/tools/copilot-app.md` and `docs/ADVANCED.md` so it accurately reflects composer updates across all hosts.

## Phase 5: Live PR & Workflow Rethinking

- **Rethink `/pr` UX and workflow integration:** Re-evaluate whether `/pr` should remain a standalone deterministic dashboard or evolve into a higher-value session companion — including adaptive file grouping (one unified Changed Files & Diffs panel for small PRs vs. multi-area clusters for large PRs), smoother entry/stop ergonomics, and tighter pairing with AI review/fix workflows (e.g., routing failing CI logs and inline review comments straight into chat actions).

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
