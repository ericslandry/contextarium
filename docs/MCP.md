# Contextarium MCP Reference

Contextarium ships as a zero-dependency npm package (`contextarium`) with a built-in stdio MCP server.

- When one or more IDE canvases have their loopback bridge enabled (`~/.contextarium/active-bridge.json`), MCP tool calls automatically match your workspace directory (or most recently focused window) and stream straight into that IDE tab.
- Otherwise, the MCP server launches a local `127.0.0.1` browser canvas automatically and returns its `canvasUrl`.

## Tool-specific setup guides

Follow the dedicated guide for your IDE or CLI:

- **IDEs & Desktop Apps:** [Antigravity](tools/antigravity.md) · [Grok Build (Cursor)](tools/cursor.md) · [Devin Desktop (Windsurf)](tools/windsurf.md) · [VSCodium](tools/vscodium.md) · [Visual Studio Code](tools/vscode.md) · [GitHub Copilot App](tools/copilot-app.md)
- **CLI Agents:** [Codex CLI](tools/codex.md) · [Claude Code](tools/claude-code.md) · [Gemini CLI](tools/gemini-cli.md) · [Copilot CLI](tools/copilot-cli.md) · [Antigravity CLI (`agy`)](tools/agy.md) · [Grok Build CLI (`grok`)](tools/cursor.md#grok-build-cli) · [Devin CLI (`devin`)](tools/windsurf.md#devin-cli)

## Generic MCP client setup

For any other MCP-capable client, add Contextarium to its `mcpServers` JSON config:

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

*(Running from a local checkout instead of npm? Use `"command": "node"` with `"args": ["/absolute/path/to/contextarium/runtime/mcp.mjs"]`.)*

If your client supports `SKILL.md` agent skills, install Contextarium's 7 bundled `cx*` skills into any directory with:

```sh
npx -y contextarium setup-skills --dir /path/to/skills
```

## Exposed MCP tools

Every MCP client gets these 6 tools from `contextarium`:

| Tool | What it does |
| :--- | :--- |
| `inspect_workspace` | Reads current panels, Story Beats, links, camera state, render diagnostics, active `prContext` summary (when a PR board is synced), bridge `capabilities`, saved named boards, and `runtime/AUTHORING.md`. |
| `commit_workspace` | Creates, updates, or removes HTML/CSS/SVG/JS panels, Story Beats, branching choices, and curved spatial links in place, with partial merges and optional `status` HUD updates. |
| `control_canvas` | Focuses a panel, zooms to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `capture_canvas` | Captures an isolated headless PNG/JPEG screenshot of the overview or a named panel (never steals the live camera) for visual verification. |
| `manage_boards` | Lists, saves, loads, or deletes named board snapshots under `~/.contextarium/boards/` with zero AI calls. |
| `sync_pr` | Syncs the current branch's GitHub PR (or a target PR number/URL, or `action: "stop"` / `target: "stop"`) via `gh` with zero AI calls, adaptive layout, failed CI log tails, and browser-local Copy for chat buttons. |

## Security & Trust Model

- All traffic stays on `127.0.0.1` with strict `Host` (`421`) and `Origin` (`403`) checks and a strict offline Content-Security-Policy (`connect-src 'self'`, no remote scripts or iframes).
- The IDE loopback bridge is off by default and requires a per-session 256-bit bearer token stored with owner-only permissions (`0600` in `~/.contextarium/active-bridge.json`).
- Rendered canvas panels never receive IDE APIs, agent credentials, or native command dispatch.
- **AI token usage & cloud TTS:** Agent-authored visualizations consume tokens through your host MCP client (zero-AI operations like `control_canvas`, `manage_boards`, and `sync_pr` use 0 LLM calls; `inspect_workspace.sessionUsage` tracks commit activity). Optional neural voice synthesis via `/cx-narrate` (`runtime/narrate.py`) sends Story Beat text to Microsoft Edge cloud TTS (`edge-tts`) and asks for confirmation before uploading.
