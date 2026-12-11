// Single source of truth for Contextarium's dual-host skill catalogs:
// - `skills/` (GitHub Copilot CLI / plugin native extension tools)
// - `.agents/skills/` (Antigravity IDE & generic stdio MCP clients)

const CANVAS_OPEN_RULE_COPILOT =
  'Check `inspect_workspace` first: if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, skip `open_canvas` (never invent a fresh `instanceId`, which opens a duplicate tab).';

const SUBAGENT_DELEGATION_RULE =
  '2. Keep chat responsive (`< 5s` blocked): when your host supports background subagents, delegate authoring immediately so chat returns right away.';

const MCP_VERIFY_TAIL =
  'Verify `inspect_workspace.diagnostics` and call `capture_canvas` (overview + dense panels) to catch any overlap, contrast, or clipping issues';

const PR_COMPANION_CAPABILITIES =
  'adaptive layout, failed CI log tails when available, browser-local **Copy for chat** buttons, and structured `prContext` exposed via `inspect_workspace`';

function frontmatter({ name, description, argumentHint = null }) {
  const safeDesc = /[:#]/.test(description) && !description.startsWith('"')
    ? JSON.stringify(description)
    : description;
  const lines = [
    '---',
    `name: ${name}`,
    `description: ${safeDesc}`,
    ...(argumentHint ? [`argument-hint: ${JSON.stringify(argumentHint)}`] : []),
    '---',
    '',
  ];
  return lines.join('\n');
}

function buildCopilotSkills() {
  return {
    cx: frontmatter({
      name: 'cx',
      description: 'Plain-English shorthand to drive the Contextarium spatial canvas (visualize, tidy, clear, steer the camera, or toggle auto mode).',
      argumentHint: '<topic, layout change, or canvas instruction>',
    }) + [
      '# Drive Contextarium (`/cx`)',
      '',
      'Interpret the user\'s plain-English request. First check `inspect_workspace`: if `canvasOpen` is `false`, call `open_canvas` using `recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, do **not** open a new canvas instance (only focus using `openInstanceIds[0]` if needed, and never invent a fresh `instanceId`). Then call the matching Contextarium Canvas tool directly, keeping your chat confirmation concise:',
      '',
      '- **Visualize, map, explain, diagram, or tidy:** Call `request_visualization` with a clear `intent`, relevant `context` from the current conversation, and `strategy: "parallel"` for multi-panel architectures/walkthroughs/comparisons (or omit/`"auto"` for single-panel requests).',
      '- **Direct canvas control (clear, focus, overview, play/pause/step):** Call `control_canvas` immediately without starting a background model run.',
      '- **Named board snapshots (save, list, load, or delete boards):** Call `manage_boards` immediately without starting a background model run.',
      '- **Automatic composition mode (`off`, `smart`, `always`):** Call `set_automatic_composition`.',
      '- **Session usage & opt-in budget:** Call `inspect_workspace` to report `sessionUsage` (AIU/run totals and budget status), or `set_usage_budget` (`maxRuns`, `maxNanoAiu`, `resetUsage`; `0` or `null` clears) when the user wants to set, inspect, or clear a session cap.',
      '- **No arguments:** Call `inspect_workspace` and briefly summarize what is on the canvas (plus `sessionUsage`) and the dedicated `/cx-*` skills (`cx-brief`, `cx-lab`, `cx-compare`, `cx-pr`, `cx-bridge`, `cx-narrate`, `cx-feedback`).',
      '',
    ].join('\n'),

    'cx-brief': frontmatter({
      name: 'cx-brief',
      description: 'Build a 4–5 stop guided Story Beat walkthrough in Contextarium ready for Play mode.',
      argumentHint: '<topic>',
    }) + [
      '# Guided Story Beat walkthrough (`/cx-brief`)',
      '',
      `${CANVAS_OPEN_RULE_COPILOT} Then call \`request_visualization\` with \`strategy: "parallel"\`, relevant context from the current conversation, and an \`intent\` requesting a **4–5 stop guided Story Beat walkthrough (\`beats\`)** in Contextarium, always including panel #1 as the first panel stop (never skipping from Overview straight to panel #2), ready for \`▶ Play\` film mode, with clean \`links\` and concise \`caption\` + optional spoken \`narration\` lines for each stop. Keep your chat reply brief.`,
      '',
    ].join('\n'),

    'cx-compare': frontmatter({
      name: 'cx-compare',
      description: 'Build a side-by-side spatial comparison in Contextarium with links highlighting tensions and trade-offs.',
      argumentHint: '<A> vs <B>',
    }) + [
      '# Side-by-side spatial comparison (`/cx-compare`)',
      '',
      `${CANVAS_OPEN_RULE_COPILOT} Then call \`request_visualization\` with \`strategy: "parallel"\`, relevant context from the current conversation, and an \`intent\` requesting a **side-by-side spatial contrast** in Contextarium using clickable \`links\` to highlight tensions, trade-offs, and shared boundaries between the compared options. Keep your chat reply brief.`,
      '',
    ].join('\n'),

    'cx-lab': frontmatter({
      name: 'cx-lab',
      description: 'Build an interactive Contextarium simulation panel with sliders, controls, and live readouts.',
      argumentHint: '<question or system to simulate>',
    }) + [
      '# Interactive simulation lab (`/cx-lab`)',
      '',
      `${CANVAS_OPEN_RULE_COPILOT} Then call \`request_visualization\` with relevant context from the current conversation and an \`intent\` requesting an **interactive \`.ct-sheet\` simulation** in Contextarium with sliders, step/run controls, and live readouts so the user can test trade-offs hands-on directly in the canvas. Keep your chat reply brief.`,
      '',
    ].join('\n'),

    'cx-pr': frontmatter({
      name: 'cx-pr',
      description: `Sync the current branch's PR (or a specific PR number/URL) to the Contextarium canvas immediately with ${PR_COMPANION_CAPABILITIES}, and zero AI calls.`,
      argumentHint: '[number|url|stop] [--once|--interval <s>]',
    }) + [
      '# Live GitHub PR canvas sync (`/cx-pr`)',
      '',
      'Run the entire PR sync and watcher yourself under normal Copilot permissions. **Do not** print a manual shell command for the user to run, **do not** ask first, and **never** ask the user to copy/paste a token:',
      '',
      '- If the user asks to **stop** (`/cx-pr stop`), terminate any background `push.mjs pr` watcher you started and report that live PR polling has stopped.',
      '- Otherwise:',
      '  1. Check `inspect_workspace` first: if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`); if `canvasOpen` is already `true`, do not open a duplicate instance (never invent a fresh `instanceId`). Then call `configure_external_bridge({ "enabled": true })` to obtain `{ url, registryPath, pushScript, nodeExecutable }` (this updates `~/.contextarium/active-bridge.json` with `0600` permissions so `push.mjs` authenticates automatically without exposing the bearer token in chat or shell history).',
      `  2. Immediately execute a one-shot sync (\`--once\`) with your shell tool so the PR appears on the canvas right away (${PR_COMPANION_CAPABILITIES}). If the user omitted \`<number|url>\`, omit it from the command too (\`push.mjs pr\` auto-detects the current branch's PR via \`gh pr view\`):`,
      "     - PowerShell: `& '<nodeExecutable>' '<pushScript>' pr [number|url] --once`",
      "     - Bash/sh: `'<nodeExecutable>' '<pushScript>' pr [number|url] --once`",
      '     (Pass `--repo <owner/repo>` if the current working directory is not inside the PR\'s git repo.)',
      '  3. Unless the user explicitly passed `--once`, immediately start the continuous live watcher in the background (`\'<nodeExecutable>\' \'<pushScript>\' pr [number|url]` plus `--interval <s>` if requested; omit `--once`) so new commits, CI checks + log tails, changed files/diffs, and inline + general review comments stream to the canvas automatically with zero LLM calls and ETag (`304`) caching.',
      '  4. Reply concisely confirming which PR is rendered on the canvas and whether the background watcher is running (`Live` vs. `Snapshot`).',
      '',
    ].join('\n'),

    'cx-narrate': frontmatter({
      name: 'cx-narrate',
      description: 'Export the live Contextarium canvas (or take an existing exported HTML file) and embed neural MP3 voice narration via Microsoft Edge cloud TTS (asks before sending text to cloud).',
      argumentHint: '[output-or-existing.html]',
    }) + [
      '# Export & narrate a playable HTML explainer (`/cx-narrate`)',
      '',
      'Produce a self-contained playable HTML explainer with synced neural MP3 voice narration using `runtime/narrate.py` (`pip install edge-tts`; works on Windows, macOS, and Linux with no `ffmpeg`):',
      '',
      '1. **Disclose cloud TTS egress and confirm first:**',
      '   - Tell the user upfront that `runtime/narrate.py` sends Story Beat captions and `narration` text over the network to **Microsoft Edge\'s cloud text-to-speech service (`edge-tts`)**, so it should **not** be used on confidential boards.',
      '   - Mention the 100% offline alternatives available from the canvas **`⋯ → Export playable HTML…`** menu (**Silent** playback or built-in **Browser voice**).',
      '   - **Ask the user to confirm cloud TTS upload before running `runtime/narrate.py`** (unless the user already confirmed cloud TTS in their current prompt). You may still inspect/export offline HTML right away, or wait until confirmed.',
      '2. **Export the current Contextarium canvas automatically (if the user did not pass an existing `.html` file):**',
      '   - Call `inspect_workspace` to check the workspace\'s `beats`.',
      '   - If the workspace has no `beats` or its `beats` lack fuller spoken `narration` lines, **confirm explicitly with the user that generating or enriching narration scripts will consume Copilot tokens** before calling `request_visualization`. If the user prefers zero token usage and `beats` already exist, proceed directly with the existing captions/narration.',
      '   - Check `externalBridge.enabled` from `inspect_workspace`. Call `configure_external_bridge({ enabled: true })` to obtain `{ url, registryPath, pushScript, nodeExecutable }` (and note whether you should disable it again afterward).',
      '   - Export the live canvas to a playable HTML file (default `contextarium-explainer.html` in the current working directory, or the user\'s requested output path) via (`push.mjs` auto-discovers `~/.contextarium/active-bridge.json`):',
      '     `"<nodeExecutable>" "<pushScript>" export-html "<out.html>"`',
      '   - If the external bridge was previously disabled, call `configure_external_bridge({ enabled: false })` right after the export completes.',
      '3. **Synthesize and embed the neural MP3 narration (only after cloud TTS confirmation):**',
      '   - Locate `runtime/narrate.py` (sibling to `push.mjs` in the plugin package) and run `python "<narrateScript>" "<explainer.html>"` (or `--out "<target.html>"` when replacing/naming the output) under normal Copilot permissions.',
      '4. Always include the **full absolute path** to the generated narrated HTML file in your reply (not just a relative filename) along with the narration duration.',
      '',
    ].join('\n'),

    'cx-bridge': frontmatter({
      name: 'cx-bridge',
      description: "Toggle Contextarium's opt-in local loopback API bridge, manage persistent bridge manifests, or launch a live zero-AI watcher for any CLI or system of record.",
      argumentHint: '[on|off | list | run <name> | <cli or source> <what to track> [--once]]',
    }) + [
      '# Contextarium external bridge (`/cx-bridge`)',
      '',
      '## Status, toggle, or saved bridges',
      '',
      '- **No arguments (or `status`):** Call `configure_external_bridge({})` and report bridge status plus any saved manifests via `node "<pushScript>" bridge list`.',
      '- **`on`:** Check `inspect_workspace` first; if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`, never inventing a fresh `instanceId`). Then call `configure_external_bridge({ "enabled": true })` to enable the loopback bridge (which also updates `~/.contextarium/active-bridge.json` for automatic discovery/reconnection).',
      '- **`off`:** Call `configure_external_bridge({ "enabled": false })` to disable the bridge, revoke the session token, and clear the active bridge registry entry.',
      '- **`list`:** Run `node "<pushScript>" bridge list` to show saved user-scope (`~/.contextarium/bridges/*.bridge.json`) and repo-scope (`.contextarium/bridges/*.bridge.json`) manifests.',
      '- **`run <name> [--once] [--interval <s>] [--allow-repo-bridge]`:** Check `inspect_workspace` first; if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`, never inventing a fresh `instanceId`). Ensure the bridge is enabled (`configure_external_bridge({ "enabled": true })`), run a `--once` verification via `node "<pushScript>" bridge run <name> --once` (user bridges in `~/.contextarium/bridges/` take precedence; repo-scoped `.contextarium/bridges/*.bridge.json` manifests require explicit `--allow-repo-bridge` opt-in after inspecting the command), and unless `--once` was requested, launch `node "<pushScript>" bridge run <name>` in the background (it auto-discovers the active bridge and auto-reconnects if the canvas server restarts).',
      '',
      '## Data-shape-first CLI / system-of-record bridge (`<cli or source> <what to track>`)',
      '',
      'Follow this four-step workflow to wire up a reusable, zero-AI live bridge:',
      '',
      '### 1. Inspect schema/ontology AND sample data to classify the data shape',
      '- Check `inspect_workspace` first; if `canvasOpen` is `false`, call `open_canvas` with `instanceId: recommendedInstanceId` (`"contextarium"`, never inventing a fresh `instanceId`). Then enable the bridge via `configure_external_bridge({ "enabled": true })` to obtain `{ url, registryPath, pushScript, nodeExecutable }` (`push.mjs` reads the bearer token directly from `~/.contextarium/active-bridge.json`).',
      '- Run read-only commands (`<cli> --help`, subcommand help, **any schema/ontology command** such as `<cli> schema --json`, and a read-only sample query) under normal Copilot approval. Never run destructive or mutating commands.',
      '- **Inspect the schema even when the live store is empty or sparse** so you model the real entity and relationship types instead of falling back to flat status cards.',
      '- Classify the data shape: **graph** (entities + relationships), **tabular** (rows/columns), **timeline** (chronological events), or **custom** spatial architecture.',
      '',
      '### 2. Choose persistent manifest + built-in renderer (preferred) or custom spatial script',
      '- **Preferred for graph, tabular, or timeline JSON sources:** Save a persistent bridge manifest (`~/.contextarium/bridges/<slug>.bridge.json` for user scope, or `.contextarium/bridges/<slug>.bridge.json` for repo scope) via `push.mjs bridge save`:',
      '  ```json',
      '  {',
      '    "format": "contextarium-bridge",',
      '    "version": 1,',
      '    "name": "my-graph",',
      '    "title": "My Knowledge Graph",',
      '    "command": ["my-cli", "export", "--json"],',
      '    "schemaCommand": ["my-cli", "schema", "--json"],',
      '    "renderer": "graph",',
      '    "interval": 15,',
      '    "ontology": {',
      '      "nodes": {',
      '        "Service": { "color": "#f0b44c", "shape": "hexagon", "panel": true, "titleField": "name", "summaryField": "summary" }',
      '      },',
      '      "edges": {',
      '        "DEPENDS_ON": { "color": "#7fb0da", "style": "dashed", "label": "depends on" }',
      '      }',
      '    }',
      '  }',
      '  ```',
      '  - Supported `renderer` values: `"graph"` (hybrid interactive SVG hero graph + `.ct-lod-stack` type-grouped satellite panels + ontology legend + linked brushing + persistent diff/recency badges), `"table"`, `"timeline"`, or `"raw"` (when a script emits a full Contextarium commit JSON).',
      '  - If the source CLI outputs custom JSON that needs light normalization into `{ nodes, edges }` / `{ rows }` / `{ events }`, write a tiny zero-dependency adapter script that prints normalized JSON to stdout and point `manifest.command` at it (`["node", "/path/to/adapter.mjs"]`).',
      '- **For custom spatial layouts (`renderer: "raw"` or standalone script):** Treat the canvas as spatial terrain, not a grid of identical cards. Use hero + satellite panels with `.ct-lod-stack`, cross-panel selection via `lifecycle.on(\'select\', ...)` / `data-select`, and persistent item-level recency cues.',
      '',
      '### 3. Accurate Contextarium `/api/*` & CSS token contract cheat sheet',
      '- **Theme tokens (Contextarium is DARK-THEMED):**',
      '  - `--ct-bg`: `#0b0f16` (deep dark canvas background)',
      '  - `--ct-surface`: `#121a26` (elevated dark panel surface)',
      '  - `--ct-border`: `#283346` (subtle border)',
      '  - `--ct-fg`: `#ece5d6` (light primary text)',
      '  - `--ct-fg-muted`: `#8d97a8` (secondary text)',
      '  - `--ct-accent`: `#f0b44c` (brass amber highlight)',
      '  - `--ct-info`: `#7fb0da`, `--ct-warn`: `#d27a45`, `--ct-success`: `#5ccb8a`',
      '- **Built-in utility classes:** `.ct-panel` (dark elevated panel), `.ct-sheet` (warm light parchment panel with dark text `#19222d`), `.ct-stage`, `.ct-callout`, `.ct-eyebrow`, `.ct-lead`, `.ct-grid`, `.ct-pill`, and turnkey semantic zoom `.ct-lod-stack` (`<div class="ct-lod-far">...</div>` + `<div class="ct-lod-detail">...</div>`).',
      '- **Cross-panel linked brushing:** Use `data-select="<key>"`, `data-focus="<panelId>"`, `lifecycle.select(key)`, `lifecycle.focus(panelId, { select: key })`, `lifecycle.emit(event, payload)`, and `lifecycle.on(event, handler)`.',
      '- **Loopback HTTP endpoints** (`Authorization: Bearer <token>`, `Content-Type: application/json`, **no `Origin` header**):',
      '  - `GET <url>/workspace` → `{ "workspace": { "generation", "revision", "compositions": [...], "beats": [...], "links": [...] }, "presentation": {...}|null, "diagnostics": [{ "id", "kind", "message" }] }`',
      '  - `POST <url>/commit` → `{ "upsert": [...], "remove": [...], "removeIfPresent": [...], "ignoreMissingRemovals": true, "links": [{ "from", "to", "label" }], "beats": [{ "id": "<existing-or-upserted-composition-id-or-null>", "caption": "..." }], "focusId": "<id>"|null }`',
      '    - **Important:** `beat.id` (or alias `beat.targetId`) must be an existing/upserted composition ID or `null` for overview; never invent a beat ID.',
      '    - Prefer `removeIfPresent` or `ignoreMissingRemovals: true` for idempotent stateless cleanup.',
      '  - `POST <url>/status` → `{ "kind": "busy" | "idle" | "notice" | "error", "text": "...", "detail": "..." }`',
      '  - `POST <url>/control` → `{ "action": "focus" | "overview" | "play" | "pause" | "step" | "clear", "targetId"?, "beatIndex"? }`',
      '',
      '### 4. Verify with `--once`, check diagnostics, and start live background watcher automatically',
      '- Run a `--once` sync immediately (`"<nodeExecutable>" "<pushScript>" bridge run <name> --once`, which auto-discovers `~/.contextarium/active-bridge.json` without exposing the bearer token).',
      '- Call `inspect_workspace` and verify `diagnostics` is empty (no script errors, broken `data-focus` targets, or severe overflow).',
      '- **Unless the user passed `--once`**, launch the live watcher automatically in the background (matching `/cx-pr` zero-copy ergonomics; do not just print a manual command for the user to copy). Report the saved manifest path, rendered summary, and how to re-attach later (`/cx-bridge run <name>`).',
      '',
    ].join('\n'),

    'cx-feedback': frontmatter({
      name: 'cx-feedback',
      description: 'Draft or file a bug report or improvement for the Contextarium plugin with structured root-cause diagnostics.',
      argumentHint: '[file] [details]',
    }) + [
      '# Report Contextarium feedback (`/cx-feedback`)',
      '',
      'Help the user report a bug, visual glitch, or improvement for Contextarium with enough structured technical context to diagnose the root cause while protecting private data.',
      '',
      '1. **Gather live runtime diagnostics first (zero AI calls):**',
      '   - Call `inspect_workspace` to capture:',
      '     - `version` (Contextarium plugin version), `automaticMode`, `externalBridge.enabled`, `sessionUsage` (AIU/run totals and opt-in budget status), and `runtimeMetrics` (OS/arch, Node version, RSS/heap MB, CPU ms, open views, SSE streams, and active `bridgeWindows`)',
      '     - `recentWorkflows`, `lastWorkflow`, and `lastWorkflowFailure` (workflow `stage` such as `seed`/`enrich`, selected `agentOptions` model and reasoning effort, `fallback` reason, `elapsedMs`, `status`, `error`, and `agents` usage)',
      '     - `presentation` (viewport `width` x `height`, `zoom`, `follow`, `selection`)',
      '     - `diagnostics` (renderer-reported `script-error`, `css-error`, `missing-focus-target`, and `overflow` entries) and `lifecycleLog` (recent `open` / `onClose` / `session.clear` / `session.shutdown` / `sse-connect` timestamps, useful for reload or `/clear` issues)',
      '     - **Structural workspace telemetry** (counts of `compositions`, `beats`, and `links`; per-composition `id`, `x`, `y`, `width`, `height`, `scale`, `z`, `parent`, and byte lengths of `html`, `css`, and `js`)',
      '   - Inspect the mounted compositions locally to spot likely technical root causes (for example: nested `@scope` rules, unparsed/empty CSS, unclosed SVG tags, dark-on-dark colors, overlapping geometry, or overflowing boxes) and summarize your findings concisely.',
      '',
      '2. **Clarify missing user observations:**',
      '   - If the user gave no details, ask what they observed and what they expected. For a bug or visual issue, capture steps to reproduce, expected vs. actual behavior, and OS/Copilot app version if known. For an improvement, capture the use case and desired behavior. Preserve the user\'s observations and mark unknown facts as unknown.',
      '',
      '3. **Respect privacy boundaries before sharing:**',
      '   - **Safe by default (include in a collapsible `<details><summary>Contextarium diagnostics</summary>` block):** plugin version, OS/arch, Node version, `runtimeMetrics` (RSS/heap MB, CPU ms, SSE streams, `bridgeWindows`), `sessionUsage` (run counts, nano-AIU, and configured budget), model/reasoning effort/fallback, workflow stages and timings, viewport dimensions, renderer `diagnostics`, `lifecycleLog`, and the structural geometry/length table (no private text or source code). Include a brief **Steps to reproduce / Expected vs. Actual** section above the diagnostics block.',
      '   - **Opt-in only (ask before including in a public GitHub issue):** raw conversation prompts, repository names/code, secrets/tokens, or raw composition `html`/`css`/`js`. For visual bugs where the markup or CSS structure is key to diagnosing the issue, offer either:',
      '     - a **redacted minimal reproduction** (replacing private domain copy with generic placeholders while keeping the exact broken CSS/SVG/HTML structure), or',
      '     - saving a local screenshot via `capture_canvas` (when the canvas is open) and/or a local diagnostic JSON bundle for the user to review and attach manually.',
      '',
      '4. **Draft or file the issue:**',
      '   - Always show the user the concise GitHub issue title, body, and diagnostics block in chat.',
      '   - If the user explicitly asks to file the issue (for example with `/cx-feedback file <details>`), use the available GitHub issue tool or authenticated `gh` in `ericslandry/contextarium` under Copilot\'s permissions, and return the issue URL once GitHub confirms creation. If filing is unavailable, provide the draft and the [new issue page](https://github.com/ericslandry/contextarium/issues/new). Keep the feedback in chat.',
      '',
    ].join('\n'),
  };
}

function buildMcpSkills() {
  return {
    cx: frontmatter({
      name: 'cx',
      description: 'Plain-English shorthand to drive the Contextarium spatial canvas over MCP (visualize, tidy, clear, steer camera, or manage named boards).',
    }) + [
      '# Drive Contextarium (`/cx`)',
      '',
      'Drive the user\'s open Contextarium spatial canvas using the `contextarium` MCP server tools (`inspect_workspace`, `commit_workspace`, `control_canvas`, `capture_canvas`, `manage_boards`, `sync_pr`):',
      '',
      '1. Always call `inspect_workspace` first to read the current panels, camera presentation, diagnostics, `capabilities`, `guide` (`runtime/AUTHORING.md`), and connection `mode` (`ide-bridge` when connected to the IDE tab, or `local-browser` with a `canvasUrl` if the IDE loopback bridge is off).',
      '   - If `mode === "local-browser"` and the user wants panels inside their IDE tab, mention they can run **`Contextarium: Toggle Loopback Bridge`** (or enable `contextarium.autoEnableBridge`) once so future calls stream straight into their IDE tab.',
      '2. Match the user\'s request cleanly and keep chat responsive (`< 5s` blocked for visual authoring):',
      '   - **Direct canvas control (clear, focus, overview, play, pause, step):** Call `control_canvas` immediately.',
      '   - **Named boards (save, list, load, delete):** Call `manage_boards` immediately.',
      '   - **GitHub PR sync:** Call `sync_pr` immediately.',
      '   - **No arguments:** Summarize the current panels, `mode`, and available `/cx*` skills (`/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-boards`, `/cx-narrate`).',
      '   - **Visualize, map, explain, diagram, or tidy:**',
      '     - **Hosts with background subagents (e.g. Antigravity):** Launch a background coordinator subagent right away so chat unblocks in `< 5s` (include `canvasUrl` if `mode === "local-browser"`). For multi-panel boards (3+ panels), use **Smart Art Director → Parallel Fast Panel Authors**:',
      '       1. The **Art Director** commits a lean spatial skeleton first (panel IDs, titles, 140–240px open terrain geometry, multiscale `scale` + `parent`, `beats` starting with panel #1, `links`, lightweight `.ct-plate` landmark placeholders, plus a compact **Shared Story Contract** locking the exact concrete example entities, shared `data-ct-stepper` group, and 1-line step/turn progression) with `status: { kind: "busy", text: "Authoring panels", detail: "Skeleton ready" }` for fast First Paint.',
      '       2. Spawn **parallel `flash` panel authors** (1 per panel), passing the **Shared Story Contract** verbatim to every worker so linked panels tell the exact same story. Enrich each panel\'s `{ id, html, css, js }` incrementally via `commit_workspace({ upsert: [{ id, html, css, js }], status: { kind: "busy", ... } })`, using built-in `.ct-btn`, `.ct-meta`, `.ct-tag`, `.ct-pulse`, `.ct-signal-flow`, `.ct-draw`, and incremental `data-ct-stepper` (`data-step-min` / compact HTML+SVG cards instead of triplicating full SVG trees) to keep panels lean and fast.',
      `       3. Before finishing, check \`inspect_workspace.diagnostics\` and call \`capture_canvas\` (overview + dense panels) to verify framing, contrast, zero text/SVG overlap, and wired buttons, fix any flaws, and commit a final \`status: { kind: "notice", text: "Workspace ready" }\`.`,
      '     - **Thin MCP hosts without subagents:** Commit incrementally panel-by-panel with `status: { kind: "busy", ... }` (or `POST /api/compose` if `capabilities.compose` is `true`), then verify with `capture_canvas`.',
      '',
    ].join('\n'),

    'cx-boards': frontmatter({
      name: 'cx-boards',
      description: 'List, save, load, or delete named Contextarium workspace boards (~/.contextarium/boards/) with zero AI calls over MCP.',
    }) + [
      '# Named Contextarium boards (`/cx-boards`)',
      '',
      '1. Call the `contextarium` MCP tool `manage_boards` with `action` (`"list"`, `"save"`, `"load"`, or `"delete"`) and `name` when required.',
      '2. Reply concisely with the saved/loaded/deleted board summary or list of available boards.',
      '',
    ].join('\n'),

    'cx-brief': frontmatter({
      name: 'cx-brief',
      description: 'Build a 4-5 stop guided Story Beat walkthrough on the Contextarium spatial canvas over MCP, ready for Play mode.',
    }) + [
      '# Guided Story Beat walkthrough (`/cx-brief`)',
      '',
      '1. Call `inspect_workspace` on the `contextarium` MCP server to inspect existing panels, diagnostics, and load the canonical authoring guide (`guide`).',
      `${SUBAGENT_DELEGATION_RULE} For 3+ stops, act as **Smart Art Director → Parallel Fast Panel Authors**:`,
      '   - First commit the spatial skeleton (140–240px open terrain, multiscale `scale: 0.25–0.45` + `parent` depth, `.ct-lod-stack`, curved `links`, and **4–5 Story Beats** starting with panel #1—never skipping from Overview straight to panel #2—with `reveal`/`focusSelector`/`region` choreography where helpful) with `status: { kind: "busy", text: "Authoring walkthrough", detail: "Skeleton ready" }`.',
      '   - Enrich each panel in parallel via `commit_workspace({ upsert: [{ id, html, css, js }], status: { kind: "busy", ... } })`, using `.ct-plate`, `.ct-btn` vs. quiet `.ct-meta`/`.ct-tag`, `.ct-signal-flow`/`.ct-draw`, and `data-ct-stepper` per `guide`.',
      `3. ${MCP_VERIFY_TAIL} before marking \`status: { kind: "notice", text: "Walkthrough ready" }\`, and report \`canvasUrl\` if \`mode === "local-browser"\`.`,
      '',
    ].join('\n'),

    'cx-compare': frontmatter({
      name: 'cx-compare',
      description: 'Build a side-by-side spatial comparison on the Contextarium canvas over MCP with clickable links highlighting trade-offs.',
    }) + [
      '# Side-by-side spatial comparison (`/cx-compare`)',
      '',
      '1. Call `inspect_workspace` on the `contextarium` MCP server to inspect existing panels and load the authoring guide (`guide`).',
      '2. When your host supports background subagents, delegate authoring immediately so chat stays unblocked (`< 5s`). Compose a side-by-side spatial contrast with balanced `.ct-plate` panels (140–240px open terrain), clickable `links` highlighting tensions, trade-offs, and shared boundaries, wired `.ct-btn` / `data-select` linked brushing or `data-ct-stepper` synced turns, and quiet `.ct-meta` annotations following `guide`.',
      '3. Publish via `commit_workspace`, verify with `inspect_workspace.diagnostics` and `capture_canvas`, and reply concisely (plus `canvasUrl` if `mode === "local-browser"`).',
      '',
    ].join('\n'),

    'cx-lab': frontmatter({
      name: 'cx-lab',
      description: 'Build an interactive Contextarium simulation panel with live sliders, controls, and readouts over MCP.',
    }) + [
      '# Interactive simulation lab (`/cx-lab`)',
      '',
      '1. Call `inspect_workspace` on the `contextarium` MCP server to inspect existing panels and load the authoring guide (`guide`).',
      '2. When your host supports background subagents, delegate authoring immediately so chat stays unblocked (`< 5s`). Compose an interactive `.ct-sheet` simulation panel (plus supporting context `.ct-plate` panels if helpful) with native labeled sliders, wired `.ct-btn` controls, quiet `.ct-meta` readouts, `.ct-signal-flow`/`.ct-draw` SVG feedback, and clean `lifecycle.signal` / `lifecycle.onCleanup` JavaScript following `guide`.',
      '3. Publish via `commit_workspace`, verify with `inspect_workspace.diagnostics` and `capture_canvas`, and reply concisely with what parameters the user can manipulate (plus `canvasUrl` if `mode === "local-browser"`).',
      '',
    ].join('\n'),

    'cx-narrate': frontmatter({
      name: 'cx-narrate',
      description: 'Export the live Contextarium canvas (or take an existing HTML file) and embed neural MP3 voice narration via Microsoft Edge cloud TTS (asks before sending text to cloud).',
    }) + [
      '# Export & narrate playable HTML (`/cx-narrate`)',
      '',
      '1. **Disclose cloud TTS egress and confirm first:** Tell the user that `runtime/narrate.py` sends Story Beat captions and `narration` text to **Microsoft Edge\'s cloud text-to-speech service (`edge-tts`)** (not suitable for confidential boards; offline **Silent HTML** or built-in **Browser voice** alternatives are available in `⋯ → Export playable HTML…`). **Ask for explicit confirmation before running `runtime/narrate.py`** (unless already confirmed in the current prompt).',
      '2. If the user passed an existing `.html` file path, skip export. Otherwise call `inspect_workspace` via the `contextarium` MCP server to verify the canvas has Story Beats (note: generating missing narration text uses AI tokens), then export via `runtime/push.mjs export-html <out.html>` (reads `~/.contextarium/active-bridge.json`).',
      '3. After confirmation, run `python runtime/narrate.py "<explainer.html>"` (or `--out "<target.html>"`).',
      '4. Always report the **full absolute path** to the generated narrated HTML file and the narration duration.',
      '',
    ].join('\n'),

    'cx-pr': frontmatter({
      name: 'cx-pr',
      description: 'Sync the current branch GitHub PR (or target PR number/URL, or stop) onto the Contextarium canvas with zero AI calls over MCP.',
    }) + [
      '# Live GitHub PR canvas sync (`/cx-pr`)',
      '',
      '1. If the user asked to stop (`/cx-pr stop`), call `sync_pr` with `{ action: "stop" }`. Otherwise call `sync_pr` with `{ target, cwd }` (omit `target` to auto-detect the current branch\'s PR via `gh`).',
      '2. Read structured `prContext` from `inspect_workspace` whenever you need failing checks, log tails, or review comment excerpts in chat (panels never dispatch native commands; users can also use the browser-local **Copy for chat** buttons on cards).',
      '3. Reply concisely confirming the synced PR number, repository, and canvas mode (and include `canvasUrl` if `mode === "local-browser"`).',
      '',
    ].join('\n'),
  };
}

export function buildSkillDocuments() {
  const docs = [];
  for (const [name, content] of Object.entries(buildCopilotSkills())) {
    docs.push({ target: 'skills', name, relPath: `skills/${name}/SKILL.md`, content });
  }
  for (const [name, content] of Object.entries(buildMcpSkills())) {
    docs.push({ target: 'agents', name, relPath: `.agents/skills/${name}/SKILL.md`, content });
  }
  return docs;
}
