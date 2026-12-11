# Contextarium for Devin Desktop (formerly Windsurf)

Pair the Open VSX **Contextarium Canvas** extension with Contextarium's zero-dependency stdio MCP server inside **Devin Desktop** (formerly Windsurf; Cascade is now Devin Local), or connect from **Devin CLI** (`devin`). Your spatial board stays mounted beside chat and saves automatically per workspace.

## Step 1: Explore with zero AI

1. Install **[Contextarium Canvas](https://open-vsx.org/extension/ericslandry/contextarium)** (`ericslandry.contextarium`) from the Extensions panel in Devin Desktop (or try the [live browser examples](../examples/) with no install). *(Devin Desktop's built-in Extensions gallery mirrors Open VSX and can briefly lag new releases; you can also install `contextarium-openvsx.vsix` from GitHub Releases.)*
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** (or **`Contextarium: Open Canvas`** and click **Load example canvas**).
3. Pan by dragging, zoom with the scroll wheel or `+`/`-`, press `/` or `Ctrl+K` (`Cmd+K`) to quick-jump, and click **`▶`** to play through Story Beats.

## Step 2: Connect Devin Desktop over MCP

1. **Enable the loopback bridge** so Devin's MCP server streams panels straight into your open Contextarium tab (the bridge is off by default):
   - Run **`Contextarium: Open Canvas`**, then run **`Contextarium: Toggle Loopback Bridge`** in the Command Palette.
   - To avoid toggling it each session, set `contextarium.autoEnableBridge` to `true` in Settings.
   - *(If the bridge is off, MCP calls fall back to launching a separate `127.0.0.1` browser tab instead of updating your Devin Desktop tab. Multiple open IDE windows are tracked in `~/.contextarium/active-bridge.json` and matched by workspace path.)*
2. **Add Contextarium to your shared Devin MCP config** (`~/.config/devin/mcp_config.json` on macOS/Linux, `%APPDATA%\devin\mcp_config.json` on Windows; legacy Windsurf installs used `~/.codeium/windsurf/mcp_config.json`):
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
   *(On native Windows, use `"command": "npx.cmd"` for reliable stdio process spawning. Refresh MCP servers in Devin Local if the new tools do not appear right away.)*
3. **Run your first prompt** in Devin Local chat:
   > *"Use Contextarium to map how OAuth PKCE works as a 4-stop Story Beat walkthrough."*

## Devin CLI

Connect **Devin CLI (`devin`)** directly to Contextarium over MCP (shares user-scope MCP config with Devin Desktop):

```sh
# 1. Register the MCP server in user scope (on Windows, use npx.cmd instead of npx)
devin mcp add -s user contextarium -- npx -y contextarium

# 2. Optional: install the 7 /cx* skills into ~/.config/devin/skills/ (or use shared ~/.agents/skills/)
npx -y contextarium setup-skills devin
```

Verify registration with `devin mcp list`, then run `/cx-brief map this repository's entrypoints` in `devin`. When a Devin Desktop canvas has its loopback bridge enabled, `devin` streams straight into that IDE tab; otherwise it launches a local `127.0.0.1` browser canvas automatically.

## Step 3: Go further

- **Command Palette shortcuts:** **`Contextarium: Save Named Board`**, **`Contextarium: Switch Named Board`**, **`Contextarium: Delete Named Board`**, **`Contextarium: Clear Canvas`**, and **`Contextarium: Toggle Loopback Bridge`**.
- **MCP tools reference:** See [MCP Reference](../MCP.md) for all 6 exposed tools (`inspect_workspace`, `commit_workspace`, `control_canvas`, `capture_canvas`, `manage_boards`, `sync_pr`).
- **Power-user workflows:** See [Advanced Features](../ADVANCED.md) for live PR watching, persistent `.bridge.json` CLI watchers, named boards (`~/.contextarium/boards/`), and offline or neural-narrated HTML export (`runtime/narrate.py`).

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` with a strict offline CSP (`connect-src 'self'`, no remote scripts or iframes) inside a script-free, `localResourceRoots: []` Webview `<iframe>` with exact `Host` (`421`) and `Origin` (`403`) checks.
- The loopback bridge is off by default, requires a per-session 256-bit bearer token (`0600` in `~/.contextarium/active-bridge.json`), and rejects browser `Origin` headers (`403`).
- Rendered panels never receive IDE APIs, agent credentials, or native command dispatch.
