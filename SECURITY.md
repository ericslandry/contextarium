# Security Policy

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities. Instead, use GitHub's private vulnerability reporting (**Security → Advisories → Report a vulnerability**) on [`ericslandry/contextarium`](https://github.com/ericslandry/contextarium/security).

Include:
- Contextarium version (from `plugin.json`) and OS / Copilot Desktop version
- Steps to reproduce and expected vs. actual behavior
- Potential impact

## Security & trust boundaries

Contextarium is designed as a **trusted local** workspace plugin for GitHub Copilot Desktop:

- **Loopback-only server:** The runtime binds strictly to `127.0.0.1`, validates `Host` (`421`) against DNS rebinding, and checks `Origin` (`403`) on browser mutations.
- **Browser isolation:** Rendered panels receive no Copilot SDK client, session credentials, or native host/shell dispatch path.
- **Opt-in external bridge (`/api/*`):** Disabled by default; requires a per-session 256-bit bearer token (`timingSafeEqual`), rejects any request carrying a browser `Origin` header (`403`), caps payloads at 8 MB, and revokes tokens immediately on disable or session close. `push.mjs` refuses to send bearer tokens to non-loopback URLs.
- **Executable compositions by design:** Copilot-authored panels and explicitly confirmed JSON workspace imports execute HTML/CSS/SVG/JS in the canvas document. Only import workspace files from sources you trust.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#security--trust-model) for full details.
