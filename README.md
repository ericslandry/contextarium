[![Contextarium: A living spatial planetarium for your AI coding sessions.](docs/social-preview.jpg)](https://ericslandry.github.io/contextarium/docs/explainer.html)

**Contextarium** is a living spatial canvas for AI coding sessions — running natively in **[Visual Studio Code](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium)**, **[Open VSX IDEs](https://open-vsx.org/extension/ericslandry/contextarium)** (Antigravity, Cursor, Windsurf, VSCodium), the **[GitHub Copilot app](https://github.com/github/app)**, and any **[MCP-compatible agent](#any-mcp-agent-antigravity-claude-code-cursor-codex-gemini-cli)** (Claude Code, Codex, Gemini CLI, and more). Chat scrolls away; Contextarium holds your evolving architecture maps, interactive labs, live PR dashboards, and guided explainers while *you* hold the camera. Read [docs/INTENT.md](docs/INTENT.md) for the project vision and north star.

**[▶ Try the live narrated explainer](https://ericslandry.github.io/contextarium/docs/explainer.html)** · **[▶ Watch *One Canvas, Every IDE*](https://ericslandry.github.io/contextarium/examples/contextarium-explainer-narrated.html)** *(no install required: pan, zoom, click any panel, press `/` or `Ctrl+K` to quick-jump, or press `▶`)*

### Why use Contextarium alongside chat?

- **One canvas across every IDE & agent:** Use the same spatial workspace in VS Code, Antigravity, Cursor, Windsurf, the GitHub Copilot app, or a standalone local browser via MCP.
- **Keep architecture and context in sight:** Diagrams, comparisons, and interactive parameter labs stay mounted beside chat as you iterate instead of disappearing into scrollback.
- **Stay in control of the view:** Manual pan, zoom, quick-jump (`/` or `Ctrl+K`), pinning (`Pin`), and Story Beat playback (`▶`) always win over automatic camera moves.
- **Stream live local data with 0 AI calls:** Watch pull requests (`/cx-pr`, `@contextarium /pr`, `sync_pr`), stream CLI watchers (`/cx-bridge`), share named boards across sessions (`~/.contextarium/boards/`), and export offline playable HTML explainers with neural voiceover.

---

## Quick Start

### VS Code & Open VSX IDEs (Antigravity, Cursor, Windsurf, VSCodium)

Install **Contextarium Canvas** (`ericslandry.contextarium`) from either registry:

- **VS Code:** [Visual Studio Marketplace ↗](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium) · [Open in VS Code ↗](vscode:extension/ericslandry.contextarium) · `code --install-extension ericslandry.contextarium`
- **Antigravity, Cursor, Windsurf, VSCodium:** [Open VSX Registry ↗](https://open-vsx.org/extension/ericslandry/contextarium) *(search `ericslandry.contextarium` in your IDE's Extensions panel)*

**Using it in VS Code (Copilot Chat):**

```text
@contextarium /brief how OAuth PKCE works
```

Contextarium opens beside chat with interactive panels, Story Beats, Light/Dark/High-Contrast theme sync, active-editor & conversation awareness, live-polling `/pr` monitoring, per-workspace persistence, and named boards (`@contextarium /boards`). It also registers four Language Model Tools for Agent Mode, plus **`Contextarium: Open Example Canvas`** to explore the built-in self-explainer. See [vscode/README.md](vscode/README.md) for details.

**Using it in Antigravity, Cursor, Windsurf, or any Open VSX IDE:**

Open the canvas (`Contextarium: Open Canvas`), run **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge` in Settings), and connect your agent using the MCP server below so updates stream straight into your IDE tab.

---

### Any MCP Agent (Antigravity, Claude Code, Cursor, Codex, Gemini CLI)

Point any MCP client at Contextarium's zero-dependency stdio MCP server (`runtime/mcp.mjs`):

```json
{
  "mcpServers": {
    "contextarium": {
      "command": "node",
      "args": ["/path/to/contextarium/runtime/mcp.mjs"]
    }
  }
}
```

- **Live IDE attachment:** When an IDE Canvas tab has its loopback bridge enabled (`~/.contextarium/active-bridge.json`), MCP calls (`inspect_workspace`, `commit_workspace`, `control_canvas`, `manage_boards`, `sync_pr`) stream straight into that IDE tab.
- **Zero-IDE browser fallback:** If no IDE bridge is active, the MCP server automatically starts a local `127.0.0.1` canvas and gives you a browser URL.
- **Bundled `/cx*` skills:** This repo includes agent skills under [`.agents/skills/`](.agents/skills) (`/cx`, `/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-boards`, `/cx-narrate`) for Antigravity and compatible skill hosts.

---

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

Contextarium opens beside chat and composes a multi-panel walkthrough with clickable links and guided Story Beats. Press **`▶`** in the bottom bar to watch the camera fly stop-to-stop, or pan and zoom anytime; manual navigation always wins.

<details>
<summary>Install via Copilot CLI instead</summary>

```sh
copilot plugin marketplace add ericslandry/contextarium
copilot plugin install contextarium@contextarium
```

</details>

---

## See it in action

Contextarium runs side by side with your chat inside your IDE, the GitHub Copilot app, or a local browser window. The screenshots below show Contextarium's interactive HTML, SVG, and JavaScript panels, and you can explore both the [self-explainer](https://ericslandry.github.io/contextarium/docs/explainer.html) and the [*One Canvas, Every IDE* walkthrough](https://ericslandry.github.io/contextarium/examples/contextarium-explainer-narrated.html) live in your browser with synced narration.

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

---

## Commands & Workflows

Drive Contextarium in plain English, via `/cx*` skills (Copilot app, Antigravity, skill hosts), via `@contextarium` slash commands in VS Code, or directly over MCP (`inspect_workspace`, `commit_workspace`, `control_canvas`, `manage_boards`, `sync_pr`):

| Skill / Command | VS Code equivalent | Cost | What it does |
| :--- | :--- | :--- | :--- |
| **`/cx`** `<request>` | `@contextarium <request>` | Auto | Plain-English catch-all: visualize, tidy, clear, steer the camera, or toggle auto mode (`smart` / `always` / `off`). |
| **`/cx-brief`** `<topic>` | `@contextarium /brief <topic>` | AI | Build a 4–5 stop guided Story Beat tour ready for `▶ Play`. |
| **`/cx-lab`** `<question>` | `@contextarium /lab <question>` | AI | Build an interactive simulation with live sliders, controls, and readouts. |
| **`/cx-compare`** `<A> vs <B>` | `@contextarium /compare <A> vs <B>` | AI | Build a side-by-side spatial contrast with clickable boundary links. |
| **`/cx-pr`** `[number\|url]` | `@contextarium /pr [target]` | **0 AI** | Watch a PR live: commits, failures-first CI checks, inline comments, and expandable diffs. |
| **`/cx-boards`** `[list\|save\|load\|delete]` | `@contextarium /boards` | **0 AI** | Save, list, switch, or delete named boards stored in `~/.contextarium/boards/`. |
| **`/cx-bridge`** `[on\|off \| list \| run <name> \| <cli> <goal>]` | `@contextarium /bridge` | **0 AI** | Enable the loopback bridge or run persistent `.bridge.json` CLI watchers with auto-reconnect and built-in `graph`, `table`, or `timeline` renderers. |
| **`/cx-narrate`** `[file.html]` | `runtime/narrate.py` | **0 AI** | Export the live canvas (or take an HTML file) and embed synced neural MP3 voice narration. |
| **`/cx-feedback`** `[file] <details>` | GitHub Issues | Chat | Draft or file a bug report or feature request. |

---

Spatial UX inspired by Intuition Machine's [Who Holds the Loop](https://intuitionmachine.com/explainers/Who%20Holds%20the%20Loop/index.html).

[Intent](docs/INTENT.md) · [VS Code & Open VSX Guide](vscode/README.md) · [Copilot App Guide](docs/COPILOT-PLUGIN.md) · [Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md) · [Roadmap](docs/ROADMAP.md) · [MIT License](LICENSE)
