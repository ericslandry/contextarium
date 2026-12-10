# Contextarium Advanced Features

Once you are comfortable panning, zooming, and generating boards with your AI assistant, use these optional power-user workflows to connect live data, organize persistent boards, export narrated explainers, and tune background models.

## Live GitHub PR watching (`0 AI`)

Stream commits, failures-first CI checks, changed file areas with expandable diff previews, inline and general review comments, and clickable GitHub links straight onto the canvas with **zero LLM calls** and ETag (`304`) caching:

- **GitHub Copilot app / Antigravity:** `/cx-pr` (auto-detects current branch PR) or `/cx-pr <number|url> [--once|--interval <s>]`
- **Visual Studio Code:** `@contextarium /pr` (or `@contextarium /pr --once`, `@contextarium /pr status`, `@contextarium /pr stop`, or **`Contextarium: Stop Live PR Watcher`**)
- **MCP tool:** `sync_pr`
- **Terminal (`0 AI`):** `npx -y contextarium pr` (polls every 15s) or `npx -y contextarium pr 42 --once`

## Persistent `.bridge.json` CLI watchers & built-in renderers

Contextarium's opt-in loopback bridge (`127.0.0.1` + 256-bit bearer token at `~/.contextarium/active-bridge.json`) lets scripts and local tools stream updates straight into an open canvas with zero LLM calls at runtime:

- **Copilot app:** `/cx-bridge [on|off|list|run <name>|<cli> <what to track>]`
- **VS Code / Open VSX IDEs:** `@contextarium /bridge [on|off|status]`, **`Contextarium: Toggle Loopback Bridge`**, or `contextarium.autoEnableBridge`
- **Terminal (`0 AI`):**
  ```sh
  npx -y contextarium bridge list
  npx -y contextarium bridge save my-watcher.bridge.json
  npx -y contextarium bridge run my-watcher
  npx -y contextarium diff main
  npx -y contextarium graph data.json
  ```

Persistent `.bridge.json` manifests reconnect automatically across canvas restarts and can target Contextarium's built-in hybrid graph, table, and timeline renderers. Personal manifests under `~/.contextarium/bridges/` always take precedence over repo-scoped `.contextarium/bridges/*.bridge.json` manifests; running a repo-scoped manifest by name requires explicit `--allow-repo-bridge` opt-in after inspecting its command.

## Named board snapshots (`~/.contextarium/boards/`)

Save and switch reusable spatial boards across repositories and tools with zero AI composer runs:

- **Antigravity / Copilot app:** `/cx-boards [list|save|load|delete]` or ask your assistant via `manage_boards`
- **VS Code:** `@contextarium /boards [list|save|load|delete]` or Command Palette (**`Contextarium: Save Named Board`**, **`Contextarium: Switch Named Board`**, **`Contextarium: Delete Named Board`**)
- **MCP tool:** `manage_boards`

All named boards live locally under `~/.contextarium/boards/` (`0600` permissions). Delete `~/.contextarium/` to clear all local boards, active bridge registries, and manifests.

## Offline & neural-narrated HTML export

From the canvas **`⋯`** menu:

- **Export JSON** / **Import workspace…** saves and reloads `.json` workspace files (imports prompt for confirmation because workspace files can contain executable HTML/CSS/JS).
- **Export playable HTML…** packs the entire board, bundled fonts, and Story Play mode into one offline HTML file with either **Silent** playback or built-in **Browser voice (robotic)**.

For studio-quality neural MP3 voiceover synced to Story Beats (no `ffmpeg` required, works on Windows, macOS, and Linux via Python 3.10+ and `pip install edge-tts`; note that `narrate.py` sends beat narration and caption text to Microsoft Edge's cloud TTS service):

- **Copilot app / Antigravity:** run `/cx-narrate` in chat to auto-export and narrate the live canvas.
- **VS Code / Cursor / Windsurf / CLI:** export a silent HTML file (via **`⋯ → Export playable HTML…`** or `npx -y contextarium export-html explainer.html`) and run:
  ```sh
  python runtime/narrate.py explainer.html
  ```

## Keyboard shortcuts & curation

- **Quick-jump (`/` or `Ctrl+K` / `Cmd+K`):** Filter and fly smoothly to Overview, any panel, or any Story Beat.
- **Pan & zoom:** Drag, scroll wheel, `+` / `-`, arrow keys, and `Home` (Overview). Manual navigation always takes precedence over automatic camera moves (`Auto-focus updates`).
- **Story Beats (`[` / `]` / `▶ Play`):** Step backward/forward or launch guided playback.
- **Pin & remove (`×`):** Hover or focus any panel to **Pin** it (protecting it from automatic composer pruning) or click **`×`** to remove an unpinned panel immediately via `POST /remove` (pinned panels stay protected until unpinned).
- **Select text:** Toggle text-selection mode from the top bar when copying text inside panels.

## Background model selection (GitHub Copilot app)

In the GitHub Copilot app, Contextarium pre-warms the session model catalog and prefers the newest available fast model in order (MAI Flash `mai-code-2-flash`, Claude Haiku, Gemini Flash) with `minimal` or `low` reasoning effort. On hosts or plans that do not expose selectable fast models (such as Copilot Free automatic routing), it caches that result and falls back automatically to inherited session routing. You can ask Copilot to set a canvas-only model override, enable hybrid Art Director → parallel fast workers mode, or restore automatic fast selection.
