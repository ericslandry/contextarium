# Contextarium Intent & North Star

## Why Contextarium exists

AI coding sessions are great at generating answers, diagrams, trade-offs, and debugging steps, yet almost all of that insight disappears into a linear chat scrollback. Five turns later, the architecture diagram is three screens up, the PR check summary is stale, and comparing two approaches means scrolling back and forth between walls of markdown.

I had been feeling this for a while, but when I saw Intuition Machine's [Who Holds the Loop](https://intuitionmachine.com/explainers/Who%20Holds%20the%20Loop/index.html) UX, I knew that there was a better way to solve this problem.


Contextarium exists to give an AI coding session a **living spatial companion** alongside chat: a zoomable, interactive planetarium where understanding accumulates in place instead of scrolling away.

## The core problem

- **Linear chat loses spatial structure:** Complex systems, multi-file refactors, PR reviews, and trade-off labs have topology, scale, and hierarchy that linear text flattens.
- **Static diagrams go stale fast:** Copy-pasted Mermaid charts cannot stay live against a pull request, cannot run interactive parameter sliders, and cannot cross-link multiple views.
- **Autonomous canvases steal control:** Tools that constantly yank the viewport or wipe out landmarks break a developer's mental map and erode trust.

## North star principles

1. **The human always holds the camera.** Manual pan, zoom, focus, quick-jump, and story stepping immediately take precedence over automatic camera guidance. Updates announce themselves politely (update invitations and an off-screen compass) instead of hijacking attention.
2. **Spatial terrain over card soup.** The canvas supports real HTML, CSS, SVG, and JavaScript, multiscale semantic zoom (`.ct-lod-stack`), cross-panel linked brushing, and guided Story Beats (`▶ Play`), so an explanation can look like an interactive instrument, a reading room, or a live system diagram.
3. **Zero AI when deterministic tools are faster and more reliable.** Live PR dashboards (`/cx-pr`, `@contextarium /pr`, `sync_pr`), CLI watchers (`/cx-bridge`, `push.mjs`), named board management, and offline HTML export run deterministically with zero LLM calls at runtime.
4. **One shared engine across surfaces.** The GitHub Copilot app plugin (`contextarium@contextarium`), the VS Code / Open VSX extension (`ericslandry.contextarium`), and the stdio MCP server (`contextarium`) share the exact same authoritative workspace, spatial renderer, authoring guide (`runtime/AUTHORING.md`), and local security boundaries.
5. **Local-first trust and clear boundaries.** Everything runs on loopback (`127.0.0.1`), the renderer never dispatches native host operations, and external CLI bridges are opt-in and token-gated.

## What Contextarium is not (current non-goals)

- Not a general-purpose cloud whiteboard or multi-user collaborative drawing tool.
- Not a direct manual diagram editor competing with Figma or Excalidraw; your AI assistant and deterministic local watchers author the workspace while humans navigate, explore, pin, remove, and save boards.
- Not a privileged agent runtime inside the browser; authored panels execute visual and interactive behavior inside the canvas document without access to host credentials or native shell dispatch.

## How to use this document

When evaluating a new feature or trade-off, ask:
1. Does this help the developer keep a clearer, longer-lived mental model alongside chat?
2. Does it preserve human camera precedence and clean host/renderer boundaries?
3. If a deterministic zero-AI path can solve it cleanly, are we avoiding unnecessary model calls?
