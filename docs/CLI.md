# Contextarium for CLI Agents & Terminal Tools

Use Contextarium from **Antigravity CLI (`agy`)**, **Claude Code**, **OpenAI Codex CLI**, **Gemini CLI**, **GitHub Copilot CLI**, or drive a live canvas directly from shell scripts with zero AI calls.

## 1. Terminal AI agents via MCP

Contextarium ships as a zero-dependency npm package (`contextarium`) with a built-in stdio MCP server. When an IDE canvas has its loopback bridge active, updates stream straight into that IDE tab. Otherwise, the MCP server opens a local `127.0.0.1` browser canvas automatically and returns the URL.

### Antigravity CLI (`agy`)

Install the Contextarium plugin (MCP server + all 7 `/cx*` skills) in one command:

```sh
npx -y contextarium setup-agy
```

This writes `~/.gemini/config/plugins/contextarium/` (shared across `agy` CLI, Antigravity IDE, and Antigravity App). If you only want the 5 MCP tools without `/cx*` skills:

```sh
agy mcp add contextarium npx -y contextarium
```

*(If you also install the [Open VSX extension](MCP.md) in Antigravity IDE, you can run **`Contextarium: Setup Antigravity (MCP & /cx* Skills)`** from the Command Palette instead, which also enables `contextarium.autoEnableBridge`.)*

### Claude Code

```sh
claude mcp add contextarium -- npx -y contextarium
```

### OpenAI Codex CLI

```sh
codex mcp add contextarium -- npx -y contextarium
```

Verify with `codex mcp list` (stored in `~/.codex/config.toml`).

### Google Gemini CLI

```sh
gemini mcp add -s user contextarium npx -y contextarium
```

*(Omit `-s user` for project-only `.gemini/settings.json` scope. Verify with `gemini mcp list`.)*

### Any other MCP CLI (standard JSON config)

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

See [Open VSX & MCP Guide](MCP.md#exposed-mcp-tools) for the full list of exposed MCP tools (`inspect_workspace`, `commit_workspace`, `control_canvas`, `manage_boards`, `sync_pr`).

## 2. GitHub Copilot CLI

Install the Contextarium plugin from the marketplace:

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin install contextarium@contextarium
```

See the [GitHub Copilot App Guide](COPILOT-PLUGIN.md) for `/cx*` skills and update commands.

## 3. Standalone terminal workflows (`0 AI`)

When any Contextarium canvas has its loopback bridge enabled (`~/.contextarium/active-bridge.json`), the CLI discovers the bridge automatically (or you can pass `--url` / `--token` or `CONTEXTARIUM_URL` / `CONTEXTARIUM_TOKEN`).

### Watch a GitHub PR live

```sh
npx -y contextarium pr                  # auto-detect current branch PR and poll every 15s
npx -y contextarium pr 42 --once        # one-shot sync for PR #42
```

### Map your local git diff

```sh
npx -y contextarium diff                # map uncommitted changes against HEAD
npx -y contextarium diff main           # map changes against main
```

### Run persistent `.bridge.json` CLI watchers

```sh
npx -y contextarium bridge list
npx -y contextarium bridge save my-watcher.bridge.json
npx -y contextarium bridge run my-watcher
```

### Push panels, graphs, or camera commands

```sh
npx -y contextarium inspect
npx -y contextarium card --id notes --title "Status" --text "All checks green"
npx -y contextarium graph data.json
npx -y contextarium control focus notes
```

### Export & narrate playable HTML

Export the live canvas to a standalone HTML file, then optionally embed synced neural MP3 voice narration (Python 3.10+ and `pip install edge-tts`, no `ffmpeg` required):

```sh
npx -y contextarium export-html explainer.html
python runtime/narrate.py explainer.html
```

## Uninstall

| CLI | Command |
| :--- | :--- |
| **Antigravity (`agy` CLI / IDE / App)** | `agy plugin uninstall contextarium` *(or `agy mcp remove contextarium` if added via `mcp add`)* |
| **Claude Code** | `claude mcp remove contextarium` |
| **OpenAI Codex CLI** | `codex mcp remove contextarium` |
| **Google Gemini CLI** | `gemini mcp remove contextarium` |
| **GitHub Copilot CLI** | `copilot plugin uninstall contextarium@contextarium` |
| **Other MCP clients** | Remove `"contextarium"` from your client's `mcpServers` JSON config. |

*(Optional: delete `~/.contextarium/` to remove saved named boards and bridge manifests.)*

## Security & Trust Model

- All traffic stays on `127.0.0.1` with strict `Host` (`421`) and `Origin` (`403`) checks.
- The loopback bridge is opt-in and uses a per-session 256-bit bearer token stored with owner-only permissions (`0600`).
- Rendered canvas panels never receive agent credentials or native shell dispatch.
