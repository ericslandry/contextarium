# Contextarium Provenance & Attribution Inventory

This document records the origin of bundled assets, inspired spatial interaction patterns, and optional external dependencies in `ericslandry/contextarium` to support licensing review prior to wider redistribution.

## Project license

Contextarium's original source code in this repository is licensed under the **MIT License** ([LICENSE](../LICENSE)).

## Spatial UX inspiration & adapted code

| Component | Source / Attribution | Scope in Contextarium | Review status |
| :--- | :--- | :--- | :--- |
| Spatial canvas UX & camera feel | Intuition Machine, [Who Holds the Loop](https://intuitionmachine.com/explainers/Who%20Holds%20the%20Loop/index.html) and the legacy Spatial Explainer viewer | Inspired the planetarium-style spatial explainer UX; `runtime/environment.mjs` notes adaptation of the adaptive power-of-two world grid, parallax dust field, and cubic arc camera interpolation (`planFlight`, `interpolateCamera`, `createBackdrop`). | <!-- REVIEW: Verify final derivative licensing / redistribution sign-off for any legacy Spatial Explainer lineage before wider redistribution. --> Pending human legal/licensing sign-off (Track B). |
| Legacy `0.2.0` scenes | `release/contextarium-0.2.0` branch | Preserved for historical provenance and validation evidence per `AGENTS.md`. | Preserved intact. |

## Bundled self-hosted fonts (`runtime/fonts/`)

All fonts shipped in `runtime/fonts/` (and embedded into offline HTML exports by `runtime/export-html.mjs`) are Latin WOFF2 subsets redistributed under the **SIL Open Font License 1.1**, with their license texts included alongside the font binaries:

- **Bricolage Grotesque:** [runtime/fonts/OFL-Bricolage-Grotesque.txt](../runtime/fonts/OFL-Bricolage-Grotesque.txt)
- **IBM Plex Sans:** [runtime/fonts/OFL-IBM-Plex-Sans.txt](../runtime/fonts/OFL-IBM-Plex-Sans.txt)
- **IBM Plex Mono:** [runtime/fonts/OFL-IBM-Plex-Mono.txt](../runtime/fonts/OFL-IBM-Plex-Mono.txt)

## Runtime & build dependencies

- **Node.js runtime (`runtime/`, `plugins/contextarium/`, `vscode/`):** Zero third-party runtime npm dependencies; uses Node.js built-in modules (`node:http`, `node:fs`, `node:crypto`, `node:child_process`, etc.) plus the host-provided `@github/copilot-sdk/extension` (Copilot app) or `vscode` API (VS Code).
- **Development-only tooling (`devDependencies`, never bundled or published):** `typescript` (Apache-2.0), `@types/node` (MIT), `@biomejs/biome` (MIT/Apache-2.0), and `@vscode/test-electron` (MIT in `vscode/package.json`) are used strictly for local/CI typechecking, linting, and Extension Host testing and are excluded from the published npm package and `.vsix` bundle.
- **Optional Python narration (`runtime/narrate.py`):** Uses Python standard library modules for MP3 frame inspection, silence synthesis, and HTML embedding. Neural voice synthesis calls the optional external `edge-tts` package (LGPL-3.0, **not vendored** in this repository) only when a user explicitly installs it and runs `/cx-narrate` or `runtime/narrate.py`.
- **CI packaging (`publish-vscode.yml`):** Invokes `@vscode/vsce` at build time in GitHub Actions to package and publish `.vsix` bundles over OIDC Trusted Publishing; `@vscode/vsce` is not bundled inside the extension.
- **Icons & brand art (`vscode/icon.png`, `docs/social-preview.jpg`, inline Planetarium Dome SVG):** Created specifically for Contextarium in this repository.
