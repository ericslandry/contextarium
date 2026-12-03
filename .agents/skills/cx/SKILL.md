---
name: cx
description: Plain-English shorthand to drive the Contextarium spatial canvas over MCP (visualize, tidy, clear, steer camera, or manage named boards).
---

# Drive Contextarium (`/cx`)

Drive the user's open Contextarium spatial canvas using the `contextarium` MCP server tools (`inspect_workspace`, `commit_workspace`, `control_canvas`, `manage_boards`, `sync_pr`):

1. Always call `inspect_workspace` first to read the current panels, camera presentation, diagnostics, `guide` (`runtime/AUTHORING.md`), and connection `mode` (`ide-bridge` when connected to the IDE tab, or `local-browser` with a `canvasUrl` if the IDE loopback bridge is off).
   - If `mode === "local-browser"` and the user wants panels inside their IDE tab, mention they can run **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge`) once so future calls stream straight into their IDE tab.
2. Match the user's request:
   - **Visualize, map, explain, diagram, or tidy:** Author a clean HTML/CSS/SVG/JS revision strictly following `guide` (`runtime/AUTHORING.md`, plain local CSS without `@scope`, valid `beats` and `links` IDs, respecting `presentation.pinnedIds` and pruning `presentation.dismissedIds`), and publish via `commit_workspace`.
   - **Direct canvas control (clear, focus, overview, play, pause, step):** Call `control_canvas` directly.
   - **Named boards (save, list, load, delete):** Call `manage_boards` directly.
   - **No arguments:** Summarize the current panels, `mode`, and available `/cx*` skills (`/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-boards`, `/cx-narrate`).
