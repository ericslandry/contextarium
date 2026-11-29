---
name: cx
description: Fast shorthand to drive the Contextarium spatial canvas (map, brief, lab, compare, tidy, focus, play, pause, auto, clear, pr, bridge).
argument-hint: "[map|brief|lab|compare|tidy|focus|play|pause|auto|clear|pr|bridge] [topic, PR, or cli]"
---

# Drive Contextarium with `/cx`

Interpret the user's shorthand command and invoke the matching Contextarium Canvas action directly. Keep your chat confirmation concise.

## Instant canvas controls (no background model run)

- **`focus <panel>`**: Call `control_canvas` with `{ "action": "focus", "targetId": "<panel>" }`. If the target is `overview`, `all`, or omitted, call `{ "action": "overview" }`.
- **`overview`**: Call `control_canvas` with `{ "action": "overview" }`.
- **`play [step]`**: Call `control_canvas` with `{ "action": "play" }` (pass 0-based `beatIndex` if a 1-based step number was given).
- **`pause`**: Call `control_canvas` with `{ "action": "pause" }`.
- **`step <n>`**: Call `control_canvas` with `{ "action": "step", "beatIndex": <n - 1> }`.
- **`clear`**: Call `control_canvas` with `{ "action": "clear" }`.
- **`auto [smart|always|off]`**: Call `set_automatic_composition` with `{ "mode": "<mode>" }`. Default to `"smart"` when no mode is specified.
- **`pr <number|url> [--once|--interval <s>]`**: Enable the external bridge via `configure_external_bridge({ "enabled": true })` and give the user the ready-to-run live PR watcher command (`CONTEXTARIUM_URL=<url> CONTEXTARIUM_TOKEN=<token> node prototype/runtime/push.mjs pr <number|url>`) which uses `gh api` with ETag (`If-None-Match`) caching to stream live commits, CI checks, changed file areas, and review comments to the canvas with zero LLM calls. Offer to run a `--once` sync right away or start watching in the background under normal Copilot permissions.
- **`narrate [html-file]`**: Guide or run OS-agnostic neural voice narration for an exported playable HTML file (`python prototype/runtime/narrate.py <explainer.html>` with `pip install edge-tts`). If the current workspace lacks spoken `narration` lines on its `beats`, offer to enrich the beats first before exporting.
- **`bridge [on|off|status]`**: Call `configure_external_bridge` (`{ "enabled": true }` for `on`, `{ "enabled": false }` for `off`, `{}` for `status`). When enabled, show the `CONTEXTARIUM_URL` and `CONTEXTARIUM_TOKEN` snippet.

## Deterministic external integration (`bridge integrate <cli-or-source> <goal>`)

When the user asks to integrate an external CLI, database, or system of record (for example, `/cx bridge integrate neo4jctl track edge changes to nodeid 1234`), synthesize a **deterministic local adapter script** that drives Contextarium directly with zero LLM calls at runtime:

1. **Enable the bridge** by calling `configure_external_bridge({ "enabled": true })` to obtain the session's loopback `url` (`http://127.0.0.1:<port>/api`) and bearer `token`.
2. **Inspect the source CLI safely** using read-only commands (`<cli> --help`, subcommand help, or a read-only sample query) under normal Copilot approval so the script parses its real output format accurately. Never run destructive or mutating commands against the system of record.
3. **Pick an installed runtime** available on the user's machine (PowerShell, Python 3, or Node.js) with zero third-party package dependencies where possible.
4. **Write a clean, self-contained adapter script** (for example under `.contextarium/bridges/<slug>.(py|ps1|mjs)` unless the user specifies another path) with these requirements:
   - Read `CONTEXTARIUM_URL` and `CONTEXTARIUM_TOKEN` from environment variables (never hardcode the session token in source files).
   - Support `--once` (single sync) and `--interval <seconds>` (continuous watch loop), diffing each poll against the previous snapshot to highlight added, removed, and changed items and skipping `commit` when nothing changed.
   - Use stable, namespaced composition IDs (such as `sor-<slug>-...`) so the external feed coexists cleanly with Copilot-authored compositions on the same canvas.
   - Send loopback HTTP requests with `Authorization: Bearer <token>`, `Content-Type: application/json`, and **no `Origin` header**:
     - `GET <url>/workspace` — inspect existing compositions, `links`, `beats`, and `presentation`.
     - `POST <url>/status` — `{ "kind": "busy" | "idle" | "notice" | "error", "text": "...", "detail": "..." }` to drive the canvas progress sweep while polling.
     - `POST <url>/commit` — `{ "upsert": [{ id, title, x, y, width, height, scale, opacity, z, parent, html, css, js }], "remove": [...], "links": [{ from, to, label }], "beats": [{ id, caption }], "focusId": "<id>" | null }`. Lean on built-in `.ct-stage`, `.ct-sheet`, `.ct-callout`, `.ct-eyebrow`, `.ct-lead`, `.ct-grid`, `.ct-pill`, `.ct-lod-far`, `.ct-lod-detail` classes and `data-focus` links for crisp spatial visuals.
     - `POST <url>/control` — `{ "action": "focus" | "overview" | "play" | "pause" | "step" | "clear", "targetId"?, "beatIndex"? }`.
   - Handle transient CLI errors gracefully by posting an error status without crashing the watch loop, and exit cleanly if the bridge returns `401` or `404` (session closed or bridge disabled).
5. **Deliver a ready-to-run command** showing the script path, the shell snippet exporting `CONTEXTARIUM_URL` and `CONTEXTARIUM_TOKEN`, and both one-shot and watch invocations. Offer to run a single `--once` verification pull if the user wants.

## Spatial composition verbs (background worker)

For the verbs below, call `request_visualization` with a clear `intent` and relevant `context` from the current conversation:

- **`map <topic>`**: Request a borderless spatial architecture or concept map using auto-routing `links` and nested `scale` detail (`data-lod`).
- **`brief <topic>`**: Request a 4–5 stop guided Story Beat walkthrough (`beats`) ready for `▶ Play` film mode.
- **`lab <question>`**: Request an interactive `.ct-sheet` simulation with sliders, step/run controls, and live readouts so the user can test trade-offs hands-on.
- **`compare <A> vs <B>`**: Request a side-by-side spatial contrast with `links` highlighting tensions, trade-offs, and shared boundaries.
- **`tidy`**: Request curating the current workspace — prune obsolete clutter, fade ruled-out ideas, and consolidate scattered notes while keeping key landmarks recognizable.
- **`<any other text>`**: Treat the entire argument as the visualization `intent` and call `request_visualization`.

If the user passes no arguments at all, call `inspect_workspace` and briefly summarize what is on the canvas plus the available `/cx` verbs.
