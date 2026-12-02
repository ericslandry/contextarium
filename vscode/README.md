# Contextarium for VS Code (Milestone 1)

Isolated VS Code extension proving a live Copilot Chat to Contextarium Webview round trip without modifying the GitHub Copilot app plugin (`plugin.json`, `plugins/contextarium/`, `skills/`) or the shared `runtime/`.

## What is included

- Command **`Contextarium: Open Example Canvas`** (`contextarium.openExample`): loads `examples/about-contextarium.json` into `runtime/workspace.mjs`, serves it over the existing loopback HTTP + SSE server (`runtime/server.mjs`), and opens it beside Copilot Chat in a Webview editor tab (`portMapping` + full-bleed `<iframe>`).
- Language Model Tool **`contextarium_rename_panel`** (`#contextariumRenamePanel`): renames a composition by ID or current title through `runtime/workspace.mjs` (`workspace.commit`), updating both the workspace title and the panel's visible heading in place without reloading the tab or moving the user's camera.

## Run locally in VS Code (Stable 1.95+ or Insiders)

No install or build step is required.

1. Open the `vscode/` folder in VS Code (or run `code --extensionDevelopmentPath=C:\Users\erics\work\contextarium\vscode` from the repo root).
2. Press **F5** to launch the Extension Development Host window.
3. Open **Command Palette** (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`**.
4. Manually pan and zoom the canvas so human camera precedence is active.
5. In **Copilot Chat** (Agent mode, or referencing `#contextariumRenamePanel`), ask:
   ```text
   Rename the toolkit panel on Contextarium to "Command Deck".
   ```
6. Verify:
   - Copilot invokes `contextarium_rename_panel`.
   - The panel title updates live in place (both the heading and the **Focus…** dropdown) without reloading the tab or moving your camera.
   - Interactive controls (for example clicking `/cx-bridge` inside the panel) and **Story Beats** (`▶` / `›`) still work cleanly after the update.

## Transport & security boundaries

- Uses the existing loopback HTTP + SSE server (`127.0.0.1:<ephemeral-port>`) inside a Webview `<iframe>` with `portMapping` and a strict outer CSP (`default-src 'none'; style-src 'unsafe-inline'; frame-src http://127.0.0.1:<port>;`).
- `runtime/server.mjs` preserves exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive VS Code APIs, Copilot credentials, or native command dispatch.
