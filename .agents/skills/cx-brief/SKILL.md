---
name: cx-brief
description: Build a 4-5 stop guided Story Beat walkthrough on the Contextarium spatial canvas over MCP, ready for Play mode.
---

# Guided Story Beat walkthrough (`/cx-brief`)

1. Call `inspect_workspace` on the `contextarium` MCP server to inspect existing panels and load the canonical authoring guide (`guide`).
2. Compose a **4-5 stop guided Story Beat walkthrough** (`beats` with concise one-line `caption` and optional spoken `narration` lines) with curved `links` and distinct spatial landmarks following `guide` (always include panel #1 as the first panel stop in `beats` rather than skipping from Overview straight to panel #2; plain local CSS without `@scope`; every non-null `focusId`, `beat.id`, `link.from`, and `link.to` must reference an existing or upserted composition ID).
3. Publish via `commit_workspace` and reply concisely summarizing the stops (and include `canvasUrl` if `mode === "local-browser"`).
