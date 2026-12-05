[![Contextarium: A living planetarium for your AI sessions.](docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

**Contextarium** is a spatial canvas that sits beside your AI chat. Instead of losing context, explanations, and explorations in linear scrollback, Contextarium keeps them arranged on a zoomable board while *you* control the camera. Read [docs/INTENT.md](docs/INTENT.md) for the project vision.

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** · **[▶ Watch *One Canvas, Every IDE*](https://ericslandry.github.io/contextarium/examples/contextarium-explainer-narrated.html)** *(no install required: pan, zoom, click any panel, press `/` or `Ctrl+K` to quick-jump, or press `▶`)*

### Why use Contextarium alongside chat?

- **Keep context in sight:** Explanations, comparisons, and interactive explorations stay mounted beside chat as you iterate instead of disappearing into scrollback.
- **Stay in control of the view:** Manual pan, zoom, quick-jump (`/` or `Ctrl+K`), pinning (`Pin`), and Story Beat playback (`▶`) always win over automatic camera moves.
- **Stream live data with 0 AI calls:** Watch pull requests, connect local CLI watchers, export offline playable HTML explainers with neural voiceover, and save or load named board snapshots (`~/.contextarium/boards/`) across sessions and tools.

## Quick Start

- [**Visual Studio Code**](vscode/README.md): Visual Studio Marketplace extension with `@contextarium` Copilot Chat commands and Agent Mode tools.
- [**Open VSX IDEs**](docs/MCP.md): Antigravity, Cursor, Windsurf, and VSCodium via Open VSX and stdio MCP.
- [**CLI Agents & Terminal Tools**](docs/CLI.md): Antigravity CLI (`agy`), Claude Code, Codex, Gemini CLI, Copilot CLI, and standalone zero-AI scripts.
- [**GitHub Copilot app**](docs/COPILOT-PLUGIN.md): Native Canvas plugin with one-click install links and `/cx*` skills.

## See it in action

Contextarium runs side by side with chat inside your IDE, the GitHub Copilot app, or a local browser window. The screenshots below show Contextarium's interactive HTML, SVG, and JavaScript panels, and you can explore both the [self-explainer](https://ericslandry.github.io/contextarium/docs/explainer.html) and the [*One Canvas, Every IDE* walkthrough](https://ericslandry.github.io/contextarium/examples/contextarium-explainer-narrated.html) live in your browser with synced narration.

![Contextarium running live beside chat with /cx* skills and its interactive self-explainer workspace](docs/preview-copilot.jpg)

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

<sub>Want to open the workspace shown above inside any Contextarium canvas? Choose <strong>⋯ → Import workspace…</strong> and select <a href="examples/about-contextarium.json"><code>examples/about-contextarium.json</code></a>.</sub>
