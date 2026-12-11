# Contextarium for Windsurf

Pair the Open VSX **Contextarium Canvas** extension with Contextarium's zero-dependency stdio MCP server inside **Windsurf**. Your spatial board stays mounted beside Cascade and saves automatically per workspace.

## Step 1: Explore with zero AI

1. Install **[Contextarium Canvas](https://open-vsx.org/extension/ericslandry/contextarium)** (`ericslandry.contextarium`) from the Extensions panel in Windsurf (or try the [live browser examples](../examples/) with no install).
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** (or **`Contextarium: Open Canvas`** and click **Load example canvas**).
3. Pan by dragging, zoom with the scroll wheel or `+`/`-`, press `/` or `Ctrl+K` (`Cmd+K`) to quick-jump, and click **`▶`** to play through Story Beats.

## Step 2: Connect Windsurf over MCP

1. **Enable the loopback bridge** so Windsurf's MCP server streams panels straight into your open Contextarium tab (the bridge is off by default):
   - Run **`Contextarium: Open Canvas`**, then run **`Contextarium: Toggle Loopback Bridge`** in the Command Palette.
   - To avoid toggling it each session, set `contextarium.autoEnableBridge` to `true` in Windsurf Settings.
   - *(If the bridge is off, MCP calls fall back to launching a separate `127.0.0.1` browser tab instead of updating your Windsurf tab. Multiple open IDE windows are tracked in `~/.contextarium/active-bridge.json` and matched by workspace path.)*
2. **Add Contextarium to `~/.codeium/windsurf/mcp_config.json`** (or open **Windsurf Settings → Cascade → MCP Servers → View raw config**):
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
   Refresh MCP servers in Cascade if the new tools do not appear right away.
3. **Run your first prompt** in Cascade:
   > *"Use Contextarium to map how OAuth PKCE works as a 4-stop Story Beat walkthrough."*

## Step 3: Go further

- **Command Palette shortcuts:** **`Contextarium: Save Named Board`**, **`Contextarium: Switch Named Board`**, **`Contextarium: Delete Named Board`**, **`Contextarium: Clear Canvas`**, and **`Contextarium: Toggle Loopback Bridge`**.
- **MCP tools reference:** See [MCP Reference](../MCP.md) for all 6 exposed tools (`inspect_workspace`, `commit_workspace`, `control_canvas`, `capture_canvas`, `manage_boards`, `sync_pr`).
- **Power-user workflows:** See [Advanced Features](../ADVANCED.md) for live PR watching, persistent `.bridge.json` CLI watchers, named boards (`~/.contextarium/boards/`), and offline or neural-narrated HTML export (`runtime/narrate.py`).

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` with a strict offline CSP (`connect-src 'self'`, no remote scripts or iframes) inside a script-free, `localResourceRoots: []` Webview `<iframe>` with exact `Host` (`421`) and `Origin` (`403`) checks.
- The loopback bridge is off by default, requires a per-session 256-bit bearer token (`0600` in `~/.contextarium/active-bridge.json`), and rejects browser `Origin` headers (`403`).
- Rendered panels never receive IDE APIs, agent credentials, or native command dispatch.
