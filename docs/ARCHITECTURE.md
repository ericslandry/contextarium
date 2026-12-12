# Contextarium architecture

Contextarium is a native **GitHub Copilot Canvas** plugin (`contextarium@contextarium`) whose shared workspace engine and spatial renderer also run inside **Visual Studio Code** (`ericslandry.contextarium`), **Open VSX IDEs** (Antigravity, Grok Build / Cursor, Devin Desktop / Windsurf, VSCodium), and any **MCP-capable CLI agent**. The conversation drives understanding; the canvas holds durable spatial artifacts (architecture maps, guided walkthroughs, interactive labs, comparisons, and live external feeds) while the human keeps full control of the camera. The spatial canvas UX was inspired by Intuition Machine's [Who Holds the Loop](https://intuitionmachine.com/explainers/Who%20Holds%20the%20Loop/index.html).

## System overview

```mermaid
flowchart TB
    F["Chat session, /cx* skills & MCP clients"]
    E["Native extension & coordinator"]
    W["Dynamic Workflow composer"]
    B["Opt-in loopback /api bridge (push.mjs, CLI watchers)"]
    S["Session workspace authority"]
    R["Spatial browser renderer"]
    X["Playable HTML export + optional narrate.py"]

    F -->|"Completed root turns & explicit intent"| E
    E -->|"Current context + workspace snapshot"| W
    W -->|"Validated candidate revision"| E
    E -->|"Coherent commit"| S
    B -->|"Token-authenticated commits & controls"| S
    S -->|"Snapshots & live deltas (SSE)"| R
    R -->|"Presentation metadata (camera, follow, epoch)"| E
    S -->|"Self-contained export"| X
```

### Core components

| File | Responsibility |
| :--- | :--- |
| [extension.mjs](../plugins/contextarium/extensions/contextarium/extension.mjs) & [capture.mjs](../runtime/capture.mjs) | Registers the Copilot Canvas (`contextarium-experiment`), native actions (`inspect_workspace`, `request_visualization`, `control_canvas`, `capture_canvas`, `set_automatic_composition`, `configure_external_bridge`, background model controls), isolated headless screenshot capture, and the Dynamic Workflow composer. |
| [foreground.mjs](../runtime/foreground.mjs) | Observes completed root conversation turns while ignoring worker/replay/interleaved events. |
| [coordinator.mjs](../runtime/coordinator.mjs) | Runs at most one active background composition job, coalesces bursts, cancels superseded runs, handles two-stage `seed → enrich` fast first paint, and enforces `off` / `smart` / `always` automatic modes. |
| [workspace.mjs](../runtime/workspace.mjs) | Session-owned authoritative state (`compositions`, `beats`, `links`) with strict schema validation and generation/revision/freshness fencing. |
| [server.mjs](../runtime/server.mjs) | Loopback HTTP + SSE server serving the spatial renderer, JSON/HTML exports, and the opt-in token-gated `/api/*` bridge. |
| [spatial.mjs](../runtime/spatial.mjs) & [environment.mjs](../runtime/environment.mjs) | Browser-side spatial renderer: camera physics, arc flights, adaptive grid & parallax dust, `@scope` CSS mounting, `data-lod` semantic zoom, Story Beats, auto-routing clickable `links`, and offline playback. |
| [push.mjs](../runtime/push.mjs), [bridges.mjs](../runtime/bridges.mjs), [boards.mjs](../runtime/boards.mjs) & [graph-renderer.mjs](../runtime/graph-renderer.mjs) | Zero-dependency CLI for the opt-in loopback bridge (`inspect`, `commit`, `card`, `control`, `status`, `diff`, `pr`, `graph`, `bridge`, `export-html`), persistent `.bridge.json` manifest runner with auto-reconnect, local named board snapshots (`~/.contextarium/boards/`), declarative ontology encoding, persistent item-level diff cues, and built-in hybrid graph, table, and timeline renderers. |
| [export-html.mjs](../runtime/export-html.mjs) & [narrate.py](../runtime/narrate.py) | Single-file offline HTML export (inlining fonts, CSS, JS, and workspace data) plus optional OS-agnostic neural MP3 narration synced to Story Beats via `edge-tts`. |

## Core design invariants

1. **Separate workspace authority and browser presentation state:** The session-owned `Workspace` holds the canonical document (`compositions`, `beats`, `links`). The browser alone owns camera position, zoom, selection, auto-focus (`follow`), story playback, and navigation history.
2. **Three-part freshness fencing:** Every commit checks `(generation, revision, freshness)`: `generation` advances on import/reset, `revision` advances on each commit, and `freshness` advances on new conversation context. Stale or superseded background work is rejected cleanly rather than overwriting newer state.
3. **Human camera precedence:** Any manual pan, zoom, focus, or story interaction immediately takes camera control and turns `follow` off. Background updates still commit cleanly, but instead of stealing the camera they surface a clickable update invitation and a directional off-screen compass beacon.
4. **Stable composition IDs:** Updates modify existing panels in place by ID so geometry transitions smoothly and user orientation is preserved across turns.

## Rendering model

