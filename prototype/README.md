# Contextarium runtime and demos

Contextarium is a living spatial workspace for a GitHub Copilot session. You can run the exact same observer, coordinator, authority, and spatial renderer locally with deterministic demo scenes — no Copilot connection required.

## Run the deterministic demo

Use **Node.js 24 or later**:

```sh
node prototype/runtime/demo.mjs
```

Open the printed loopback URL in Edge or Chromium. From the `⋯` menu, switch between the two built-in scenes (**Estuary relay** and **Reading room**), run **Demo update** to trigger a synthetic live update, or click **Export playable HTML** to download a single-file offline explainer.

Pass `--bridge` to also enable the opt-in loopback `/api` bridge and print `CONTEXTARIUM_URL` / `CONTEXTARIUM_TOKEN` for testing [push.mjs](runtime/push.mjs).

## Navigation & keyboard controls

- **Pan & zoom:** Drag the canvas to pan; scroll wheel zooms toward the pointer; touch supports pan and pinch.
- **Focus & Overview:** Double-click a panel or use the **Focus…** dropdown to fly to it. Double-click empty canvas or press `Escape` / `Home` to return to **Overview**.
- **Story Beats:** Click `▶` to play the guided walkthrough, or use `‹` / `›` (and `[` / `]` keys) to step between stops.
- **Links & portals:** Click auto-routing link curves, endpoint dots, labels, or in-panel `[data-focus]` buttons to jump between connected panels.
- **Select text:** Toggle **Select text** in the top bar to highlight/copy prose; hold `Space` or middle-drag to pan while selecting text.
- **Human camera precedence:** Manual navigation turns **Auto-focus** off so background updates never steal your camera; an off-screen compass beacon and update link invite you when you're ready. Re-enable **Auto-focus** from the `⋯` menu anytime.

## Open, save, and export

- **Export JSON / Import JSON:** Saves or loads a versioned `contextarium-workspace` file (such as [about-contextarium.json](examples/about-contextarium.json), [relay.json](examples/relay.json), or [reading.json](examples/reading.json)). Imports prompt for confirmation because workspaces contain executable HTML/CSS/JS, and omit conversation history, credentials, and runtime IDs.
- **Export playable HTML…:** Opens a dialog to bundle all fonts, CSS, JS, Story Beats, links, and interactive panels into one offline `.html` file — **Silent** or with built-in **Browser voice (robotic)**. Optionally add synced neural MP3 voice narration with `python prototype/runtime/narrate.py contextarium-explainer.html` (`pip install edge-tts`) or run `/cx-narrate` in Copilot.
- **Loopback bridge CLI (`push.mjs`):** With `--bridge` enabled (or in a Copilot session with `/cx-bridge on`), use `node prototype/runtime/push.mjs` for `pr`, `diff`, `graph` (`graph` / `table` / `timeline` renderers + ontology), `bridge` (`list` / `run <name>` persistent `.bridge.json` manifests), `commit`, `control`, and `export-html`.

## Composition theme

Compositions inherit the dark observatory palette (`--ct-bg`, `--ct-surface`, `--ct-border`, `--ct-fg`, `--ct-fg-muted`, `--ct-accent`, `--ct-info`, `--ct-warn`, `--ct-success`), bundled fonts (**Bricolage Grotesque**, **IBM Plex Sans**, **IBM Plex Mono**), and opt-in `.ct-*` helper classes (`.ct-stage`, `.ct-panel`, `.ct-sheet`, `.ct-callout`, `.ct-eyebrow`, `.ct-lead`, `.ct-grid`, `.ct-pill`, `.ct-lod-stack`, `.ct-lod-far`, `.ct-lod-detail`). Authored CSS is wrapped in `@scope` so panels stay isolated.

Font files are self-hosted Latin subsets under the SIL Open Font License ([Bricolage Grotesque](runtime/fonts/OFL-Bricolage-Grotesque.txt), [IBM Plex Sans](runtime/fonts/OFL-IBM-Plex-Sans.txt), [IBM Plex Mono](runtime/fonts/OFL-IBM-Plex-Mono.txt)).

## Tests & visual review

```sh
node --test prototype/tests/*.test.mjs
python -m unittest discover -s prototype/tests
node prototype/tests/visual-review.mjs test-results/spatial-review/after
```

Set `CONTEXTARIUM_BROWSER` to select a Chromium/Edge binary if not at the default Windows Edge path.

## Further reading

- [Copilot Desktop install & `/cx*` guide](../docs/COPILOT-PLUGIN.md)
- [Canonical authoring skill](skills/contextarium/SKILL.md)
- [Architecture & security](../docs/ARCHITECTURE.md)
