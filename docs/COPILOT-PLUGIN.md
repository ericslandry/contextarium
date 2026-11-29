# Contextarium for GitHub Copilot Canvas

Contextarium 0.5.15 upgrades the existing `contextarium@contextarium` plugin. The package uses the existing extension directory and `contextarium-experiment` Canvas ID. It includes the spatial runtime and bundled skills. Copilot loads them from the installed package without a separate checkout or build.

## Install or update in Copilot Desktop

1. In **Customize → Add → Manage marketplaces**, add `ericslandry/contextarium`. If the **contextarium** marketplace is already registered, use **Refresh catalog**. The historical `copilot-plugin` source branch is also a release channel.
2. Install **contextarium** from the marketplace, or use **Update** on the installed plugin.
3. In **Customize → Installed → Canvas**, choose **Contextarium**, labelled **Plugin: contextarium:contextarium**. Open a fresh session with **New session → No repository**. Existing sessions can still have their prior Canvas open.
4. The canvas starts empty and automatic composition starts paused. Ask Copilot to visualize something from the conversation or to enable automatic composition. These actions can use Copilot model requests.

The separate `contextarium-redesign` preview can be uninstalled when you have finished with its sessions. Export any work you want to preserve before closing an active session. Its workspace exports are compatible with 0.3.1.

## Background model

Contextarium tries MAI Code 2 Flash first, then Claude Haiku 4.5, followed by Gemini 3.8 Flash. It requests minimal or low reasoning when offered. On hosts or plans that do not expose selectable fast models (such as Copilot Free automatic routing, where `model.list` returns an empty catalog), Contextarium falls back automatically to the session's inherited Copilot routing and records the fallback in `inspect_workspace`. You can still ask Copilot to set a canvas-only override or restore automatic fast model selection for the session. See the [background model experiment](history/BACKGROUND-MODEL-EXPERIMENT.md).

## Drive from chat with `/cx*` skills

Contextarium bundles focused slash skills under `contextarium` (fuzzy-matched in `/` autocomplete when you type `/cx`):

- **`/cx <request>`**: Plain-English catch-all — visualize a topic, tidy, clear, control the camera, or toggle automatic mode (`smart` / `always` / `off`). Bare `/cx` inspects the canvas.
- **`/cx-brief <topic>`**: Build a 4–5 stop guided Story Beat walkthrough ready for `▶ Play` film mode.
- **`/cx-lab <question>`**: Build an interactive simulation panel with sliders, controls, and live readouts.
- **`/cx-compare <A> vs <B>`**: Build a side-by-side spatial contrast with clickable links highlighting tensions and trade-offs.
- **`/cx-pr [number|url] [--once|--interval <s>]`**: Auto-detects the current branch's PR when omitted (or targets a specific PR), enables the bridge, runs an immediate `--once` sync via `gh`, and starts a live background watcher (commits, failures-first CI checks, changed file areas with expandable diff previews, inline & general review comments, and clickable GitHub links) with zero LLM calls and ETag (`304`) caching.
- **`/cx-bridge [on|off | <cli> <what to track>]`**: Check or toggle the opt-in token-authenticated `127.0.0.1` `/api/*` bridge (rejecting browser `Origin` headers), or wire up a deterministic local watcher script for any CLI or system of record (for example, `/cx-bridge neo4jctl track edge changes to nodeid 1234`) with zero LLM calls at runtime.
- **`/cx-narrate [html-file]`**: Add OS-agnostic neural MP3 voice narration (`prototype/runtime/narrate.py` + `edge-tts`; works on Windows, macOS, and Linux with no `ffmpeg`) synced to Story Beats on an exported playable HTML file.

## Share feedback

Use `/contextarium:feedback <details>` in the Copilot app to draft a bug report or improvement in chat. Use `/contextarium:feedback file <details>` when you want Copilot to file the issue in the Contextarium repository.

## Composition failures

The canvas activity indicator shows the error or termination reason Copilot returns. The existing workspace is preserved, and a later composition request can proceed. The native `inspect_workspace` action reports the most recent attempt and the most recent failure for this session. Copilot's Dynamic Workflow details also show run time and usage when available. See the [0.4.1 reliability notes](history/WORKFLOW-RELIABILITY.md).

## Workspace compatibility and rollback

Open older declarative scene exports with the [0.2.0 browser viewer](https://github.com/ericslandry/contextarium/tree/release/contextarium-0.2.0). Exported redesign workspaces use a different document format and have no automatic converter. Keep the original files when moving between versions. The import confirmation identifies executable workspaces.

The [0.2.0 rollback source](https://github.com/ericslandry/contextarium/tree/release/contextarium-0.2.0) retains the old plugin and scene reader. If replacing your marketplace registration to use that source, Copilot Desktop may require uninstalling its currently installed plugin first. Export active workspaces before replacing a registration.

## Manage with Copilot CLI

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin marketplace update contextarium
copilot plugin install contextarium@contextarium
copilot plugin update contextarium@contextarium
```

The extension targets Copilot Desktop with native Canvas and Dynamic Workflows. See the [implementation report](history/REDESIGN-IMPLEMENTATION.md) for verified host behavior and limitations.
