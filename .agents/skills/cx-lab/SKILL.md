---
name: cx-lab
description: Build an interactive Contextarium simulation panel with live sliders, controls, and readouts over MCP.
---

# Interactive simulation lab (`/cx-lab`)

1. Call `inspect_workspace` on the `contextarium` MCP server to inspect existing panels and load the authoring guide (`guide`).
2. Compose an interactive `.ct-sheet` simulation panel (plus supporting context panels if helpful) with native labeled sliders, buttons, live readouts, and clean `lifecycle.signal` / `lifecycle.onCleanup` JavaScript behavior following `guide`.
3. Publish via `commit_workspace` and reply concisely with what parameters the user can manipulate.
