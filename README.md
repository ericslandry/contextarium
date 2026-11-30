<div align="center">

![Contextarium — A living planetarium for your Copilot sessions.](docs/social-preview.jpg)

<br>

**Chat scrolls away; Contextarium holds your evolving maps, interactive labs, live PR dashboards, and guided explainers — while *you* hold the camera.**

<br>

### ▶ [Explore the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)
<sub>Pan, zoom, click the interactive panels, or press <strong>▶</strong> for the guided voice tour — runs right in your browser, no install required.</sub>

<br>

[![Live Explainer](https://img.shields.io/badge/demo-Live%20Narrated%20Explainer-f0b44c.svg)](https://ericslandry.github.io/contextarium/docs/explainer.html)
[![Copilot Canvas Plugin](https://img.shields.io/badge/GitHub%20Copilot-Canvas%20Plugin-7fb0da.svg)](docs/COPILOT-PLUGIN.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

---

## Live in GitHub Copilot Desktop

![Contextarium running live inside GitHub Copilot Desktop with /cx* skills and its self-explainer workspace](docs/preview-copilot.jpg)

<sub><em>Contextarium inside GitHub Copilot Desktop — showing the <code>/cx*</code> slash skills alongside Contextarium's own interactive workspace (<a href="examples/about-contextarium.json"><code>about-contextarium.json</code></a>, published live at <a href="https://ericslandry.github.io/contextarium/docs/explainer.html"><code>explainer.html</code></a>).</em></sub>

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

> **Try this exact canvas yourself:**
> - **In your browser right now:** Open the **[live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** — click the `/cx*` tabs, hit **Simulate live update**, zoom into **04 · ENGINE**, or press **`▶`** for all 6 narrated Story Beats.
> - **In Contextarium (Copilot Desktop):** Open **`⋯ → Import workspace…`** and select [`examples/about-contextarium.json`](examples/about-contextarium.json).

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

<div align="center">

[Plugin Guide](docs/COPILOT-PLUGIN.md) · [Architecture](docs/ARCHITECTURE.md) · [Security & Trust Model](SECURITY.md) · [Roadmap](docs/ROADMAP.md) · [MIT License](LICENSE)

</div>
