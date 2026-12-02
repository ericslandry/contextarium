---
name: cx-pr
description: Sync the current branch's PR (or a specific PR number/URL) to the Contextarium canvas immediately and stream live commits, CI checks, changed files with diff previews, and inline/general review comments with zero AI calls.
argument-hint: "[number|url] [--once|--interval <s>]"
---

# Live GitHub PR canvas sync (`/cx-pr`)

Run the entire PR sync and watcher yourself under normal Copilot permissions. **Do not** print a manual shell command for the user to run, **do not** ask first, and **never** ask the user to copy/paste a token:

1. Check `inspect_workspace` first: if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, do not open a duplicate instance (never invent a fresh `instanceId`). Then call `configure_external_bridge({ "enabled": true })` to obtain `{ url, token, pushScript, nodeExecutable }`.
2. Immediately execute a one-shot sync (`--once`) with your shell tool so the PR appears on the canvas right away, passing `CONTEXTARIUM_URL` and `CONTEXTARIUM_TOKEN` via environment variables (never echoing the raw token to the user). If the user omitted `<number|url>`, omit it from the command too (`push.mjs pr` auto-detects the current branch's PR via `gh pr view`):
   - PowerShell: `$env:CONTEXTARIUM_URL='<url>'; $env:CONTEXTARIUM_TOKEN='<token>'; & '<nodeExecutable>' '<pushScript>' pr [number|url] --once`
   - Bash/sh: `CONTEXTARIUM_URL='<url>' CONTEXTARIUM_TOKEN='<token>' '<nodeExecutable>' '<pushScript>' pr [number|url] --once`
   (Pass `--repo <owner/repo>` if the current working directory is not inside the PR's git repo.)
3. Unless the user explicitly passed `--once`, immediately start the continuous live watcher in the background with the same environment variables (`'<nodeExecutable>' '<pushScript>' pr [number|url]` plus `--interval <s>` if requested; omit `--once`) so new commits, CI checks, changed files/diffs, and inline + general review comments stream to the canvas automatically with zero LLM calls and ETag (`304`) caching.
4. Reply concisely confirming which PR is rendered on the canvas and whether the background watcher is running (keep the raw token out of your chat message).
