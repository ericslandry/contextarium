---
name: cx-narrate
description: Export the live Contextarium canvas (or take an existing exported HTML file) and embed neural MP3 voice narration via Microsoft Edge cloud TTS (asks before sending text to cloud).
argument-hint: "[output-or-existing.html]"
---
# Export & narrate a playable HTML explainer (`/cx-narrate`)

Produce a self-contained playable HTML explainer with synced neural MP3 voice narration using `runtime/narrate.py` (`pip install edge-tts`; works on Windows, macOS, and Linux with no `ffmpeg`):

1. **Disclose cloud TTS egress and confirm first:**
   - Tell the user upfront that `runtime/narrate.py` sends Story Beat captions and `narration` text over the network to **Microsoft Edge's cloud text-to-speech service (`edge-tts`)**, so it should **not** be used on confidential boards.
   - Mention the 100% offline alternatives available from the canvas **`⋯ → Export playable HTML…`** menu (**Silent** playback or built-in **Browser voice**).
   - **Ask the user to confirm cloud TTS upload before running `runtime/narrate.py`** (unless the user already confirmed cloud TTS in their current prompt). You may still inspect/export offline HTML right away, or wait until confirmed.
2. **Export the current Contextarium canvas automatically (if the user did not pass an existing `.html` file):**
   - Call `inspect_workspace` to check the workspace's `beats`.
   - If the workspace has no `beats` or its `beats` lack fuller spoken `narration` lines, **confirm explicitly with the user that generating or enriching narration scripts will consume Copilot tokens** before calling `request_visualization`. If the user prefers zero token usage and `beats` already exist, proceed directly with the existing captions/narration.
   - Check `externalBridge.enabled` from `inspect_workspace`. Call `configure_external_bridge({ enabled: true })` to obtain `{ url, registryPath, pushScript, nodeExecutable }` (and note whether you should disable it again afterward).
   - Export the live canvas to a playable HTML file (default `contextarium-explainer.html` in the current working directory, or the user's requested output path) via (`push.mjs` auto-discovers `~/.contextarium/active-bridge.json`):
     `"<nodeExecutable>" "<pushScript>" export-html "<out.html>"`
   - If the external bridge was previously disabled, call `configure_external_bridge({ enabled: false })` right after the export completes.
3. **Synthesize and embed the neural MP3 narration (only after cloud TTS confirmation):**
   - Locate `runtime/narrate.py` (sibling to `push.mjs` in the plugin package) and run `python "<narrateScript>" "<explainer.html>"` (or `--out "<target.html>"` when replacing/naming the output) under normal Copilot permissions.
4. Always include the **full absolute path** to the generated narrated HTML file in your reply (not just a relative filename) along with the narration duration.
