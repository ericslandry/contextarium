# Contextarium for CLI Agents & Terminal Tools

Drive a live Contextarium spatial canvas from your terminal agent or standalone scripts (`npx -y contextarium`, Node 20+). When an IDE canvas loopback bridge is active, MCP calls stream straight into that IDE tab; otherwise Contextarium launches a local `127.0.0.1` browser canvas automatically and returns its URL.

## Pick your CLI

Each guide covers MCP registration, optional skill installation, your first prompt, and saving/exporting boards:

- **[OpenAI Codex CLI](tools/codex.md):** `codex mcp add` + `setup-skills codex` (`$cx-brief`, `/skills`)
- **[Claude Code](tools/claude-code.md):** `claude mcp add` + `setup-skills claude` (`/cx-brief`)
- **[Google Gemini CLI](tools/gemini-cli.md):** `gemini mcp add` + `setup-skills gemini` (`/skills list`)
- **[GitHub Copilot CLI](tools/copilot-cli.md):** `copilot plugin install contextarium@contextarium` (`/cx-brief`)
- **[Antigravity CLI (`agy`)](tools/agy.md):** `npx -y contextarium setup-agy` (full plugin bundle + `/cx-brief`)
- **[Grok Build CLI (`grok`)](tools/cursor.md#grok-build-cli):** `grok mcp add` + `setup-skills grok` (`/cx-brief`)
- **[Devin CLI (`devin`)](tools/windsurf.md#devin-cli):** `devin mcp add` + `setup-skills devin` (`/cx-brief`)

Using a different MCP CLI? See the generic `mcpServers` config and `--dir` skill installer in [MCP Reference](MCP.md).

## Zero-AI terminal scripts

When an IDE canvas has its loopback bridge enabled (`~/.contextarium/active-bridge.json`, supporting multiple concurrent IDE windows matched by workspace path or `--window`), you can push panels, diffs, graphs, and live GitHub PRs directly from your shell with **zero AI calls**:

```sh
npx -y contextarium status --all    # list all active IDE bridge windows
npx -y contextarium diff            # map uncommitted git changes against HEAD
npx -y contextarium pr --once       # one-shot PR sync (Snapshot mode, log tails, Copy-for-chat prompts)
npx -y contextarium pr              # live polling PR watcher (Live mode, adaptive compact/full layout)
npx -y contextarium inspect         # inspect workspace JSON, prContext, and diagnostics
npx -y contextarium card --id notes --title "Status" --text "All checks green"
npx -y contextarium graph data.json
npx -y contextarium control focus notes
```

- Browse the [live browser examples](examples/) to explore pan, zoom, and Story Beats with zero install.
- See [Advanced Features](ADVANCED.md) for live PR polling (`pr`), persistent `.bridge.json` CLI watchers (`bridge`), named boards (`~/.contextarium/boards/`), and offline or narrated HTML export (`export-html` + `runtime/narrate.py`).
- See [MCP Reference](MCP.md) for all 6 exposed MCP tools.
