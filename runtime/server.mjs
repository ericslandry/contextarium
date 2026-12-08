
import { createServer } from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { exportStandaloneHtml } from './export-html.mjs';

const files = {
  '': ['index.html', 'text/html; charset=utf-8'],
  'spatial.css': ['spatial.css', 'text/css; charset=utf-8'],
  'spatial.mjs': ['spatial.mjs', 'text/javascript; charset=utf-8'],
  'environment.mjs': ['environment.mjs', 'text/javascript; charset=utf-8'],
  'bricolage-grotesque.woff2': ['fonts/bricolage-grotesque.woff2', 'font/woff2'],
  'ibm-plex-sans.woff2': ['fonts/ibm-plex-sans.woff2', 'font/woff2'],
  'ibm-plex-mono.woff2': ['fonts/ibm-plex-mono.woff2', 'font/woff2'],
  'ibm-plex-mono-medium.woff2': ['fonts/ibm-plex-mono-medium.woff2', 'font/woff2'],
};
const fontCache = new Map();

const maxStreamsPerView = 16;

async function requestJson(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new Error('Expected JSON');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 8_000_000) {
      const error = new Error('Request is too large');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected JSON object');
  return value;
}

function json(response, code, value) {
  response.writeHead(code, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(value));
}

function isPresentation(value) {
  return value && Number.isSafeInteger(value.epoch) && value.epoch >= 0 &&
    typeof value.follow === 'boolean' && [value.x, value.y, value.zoom, value.width, value.height].every(Number.isFinite) &&
    value.zoom > 0 && (value.selection == null || typeof value.selection === 'string');
}

function sanitizeIdList(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const clean = entry.trim().slice(0, 80);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
    if (result.length >= 80) break;
  }
  return result;
}

function sanitizeDiagnostics(value) {
  if (!Array.isArray(value)) return [];
  const validKinds = new Set(['script-error', 'css-error', 'missing-focus-target', 'overflow']);
  const result = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !validKinds.has(entry.kind)) continue;
    const item = {
      id: entry.id.slice(0, 80),
      kind: entry.kind,
      message: typeof entry.message === 'string' ? entry.message.slice(0, 240) : entry.kind,
    };
    if (typeof entry.target === 'string') item.target = entry.target.slice(0, 80);
    result.push(item);
    if (result.length >= 40) break;
  }
  return result;
}

