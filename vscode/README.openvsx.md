# Contextarium Canvas

[![Contextarium: A living planetarium for your AI sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

**Contextarium Canvas** adds a zoomable spatial canvas beside your AI chat inside **Antigravity IDE**, **Cursor**, **Windsurf**, **VSCodium**, and other Open VSX–compatible IDEs. Instead of losing explanations, architecture maps, and live updates in linear chat scrollback, Contextarium keeps them arranged on a living board while *you* control the camera. Your board persists automatically per workspace.

> **Using official Visual Studio Code?** Install from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium).

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** (no install required: pan, zoom, click any panel, press `/` or `Ctrl+K` to quick-jump, or press `▶`).

## Quick Start

Install **Contextarium Canvas** (`ericslandry.contextarium`) from the [Open VSX Registry](https://open-vsx.org/extension/ericslandry/contextarium).

### In Antigravity IDE (one-click setup)

1. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`**.
   - Installs the bundled MCP server and `/cx*` skills into `~/.gemini/config/plugins/contextarium/` (shared across Antigravity IDE, App, and `agy` CLI) and turns on `contextarium.autoEnableBridge`.
2. Run **`Contextarium: Open Canvas`** (or **`Contextarium: Open Example Canvas`**) and try `/cx-brief how OAuth PKCE works` in chat.

### In Cursor, Windsurf, or VSCodium (via MCP)

1. Run **`Contextarium: Open Canvas`** and **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge` in Settings).
2. Register Contextarium's stdio MCP server (`npx -y contextarium`) in your IDE's MCP config (see [MCP Configuration](#mcp-configuration) below).
3. Pan and zoom freely anytime; manual navigation always wins over automatic camera focus.

## Everyday Workflows

- **Quick navigation & curation:** Press `/` or `Ctrl+K` (`Cmd+K`) to filter and fly to any panel or Story Beat. Hover any panel to **Pin** key landmarks or **Dismiss** (`×`) panels you want removed immediately.
- **Theme sync & named boards:** Contextarium adapts automatically to Light, Dark, and High Contrast IDE themes. Your current canvas persists per workspace automatically, and you can save or switch named boards across repos (`~/.contextarium/boards/`) via the Command Palette (`Contextarium: Save Named Board` / `Switch Named Board`) or `manage_boards` over MCP.
- **Per-panel & narrated HTML exports:** Export any board as a single self-contained playable HTML file from the `⋯` menu (silent or browser voice), or add synced neural MP3 voiceover with `runtime/narrate.py`.
- **Live PR watching (`0 AI`):** Run `/cx-pr` (or `sync_pr` over MCP) to stream commits, failing checks, inline comments, and diffs from your current branch's GitHub PR with zero AI calls.

## MCP Configuration

Point any MCP-capable IDE or CLI agent (**Cursor**, **Windsurf**, **VSCodium**, **Claude Code**, **Codex**, **Gemini CLI**, **`agy`**) at the zero-dependency `contextarium` npm package:

```json
{
  "mcpServers": {
    "contextarium": {
      "command": "npx",
      "args": ["-y", "contextarium"]
    }
  }
}
```

When your IDE canvas has its loopback bridge enabled (`contextarium.autoEnableBridge` or **`Contextarium: Toggle Loopback Bridge`**), MCP tool calls (`inspect_workspace`, `commit_workspace`, `control_canvas`, `capture_canvas`, `manage_boards`, `sync_pr`) stream live straight into your IDE tab. If no IDE bridge is open, the MCP server falls back automatically to a local `127.0.0.1` browser canvas.

## Commands

- **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`**: One-click setup installing the bundled MCP server and `/cx*` skills into `~/.gemini/config/plugins/contextarium/` and enabling `contextarium.autoEnableBridge` (shared across Antigravity IDE, App, and `agy` CLI).
- **`Contextarium: Open Canvas`**: Open the workspace canvas beside your editor or chat (automatically restores your saved board for this workspace).
- **`Contextarium: Open Example Canvas`**: Load the interactive self-explainer workspace (`about-contextarium.json`).
- **`Contextarium: Toggle Loopback Bridge`**: Enable or disable the opt-in loopback `/api` bridge (`~/.contextarium/active-bridge.json`) so local MCP servers and CLI watchers can drive your open Contextarium tab. Set `contextarium.autoEnableBridge` to `true` in Settings to enable it automatically whenever the canvas opens.
- **`Contextarium: Save Named Board` / `Switch Named Board` / `Delete Named Board`**: Manage persistent named boards under `~/.contextarium/boards/`.
- **`Contextarium: Clear Canvas`**: Clear all panels from the active workspace.
- **`Contextarium: Stop Live PR Watcher`**: Stop an active live PR polling session.

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` inside a CSP-locked Webview `<iframe>` (`portMapping`) with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive IDE APIs, agent credentials, or native command dispatch.
- The external `/api/*` bridge is disabled by default, requires a per-session 256-bit bearer token (`0600`), and rejects browser `Origin` headers (`403`).
