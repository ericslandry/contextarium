#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deleteBoard, listBoards, loadBoard, saveBoard } from './boards.mjs';
import { listActiveBridges } from './bridges.mjs';
import { captureCanvasView } from './capture.mjs';
import { apiRequest, parsePrCommandInput } from './push.mjs';
import { collectRuntimeMetrics, findComposition, mergeUpsertEntries, startWorkspaceServer } from './server.mjs';
import { createUsageTracker } from './usage.mjs';
import { Workspace } from './workspace.mjs';

const execFileAsync = promisify(execFile);
const guideUrl = new URL('./AUTHORING.md', import.meta.url);
const exampleUrl = new URL('../docs/examples/about-contextarium.json', import.meta.url);
const pushScriptPath = fileURLToPath(new URL('./push.mjs', import.meta.url));
const pkgVersion = await (async () => {
  for (const rel of ['../package.json', '../plugin.json', '../../package.json']) {
    try {
      const ver = JSON.parse(await readFile(new URL(rel, import.meta.url), 'utf8')).version;
      if (ver) return ver;
    } catch {}
  }
  return '0.0.0-dev';
})();

let cachedGuide = null;
async function loadGuide() {
  if (cachedGuide === null) {
    try {
      cachedGuide = (await readFile(guideUrl, 'utf8')).trim();
    } catch {
      cachedGuide = '';
    }
  }
  return cachedGuide;
}

export const MCP_TOOLS = [
  {
    name: 'inspect_workspace',
    description: 'Inspect the live Contextarium canvas: panels, Story Beats, links, camera presentation, passive render diagnostics, saved named boards, and the Contextarium authoring guide (runtime/AUTHORING.md). Automatically attaches to an open IDE canvas when its loopback bridge is enabled.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'commit_workspace',
    description: 'Create, update, rename, or remove panels, Story Beats, and curved spatial links in the live Contextarium canvas. Partial upserts merge onto existing panels by ID (preserving geometry and source unless replaced) and support optional status updates for staged panel-by-panel authoring.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        upsert: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'string' },
              title: { type: 'string' },
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
              scale: { type: 'number' },
              opacity: { type: 'number' },
              z: { type: 'integer' },
              parent: { type: ['string', 'null'] },
              html: { type: 'string' },
              css: { type: 'string' },
              js: { type: 'string' },
              narration: { type: ['string', 'null'] },
              choices: {
                type: ['array', 'null'],
                items: {
                  type: 'object',
                  properties: {
                    id: { type: ['string', 'null'] },
                    targetId: { type: ['string', 'null'] },
                    label: { type: ['string', 'null'] },
                  },
                },
              },
            },
          },
        },
        remove: { type: 'array', items: { type: 'string' } },
        removeIfPresent: { type: 'array', items: { type: 'string' } },
        focusId: { type: ['string', 'null'] },
        beats: {
          type: ['array', 'null'],
          items: {
            type: 'object',
            required: ['caption'],
            properties: {
              id: { type: ['string', 'null'] },
              targetId: { type: ['string', 'null'] },
              caption: { type: 'string' },
              narration: { type: ['string', 'null'] },
              reveal: { type: ['integer', 'null'] },
              step: { type: ['string', 'number', 'null'] },
              focusSelector: { type: ['string', 'null'] },
              region: {
                type: ['object', 'null'],
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  width: { type: 'number' },
                  height: { type: 'number' },
                },
              },
              choices: {
                type: ['array', 'null'],
                items: {
                  type: 'object',
                  properties: {
                    id: { type: ['string', 'null'] },
                    targetId: { type: ['string', 'null'] },
                    label: { type: ['string', 'null'] },
                  },
                },
              },
            },
          },
        },
        links: {
          type: ['array', 'null'],
          items: {
            type: 'object',
            required: ['from', 'to'],
            properties: {
              from: { type: 'string' },
              to: { type: 'string' },
              label: { type: ['string', 'null'] },
            },
          },
        },
        status: {
          type: ['object', 'null'],
          additionalProperties: false,
          properties: {
            text: { type: 'string' },
            kind: { type: 'string', enum: ['idle', 'busy', 'notice', 'error'] },
            detail: { type: ['string', 'null'] },
          },
        },
      },
    },
  },
  {
    name: 'control_canvas',
    description: 'Immediately control the live Contextarium canvas with zero AI calls: focus a panel, zoom to overview, play/pause/step Story Beats, or clear all panels.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['focus', 'overview', 'play', 'pause', 'step', 'clear'] },
        targetId: { type: ['string', 'null'] },
        beatIndex: { type: ['integer', 'null'] },
      },
    },
  },
  {
    name: 'capture_canvas',
    description: 'Capture a bounded PNG or JPEG screenshot of the current Contextarium overview or a named panel via isolated headless Chromium/Edge (never disturbs live camera) so you can visually verify framing, contrast, overflow, and hierarchy.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        targetId: { type: ['string', 'null'] },
        width: { type: 'integer', minimum: 320, maximum: 1280 },
        height: { type: 'integer', minimum: 320, maximum: 900 },
        format: { type: 'string', enum: ['png', 'jpeg'] },
      },
    },
  },
  {
    name: 'manage_boards',
    description: 'List, save, load, or delete named Contextarium workspace boards stored locally under ~/.contextarium/boards/ (shared across Antigravity, VS Code, Grok Build, Devin Desktop, and the GitHub Copilot app).',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['list', 'save', 'load', 'delete'] },
        name: { type: ['string', 'null'] },
      },
    },
  },
  {
    name: 'sync_pr',
    description: 'Sync the current branch GitHub pull request (or a specific PR number/URL) directly onto the Contextarium canvas via gh with zero AI calls, or stop an active PR sync.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['sync', 'stop'], description: 'Action to perform: sync (default) or stop.' },
        target: { type: 'string', description: 'Optional PR number or GitHub PR URL (or "stop"); omit to auto-detect the current branch PR.' },
        cwd: { type: 'string', description: 'Optional working directory inside the git repository.' },
      },
    },
  },
];

