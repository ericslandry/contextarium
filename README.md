<div align="center">

![Contextarium — A living planetarium for your Copilot sessions.](docs/social-preview.jpg)

<br>

**Chat scrolls away; Contextarium holds your evolving maps, interactive labs, live PR dashboards, and guided explainers — while *you* hold the camera.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node 24+](https://img.shields.io/badge/node-24%2B-3c873a.svg)](prototype/README.md)
[![Copilot Canvas Plugin](https://img.shields.io/badge/GitHub%20Copilot-Canvas%20Plugin-f0b44c.svg)](docs/COPILOT-PLUGIN.md)

</div>

---

## Live in GitHub Copilot Desktop

![Contextarium running live inside GitHub Copilot Desktop with /cx* skills and its self-explainer workspace](docs/preview-copilot.jpg)

<sub><em>Contextarium inside GitHub Copilot Desktop — showing the <code>/cx*</code> slash skills alongside Contextarium's own interactive workspace (<a href="prototype/examples/about-contextarium.json"><code>about-contextarium.json</code></a>, exported to <a href="docs/explainer.html"><code>docs/explainer.html</code></a>).</em></sub>

## See it up close

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/preview-toolkit.png" alt="Interactive /cx* toolkit card zoomed in on Contextarium" />
      <br><br>
      <strong>Interactive panels &amp; <code>/cx*</code> workflows</strong><br>
      Panels run real HTML, CSS, SVG, and JS right inside the canvas — interactive sliders, tabbed toolkits, clickable links, and guided Story Beats (<code>▶ Play</code>).
    </td>
    <td width="50%" valign="top">
      <img src="docs/preview-zoom.png" alt="Semantic zoom revealing nested 0.32x architecture detail panel" />
      <br><br>
      <strong>Semantic zoom &amp; human-first camera</strong><br>
      Nested panels (like the <code>0.32×</code> card above) crossfade automatically from clean silhouettes to full detail using <code>data-lod</code>. Manual pan and zoom always take precedence.
    </td>
  </tr>
</table>

> **Explore this exact canvas yourself:**
> - **In Contextarium (Copilot Desktop):** Open **`⋯ → Import workspace…`** and select [`prototype/examples/about-contextarium.json`](prototype/examples/about-contextarium.json) — click the `/cx*` tabs, hit **Simulate live update**, zoom into **04 · ENGINE**, or press **`▶`** to play all 6 Story Beats.
> - **Offline in any browser:** Download and open [`docs/explainer.html`](docs/explainer.html) directly via `file://` — zero server required.

---

## Quick start in GitHub Copilot Desktop

1. Open **Customize → Add → Manage marketplaces** and add `ericslandry/contextarium`.
2. Install **contextarium** (or click **Refresh catalog → Update** on an existing install).
3. Under **Customize → Installed → Canvas**, select **Contextarium** (`Plugin: contextarium:contextarium`), then open a fresh session.

The canvas starts empty and automatic composition starts paused. Drive it naturally in chat or with the bundled `/cx*` skills:

| Command | Mode | What it does |
| :--- | :--- | :--- |
| **`/cx`** `<request>` | Auto-inferred | Plain-English catch-all — visualize, tidy, clear, camera control, or toggle auto mode (`smart` / `always` / `off`). |
| **`/cx-brief`** `<topic>` | Fast AI | Build a 4–5 stop guided Story Beat walkthrough ready for `▶ Play`. |
| **`/cx-lab`** `<question>` | Fast AI | Build an interactive simulation panel with sliders, controls, and live readouts. |
| **`/cx-compare`** `<A> vs <B>` | Fast AI | Build a side-by-side spatial contrast with clickable links. |
| **`/cx-pr`** `[number\|url]` | **0 AI calls** | Auto-detect the current branch's PR (or target a PR), sync immediately, and watch commits, failures-first CI checks, inline comments, and diffs live. |
| **`/cx-bridge`** `[on\|off \| list \| run <name> \| <cli> <goal>]` | **0 AI calls** | Toggle the local loopback `/api` bridge, save/run persistent `.bridge.json` manifests with auto-reconnect, or stream CLI data into built-in `graph`, `table`, or `timeline` + ontology renderers. |
| **`/cx-narrate`** `[explainer.html]` | **0 AI calls** | Export the live canvas (or take an existing HTML export) and embed OS-agnostic neural MP3 voice narration (`narrate.py` + `edge-tts`) synced to Story Beats. |
| **`/contextarium:feedback`** `[file] <details>` | Chat | Draft or file a bug report or feature request. |

See [docs/COPILOT-PLUGIN.md](docs/COPILOT-PLUGIN.md) for Copilot CLI install commands, background model selection, and troubleshooting.

---

## Try it locally without Copilot

Requires **Node.js 24+** and Edge or Chromium:

```sh
node prototype/runtime/demo.mjs
```

Open the printed `http://127.0.0.1:<port>/.../` URL to explore the built-in scenes, Story Beats, semantic zoom, and single-file HTML export with no Copilot requests. Pass `--bridge` to also enable the local `/api` bridge for testing `prototype/runtime/push.mjs`.

---

## Security & trust model

- **Loopback-only & browser-isolated:** Binds strictly to `127.0.0.1`, validates `Host` (`421`) and `Origin` (`403`), and never exposes Copilot credentials or native host operations to browser code.
- **Opt-in external bridge:** Disabled by default; requires a per-session 256-bit bearer token (`timingSafeEqual`), writes the active loopback URL/token only to a user-readable (`0600`) `~/.contextarium/active-bridge.json` file for auto-reconnect, rejects browser `Origin` headers (`403`), and revokes/removes both on disable or session close. `push.mjs` refuses to send bridge tokens to non-loopback URLs.
- **Trusted compositions:** Copilot-authored panels and explicitly confirmed JSON imports execute HTML/CSS/SVG/JS in the canvas document by design. Only import workspace files you trust.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for full invariants.

---

## Development & documentation

```sh
node --test prototype/tests/*.test.mjs
```

Set `CONTEXTARIUM_BROWSER` if Chromium/Edge is not at the default Windows Edge path.

- [Copilot plugin guide](docs/COPILOT-PLUGIN.md) — Install, `/cx*` commands, background model, and troubleshooting
- [Local demo & controls](prototype/README.md) — Offline demos, camera shortcuts, and exports
- [Architecture & security](docs/ARCHITECTURE.md) — System diagram, invariants, and trust boundaries
- [Authoring guide](prototype/skills/contextarium/SKILL.md) — Shared spatial composition instructions
- [Roadmap](docs/ROADMAP.md) — Current baseline and upcoming work

## License

[MIT](LICENSE). Self-hosted fonts in `prototype/runtime/fonts/` are licensed under the SIL Open Font License 1.1.
