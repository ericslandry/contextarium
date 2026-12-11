# Contextarium for Google Gemini CLI

Drive a live Contextarium spatial canvas from **Google Gemini CLI** over MCP, with optional `cx*` agent skills installed into `~/.agents/skills/`.

## Step 1: Install

```sh
# 1. Register the MCP server globally (omit `-s user` for project-only .gemini/settings.json)
gemini mcp add -s user contextarium npx -y contextarium

# 2. Optional: install the 7 cx* skills globally into ~/.agents/skills/
npx -y contextarium setup-skills gemini
```

*(On native Windows, use `npx.cmd` instead of `npx`: `gemini mcp add -s user contextarium npx.cmd -y contextarium`.)*

Verify registration with `gemini mcp list`.

## Step 2: Run your first prompt

Start (or restart) `gemini` in any repository. Run `/skills list` (or `/skills reload`) to confirm the 7 `cx*` skills are loaded, then ask in plain English:

```text
Use Contextarium to map this repository's entrypoints as a 4-stop Story Beat walkthrough.
```

Gemini CLI automatically activates the matching Contextarium skill (`cx-brief`, `cx-lab`, `cx-compare`, `cx-boards`, `cx-pr`, `cx-narrate`, or `cx`) based on your request.

### Where the canvas appears

Contextarium automatically picks the right local display mode:

1. **Standalone browser mode (no IDE needed):** When no IDE bridge is active, the MCP server launches a local `127.0.0.1` web server and returns a `canvasUrl` (for example `http://127.0.0.1:54321/<id>/`). Open that link in your browser; every follow-up turn updates the tab live over SSE while you pan, zoom, and play Story Beats.
2. **Attached to an open IDE canvas:** If you already have Contextarium open in VS Code, Antigravity, Grok Build (Cursor), Devin Desktop (Windsurf), or VSCodium with its loopback bridge turned on (`Contextarium: Toggle Loopback Bridge` or `contextarium.autoEnableBridge: true`), Gemini CLI detects `~/.contextarium/active-bridge.json` automatically (matching your working directory across multiple IDE windows) and streams straight into that IDE tab.

### Saving before you exit

In standalone browser mode, the local `127.0.0.1` server stops when you exit `gemini`. To keep your board across sessions, ask Gemini to save a named board (*"Save this Contextarium board as arch-map"*) or click **`⋯ → Export playable HTML…`** / **`Export JSON`** in the browser canvas before closing.

## Step 3: Available skills

| Skill | Cost | What it does |
| :--- | :--- | :--- |
| **`cx`** | Agent / 0 AI | Plain-English shorthand to visualize, tidy, steer the camera, or clear |
| **`cx-brief`** | Agent | Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play` |
| **`cx-lab`** | Agent | Build an interactive simulation panel with live sliders and readouts |
| **`cx-compare`** | Agent | Build a side-by-side spatial comparison with clickable trade-off links |
| **`cx-boards`** | **0 AI** | List, save, load, or delete reusable named boards in `~/.contextarium/boards/` |
| **`cx-pr`** | **0 AI** | Sync the current branch GitHub PR (or target PR number/URL) via `gh` |
| **`cx-narrate`** | **0 AI** (TTS) | Export the live canvas to standalone HTML and embed neural MP3 narration |

- See [MCP Reference](../MCP.md) for the underlying 6 MCP tools.
- See [Advanced Features](../ADVANCED.md) for live PR watching, persistent `.bridge.json` CLI watchers, and offline HTML export.

## Uninstall

```sh
gemini mcp remove -s user contextarium
npx -y contextarium setup-skills gemini --uninstall
```
