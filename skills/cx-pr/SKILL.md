---
name: cx-pr
description: Sync the current branch's PR (or a specific PR number/URL) to the Contextarium canvas immediately with adaptive layout, failed CI log tails when available, browser-local **Copy for chat** buttons, and structured `prContext` exposed via `inspect_workspace`, and zero AI calls.
argument-hint: "[number|url|stop] [--once|--interval <s>]"
---
# Live GitHub PR canvas sync (`/cx-pr`)

Run the entire PR sync and watcher yourself under normal Copilot permissions. **Do not** print a manual shell command for the user to run, **do not** ask first, and **never** ask the user to copy/paste a token:

- If the user asks to **stop** (`/cx-pr stop`), terminate any background `push.mjs pr` watcher you started and report that live PR polling has stopped.
- Otherwise:
  1. Check `inspect_workspace` first: if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, do not open a duplicate instance (never invent a fresh `instanceId`). Then call `configure_external_bridge({ "enabled": true })` to obtain `{ url, registryPath, pushScript, nodeExecutable }` (this updates `~/.contextarium/active-bridge.json` with `0600` permissions so `push.mjs` authenticates automatically without exposing the bearer token in chat or shell history).
  2. Immediately execute a one-shot sync (`--once`) with your shell tool so the PR appears on the canvas right away (adaptive layout, failed CI log tails when available, browser-local **Copy for chat** buttons, and structured `prContext` exposed via `inspect_workspace`). If the user omitted `<number|url>`, omit it from the command too (`push.mjs pr` auto-detects the current branch's PR via `gh pr view`):
     - PowerShell: `& '<nodeExecutable>' '<pushScript>' pr [number|url] --once`
     - Bash/sh: `'<nodeExecutable>' '<pushScript>' pr [number|url] --once`
     (Pass `--repo <owner/repo>` if the current working directory is not inside the PR's git repo.)
  3. Unless the user explicitly passed `--once`, immediately start the continuous live watcher in the background (`'<nodeExecutable>' '<pushScript>' pr [number|url]` plus `--interval <s>` if requested; omit `--once`) so new commits, CI checks + log tails, changed files/diffs, and inline + general review comments stream to the canvas automatically with zero LLM calls and ETag (`304`) caching.
  4. Reply concisely confirming which PR is rendered on the canvas and whether the background watcher is running (`Live` vs. `Snapshot`).
