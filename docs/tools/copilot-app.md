# Contextarium for GitHub Copilot App

Contextarium (`contextarium@contextarium`) bundles the spatial canvas runtime and `/cx*` skills directly in the plugin package, so the [GitHub Copilot app](https://github.com/github/app) ([docs](https://docs.github.com/en/copilot/how-tos/github-copilot-app)) loads everything with no separate checkout or build.

> **Using GitHub Copilot CLI in the terminal?** See the [GitHub Copilot CLI Guide](copilot-cli.md).

## Step 1: Explore with zero AI

The optional shortcuts below use GitHub's official `github.com/copilot/app/launch` links and only pre-fill the form or chat draft; nothing installs or runs until you confirm.

1. In **Customize → Add → Manage marketplaces**, add `ericslandry/contextarium` (or click **Refresh catalog** if already registered).
   - Or [pre-fill it in the GitHub Copilot app ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fplugins%2Fmarketplace%2Fadd%3Fsource%3Dericslandry%252Fcontextarium)
2. Install **contextarium** from the marketplace, or click **Update** on an existing install (you can also update shared `~/.copilot/installed-plugins/` bundles from a terminal with `copilot plugin marketplace update && copilot plugin update --all`, then restart the app).
   - Or [open the install prompt ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fplugins%2Finstall%3Fsource%3Dcontextarium%2540contextarium)
3. Open the canvas and click **Load example canvas** on the empty board (or try the [live browser examples](../examples/) first with no install) to practice panning, zooming, quick-jump (`/` or `Ctrl+K`), and Story Beats (`▶`).

## Step 2: Run your first prompt

Open a fresh Copilot session and run a `/cx*` command (fuzzy-matched when you type `/cx`):

```text
/cx-brief how OAuth PKCE works
```

- Or [open a draft chat ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fsession%2Fnew%3Fprompt%3D%252Fcx-brief%2520how%2520OAuth%2520PKCE%2520works) and press **Enter**

## Step 3: Go further

Contextarium bundles 8 slash skills in the GitHub Copilot app:

- **`/cx`** `<request>`: Plain-English catch-all: visualize a topic, tidy, clear, control the camera, or opt into automatic background updates (`off` by default; switch with `smart` or `always`). Bare `/cx` inspects the canvas.
- **`/cx-brief`** `<topic>`: Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play` film mode.
- **`/cx-lab`** `<question>`: Build an interactive simulation panel with sliders, controls, and live readouts.
- **`/cx-compare`** `<A> vs <B>`: Build a side-by-side spatial contrast with clickable links highlighting tensions and trade-offs.
- **`/cx-pr`** `[number|url] [--once|--interval <s>]`: Sync and watch a GitHub PR live via `gh` with zero LLM calls and ETag (`304`) caching.
- **`/cx-bridge`** `[on|off|list|run <name>|<cli> <what to track>]`: Check or toggle the opt-in `127.0.0.1` `/api/*` bridge and persistent `.bridge.json` CLI watchers.
- **`/cx-narrate`** `[html-file]`: Export the live canvas (or take an HTML file) and embed neural MP3 narration via `runtime/narrate.py` (asks confirmation before sending beat text to Microsoft Edge cloud TTS).
- **`/cx-feedback`** `[file] <details>`: Draft a bug report or improvement in chat (or file it in the Contextarium repository with `file`).

### Everyday navigation, curation & diagnostics

- **AI token usage, telemetry & opt-in budgets:** AI authoring commands (`/cx`, `/cx-brief`, `/cx-lab`, `/cx-compare`) consume Copilot model tokens/AIU (automatic background mode is `off` by default so updates only run when prompted). Ask `/cx` to check `sessionUsage` (AIU/run totals) or set an optional cap with `set_usage_budget` (`maxRuns` or `maxNanoAiu`; unlimited by default). Zero-AI commands (`/cx-pr`, `/cx-bridge`, or board actions via `/cx`) never use tokens.

- **Quick jump (`/` or `Ctrl+K`):** Open the keyboard-filterable palette to jump smoothly to Overview, any panel, or any Story Beat.
- **Pin & remove panels (`×`):** Hover or focus any panel to **Pin** it (protected during automatic curation updates) or click **`×`** to remove an unpinned panel immediately via `POST /remove` (pinned panels stay protected until unpinned).
- **Saving & exporting:** From the canvas **`⋯`** menu, use **Export JSON** / **Import workspace…** (imports prompt for confirmation because workspace files contain executable HTML/CSS/JS) or **Export playable HTML…** (Silent or Browser voice).
- **Failures & diagnostics:** The canvas activity indicator shows any error returned by Copilot while preserving the current workspace, and `inspect_workspace` / `capture_canvas` report render diagnostics.

See [Advanced Features](../ADVANCED.md) for background model selection, named boards (`~/.contextarium/boards/`), persistent `.bridge.json` watchers, and neural MP3 narration details, or browse the [Examples Gallery](../examples/) (including *Ways to Ask Your Agent*, *A Real Session, Turn by Turn*, and *Live Boards with Zero AI*).
