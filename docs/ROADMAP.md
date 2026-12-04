# Contextarium roadmap

For shipped capabilities and current architecture, see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

## Next work

- improved observability (cx-feeback)
- verify performance (bgprocesses), 
- security
- **Triage with Jev:** Interactive review of vision, priorities, and next-milestone sequencing.
- **Full-context screen recordings & final licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app and VS Code (chat + canvas in context), and complete licensing review in `docs/PROVENANCE.md`.
- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Measure paired time-to-useful-visual and visual quality across fast models (requires explicit user approval before submitting live Copilot chat prompts).
- **Copilot app host `/clear` follow-up (`github/app#6367`):** Track the GitHub Copilot app `1.5.0` WebView reload blank-tab fix and verify in live desktop builds.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
