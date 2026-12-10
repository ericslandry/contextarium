# Security Policy

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities. Instead, use GitHub's private vulnerability reporting (**Security → Advisories → Report a vulnerability**) on [`ericslandry/contextarium`](https://github.com/ericslandry/contextarium/security).

Include:
- Contextarium version (from `plugin.json`) and OS / Copilot Desktop version
- Steps to reproduce and expected vs. actual behavior
- Potential impact

## Security & trust boundaries

Contextarium is designed as a **trusted local** spatial workspace across the GitHub Copilot app, VS Code / Open VSX IDEs, and local MCP clients:

- **Loopback-only server & offline CSP:** The runtime binds strictly to `127.0.0.1`, validates `Host` (`421`) against DNS rebinding, checks `Origin` (`403`) on browser mutations, and sends a strict offline `Content-Security-Policy` (`connect-src 'self'`, `img-src 'self' data: blob:`, no remote scripts or iframes) plus `Referrer-Policy: no-referrer`. Standalone HTML exports embed an equivalent offline CSP (`connect-src 'none'`).
- **Browser isolation:** Rendered panels receive no Copilot SDK client, IDE APIs, session credentials, `postMessage` relay, or native host/shell dispatch path. The VS Code Webview shell sets `localResourceRoots: []` and uses a script-free CSP.
- **Opt-in external bridge (`/api/*`):** Disabled by default; requires a per-session 256-bit bearer token (`timingSafeEqual`), atomically writes active loopback connection details only to a user-readable (`0600`, symlink-guarded) `~/.contextarium/active-bridge.json` file for auto-reconnect without returning the raw token in LLM tool outputs, rejects any request carrying a browser `Origin` header (`403`), caps payloads at 8 MB, and revokes tokens and deletes the registry file immediately on disable or session close. `push.mjs` refuses non-loopback URLs and HTTP redirects, validates PR/git inputs strictly, and requires `--allow-repo-bridge` before running repo-scoped `.contextarium/bridges/*.bridge.json` manifests.
- **Isolated visual capture (`capture_canvas`):** On-demand headless screenshots are serialized, use a temporary local browser profile with mutating routes (`/presentation`, `/import`, `/load-example`, `/remove`, `/demo`) blocked, and delete the profile immediately after capture.
- **Executable compositions by design:** Agent-authored panels and explicitly confirmed JSON workspace imports execute HTML/CSS/SVG/JS in the canvas document. Only import workspace files from sources you trust. Running optional `runtime/narrate.py` transmits narration/caption text to Microsoft Edge's cloud TTS service (`edge-tts`).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#security--trust-model) for full details.
