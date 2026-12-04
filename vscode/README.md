# Contextarium Canvas for VS Code

[![Contextarium: A living spatial planetarium for your AI coding sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

Contextarium pairs **GitHub Copilot Chat** in VS Code with an infinite, zoomable HTML/CSS/SVG/JS spatial canvas. Chat scrolls away; Contextarium holds your evolving architecture maps, interactive labs, live PR dashboards, and guided Story Beats while *you* hold the camera. Your board persists automatically per VS Code workspace.

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** (no install required: pan, zoom, click any panel, or press `▶`).

## Quick Start

1. Install **Contextarium Canvas** (`ericslandry.contextarium`) from the Visual Studio Marketplace.
2. In **Copilot Chat**, type any `@contextarium` command:
   ```text
   @contextarium /brief how OAuth PKCE works
   ```
3. Or open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** to explore the interactive self-explainer workspace.
4. Pan and zoom freely anytime; manual navigation always wins over automatic camera focus.

## Everyday Workflows

- **Active-editor awareness:** `@contextarium` automatically includes your active file path, language, current selection (or cursor-centered excerpt), and active error/warning diagnostics so you can run `@contextarium /brief` on open code without copy-pasting.
- **Live PR watching (`0 AI`):** Run `@contextarium /pr` to stream commits, failing checks, inline comments, and diffs every 15s with a clickable status-bar indicator to stop anytime (or pass `--once` for a single snapshot).
- **Quick navigation & curation:** Press `/` or `Ctrl+K` (`Cmd+K`) to filter and fly to any panel or Story Beat. Hover any panel to **Pin** key landmarks or **Dismiss** (`×`) panels you want pruned on the next revision.
- **Theme sync & named boards:** Contextarium adapts automatically to VS Code Light, Dark, and High Contrast themes. Your current canvas persists per workspace automatically, and you can save or switch named boards across repos with `@contextarium /boards save <name>` or the Command Palette (`Contextarium: Save Named Board` / `Switch Named Board`).

## `@contextarium` Chat Commands

| Command | Cost | What it does |
| :--- | :--- | :--- |
| **`@contextarium`** `<request>` | Copilot model | Compose, explain, diagram, or revise the spatial canvas in plain English. |
| **`@contextarium /brief`** `<topic>` | Copilot model | Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play`. |
| **`@contextarium /lab`** `<question>` | Copilot model | Build an interactive simulation panel with live sliders, controls, and readouts. |
| **`@contextarium /compare`** `<A> vs <B>` | Copilot model | Build a side-by-side spatial contrast with clickable links. |
| **`@contextarium /pr`** `[number\|url\|--once\|status\|stop]` | **0 AI** | Watch the current branch's GitHub PR (or target PR) live via `gh` with a status-bar toggle, or pass `--once` for a one-shot sync. |
| **`@contextarium /bridge`** `[on\|off\|status]` | **0 AI** | Check or toggle the opt-in loopback `/api` bridge (`127.0.0.1` + 256-bit bearer token). |
| **`@contextarium /boards`** `[list\|save\|load\|delete]` | **0 AI** | Save, list, switch, or delete named persistent boards under `~/.contextarium/boards/`. |
| **`@contextarium /clear`** | **0 AI** | Clear all panels from the canvas. |

## Copilot Chat Tools (Agent Mode)

Contextarium also registers four Language Model Tools that Copilot Chat Agent Mode can call directly (or you can reference with `#`):

| Tool | Reference | What it does |
| :--- | :--- | :--- |
| `contextarium_inspect_workspace` | `#contextariumInspect` | Inspects current panels, beats, links, render diagnostics, and the Contextarium authoring guide. |
| `contextarium_commit_workspace` | `#contextariumCommit` | Creates, updates, renames, or removes panels, Story Beats, and curved spatial links in place. |
| `contextarium_control_canvas` | `#contextariumControl` | Focuses a panel, returns to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `contextarium_configure_bridge` | `#contextariumBridge` | Checks or toggles the opt-in loopback `/api/*` bridge for zero-AI CLI watchers. |

## Commands

- **`Contextarium: Open Canvas`**: Open the workspace canvas beside Copilot Chat (automatically restores your saved board for this workspace).
- **`Contextarium: Open Example Canvas`**: Load the interactive self-explainer workspace (`about-contextarium.json`).
- **`Contextarium: Clear Canvas`**: Clear all panels from the active workspace.
- **`Contextarium: Stop Live PR Watcher`**: Stop an active `@contextarium /pr` live polling session.
- **`Contextarium: Toggle Loopback Bridge`**: Enable or disable the opt-in loopback `/api` bridge (`~/.contextarium/active-bridge.json`) so local MCP servers (Antigravity, Cursor, Windsurf, Claude Code, Codex, Gemini CLI) and CLI watchers can drive your open Contextarium tab. Set `contextarium.autoEnableBridge` to `true` in Settings to enable the bridge automatically whenever the canvas opens.
- **`Contextarium: Save Named Board` / `Switch Named Board` / `Delete Named Board`**: Manage persistent named boards under `~/.contextarium/boards/`.

## Use via MCP (Antigravity, Cursor, Windsurf, Claude Code, Codex)

Point any MCP-capable client at Contextarium's zero-dependency stdio MCP server (`runtime/mcp.mjs`):

```json
{
  "mcpServers": {
    "contextarium": {
      "command": "node",
      "args": ["/path/to/contextarium/runtime/mcp.mjs"]
    }
  }
}
```

When you open Contextarium in your IDE and run **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge`), MCP calls (`inspect_workspace`, `commit_workspace`, `control_canvas`, `manage_boards`, `sync_pr`) stream live straight into your IDE tab. If no IDE bridge is open, the MCP server automatically falls back to a local `127.0.0.1` browser canvas.

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` inside a CSP-locked Webview `<iframe>` (`portMapping`) with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive VS Code APIs, Copilot credentials, or native command dispatch.
- The external `/api/*` bridge is disabled by default, requires a per-session 256-bit bearer token, and rejects browser `Origin` headers (`403`).
