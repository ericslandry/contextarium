# Changelog

## 0.5.37

- Updated extension description, keywords, Getting Started walkthrough, and README for accuracy across both Visual Studio Code and Open VSX IDEs (Antigravity, Cursor, Windsurf, VSCodium) with stdio MCP setup steps.

## 0.5.36

- Added per-panel narration (`narration`) and explicit choose-your-own-adventure branching (`choices`) across the workspace runtime, MCP server, and standalone HTML exports, plus a hover **`▶ Listen`** button on narrated panels.
- Added a warm golden Play button highlight on narrated standalone HTML exports until the user's first interaction (respecting `prefers-reduced-motion`).
- Replaced the extension icon (`icon.png`) with the faceted glass Planetarium Dome emblem and rebranded the bundled Example Canvas (`about-contextarium.json`) for AI agents across IDEs.
- Switched Open VSX Registry publishing to pure OIDC Trusted Publishing with verified `ericslandry` namespace.

## 0.5.35

- Fixed Light Mode and High-Contrast chrome colors for the `⋯` menu, toolbar capsules, activity bar, and export dialog (no more dark-on-dark menu text).
- Forwarded Copilot Chat history (`chatContext.history`) and explicitly attached files/references (`request.references`) into `@contextarium` prompts so requests like `"show the above session"` work reliably.
- Preserved your custom editor group width and split layout across `@contextarium` updates instead of moving/re-revealing already-visible panels to `ViewColumn.Beside`.
- Handled unchanged revisions cleanly (and sanitized dangling beat/link/focus IDs) instead of throwing `"Workspace changed concurrently; inspect and retry."`.
- Added a confirmed **`Clear canvas…`** button directly inside the `⋯` canvas menu.
- Added **`Contextarium: Toggle Loopback Bridge`** (with clickable status-bar indicator) and the opt-in `contextarium.autoEnableBridge` setting so local MCP clients (Antigravity, Cursor, Windsurf, Claude Code, Codex) can attach automatically.

## 0.5.34

- Added automatic active-editor context (file path, language, selection or cursor-centered excerpt, and error/warning diagnostics) to `@contextarium` prompts.
- Upgraded `@contextarium /pr` to live 15s background polling with a clickable status-bar indicator (`Contextarium: Stop Live PR Watcher`, plus `@contextarium /pr status`, `stop`, and `--once`).
- Added live Light, Dark, and High Contrast VS Code theme syncing over SSE and a 3-step Getting Started walkthrough.
- Added `/` and `Ctrl+K` spatial quick-jump navigation, hover/focus panel `Pin` and `×` curation signals, and multi-board named snapshots (`@contextarium /boards` plus `Save`, `Switch`, and `Delete Named Board` commands).
- Relocated the bundled shared authoring guide to `runtime/AUTHORING.md`.

## 0.5.33

- Aligned the VS Code extension version with the Contextarium Copilot app plugin (`0.5.33`) so both clients share one unified version number and GitHub Release.

## 0.2.0

- Added the `@contextarium` Copilot Chat participant with `/brief`, `/lab`, `/compare`, `/pr`, `/bridge`, and `/clear` slash commands.
- Added automatic per-workspace board persistence via `workspaceState` so reopening VS Code restores your last canvas.

## 0.1.0

- Initial Visual Studio Marketplace release of Contextarium Canvas (`ericslandry.contextarium`).
- Added `Contextarium: Open Canvas`, `Contextarium: Open Example Canvas`, and `Contextarium: Clear Canvas` commands.
- Registered Copilot Chat Language Model Tools: `contextarium_inspect_workspace`, `contextarium_commit_workspace`, `contextarium_control_canvas`, and `contextarium_configure_bridge`.
- Served the full spatial HTML/CSS/SVG/JS renderer, Story Beats, semantic zoom, linked brushing, and offline playable HTML export inside a CSP-locked Webview with loopback `portMapping`.
