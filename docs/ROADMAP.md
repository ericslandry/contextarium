# Contextarium Roadmap

What's planned next, in priority order. For what's already shipped (through `0.6.1`), see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

---

## Launch Polish & Manual Verification

*Goal: Finish the remaining human-gated launch polish, live app checks, and benchmark runs.*

- **Record side-by-side chat + canvas demos:**
  - Capture live side-by-side screen recordings in GitHub Copilot app, VS Code, and Antigravity and replace `docs/preview-canvas.gif` in [README.md](../README.md) (see `dev/prepare-demo-gif.mjs`).
- **Finish licensing sign-off:**
  - Review and complete maintainer Track B sign-off in [docs/PROVENANCE.md](PROVENANCE.md).
- **Verify upstream Copilot App `1.5.0` `/clear` fix:**
  - Confirm GitHub Copilot app `1.5.0` resolves the `/clear` blank-tab bug ([github/app#6367](https://github.com/github/app/issues/6367)) interactively in a live session.
- **Benchmark fast vs. hybrid models (`dev/background-model-benchmark.mjs --live`):**
  - Measure real-world latency, visual quality, and AIU/token cost across models in live Copilot sessions (only with explicit approval before sending live prompts).
- **Optional live desktop walkthroughs:**
  - Spot-check "fresh install -> first board" flows interactively on proprietary desktop builds (Grok Build / Cursor, Devin Desktop / Windsurf, GitHub Copilot app).

---

## Deferred (Not Planned Soon)

Cloud sync, remote hosting/auth, multi-user collaboration, direct drag-and-drop visual editing of panels, and letting canvas scripts trigger native host commands.
