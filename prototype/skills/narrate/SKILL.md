---
name: narrate
description: Add OS-agnostic neural MP3 voice narration synced to Story Beats on an exported playable Contextarium HTML explainer.
argument-hint: "[explainer.html]"
---

# Narrate an exported playable HTML explainer (`/cx:narrate`)

Add synced neural MP3 voice narration to an exported Contextarium HTML file using `prototype/runtime/narrate.py` (`pip install edge-tts`; works on Windows, macOS, and Linux with no `ffmpeg`):

1. If the user hasn't exported yet, inspect the current workspace (`inspect_workspace`). If its `beats` lack fuller spoken `narration` lines, offer to enrich the `beats` with `request_visualization` first, then export via **⋯ → Export playable HTML** (or via the bridge `push.mjs export-html`).
2. Locate `prototype/runtime/narrate.py` (sibling to `push.mjs` in the plugin package) and run `python "<narrateScript>" "<explainer.html>"` under normal Copilot permissions to synthesize and embed the synced MP3 narration directly into the single HTML file.
3. Report the output file path and duration concisely.
