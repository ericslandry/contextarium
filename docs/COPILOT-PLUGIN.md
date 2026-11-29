# Contextarium for GitHub Copilot Canvas

Contextarium `0.6.0` is packaged as the **`cx@contextarium`** plugin (renamed from `contextarium@contextarium` so slash commands use the short `/cx:*` prefix while the repository, marketplace, and Canvas display name stay **Contextarium**). The package uses the existing extension directory and `contextarium-experiment` Canvas ID, and includes the spatial runtime and bundled skills with no separate checkout or build.

## Install or update in Copilot Desktop

1. In **Customize → Add → Manage marketplaces**, add `ericslandry/contextarium`. If the **contextarium** marketplace is already registered, use **Refresh catalog**. The historical `copilot-plugin` source branch is also a release channel.
2. Install **cx** from the **contextarium** marketplace (if upgrading from `0.5.x`, uninstall the old `contextarium` plugin once before installing `cx`).
3. In **Customize → Installed → Canvas**, choose **Contextarium**, labelled **Plugin: cx:contextarium**. Open a fresh session with **New session → No repository**. Existing sessions can still have their prior Canvas open.
4. The canvas starts empty and automatic composition starts paused. Ask Copilot to visualize something from the conversation or use `/cx:*` commands. These actions can use Copilot model requests.

The separate `contextarium-redesign` preview can be uninstalled when you have finished with its sessions. Export any work you want to preserve before closing an active session. Its workspace exports are compatible with 0.3.1.

## Background model

Contextarium tries MAI Code 2 Flash first, then Claude Haiku 4.5, followed by Gemini 3.8 Flash. It requests minimal or low reasoning when offered. On hosts or plans that do not expose selectable fast models (such as Copilot Free automatic routing, where `model.list` returns an empty catalog), Contextarium falls back automatically to the session's inherited Copilot routing and records the fallback in `inspect_workspace`. You can still ask Copilot to set a canvas-only override or restore automatic fast model selection for the session. See the [background model experiment](BACKGROUND-MODEL-EXPERIMENT.md).

## Slash commands (`/cx:*`)

Contextarium bundles focused skills under the `cx` plugin namespace:

- **`/cx:go <request>`**: Drive the canvas in plain English — visualize a topic, build a walkthrough or interactive lab, tidy, clear, or set automatic mode (`smart` / `always` / `off`).
- **`/cx:pr <number|url> [--once|--interval <s>]`**: Enable the bridge, sync a GitHub PR immediately via `gh`, and start a live background watcher (commits, CI checks, changed files, reviews) with zero AI calls and ETag (`304`) caching.
- **`/cx:bridge [on|off|status | integrate <cli> <goal>]`**: Control the opt-in loopback `/api` bridge, or generate a deterministic local watcher script wired to any CLI or system of record with zero AI calls at runtime.
- **`/cx:narrate [explainer.html]`**: Add OS-agnostic neural MP3 voice narration (`prototype/runtime/narrate.py` + `edge-tts`) synced to Story Beats on an exported playable HTML file.
- **`/cx:feedback [file] <details>`**: Draft a bug report or improvement in chat, or file it in `ericslandry/contextarium` with `file`.
- **`/cx:contextarium`**: Shared HTML/CSS/SVG/JS spatial authoring skill used by the background composer.

## Composition failures

The canvas activity indicator shows the error or termination reason Copilot returns. The existing workspace is preserved, and a later composition request can proceed. The native `inspect_workspace` action reports the most recent attempt and the most recent failure for this session. Copilot's Dynamic Workflow details also show run time and usage when available. See the [0.4.1 reliability notes](WORKFLOW-RELIABILITY.md).

## Workspace compatibility and rollback

Open older declarative scene exports with the [0.2.0 browser viewer](https://github.com/ericslandry/contextarium/tree/release/contextarium-0.2.0). Exported redesign workspaces use a different document format and have no automatic converter. Keep the original files when moving between versions. The import confirmation identifies executable workspaces.

The [0.2.0 rollback source](https://github.com/ericslandry/contextarium/tree/release/contextarium-0.2.0) retains the old plugin and scene reader. If replacing your marketplace registration to use that source, Copilot Desktop may require uninstalling its currently installed plugin first. Export active workspaces before replacing a registration.

## Manage with Copilot CLI

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin marketplace update contextarium
copilot plugin install cx@contextarium
copilot plugin update cx@contextarium
```

The extension targets Copilot Desktop with native Canvas and Dynamic Workflows. See the [implementation report](REDESIGN-IMPLEMENTATION.md) for verified host behavior and limitations.
