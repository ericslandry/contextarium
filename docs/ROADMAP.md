# Contextarium roadmap

For shipped capabilities and recent releases (including `v0.5.42`–`v0.5.49` renderer fixes, non-blocking parallel authoring, craft primitives, Story Beat stepper sub-beats, Shared Story Contract, MCP `capture_canvas`, per-registry VS Marketplace / Open VSX listings, surface-isolated onboarding guides, host-aware first-run UX with 1-click example loading, split IDE walkthroughs, the `docs/examples/` gallery and neural-narrated explainers, and automated `tests/docs-coherence.test.mjs` guardrails), see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

## Phase 1: Reliability, Performance & Security (Active)

- **Security:** Complete end-to-end security review across the loopback bridge, Webview CSP, MCP server, and standalone HTML exports.
- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Measure paired latency, visual craft, and token/AIU cost (`getRunDetail` + `usage.getMetrics`) across fast and hybrid models (requires explicit user approval before submitting live Copilot chat prompts).
- **Performance & observability:** Verify background-process CPU/memory usage across hosts and improve diagnostics/reporting via `/cx-feedback`.
- **Copilot app host `/clear` follow-up (`github/app#6367`):** Track the GitHub Copilot app `1.5.0` WebView reload blank-tab fix and verify in live desktop builds.

## Phase 2: Onboarding

- **Live desktop cold-start QA pass:** Run a manual "fresh install → first canvas" walkthrough in live desktop installs of VS Code, Antigravity, Cursor/Windsurf/VSCodium, and the GitHub Copilot app, folding any real-world friction back into the matching surface guide.

## Phase 3: Triage & Launch Polish

- **Full-context screen recordings & final licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app, VS Code, and Antigravity (chat + canvas in context), and complete licensing review in `docs/PROVENANCE.md`.
- **Triage with Jev:** Interactive review of vision, priorities, and next-milestone sequencing.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
