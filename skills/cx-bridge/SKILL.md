---
name: cx-bridge
description: Toggle Contextarium's opt-in local loopback API bridge, manage persistent bridge manifests, or launch a live zero-AI watcher for any CLI or system of record.
argument-hint: "[on|off | list | run <name> | <cli or source> <what to track> [--once]]"
---

# Contextarium external bridge (`/cx-bridge`)

## Status, toggle, or saved bridges

- **No arguments (or `status`):** Call `configure_external_bridge({})` and report bridge status plus any saved manifests via `node "<pushScript>" bridge list`.
- **`on`:** Check `inspect_workspace` first; if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`, never inventing a fresh `instanceId`). Then call `configure_external_bridge({ "enabled": true })` to enable the loopback bridge (which also updates `~/.contextarium/active-bridge.json` for automatic discovery/reconnection).
- **`off`:** Call `configure_external_bridge({ "enabled": false })` to disable the bridge, revoke the session token, and clear the active bridge registry entry.
- **`list`:** Run `node "<pushScript>" bridge list` to show saved user-scope (`~/.contextarium/bridges/*.bridge.json`) and repo-scope (`.contextarium/bridges/*.bridge.json`) manifests.
- **`run <name> [--once] [--interval <s>] [--allow-repo-bridge]`:** Check `inspect_workspace` first; if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`, never inventing a fresh `instanceId`). Ensure the bridge is enabled (`configure_external_bridge({ "enabled": true })`), run a `--once` verification via `node "<pushScript>" bridge run <name> --once` (user bridges in `~/.contextarium/bridges/` take precedence; repo-scoped `.contextarium/bridges/*.bridge.json` manifests require explicit `--allow-repo-bridge` opt-in after inspecting the command), and unless `--once` was requested, launch `node "<pushScript>" bridge run <name>` in the background (it auto-discovers the active bridge and auto-reconnects if the canvas server restarts).

## Data-shape-first CLI / system-of-record bridge (`<cli or source> <what to track>`)

Follow this four-step workflow to wire up a reusable, zero-AI live bridge:

### 1. Inspect schema/ontology AND sample data to classify the data shape
- Check `inspect_workspace` first; if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`, never inventing a fresh `instanceId`). Then enable the bridge via `configure_external_bridge({ "enabled": true })` to obtain `{ url, registryPath, pushScript, nodeExecutable }` (`push.mjs` reads the bearer token directly from `~/.contextarium/active-bridge.json`).
- Run read-only commands (`<cli> --help`, subcommand help, **any schema/ontology command** such as `<cli> schema --json`, and a read-only sample query) under normal Copilot approval. Never run destructive or mutating commands.
- **Inspect the schema even when the live store is empty or sparse** so you model the real entity and relationship types instead of falling back to flat status cards.
- Classify the data shape: **graph** (entities + relationships), **tabular** (rows/columns), **timeline** (chronological events), or **custom** spatial architecture.

### 2. Choose persistent manifest + built-in renderer (preferred) or custom spatial script
- **Preferred for graph, tabular, or timeline JSON sources:** Save a persistent bridge manifest (`~/.contextarium/bridges/<slug>.bridge.json` for user scope, or `.contextarium/bridges/<slug>.bridge.json` for repo scope) via `push.mjs bridge save`:
  ```json
  {
    "format": "contextarium-bridge",
    "version": 1,
    "name": "my-graph",
    "title": "My Knowledge Graph",
    "command": ["my-cli", "export", "--json"],
    "schemaCommand": ["my-cli", "schema", "--json"],
    "renderer": "graph",
    "interval": 15,
    "ontology": {
      "nodes": {
        "Service": { "color": "#f0b44c", "shape": "hexagon", "panel": true, "titleField": "name", "summaryField": "summary" }
      },
      "edges": {
        "DEPENDS_ON": { "color": "#7fb0da", "style": "dashed", "label": "depends on" }
      }
    }
  }
  ```
  - Supported `renderer` values: `"graph"` (hybrid interactive SVG hero graph + `.ct-lod-stack` type-grouped satellite panels + ontology legend + linked brushing + persistent diff/recency badges), `"table"`, `"timeline"`, or `"raw"` (when a script emits a full Contextarium commit JSON).
  - If the source CLI outputs custom JSON that needs light normalization into `{ nodes, edges }` / `{ rows }` / `{ events }`, write a tiny zero-dependency adapter script that prints normalized JSON to stdout and point `manifest.command` at it (`["node", "/path/to/adapter.mjs"]`).
- **For custom spatial layouts (`renderer: "raw"` or standalone script):** Treat the canvas as spatial terrain, not a grid of identical cards. Use hero + satellite panels with `.ct-lod-stack`, cross-panel selection via `lifecycle.on('select', ...)` / `data-select`, and persistent item-level recency cues.

### 3. Accurate Contextarium `/api/*` & CSS token contract cheat sheet
- **Theme tokens (Contextarium is DARK-THEMED):**
  - `--ct-bg`: `#0b0f16` (deep dark canvas background)
  - `--ct-surface`: `#121a26` (elevated dark panel surface)
  - `--ct-border`: `#283346` (subtle border)
  - `--ct-fg`: `#ece5d6` (light primary text)
  - `--ct-fg-muted`: `#8d97a8` (secondary text)
  - `--ct-accent`: `#f0b44c` (brass amber highlight)
  - `--ct-info`: `#7fb0da`, `--ct-warn`: `#d27a45`, `--ct-success`: `#5ccb8a`
- **Built-in utility classes:** `.ct-panel` (dark elevated panel), `.ct-sheet` (warm light parchment panel with dark text `#19222d`), `.ct-stage`, `.ct-callout`, `.ct-eyebrow`, `.ct-lead`, `.ct-grid`, `.ct-pill`, and turnkey semantic zoom `.ct-lod-stack` (`<div class="ct-lod-far">...</div>` + `<div class="ct-lod-detail">...</div>`).
- **Cross-panel linked brushing:** Use `data-select="<key>"`, `data-focus="<panelId>"`, `lifecycle.select(key)`, `lifecycle.focus(panelId, { select: key })`, `lifecycle.emit(event, payload)`, and `lifecycle.on(event, handler)`.
- **Loopback HTTP endpoints** (`Authorization: Bearer <token>`, `Content-Type: application/json`, **no `Origin` header**):
  - `GET <url>/workspace` → `{ "workspace": { "generation", "revision", "compositions": [...], "beats": [...], "links": [...] }, "presentation": {...}|null, "diagnostics": [{ "id", "kind", "message" }] }`
  - `POST <url>/commit` → `{ "upsert": [...], "remove": [...], "removeIfPresent": [...], "ignoreMissingRemovals": true, "links": [{ "from", "to", "label" }], "beats": [{ "id": "<existing-or-upserted-composition-id-or-null>", "caption": "..." }], "focusId": "<id>"|null }`
    - **Important:** `beat.id` (or alias `beat.targetId`) must be an existing/upserted composition ID or `null` for overview; never invent a beat ID.
    - Prefer `removeIfPresent` or `ignoreMissingRemovals: true` for idempotent stateless cleanup.
  - `POST <url>/status` → `{ "kind": "busy" | "idle" | "notice" | "error", "text": "...", "detail": "..." }`
  - `POST <url>/control` → `{ "action": "focus" | "overview" | "play" | "pause" | "step" | "clear", "targetId"?, "beatIndex"? }`

### 4. Verify with `--once`, check diagnostics, and start live background watcher automatically
- Run a `--once` sync immediately (`"<nodeExecutable>" "<pushScript>" bridge run <name> --once`, which auto-discovers `~/.contextarium/active-bridge.json` without exposing the bearer token).
- Call `inspect_workspace` and verify `diagnostics` is empty (no script errors, broken `data-focus` targets, or severe overflow).
- **Unless the user passed `--once`**, launch the live watcher automatically in the background (matching `/cx-pr` zero-copy ergonomics; do not just print a manual command for the user to copy). Report the saved manifest path, rendered summary, and how to re-attach later (`/cx-bridge run <name>`).
