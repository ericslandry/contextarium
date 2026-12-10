# Contextarium for CLI Agents & Terminal Tools

Drive a live Contextarium spatial canvas from **Claude Code**, **OpenAI Codex CLI**, **Google Gemini CLI**, **GitHub Copilot CLI**, **Antigravity CLI (`agy`)**, or standalone zero-AI terminal scripts.

## Step 1: Explore with zero AI

1. Open the [live browser examples](examples/) to explore pan, zoom, semantic detail levels, and Story Beats directly in your browser.
2. Or drive a local canvas straight from your terminal with **zero AI calls**:
   - When an IDE canvas has its loopback bridge enabled (`~/.contextarium/active-bridge.json`), `contextarium` CLI commands stream straight into that IDE tab:
     ```sh
     npx -y contextarium diff            # map uncommitted git changes against HEAD
     npx -y contextarium pr --once       # one-shot sync for the current branch PR
     ```

## Step 2: Run your first prompt

Contextarium ships as a zero-dependency npm package (`contextarium`) with a built-in stdio MCP server. When an IDE canvas bridge is active, MCP tool calls stream into that tab; otherwise, the MCP server launches a local `127.0.0.1` browser canvas automatically and returns its URL.

Pick your CLI tool below, register Contextarium, and ask: *"Use Contextarium to map this repository's entrypoints as a 4-stop Story Beat walkthrough."*

### Claude Code

```sh
# Install
claude mcp add contextarium -- npx -y contextarium

# Uninstall
claude mcp remove contextarium
```

### OpenAI Codex CLI

```sh
# Install (writes to ~/.codex/config.toml)
codex mcp add contextarium -- npx -y contextarium

# Verify / Uninstall
codex mcp list
codex mcp remove contextarium
```

### Google Gemini CLI

```sh
# Install globally (omit `-s user` for project-only .gemini/settings.json)
gemini mcp add -s user contextarium npx -y contextarium

# Verify / Uninstall
gemini mcp list
gemini mcp remove contextarium
```

### GitHub Copilot CLI

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin install contextarium@contextarium
copilot plugin update contextarium@contextarium
copilot plugin uninstall contextarium@contextarium
```

### Antigravity CLI (`agy`)

```sh
# Install plugin (MCP server + 7 /cx* skills, shared with Antigravity IDE & App)
npx -y contextarium setup-agy

# Or register MCP tools only (without /cx* skills)
agy mcp add contextarium npx -y contextarium

# Verify / Uninstall
agy plugin list
agy plugin uninstall contextarium
```

### Any other MCP CLI

Add this to your client's `mcpServers` JSON config (remove the `"contextarium"` entry to uninstall):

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

## Step 3: Go further

- Push panels, graphs, or camera commands directly from scripts (`0 AI`):
  ```sh
  npx -y contextarium inspect
  npx -y contextarium card --id notes --title "Status" --text "All checks green"
  npx -y contextarium graph data.json
  npx -y contextarium control focus notes
  ```
- See [Advanced Features](ADVANCED.md) for live PR polling (`pr`), persistent `.bridge.json` CLI watchers (`bridge`), named boards (`~/.contextarium/boards/`), and neural-narrated HTML export (`export-html` + `runtime/narrate.py`).
- See [Open VSX & MCP Guide](MCP.md#step-3-go-further) for the full list of exposed MCP tools.

## Security & Trust Model

- All traffic stays on `127.0.0.1` with strict `Host` (`421`) and `Origin` (`403`) checks.
- The loopback bridge is opt-in and uses a per-session 256-bit bearer token stored with owner-only permissions (`0600`).
- Rendered canvas panels never receive agent credentials or native shell dispatch.
