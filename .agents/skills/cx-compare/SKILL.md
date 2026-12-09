---
name: cx-compare
description: Build a side-by-side spatial comparison on the Contextarium canvas over MCP with clickable links highlighting trade-offs.
---

# Side-by-side spatial comparison (`/cx-compare`)

1. Call `inspect_workspace` on the `contextarium` MCP server to inspect existing panels and load the authoring guide (`guide`).
2. When your host supports background subagents, delegate authoring immediately so chat stays unblocked (`< 5s`). Compose a side-by-side spatial contrast with balanced `.ct-plate` panels (140–240px open terrain), clickable `links` highlighting tensions, trade-offs, and shared boundaries, wired `.ct-btn` / `data-select` linked brushing or `data-ct-stepper` synced turns, and quiet `.ct-meta` annotations following `guide`.
3. Publish via `commit_workspace`, verify with `inspect_workspace.diagnostics` and `capture_canvas`, and reply concisely (plus `canvasUrl` if `mode === "local-browser"`).
