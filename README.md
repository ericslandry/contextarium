# Contextarium

[![Contextarium: A living planetarium for your AI sessions.](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/examples/)

AI chat is great for working through an idea, until the architecture diagram you finally liked is three screens up and buried in scrollback.

**Contextarium** gives your AI session a zoomable spatial canvas beside chat. Diagrams, interactive simulations, and comparisons stay on a persistent board while you pan, zoom, and follow along at your own pace.

**[Try a live board in your browser →](https://ericslandry.github.io/contextarium/docs/examples/)** · **[Get started](#get-started)**

## What it looks like

Instead of static text or flattened images, each panel is live HTML, SVG, and JavaScript: interactive sliders you can test directly, zoomed-in detail layers, and guided walkthroughs (`▶`).

![An interactive Contextarium board flying to a live review-backlog simulator and zooming into nested details](https://raw.githubusercontent.com/ericslandry/contextarium/main/docs/preview-canvas.gif)

You can prompt your assistant in plain English or with slash commands to build different kinds of boards:

- **Guided walkthroughs:** Ask for a multi-stop tour (for example, `/cx-brief how OAuth PKCE works`) and step through it with Story Beats (`▶`).
- **Interactive labs:** Test live sliders, charts, and parameter readouts directly on the board instead of reading static tables.
- **Side-by-side comparisons:** Lay out competing architectures or trade-offs spatially with clickable links between panels.
- **Zero-AI live boards:** Watch a GitHub PR live, map `git diff` changes, switch saved named boards, or export offline playable HTML with no LLM calls at runtime.

## How it works

Contextarium connects to your AI assistant over MCP or a native plugin and renders panels onto a local board beside chat:

- **Chat talks; the canvas remembers.** Conversations keep moving linearly, while diagrams and explanations stay mounted on a spatial board you can revisit across turns.
- **Your assistant draws; you steer.** Manual pan, zoom, and focus always take precedence; updates never yank the camera out from under you.
- **Start wide, zoom in when curious.** Overview cards reveal deeper technical detail as you zoom closer, keeping the board calm at a glance.
- **Local-first and isolated.** Everything runs locally on `127.0.0.1` using your existing AI tool. Rendered panels stay isolated inside the canvas without shell access or host credentials; see [SECURITY.md](SECURITY.md) for the full trust model.

## AI usage, costs & cloud narration

- **AI-powered authoring consumes tokens:** Contextarium is primarily an AI-driven workspace. Prompts like `/cx-brief`, `/cx-lab`, `/cx-compare`, `@contextarium`, or MCP authoring generate custom panels using your connected AI model and **consume tokens or Copilot credits**. Automatic background updates default to `off`, so AI runs happen only when you ask (unless you opt in).
- **Session telemetry & opt-in budgets:** Track AI runs, estimated tokens, or AIU via `sessionUsage` in `inspect_workspace`, see estimated per-run totals in VS Code chat (`contextarium.showUsageInChat`), and set optional session caps via `contextarium.sessionTokenBudget` (VS Code) or `set_usage_budget` (Copilot app); limits default to unlimited (`0` / `null`) and never block zero-AI workflows. See [Token usage, telemetry & budgets](docs/ADVANCED.md#token-usage-telemetry--budgets).
- **Zero-AI modes (`0 AI`):** Loading example boards, live GitHub PR syncing (`pr` / `/cx-pr`), `git diff` mapping, persistent `.bridge.json` CLI watchers, named boards, and Silent or Browser-voice HTML exports run locally with zero LLM calls.
- **Cloud TTS disclosure (`runtime/narrate.py`):** While silent HTML and browser-voice playback stay completely offline, running optional [runtime/narrate.py](runtime/narrate.py) (or `/cx-narrate`) transmits Story Beat narration and caption text to Microsoft Edge's cloud text-to-speech service (`edge-tts`). `/cx-narrate` asks for confirmation first; do not run it on confidential boards.

## Get started

Pick the guide for the tool you already use. Each one starts with an offline sample board so you can get comfortable navigating before running your first prompt:

- **IDEs & Desktop Apps:** [GitHub Copilot app](docs/tools/copilot-app.md) · [Visual Studio Code](docs/tools/vscode.md) · [Antigravity](docs/tools/antigravity.md) · [Grok Build (Cursor)](docs/tools/cursor.md) · [Devin Desktop (Windsurf)](docs/tools/windsurf.md) · [VSCodium](docs/tools/vscodium.md)
- **CLI Agents:** [Codex CLI](docs/tools/codex.md) · [Claude Code](docs/tools/claude-code.md) · [Gemini CLI](docs/tools/gemini-cli.md) · [Copilot CLI](docs/tools/copilot-cli.md) · [Antigravity CLI (`agy`)](docs/tools/agy.md) · [Grok Build CLI (`grok`)](docs/tools/cursor.md#grok-build-cli) · [Devin CLI (`devin`)](docs/tools/windsurf.md#devin-cli) · [All CLI & scripts](docs/CLI.md)
- **Other MCP clients:** [MCP Reference](docs/MCP.md) (`npx -y contextarium`, Node 20+)

## Learn more

- [**Examples gallery**](https://ericslandry.github.io/contextarium/docs/examples/): Try live, narrated boards in your browser or download `.json` workspaces.
- [**Advanced features**](docs/ADVANCED.md): Live GitHub PR watching, persistent CLI bridges, saved named boards, and offline HTML export.
- [**Why Contextarium exists**](docs/INTENT.md): The design principles behind human camera control and spatial context.
- [**Architecture**](docs/ARCHITECTURE.md): How the loopback server, renderer, and host trust boundaries fit together.
- [**How Contextarium tests itself**](docs/ARCHITECTURE.md#testing--verification): Deterministic tests, `capture_canvas` screenshot checks, doc-parity guards, and the model benchmark harness.
