---
name: go
description: Drive the Contextarium spatial canvas in plain English — visualize a topic, build a guided walkthrough or interactive lab, tidy, clear, or toggle automatic mode.
argument-hint: "<topic, layout change, or canvas instruction>"
---

# Drive Contextarium (`/cx:go`)

Interpret the user's plain-English request and call the matching Contextarium Canvas tool directly, keeping your chat confirmation concise:

- **Visualize, map, explain, compare, simulate, or tidy:** Call `request_visualization` with a clear `intent` and relevant `context` from the current conversation.
- **Direct canvas control (clear, focus, overview, play/pause/step):** Call `control_canvas` immediately without starting a background model run.
- **Automatic composition mode (off, smart, always):** Call `set_automatic_composition`.
- **No arguments:** Call `inspect_workspace` and briefly summarize what is currently on the canvas.
