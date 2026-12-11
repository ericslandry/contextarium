# Contextarium Canvas

[![Contextarium: A living planetarium for your AI sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/examples/about-contextarium.html)

**Contextarium Canvas** adds a zoomable spatial canvas beside your AI chat inside **Antigravity IDE**, **Grok Build (formerly Cursor)**, **Devin Desktop (formerly Windsurf)**, **VSCodium**, and other Open VSX-compatible IDEs. Instead of losing explanations, architecture maps, and live updates in linear chat scrollback, Contextarium keeps them arranged on a living board while *you* control the camera. Your board saves automatically per workspace.

> **Using official Visual Studio Code?** Install from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium).

Want to see how it moves first? Open a [live example in your browser](https://ericslandry.github.io/contextarium/docs/examples/).

## Step 1: Explore with zero AI

1. Install **Contextarium Canvas** (`ericslandry.contextarium`) from the [Open VSX Registry](https://open-vsx.org/extension/ericslandry/contextarium).
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`**.
3. Drag to pan, scroll or press `+`/`-` to zoom, press `/` or `Ctrl+K` (`Cmd+K`) to quick-jump, and click **`▶`** to watch Story Beats.

## Step 2: Connect your IDE or CLI

Follow the dedicated setup guide for your tool:

- **[Antigravity (IDE & App)](https://github.com/ericslandry/contextarium/blob/main/docs/tools/antigravity.md):** One-click MCP and `/cx*` skills setup.
- **[Grok Build (formerly Cursor)](https://github.com/ericslandry/contextarium/blob/main/docs/tools/cursor.md):** Loopback bridge + `~/.cursor/mcp.json` or `grok mcp add`.
- **[Devin Desktop (formerly Windsurf)](https://github.com/ericslandry/contextarium/blob/main/docs/tools/windsurf.md):** Loopback bridge + Devin `mcp_config.json` or `devin mcp add`.
- **[VSCodium](https://github.com/ericslandry/contextarium/blob/main/docs/tools/vscodium.md):** Loopback bridge + MCP extension config.
- **[CLI Agents](https://github.com/ericslandry/contextarium/blob/main/docs/CLI.md):** Connect [Codex](https://github.com/ericslandry/contextarium/blob/main/docs/tools/codex.md), [Claude Code](https://github.com/ericslandry/contextarium/blob/main/docs/tools/claude-code.md), [Gemini CLI](https://github.com/ericslandry/contextarium/blob/main/docs/tools/gemini-cli.md), [Copilot CLI](https://github.com/ericslandry/contextarium/blob/main/docs/tools/copilot-cli.md), [`agy`](https://github.com/ericslandry/contextarium/blob/main/docs/tools/agy.md), [Grok Build CLI (`grok`)](https://github.com/ericslandry/contextarium/blob/main/docs/tools/cursor.md#grok-build-cli), or [Devin CLI (`devin`)](https://github.com/ericslandry/contextarium/blob/main/docs/tools/windsurf.md#devin-cli).

See the [MCP Reference](https://github.com/ericslandry/contextarium/blob/main/docs/MCP.md) for all 6 MCP tools, or [Advanced Features](https://github.com/ericslandry/contextarium/blob/main/docs/ADVANCED.md) for live PR watching (`0 AI`), persistent `.bridge.json` watchers, named boards, token usage/budget notes, and HTML export.

## AI Usage, Telemetry & Cloud Narration

- Visual authoring prompts drive your connected AI assistant over MCP and consume tokens in that host. Zero-AI workflows (Example Canvas, `/cx-pr`, `.bridge.json` watchers, named boards, Silent/Browser HTML exports) use zero LLM tokens.
- Exported Silent HTML and Browser-voice HTML stay offline. Optional `runtime/narrate.py` (or `/cx-narrate`, which confirms first) sends Story Beat text to Microsoft Edge cloud TTS (`edge-tts`); do not run it on confidential boards.

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` with a strict offline CSP (`connect-src 'self'`, no remote scripts or iframes) inside a script-free, `localResourceRoots: []` Webview `<iframe>` with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive IDE APIs, agent credentials, or native command dispatch.
- The opt-in loopback `/api/*` bridge is disabled by default, uses a per-session 256-bit bearer token (`0600` in `~/.contextarium/active-bridge.json`), and rejects browser `Origin` headers (`403`).