- **Shared-document HTML/CSS/SVG/JS & drafting plates:** Each composition is mounted as an independently positioned `<article>` inside `#world`, with integer `z` layering and CSS wrapped in `@scope (#surface-<id>)` for isolation. Cardless `.ct-plate` surfaces (`data-plate`, `.ct-plate-block`) render corner registration marks directly on the adaptive powers-of-4 `+` crosshair drafting backdrop (with toggleable concentric orbital rings and velocity-streaked parallax dust).
- **Lifecycle hygiene & linked brushing:** Panel scripts execute with `(root, lifecycle)` where `lifecycle` provides an `AbortSignal` (`signal`), `onCleanup(fn)`, `focus(id, { select })`, and a workspace-scoped event/selection bus (`emit`, `on`, `select`, `selection`) that works identically in live sessions and offline exported HTML. Removing or replacing a panel runs cleanup and unsubscribes bus listeners deterministically.
- **Semantic zoom (`data-lod`):** The renderer updates `data-lod="far|mid|near"` on each panel from its projected screen scale (with hysteresis), letting panels crossfade overview vs. detail via built-in `.ct-lod-stack` (`.ct-lod-far` / `.ct-lod-detail`) and semantic theme aliases (`--ct-bg`, `--ct-surface`, `--ct-fg`, `--ct-fg-muted`, `--ct-border`, `--ct-accent`, `.ct-panel`, `.ct-plate`).
- **Passive render diagnostics & human curation signals:** The renderer reports composition script errors, CSS errors, broken `data-focus` targets, overflow warnings, and hover/focus panel `pinnedIds` over the existing `/presentation` channel so `inspect_workspace`, `GET /api/workspace`, and all commit paths respect pinned panels, while the `×` button removes unpinned panels directly via `POST /remove` without adding any native host operation dispatch.
- **Host-aware first-run & 1-click example loading:** The renderer defaults to host-neutral UI copy and adapts empty-state and narration hints to the connected host (`copilot-app`, `vscode`, `antigravity`, `mcp`, `generic`), while `POST /load-example` loads the bundled `about-contextarium.json` self-explainer under the same `Origin`-checked boundary as `POST /import`.
- **Quick navigation & themes:** The renderer provides an accessible `/` and `Ctrl+K` quick-jump palette for filtering Overview, panels, and Story Beats, and supports live theme syncing (`dark`, `light`, `high-contrast`, `high-contrast-light`) via `?theme=` and SSE control messages.
- **Spatial links & portals:** Workspace `links: [{ from, to, label }]` render as auto-routing curved SVG connectors with collision-aware legible label pills (`.world-link-pill`) and endpoint dots; in-panel `[data-focus="<id>"]` attributes create declarative camera portals.
- **Guided Story Beats:** Workspace `beats: [{ id, caption, narration, choices, reveal, focusSelector, region }]` (also accepting `targetId` as an alias for `id`) drive `Prev / Next` stepping, cinematic `▶ Play` film mode, optional progressive `[data-reveal]` highlighting, sub-region camera punches, and optional synced `<audio>` or browser-speech narration in exported HTML files.
- **Authoring instructions:** [runtime/AUTHORING.md](../runtime/AUTHORING.md) is the single shared source of authoring instructions for both the background composer and foreground agents.

## Background model selection

The extension pre-warms the session's model catalog on Canvas open and prefers the newest available fast model in order (MAI Flash, Claude Haiku, Gemini Flash) with minimal/low reasoning effort (defaulting to `low` when a host returns an empty `supportedReasoningEfforts` list). On hosts or plans where `model.list` is empty or exposes no matching fast candidate (such as Copilot Free automatic routing), it caches that result and falls back automatically to inherited session routing, recording the fallback in `inspect_workspace`.

## Security & trust model

- **Loopback-only, offline CSP & browser-isolated:** `server.mjs` binds strictly to `127.0.0.1`, validates `Host` (`421`) to block DNS rebinding, validates `Origin` (`403`) on browser mutations, and serves the canvas with a strict offline `Content-Security-Policy` (`connect-src 'self'`, `img-src 'self' data: blob:`, no remote scripts/iframes) and `Referrer-Policy: no-referrer`. Exported standalone HTML files embed an equivalent offline CSP (`connect-src 'none'`) and `<meta name="referrer" content="no-referrer">`. The browser page receives no Copilot SDK client, session credentials, or native tool/shell dispatch path.
- **Opt-in external bridge (`/api/*`):** Disabled by default. When enabled, requires a per-session 256-bit bearer token verified with `timingSafeEqual`, atomically registers the window (`0600`, lock- and symlink-guarded) in `~/.contextarium/active-bridge.json` (version 2 multi-window registry mapping `${pid}:${sessionId}:${port}` entries with `workspacePath`, `host`, and dead-PID pruning so multiple VS Code or Copilot windows stay connected without overwriting each other and persistent watchers reconnect automatically without exposing raw tokens to LLM tool outputs), rejects any request carrying a browser `Origin` header (`403`), caps request bodies at 8 MB (`413`), and revokes only the closing window's token and registration immediately when disabled or closed. `push.mjs` refuses non-loopback URLs and HTTP redirects (`redirect: 'error'`), strictly validates PR arguments/targets, git refs, and GitHub `owner/repo` / SHA inputs before calling `git` or `gh`, and gives user-scoped bridges (`~/.contextarium/bridges/`) precedence over repo-scoped `.contextarium/bridges/*.bridge.json` manifests (which require explicit `--allow-repo-bridge` opt-in).
- **Isolated visual capture (`capture_canvas`):** On-demand headless screenshots are serialized to prevent unbounded browser launches, open the local canvas URL in a temporary browser profile with mutating routes (`/presentation`, `/import`, `/load-example`, `/remove`, `/demo`) blocked so visual verification never disturbs the user's live camera, workspace, or presentation state, and delete the temporary profile immediately after capture.
- **Trusted executable compositions:** AI-authored panels and explicitly confirmed JSON imports execute HTML/CSS/SVG/JS in the canvas document by design, under the host's permission model. Import prompts explicitly warn that workspace files contain executable content. Optional `runtime/narrate.py` synthesis sends beat narration/caption text to Microsoft Edge's cloud TTS service (`edge-tts`).

