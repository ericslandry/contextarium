---
name: cx
description: "Plain-English shorthand to drive the Contextarium spatial canvas (visualize, tidy, clear, steer the camera, or toggle auto mode)."
argument-hint: "<topic, layout change, or canvas instruction>"
---

# Drive Contextarium (`/cx`)

Interpret the user's plain-English request, open the Contextarium canvas first if it is not open yet, and call the matching Contextarium Canvas tool directly, keeping your chat confirmation concise:

- **Visualize, map, explain, diagram, or tidy:** Call `request_visualization` with a clear `intent` and relevant `context` from the current conversation.
- **Direct canvas control (clear, focus, overview, play/pause/step):** Call `control_canvas` immediately without starting a background model run.
- **Named board snapshots (save, list, load, or delete boards):** Call `manage_boards` immediately without starting a background model run.
- **Automatic composition mode (`off`, `smart`, `always`):** Call `set_automatic_composition`.
- **No arguments:** Call `inspect_workspace` and briefly summarize what is on the canvas plus the dedicated `/cx-*` skills (`cx-brief`, `cx-lab`, `cx-compare`, `cx-pr`, `cx-bridge`, `cx-narrate`, `cx-feedback`).
