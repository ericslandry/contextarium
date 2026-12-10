# Contextarium Canvas

[![Contextarium: A living planetarium for your AI sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/examples/about-contextarium.html)

**Contextarium Canvas** adds a zoomable spatial canvas beside your AI chat inside **Antigravity IDE**, **Cursor**, **Windsurf**, **VSCodium**, and other Open VSX–compatible IDEs. Instead of losing explanations, architecture maps, and live updates in linear chat scrollback, Contextarium keeps them arranged on a living board while *you* control the camera. Your board saves automatically per workspace.

> **Using official Visual Studio Code?** Install from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium).

Want to see how it moves first? Open a [live example in your browser](https://ericslandry.github.io/contextarium/docs/examples/).

## Step 1: Explore with zero AI

1. Install **Contextarium Canvas** (`ericslandry.contextarium`) from the [Open VSX Registry](https://open-vsx.org/extension/ericslandry/contextarium).
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** (or **`Contextarium: Open Canvas`** and click **Load example canvas**).
3. Pan by dragging, zoom with the scroll wheel or `+`/`-`, press `/` or `Ctrl+K` (`Cmd+K`) to quick-jump, and click **`▶`** to watch Story Beats.

## Step 2: Run your first prompt

### Option A: Antigravity IDE (one-click setup)

1. Run **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`** from the Command Palette.
   - Installs the bundled MCP server and `/cx*` skills into `~/.gemini/config/plugins/contextarium/` (shared across Antigravity IDE, App, and `agy` CLI) and turns on `contextarium.autoEnableBridge`.
2. Reload the Antigravity window if tools or `/cx*` skills do not appear immediately.
3. Run **`Contextarium: Open Canvas`** and type `/cx-brief how OAuth PKCE works` in chat.

### Option B: Cursor, Windsurf, or VSCodium (MCP)

1. Run **`Contextarium: Open Canvas`** and **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge` in Settings so your IDE tab receives MCP updates).
2. Add Contextarium to your IDE's MCP config:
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
3. Ask your assistant: *"Use Contextarium to map how OAuth PKCE works as a 4-stop Story Beat walkthrough."*

## Step 3: Go further

- **Antigravity details & `/cx*` skill list:** [Antigravity Guide](https://github.com/ericslandry/contextarium/blob/main/docs/ANTIGRAVITY.md)
- **Cursor, Windsurf & VSCodium MCP tool reference:** [Open VSX & MCP Guide](https://github.com/ericslandry/contextarium/blob/main/docs/MCP.md)
- **Power-user workflows** (live PR watching, persistent `.bridge.json` CLI watchers, named boards, keyboard shortcuts, and neural-narrated HTML export): [Advanced Features](https://github.com/ericslandry/contextarium/blob/main/docs/ADVANCED.md)

### Commands

- **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`**: One-click setup for Antigravity IDE, App, and `agy` CLI.
- **`Contextarium: Open Canvas`**: Open the workspace canvas in your active editor group (automatically restores your saved board for this workspace, and lets you drag or split the tab anywhere you like).
- **`Contextarium: Open Example Canvas`**: Load the interactive self-explainer workspace (`about-contextarium.json`).
- **`Contextarium: Toggle Loopback Bridge`**: Enable or disable the opt-in loopback `/api` bridge (`~/.contextarium/active-bridge.json`) so local MCP servers and CLI watchers can drive your open Contextarium tab.
- **`Contextarium: Save Named Board`** / **`Contextarium: Switch Named Board`** / **`Contextarium: Delete Named Board`**: Manage persistent named boards under `~/.contextarium/boards/`.
- **`Contextarium: Clear Canvas`**: Clear all panels from the active workspace.
- **`Contextarium: Stop Live PR Watcher`**: Stop an active live PR polling session.

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` with a strict offline CSP (`connect-src 'self'`, no remote scripts or iframes) inside a script-free, `localResourceRoots: []` Webview `<iframe>` (`portMapping`) with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive IDE APIs, agent credentials, or native command dispatch.
- The external `/api/*` bridge is disabled by default, requires a per-session 256-bit bearer token (`0600` in `~/.contextarium/active-bridge.json`, never echoed in LLM tool outputs), and rejects browser `Origin` headers (`403`).
