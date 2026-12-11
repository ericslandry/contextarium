---
name: cx-narrate
description: Export the live Contextarium canvas (or take an existing HTML file) and embed neural MP3 voice narration via Microsoft Edge cloud TTS (asks before sending text to cloud).
---
# Export & narrate playable HTML (`/cx-narrate`)

1. **Disclose cloud TTS egress and confirm first:** Tell the user that `runtime/narrate.py` sends Story Beat captions and `narration` text to **Microsoft Edge's cloud text-to-speech service (`edge-tts`)** (not suitable for confidential boards; offline **Silent HTML** or built-in **Browser voice** alternatives are available in `⋯ → Export playable HTML…`). **Ask for explicit confirmation before running `runtime/narrate.py`** (unless already confirmed in the current prompt).
2. If the user passed an existing `.html` file path, skip export. Otherwise call `inspect_workspace` via the `contextarium` MCP server to verify the canvas has Story Beats (note: generating missing narration text uses AI tokens), then export via `runtime/push.mjs export-html <out.html>` (reads `~/.contextarium/active-bridge.json`).
3. After confirmation, run `python runtime/narrate.py "<explainer.html>"` (or `--out "<target.html>"`).
4. Always report the **full absolute path** to the generated narrated HTML file and the narration duration.
