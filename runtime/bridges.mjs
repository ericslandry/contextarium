import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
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

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function normalizeBridgePath(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const resolved = resolve(value.trim()).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function workspaceMatchScore(entryPath, targetPath) {
  const a = normalizeBridgePath(entryPath);
  const b = normalizeBridgePath(targetPath);
  if (!a || !b) return 0;
  if (a === b) return 10_000 + a.length;
  const normSep = process.platform === 'win32' ? '\\' : sep;
  if (b.startsWith(a + normSep)) return 1_000 + a.length;
  if (a.startsWith(b + normSep)) return 100 + b.length;
  return 0;
}

function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {}
}

function withRegistryLock(file, fn) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const lockPath = file + '.lock';
  let acquired = false;
  for (let attempt = 0; attempt < 25; attempt++) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600);
      closeSync(fd);
      acquired = true;
      break;
    } catch (err) {
      if (err?.code !== 'EEXIST') break;
      try {
        const ageMs = Date.now() - statSync(lockPath).mtimeMs;
        if (ageMs > 5000) unlinkSync(lockPath);
      } catch {}
      sleepSync(10);
    }
  }
  try {
    return fn();
  } finally {
    if (acquired) {
      try { unlinkSync(lockPath); } catch {}
    }
  }
}

function sanitizeWindowEntry(key, raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.url !== 'string' || typeof raw.token !== 'string' || !raw.token) {
    return null;
  }
  let safeUrl;
  try {
    safeUrl = assertLoopback(raw.url);
  } catch {
    return null;
  }
  const pid = Number.isInteger(raw.pid) && raw.pid > 0 ? raw.pid : null;
  if (pid !== null && !isProcessAlive(pid)) return null;
  return {
    windowKey: key,
    url: safeUrl,
    token: raw.token,
    sessionId: typeof raw.sessionId === 'string' && raw.sessionId ? raw.sessionId : null,
    pid,
    host: typeof raw.host === 'string' && raw.host ? raw.host : null,
    workspacePath: typeof raw.workspacePath === 'string' && raw.workspacePath ? raw.workspacePath : null,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : null,
  };
}

function readRegistryState(file) {
  if (!existsSync(file)) return { activeKey: null, windows: {} };
  try {
    if (lstatSync(file).isSymbolicLink()) return { activeKey: null, windows: {} };
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return { activeKey: null, windows: {} };
    const windows = {};
    if (parsed.windows && typeof parsed.windows === 'object' && !Array.isArray(parsed.windows)) {
      for (const [key, entry] of Object.entries(parsed.windows)) {
        const clean = sanitizeWindowEntry(key, entry);
        if (clean) {
          const { windowKey: _wk, ...stored } = clean;
          windows[key] = stored;
        }
      }
    } else if (typeof parsed.url === 'string' && typeof parsed.token === 'string') {
      const legacyKey = parsed.pid && parsed.sessionId
        ? `${parsed.pid}:${parsed.sessionId}`
        : (parsed.sessionId || parsed.url);
      const clean = sanitizeWindowEntry(legacyKey, parsed);
      if (clean) {
        const { windowKey: _wk, ...stored } = clean;
        windows[legacyKey] = stored;
      }
    }
    const keys = Object.keys(windows);
    const activeKey = typeof parsed.activeKey === 'string' && windows[parsed.activeKey]
      ? parsed.activeKey
      : (keys[0] ?? null);
    return { activeKey, windows };
  } catch {
    return { activeKey: null, windows: {} };
  }
}

function newestWindowKey(windows) {
  let bestKey = null;
  let bestTime = -1;
  for (const [key, entry] of Object.entries(windows)) {
    const t = entry.updatedAt ? Date.parse(entry.updatedAt) : 0;
    const score = Number.isFinite(t) ? t : 0;
    if (bestKey === null || score >= bestTime) {
      bestKey = key;
      bestTime = score;
    }
  }
  return bestKey;
}

function writeRegistryState(file, activeKey, windows) {
  try {
    if (lstatSync(file).isSymbolicLink()) return;
  } catch {}
  const keys = Object.keys(windows);
  if (!keys.length) {
    try { unlinkSync(file); } catch {}
    return;
  }
  const chosenKey = activeKey && windows[activeKey] ? activeKey : newestWindowKey(windows);
  const active = windows[chosenKey];
  const payload = {
    format: 'contextarium-active-bridge',
    version: 2,
    activeKey: chosenKey,
    url: active.url,
    token: active.token,
    sessionId: active.sessionId ?? null,
    pid: active.pid ?? null,
    host: active.host ?? null,
    workspacePath: active.workspacePath ?? null,
    updatedAt: active.updatedAt ?? new Date().toISOString(),
    windows,
  };
  const tmpPath = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  try { chmodSync(tmpPath, 0o600); } catch {}
  renameSync(tmpPath, file);
}