### Ambient WebView host boundaries

Both supported desktop hosts render the exact same loopback canvas while preserving strict separation between host authority and browser presentation:

| Boundary | GitHub Copilot app Canvas (`contextarium@contextarium`) | Visual Studio Code Webview (`ericslandry.contextarium`) |
| :--- | :--- | :--- |
| **Host process** | Copilot Desktop Node extension host (`plugins/contextarium/extensions/contextarium/extension.mjs`) | VS Code Extension Host (`vscode/extension.cjs` + `vscode/controller.mjs`) |
| **WebView transport** | Loads `http://127.0.0.1:<ephemeral-port>/<uuid>/` directly inside Copilot's Canvas WebView | Outer Webview shell sets `localResourceRoots: []`, embeds `http://127.0.0.1:<ephemeral-port>/<uuid>/` via `<iframe>` with explicit `portMapping` and script-free `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; frame-src http://127.0.0.1:<port>;` |
| **Host APIs exposed to rendered panels** | None (no Copilot SDK client, session credentials, or native action dispatch) | None (`acquireVsCodeApi()` is never called and no `postMessage` bridge exists; zero VS Code APIs or Copilot tokens reach panel scripts) |
| **Browser-to-host traffic** | Strictly `POST /presentation` (camera, diagnostics, `pinnedIds`), `POST /remove` (direct unpinned panel removal), user-confirmed `POST /import`, and `POST /load-example` | Strictly `POST /presentation`, `POST /remove`, user-confirmed `POST /import`, and `POST /load-example` |
| **Board persistence** | Host-side named board store (`~/.contextarium/boards/`, `0600`) via `manage_boards` | Automatic per-workspace `workspaceState` persistence plus host-side named boards (`~/.contextarium/boards/`, `0600`) |

See [docs/PROVENANCE.md](PROVENANCE.md) for asset attributions and licensing notes, and [SECURITY.md](../SECURITY.md) for vulnerability reporting.

## Testing & verification

Contextarium verifies its invariants, renderer behavior, documentation, and authoring quality across five layers:

- **Repository invariants ([AGENTS.md](../AGENTS.md)):** All routine tests use deterministic providers and fixtures; live Copilot chat prompts are never submitted without explicit user approval.
- **Deterministic Node & headless browser suite (`npm test`):** Runs `node dev/run-tests.mjs` (`node --test --test-concurrency=1` over `tests/*.test.mjs`) across Node 20 and Node 24 on Windows and Linux. Covers workspace fencing, coordinator coalescing, SSE transport, security boundaries, MCP tools, VS Code controller/extension contracts, and live headless Chromium/Edge rendering (`CONTEXTARIUM_BROWSER` overrides the browser binary path).
- **Fast static checks (`npm run check`):** Runs `tsc --noEmit` (`checkJs`) and linting over `runtime/`, `vscode/`, `plugins/`, `bin/`, `dev/`, and `tests/`.
- **Isolated screenshot verification (`capture_canvas` & [tests/visual-review.mjs](../tests/visual-review.mjs)):** Opens the canvas in a temporary headless browser profile with mutating routes (`/presentation`, `/import`, `/load-example`, `/remove`, `/demo`) blocked so visual inspections never disturb live camera or workspace state.
- **Documentation & example parity ([tests/docs-coherence.test.mjs](../tests/docs-coherence.test.mjs) & [dev/sync-examples.mjs](../dev/sync-examples.mjs)):** Verifies relative links, heading anchors, skill/command/MCP catalogs, host-isolated UI copy, and exact sync between `docs/examples/*.json`, standalone `.html` explainers, and embedded MP3 narration.
- **Model benchmark & hill-climb harness ([dev/hill-climb/](../dev/hill-climb/) & [dev/background-model-benchmark.mjs](../dev/background-model-benchmark.mjs)):** Evaluates composition latency, token/AIU cost, and visual quality across surfaces and models (`--preflight` runs zero prompts; `--live` requires explicit user approval and `--budget`).

```sh
npm run check
npm test
```
