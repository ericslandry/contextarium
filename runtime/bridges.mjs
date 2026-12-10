import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { buildGraphCandidate, buildTableCandidate, buildTimelineCandidate } from './graph-renderer.mjs';

const bridgeNamePattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const validRenderers = new Set(['graph', 'table', 'timeline', 'raw']);
const loopbackHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function assertLoopback(baseUrl) {
  let parsed;
  try { parsed = new URL(baseUrl); }
  catch { throw new Error('Invalid Contextarium bridge URL'); }
  if (parsed.protocol !== 'http:' || !loopbackHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error('Refusing to use non-loopback bridge URL: ' + parsed.origin);
  }
  return parsed.href.replace(/\/+$/, '');
}

export function contextariumHome(override = null) {
  return override || process.env.CONTEXTARIUM_HOME || join(homedir(), '.contextarium');
}

export function activeBridgeRegistryPath(override = null, home = null) {
  return override || process.env.CONTEXTARIUM_BRIDGE_REGISTRY || join(contextariumHome(home), 'active-bridge.json');
}

export function readActiveBridge({ registryPath = null, home = null } = {}) {
  const file = activeBridgeRegistryPath(registryPath, home);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof parsed?.url !== 'string' || typeof parsed?.token !== 'string' || !parsed.token) return null;
    return {
      url: assertLoopback(parsed.url),
      token: parsed.token,
      sessionId: parsed.sessionId ?? null,
      updatedAt: parsed.updatedAt ?? null,
    };
  } catch {
    return null;
  }
}

export function validateBridgeManifest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Bridge manifest must be a JSON object');
  if (raw.format !== 'contextarium-bridge' || raw.version !== 1) {
    throw new Error('Expected a Contextarium bridge manifest (format: "contextarium-bridge", version: 1)');
  }
  if (typeof raw.name !== 'string' || !bridgeNamePattern.test(raw.name)) {
    throw new Error('Invalid bridge name (expected alphanumeric/dash/underscore): ' + raw.name);
  }
  if (!Array.isArray(raw.command) || raw.command.length === 0 || !raw.command.every(part => typeof part === 'string' && part.length > 0)) {
    throw new Error('Bridge manifest "command" must be a non-empty array of strings [executable, ...args]');
  }
  if (raw.schemaCommand != null) {
    if (!Array.isArray(raw.schemaCommand) || raw.schemaCommand.length === 0 || !raw.schemaCommand.every(part => typeof part === 'string' && part.length > 0)) {
      throw new Error('Bridge manifest "schemaCommand" must be a non-empty array of strings');
    }
  }
  const renderer = raw.renderer ?? 'graph';
  if (!validRenderers.has(renderer)) {
    throw new Error('Unsupported bridge renderer (expected graph, table, timeline, or raw): ' + renderer);
  }
  const interval = raw.interval == null ? 15 : Number(raw.interval);
  if (!Number.isFinite(interval) || interval < 1 || interval > 86400) {
    throw new Error('Bridge manifest "interval" must be between 1 and 86400 seconds');
  }
  return {
    format: 'contextarium-bridge',
    version: 1,
    name: raw.name,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 120) : raw.name,
    description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 240) : '',
    command: [...raw.command],
    ...(raw.schemaCommand ? { schemaCommand: [...raw.schemaCommand] } : {}),
    renderer,
    interval,
    namespace: typeof raw.namespace === 'string' && bridgeNamePattern.test(raw.namespace) ? raw.namespace : `bridge-${raw.name}`,
    ...(raw.ontology && typeof raw.ontology === 'object' ? { ontology: raw.ontology } : {}),
    ...(typeof raw.cwd === 'string' && raw.cwd.trim() ? { cwd: raw.cwd.trim() } : {}),
  };
}

export function bridgeDirectories({ cwd = process.cwd(), home = null } = {}) {
  return {
    repo: join(cwd, '.contextarium', 'bridges'),
    user: join(contextariumHome(home), 'bridges'),
  };
}

