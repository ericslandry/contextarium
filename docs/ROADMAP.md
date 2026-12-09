# Contextarium roadmap

For shipped capabilities and recent releases (including `v0.5.42`–`v0.5.48` renderer fixes, non-blocking parallel authoring, craft primitives, Story Beat stepper sub-beats, Shared Story Contract, MCP `capture_canvas`, and per-registry VS Marketplace / Open VSX listings), see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

## Phase 1: Reliability, Performance & Security (Active)

- **Security:** Complete end-to-end security review across the loopback bridge, Webview CSP, MCP server, and standalone HTML exports.
- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Measure paired latency, visual craft, and token/AIU cost (`getRunDetail` + `usage.getMetrics`) across fast and hybrid models (requires explicit user approval before submitting live Copilot chat prompts).
- **Performance & observability:** Verify background-process CPU/memory usage across hosts and improve diagnostics/reporting via `/cx-feedback`.
- **Copilot app host `/clear` follow-up (`github/app#6367`):** Track the GitHub Copilot app `1.5.0` WebView reload blank-tab fix and verify in live desktop builds.

## Phase 2: Triage & Launch Polish

- **Full-context screen recordings & final licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app, VS Code, and Antigravity (chat + canvas in context), and complete licensing review in `docs/PROVENANCE.md`.
- **Triage with Jev:** Interactive review of vision, priorities, and next-milestone sequencing.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
