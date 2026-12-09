---
name: cx-brief
description: Build a 4-5 stop guided Story Beat walkthrough on the Contextarium spatial canvas over MCP, ready for Play mode.
---

# Guided Story Beat walkthrough (`/cx-brief`)

1. Call `inspect_workspace` on the `contextarium` MCP server to inspect existing panels, diagnostics, and load the canonical authoring guide (`guide`).
2. Keep chat responsive (`< 5s` blocked): when your host supports background subagents, delegate authoring immediately so chat returns right away. For 3+ stops, act as **Smart Art Director → Parallel Fast Panel Authors**:
   - First commit the spatial skeleton (140–240px open terrain, multiscale `scale: 0.25–0.45` + `parent` depth, `.ct-lod-stack`, curved `links`, and **4–5 Story Beats** starting with panel #1—never skipping from Overview straight to panel #2—with `reveal`/`focusSelector`/`region` choreography where helpful) with `status: { kind: "busy", text: "Authoring walkthrough", detail: "Skeleton ready" }`.
   - Enrich each panel in parallel via `commit_workspace({ upsert: [{ id, html, css, js }], status: { kind: "busy", ... } })`, using `.ct-plate`, `.ct-btn` vs. quiet `.ct-meta`/`.ct-tag`, `.ct-signal-flow`/`.ct-draw`, and `data-ct-stepper` per `guide`.
3. Verify `inspect_workspace.diagnostics` and call `capture_canvas` (overview + dense panels) to catch any overlap, contrast, or clipping issues before marking `status: { kind: "notice", text: "Walkthrough ready" }`, and report `canvasUrl` if `mode === "local-browser"`.
