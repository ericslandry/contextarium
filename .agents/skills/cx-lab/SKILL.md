---
name: cx-lab
description: Build an interactive Contextarium simulation panel with live sliders, controls, and readouts over MCP.
---

# Interactive simulation lab (`/cx-lab`)

1. Call `inspect_workspace` on the `contextarium` MCP server to inspect existing panels and load the authoring guide (`guide`).
2. When your host supports background subagents, delegate authoring immediately so chat stays unblocked (`< 5s`). Compose an interactive `.ct-sheet` simulation panel (plus supporting context `.ct-plate` panels if helpful) with native labeled sliders, wired `.ct-btn` controls, quiet `.ct-meta` readouts, `.ct-signal-flow`/`.ct-draw` SVG feedback, and clean `lifecycle.signal` / `lifecycle.onCleanup` JavaScript following `guide`.
3. Publish via `commit_workspace`, verify with `inspect_workspace.diagnostics` and `capture_canvas`, and reply concisely with what parameters the user can manipulate (plus `canvasUrl` if `mode === "local-browser"`).
