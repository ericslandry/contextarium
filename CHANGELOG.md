# Changelog

All notable changes to Contextarium (both the GitHub Copilot app plugin and the Visual Studio Code extension) are documented here. Each `v*` release automatically publishes its matching section to [GitHub Releases](https://github.com/ericslandry/contextarium/releases).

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
