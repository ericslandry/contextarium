# Contextarium Canvas

[![Contextarium: A living planetarium for your AI sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/examples/about-contextarium.html)

**Contextarium Canvas** adds a zoomable spatial canvas beside **Copilot Chat** inside **Visual Studio Code**. Instead of losing explanations, architecture maps, and live updates in linear chat scrollback, Contextarium keeps them arranged on a living board while *you* control the camera. Your board saves automatically per workspace.

> **Using Antigravity, Grok Build (Cursor), Devin Desktop (Windsurf), or VSCodium?** Install from the [Open VSX Registry](https://open-vsx.org/extension/ericslandry/contextarium).

Want to see how it moves first? Open a [live example in your browser](https://ericslandry.github.io/contextarium/docs/examples/).

## Step 1: Explore with zero AI

1. Install **Contextarium Canvas** (`ericslandry.contextarium`) from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium).
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`**.
3. Drag to pan, scroll or press `+`/`-` to zoom, press `/` or `Ctrl+K` (`Cmd+K`) to quick-jump, and click **`▶`** to play through the guided Story Beat tour.

## Step 2: Run your first prompt

Open **Copilot Chat** and run:

```text
@contextarium /brief how OAuth PKCE works
```

Or ask naturally in **Copilot Chat Agent Mode** using `#contextariumCommit`, `#contextariumInspect`, `#contextariumControl`, and `#contextariumBridge`.

## Setup & Full Guides

- **[Visual Studio Code Guide](https://github.com/ericslandry/contextarium/blob/main/docs/tools/vscode.md):** Full `@contextarium` command list, Language Model Tools, Command Palette actions, and settings (`sessionTokenBudget`, `showUsageInChat`).
- **[CLI Agents](https://github.com/ericslandry/contextarium/blob/main/docs/CLI.md):** Drive your open VS Code canvas from [Codex](https://github.com/ericslandry/contextarium/blob/main/docs/tools/codex.md), [Claude Code](https://github.com/ericslandry/contextarium/blob/main/docs/tools/claude-code.md), [Gemini CLI](https://github.com/ericslandry/contextarium/blob/main/docs/tools/gemini-cli.md), [Copilot CLI](https://github.com/ericslandry/contextarium/blob/main/docs/tools/copilot-cli.md), or [`agy`](https://github.com/ericslandry/contextarium/blob/main/docs/tools/agy.md).
- **[Advanced Features](https://github.com/ericslandry/contextarium/blob/main/docs/ADVANCED.md):** Live GitHub PR watching (`0 AI`), persistent `.bridge.json` CLI watchers, token usage telemetry/budgets, named boards, and offline or neural-narrated HTML export.

## AI Usage, Telemetry & Budgets

- Prompting `@contextarium` or Agent Mode authoring tools uses your selected Copilot model and consumes tokens/requests. You can see estimated usage in chat (`contextarium.showUsageInChat`) and set an opt-in session cap with `contextarium.sessionTokenBudget` (`0` = unlimited by default). Zero-AI commands (`/pr`, `/bridge`, `/boards`, `/clear`) and example boards use zero tokens.
- Exported Silent HTML and Browser-voice HTML stay 100% offline. Optional `runtime/narrate.py` sends Story Beat text to Microsoft Edge cloud TTS (`edge-tts`); do not run it on confidential boards.

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` with a strict offline CSP (`connect-src 'self'`, no remote scripts or iframes) inside a script-free, `localResourceRoots: []` Webview `<iframe>` with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive VS Code APIs, agent credentials, or native command dispatch.
- The opt-in loopback `/api/*` bridge is disabled by default, uses a per-session 256-bit bearer token (`0600` in `~/.contextarium/active-bridge.json`), and rejects browser `Origin` headers (`403`).
