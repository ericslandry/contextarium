---
name: cx-lab
description: Build an interactive Contextarium simulation panel with sliders, controls, and live readouts.
argument-hint: "<question or system to simulate>"
---

# Interactive simulation lab (`/cx-lab`)

Check `inspect_workspace` first: if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, skip `open_canvas` (never invent a fresh `instanceId`, which opens a duplicate tab). Then call `request_visualization` with relevant context from the current conversation and an `intent` requesting an **interactive `.ct-sheet` simulation** in Contextarium with sliders, step/run controls, and live readouts so the user can test trade-offs hands-on directly in the canvas. Keep your chat reply brief.
