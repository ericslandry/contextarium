---
name: cx-narrate
description: Export the live Contextarium canvas (or take an existing HTML file) and embed synced neural MP3 voice narration via runtime/narrate.py.
---

# Export & narrate playable HTML (`/cx-narrate`)

1. If the user passed an existing `.html` file path, skip export and narrate it directly in step 3.
2. Otherwise, call `inspect_workspace` via the `contextarium` MCP server to verify the canvas has Story Beats, then export the live canvas via `runtime/push.mjs export-html <out.html>` (automatically reading `~/.contextarium/active-bridge.json`).
3. Run `python runtime/narrate.py "<explainer.html>"` (or `--out "<target.html>"`).
4. Always report the **full absolute path** to the generated narrated HTML file and the narration duration.
