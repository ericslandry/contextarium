---
name: cx-pr
description: Sync the current branch GitHub PR (or target PR number/URL, or stop) onto the Contextarium canvas with zero AI calls over MCP.
---
# Live GitHub PR canvas sync (`/cx-pr`)

1. If the user asked to stop (`/cx-pr stop`), call `sync_pr` with `{ action: "stop" }`. Otherwise call `sync_pr` with `{ target, cwd }` (omit `target` to auto-detect the current branch's PR via `gh`).
2. Read structured `prContext` from `inspect_workspace` whenever you need failing checks, log tails, or review comment excerpts in chat (panels never dispatch native commands; users can also use the browser-local **Copy for chat** buttons on cards).
3. Reply concisely confirming the synced PR number, repository, and canvas mode (and include `canvasUrl` if `mode === "local-browser"`).
