# Contextarium for Antigravity CLI (`agy`)

Install the managed **Contextarium** Antigravity plugin (MCP server + all 7 `/cx*` skills + logo) in one command with zero repository checkout.

> **Using Antigravity IDE or Antigravity App?** See the [Antigravity Guide](antigravity.md).

## Step 1: Install

```sh
# Install the full plugin bundle (MCP server + 7 /cx* skills + logo)
# shared across agy CLI, Antigravity IDE, and Antigravity App
npx -y contextarium setup-agy
```

Verify registration with:

```sh
agy plugin list
agy mcp list
```

*(Want MCP tools only without `/cx*` skills? Run `agy mcp add contextarium npx -y contextarium` instead.)*

## Step 2: Run your first prompt

Start an `agy` session in any repository and run:

```text
/cx-brief map this repository's entrypoints
```

### Where the canvas appears

Contextarium automatically picks the right local display mode:

1. **Standalone browser mode (no IDE needed):** When no IDE bridge is active, the MCP server launches a local `127.0.0.1` web server and returns a `canvasUrl` (for example `http://127.0.0.1:54321/<id>/`). Open that link in your browser; every follow-up turn updates the tab live over SSE.
2. **Attached to an open IDE canvas:** If you already have Contextarium open in Antigravity IDE (or VS Code / Grok Build (Cursor) / Devin Desktop (Windsurf) / VSCodium) with its loopback bridge turned on, `agy` detects `~/.contextarium/active-bridge.json` automatically (matching your working directory across multiple IDE windows) and streams straight into that IDE tab.

### Saving before you exit

In standalone browser mode, the local `127.0.0.1` server stops when your `agy` session exits. Save reusable boards with `/cx-boards save <name>` or click **`⋯ → Export playable HTML…`** / **`Export JSON`** in the browser canvas before closing.

## Step 3: Available `/cx*` skills

| Skill | Cost | What it does | Example |
| :--- | :--- | :--- | :--- |
| **`/cx`** | Agent / 0 AI | Plain-English shorthand to visualize, tidy, steer the camera, or clear | `/cx focus the auth panel` |
| **`/cx-brief`** | Agent | Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play` | `/cx-brief how OAuth PKCE works` |
| **`/cx-lab`** | Agent | Build an interactive simulation panel with live sliders and readouts | `/cx-lab retry backoff vs queue saturation` |
| **`/cx-compare`** | Agent | Build a side-by-side spatial comparison with clickable trade-off links | `/cx-compare SSE vs WebSockets` |
| **`/cx-boards`** | **0 AI** | List, save, load, or delete reusable named boards in `~/.contextarium/boards/` | `/cx-boards save arch-map` |
| **`/cx-pr`** | **0 AI** | Sync the current branch GitHub PR (or target PR number/URL) via `gh` | `/cx-pr` or `/cx-pr 42` |
| **`/cx-narrate`** | **0 AI** (TTS) | Export the live canvas to standalone HTML and embed neural MP3 narration | `/cx-narrate` |

- See [MCP Reference](../MCP.md) for the underlying 6 MCP tools.
- See [Advanced Features](../ADVANCED.md) for live PR watching, persistent `.bridge.json` CLI watchers, and offline HTML export.

## Uninstall

```sh
agy plugin uninstall contextarium
```
