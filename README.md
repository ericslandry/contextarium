<div align="center">

[![Contextarium — A living planetarium for your Copilot sessions.](docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

**Chat scrolls away; Contextarium holds your evolving maps, interactive labs, live PR dashboards, and guided explainers — while *you* hold the camera.**

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** &nbsp;·&nbsp; No install required — pan, zoom, click any panel, or press `▶`

</div>

---

## Hello World in 30 seconds

**3 clicks in GitHub Copilot Desktop:**

1. **[Add the Contextarium marketplace](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fplugins%2Fmarketplace%2Fadd%3Fsource%3Dericslandry%252Fcontextarium)** (`ericslandry/contextarium`) and confirm.
2. **[Install Contextarium](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fplugins%2Finstall%3Fsource%3Dcontextarium%2540contextarium)** (`contextarium@contextarium`) and confirm.
3. **[Open a Hello World session](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fsession%2Fnew%3Fprompt%3D%252Fcx-brief%2520how%2520OAuth%2520PKCE%2520works)** and press **Enter** on the pre-filled prompt:

```text
/cx-brief how OAuth PKCE works
```

Copilot opens Contextarium and composes a multi-panel walkthrough with clickable links and guided Story Beats. Press **`▶`** in the bottom bar to watch the camera fly stop-to-stop — or pan and zoom anytime; manual navigation always wins.

Other great first prompts:
- `/cx-lab queue backlog vs review capacity` — interactive simulation with live sliders
- `/cx-pr` — stream your current branch's open PR, CI checks, comments, and diffs (0 AI calls)
- `/cx-narrate` — export the live canvas as a single offline HTML file with neural voiceover

<details>
<summary>Install manually or via Copilot CLI</summary>

**Copilot Desktop UI:** **Customize → Add → Manage marketplaces** → add `ericslandry/contextarium` → install **contextarium**.

**Copilot CLI:**
```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin install contextarium@contextarium
```

</details>

---

## See it in action

![Contextarium running live inside GitHub Copilot Desktop with /cx* skills and its self-explainer workspace](docs/preview-copilot.jpg)

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/preview-toolkit.png" alt="Interactive /cx* toolkit card zoomed in on Contextarium" />
      <br><br>
      <strong>Real HTML, SVG &amp; JS panels</strong><br>
      Interactive sliders, tabbed toolkits, cross-panel linked brushing, clickable links, and Story Beats (<code>▶ Play</code>) right inside the canvas.
    </td>
    <td width="50%" valign="top">
      <img src="docs/preview-zoom.png" alt="Semantic zoom revealing nested 0.32x architecture detail panel" />
      <br><br>
      <strong>Semantic zoom &amp; human camera</strong><br>
      Nested panels crossfade automatically from clean silhouettes to full detail as you zoom in. Manual pan and zoom always take precedence.
    </td>
  </tr>
</table>

<sub>Want to open the canvas shown above inside Copilot Desktop? Choose <strong>⋯ → Import workspace…</strong> and select <a href="examples/about-contextarium.json"><code>examples/about-contextarium.json</code></a>.</sub>

---

## Commands

The canvas starts empty with automatic composition paused. Drive it naturally in chat or with `/cx*`:

| Command | Cost | What it does |
| :--- | :--- | :--- |
| **`/cx`** `<request>` | Auto | Plain-English catch-all — visualize, tidy, clear, steer the camera, or toggle auto mode (`smart` / `always` / `off`). |
| **`/cx-brief`** `<topic>` | Fast AI | Build a 4–5 stop guided Story Beat tour ready for `▶ Play`. |
| **`/cx-lab`** `<question>` | Fast AI | Build an interactive simulation with live sliders, controls, and readouts. |
| **`/cx-compare`** `<A> vs <B>` | Fast AI | Build a side-by-side spatial contrast with clickable boundary links. |
| **`/cx-pr`** `[number\|url]` | **0 AI** | Watch a PR live — commits, failures-first CI checks, inline comments, and expandable diffs. |
| **`/cx-bridge`** `[on\|off \| list \| run <name> \| <cli> <goal>]` | **0 AI** | Save/run persistent `.bridge.json` CLI watchers with auto-reconnect and built-in `graph`, `table`, or `timeline` + ontology renderers. |
| **`/cx-narrate`** `[file.html]` | **0 AI** | Auto-export the live canvas (or take an HTML file) and embed synced neural MP3 voice narration. |
| **`/contextarium:feedback`** `[file] <details>` | Chat | Draft or file a bug report or feature request. |

---

<div align="center">

[Plugin Guide](docs/COPILOT-PLUGIN.md) · [Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md) · [Roadmap](docs/ROADMAP.md) · [MIT License](LICENSE)

</div>
