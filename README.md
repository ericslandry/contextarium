# Contextarium

**Contextarium** is a living spatial canvas plugin for **GitHub Copilot Desktop**. Instead of burying architecture maps, comparisons, simulations, and PR reviews in a scrolling chat log, Copilot composes interactive HTML/CSS/SVG/JS panels on an infinite zoomable canvas — while you stay in full control of the camera.

## What you can do

- **Spatial explanations & Story Beats:** Pan and zoom across linked compositions, dive into nested detail with automatic semantic zoom (`data-lod`), and step or play through guided Story Beats (`▶ Play`).
- **Interactive simulations:** Ask Copilot for a `/cx-lab` to explore trade-offs with live sliders, toggles, and real-time readouts right inside the canvas.
- **Live GitHub PR dashboard:** Run `/cx-pr` to sync the current branch's PR (or any PR number/URL) and watch new commits, failures-first CI checks, inline & general review comments, and expandable diff previews update live with zero AI calls.
- **Deterministic CLI bridges:** Use `/cx-bridge` to connect any local CLI or system of record (e.g., a database or deployment tool) to the canvas via an opt-in loopback API — zero AI calls at runtime.
- **Single-file offline exports & narration:** Click **⋯ → Export playable HTML** to save a self-contained offline explainer (fonts, animations, links, Story Play mode included), and optionally add OS-agnostic neural MP3 voice narration with `/cx-narrate` (`narrate.py` + `edge-tts`).

## Quick start in GitHub Copilot Desktop

1. Open **Customize → Add → Manage marketplaces** and add `ericslandry/contextarium`.
2. Install **contextarium** (or click **Refresh catalog → Update** on an existing install).
3. Under **Customize → Installed → Canvas**, select **Contextarium** (`Plugin: contextarium:contextarium`), then open a fresh session.

The canvas starts empty and automatic composition starts paused. Drive it naturally in chat or with the bundled `/cx*` skills:

| Command | What it does |
| :--- | :--- |
| `/cx <request>` | Plain-English catch-all (visualize, tidy, clear, camera control, or auto mode; bare `/cx` inspects the canvas). |
| `/cx-brief <topic>` | Build a 4–5 stop guided Story Beat walkthrough ready for `▶ Play`. |
| `/cx-lab <question>` | Build an interactive simulation panel with sliders, controls, and live readouts. |
| `/cx-compare <A> vs <B>` | Build a side-by-side spatial contrast with clickable links. |
| `/cx-pr [number\|url]` | Auto-detect the current branch's PR (or target a PR), sync immediately, and watch it live. |
| `/cx-bridge [on\|off \| <cli> <goal>]` | Toggle the local loopback `/api` bridge, or generate a deterministic watcher for a local CLI. |
| `/cx-narrate [explainer.html]` | Add synced neural MP3 voice narration to an exported playable HTML file. |
| `/contextarium:feedback [file] <details>` | Draft or file a bug report or feature request. |

See [docs/COPILOT-PLUGIN.md](docs/COPILOT-PLUGIN.md) for Copilot CLI install commands, background model selection, and troubleshooting.

## Try it locally without Copilot

Requires **Node.js 24+** and Edge or Chromium:

```sh
node prototype/runtime/demo.mjs
```

Open the printed `http://127.0.0.1:<port>/.../` URL to explore the built-in scenes, Story Beats, semantic zoom, playable HTML export, and a synthetic live update — no Copilot requests required. Pass `--bridge` to also print a local `/api` bridge URL and token for testing `prototype/runtime/push.mjs`.

See [prototype/README.md](prototype/README.md) for camera shortcuts and demo controls.

## Security & trust model

- **Loopback-only & browser-isolated:** The canvas server binds strictly to `127.0.0.1`, validates `Host` and `Origin` headers, and never exposes Copilot credentials or native host operations to browser code.
- **Opt-in external bridge:** The local `/api/*` push bridge is disabled by default, requires a per-session 256-bit bearer token (`timingSafeEqual`), rejects any request carrying a browser `Origin` header (`403`), and revokes its token immediately when disabled or when the session closes. `push.mjs` refuses to send bridge tokens to non-loopback URLs.
- **Trusted compositions:** Copilot-authored panels and explicitly confirmed workspace imports run HTML/CSS/SVG/JS in the canvas document by design. Only import workspace `.json` files you trust.

## Development & testing

```sh
node --test prototype/tests/*.test.mjs
```

Set `CONTEXTARIUM_BROWSER` if Chromium/Edge is not at the default Windows Edge path.

## Documentation map

- **Using Contextarium:** [Copilot plugin guide](docs/COPILOT-PLUGIN.md) · [Local demo & controls](prototype/README.md) · [Roadmap](docs/ROADMAP.md)
- **Authoring & Architecture:** [Canonical authoring skill](prototype/skills/contextarium/SKILL.md) · [Current architecture](docs/REDESIGN-PROTOTYPE.md) · [Design spec](docs/REDESIGN.md)
- **Compatibility & history:** Older declarative scenes (`0.2.0` format) remain viewable via the [0.2.0 release branch](https://github.com/ericslandry/contextarium/tree/release/contextarium-0.2.0). Historical reports and provenance live in [`docs/history/`](docs/history/) ([implementation report](docs/history/REDESIGN-IMPLEMENTATION.md) · [legacy provenance](docs/history/Contextarium-Architecture.md) · [validation history](docs/history/VALIDATION-HISTORY.md)).
