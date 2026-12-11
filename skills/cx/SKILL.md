---
name: cx
description: Plain-English shorthand to drive the Contextarium spatial canvas (visualize, tidy, clear, steer the camera, or toggle auto mode).
argument-hint: "<topic, layout change, or canvas instruction>"
---
# Drive Contextarium (`/cx`)

Interpret the user's plain-English request. First check `inspect_workspace`: if `canvasOpen` is `false`, call `open_canvas` using `recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, do **not** open a new canvas instance (only focus using `openInstanceIds[0]` if needed, and never invent a fresh `instanceId`). Then call the matching Contextarium Canvas tool directly, keeping your chat confirmation concise:

- **Visualize, map, explain, diagram, or tidy:** Call `request_visualization` with a clear `intent`, relevant `context` from the current conversation, and `strategy: "parallel"` for multi-panel architectures/walkthroughs/comparisons (or omit/`"auto"` for single-panel requests).
- **Direct canvas control (clear, focus, overview, play/pause/step):** Call `control_canvas` immediately without starting a background model run.
- **Named board snapshots (save, list, load, or delete boards):** Call `manage_boards` immediately without starting a background model run.
- **Automatic composition mode (`off`, `smart`, `always`):** Call `set_automatic_composition`.
- **Session usage & opt-in budget:** Call `inspect_workspace` to report `sessionUsage` (AIU/run totals and budget status), or `set_usage_budget` (`maxRuns`, `maxNanoAiu`, `resetUsage`; `0` or `null` clears) when the user wants to set, inspect, or clear a session cap.
- **No arguments:** Call `inspect_workspace` and briefly summarize what is on the canvas (plus `sessionUsage`) and the dedicated `/cx-*` skills (`cx-brief`, `cx-lab`, `cx-compare`, `cx-pr`, `cx-bridge`, `cx-narrate`, `cx-feedback`).