export function listBridgeManifests({ cwd = process.cwd(), home = null } = {}) {
  const dirs = bridgeDirectories({ cwd, home });
  const results = [];
  const seen = new Set();
  for (const [scope, dir] of [['user', dirs.user], ['repo', dirs.repo]]) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.bridge.json')) continue;
      const fullPath = join(dir, file);
      try {
        const manifest = validateBridgeManifest(JSON.parse(readFileSync(fullPath, 'utf8')));
        if (seen.has(manifest.name)) continue;
        seen.add(manifest.name);
        results.push({ scope, path: fullPath, manifest });
      } catch {}
    }
  }
  return results;
}

export function loadBridgeManifest(nameOrPath, { cwd = process.cwd(), home = null, allowRepoBridge = false } = {}) {
  if (typeof nameOrPath !== 'string' || !nameOrPath.trim()) {
    throw new Error('Provide a bridge manifest name or path');
  }
  const raw = nameOrPath.trim();
  const candidates = [];
  if (raw.endsWith('.json') || raw.includes('/') || raw.includes('\\') || isAbsolute(raw)) {
    candidates.push({ scope: 'path', file: resolve(cwd, raw) });
  } else {
    if (!bridgeNamePattern.test(raw)) throw new Error('Invalid bridge name: ' + raw);
    const dirs = bridgeDirectories({ cwd, home });
    // User-level bridges always take precedence so untrusted repos cannot shadow personal bridges.
    candidates.push({ scope: 'user', file: join(dirs.user, raw + '.bridge.json') });
    candidates.push({ scope: 'repo', file: join(dirs.repo, raw + '.bridge.json') });
  }
  for (const { scope, file } of candidates) {
    if (!existsSync(file)) continue;
    const manifest = validateBridgeManifest(JSON.parse(readFileSync(file, 'utf8')));
    if (scope === 'repo' && !allowRepoBridge) {
      const cmdPreview = JSON.stringify(manifest.command);
      throw new Error(
        `Refusing to execute repository-scoped bridge "${manifest.name}" (${file}) without explicit opt-in. ` +
        `Command: ${cmdPreview}. Inspect the file and re-run with --allow-repo-bridge (or pass the explicit file path) if you trust this repository.`,
      );
    }
    return { path: file, scope, manifest };
  }
  throw new Error('Bridge manifest not found: ' + raw);
}

