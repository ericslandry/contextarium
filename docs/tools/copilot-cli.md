# Contextarium for GitHub Copilot CLI

Install the **Contextarium** plugin (`contextarium@contextarium`) directly from **GitHub Copilot CLI**. The plugin bundles both the spatial canvas runtime and all `/cx*` slash skills together.

> **Using the GitHub Copilot Desktop app?** See the [GitHub Copilot App Guide](copilot-app.md).

## Step 1: Install

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin install contextarium@contextarium
```

## Step 2: Run your first prompt

Start a Copilot session and invoke any `/cx*` slash skill:

```text
/cx-brief how OAuth PKCE works
```

## Step 3: Available `/cx*` skills

- **`/cx`** `<request>`: Plain-English catch-all to visualize, tidy, clear, steer the camera, or opt into automatic background updates (`off` by default; switch with `smart` or `always`).
- **`/cx-brief`** `<topic>`: Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play`.
- **`/cx-lab`** `<question>`: Build an interactive simulation panel with sliders, controls, and readouts.
- **`/cx-compare`** `<A> vs <B>`: Build a side-by-side spatial contrast with clickable links.
- **`/cx-pr`** `[number|url] [--once|--interval <s>]`: Sync and watch a GitHub PR live via `gh` with zero AI calls.
- **`/cx-bridge`** `[on|off|list|run <name>|<cli> <what to track>]`: Manage the opt-in `127.0.0.1` `/api/*` bridge and persistent `.bridge.json` watchers.
- **`/cx-narrate`** `[html-file]`: Export the live canvas (or take an HTML file) and embed synced neural MP3 narration via `runtime/narrate.py` (asks confirmation before sending beat text to Microsoft Edge cloud TTS).
- **`/cx-feedback`** `[file] <details>`: Draft or file a bug report or improvement.

See [Advanced Features](../ADVANCED.md) for AI token usage, telemetry & opt-in budgets (`sessionUsage` / `set_usage_budget`), background model selection, named boards (`~/.contextarium/boards/`), persistent `.bridge.json` watchers, and narrated HTML exports.

## Update & Uninstall

```sh
copilot plugin marketplace update contextarium
copilot plugin update contextarium@contextarium
copilot plugin uninstall contextarium@contextarium
```
