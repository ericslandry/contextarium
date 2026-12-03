---
name: cx-pr
description: Sync the current branch GitHub PR (or target PR number/URL) onto the Contextarium canvas with zero AI calls over MCP.
---

# Live GitHub PR canvas sync (`/cx-pr`)

1. Call the `contextarium` MCP tool `sync_pr` with `{ target, cwd }` (omit `target` to auto-detect the current branch's PR via `gh`).
2. Reply concisely confirming the synced PR number, repository, and canvas mode (and include `canvasUrl` if `mode === "local-browser"`).
