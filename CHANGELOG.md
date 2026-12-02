# Changelog

All notable changes to Contextarium (both the GitHub Copilot app plugin and the Visual Studio Code extension) are documented here. Each `v*` release automatically publishes its matching section to [GitHub Releases](https://github.com/ericslandry/contextarium/releases).

## 0.5.33

- **Unified version (`0.5.33`):** Aligned the GitHub Copilot app plugin (`contextarium@contextarium`) and Visual Studio Code extension (`ericslandry.contextarium`) under one version number and unified `v*` GitHub Releases.
- **Visual Studio Code extension:** Published to Visual Studio Marketplace over OIDC Trusted Publishing with the `@contextarium` Copilot Chat participant (`/brief`, `/lab`, `/compare`, `/pr`, `/bridge`, `/clear`), 4 Language Model Tools, and per-workspace board persistence via `workspaceState`.
- **GitHub Copilot app plugin:** Focused `/cx*` skill family (`/cx`, `/cx-brief`, `/cx-lab`, `/cx-compare`, `/cx-pr`, `/cx-bridge`, `/cx-narrate`, `/cx-feedback`), interactive HTML/CSS/SVG/JS panels with semantic zoom (`.ct-lod-stack`), linked brushing, Story Beats (`▶ Play`), offline playable HTML export, and synced neural MP3 narration.
- **Zero-AI live integrations:** Opt-in loopback bridge with persistent `.bridge.json` CLI watchers, live PR dashboards, and built-in graph/table/timeline renderers.
