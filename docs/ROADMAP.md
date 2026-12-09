# Contextarium roadmap

For shipped capabilities and current architecture, see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

## Phase 1: Reliability, Performance & Security

- **Observability:** Improve diagnostics and reporting via `/cx-feedback`.
- **Performance:** Verify background-process performance and resource usage across hosts.
- **Security:** Complete end-to-end security review across loopback bridge, Webview CSP, MCP server, and HTML exports.
- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Measure paired time-to-useful-visual and visual quality across fast models (requires explicit user approval before submitting live Copilot chat prompts).
- **Copilot app host `/clear` follow-up (`github/app#6367`):** Track the GitHub Copilot app `1.5.0` WebView reload blank-tab fix and verify in live desktop builds.
- **Renderer polish from hill-climb post-mortem (shipped in working tree):**
  - Fixed mouse-wheel zoom radial "lightspeed" dust streaks (`runtime/environment.mjs`): manual zoom/pan now renders calm dust dots; subtle pan streaks are restricted to smooth programmatic camera flights.
  - Fixed Story Beat `[` / `]` keyboard navigation focus trap (`runtime/spatial.mjs`): shortcuts continue working after clicking panel or toolbar buttons, suppressed only inside actual text-entry inputs.
  - Fixed long connector link pill clipping (`runtime/spatial.mjs`): labels wrap cleanly onto multiple `<tspan>` lines when wider than the corridor between panels, with wider perpendicular clearance offsets.

## Phase 2: Triage & Launch Polish

- **Triage with Jev:** Interactive review of vision, priorities, and next-milestone sequencing.
- **Full-context screen recordings & final licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app, VS Code, and Antigravity (chat + canvas in context), and complete licensing review in `docs/PROVENANCE.md`.
- **Tailor VS Marketplace vs. Open VSX listing copy (`vscode/README.md` / `.github/workflows/publish-vscode.yml`):** Official VS Code installs natively from Visual Studio Marketplace (not Open VSX), while Antigravity, Cursor, Windsurf, and VSCodium install natively from Open VSX (not Visual Studio Marketplace); today the shared `.vsix` README leads with Antigravity even on VS Marketplace. Options:
  - **Option A (single shared README):** Explicitly map IDE → registry at the top of `vscode/README.md` (VS Code → VS Marketplace; Antigravity/Cursor/Windsurf/VSCodium → Open VSX) and reorder Quick Start cleanly.
  - **Option B (tailored per-registry READMEs in CI):** Swap in a VS Code–focused README when packaging for VS Marketplace and an Open VSX/Antigravity–focused README when packaging for Open VSX in `.github/workflows/publish-vscode.yml`, each with a brief pointer to the other registry.

## First-Pass Authoring & Visual Craft

Improvements focused on helping agents produce compelling, genuinely spatial canvases on the first pass:

- **Expose `capture_canvas` over MCP:** Wire the existing headless visual capture (`runtime/capture.mjs`) into the MCP server (currently only exposed in `extension.mjs`, even though `runtime/AUTHORING.md` references it) so MCP-driven `/cx` sessions can visually inspect framing, contrast, overflow, and hierarchy before finishing.
- **Upgrade `/cx` skill & `runtime/AUTHORING.md` craft guidance:** Move beyond mechanics-only instructions so agents default to true spatial composition instead of uniform `scale: 1` cards with static tabs—encouraging borderless drafting terrain, real multiscale `scale` + `.ct-lod-stack` zoom depth, Story Beat `reveal`/`focusSelector` camera choreography, and using multiple connected canvas panels as the demo itself rather than miniature diagrams trapped inside one card.
- **Opt-in motion & visual primitives in the runtime:** Provide a small library of reduced-motion-safe CSS/JS helpers (e.g., animated signal pulses, stroke-draw reveals, scroll-clip fades, and synced timeline/stepper controls) so agents can build dynamic, tactile canvases with leaner markup.
- **Staged multi-panel authoring ergonomics over MCP:** Make multi-panel commits with rich inline SVG/CSS resilient to large tool-argument payloads (via clearer staged-commit guidance in `/cx` and/or lightweight patch/asset helpers) so agents aren't nudged toward bare-bones markup to keep payloads small.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
