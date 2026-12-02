# Contextarium for VS Code

[![Contextarium: A living planetarium for your GitHub Copilot sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

Contextarium pairs **GitHub Copilot Chat** in VS Code with an infinite, zoomable HTML/CSS/SVG/JS spatial canvas. Chat scrolls away; Contextarium holds your evolving architecture maps, interactive labs, comparisons, and guided Story Beats while *you* hold the camera.

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** (no install required: pan, zoom, click any panel, or press `▶`).

## Quick Start

1. Install **Contextarium** from the Visual Studio Marketplace.
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** to explore the interactive workspace, or **`Contextarium: Open Canvas`** for a fresh board.
3. In **Copilot Chat** (Agent mode), ask Copilot to visualize something on Contextarium (for example: *"Diagram how OAuth PKCE works on Contextarium with Story Beats"* or *"Rename the toolkit panel on Contextarium to Command Deck"*).
4. Pan and zoom freely anytime; manual navigation always wins over automatic camera focus.

## Commands

- **`Contextarium: Open Canvas`**: Open a blank spatial workspace beside Copilot Chat (or reveal the active tab).
- **`Contextarium: Open Example Canvas`**: Load the interactive self-explainer workspace (`about-contextarium.json`).
- **`Contextarium: Clear Canvas`**: Clear all panels from the active workspace.

## Copilot Chat Tools

Contextarium registers four Language Model Tools that Copilot Chat can call directly (or you can reference with `#`):

| Tool | Reference | What it does |
| :--- | :--- | :--- |
| `contextarium_inspect_workspace` | `#contextariumInspect` | Inspects current panels, beats, links, render diagnostics, and the Contextarium authoring guide. |
| `contextarium_commit_workspace` | `#contextariumCommit` | Creates, updates, renames, or removes panels, Story Beats, and curved spatial links in place. |
| `contextarium_control_canvas` | `#contextariumControl` | Focuses a panel, returns to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `contextarium_configure_bridge` | `#contextariumBridge` | Checks or toggles the opt-in loopback `/api/*` bridge (`127.0.0.1` + 256-bit bearer token) for zero-AI CLI watchers. |

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` inside a CSP-locked Webview `<iframe>` (`portMapping`) with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive VS Code APIs, Copilot credentials, or native command dispatch.
- The external `/api/*` bridge is disabled by default, requires a per-session 256-bit bearer token, and rejects browser `Origin` headers (`403`).

## Local Development

To run directly from a checkout of [`ericslandry/contextarium`](https://github.com/ericslandry/contextarium):

```sh
code --extensionDevelopmentPath=path/to/contextarium/vscode
```

(Or open the `vscode/` folder in VS Code and press **F5**.)

To package a self-contained `.vsix`:

```sh
cd vscode
npm run package
```
