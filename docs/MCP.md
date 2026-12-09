# Contextarium for Open VSX IDEs & MCP

Use Contextarium natively inside **Antigravity**, **Cursor**, **Windsurf**, and **VSCodium** by pairing the Open VSX Canvas extension with Contextarium's zero-dependency stdio MCP server.

For terminal-only CLI agents (Antigravity `agy` CLI, Claude Code, Codex, Gemini CLI, Copilot CLI) and standalone zero-AI scripts, see the [CLI Guide](CLI.md).

## 1. Install the Open VSX extension

Install **[Contextarium Canvas](https://open-vsx.org/extension/ericslandry/contextarium)** (`ericslandry.contextarium`) from the Open VSX Registry (search `ericslandry.contextarium` in your IDE's Extensions panel).

### In Antigravity IDE (one-click setup)

1. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`**.
2. That installs the bundled MCP server and all 7 `/cx*` skills into `~/.gemini/config/plugins/contextarium/` (shared automatically across **Antigravity IDE**, **Antigravity App**, and **`agy` CLI**), enables `contextarium.autoEnableBridge`, and refreshes automatically when the extension updates.
3. Run **`Contextarium: Open Canvas`** (or **`Contextarium: Open Example Canvas`**) and try `/cx-brief how OAuth PKCE works` in chat.

### In Cursor, Windsurf, or VSCodium

1. Run **`Contextarium: Open Canvas`** and **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge` in Settings).
2. Add Contextarium to your IDE's MCP configuration:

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

When the loopback bridge is active, MCP calls stream straight into your open IDE tab. If no IDE canvas is open, the MCP server launches a local `127.0.0.1` browser canvas automatically.

## Exposed MCP tools

| Tool | What it does |
| :--- | :--- |
| `inspect_workspace` | Reads current panels, Story Beats, links, camera state, render diagnostics, bridge `capabilities`, saved named boards, and the authoring guide (`runtime/AUTHORING.md`). |
| `commit_workspace` | Creates, updates, or removes HTML/CSS/SVG/JS panels, Story Beats, branching choices, and curved spatial links in place, with server-side partial merges and optional `status` HUD updates for staged panel-by-panel commits. |
| `control_canvas` | Focuses a panel, zooms to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `capture_canvas` | Captures an isolated headless PNG/JPEG screenshot of the overview or a named panel (never steals the live camera) for visual verification. |
| `manage_boards` | Lists, saves, loads, or deletes named board snapshots under `~/.contextarium/boards/` with zero AI calls. |
| `sync_pr` | Syncs the current branch's GitHub PR (or a target PR number/URL) via `gh` with zero AI calls. |

When connected to a Copilot App or VS Code canvas (`capabilities.compose === true`), scripts and thin clients can also trigger non-blocking background composition via `POST /api/compose` (or `npx -y contextarium compose "<intent>"`).

## Bundled `/cx*` skills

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
