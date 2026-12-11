# Contextarium for Grok Build (formerly Cursor)

Pair the Open VSX **Contextarium Canvas** extension with Contextarium's zero-dependency stdio MCP server inside **Grok Build** desktop (formerly Cursor), or connect directly from **Grok Build CLI** (`grok`, formerly `agent` / `cursor-agent`).

## Step 1: Explore with zero AI

1. Install **[Contextarium Canvas](https://open-vsx.org/extension/ericslandry/contextarium)** (`ericslandry.contextarium`) from the Extensions panel in Grok Build desktop (or try the [live browser examples](../examples/) with no install).
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** (or **`Contextarium: Open Canvas`** and click **Load example canvas**).
3. Pan by dragging, zoom with the scroll wheel or `+`/`-`, press `/` or `Ctrl+K` (`Cmd+K`) to quick-jump, and click **`▶`** to play through Story Beats.

## Step 2: Connect Grok Build Desktop over MCP

1. **Enable the loopback bridge** so Grok Build's MCP server streams panels straight into your open Contextarium tab (the bridge is off by default):
   - Run **`Contextarium: Open Canvas`**, then run **`Contextarium: Toggle Loopback Bridge`** in the Command Palette.
   - To avoid toggling it each session, set `contextarium.autoEnableBridge` to `true` in Settings.
   - *(If the bridge is off, MCP calls fall back to launching a separate `127.0.0.1` browser tab instead of updating your editor tab. Multiple open IDE windows are tracked in `~/.contextarium/active-bridge.json` and matched by workspace path.)*
2. **Add Contextarium to `~/.cursor/mcp.json`** (global) or `.cursor/mcp.json` (project-only), or register it in `~/.grok/config.toml` / **Settings → Tools & MCP**:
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
   *(On native Windows, use `"command": "npx.cmd"` for reliable stdio process spawning.)*
3. **Run your first prompt** in chat:
   > *"Use Contextarium to map how OAuth PKCE works as a 4-stop Story Beat walkthrough."*

## Grok Build CLI

xAI's unified Grok Build CLI installer (`irm https://x.ai/cli/unified/install.ps1 | iex` on Windows; `curl -fsSL https://x.ai/cli/unified/install.sh | bash` on macOS/Linux) installs **`grok`** and **`agent`** together into `~/.grok/bin/` (replacing legacy standalone `cursor-agent` installs; subsequent updates run with `grok update`).

```sh
# 1. Register the MCP server globally (on Windows, use npx.cmd instead of npx)
grok mcp add contextarium -- npx -y contextarium

# 2. Optional: install the 7 /cx* skills into ~/.grok/skills/ (or use shared ~/.agents/skills/)
npx -y contextarium setup-skills grok
```

Verify registration with `grok mcp list` (and `grok mcp doctor`), then run `/cx-brief map this repository's entrypoints` in `grok`. If a Grok Build desktop canvas has its loopback bridge enabled, `grok` streams straight into that IDE tab; otherwise it launches a local `127.0.0.1` browser canvas automatically.

## Step 3: Go further

- **Command Palette shortcuts:** **`Contextarium: Save Named Board`**, **`Contextarium: Switch Named Board`**, **`Contextarium: Delete Named Board`**, **`Contextarium: Clear Canvas`**, and **`Contextarium: Toggle Loopback Bridge`**.
- **MCP tools reference:** See [MCP Reference](../MCP.md) for all 6 exposed tools (`inspect_workspace`, `commit_workspace`, `control_canvas`, `capture_canvas`, `manage_boards`, `sync_pr`).
- **Power-user workflows:** See [Advanced Features](../ADVANCED.md) for live PR watching, persistent `.bridge.json` CLI watchers, named boards (`~/.contextarium/boards/`), and offline or neural-narrated HTML export (`runtime/narrate.py`).

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` with a strict offline CSP (`connect-src 'self'`, no remote scripts or iframes) inside a script-free, `localResourceRoots: []` Webview `<iframe>` with exact `Host` (`421`) and `Origin` (`403`) checks.
- The loopback bridge is off by default, requires a per-session 256-bit bearer token (`0600` in `~/.contextarium/active-bridge.json`), and rejects browser `Origin` headers (`403`).
- Rendered panels never receive IDE APIs, agent credentials, or native command dispatch.
