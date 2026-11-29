---
name: cx-bridge
description: Toggle Contextarium's opt-in local loopback API bridge, or wire up a deterministic local watcher script for any CLI or system of record.
argument-hint: "[on|off | <cli or source> <what to track>]"
---

# Contextarium external bridge (`/cx-bridge`)

## Status or toggle (no args, `on`, or `off`)

- **No arguments (or `status`):** Call `configure_external_bridge({})` and report whether the bridge is enabled and its loopback URL.
- **`on`:** Call `configure_external_bridge({ "enabled": true })` and report the loopback `url` and env var names (`CONTEXTARIUM_URL` / `CONTEXTARIUM_TOKEN`).
- **`off`:** Call `configure_external_bridge({ "enabled": false })` to disable the bridge and revoke the session token.

## Deterministic CLI / system-of-record watcher (`<cli or source> <what to track>`)

When given a CLI, database, or system of record and what to track (for example, `/cx-bridge neo4jctl track edge changes to nodeid 1234`), synthesize a **deterministic local watcher script** that updates Contextarium directly with zero LLM calls at runtime:

1. **Enable the bridge** via `configure_external_bridge({ "enabled": true })` to obtain the session's loopback `url` (`http://127.0.0.1:<port>/api`) and bearer `token`.
2. **Inspect the source CLI safely** using read-only commands (`<cli> --help`, subcommand help, or a read-only sample query) under normal Copilot approval so the script parses its real output accurately. Never run destructive or mutating commands against the system of record.
3. **Pick an installed runtime** on the user's machine (PowerShell, Python 3, or Node.js) with zero third-party package dependencies where possible.
4. **Write a clean, self-contained watcher script** (for example under `.contextarium/bridges/<slug>.(py|ps1|mjs)` unless the user specifies another path) with these requirements:
   - Read `CONTEXTARIUM_URL` and `CONTEXTARIUM_TOKEN` from environment variables (never hardcode the session token in source files).
   - Support `--once` (single sync) and `--interval <seconds>` (continuous watch loop), diffing each poll against the previous snapshot to highlight added, removed, and changed items and skipping `commit` when nothing changed.
   - Use stable, namespaced composition IDs (such as `sor-<slug>-...`) so the external feed coexists cleanly with Copilot-authored compositions on the same canvas.
   - Send loopback HTTP requests with `Authorization: Bearer <token>`, `Content-Type: application/json`, and **no `Origin` header**:
     - `GET <url>/workspace` — inspect existing compositions, `links`, `beats`, and `presentation`.
     - `POST <url>/status` — `{ "kind": "busy" | "idle" | "notice" | "error", "text": "...", "detail": "..." }` to drive the canvas progress sweep while polling.
     - `POST <url>/commit` — `{ "upsert": [{ id, title, x, y, width, height, scale, opacity, z, parent, html, css, js }], "remove": [...], "links": [{ from, to, label }], "beats": [{ id, caption }], "focusId": "<id>" | null }`. Lean on built-in `.ct-stage`, `.ct-sheet`, `.ct-callout`, `.ct-eyebrow`, `.ct-lead`, `.ct-grid`, `.ct-pill`, `.ct-lod-far`, `.ct-lod-detail` classes and `data-focus` links for crisp spatial visuals.
     - `POST <url>/control` — `{ "action": "focus" | "overview" | "play" | "pause" | "step" | "clear", "targetId"?, "beatIndex"? }`.
   - Handle transient CLI errors gracefully without crashing the watch loop (only post a canvas error after repeated real failures), and exit cleanly if the bridge returns `401` or `404` (session closed or bridge disabled).
5. **Run a `--once` verification sync immediately** under normal Copilot permissions (passing `CONTEXTARIUM_URL` and `CONTEXTARIUM_TOKEN` via environment variables without echoing the raw token in chat), and summarize the script path and how to run it continuously.
