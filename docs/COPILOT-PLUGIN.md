# Contextarium for GitHub Copilot Canvas

Contextarium (`contextarium@contextarium`, currently `0.5.36`) bundles the spatial canvas runtime and `/cx*` skills directly in the plugin package, so the [GitHub Copilot app](https://github.com/github/app) ([docs](https://docs.github.com/en/copilot/how-tos/github-copilot-app)) loads everything with no separate checkout or build.

## Install or update in the GitHub Copilot app

The optional shortcuts below use GitHub's official `github.com/copilot/app/launch` links and only pre-fill the form or chat draft; nothing installs or runs until you confirm.

1. In **Customize → Add → Manage marketplaces**, add `ericslandry/contextarium` (or click **Refresh catalog** if already registered).
   - Or [pre-fill it in the GitHub Copilot app ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fplugins%2Fmarketplace%2Fadd%3Fsource%3Dericslandry%252Fcontextarium)
2. Install **contextarium** from the marketplace, or click **Update** on an existing install.
   - Or [open the install prompt ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fplugins%2Finstall%3Fsource%3Dcontextarium%2540contextarium)
3. Open a fresh session and run a `/cx*` command such as `/cx-brief how OAuth PKCE works` (the canvas starts empty and automatic composition starts paused).
   - Or [open a draft chat ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fsession%2Fnew%3Fprompt%3D%252Fcx-brief%2520how%2520OAuth%2520PKCE%2520works) and press **Enter**

## Background model

Contextarium tries the newest available fast model in order: MAI Flash (`mai-code-2-flash`), Claude Haiku, then Gemini Flash. It requests `minimal` or `low` reasoning effort when advertised, and defaults to `low` when the host omits `supportedReasoningEfforts`. On hosts or plans that do not expose selectable fast models (such as Copilot Free automatic routing, where `model.list` returns an empty catalog), Contextarium caches that catalog result, falls back automatically to the session's inherited Copilot routing, and records the fallback in `inspect_workspace`. You can still ask Copilot to set a canvas-only override or restore automatic fast model selection for the session.

## Drive from chat with `/cx*` skills

Contextarium bundles focused slash skills under `contextarium` (fuzzy-matched in `/` autocomplete when you type `/cx`):

- **`/cx <request>`**: Plain-English catch-all: visualize a topic, tidy, clear, control the camera, or toggle automatic mode (`smart` / `always` / `off`). Bare `/cx` inspects the canvas.
- **`/cx-brief <topic>`**: Build a 4–5 stop guided Story Beat walkthrough ready for `▶ Play` film mode.
- **`/cx-lab <question>`**: Build an interactive simulation panel with sliders, controls, and live readouts.
- **`/cx-compare <A> vs <B>`**: Build a side-by-side spatial contrast with clickable links highlighting tensions and trade-offs.
- **`/cx-pr [number|url] [--once|--interval <s>]`**: Auto-detects the current branch's PR when omitted (or targets a specific PR), enables the bridge, runs an immediate `--once` sync via `gh`, and starts a live background watcher (commits, failures-first CI checks, changed file areas with expandable diff previews, inline & general review comments, and clickable GitHub links) with zero LLM calls and ETag (`304`) caching.
- **`/cx-bridge [on|off | list | run <name> | <cli> <what to track>]`**: Check or toggle the opt-in token-authenticated `127.0.0.1` `/api/*` bridge, save/run persistent `.bridge.json` manifests with auto-reconnection across canvas restarts, or stream any CLI/graph/table/timeline tool straight into Contextarium's built-in renderers with zero LLM calls at runtime.
- **`/cx-narrate [html-file]`**: Exports the live canvas directly (or takes an existing exported HTML file) and embeds OS-agnostic neural MP3 voice narration (`runtime/narrate.py` + `edge-tts`; works on Windows, macOS, and Linux with no `ffmpeg`) synced to Story Beats.

## Share feedback

Use `/cx-feedback <details>` in the GitHub Copilot app to draft a bug report or improvement in chat. Use `/cx-feedback file <details>` when you want Copilot to file the issue in the Contextarium repository.

## Composition failures & diagnostics

The canvas activity indicator shows the error or termination reason Copilot returns. The existing workspace is preserved, and a later composition request can proceed. The native `inspect_workspace` action reports the most recent attempt, the most recent failure, and passive browser render diagnostics (script errors, broken `data-focus` targets, or severe overflow) for this session, and Copilot can run `capture_canvas` on demand for an isolated visual check. Copilot's Dynamic Workflow details also show run time and usage when available.

## Everyday navigation, curation & persistence

- **Quick jump (`/` or `Ctrl+K`):** Open the keyboard-filterable palette to jump smoothly to Overview, any panel, or any Story Beat.
- **Pin & dismiss panels:** Hover or focus any panel to **Pin** it (protected during automatic curation updates) or **Dismiss** (`×`) it (dims the panel immediately and signals Copilot to prune or replace it on the next revision).
- **Named board snapshots (`manage_boards`):** Ask Copilot in chat (or via `/cx`) to save, list, switch, or delete named boards stored locally under `~/.contextarium/boards/` with zero AI composer runs.

## Saving & exporting workspaces

From the canvas **`⋯`** menu, use **Export JSON** / **Import JSON** to save and reload workspaces (imports prompt for confirmation because workspace files contain executable HTML/CSS/JS), or **Export playable HTML…** to choose **Silent** or built-in **Browser voice (robotic)** and save a single self-contained offline HTML explainer. For studio-quality neural MP3 narration, run `/cx-narrate` in chat to auto-export and narrate the live canvas. See [docs/INTENT.md](INTENT.md) for the broader product vision.

## Manage with Copilot CLI

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin marketplace update contextarium
copilot plugin install contextarium@contextarium
copilot plugin update contextarium@contextarium
```

The extension targets Copilot Desktop with native Canvas and Dynamic Workflows.
