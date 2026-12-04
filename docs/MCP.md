# Contextarium for Open VSX IDEs & MCP

Use Contextarium natively inside **Antigravity**, **Cursor**, **Windsurf**, and **VSCodium** by pairing the Open VSX Canvas extension with Contextarium's zero-dependency stdio MCP server (`runtime/mcp.mjs`).

For terminal-only CLI agents (Claude Code, Codex, Gemini CLI, Copilot CLI) and standalone `push.mjs` workflows, see the [CLI Guide](CLI.md).

## 1. Install the Open VSX extension

1. Install **[Contextarium Canvas](https://open-vsx.org/extension/ericslandry/contextarium)** (`ericslandry.contextarium`) from the Open VSX Registry (search `ericslandry.contextarium` in your IDE's Extensions panel).
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Canvas`**.
3. Run **`Contextarium: Toggle Loopback Bridge`** so your IDE's AI agent can stream updates into the open tab (writes `~/.contextarium/active-bridge.json` with a per-session 256-bit bearer token).
   - Tip: Enable **`contextarium.autoEnableBridge`** in Settings so the bridge starts automatically whenever you open the canvas.

## 2. Register the MCP server

Add Contextarium to your IDE's MCP configuration:

```json
{
  "mcpServers": {
    "contextarium": {
      "command": "node",
      "args": ["/absolute/path/to/contextarium/runtime/mcp.mjs"]
    }
  }
}
```

When the loopback bridge is active, MCP calls stream straight into your open IDE tab. If no IDE canvas is open, the MCP server launches a local `127.0.0.1` browser canvas automatically.

### Exposed MCP tools

| Tool | What it does |
| :--- | :--- |
| `inspect_workspace` | Reads current panels, Story Beats, links, camera state, render diagnostics, saved named boards, and the authoring guide (`runtime/AUTHORING.md`). |
| `commit_workspace` | Creates, updates, or removes HTML/CSS/SVG/JS panels, Story Beats, and curved spatial links in place. |
| `control_canvas` | Focuses a panel, zooms to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `manage_boards` | Lists, saves, loads, or deletes named board snapshots under `~/.contextarium/boards/` with zero AI calls. |
| `sync_pr` | Syncs the current branch's GitHub PR (or a target PR number/URL) via `gh` with zero AI calls. |

## 3. Drive with `/cx*` skills

This repository bundles agent skills under [`.agents/skills/`](../.agents/skills) for Antigravity and compatible skill hosts:

| Skill | Cost | What it does |
| :--- | :--- | :--- |
| **`/cx`** `<request>` | AI | Visualize, tidy, clear, steer the camera, or manage boards in plain English. |
| **`/cx-brief`** `<topic>` | AI | Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play`. |
| **`/cx-lab`** `<question>` | AI | Build an interactive simulation panel with live sliders and readouts. |
| **`/cx-compare`** `<A> vs <B>` | AI | Build a side-by-side spatial contrast with clickable links. |
| **`/cx-pr`** `[number\|url]` | **0 AI** | Sync a GitHub PR onto the canvas via `gh`. |
| **`/cx-boards`** `[list\|save\|load\|delete]` | **0 AI** | Manage named board snapshots under `~/.contextarium/boards/`. |
| **`/cx-narrate`** `[file.html]` | **0 AI** | Export the live canvas (or take an HTML file) and embed synced neural MP3 voice narration via `runtime/narrate.py`. |

## Security & Trust Model

- All traffic stays on `127.0.0.1` with strict `Host` (`421`) and `Origin` (`403`) checks.
- The IDE loopback bridge is off by default and requires a per-session 256-bit bearer token stored with owner-only permissions (`0600`).
- Rendered canvas panels never receive IDE APIs, agent credentials, or native command dispatch.
