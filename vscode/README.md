# Contextarium Canvas

[![Contextarium: A living planetarium for your AI sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

**Contextarium Canvas** adds a zoomable HTML/CSS/SVG/JS spatial canvas inside **VS Code**, **Antigravity**, **Cursor**, **Windsurf**, and **VSCodium**. Instead of losing explanations, explorations, and live updates in linear chat scrollback, Contextarium keeps them arranged on a living board while *you* control the camera. Your board persists automatically per workspace.

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** (no install required: pan, zoom, click any panel, press `/` or `Ctrl+K` to quick-jump, or press `▶`).

## Quick Start

Install **Contextarium Canvas** (`ericslandry.contextarium`) from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium) or the [Open VSX Registry](https://open-vsx.org/extension/ericslandry/contextarium).

### In Antigravity IDE (one-click setup)

1. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`**.
   - Installs the bundled MCP server and `/cx*` skills into `~/.gemini/config/plugins/contextarium/` (shared across Antigravity IDE, App, and `agy` CLI) and turns on `contextarium.autoEnableBridge`.
2. Run **`Contextarium: Open Canvas`** (or **`Contextarium: Open Example Canvas`**) and try `/cx-brief how OAuth PKCE works` in chat.

### In Cursor, Windsurf, or VSCodium (via MCP)

1. Run **`Contextarium: Open Canvas`** and **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge` in Settings).
2. Register Contextarium's stdio MCP server (`npx -y contextarium`) in your IDE (see the [MCP section](#use-via-mcp-cursor-windsurf-claude-code-codex-agy) below).

### In VS Code (with GitHub Copilot Chat)

1. Open **Copilot Chat** and run any `@contextarium` command:
   ```text
   @contextarium /brief how OAuth PKCE works
   ```
2. Or use natural language in Copilot Chat Agent Mode via the four registered Language Model Tools.
3. Pan and zoom freely anytime; manual navigation always wins over automatic camera focus.

## Everyday Workflows

- **Quick navigation & curation:** Press `/` or `Ctrl+K` (`Cmd+K`) to filter and fly to any panel or Story Beat. Hover any panel to **Pin** key landmarks or **Dismiss** (`×`) panels you want pruned on the next revision.
- **Theme sync & named boards:** Contextarium adapts automatically to Light, Dark, and High Contrast IDE themes. Your current canvas persists per workspace automatically, and you can save or switch named boards across repos (`~/.contextarium/boards/`) via the Command Palette (`Contextarium: Save Named Board` / `Switch Named Board`) or `@contextarium /boards`.
- **Per-panel & narrated HTML exports:** Export any board as a single self-contained playable HTML file from the `⋯` menu (silent or browser voice), or add synced neural MP3 voiceover with `runtime/narrate.py`.
- **Active-editor & chat awareness (VS Code Copilot Chat):** `@contextarium` automatically includes your active file path, selection or excerpt, diagnostics, recent chat history, and attached references.
- **Live PR watching (`0 AI`):** Run `@contextarium /pr` in VS Code (or `sync_pr` over MCP) to stream commits, failing checks, inline comments, and diffs with zero AI calls.

## Commands

- **`Contextarium: Open Canvas`**: Open the workspace canvas beside your editor or chat (automatically restores your saved board for this workspace).
- **`Contextarium: Open Example Canvas`**: Load the interactive self-explainer workspace (`about-contextarium.json`).
- **`Contextarium: Clear Canvas`**: Clear all panels from the active workspace.
- **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`**: One-click setup installing the bundled MCP server and `/cx*` skills into `~/.gemini/config/plugins/contextarium/` and enabling `contextarium.autoEnableBridge` (shared across Antigravity IDE, App, and `agy` CLI).
- **`Contextarium: Toggle Loopback Bridge`**: Enable or disable the opt-in loopback `/api` bridge (`~/.contextarium/active-bridge.json`) so local MCP servers (Antigravity, Cursor, Windsurf, Claude Code, Codex, Gemini CLI) and CLI watchers can drive your open Contextarium tab. Set `contextarium.autoEnableBridge` to `true` in Settings to enable it automatically whenever the canvas opens.
- **`Contextarium: Save Named Board` / `Switch Named Board` / `Delete Named Board`**: Manage persistent named boards under `~/.contextarium/boards/`.
- **`Contextarium: Stop Live PR Watcher`**: Stop an active `@contextarium /pr` live polling session.

## Use via MCP (Cursor, Windsurf, Claude Code, Codex, agy)

Point any MCP-capable client at the zero-dependency `contextarium` npm package:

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

When your IDE canvas has its loopback bridge enabled, MCP calls (`inspect_workspace`, `commit_workspace`, `control_canvas`, `manage_boards`, `sync_pr`) stream live straight into your IDE tab. If no IDE bridge is open, the MCP server falls back automatically to a local `127.0.0.1` browser canvas.

## VS Code Copilot Chat (`@contextarium`)

When GitHub Copilot Chat is installed in VS Code, Contextarium also registers the `@contextarium` chat participant and four Agent Mode Language Model Tools:

| Command | Cost | What it does |
| :--- | :--- | :--- |
| **`@contextarium`** `<request>` | Copilot model | Compose, explain, or revise the spatial canvas in plain English. |
| **`@contextarium /brief`** `<topic>` | Copilot model | Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play`. |
| **`@contextarium /lab`** `<question>` | Copilot model | Build an interactive simulation panel with live sliders, controls, and readouts. |
| **`@contextarium /compare`** `<A> vs <B>` | Copilot model | Build a side-by-side spatial contrast with clickable links. |
| **`@contextarium /pr`** `[number\|url\|--once\|status\|stop]` | **0 AI** | Watch the current branch's GitHub PR (or target PR) live via `gh` with a status-bar toggle, or pass `--once` for a one-shot sync. |
| **`@contextarium /bridge`** `[on\|off\|status]` | **0 AI** | Check or toggle the opt-in loopback `/api` bridge (`127.0.0.1` + 256-bit bearer token). |
| **`@contextarium /boards`** `[list\|save\|load\|delete]` | **0 AI** | Save, list, switch, or delete named persistent boards under `~/.contextarium/boards/`. |
| **`@contextarium /clear`** | **0 AI** | Clear all panels from the canvas. |

### Copilot Chat Tools (Agent Mode)

| Tool | Reference | What it does |
| :--- | :--- | :--- |
| `contextarium_inspect_workspace` | `#contextariumInspect` | Inspects current panels, beats, links, render diagnostics, and the Contextarium authoring guide. |
| `contextarium_commit_workspace` | `#contextariumCommit` | Creates, updates, renames, or removes panels, Story Beats, and curved spatial links in place. |
| `contextarium_control_canvas` | `#contextariumControl` | Focuses a panel, returns to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `contextarium_configure_bridge` | `#contextariumBridge` | Checks or toggles the opt-in loopback `/api/*` bridge for zero-AI CLI watchers. |

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` inside a CSP-locked Webview `<iframe>` (`portMapping`) with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive IDE APIs, agent credentials, or native command dispatch.
- The external `/api/*` bridge is disabled by default, requires a per-session 256-bit bearer token (`0600`), and rejects browser `Origin` headers (`403`).
