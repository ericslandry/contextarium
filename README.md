[![Contextarium: A living planetarium for your GitHub Copilot sessions.](docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

[![Copilot app plugin](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fericslandry%2Fcontextarium%2Fmain%2Fplugin.json&query=%24.version&prefix=v&label=Copilot%20app%20plugin&color=238636)](https://github.com/ericslandry/contextarium/releases)
[![VS Code extension](https://img.shields.io/visual-studio-marketplace/v/ericslandry.contextarium?label=VS%20Code%20extension&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium)

Contextarium is a native spatial canvas for the **[GitHub Copilot app](https://github.com/github/app)** ([docs](https://docs.github.com/en/copilot/how-tos/github-copilot-app)) and **[Visual Studio Code](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium)**. Chat scrolls away; Contextarium holds your evolving maps, interactive labs, live PR dashboards, and guided explainers while *you* hold the camera. Read [docs/INTENT.md](docs/INTENT.md) for the project vision and north star.

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** (no install required: pan, zoom, click any panel, press `/` or `Ctrl+K` to quick-jump, or press `▶`).

### Why use Contextarium alongside chat?

- **Keep architecture and context in sight:** Diagrams, comparisons, and interactive parameter labs stay mounted beside chat as you iterate instead of disappearing into scrollback.
- **Stay in control of the view:** Manual pan, zoom, quick-jump (`/` or `Ctrl+K`), pinning (`Pin`), and Story Beat playback (`▶`) always win over automatic camera moves.
- **Stream live local data with 0 AI calls:** Watch pull requests (`/cx-pr`, `@contextarium /pr`), stream CLI watchers (`/cx-bridge`), save named boards across sessions (`~/.contextarium/boards/`), and export offline playable HTML explainers.

---

## Quick Start

### GitHub Copilot app

In the **[GitHub Copilot app](https://github.com/github/app)** (optional shortcuts use GitHub's official `github.com/copilot/app/launch` links and only pre-fill the form or draft; nothing installs or runs until you confirm):

1. **Add the marketplace** `ericslandry/contextarium` under **Customize → Add → Manage marketplaces**.
   - Or [pre-fill it in the GitHub Copilot app ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fplugins%2Fmarketplace%2Fadd%3Fsource%3Dericslandry%252Fcontextarium)
2. **Install `contextarium`** from the marketplace (or click **Refresh catalog → Update** if already installed).
   - Or [open the install prompt ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fplugins%2Finstall%3Fsource%3Dcontextarium%2540contextarium)
3. **Run your first prompt** in a fresh session:
   - Or [open a draft chat ↗](https://github.com/copilot/app/launch?open=ghapp%3A%2F%2Fsession%2Fnew%3Fprompt%3D%252Fcx-brief%2520how%2520OAuth%2520PKCE%2520works) and press **Enter**

```text
/cx-brief how OAuth PKCE works
```

Copilot opens Contextarium and composes a multi-panel walkthrough with clickable links and guided Story Beats. Press **`▶`** in the bottom bar to watch the camera fly stop-to-stop, or pan and zoom anytime; manual navigation always wins.

Other great first prompts:
- `/cx-lab queue backlog vs review capacity`: interactive simulation with live sliders
- `/cx-pr`: stream your current branch's open PR, CI checks, comments, and diffs (0 AI calls)
- `/cx-narrate`: export the live canvas as a single offline HTML file with neural voiceover

<details>
<summary>Install via Copilot CLI instead</summary>

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin install contextarium@contextarium
```

</details>

### Visual Studio Code

Install **[Contextarium Canvas](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium)** (`ericslandry.contextarium`) from the Visual Studio Marketplace:

- [Install from Visual Studio Marketplace ↗](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium) · [Open in VS Code ↗](vscode:extension/ericslandry.contextarium)
- Or run in a terminal:

```sh
code --install-extension ericslandry.contextarium
```

Then open **Copilot Chat** in VS Code and try:

```text
@contextarium /brief how OAuth PKCE works
```

Contextarium opens beside your chat tab with interactive panels, Story Beats, Light/Dark/High-Contrast theme sync, active-editor awareness, live-polling `/pr` monitoring, per-workspace board persistence, and named boards (`@contextarium /boards`). You can also use natural language in Copilot Chat via the registered Language Model Tools, or open the built-in self-explainer with **`Contextarium: Open Example Canvas`**. See [vscode/README.md](vscode/README.md) for details.

---

## See it in action

Contextarium runs side by side with your chat inside the GitHub Copilot app. The screenshots below show Contextarium's own self-explainer workspace (interactive HTML, SVG, and JavaScript panels you can click, zoom into, or play through stop-by-stop), and you can explore this exact canvas live in your browser with the [narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html).

![Contextarium running live inside the GitHub Copilot app with /cx* skills and its self-explainer workspace](docs/preview-copilot.jpg)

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

<sub>Want to open the canvas shown above inside the GitHub Copilot app? Choose <strong>⋯ → Import workspace…</strong> and select <a href="examples/about-contextarium.json"><code>examples/about-contextarium.json</code></a>.</sub>

---

## Commands

The canvas starts empty with automatic composition paused. Drive it naturally in chat or with `/cx*`:

| Command | Cost | What it does |
| :--- | :--- | :--- |
| **`/cx`** `<request>` | Auto | Plain-English catch-all: visualize, tidy, clear, steer the camera, or toggle auto mode (`smart` / `always` / `off`). |
| **`/cx-brief`** `<topic>` | Fast AI | Build a 4–5 stop guided Story Beat tour ready for `▶ Play`. |
| **`/cx-lab`** `<question>` | Fast AI | Build an interactive simulation with live sliders, controls, and readouts. |
| **`/cx-compare`** `<A> vs <B>` | Fast AI | Build a side-by-side spatial contrast with clickable boundary links. |
| **`/cx-pr`** `[number\|url]` | **0 AI** | Watch a PR live: commits, failures-first CI checks, inline comments, and expandable diffs. |
| **`/cx-bridge`** `[on\|off \| list \| run <name> \| <cli> <goal>]` | **0 AI** | Save/run persistent `.bridge.json` CLI watchers with auto-reconnect and built-in `graph`, `table`, or `timeline` + ontology renderers. |
| **`/cx-narrate`** `[file.html]` | **0 AI** | Auto-export the live canvas (or take an HTML file) and embed synced neural MP3 voice narration. |
| **`/cx-feedback`** `[file] <details>` | Chat | Draft or file a bug report or feature request. |

---

Spatial UX inspired by Intuition Machine's [Who Holds the Loop](https://intuitionmachine.com/explainers/Who%20Holds%20the%20Loop/index.html).

[Intent](docs/INTENT.md) · [Plugin Guide](docs/COPILOT-PLUGIN.md) · [VS Code Guide](vscode/README.md) · [Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md) · [Roadmap](docs/ROADMAP.md) · [MIT License](LICENSE)