export function createMcpHandler({
  bridgeRegistryPath = null,
  boardsDir = null,
  runPrSync = null,
  captureView = captureCanvasView,
} = {}) {
  let localWorkspace = null;
  let localServer = null;
  let localUrl = null;
  let localBridge = null;
  let localPresentation = null;
  let localActivity = { text: 'Ready', kind: 'idle' };
  const usageTracker = createUsageTracker();
  let captureQueue = Promise.resolve();
  const enqueueCapture = task => {
    const run = captureQueue.then(task, task);
    captureQueue = run.then(() => {}, () => {});
    return run;
  };

  async function tryIdeBridge() {
    const candidates = listActiveBridges({
      registryPath: bridgeRegistryPath,
      workspacePath: process.cwd(),
    });
    for (const reg of candidates) {
      if (!reg?.url || !reg?.token) continue;
      try {
        const state = await apiRequest(reg.url, reg.token, 'workspace');
        return { mode: 'ide-bridge', url: reg.url, token: reg.token, state, windowKey: reg.windowKey };
      } catch {}
    }
    return null;
  }

  async function ensureLocalFallback() {
    if (!localWorkspace) localWorkspace = new Workspace('mcp-local');
    if (!localServer) {
      localServer = await startWorkspaceServer({
        workspace: localWorkspace,
        activity: () => localActivity,
        host: 'mcp',
        loadExample: existsSync(exampleUrl) ? (async () => JSON.parse(await readFile(exampleUrl, 'utf8'))) : null,
        onImport: () => { localActivity = { text: 'Workspace imported', kind: 'notice' }; },
        onPresentation: value => { localPresentation = value; },
        onExternalCommit: () => { localActivity = { text: 'Workspace updated', kind: 'notice' }; },
        onExternalStatus: value => { localActivity = value; },
        onExternalControl: () => {},
      });
      localUrl = localServer.open('mcp-browser');
      localBridge = localServer.configureBridge(true);
    }
    return {
      mode: 'local-browser',
      url: localBridge.url,
      token: localBridge.token,
      canvasUrl: localUrl,
    };
  }

  async function resolveTarget() {
    const ide = await tryIdeBridge();
    if (ide) return ide;
    return ensureLocalFallback();
  }

  async function callTool(name, args = {}) {
    if (name === 'inspect_workspace') {
      const target = await resolveTarget();
      const state = target.state ?? await apiRequest(target.url, target.token, 'workspace');
      return {
        version: pkgVersion,
        mode: target.mode,
        ...(target.canvasUrl ? { canvasUrl: target.canvasUrl } : {}),
        workspace: state.workspace,
        presentation: state.presentation ?? localPresentation ?? null,
        diagnostics: state.diagnostics ?? [],
        ...(state.prContext ? { prContext: state.prContext } : {}),
        capabilities: state.capabilities ?? { capture: true, compose: false },
        ...(state.compose ? { compose: state.compose } : {}),
        savedBoards: listBoards({ boardsDir }).map(({ name: bName, title, savedAt, panelCount, beatCount }) => ({
          name: bName, title, savedAt, panelCount, beatCount,
        })),
        sessionUsage: {
          ...usageTracker.snapshot(),
          billingNote: 'LLM token usage and budgets are managed by your host MCP client; canvas commits are tracked below.',
        },
        runtimeMetrics: collectRuntimeMetrics({ server: localServer, registryPath: bridgeRegistryPath }),
        guide: await loadGuide(),
      };
    }

    if (name === 'commit_workspace') {
      const target = await resolveTarget();
      const state = target.state ?? await apiRequest(target.url, target.token, 'workspace');
      const upsert = mergeUpsertEntries(args.upsert, state.workspace?.compositions ?? []);
      const payload = {
        upsert,
        merge: true,
        remove: Array.isArray(args.remove) ? args.remove : [],
        ...(Array.isArray(args.removeIfPresent) ? { removeIfPresent: args.removeIfPresent } : {}),
        ignoreMissingRemovals: true,
        ...(args.focusId !== undefined ? { focusId: args.focusId } : {}),
        ...(args.beats !== undefined ? { beats: args.beats } : {}),
        ...(args.links !== undefined ? { links: args.links } : {}),
        ...(args.status !== undefined ? { status: args.status } : {}),
      };
      const result = await apiRequest(target.url, target.token, 'commit', payload);
      if (result?.status === 'committed') {
        const sourceBytes = upsert.reduce(
          (sum, item) => sum + (item.html?.length ?? 0) + (item.css?.length ?? 0) + (item.js?.length ?? 0),
          0,
        );
        usageTracker.recordCommit({ panelsWritten: upsert.length, sourceBytes });
      }
      const updated = await apiRequest(target.url, target.token, 'workspace');
      return {
        ok: true,
        mode: target.mode,
        ...(target.canvasUrl ? { canvasUrl: target.canvasUrl } : {}),
        ...result,
        panelCount: updated.workspace?.compositions?.length ?? 0,
        beatCount: updated.workspace?.beats?.length ?? 0,
        linkCount: updated.workspace?.links?.length ?? 0,
      };
    }

    if (name === 'control_canvas') {
      const target = await resolveTarget();
      const result = await apiRequest(target.url, target.token, 'control', {
        action: args.action,
        ...(args.targetId !== undefined ? { targetId: args.targetId } : {}),
        ...(args.beatIndex !== undefined ? { beatIndex: args.beatIndex } : {}),
      });
      return { mode: target.mode, ...result };
    }

    if (name === 'capture_canvas') {
      const format = args.format === undefined ? 'png' : args.format;
      if (!['png', 'jpeg'].includes(format)) {
        throw new Error('format must be "png" or "jpeg"');
      }
      const width = args.width ?? 960;
      const height = args.height ?? 600;
      const target = await resolveTarget();
      if (target.mode === 'ide-bridge') {
        const shot = await apiRequest(target.url, target.token, 'capture', {
          targetId: args.targetId ?? null,
          width,
          height,
          format,
        });
        return { mode: target.mode, ...shot };
      }
      const snapshot = localWorkspace.snapshot();
      let resolvedTarget = null;
      if (args.targetId != null && String(args.targetId).trim()) {
        const query = String(args.targetId).trim();
        resolvedTarget = findComposition(snapshot.compositions, query);
        if (!resolvedTarget) throw new Error('No matching composition found for: ' + query);
      }
      return enqueueCapture(async () => {
        const captureInstanceId = 'capture-' + randomUUID();
        const captureUrl = localServer.open(captureInstanceId);
        try {
          const shot = await captureView({
            url: captureUrl,
            targetId: resolvedTarget?.id ?? null,
            expectedCount: snapshot.compositions.length,
            width,
            height,
            format,
          });
          return {
            mode: target.mode,
            canvasUrl: target.canvasUrl,
            ...shot,
            targetTitle: resolvedTarget?.title ?? null,
            diagnostics: localServer.diagnostics(),
          };
        } finally {
          localServer.closeView(captureInstanceId);
        }
      });
    }

    if (name === 'manage_boards') {
      const action = String(args.action ?? '').trim();
      if (action === 'list') {
        return { boards: listBoards({ boardsDir }) };
      }
      if (action === 'delete') {
        return deleteBoard(args.name, { boardsDir });
      }
      const target = await resolveTarget();
      if (action === 'save') {
        const state = target.state ?? await apiRequest(target.url, target.token, 'workspace');
        const snap = state.workspace ?? {};
        const doc = {
          format: 'contextarium-workspace',
          version: 1,
          compositions: snap.compositions ?? [],
          beats: snap.beats ?? [],
          links: snap.links ?? [],
        };
        const meta = saveBoard(args.name, doc, { boardsDir });
        await apiRequest(target.url, target.token, 'status', { kind: 'notice', text: `Saved board "${meta.title}"` }).catch(() => {});
        return { status: 'saved', mode: target.mode, board: meta };
      }
      if (action === 'load') {
        const { meta, workspace: doc } = loadBoard(args.name, { boardsDir });
        await apiRequest(target.url, target.token, 'control', { action: 'clear' });
        await apiRequest(target.url, target.token, 'commit', {
          upsert: doc.compositions ?? [],
          remove: [],
          beats: doc.beats ?? [],
          links: doc.links ?? [],
          focusId: null,
          ignoreMissingRemovals: true,
        });
        await apiRequest(target.url, target.token, 'status', { kind: 'notice', text: `Loaded board "${meta.title}"` }).catch(() => {});
        return {
          status: 'loaded',
          mode: target.mode,
          ...(target.canvasUrl ? { canvasUrl: target.canvasUrl } : {}),
          board: meta,
        };
      }
      throw new Error('Provide a valid manage_boards action: list, save, load, or delete');
    }

    if (name === 'sync_pr') {
      const requestedAction = args.action ?? (String(args.target ?? '').trim().toLowerCase() === 'stop' ? 'stop' : 'sync');
      const target = await resolveTarget();
      if (requestedAction === 'stop') {
        await apiRequest(target.url, target.token, 'status', { kind: 'notice', text: 'PR watcher stopped' }).catch(() => {});
        return {
          status: 'stopped',
          mode: target.mode,
          ...(target.canvasUrl ? { canvasUrl: target.canvasUrl } : {}),
        };
      }
      const cwd = typeof args.cwd === 'string' && args.cwd.trim() ? args.cwd.trim() : process.cwd();
      if (!existsSync(cwd) || !statSync(cwd).isDirectory()) {
        throw new Error('Working directory does not exist: ' + cwd);
      }
      const parsed = parsePrCommandInput(args.target ?? '', { allowOnce: false, allowInterval: false });
      const prArgs = [pushScriptPath, 'pr', ...parsed.argv, '--once'];
      if (runPrSync) {
        const res = await runPrSync({ args: prArgs, cwd, url: target.url, token: target.token });
        return { mode: target.mode, ...res };
      }
      const { stdout } = await execFileAsync(process.execPath, prArgs, {
        cwd,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CONTEXTARIUM_URL: target.url, CONTEXTARIUM_TOKEN: target.token },
        timeout: 30_000,
      });
      return { mode: target.mode, ...(target.canvasUrl ? { canvasUrl: target.canvasUrl } : {}), ...JSON.parse(stdout.trim()) };
    }

    throw new Error('Unknown Contextarium MCP tool: ' + name);
  }

  async function handleMessage(message) {
    if (!message || typeof message !== 'object') return null;
    const { id, method, params } = message;
    if (method === 'notifications/initialized' || method === 'notifications/cancelled') return null;
    try {
      if (method === 'initialize') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'contextarium', version: pkgVersion },
          },
        };
      }
      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }
      if (method === 'tools/list') {
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
      }
      if (method === 'tools/call') {
        const toolName = params?.name;
        const toolArgs = params?.arguments ?? {};
        const output = await callTool(toolName, toolArgs);
        if (toolName === 'capture_canvas' && typeof output?.dataBase64 === 'string' && output?.mimeType) {
          const { dataBase64, ...meta } = output;
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                { type: 'image', data: dataBase64, mimeType: output.mimeType },
                { type: 'text', text: JSON.stringify(meta, null, 2) },
              ],
            },
          };
        }
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
          },
        };
      }
      if (id === undefined) return null;
      return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } };
    } catch (error) {
      if (id === undefined) return null;
      if (method === 'tools/call') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }],
          },
        };
      }
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
      };
    }
  }

  return {
    handleMessage,
    callTool,
    dispose() {
      localServer?.close();
      localWorkspace?.close();
      localServer = null;
      localWorkspace = null;
      localUrl = null;
      localBridge = null;
    },
  };
}

export function startStdioServer(options = {}) {
  const handler = createMcpHandler(options);
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    const reply = await handler.handleMessage(parsed);
    if (reply) process.stdout.write(JSON.stringify(reply) + '\n');
  });
  const shutdown = () => {
    handler.dispose();
    process.exit(0);
  };
  rl.on('close', shutdown);
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return handler;
}

function isEntrypoint(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    const a = realpathSync(fileURLToPath(metaUrl));
    const b = realpathSync(process.argv[1]);
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch {
    return false;
  }
}

if (isEntrypoint(import.meta.url)) {
  startStdioServer();
}