export function saveBridgeManifest(manifestInput, { scope = 'user', cwd = process.cwd(), home = null } = {}) {
  const manifest = validateBridgeManifest(manifestInput);
  const dirs = bridgeDirectories({ cwd, home });
  const dir = scope === 'repo' ? dirs.repo : dirs.user;
  mkdirSync(dir, { recursive: true });
  const filePath = join(dir, manifest.name + '.bridge.json');
  writeFileSync(filePath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return { path: filePath, scope: scope === 'repo' ? 'repo' : 'user', manifest };
}

function defaultExec(command, cwd) {
  const [exe, ...args] = command;
  return execFileSync(exe, args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

export function renderBridgePayload(manifest, data, { schema = null, previous = null } = {}) {
  if (manifest.renderer === 'raw') {
    if (!data || typeof data !== 'object' || !Array.isArray(data.upsert)) {
      throw new Error('Raw bridge renderer expects a Contextarium commit object with an upsert array');
    }
    return {
      candidate: { remove: [], focusId: null, ...data },
      meta: { fingerprint: JSON.stringify(data) },
    };
  }
  const opts = {
    namespace: manifest.namespace,
    title: manifest.title,
    subtitle: manifest.description,
    ontology: manifest.ontology,
    schema,
  };
  if (manifest.renderer === 'table') return buildTableCandidate(data, opts, previous);
  if (manifest.renderer === 'timeline') return buildTimelineCandidate(data, opts, previous);
  return buildGraphCandidate(data, opts, previous);
}

export async function runBridge({
  manifest: manifestArg = null,
  nameOrPath = null,
  cwd = process.cwd(),
  home = null,
  allowRepoBridge = false,
  registryPath = null,
  baseUrl = null,
  token = null,
  once = false,
  intervalSec = null,
  maxPolls = Infinity,
  reconnectWaitMs = 1500,
  maxReconnectChecks = 2,
  api,
  execCmd = defaultExec,
  sleep = delay,
  onError = msg => console.error('Bridge sync error:', msg),
  onExec = (info) => console.error(`Running bridge "${info.name}" (${info.scope}): ${JSON.stringify(info.command)}`),
} = {}) {
  const loaded = manifestArg
    ? { scope: 'inline', manifest: validateBridgeManifest(manifestArg) }
    : loadBridgeManifest(nameOrPath, { cwd, home, allowRepoBridge });
  const { manifest, scope } = loaded;
  const runCwd = manifest.cwd ? resolve(cwd, manifest.cwd) : cwd;
  const pollInterval = intervalSec ?? manifest.interval;
  onExec?.({ name: manifest.name, scope, command: manifest.command, schemaCommand: manifest.schemaCommand ?? null, cwd: runCwd });

  let active = baseUrl && token
    ? { url: assertLoopback(baseUrl), token }
    : readActiveBridge({ registryPath, home });
  if (!active) {
    throw new Error('No active Contextarium bridge found. Enable the bridge in Contextarium or pass CONTEXTARIUM_URL and CONTEXTARIUM_TOKEN.');
  }

  let schema = null;
  let previous = null;
  let stopped = false;
  let polls = 0;
  let reconnections = 0;
  const stop = () => { stopped = true; };
  process.once('SIGINT', stop);

  const isBridgeClosedError = error => {
    const msg = error instanceof Error ? error.message : String(error);
    return error?.source === 'bridge' && (
      error.status === 401 || error.status === 404 ||
      /401|404|Unauthorized|disabled|ECONNREFUSED|fetch failed/i.test(msg)
    );
  };

  const tryReconnect = async failedUrl => {
    for (let attempt = 0; attempt < maxReconnectChecks; attempt++) {
      const discovered = readActiveBridge({ registryPath, home });
      if (discovered && (discovered.url !== failedUrl || discovered.token !== active.token)) {
        active = discovered;
        reconnections++;
        return true;
      }
      if (once || stopped || attempt + 1 >= maxReconnectChecks) break;
      await sleep(reconnectWaitMs);
    }
    return false;
  };

  const callBridge = async (path, body) => {
    for (let retry = 0; retry < 2; retry++) {
      try {
        return await api(active.url, active.token, path, body);
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        err.source = 'bridge';
        if (retry === 0 && isBridgeClosedError(err) && await tryReconnect(active.url)) {
          continue;
        }
        throw err;
      }
    }
  };

  try {
    while (!stopped && polls < maxPolls) {
      polls++;
      try {
        if (!previous) {
          await callBridge('status', { kind: 'busy', text: 'Syncing ' + manifest.title, detail: manifest.name });
        }
        if (manifest.schemaCommand && !schema) {
          try {
            schema = JSON.parse(execCmd(manifest.schemaCommand, runCwd));
          } catch (error) {
            onError('Schema command failed (continuing with inferred ontology): ' + (error?.message ?? error));
          }
        }
        const rawText = execCmd(manifest.command, runCwd);
        const parsed = JSON.parse(rawText);
        const { candidate, meta } = renderBridgePayload(manifest, parsed, { schema, previous });
        if (!previous || meta.fingerprint !== previous.fingerprint) {
          const result = await callBridge('commit', { ...candidate, ignoreMissingRemovals: true });
          previous = meta;
          console.log(JSON.stringify({ bridge: manifest.name, status: result.status, revision: result.revision, reconnections }));
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (isBridgeClosedError(error)) {
          if (!once) {
            console.error('Contextarium bridge closed:', msg);
            return { polls, reconnections, stoppedReason: 'bridge-closed' };
          }
          onError(msg);
          throw error;
        }
        onError(msg);
        if (once) {
          await callBridge('status', { kind: 'error', text: manifest.title + ' sync failed' }).catch(() => {});
          throw error;
        }
      }
      if (once || stopped || polls >= maxPolls) return { polls, reconnections, stoppedReason: 'done' };
      await sleep(Math.max(1, pollInterval) * 1000);
    }
    return { polls, reconnections, stoppedReason: 'done' };
  } finally {
    process.off('SIGINT', stop);
  }
}
