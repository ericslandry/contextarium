---
name: cx-pr
description: Sync a GitHub PR to the Contextarium canvas immediately and stream live commits, CI checks, changed files, and review activity with zero AI calls.
argument-hint: "<number|url> [--once|--interval <s>]"
---

# Live GitHub PR canvas sync (`/cx-pr`)

Run the entire PR sync and watcher yourself under normal Copilot permissions — **do not** print a manual shell command for the user to run, **do not** ask first, and **never** ask the user to copy/paste a token:

1. Call `configure_external_bridge({ "enabled": true })` to obtain `{ url, token, pushScript, nodeExecutable }`.
2. Immediately execute a one-shot sync (`--once`) with your shell tool so the PR appears on the canvas right away, passing `CONTEXTARIUM_URL` and `CONTEXTARIUM_TOKEN` via environment variables (never echoing the raw token to the user):
   - PowerShell: `$env:CONTEXTARIUM_URL='<url>'; $env:CONTEXTARIUM_TOKEN='<token>'; & '<nodeExecutable>' '<pushScript>' pr <number|url> --once`
   - Bash/sh: `CONTEXTARIUM_URL='<url>' CONTEXTARIUM_TOKEN='<token>' '<nodeExecutable>' '<pushScript>' pr <number|url> --once`
   (Pass `--repo <owner/repo>` if the current working directory is not inside the PR's git repo.)
3. Unless the user explicitly passed `--once`, immediately start the continuous live watcher in the background with the same environment variables (`'<nodeExecutable>' '<pushScript>' pr <number|url>` plus `--interval <s>` if requested; omit `--once`) so new commits, CI checks, changed files, and review comments stream to the canvas automatically with zero LLM calls and ETag (`304`) caching.
4. Reply concisely confirming the PR is rendered on the canvas and whether the background watcher is running (keep the raw token out of your chat message).
