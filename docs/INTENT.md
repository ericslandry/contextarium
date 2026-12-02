# Contextarium Intent & North Star

> **Draft status:** This initial draft captures the design intent reflected across Contextarium's architecture and implementation. Look for `<!-- REVIEW -->` notes below to add your personal origin story and adjust priorities.

## Why Contextarium exists

<!-- REVIEW: Add 2-3 sentences in your own voice about the exact moment or frustration that sparked Contextarium. -->

AI coding sessions are great at generating answers, diagrams, trade-offs, and debugging steps, yet almost all of that insight disappears into a linear chat scrollback. Five turns later, the architecture diagram is three screens up, the PR check summary is stale, and comparing two approaches means scrolling back and forth between walls of markdown.

Contextarium exists to give a Copilot session a **living spatial companion** alongside chat: a zoomable, interactive planetarium where understanding accumulates in place instead of scrolling away.

## The core problem

- **Linear chat loses spatial structure:** Complex systems, multi-file refactors, PR reviews, and trade-off labs have topology, scale, and hierarchy that linear text flattens.
- **Static diagrams go stale fast:** Copy-pasted Mermaid charts cannot stay live against a pull request, cannot run interactive parameter sliders, and cannot cross-link multiple views.
- **Autonomous canvases steal control:** Tools that constantly yank the viewport or wipe out landmarks break a developer's mental map and erode trust.

## North star principles

1. **The human always holds the camera.** Manual pan, zoom, focus, quick-jump, and story stepping immediately take precedence over automatic camera guidance. Updates announce themselves politely (update invitations and an off-screen compass) instead of hijacking attention.
2. **Spatial terrain over card soup.** The canvas supports real HTML, CSS, SVG, and JavaScript, multiscale semantic zoom (`.ct-lod-stack`), cross-panel linked brushing, and guided Story Beats (`▶ Play`), so an explanation can look like an interactive instrument, a reading room, or a live system diagram.
3. **Zero AI when deterministic tools are faster and more reliable.** Live PR dashboards (`/cx-pr`, `@contextarium /pr`), CLI watchers (`/cx-bridge`), named board management, and offline HTML export run deterministically with zero LLM calls at runtime.
4. **One shared engine across Copilot surfaces.** The GitHub Copilot app plugin (`contextarium@contextarium`) and the Visual Studio Code extension (`ericslandry.contextarium`) share the exact same authoritative workspace, spatial renderer, authoring guide (`runtime/AUTHORING.md`), and local security boundaries.
5. **Local-first trust and clear boundaries.** Everything runs on loopback (`127.0.0.1`), the renderer never dispatches native host operations, and external CLI bridges are opt-in and token-gated.

## What Contextarium is not (current non-goals)

<!-- REVIEW: Confirm whether any of these non-goals should shift closer to active roadmap scope after triaging with Jev. -->

- Not a general-purpose cloud whiteboard or multi-user collaborative drawing tool.
- Not a direct manual diagram editor competing with Figma or Excalidraw; Copilot and deterministic local watchers author the workspace while humans navigate, explore, pin, dismiss, and save boards.
- Not a privileged agent runtime inside the browser; authored panels execute visual and interactive behavior inside the canvas document without access to Copilot credentials or native shell dispatch.

## How to use this document

When evaluating a new feature or trade-off, ask:
1. Does this help the developer keep a clearer, longer-lived mental model alongside chat?
2. Does it preserve human camera precedence and clean host/renderer boundaries?
3. If a deterministic zero-AI path can solve it cleanly, are we avoiding unnecessary model calls?
