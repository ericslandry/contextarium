# Contextarium roadmap

For shipped capabilities and current architecture, see [CHANGELOG.md](../CHANGELOG.md) and [docs/ARCHITECTURE.md](ARCHITECTURE.md).

## Phase 1: Navigation & Panel UX (Completed)

- [x] **Stable top-bar navigation (`Prev / Play / Next / Dropdown Picker`):** Move playback and beat navigation out of the shifting bottom bar into the top bar in fixed order (`Prev`, `Play`, `Next`, dropdown panel/beat picker) so clicking `Next` repeatedly never shifts button positions when description text length changes.
- [x] **Fix Story Beat start / include first panel in beats:** Always include panel #1 in Story Beats and stop playback from jumping straight from Overview to panel #2 (both in `runtime/spatial.mjs` and authored walkthrough guidelines).
- [x] **Fix or rethink panel hover `Pin` and `×` affordances:** Make `×` directly remove unpinned panels via an Origin-validated loopback endpoint (`POST /<rendererId>/remove`) and enforce `pinnedIds` across all hosts (`Workspace.commit`, GHCA, VS Code, MCP, `/api/commit`) with clear UI feedback (`Pin` → `Pinned`, `×` disabled when pinned).

## Phase 2: Spatial Craft (*Who Holds the Loop* feel)

- **Generous spatial spacing, non-grid layouts & legible link labels:** Spread panels further apart across the infinite canvas so link labels are never obscured by neighboring panels, and adapt spatial topology to the subject (linear rail, radial/circular loop, tree/DAG, or organic clusters) rather than defaulting to dense grids.
- **Cardless architectural drafting plates (`.ct-plate`):** Add a cardless primitive (corner registration marks + bottom-right mono title block on open terrain instead of heavy outer boxes) so every stop has a distinct silhouette even at full-map zoom.
- **Canvas atmosphere & flight physics:** Upgrade the backdrop and camera with an adaptive powers-of-4 drafting grid (`+` crosshairs), optional concentric orbital rings, velocity-streaked parallax dust, and logarithmic/scale-weighted camera flights.
- **Progressive within-panel reveals & sub-framing:** Support optional progressive element reveals and sub-region camera punches during Story Beat playback, while keeping Contextarium's strengths (live interactive widgets, discrete stop stepping, semantic zoom, and CYOA branching).

## Phase 3: Reliability, Performance & Security

- **Observability:** Improve diagnostics and reporting via `/cx-feedback`.
- **Performance:** Verify background-process performance and resource usage across hosts.
- **Security:** Complete end-to-end security review across loopback bridge, Webview CSP, MCP server, and HTML exports.
- **Live Copilot session validation & model benchmarks (`dev/background-model-benchmark.mjs`):** Measure paired time-to-useful-visual and visual quality across fast models (requires explicit user approval before submitting live Copilot chat prompts).
- **Copilot app host `/clear` follow-up (`github/app#6367`):** Track the GitHub Copilot app `1.5.0` WebView reload blank-tab fix and verify in live desktop builds.

## Phase 4: Triage & Launch Polish

- **Triage with Jev:** Interactive review of vision, priorities, and next-milestone sequencing.
- **Full-context screen recordings & final licensing sign-off:** Record side-by-side demos showing Contextarium inside the GitHub Copilot app, VS Code, and Antigravity (chat + canvas in context), and complete licensing review in `docs/PROVENANCE.md`.

## Deferred

Durable synchronization, remote hosting and authorization, multi-user collaboration, direct human visual editing, and canvas-initiated native operation dispatch remain deferred.
