# Contextarium for Visual Studio Code

Add a zoomable spatial canvas beside **GitHub Copilot Chat** inside **Visual Studio Code**. Explanations, architecture maps, interactive labs, and live PR boards stay mounted in an editor tab while you control the camera, and your board saves automatically per workspace.

## Step 1: Explore with zero AI

1. Install **[Contextarium Canvas](https://marketplace.visualstudio.com/items?itemName=ericslandry.contextarium)** (`ericslandry.contextarium`) from the Visual Studio Marketplace.
2. Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **`Contextarium: Open Example Canvas`** (or run **`Contextarium: Open Canvas`** and click **Load example canvas**).
3. Practice navigating with zero AI:
   - Drag to pan, scroll or press `+`/`-` to zoom, and press `Home` to return to Overview.
   - Press `/` or `Ctrl+K` (`Cmd+K`) to filter and jump to any panel or Story Beat.
   - Click **`▶`** to play through the guided Story Beat tour.
   - Drag or split the Contextarium tab anywhere in your layout; new tabs open in your active editor group.

## Step 2: Run your first prompt

1. Open **Copilot Chat** and run any `@contextarium` command:
   ```text
   @contextarium /brief how OAuth PKCE works
   ```
   Visual authoring runs asynchronously in the extension host by default (`contextarium.asyncComposition`), keeping Copilot Chat unblocked while panels stream onto the canvas.
2. Or ask naturally in **Copilot Chat Agent Mode** using the registered Language Model Tools (`#contextariumInspect`, `#contextariumCommit`, `#contextariumControl`, `#contextariumBridge`).
3. `@contextarium` automatically includes your active editor path, selection or excerpt, diagnostics, recent Copilot Chat history, and attached `#file` references.

## Step 3: Go further

### Copilot Chat Commands (`@contextarium`)

| Command | Cost | What it does |
| :--- | :--- | :--- |
| **`@contextarium`** `<request>` | Copilot model | Compose, explain, or revise the spatial canvas in plain English. |
| **`@contextarium /brief`** `<topic>` | Copilot model | Build a 4-5 stop guided Story Beat walkthrough ready for `▶ Play`. |
| **`@contextarium /lab`** `<question>` | Copilot model | Build an interactive simulation panel with live sliders, controls, and readouts. |
| **`@contextarium /compare`** `<A> vs <B>` | Copilot model | Build a side-by-side spatial contrast with clickable links. |
| **`@contextarium /pr`** `[number\|url\|--once\|status\|stop]` | **0 AI** | Watch the current branch's GitHub PR (or target PR) live via `gh` with a status-bar toggle, or pass `--once` for a one-shot sync. |
| **`@contextarium /bridge`** `[on\|off\|status]` | **0 AI** | Check or toggle the opt-in loopback `/api` bridge (`127.0.0.1` + 256-bit bearer token). |
| **`@contextarium /boards`** `[list\|save\|load\|delete]` | **0 AI** | Save, list, switch, or delete named persistent boards under `~/.contextarium/boards/`. |
| **`@contextarium /clear`** | **0 AI** | Clear all panels from the canvas. |

### Copilot Chat Agent Mode Tools

| Tool | Reference | What it does |
| :--- | :--- | :--- |
| `contextarium_inspect_workspace` | `#contextariumInspect` | Inspects current panels, beats, links, render diagnostics, and the Contextarium authoring guide. |
| `contextarium_commit_workspace` | `#contextariumCommit` | Creates, updates, renames, or removes panels, Story Beats, and curved spatial links in place. |
| `contextarium_control_canvas` | `#contextariumControl` | Focuses a panel, returns to overview, plays/pauses/steps Story Beats, or clears the canvas. |
| `contextarium_configure_bridge` | `#contextariumBridge` | Checks or toggles the opt-in loopback `/api/*` bridge (prompts for confirmation when enabling). |

### Command Palette Commands

- **`Contextarium: Open Canvas`**: Open the workspace canvas in your active editor group (automatically restores your saved board for this workspace).
- **`Contextarium: Open Example Canvas`**: Load the interactive self-explainer workspace (`about-contextarium.json`).
- **`Contextarium: Clear Canvas`**: Clear all panels from the active workspace.
- **`Contextarium: Cancel Background Composition`**: Cancel an in-progress async `@contextarium` authoring job.
- **`Contextarium: Save Named Board`** / **`Contextarium: Switch Named Board`** / **`Contextarium: Delete Named Board`**: Manage persistent named boards under `~/.contextarium/boards/`.
- **`Contextarium: Stop Live PR Watcher`**: Stop an active `@contextarium /pr` live polling session.
- **`Contextarium: Toggle Loopback Bridge`**: Enable or disable the opt-in loopback `/api` bridge (`~/.contextarium/active-bridge.json`, supporting multiple open IDE windows matched by workspace path) so external MCP clients and CLI watchers can drive your open VS Code canvas. Set `contextarium.autoEnableBridge` to `true` in Settings to enable it automatically whenever the canvas opens.

For live GitHub PR watching, persistent `.bridge.json` CLI watchers, named boards, optional session token budgets (`contextarium.sessionTokenBudget` and `contextarium.showUsageInChat`), and offline or neural-narrated HTML export (`runtime/narrate.py` sends Story Beat text to Microsoft Edge cloud TTS), see [Advanced Features](../ADVANCED.md) or browse the [Examples Gallery](../examples/) (including *Ways to Ask Your Agent*, *A Real Session, Turn by Turn*, and *Live Boards with Zero AI*).

### Token usage & budgets

- Authoring boards via `@contextarium` (or Agent Mode tools `#contextariumCommit`) invokes your selected Copilot Chat model and consumes Copilot tokens/requests.
- By default, VS Code shows estimated per-run and session token totals (`contextarium.showUsageInChat: true`) and leaves the session budget unlimited (`contextarium.sessionTokenBudget: 0`). Set `contextarium.sessionTokenBudget` to any positive integer to stop further AI runs once the cap is reached; zero-AI commands (`/pr`, `/bridge`, `/boards`, `/clear`) remain unrestricted.

## Security & Trust Model

- Serves the spatial renderer strictly on `127.0.0.1:<ephemeral-port>` with a strict offline CSP (`connect-src 'self'`, no remote scripts or iframes) inside a script-free, `localResourceRoots: []` Webview `<iframe>` (`portMapping`) with exact `Host` (`421`) and `Origin` (`403`) checks.
- Authored panels never receive VS Code APIs, agent credentials, or native command dispatch.
- The external `/api/*` bridge is disabled by default, requires a per-session 256-bit bearer token (`0600` in `~/.contextarium/active-bridge.json`, never echoed in LLM tool outputs), and rejects browser `Origin` headers (`403`).
