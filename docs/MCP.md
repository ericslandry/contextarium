# Contextarium for Cursor, Windsurf & VSCodium (Open VSX + MCP)

Pair the Open VSX Canvas extension with Contextarium's zero-dependency stdio MCP server inside **Cursor**, **Windsurf**, and **VSCodium**.

> **Using Antigravity?** Follow the dedicated [Antigravity Guide](ANTIGRAVITY.md) for one-click MCP and `/cx*` skill setup.
> **Using terminal-only CLI agents?** See the [CLI Guide](CLI.md).

## Step 1: Explore with zero AI

1. Install **[Contextarium Canvas](https://open-vsx.org/extension/ericslandry/contextarium)** (`ericslandry.contextarium`) from the Open VSX Registry in your IDE's Extensions panel (or explore the [live browser examples](examples/) directly with no install).
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** (or **`Contextarium: Open Canvas`** and click **Load example canvas**).
3. Pan by dragging, zoom with the scroll wheel or `+`/`-`, press `/` or `Ctrl+K` (`Cmd+K`) to quick-jump, and click **`▶`** to play through Story Beats.

## Step 2: Run your first prompt

1. **Enable the loopback bridge** so your IDE's MCP client streams panels straight into your open Contextarium tab (the bridge is off by default):
   - Run **`Contextarium: Open Canvas`**, then run **`Contextarium: Toggle Loopback Bridge`** in the Command Palette (or set `contextarium.autoEnableBridge` to `true` in Settings so it activates automatically whenever the canvas opens).
   - *(If you forget to turn the bridge on, MCP calls fall back to launching a separate `127.0.0.1` browser window instead of updating your IDE tab.)*
2. **Add Contextarium to your IDE's MCP configuration:**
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
3. **Ask your assistant to draw your first board** in chat:
   > *"Use Contextarium to map how OAuth PKCE works as a 4-stop Story Beat walkthrough."*

## Step 3: Go further

Your MCP client gets these 6 tools from `contextarium`:

| Tool | What it does |
| :--- | :--- |
| `inspect_workspace` | Reads current panels, Story Beats, links, camera state, render diagnostics, bridge `capabilities`, saved named boards, and `runtime/AUTHORING.md`. |
| `commit_workspace` | Creates, updates, or removes HTML/CSS/SVG/JS panels, Story Beats, branching choices, and curved spatial links in place, with partial merges and optional `status` HUD updates. |
| `control_canvas` | Focuses a panel, zooms to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `capture_canvas` | Captures an isolated headless PNG/JPEG screenshot of the overview or a named panel (never steals the live camera) for visual verification. |
| `manage_boards` | Lists, saves, loads, or deletes named board snapshots under `~/.contextarium/boards/` with zero AI calls. |
| `sync_pr` | Syncs the current branch's GitHub PR (or a target PR number/URL) via `gh` with zero AI calls. |

- Ready for live PR watching, persistent `.bridge.json` CLI watchers, named boards, keyboard shortcuts, and neural-narrated HTML export (`runtime/narrate.py`)? See [Advanced Features](ADVANCED.md).
- Want more sample boards to explore or import? Visit the [Examples Gallery](examples/).

## Security & Trust Model

- All traffic stays on `127.0.0.1` with strict `Host` (`421`) and `Origin` (`403`) checks.
- The IDE loopback bridge is off by default and requires a per-session 256-bit bearer token stored with owner-only permissions (`0600`).
- Rendered canvas panels never receive IDE APIs, agent credentials, or native command dispatch.
