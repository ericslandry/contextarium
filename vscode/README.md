# Contextarium Canvas

[![Contextarium: A living planetarium for your AI sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

**Contextarium Canvas** adds a zoomable spatial canvas beside your AI chat inside **Visual Studio Code**. Instead of losing explanations, architecture maps, and live updates in linear chat scrollback, Contextarium keeps them arranged on a living board beside Copilot Chat while *you* control the camera. Your board persists automatically per workspace.

> **Using Antigravity, Cursor, Windsurf, or VSCodium?** Install from the [Open VSX Registry](https://open-vsx.org/extension/ericslandry/contextarium).

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** (no install required: pan, zoom, click any panel, press `/` or `Ctrl+K` to quick-jump, or press `▶`).

## Quick Start (VS Code + GitHub Copilot Chat)

1. Install **Contextarium Canvas** (`ericslandry.contextarium`) from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium).
2. Open **Copilot Chat** and run any `@contextarium` command:
   ```text
   @contextarium /brief how OAuth PKCE works
   ```
   Visual authoring runs asynchronously in the extension host by default (`contextarium.asyncComposition`), so Copilot Chat stays responsive while panels stream onto the canvas beside your editor.
3. Or use natural language in **Copilot Chat Agent Mode** via the four registered Language Model Tools (`#contextariumInspect`, `#contextariumCommit`, `#contextariumControl`, `#contextariumBridge`).
4. Want to explore without AI first? Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`**.
5. Pan and zoom freely anytime; manual navigation always wins over automatic camera focus.

## Everyday Workflows

- **Quick navigation & curation:** Press `/` or `Ctrl+K` (`Cmd+K`) to filter and fly to any panel or Story Beat. Hover any panel to **Pin** key landmarks or **Dismiss** (`×`) panels you want removed immediately.
- **Active-editor & chat awareness:** `@contextarium` automatically includes your active file path, selection or excerpt, diagnostics, recent Copilot Chat history, and attached `#file` references.
- **Theme sync & named boards:** Contextarium adapts automatically to Light, Dark, and High Contrast VS Code themes. Your current canvas persists per workspace automatically, and you can save or switch named boards across repos (`~/.contextarium/boards/`) via the Command Palette or `@contextarium /boards`.
- **Per-panel & narrated HTML exports:** Export any board as a single self-contained playable HTML file from the `⋯` menu (silent or browser voice), or add synced neural MP3 voiceover with `runtime/narrate.py`.
- **Live PR watching (`0 AI`):** Run `@contextarium /pr` to stream commits, failing checks, inline comments, and diffs from your current branch's GitHub PR with zero AI calls.

## Copilot Chat Commands (`@contextarium`)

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

### Copilot Chat Agent Mode Tools

| Tool | Reference | What it does |
| :--- | :--- | :--- |
| `contextarium_inspect_workspace` | `#contextariumInspect` | Inspects current panels, beats, links, render diagnostics, and the Contextarium authoring guide. |
| `contextarium_commit_workspace` | `#contextariumCommit` | Creates, updates, renames, or removes panels, Story Beats, and curved spatial links in place. |
| `contextarium_control_canvas` | `#contextariumControl` | Focuses a panel, returns to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `contextarium_configure_bridge` | `#contextariumBridge` | Checks or toggles the opt-in loopback `/api/*` bridge for external MCP agents and CLI watchers. |

## Commands

- **`Contextarium: Open Canvas`**: Open the workspace canvas beside your editor or chat (automatically restores your saved board for this workspace).
- **`Contextarium: Open Example Canvas`**: Load the interactive self-explainer workspace (`about-contextarium.json`).
- **`Contextarium: Clear Canvas`**: Clear all panels from the active workspace.
- **`Contextarium: Cancel Background Composition`**: Cancel an in-progress async `@contextarium` authoring job.
- **`Contextarium: Save Named Board` / `Switch Named Board` / `Delete Named Board`**: Manage persistent named boards under `~/.contextarium/boards/`.
- **`Contextarium: Stop Live PR Watcher`**: Stop an active `@contextarium /pr` live polling session.
- **`Contextarium: Toggle Loopback Bridge`**: Enable or disable the opt-in loopback `/api` bridge (`~/.contextarium/active-bridge.json`) so external MCP clients and CLI watchers can drive your open VS Code canvas. Set `contextarium.autoEnableBridge` to `true` in Settings to enable it automatically whenever the canvas opens.

## Connect External MCP Agents & CLI Tools

You can also drive your open VS Code Contextarium tab from external MCP clients (Claude Code, Codex, Gemini CLI, `agy` CLI) or terminal scripts:

1. Enable the opt-in loopback bridge via **`Contextarium: Toggle Loopback Bridge`** (or `@contextarium /bridge on` / `contextarium.autoEnableBridge`).
2. Point your MCP client at the zero-dependency `contextarium` npm package:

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

When the VS Code loopback bridge is active, MCP tool calls (`inspect_workspace`, `commit_workspace`, `control_canvas`, `capture_canvas`, `manage_boards`, `sync_pr`) stream live straight into your VS Code tab.

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` inside a CSP-locked Webview `<iframe>` (`portMapping`) with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive VS Code APIs, agent credentials, or native command dispatch.
- The external `/api/*` bridge is disabled by default, requires a per-session 256-bit bearer token (`0600`), and rejects browser `Origin` headers (`403`).
