---
name: cx-brief
description: Build a 4–5 stop guided Story Beat walkthrough in Contextarium ready for Play mode.
argument-hint: "<topic>"
---

# Guided Story Beat walkthrough (`/cx-brief`)

Check `inspect_workspace` first: if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, skip `open_canvas` (never invent a fresh `instanceId`, which opens a duplicate tab). Then call `request_visualization` with `strategy: "parallel"`, relevant context from the current conversation, and an `intent` requesting a **4–5 stop guided Story Beat walkthrough (`beats`)** in Contextarium, always including panel #1 as the first panel stop (never skipping from Overview straight to panel #2), ready for `▶ Play` film mode, with clean `links` and concise `caption` + optional spoken `narration` lines for each stop. Keep your chat reply brief.