// The renderer protocol only accepts workspace documents and presentation metadata.
// External loopback push APIs under /api/* are disabled unless explicitly enabled with a bearer token.
export async function startWorkspaceServer({ workspace, activity, onImport, onPresentation, onExternalCommit, onExternalStatus, onExternalControl, onViewConnect, onHttpRequest, bridgeRegistryPath = null, demo }) {
  const views = new Map();
  let origin;
  let bridgeToken = null;
  let latestPresentation = null;
  let latestDiagnostics = [];
  const syncRegistry = enabled => {
    if (!bridgeRegistryPath) return;
    try {
      if (enabled && bridgeToken && origin) {
        mkdirSync(dirname(bridgeRegistryPath), { recursive: true, mode: 0o700 });
        writeFileSync(bridgeRegistryPath, JSON.stringify({
          format: 'contextarium-active-bridge',
          version: 1,
          url: origin + '/api',
          token: bridgeToken,
          sessionId: workspace.sessionId,
          pid: process.pid,
          updatedAt: new Date().toISOString(),
        }, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
      } else {
        let owns = true;
        try {
          const existing = JSON.parse(readFileSync(bridgeRegistryPath, 'utf8'));
          if (existing?.url && origin && existing.url !== origin + '/api') owns = false;
        } catch {}
        if (owns) unlinkSync(bridgeRegistryPath);
      }
    } catch {}
  };
  const emit = (response, event) => {
    if (!response.destroyed && !response.writableEnded) response.write('data: ' + JSON.stringify(event) + '\n\n');
  };
  const broadcastControl = command => {
    for (const view of views.values()) {
      for (const response of view.streams) emit(response, { type: 'control', ...command });
    }
  };
  const broadcastStatus = value => {
    for (const view of views.values()) {
      for (const response of view.streams) emit(response, { type: 'status', ...value });
    }
  };
  const authorizedBridge = request => {
    if (!bridgeToken) return false;
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
    const supplied = Buffer.from(header.slice(7));
    const expected = Buffer.from(bridgeToken);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  };
  const unsubscribe = workspace.subscribe(event => {
    for (const view of views.values()) for (const response of view.streams) emit(response, event);
  });

  const server = createServer(async (request, response) => {
    const hostOk = request.headers.host === new URL(origin).host;
    let logged = false;
    const logReq = (status, routeHint) => {
      if (logged || !onHttpRequest) return;
      logged = true;
      onHttpRequest({ method: request.method, status, route: routeHint, hostOk });
    };
    response.once('finish', () => logReq(response.statusCode, (request.url ?? '').split('?')[0].split('/').slice(-1)[0] || '/'));
    try {
      if (!hostOk) return json(response, 421, { error: 'Unknown host' });
      const url = new URL(request.url, origin);
      if (url.origin !== origin) return json(response, 421, { error: 'Unknown host' });

      if (url.pathname.startsWith('/api/')) {
        if (!bridgeToken) return json(response, 404, { error: 'External bridge is disabled' });
        if (request.headers.origin) return json(response, 403, { error: 'Browser origins cannot access the external bridge' });
        if (!authorizedBridge(request)) return json(response, 401, { error: 'Unauthorized external bridge token' });
        const apiRoute = url.pathname.slice(5);
        if (request.method === 'GET' && apiRoute === 'workspace') {
          return json(response, 200, { workspace: workspace.snapshot(), presentation: latestPresentation, diagnostics: latestDiagnostics });
        }
        if (request.method === 'GET' && apiRoute === 'export.html') {
          const narration = url.searchParams.get('narration') === 'speech' ? { mode: 'speech' } : null;
          const html = await exportStandaloneHtml(workspace.export(), narration);
          response.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Disposition': 'attachment; filename="contextarium-explainer.html"',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
          });
          return response.end(html);
        }
        if (request.method !== 'POST') return json(response, 404, { error: 'Unknown external bridge route' });
        const body = await requestJson(request);
        if (apiRoute === 'commit') {
          const ticket = body.base
            ? { ...workspace.ticket(), generation: body.base.generation, revision: body.base.revision }
            : workspace.ticket();
          const candidate = {
            upsert: body.upsert ?? [],
            remove: body.remove ?? [],
            ...(body.removeIfPresent !== undefined ? { removeIfPresent: body.removeIfPresent } : {}),
            focusId: body.focusId ?? null,
            ...(body.beats !== undefined ? { beats: body.beats } : {}),
            ...(body.links !== undefined ? { links: body.links } : {}),
          };
          const result = workspace.commit(ticket, candidate, latestPresentation, {
            ignoreMissingRemovals: Boolean(body.ignoreMissingRemovals),
          });
          if (result.status === 'committed') {
            onExternalCommit?.(result);
            broadcastStatus({ text: 'Workspace updated', kind: 'notice' });
          }
          return json(response, result.status === 'stale' ? 409 : 200, result);
        }
        if (apiRoute === 'control') {
          const { action, targetId, beatIndex } = body ?? {};
          const snapshot = workspace.snapshot();
          if (action === 'overview') {
            broadcastControl({ action: 'focus', id: null });
            onExternalControl?.({ action: 'overview' });
            return json(response, 200, { status: 'overview' });
          }
          if (action === 'focus') {
            const query = typeof targetId === 'string' ? targetId.trim() : '';
            if (!query) return json(response, 400, { error: 'Provide targetId' });
            const lower = query.toLowerCase();
            const match = snapshot.compositions.find(item => item.id === query)
              ?? snapshot.compositions.find(item => item.title.toLowerCase() === lower)
              ?? snapshot.compositions.find(item => item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower));
            if (!match) return json(response, 404, { error: 'Unknown composition: ' + query });
            broadcastControl({ action: 'focus', id: match.id });
            onExternalControl?.({ action: 'focus', id: match.id });
            return json(response, 200, { status: 'focused', id: match.id, title: match.title });
          }
          if (action === 'play') {
            const beats = snapshot.beats ?? [];
            if (!beats.length) return json(response, 200, { status: 'no-beats' });
            const index = Number.isInteger(beatIndex) ? Math.max(0, Math.min(beats.length - 1, beatIndex)) : null;
            broadcastControl({ action: 'play', beatIndex: index });
            return json(response, 200, { status: 'playing', beats: beats.length });
          }
          if (action === 'pause') {
            broadcastControl({ action: 'pause' });
            return json(response, 200, { status: 'paused' });
          }
          if (action === 'step') {
            const beats = snapshot.beats ?? [];
            if (!Number.isInteger(beatIndex) || beatIndex < 0 || beatIndex >= beats.length) {
              return json(response, 400, { error: 'Invalid beatIndex' });
            }
            broadcastControl({ action: 'step', beatIndex });
            return json(response, 200, { status: 'stepped', beatIndex });
          }
          if (action === 'clear') {
            onExternalControl?.({ action: 'clear' });
            workspace.import({ format: 'contextarium-workspace', version: 1, compositions: [] }, workspace.ticket());
            broadcastStatus({ text: 'Workspace cleared', kind: 'notice' });
            return json(response, 200, { status: 'cleared' });
          }
          return json(response, 400, { error: 'Unknown control action' });
        }
        if (apiRoute === 'status') {
          const kind = ['idle', 'busy', 'notice', 'error'].includes(body?.kind) ? body.kind : 'notice';
          const text = typeof body?.text === 'string' ? body.text.slice(0, 120) : '';
          const detail = typeof body?.detail === 'string' && body.detail.trim() ? body.detail.trim().slice(0, 96) : null;
          const value = detail ? { text, kind, detail } : { text, kind };
          onExternalStatus?.(value);
          broadcastStatus(value);
          return json(response, 200, { ok: true });
        }
        return json(response, 404, { error: 'Unknown external bridge route' });
      }

      const [, rendererId, route] = url.pathname.split('/');
      const view = views.get(rendererId);
      if (!view) return json(response, 404, { error: 'Unknown workspace route' });
      if (request.method === 'GET' && url.pathname === '/' + rendererId) {
        response.writeHead(308, { Location: '/' + rendererId + '/' });
        return response.end();
      }
      if (url.pathname !== '/' + rendererId + '/' + (route ?? '')) {
        return json(response, 404, { error: 'Unknown workspace route' });
      }

      if (request.method === 'GET' && Object.hasOwn(files, route)) {
        const [file, type] = files[route];
        const isFont = type === 'font/woff2';
        let data = isFont ? fontCache.get(file) : undefined;
        if (!data) {
          data = await readFile(new URL('./' + file, import.meta.url));
          if (isFont) fontCache.set(file, data);
        }
        response.writeHead(200, {
          'Content-Type': type,
          'Cache-Control': isFont ? 'private, max-age=3600' : 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        });
        return response.end(data);
      }
      if (request.method === 'GET' && route === 'events') {
        response.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        while (view.streams.size >= maxStreamsPerView) {
          const oldest = view.streams.values().next().value;
          view.streams.delete(oldest);
          oldest.end();
        }
        view.streams.add(response);
        onViewConnect?.(view.instanceId);
        response.on('close', () => view.streams.delete(response));
        emit(response, { type: 'snapshot', snapshot: workspace.snapshot(), rendererId, demo: Boolean(demo) });
        const currentActivity = activity();
        emit(response, { type: 'status', ...currentActivity, kind: currentActivity.kind === 'busy' ? 'busy' : 'idle' });
        return;
      }
      if (request.method === 'GET' && route === 'export') {
        response.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Disposition': 'attachment; filename="contextarium-workspace.json"',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        });
        return response.end(JSON.stringify(workspace.export(), null, 2));
      }
      if (request.method === 'GET' && route === 'export.html') {
        const narration = url.searchParams.get('narration') === 'speech' ? { mode: 'speech' } : null;
        const html = await exportStandaloneHtml(workspace.export(), narration);
        response.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Disposition': 'attachment; filename="contextarium-explainer.html"',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        });
        return response.end(html);
      }
      if (request.method !== 'POST') return json(response, 404, { error: 'Unknown workspace route' });
      if (request.headers.origin !== origin) return json(response, 403, { error: 'Wrong workspace origin' });
      if (route === 'presentation') {
        const value = await requestJson(request);
        if (!isPresentation(value)) return json(response, 400, { error: 'Invalid presentation state' });
        if (!view.presentation || value.epoch >= view.presentation.epoch) {
          const { x, y, zoom, width, height, selection, epoch, follow } = value;
          const pinnedIds = sanitizeIdList(value.pinnedIds);
          view.presentation = {
            x, y, zoom, width, height,
            selection: selection?.slice(0, 80) ?? null,
            epoch, follow, rendererId,
            ...(pinnedIds.length ? { pinnedIds } : {}),
          };
          latestPresentation = view.presentation;
          if (value.diagnostics !== undefined) latestDiagnostics = sanitizeDiagnostics(value.diagnostics);
          onPresentation(view.presentation);
        }
        return json(response, 200, { ok: true });
      }
      if (route === 'import') {
        const body = await requestJson(request);
        const result = workspace.import(body.document, body.base);
        if (result.status === 'committed') {
          latestDiagnostics = [];
          onImport();
        }
        return json(response, result.status === 'stale' ? 409 : 200, result);
      }
      if (route === 'remove') {
        const body = await requestJson(request);
        const id = typeof body.id === 'string' ? body.id.trim() : '';
        if (!id) return json(response, 400, { error: 'Expected composition ID' });
        const ticket = workspace.ticket();
        if (body.base?.generation !== undefined && body.base.generation !== ticket.generation) {
          return json(response, 409, { status: 'stale', error: 'Workspace generation changed' });
        }
        const pinned = new Set([
          ...(view.presentation?.pinnedIds ?? []),
          ...(latestPresentation?.pinnedIds ?? []),
        ]);
        if (pinned.has(id)) {
          return json(response, 409, { status: 'pinned', error: 'Unpin panel before removing it' });
        }
        const result = workspace.commit(ticket, { upsert: [], remove: [id] }, latestPresentation, {
          ignoreMissingRemovals: true,
        });
        return json(response, result.status === 'stale' ? 409 : 200, result);
      }
      if (route === 'demo' && demo) {
        const { action } = await requestJson(request);
        const result = await demo(action, view.presentation);
        return json(response, 200, result);
      }
      return json(response, 404, { error: 'Unknown workspace route' });
    } catch (error) {
      if (!response.headersSent) json(response, error.statusCode ?? 400, { error: error.message });
      else response.end();
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = 'http://127.0.0.1:' + server.address().port;

  return {
    open(instanceId) {
      this.closeView(instanceId);
      const rendererId = randomUUID();
      views.set(rendererId, { instanceId, streams: new Set() });
      return origin + '/' + rendererId + '/';
    },
    closeView(instanceId) {
      for (const [id, view] of views) {
        if (view.instanceId !== instanceId) continue;
        views.delete(id);
        for (const response of view.streams) response.end();
      }
    },
    hasOpenViews() {
      return views.size > 0;
    },
    broadcastStatus,
    broadcastControl,
    diagnostics() {
      return structuredClone(latestDiagnostics);
    },
    configureBridge(enabled) {
      if (enabled) {
        bridgeToken ??= randomBytes(32).toString('hex');
        syncRegistry(true);
        return { enabled: true, url: origin + '/api', token: bridgeToken };
      }
      bridgeToken = null;
      syncRegistry(false);
      return { enabled: false, url: null, token: null };
    },
    bridgeStatus() {
      return { enabled: Boolean(bridgeToken), url: bridgeToken ? origin + '/api' : null };
    },
    close() {
      bridgeToken = null;
      syncRegistry(false);
      unsubscribe();
      for (const view of views.values()) for (const response of view.streams) response.end();
      views.clear();
      server.close();
      server.closeAllConnections();
    },
  };
}
