# Contextarium for CLI Agents & Terminal Tools

Use Contextarium from terminal AI agents (**Claude Code**, **Codex**, **Gemini CLI**, **GitHub Copilot CLI**) or drive a live canvas directly from shell scripts with zero AI calls.

## 1. Terminal AI agents via MCP

Register Contextarium's zero-dependency stdio MCP server (`runtime/mcp.mjs`) in your CLI agent. When an IDE canvas has its loopback bridge active, updates stream straight into that IDE tab. Otherwise, the MCP server opens a local `127.0.0.1` browser canvas automatically and returns the URL.

### Standard MCP JSON config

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

### Claude Code

```sh
claude mcp add contextarium -- node /absolute/path/to/contextarium/runtime/mcp.mjs
```

### Exposed MCP tools

| Tool | What it does |
| :--- | :--- |
| `inspect_workspace` | Reads current panels, Story Beats, links, camera state, render diagnostics, saved named boards, and `runtime/AUTHORING.md`. |
| `commit_workspace` | Creates, updates, or removes HTML/CSS/SVG/JS panels, Story Beats, and curved spatial links in place. |
| `control_canvas` | Focuses a panel, zooms to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `manage_boards` | Lists, saves, loads, or deletes named board snapshots under `~/.contextarium/boards/` with zero AI calls. |
| `sync_pr` | Syncs the current branch's GitHub PR (or a target PR number/URL) via `gh` with zero AI calls. |

## 2. GitHub Copilot CLI

Install the Contextarium plugin from the marketplace:

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin install contextarium@contextarium
```

See the [GitHub Copilot App Guide](COPILOT-PLUGIN.md) for `/cx*` skills and update commands.

## 3. Standalone terminal workflows (`0 AI`)

When any Contextarium canvas has its loopback bridge enabled (`~/.contextarium/active-bridge.json`), `runtime/push.mjs` discovers the bridge automatically (or you can pass `--url` / `--token` or `CONTEXTARIUM_URL` / `CONTEXTARIUM_TOKEN`).

### Watch a GitHub PR live

```sh
node runtime/push.mjs pr                  # auto-detect current branch PR and poll every 15s
node runtime/push.mjs pr 42 --once        # one-shot sync for PR #42
```

### Map your local git diff

```sh
node runtime/push.mjs diff                # map uncommitted changes against HEAD
node runtime/push.mjs diff main           # map changes against main
```

### Run persistent `.bridge.json` CLI watchers

```sh
node runtime/push.mjs bridge list
node runtime/push.mjs bridge save my-watcher.bridge.json
node runtime/push.mjs bridge run my-watcher
```

### Push panels, graphs, or camera commands

```sh
node runtime/push.mjs inspect
node runtime/push.mjs card --id notes --title "Status" --text "All checks green"
node runtime/push.mjs graph data.json
node runtime/push.mjs control focus notes
```

### Export & narrate playable HTML

Export the live canvas to a standalone HTML file, then optionally embed synced neural MP3 voice narration (Python 3.10+ and `pip install edge-tts`, no `ffmpeg` required):

```sh
node runtime/push.mjs export-html explainer.html
python runtime/narrate.py explainer.html
```

## Security & Trust Model

- All traffic stays on `127.0.0.1` with strict `Host` (`421`) and `Origin` (`403`) checks.
- The loopback bridge is opt-in and uses a per-session 256-bit bearer token stored with owner-only permissions (`0600`).
- Rendered canvas panels never receive agent credentials or native shell dispatch.
