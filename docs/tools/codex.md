# Contextarium for OpenAI Codex CLI

Drive a live Contextarium spatial canvas from **OpenAI Codex CLI** over MCP, with optional `$cx*` skills installed into `~/.agents/skills/`.

## Step 1: Install

```sh
# 1. Register the MCP server (writes to ~/.codex/config.toml)
codex mcp add contextarium -- npx -y contextarium

# 2. Optional: install the 7 cx* skills globally into ~/.agents/skills/
npx -y contextarium setup-skills codex
```

*(On native Windows, if Codex reports an error spawning bare `npx`, register with `npx.cmd` instead: `codex mcp add contextarium -- npx.cmd -y contextarium`.)*

Verify registration with `codex mcp list`.

## Step 2: Run your first prompt

Start (or restart) `codex` in any repository so it loads the new MCP server and skills, then ask in plain English or invoke a skill with `$`:

```text
$cx-brief map this repository's entrypoints
```

Or without skills installed:

```text
Use Contextarium to map this repository's entrypoints as a 4-stop Story Beat walkthrough.
```

### Where the canvas appears

Contextarium automatically picks the right local display mode:

1. **Standalone browser mode (no IDE needed):** When no IDE bridge is active, the MCP server launches a local `127.0.0.1` web server and returns a `canvasUrl` (for example `http://127.0.0.1:54321/<id>/`). Open that link in your browser; every follow-up Codex turn updates the tab live over SSE while you pan, zoom, and play Story Beats.
2. **Attached to an open IDE canvas:** If you already have Contextarium open in VS Code, Antigravity, Grok Build (Cursor), Devin Desktop (Windsurf), or VSCodium with its loopback bridge turned on (`Contextarium: Toggle Loopback Bridge` or `contextarium.autoEnableBridge: true`), Codex detects `~/.contextarium/active-bridge.json` automatically (matching your working directory across multiple IDE windows) and streams straight into that IDE tab.

### Saving before you exit

In standalone browser mode, the local `127.0.0.1` server stops when you exit `codex`. To keep your board across sessions, ask Codex to save it (`$cx-boards save <name>`) or click **`⋯ → Export playable HTML…`** / **`Export JSON`** in the browser canvas before closing.

## Step 3: Available skills

Browse loaded skills inside Codex with `/skills`, or mention them with `$`:

| Skill | Cost | What it does | Example |
| :--- | :--- | :--- | :--- |
| **`$cx`** | Agent / 0 AI | Plain-English shorthand to visualize, tidy, steer the camera, or clear | `$cx focus the auth panel` |
| **`$cx-brief`** | Agent | Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play` | `$cx-brief how OAuth PKCE works` |
| **`$cx-lab`** | Agent | Build an interactive simulation panel with live sliders and readouts | `$cx-lab retry backoff vs queue saturation` |
| **`$cx-compare`** | Agent | Build a side-by-side spatial comparison with clickable trade-off links | `$cx-compare SSE vs WebSockets` |
| **`$cx-boards`** | **0 AI** | List, save, load, or delete reusable named boards in `~/.contextarium/boards/` | `$cx-boards save arch-map` |
| **`$cx-pr`** | **0 AI** | Sync the current branch GitHub PR (or target PR number/URL) via `gh` | `$cx-pr` or `$cx-pr 42` |
| **`$cx-narrate`** | **0 AI** (TTS) | Export the live canvas to standalone HTML and embed neural MP3 narration | `$cx-narrate` |

- See [MCP Reference](../MCP.md) for the underlying 6 MCP tools.
- See [Advanced Features](../ADVANCED.md) for live PR watching, persistent `.bridge.json` CLI watchers, and offline HTML export.

## Uninstall

```sh
codex mcp remove contextarium
npx -y contextarium setup-skills codex --uninstall
```
