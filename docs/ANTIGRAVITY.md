# Contextarium for Antigravity (IDE, App & `agy` CLI)

Pair **Antigravity** with Contextarium's spatial canvas so diagrams, comparisons, and interactive labs stay mounted beside chat while you keep full control of the camera.

## Step 1: Explore with zero AI

Before connecting any tools or running prompts, get a feel for the spatial canvas:

1. In **Antigravity IDE**, install **[Contextarium Canvas](https://open-vsx.org/extension/ericslandry/contextarium)** (`ericslandry.contextarium`) from the Open VSX Extensions panel (or browse the [live browser examples](examples/) directly with no install).
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** (or open **`Contextarium: Open Canvas`** and click **Load example canvas**).
3. Try navigating with zero AI:
   - Drag to pan, scroll or press `+`/`-` to zoom, and press `Home` to return to Overview.
   - Press `/` or `Ctrl+K` (`Cmd+K`) to filter and jump to any panel or Story Beat.
   - Click **`▶`** at the bottom to watch the narrated Story Beat walkthrough.

## Step 2: Run your first prompt

Run one-click setup to install Contextarium's MCP server and all 7 `/cx*` skills into `~/.gemini/config/plugins/contextarium/` (shared across **Antigravity IDE**, **Antigravity App**, and **`agy` CLI**):

- **In Antigravity IDE:**
  1. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`**. This also turns on `contextarium.autoEnableBridge` so MCP updates stream straight into your open IDE canvas tab.
  2. **Reload the Antigravity window** (or refresh MCP plugins) if `/cx*` skills or Contextarium tools do not appear right away on first install.
  3. Run **`Contextarium: Open Canvas`**, then type this in Antigravity chat:
     ```text
     /cx-brief how OAuth PKCE works
     ```
- **In Antigravity App or `agy` CLI (without the IDE extension):**
  1. Register the plugin from your terminal:
     ```sh
     npx -y contextarium setup-agy
     ```
  2. Verify with `agy plugin list` and `agy mcp list`, then run `/cx-brief how OAuth PKCE works` in chat (when no IDE canvas is open, Contextarium automatically opens a local `127.0.0.1` browser canvas and prints its URL).

*(To uninstall the CLI/App plugin later: run `agy plugin uninstall contextarium`.)*

## Step 3: Go further

Contextarium installs these 7 `/cx*` skills for Antigravity:

| Skill | Cost | What it does |
| :--- | :--- | :--- |
| **`/cx`** `<request>` | AI | Visualize, tidy, clear, steer the camera, or manage boards in plain English. |
| **`/cx-brief`** `<topic>` | AI | Build a 4–5 stop guided Story Beat walkthrough ready for `▶ Play`. |
| **`/cx-lab`** `<question>` | AI | Build an interactive simulation panel with live sliders and readouts. |
| **`/cx-compare`** `<A> vs <B>` | AI | Build a side-by-side spatial contrast with clickable links. |
| **`/cx-pr`** `[number\|url]` | **0 AI** | Sync a GitHub PR onto the canvas via `gh`. |
| **`/cx-boards`** `[list\|save\|load\|delete]` | **0 AI** | Manage named board snapshots under `~/.contextarium/boards/`. |
| **`/cx-narrate`** `[file.html]` | **0 AI** | Export the live canvas (or take an HTML file) and embed synced neural MP3 voice narration. |

- Ready for live PR watching, persistent `.bridge.json` CLI watchers, named boards, and narrated HTML exports? See [Advanced Features](ADVANCED.md).
- Want more sample boards to explore or import? Visit the [Examples Gallery](examples/).
