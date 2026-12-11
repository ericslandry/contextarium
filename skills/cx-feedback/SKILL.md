---
name: cx-feedback
description: Draft or file a bug report or improvement for the Contextarium plugin with structured root-cause diagnostics.
argument-hint: "[file] [details]"
---
# Report Contextarium feedback (`/cx-feedback`)

Help the user report a bug, visual glitch, or improvement for Contextarium with enough structured technical context to diagnose the root cause while protecting private data.

1. **Gather live runtime diagnostics first (zero AI calls):**
   - Call `inspect_workspace` to capture:
     - `version` (Contextarium plugin version), `automaticMode`, `externalBridge.enabled`, `sessionUsage` (AIU/run totals and opt-in budget status), and `runtimeMetrics` (OS/arch, Node version, RSS/heap MB, CPU ms, open views, SSE streams, and active `bridgeWindows`)
     - `recentWorkflows`, `lastWorkflow`, and `lastWorkflowFailure` (workflow `stage` such as `seed`/`enrich`, selected `agentOptions` model and reasoning effort, `fallback` reason, `elapsedMs`, `status`, `error`, and `agents` usage)
     - `presentation` (viewport `width` x `height`, `zoom`, `follow`, `selection`)
     - `diagnostics` (renderer-reported `script-error`, `css-error`, `missing-focus-target`, and `overflow` entries) and `lifecycleLog` (recent `open` / `onClose` / `session.clear` / `session.shutdown` / `sse-connect` timestamps, useful for reload or `/clear` issues)
     - **Structural workspace telemetry** (counts of `compositions`, `beats`, and `links`; per-composition `id`, `x`, `y`, `width`, `height`, `scale`, `z`, `parent`, and byte lengths of `html`, `css`, and `js`)
   - Inspect the mounted compositions locally to spot likely technical root causes (for example: nested `@scope` rules, unparsed/empty CSS, unclosed SVG tags, dark-on-dark colors, overlapping geometry, or overflowing boxes) and summarize your findings concisely.

2. **Clarify missing user observations:**
   - If the user gave no details, ask what they observed and what they expected. For a bug or visual issue, capture steps to reproduce, expected vs. actual behavior, and OS/Copilot app version if known. For an improvement, capture the use case and desired behavior. Preserve the user's observations and mark unknown facts as unknown.

3. **Respect privacy boundaries before sharing:**
   - **Safe by default (include in a collapsible `<details><summary>Contextarium diagnostics</summary>` block):** plugin version, OS/arch, Node version, `runtimeMetrics` (RSS/heap MB, CPU ms, SSE streams, `bridgeWindows`), `sessionUsage` (run counts, nano-AIU, and configured budget), model/reasoning effort/fallback, workflow stages and timings, viewport dimensions, renderer `diagnostics`, `lifecycleLog`, and the structural geometry/length table (no private text or source code). Include a brief **Steps to reproduce / Expected vs. Actual** section above the diagnostics block.
   - **Opt-in only (ask before including in a public GitHub issue):** raw conversation prompts, repository names/code, secrets/tokens, or raw composition `html`/`css`/`js`. For visual bugs where the markup or CSS structure is key to diagnosing the issue, offer either:
     - a **redacted minimal reproduction** (replacing private domain copy with generic placeholders while keeping the exact broken CSS/SVG/HTML structure), or
     - saving a local screenshot via `capture_canvas` (when the canvas is open) and/or a local diagnostic JSON bundle for the user to review and attach manually.

4. **Draft or file the issue:**
   - Always show the user the concise GitHub issue title, body, and diagnostics block in chat.
   - If the user explicitly asks to file the issue (for example with `/cx-feedback file <details>`), use the available GitHub issue tool or authenticated `gh` in `ericslandry/contextarium` under Copilot's permissions, and return the issue URL once GitHub confirms creation. If filing is unavailable, provide the draft and the [new issue page](https://github.com/ericslandry/contextarium/issues/new). Keep the feedback in chat.
