# Changelog

## 0.5.33

- Aligned the VS Code extension version with the Contextarium Copilot app plugin (`0.5.33`) so both clients share one unified version number and GitHub Release.

## 0.2.0

- Added the `@contextarium` Copilot Chat participant with `/brief`, `/lab`, `/compare`, `/pr`, `/bridge`, and `/clear` slash commands.
- Added automatic per-workspace board persistence via `workspaceState` so reopening VS Code restores your last canvas.

## 0.1.0

- Initial Visual Studio Marketplace release of Contextarium Canvas (`ericslandry.contextarium`).
- Added `Contextarium: Open Canvas`, `Contextarium: Open Example Canvas`, and `Contextarium: Clear Canvas` commands.
- Registered Copilot Chat Language Model Tools: `contextarium_inspect_workspace`, `contextarium_commit_workspace`, `contextarium_control_canvas`, and `contextarium_configure_bridge`.
- Served the full spatial HTML/CSS/SVG/JS renderer, Story Beats, semantic zoom, linked brushing, and offline playable HTML export inside a CSP-locked Webview with loopback `portMapping`.
