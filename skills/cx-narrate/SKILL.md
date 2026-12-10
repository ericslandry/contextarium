---
name: cx-narrate
description: Export the live Contextarium canvas (or take an existing exported HTML file) and embed OS-agnostic neural MP3 voice narration synced to Story Beats.
argument-hint: "[output-or-existing.html]"
---

# Export & narrate a playable HTML explainer (`/cx-narrate`)

Produce a self-contained playable HTML explainer with synced neural MP3 voice narration using `runtime/narrate.py` (`pip install edge-tts`; works on Windows, macOS, and Linux with no `ffmpeg`):

1. **If the user passed an existing `.html` file path**, skip exporting and narrate that file directly in step 3.
2. **Otherwise, export the current Contextarium canvas automatically:**
   - Call `inspect_workspace` to check the workspace's `beats`.
   - If the workspace has no `beats` or its `beats` lack fuller spoken `narration` lines, **confirm explicitly with the user that generating or enriching narration scripts will use Copilot tokens** before calling `request_visualization`. If the user prefers zero token usage and `beats` already exist, proceed directly with the existing captions/narration.
   - Check `externalBridge.enabled` from `inspect_workspace`. Call `configure_external_bridge({ enabled: true })` to obtain `{ url, registryPath, pushScript, nodeExecutable }` (and note whether you should disable it again afterward).
   - Export the live canvas to a playable HTML file (default `contextarium-explainer.html` in the current working directory, or the user's requested output path) via (`push.mjs` auto-discovers `~/.contextarium/active-bridge.json`):
     `"<nodeExecutable>" "<pushScript>" export-html "<out.html>"`
   - If the external bridge was previously disabled, call `configure_external_bridge({ enabled: false })` right after the export completes.
3. **Synthesize and embed the neural MP3 narration:**
   - Note that `runtime/narrate.py` sends narration and beat caption text to Microsoft Edge's cloud TTS service (`edge-tts`). Locate `runtime/narrate.py` (sibling to `push.mjs` in the plugin package) and run `python "<narrateScript>" "<explainer.html>"` (or `--out "<target.html>"` when replacing/naming the output) under normal Copilot permissions.
4. Always include the **full absolute path** to the generated narrated HTML file in your reply (not just a relative filename) along with the narration duration.
