---
name: cx-compare
description: Build a side-by-side spatial comparison in Contextarium with links highlighting tensions and trade-offs.
argument-hint: "<A> vs <B>"
---

# Side-by-side spatial comparison (`/cx-compare`)

Check `inspect_workspace` first: if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, skip `open_canvas` (never invent a fresh `instanceId`, which opens a duplicate tab). Then call `request_visualization` with `strategy: "parallel"`, relevant context from the current conversation, and an `intent` requesting a **side-by-side spatial contrast** in Contextarium using clickable `links` to highlight tensions, trade-offs, and shared boundaries between the compared options. Keep your chat reply brief.
