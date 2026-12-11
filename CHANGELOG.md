# Changelog

All notable changes to Contextarium (both the GitHub Copilot app plugin and the Visual Studio Code extension) are documented here. Each `v*` release automatically publishes its matching section to [GitHub Releases](https://github.com/ericslandry/contextarium/releases).

## 0.6.1

- **Grok Build (formerly Cursor) & Devin Desktop / Devin CLI (formerly Windsurf) updates:** Updated dedicated tool guides (`docs/tools/cursor.md`, `docs/tools/windsurf.md`), `README.md`, `docs/MCP.md`, `docs/CLI.md`, Open VSX / VS Marketplace READMEs, walkthrough copy, `detectIdeHost` tests, and the narrated `one-canvas-every-ide` example.
- **New CLI skill targets (`bin/contextarium.mjs`):** Added `setup-skills grok` (`~/.grok/skills/`) and `setup-skills devin` (`~/.config/devin/skills/`) targets alongside `codex`, `claude`, `gemini`, and `all`.
- **CLI & host doc polish (`docs/tools/`, `docs/ROADMAP.md`):** Added user-scope `-s user` flags and native Windows `npx.cmd` notes to `claude-code.md` and `gemini-cli.md`, clarified Copilot App's bundled zero-AI skills and shared plugin updates in `copilot-app.md`, and trimmed completed items from `docs/ROADMAP.md`.

## 0.6.0

- **Modular spatial renderer & extracted templates (`runtime/spatial/`, `runtime/templates/`):** Split `runtime/spatial.mjs` into 9 cohesive modules (`state`, `host-copy`, `camera`, `links`, `panels`, `story`, `quick-jump`, `gestures`, `live`) while preserving single-file HTML export bundling, and moved inline PR, Graph, Table, and Timeline HTML/CSS/JS templates into `runtime/templates/`.
- **Safe Review Companion `/pr` (`runtime/push.mjs`, `runtime/mcp.mjs`, `vscode/controller.mjs`):** Added adaptive compact vs. full PR layouts, best-effort ANSI-stripped failed CI log tails via `gh`, browser-local **Copy for chat** prompts (zero host dispatch), `Live` vs. `Snapshot` mode pills, structured `prContext` in `inspect_workspace`, and `/cx-pr stop` ergonomics.
- **Session usage telemetry, opt-in budgets & cloud-TTS confirmation (`runtime/usage.mjs`):**
  - Added `sessionUsage` telemetry across Copilot App (`inspect_workspace` + `set_usage_budget`), VS Code (`contextarium.sessionTokenBudget`, `contextarium.showUsageInChat`, `inspectWorkspace`), and MCP (`commitCount` / `billingNote`), with unlimited caps by default.
  - Updated `/cx-narrate` skills (`skills/cx-narrate/SKILL.md`, `.agents/skills/cx-narrate/SKILL.md`) to disclose Microsoft Edge cloud TTS egress and ask for confirmation before running `runtime/narrate.py`, and added prominent AI token usage & cloud narration notes across `README.md`, `SECURITY.md`, `docs/ADVANCED.md`, and host guides.
- **Multi-window bridge registry v2 & Node 20 compatibility (`runtime/bridges.mjs`, `runtime/cdp-ws.mjs`):** Supported concurrent IDE bridge windows matched by workspace path or recency, added `--window` / `status --all` flags, added zero-dependency RFC 6455 loopback fallback for Node 20, configured Node + Browser `tsc --noEmit` & Biome checks (`npm run check`), and expanded CI to Windows + Linux across Node 20 and 24 plus real VS Code Extension Host integration tests (`@vscode/test-electron`).
- **Stepping-stone narrated examples & synced skills (`docs/examples/`, `dev/sync-skills.mjs`):** Added `ways-to-ask`, `real-session`, and `zero-ai-live-boards`, rewrote `one-canvas-every-ide` for end-user clarity, updated gallery progression, and added `dev/sync-skills.mjs --check` parity.

## 0.5.51

- **One-command CLI skills installer (`npx -y contextarium setup-skills`):** Added `setup-skills [codex|claude|gemini|all] [--dir <path>] [--uninstall]` in `bin/contextarium.mjs` so OpenAI Codex CLI (`~/.agents/skills/`), Claude Code (`~/.claude/skills/`), and Google Gemini CLI (`~/.agents/skills/`) can install or cleanly remove Contextarium's 7 bundled `cx*` skills without touching unrelated user skills.
- **Dedicated per-tool guides (`docs/tools/`) & leaner extension listings (`vscode/README.md`, `vscode/README.openvsx.md`):** Split overloaded CLI and IDE docs into focused single-tool guides (`vscode.md`, `antigravity.md`, `cursor.md`, `windsurf.md`, `vscodium.md`, `copilot-app.md`, `codex.md`, `claude-code.md`, `gemini-cli.md`, `copilot-cli.md`, `agy.md`), turned `docs/CLI.md` into a concise CLI index and `docs/MCP.md` into the shared MCP tool reference, and streamlined the VS Marketplace and Open VSX READMEs to link directly to each tool's guide.

## 0.5.50

- **End-to-end security hardening across loopback bridge, Webview CSP, MCP server, and standalone HTML exports:**
  - Enforced a strict offline `Content-Security-Policy` on the live canvas (`connect-src 'self'`, `img-src 'self' data: blob:`, no remote scripts/iframes) and standalone HTML exports (`connect-src 'none'`) plus `<meta name="referrer" content="no-referrer">`, and fixed `$`-pattern replacement callbacks in HTML title/heading updates.
  - Hardened the VS Code Webview shell with `localResourceRoots: []`, strict `127.0.0.1` origin validation, and a script-free outer CSP with zero `postMessage` relay.
  - Added strict allowlisted `parsePrCommandInput()` validation in `runtime/push.mjs` (used by MCP `sync_pr` and VS Code `@contextarium /pr`) to block CLI flag injection (`--url`, `--token`, `--cwd`), and validated MCP `cwd`.
  - Reversed `.bridge.json` lookup order so personal manifests (`~/.contextarium/bridges/`) always take precedence over repo-scoped `.contextarium/bridges/*.bridge.json`, requiring explicit `--allow-repo-bridge` opt-in for repo manifests.
  - Replaced `inspector.innerHTML` in `runtime/graph-renderer.mjs` with safe DOM API (`textContent`) construction.
  - Omitted raw bridge bearer tokens from LLM tool outputs (`contextarium_configure_bridge`, `configure_external_bridge`; relying on `~/.contextarium/active-bridge.json` auto-discovery), added a VS Code confirmation prompt when enabling the bridge via tool call, and automatically revoked auto-enabled bridges after `/pr --once` or `/pr stop`.
  - Serialized concurrent headless `capture_canvas` launches while blocking mutating canvas routes during capture, added `redirect: 'error'` on bridge `fetch()`, switched `active-bridge.json` writes to symlink-guarded atomic `0600` updates, added input/segment caps and a cloud TTS privacy notice to `runtime/narrate.py`, tightened `boards.mjs` path validation, and guarded `@scope` wrapping against unbalanced CSS braces.
- **Rebuilt introductory `about-contextarium` explainer & narrated sub-beat stepping (`docs/examples/about-contextarium.html`, `runtime/spatial.mjs`):** Replaced the introductory example with a 6-panel, 10-beat narrated plain-English walkthrough covering Agent + Surface, temporal evolution, camera control, zoom layers, and curation/sharing, and fixed narrated `▶ Play` mode to advance explicit `beat.step` panel steppers.
- **Polished deterministic `/pr` canvas layout (`runtime/push.mjs`):** Upgraded PR boards with `.ct-plate` header framing, `.ct-panel` checks/activity/file cards, generous terrain corridors, dynamic row packing, column-cascaded links, rotating `▸` diff chevrons, and tinted diff lines.
- **VS Code tab ergonomics & transparent icons (`vscode/extension.cjs`, `vscode/icon.png`, `docs/logo.svg`):** Opened new Contextarium tabs in `ViewColumn.Active` instead of forcing a split view, and updated `vscode/icon.png` and `docs/logo.svg` to transparent backgrounds.

## 0.5.49

- **More approachable marketplace & registry bylines (`vscode/package.json`, `vscode/README.md`, `vscode/README.openvsx.md`, `package.json`, `plugin.json`, `.github/plugin/marketplace.json`):** Updated extension, walkthrough, npm, and Copilot plugin descriptions to lead with approachable developer value (*"a zoomable spatial canvas beside your AI chat to keep your understanding from scrolling away"*) instead of implementation jargon, and trimmed completed items from `docs/ROADMAP.md`.

## 0.5.48

- **Tailored per-registry extension listings (`vscode/README.md`, `vscode/README.openvsx.md`, `.github/workflows/publish-vscode.yml`):** Packaged separate marketplace READMEs in CI—VS Code + GitHub Copilot Chat first for Visual Studio Marketplace (`contextarium.vsix`) and Antigravity / Cursor / Windsurf / VSCodium + MCP first for Open VSX (`contextarium-openvsx.vsix`), each with a concise cross-registry pointer.

## 0.5.47

- **Shared Story Contract for parallel panel authoring (`runtime/AUTHORING.md`, `.agents/skills/cx/SKILL.md`, `plugins/contextarium/extensions/contextarium/extension.mjs`):** Added a compact `storyContract` to parallel Art Director orchestration and authoring guidance so parallel panel workers share the exact same concrete entities, turn labels, and `data-ct-stepper` progression rather than inventing divergent scenarios across linked panels.
- **Lean incremental stepper craft guidance (`runtime/AUTHORING.md`, `.agents/skills/cx/SKILL.md`):** Directed stepper panels to reuse shared static frames with incremental `data-step-min` layers or compact HTML/SVG step cards instead of triplicating full SVG diagrams across steps, cutting panel authoring latency and output tokens.
- **Fix clickability hygiene false positive (`dev/hill-climb/collectors/canvas.mjs`):** Scoped the headless Edge button clickability check to `.composition-surface` so Contextarium's own hover-only `.surface-chrome` `Pin` and `×` buttons are no longer misreported as dead authored controls.

## 0.5.46

- **Fix `.ct-plate-block` button clickability trap (`runtime/spatial.css`):** Scoped the bottom-right `pointer-events: none` caption stamp rule strictly to `.ct-plate .ct-plate-block` and gave root `.ct-plate-block` elements full interactive plate styling so buttons inside panels using `.ct-plate-block` are never silently disabled.
- **Fix blank HTML `[data-step-show]` stepper scenes (`runtime/spatial.css`):** Collapsed inactive HTML `[data-step-show][data-step-state="future"]` elements with `display: none` so stacked step panels swap cleanly in place inside `overflow: hidden` viewports while preserving smooth `opacity: 0` crossfades for inline SVG `<g data-step-show>` layers.
- **Consistent panel framing guidance & automated clickability hygiene (`runtime/AUTHORING.md`, `dev/hill-climb/`):** Clarified consistent `.ct-plate` vs. `.ct-panel` framing across boards and added an automated headless Edge check in `dev/hill-climb/collectors/canvas.mjs` that fails hygiene if any visible button has `pointer-events: none` or a stepper phase clips/blanks out.

## 0.5.45

- **Story Beat stepper sub-beats (`runtime/spatial.mjs`, `runtime/workspace.mjs`, `runtime/mcp.mjs`):** Added optional `beat.step` support to activate a specific `data-ct-stepper` phase without re-flying the camera, plus automatic Play-mode sub-beat stepping—when `▶ Play` lands on a panel with a multi-button `data-ct-stepper`, Contextarium dwells on that panel while automatically clicking through each phase button before advancing to the next beat (cancelling cleanly on manual click or pause).
- **Widescreen layout & rich Step-1 craft guidance (`runtime/AUTHORING.md`):** Encoded Experiment 3 post-mortem lessons—prefer widescreen (~1.5:1–1.7:1) left-to-right spatial composition so Overview fills desktop screens cleanly, keep Step 1 of `data-ct-stepper` panels visually full and high-contrast, and highlight `.ct-signal-flow` animated dotted flow connectors.
- **Verified `gemini-3.5-flash-lite` pricing (`dev/hill-climb/pricing.mjs`):** Added Google Cloud Model Garden global standard rates ($0.30 input / $0.03 cache read / $2.50 output incl. reasoning per 1M tokens) so `flash_lite` hill-climb runs auto-price cleanly.

## 0.5.44

- **Non-blocking async & parallel composition across surfaces:** Moved VS Code `@contextarium` visual authoring onto a fire-and-forget extension-host queue (`contextarium.asyncComposition`, default `true`) with a clickable status-bar spinner (`contextarium.cancelComposition`), added hybrid Art Director → parallel fast worker orchestration (`strategy: "parallel"` / `mode: "hybrid"`) in the GitHub Copilot app plugin, added `POST /api/compose` (and `contextarium compose` CLI) on the opt-in loopback bridge, and updated Antigravity/MCP `/cx*` skills to delegate multi-panel builds off the foreground chat thread (`< 5s` blocked).
- **Opt-in runtime craft & motion primitives (`runtime/spatial.css`, `runtime/spatial.mjs`):** Added zero-override `.ct-btn` variants vs. quiet flat `.ct-meta`/`.ct-tag`/`.ct-dot` annotations, reduced-motion-safe `.ct-pulse`, `.ct-signal-flow`, `.ct-signal-dot`, and auto-measured `.ct-draw` SVG stroke reveals, plus declarative `data-ct-stepper` (zero JS) and `lifecycle.stepper()` synced panel steppers—all working identically in live sessions and standalone HTML exports.
- **`capture_canvas` over MCP & staged panel-by-panel commits (`runtime/mcp.mjs`, `runtime/server.mjs`):** Exposed `capture_canvas` (returning native MCP multimodal image + diagnostics via isolated headless capture) in both `ide-bridge` (`POST /api/capture`) and `local-browser` modes, and added server-side partial `merge` + `status` HUD updates on `commit_workspace` and `POST /api/commit`.
- **Upgraded craft guidance (`runtime/AUTHORING.md`, `/cx*` skills):** Encoded borderless `.ct-plate` terrain, wired-button vs. quiet-label separation, lean primitive usage, and pre-finish `capture_canvas` visual verification.

## 0.5.43

- **Auto-invoke arrow/function-wrapped panel scripts (`runtime/spatial.mjs`):** Panels whose `js` is authored as `(root, lifecycle) => { ... }` or `function(root, lifecycle) { ... }` now execute automatically instead of evaluating as an uninvoked expression that silently left buttons dead.
- **Neutral drafting labels & clearer JS guidance (`runtime/AUTHORING.md`):** Replaced literal `"PLATE 01 · ..."` examples with optional `"01 · Topic"` labels so canvases don't stamp `"PLATE"` onto non-architectural topics, and clarified that `js` runs as plain top-level statements.
- **Hill-climb harness & CI reliability (`dev/hill-climb/`, `dev/benchmark-browser.mjs`):** Added `-tiered-*` model pricing normalization (`price.md`), renamed `TTFT` to `First Token` (auto-hidden when unavailable), generalized multi-variant experiment finalization, and increased CI headless Chromium cold-start timeout to 45s.

## 0.5.42

- **Calm mouse-wheel zoom backdrop (`runtime/environment.mjs`):** Removed radial `zoomDelta` "lightspeed" parallax streaks during manual mouse-wheel zoom and dragging; dust stays calm during manual navigation while reserving subtle bounded streaks strictly for smooth programmatic camera flights.
- **Reliable `[` / `]` Story Beat keyboard navigation (`runtime/spatial.mjs`):** Fixed a focus trap where clicking a panel button or toolbar control disabled `[` and `]` Story Beat stepping; shortcuts now work anywhere outside actual text-entry inputs (`input`, `textarea`, `select`, `[contenteditable]`).
- **Multi-line connector link pills (`runtime/spatial.mjs`):** Long connector labels now wrap cleanly onto multiple `<tspan>` lines sized to the corridor width between panels, with wider perpendicular clearance offsets so labels stay legible instead of clipping behind adjacent panels.
- **Hill-climb experiment harness (`dev/hill-climb/`):** Added surface telemetry collectors (Antigravity `transcript.jsonl`, Copilot SDK workflow/usage normalizer, headless Edge visual & scope verifier), USD reference cost calculator, and labeled side-by-side `review.html` generator.

## 0.5.41

- **Stable top-bar navigation & Story Beat start (`Phase 1`):** Moved `Prev / Play / Next / Mute` into fixed `#beat-controls` positions in `#canvas-controls` immediately before the unified `#jump` dropdown (`Overview`, `Panels`, `Story Beats`), kept a compact 2-line bottom caption pill (`#story`), stopped `Play` from skipping Beat `0`, and ensured panel #1 is always included in Story Beats and `/cx-brief` guidelines.
- **Direct panel removal (`×`) & cross-host `Pin` (`Phase 1`):** Clicking `×` now removes unpinned panels immediately via Origin-validated `POST /<rendererId>/remove`, while `Pin` (`Pin` → `Pinned`, disabling `×`) is enforced uniformly in `Workspace.commit()` across GHCA, VS Code, MCP, and `/api/commit`.
- **Spatial Craft & drafting atmosphere (`Phase 2`):** Upgraded `runtime/environment.mjs` with an adaptive powers-of-4 `+` crosshair drafting backdrop, world-anchored toggleable concentric orbital rings (`#orbital-rings`), velocity-streaked parallax dust, and scale-weighted inverse-zoom camera flights.
- **Cardless plates, legible links & progressive beat reveals (`Phase 2`):** Added cardless `.ct-plate` architectural drafting plates (`data-plate`, `.ct-plate-block`), collision-aware clickable `.world-link-pill` labels, generous inter-panel spacing, and optional Story Beat `reveal` (`[data-reveal]`), `focusSelector`, and `region` sub-region camera punches.

## 0.5.40

- **Fix `npx` symlink/Windows entrypoint detection:** Replaced raw `import.meta.url === pathToFileURL(process.argv[1]).href` checks in `bin/contextarium.mjs`, `runtime/mcp.mjs`, and `runtime/push.mjs` with symlink- and Windows-case-safe `realpathSync` matching so `npx -y contextarium setup-agy` (and all CLI/MCP commands) execute reliably on Windows, macOS, and Linux.
- **Strict Antigravity plugin validation:** Added `"logo": "assets/logo.svg"` to generated Antigravity `plugin.json` manifests and moved internal extension/CLI tracking metadata to `.contextarium-managed.json` so `agy plugin validate --strict` passes with zero warnings.

## 0.5.39

- **One-command Antigravity CLI setup (`npx -y contextarium setup-agy`):** Bundled all 7 `/cx*` skills into the `contextarium` npm package and added `setup-agy`, which installs `~/.gemini/config/plugins/contextarium/` (MCP server + `/cx*` skills + Planetarium Dome logo) for `agy` CLI, Antigravity IDE, and Antigravity App in one command with zero repo clone.

## 0.5.38

- **One-click Antigravity setup (`Contextarium: Setup Antigravity (MCP & /cx* Skills)`):** The VS Code / Open VSX extension now bundles all 7 `/cx*` skills and `logo.svg` alongside `runtime/mcp.mjs`, installs a managed Antigravity plugin into `~/.gemini/config/plugins/contextarium/` (shared across Antigravity IDE, App, and `agy` CLI), enables `contextarium.autoEnableBridge`, and silently refreshes the bundled path on extension updates.
- **Zero-dependency `contextarium` npm package (`npx -y contextarium`):** Published the `contextarium` CLI & stdio MCP package to npm via OIDC Trusted Publishing so `agy`, Claude Code, Codex, Gemini CLI, Cursor, and Windsurf can connect with `npx -y contextarium` (plus `npx -y contextarium pr|diff|bridge|export-html`) with zero repo checkout.
- **Maintenance cleanup:** Consolidated to a single `CHANGELOG.md` (staged into `.vsix` automatically), added automatic `main` -> `copilot-plugin` branch mirroring, removed redundant docs/HTML duplicates, and expanded Python + Node test coverage.

## 0.5.37

- **Accurate Open VSX & VS Marketplace listing:** Updated `vscode/package.json` description, keywords, Getting Started walkthrough, and `vscode/README.md` so Open VSX IDEs (Antigravity, Cursor, Windsurf, VSCodium) and MCP workflows are documented alongside VS Code Copilot Chat.

## 0.5.36

- **Per-panel narration & choose-your-own-adventure branching:** Compositions and Story Beats now support optional `narration` and explicit `choices: [{ id, label }]`. Linear tours stay linear by default; when explicit choices are authored, playback pauses after narrating that panel, highlights target panels, in-panel `[data-focus]` triggers, and outgoing spatial links in gold, and opens a `CHOOSE NEXT` bar (`1`-`8` keys or click to fly to and narrate the chosen branch). `runtime/narrate.py` emits a `panels` audio map alongside `beats`, and individual narrated panels expose a hover **`▶ Listen`** button.
- **Narrated Play button highlight:** Narrated standalone HTML exports gently pulse the Play button (`▶`) and Story Beat bar in warm gold until the user's first interaction with the page (respecting `prefers-reduced-motion`).
- **Updated branding, icons & live explainer:** Replaced `vscode/icon.png` and `docs/logo.svg` with the faceted glass Planetarium Dome logo, updated `docs/social-preview.jpg` (`SPATIAL CANVAS FOR AI AGENTS`), rebranded `examples/about-contextarium.json` and `docs/explainer.html` with fresh synced neural voiceover, and streamlined `README.md` with dedicated platform guides (`vscode/README.md`, `docs/MCP.md`, `docs/CLI.md`, `docs/COPILOT-PLUGIN.md`).
- **Zero-secret Open VSX OIDC Trusted Publishing:** Verified `ericslandry` namespace on Open VSX and switched Open VSX publishing to pure OIDC (`ovsx publish --trusted-publishing`) alongside Visual Studio Marketplace OIDC.

## 0.5.35

- **Light & High-Contrast chrome fix:** Replaced remaining hardcoded dark colors on `.menu-panel`, `.capsule`, `#activity`, `.world-link`, and export dialogs with semantic `--ct-*` tokens so menus and controls stay crisp in Light Mode.
- **VS Code chat history, attached files & layout preservation:** `@contextarium` now forwards `chatContext.history` and attached `request.references` (so prompts like `"show the above session"` and attached files work reliably), replaces unrelated panels when switching topics (while protecting pinned panels), preserves your custom pane width instead of re-splitting on every update, and handles unchanged revisions cleanly without spurious concurrency errors.
- **Discoverable `Clear canvas…` in the `⋯` menu:** Added a confirmed `Clear canvas…` button inside the canvas menu alongside `@contextarium /clear`.
- **Cross-IDE MCP server (`runtime/mcp.mjs`) & bridge toggle:** Added a zero-dependency stdio MCP server (`inspect_workspace`, `commit_workspace`, `control_canvas`, `manage_boards`, `sync_pr`), a Command Palette **`Contextarium: Toggle Loopback Bridge`** command + opt-in `contextarium.autoEnableBridge` setting, and `.agents/skills/cx*` skills for Antigravity, Cursor, Windsurf, Claude Code, and Codex.
- **Copilot app plugin fixes:** Prevented duplicate Canvas tabs by exposing `canvasOpen` / `openInstanceIds` / `recommendedInstanceId` in `inspect_workspace` and reusing a stable `instanceId` across all `/cx*` skills; updated `/cx-narrate`, `runtime/narrate.py`, and `push.mjs export-html` to always report the full absolute output path.

## 0.5.34

- **Spatial quick jump (`/` and `Ctrl+K`):** Added an accessible, keyboard-filterable quick-jump palette for Overview, panels, and Story Beats across live sessions and offline HTML exports.
- **Multi-board named snapshots (`~/.contextarium/boards/`):** Added a local host-side named board store (`runtime/boards.mjs`) with save, list, switch, and delete support in both VS Code (`@contextarium /boards`, Command Palette commands) and the GitHub Copilot app (`manage_boards` action).
- **Human curation affordances (`Pin` & `×`):** Added hover/focus panel pin and dismiss buttons reported passively over `/presentation`; automatic background curation protects pinned panels and authors prune dismissed panels on the next revision.
- **VS Code editor context, live `/pr` watch & theme sync:** `@contextarium` now includes active file, selection/excerpt, and error/warning diagnostics; `@contextarium /pr` defaults to live 15s background polling with a clickable status-bar stop button (`--once`, `status`, `stop`); and Light, Dark, and High Contrast VS Code themes sync live over SSE alongside a new Getting Started walkthrough.
- **Authoring guide consolidation & docs:** Relocated the shared authoring guide from redundant `skills/contextarium/SKILL.md` to `runtime/AUTHORING.md`, added `docs/INTENT.md` and `docs/PROVENANCE.md`, documented ambient WebView host boundaries in `docs/ARCHITECTURE.md`, and added GitHub Actions CI (`ci.yml`) with `@v7` Node 24-native Actions.

## 0.5.33

- **Unified version (`0.5.33`):** Aligned the GitHub Copilot app plugin (`contextarium@contextarium`) and Visual Studio Code extension (`ericslandry.contextarium`) under one version number and unified `v*` GitHub Releases.
- **Visual Studio Code extension:** Published to Visual Studio Marketplace over OIDC Trusted Publishing with the `@contextarium` Copilot Chat participant (`/brief`, `/lab`, `/compare`, `/pr`, `/bridge`, `/clear`), 4 Language Model Tools, and per-workspace board persistence via `workspaceState`.
- **GitHub Copilot app plugin:** Focused `/cx*` skill family (`/cx`, `/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-bridge`, `/cx-narrate`, `/cx-feedback`), interactive HTML/CSS/SVG/JS panels with semantic zoom (`.ct-lod-stack`), linked brushing, Story Beats (`▶ Play`), offline playable HTML export, and synced neural MP3 narration.
- **Zero-AI live integrations:** Opt-in loopback bridge with persistent `.bridge.json` CLI watchers, live PR dashboards, and built-in graph/table/timeline renderers.
