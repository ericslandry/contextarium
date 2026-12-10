# Contextarium development instructions

Use the [architecture guide](docs/ARCHITECTURE.md) when changing product boundaries. Contextarium is a native GitHub Copilot Canvas plugin.

- Preserve stable composition IDs, human camera precedence, and the marketplace, plugin, extension and Canvas identities.
- Keep the session workspace authority and browser presentation state separate. Reject stale work and publish coherent revisions.
- Allow trusted HTML, CSS, SVG and JavaScript as described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Preserve Copilot permission enforcement. The renderer does not dispatch native operations.
- Keep the [authoring guide](runtime/AUTHORING.md) the shared source of agent authoring instructions.
- Keep docs, UI copy, and static HTML examples continuously coherent: whenever commands, skills, MCP tools, runtime UI copy, or behavior change, update affected `.md` files (keeping surface starter guides isolated to their host), run `node dev/sync-examples.mjs` if runtime or `docs/examples/*.json` changed, and verify `node --test tests/docs-coherence.test.mjs` passes.
- Preserve provenance and historical validation evidence. Older `0.2.0` scenes remain supported via the `release/contextarium-0.2.0` branch.
- Run `node --test tests/*.test.mjs` before committing.
- Use deterministic providers for routine checks. Submit live Copilot chat prompts only with the user's explicit approval.
