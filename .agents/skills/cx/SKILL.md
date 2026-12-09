---
name: cx
description: Plain-English shorthand to drive the Contextarium spatial canvas over MCP (visualize, tidy, clear, steer camera, or manage named boards).
---

# Drive Contextarium (`/cx`)

Drive the user's open Contextarium spatial canvas using the `contextarium` MCP server tools (`inspect_workspace`, `commit_workspace`, `control_canvas`, `capture_canvas`, `manage_boards`, `sync_pr`):

1. Always call `inspect_workspace` first to read the current panels, camera presentation, diagnostics, `capabilities`, `guide` (`runtime/AUTHORING.md`), and connection `mode` (`ide-bridge` when connected to the IDE tab, or `local-browser` with a `canvasUrl` if the IDE loopback bridge is off).
   - If `mode === "local-browser"` and the user wants panels inside their IDE tab, mention they can run **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge`) once so future calls stream straight into their IDE tab.
2. Match the user's request cleanly and keep chat responsive (`< 5s` blocked for visual authoring):
   - **Direct canvas control (clear, focus, overview, play, pause, step):** Call `control_canvas` immediately.
   - **Named boards (save, list, load, delete):** Call `manage_boards` immediately.
   - **GitHub PR sync:** Call `sync_pr` immediately.
   - **No arguments:** Summarize the current panels, `mode`, and available `/cx*` skills (`/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-boards`, `/cx-narrate`).
   - **Visualize, map, explain, diagram, or tidy:**
     - **Hosts with background subagents (e.g. Antigravity):** Launch a background coordinator subagent right away so chat unblocks in `< 5s` (include `canvasUrl` if `mode === "local-browser"`). For multi-panel boards (3+ panels), use **Smart Art Director → Parallel Fast Panel Authors**:
       1. The **Art Director** commits a lean spatial skeleton first (panel IDs, titles, 140–240px open terrain geometry, multiscale `scale` + `parent`, `beats` starting with panel #1, `links`, lightweight `.ct-plate` landmark placeholders, plus a compact **Shared Story Contract** locking the exact concrete example entities, shared `data-ct-stepper` group, and 1-line step/turn progression) with `status: { kind: "busy", text: "Authoring panels", detail: "Skeleton ready" }` for fast First Paint.
       2. Spawn **parallel `flash` panel authors** (1 per panel), passing the **Shared Story Contract** verbatim to every worker so linked panels tell the exact same story. Enrich each panel's `{ id, html, css, js }` incrementally via `commit_workspace({ upsert: [{ id, html, css, js }], status: { kind: "busy", ... } })`, using built-in `.ct-btn`, `.ct-meta`, `.ct-tag`, `.ct-pulse`, `.ct-signal-flow`, `.ct-draw`, and incremental `data-ct-stepper` (`data-step-min` / compact HTML+SVG cards instead of triplicating full SVG trees) to keep panels lean and fast.
       3. Before finishing, check `inspect_workspace.diagnostics` and call `capture_canvas` (overview + dense panels) to verify framing, contrast, zero text/SVG overlap, and wired buttons, fix any flaws, and commit a final `status: { kind: "notice", text: "Workspace ready" }`.
     - **Thin MCP hosts without subagents:** Commit incrementally panel-by-panel with `status: { kind: "busy", ... }` (or `POST /api/compose` if `capabilities.compose` is `true`), then verify with `capture_canvas`.
