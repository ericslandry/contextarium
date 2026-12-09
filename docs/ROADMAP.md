# Contextarium roadmap

For shipped capabilities and recent releases (including `v0.5.42`–`v0.5.44` renderer fixes, non-blocking authoring, craft primitives, and MCP `capture_canvas`), see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

## Phase 1: Non-Blocking Authoring & First-Pass Visual Craft (Shipped in v0.5.44)

Keep chat responsive (`< 5s` blocked) without sacrificing frontier-model visual craft, validated via the `dev/hill-climb/` harness:

- [x] **Async & parallel composition across surfaces:** Move multi-panel visual authoring off the foreground chat thread while preserving visual quality—shipping background subagent / Smart Art Director → parallel fast panel authoring in `/cx` (Antigravity & MCP hosts), a fire-and-forget extension-host queue for VS Code `@contextarium`, explicit async tuning in the Copilot App, and an optional `/api/compose` loopback bridge endpoint for thin MCP clients.
- [x] **Opt-in runtime craft & motion primitives (`runtime/spatial.css`, `runtime/spatial.mjs`):** Ship a compact library of reduced-motion-safe helpers (animated signal pulses, stroke-draw reveals, synced turn/timeline steppers, and clear clickable button vs. quiet metadata styles) so panels require far less boilerplate markup and render faster with stronger visual cohesion.
- [x] **Upgrade `/cx` skill & `runtime/AUTHORING.md` craft guidance:** Encode proven hill-climb craft standards—borderless airy drafting terrain, real multiscale `scale` + `.ct-lod-stack` zoom depth, strict separation between wired `<button>` controls and quiet non-clickable labels, concise visual panels over PowerPoint bullet walls, and Story Beat `reveal`/`focusSelector` choreography.
- [x] **Expose `capture_canvas` over MCP & ergonomic staged commits:** Wire `runtime/capture.mjs` into `runtime/mcp.mjs` (currently only exposed in `extension.mjs`) so MCP-driven `/cx` sessions can visually inspect framing, contrast, overflow, and hierarchy before finishing, and streamline incremental panel-by-panel commits for rich inline SVG/CSS payloads.
- [ ] **Hill-climb validation (Experiment #3+):** Run follow-up benchmarks in `dev/hill-climb/` against `v0.5.44` to verify `< 5s` Chat Blocked, `< 60s` Tail Latency, and first-pass visual craft.

## Phase 2: Reliability, Performance & Security (Active)

- **Security:** Complete end-to-end security review across the loopback bridge, Webview CSP, MCP server, and standalone HTML exports.
- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Measure paired latency, visual craft, and token/AIU cost (`getRunDetail` + `usage.getMetrics`) across fast and hybrid models (requires explicit user approval before submitting live Copilot chat prompts).
- **Performance & observability:** Verify background-process CPU/memory usage across hosts and improve diagnostics/reporting via `/cx-feedback`.
- **Copilot app host `/clear` follow-up (`github/app#6367`):** Track the GitHub Copilot app `1.5.0` WebView reload blank-tab fix and verify in live desktop builds.

## Phase 3: Triage & Launch Polish

- **Tailor VS Marketplace vs. Open VSX listing copy (`vscode/README.md` / `.github/workflows/publish-vscode.yml`):** Official VS Code installs natively from Visual Studio Marketplace (not Open VSX), while Antigravity, Cursor, Windsurf, and VSCodium install natively from Open VSX (not Visual Studio Marketplace); today the shared `.vsix` README leads with Antigravity even on VS Marketplace. Options:
  - **Option A (single shared README):** Explicitly map IDE → registry at the top of `vscode/README.md` (VS Code → VS Marketplace; Antigravity/Cursor/Windsurf/VSCodium → Open VSX) and reorder Quick Start cleanly.
  - **Option B (tailored per-registry READMEs in CI):** Swap in a VS Code–focused README when packaging for VS Marketplace and an Open VSX/Antigravity–focused README when packaging for Open VSX in `.github/workflows/publish-vscode.yml`, each with a brief pointer to the other registry.
- **Full-context screen recordings & final licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app, VS Code, and Antigravity (chat + canvas in context), and complete licensing review in `docs/PROVENANCE.md`.
- **Triage with Jev:** Interactive review of vision, priorities, and next-milestone sequencing.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