export function registerActiveBridge({
  registryPath = null,
  home = null,
  windowKey = null,
  url = '',
  token = '',
  sessionId = null,
  pid = process.pid,
  host = null,
  workspacePath = null,
} = {}) {
  const file = activeBridgeRegistryPath(registryPath, home);
  const safeUrl = assertLoopback(url);
  if (typeof token !== 'string' || !token) throw new Error('Bridge token is required');
  const key = windowKey || `${pid ?? 'proc'}:${sessionId ?? 'session'}:${new URL(safeUrl).port}`;
  return withRegistryLock(file, () => {
    const state = readRegistryState(file);
    for (const [existingKey, existing] of Object.entries(state.windows)) {
      if (existingKey !== key && existing.url === safeUrl) delete state.windows[existingKey];
    }
    state.windows[key] = {
      url: safeUrl,
      token,
      sessionId: sessionId ?? null,
      pid: Number.isInteger(pid) && pid > 0 ? pid : null,
      host: host ?? null,
      workspacePath: workspacePath ?? null,
      updatedAt: new Date().toISOString(),
    };
    writeRegistryState(file, key, state.windows);
    return key;
  });
}

export function touchActiveBridge({ registryPath = null, home = null, windowKey = null, url = null } = {}) {
  const file = activeBridgeRegistryPath(registryPath, home);
  if (!existsSync(file)) return false;
  const safeUrl = url ? assertLoopback(url) : null;
  return withRegistryLock(file, () => {
    const state = readRegistryState(file);
    const targetKey = windowKey && state.windows[windowKey]
      ? windowKey
      : (safeUrl ? Object.keys(state.windows).find(k => state.windows[k].url === safeUrl) : null);
    if (!targetKey) return false;
    state.windows[targetKey] = {
      ...state.windows[targetKey],
      updatedAt: new Date().toISOString(),
    };
    writeRegistryState(file, targetKey, state.windows);
    return true;
  });
}

export function unregisterActiveBridge({ registryPath = null, home = null, windowKey = null, url = null } = {}) {
  const file = activeBridgeRegistryPath(registryPath, home);
  if (!existsSync(file)) return false;
  const safeUrl = url ? assertLoopback(url) : null;
  return withRegistryLock(file, () => {
    const state = readRegistryState(file);
    let removed = false;
    if (windowKey && state.windows[windowKey]) {
      delete state.windows[windowKey];
      removed = true;
    } else if (safeUrl) {
      for (const [k, entry] of Object.entries(state.windows)) {
        if (entry.url === safeUrl) {
          delete state.windows[k];
          removed = true;
        }
      }
    }
    if (!removed) return false;
    const nextActive = state.activeKey && state.windows[state.activeKey]
      ? state.activeKey
      : newestWindowKey(state.windows);
    writeRegistryState(file, nextActive, state.windows);
    return true;
  });
}

export function listActiveBridges({
  registryPath = null,
  home = null,
  workspacePath = null,
  host = null,
  windowKey = null,
} = {}) {
  const file = activeBridgeRegistryPath(registryPath, home);
  const { activeKey, windows } = readRegistryState(file);
  const entries = Object.entries(windows).map(([key, entry]) => ({
    windowKey: key,
    ...entry,
    active: key === activeKey,
  }));
  const selector = typeof windowKey === 'string' && windowKey.trim() ? windowKey.trim().toLowerCase() : null;
  const filtered = selector
    ? entries.filter(e =>
        e.windowKey.toLowerCase() === selector ||
        e.windowKey.toLowerCase().includes(selector) ||
        (e.host && e.host.toLowerCase() === selector) ||
        (e.workspacePath && e.workspacePath.toLowerCase().includes(selector)))
    : entries;

  return filtered.sort((a, b) => {
    if (selector) {
      const aExact = a.windowKey.toLowerCase() === selector ? 1 : 0;
      const bExact = b.windowKey.toLowerCase() === selector ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
    }
    if (workspacePath) {
      const aScore = workspaceMatchScore(a.workspacePath, workspacePath);
      const bScore = workspaceMatchScore(b.workspacePath, workspacePath);
      if (aScore !== bScore) return bScore - aScore;
    }
    if (host) {
      const aHost = a.host === host ? 1 : 0;
      const bHost = b.host === host ? 1 : 0;
      if (aHost !== bHost) return bHost - aHost;
    }
    if (a.active !== b.active) return a.active ? -1 : 1;
    const aTime = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const bTime = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
  });
}

export function readActiveBridge({
  registryPath = null,
  home = null,
  workspacePath = null,
  host = null,
  windowKey = null,
} = {}) {
  const candidates = listActiveBridges({ registryPath, home, workspacePath, host, windowKey });
  return candidates[0] ?? null;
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
  api = null,
  execCmd = defaultExec,
  sleep = ms => delay(ms),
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
    : readActiveBridge({ registryPath, home, workspacePath: cwd });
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
      const discovered = readActiveBridge({ registryPath, home, workspacePath: cwd });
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
