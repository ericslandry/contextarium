#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deleteBoard, listBoards, loadBoard, saveBoard } from './boards.mjs';
import { readActiveBridge } from './bridges.mjs';
import { apiRequest } from './push.mjs';
import { startWorkspaceServer } from './server.mjs';
import { Workspace } from './workspace.mjs';

const execFileAsync = promisify(execFile);
const guideUrl = new URL('./AUTHORING.md', import.meta.url);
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

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function replaceFirstHeading(html, nextTitle) {
  return html.replace(/(<h[12]\b[^>]*>)([\s\S]*?)(<\/h[12]>)/i, `$1${escapeHtml(nextTitle)}$3`);
}

function findComposition(compositions, query) {
  const trimmed = typeof query === 'string' ? query.trim() : '';
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  return compositions.find(item => item.id === trimmed)
    ?? compositions.find(item => item.id.toLowerCase() === lower)
    ?? compositions.find(item => item.title.toLowerCase() === lower)
    ?? compositions.find(item => item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower))
    ?? null;
}

export const MCP_TOOLS = [
  {
    name: 'inspect_workspace',
    description: 'Inspect the live Contextarium canvas: panels, Story Beats, links, camera presentation, passive render diagnostics, saved named boards, and the Contextarium authoring guide (runtime/AUTHORING.md). Automatically attaches to an open IDE canvas when its loopback bridge is enabled.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'commit_workspace',
    description: 'Create, update, rename, or remove panels, Story Beats, and curved spatial links in the live Contextarium canvas. Partial upserts preserve existing geometry and source unless replaced.',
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
    name: 'manage_boards',
    description: 'List, save, load, or delete named Contextarium workspace boards stored locally under ~/.contextarium/boards/ (shared across Antigravity, VS Code, Cursor, Windsurf, and the GitHub Copilot app).',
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
    description: 'Sync the current branch GitHub pull request (or a specific PR number/URL) directly onto the Contextarium canvas via gh with zero AI calls.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        target: { type: 'string', description: 'Optional PR number or GitHub PR URL; omit to auto-detect the current branch PR.' },
        cwd: { type: 'string', description: 'Optional working directory inside the git repository.' },
      },
    },
  },
];

export function createMcpHandler({
  bridgeRegistryPath = null,
  boardsDir = null,
  runPrSync = null,
} = {}) {
  let localWorkspace = null;
  let localServer = null;
  let localUrl = null;
  let localBridge = null;
  let localPresentation = null;
  let localActivity = { text: 'Ready', kind: 'idle' };

  async function tryIdeBridge() {
    const reg = readActiveBridge({ registryPath: bridgeRegistryPath });
    if (!reg?.url || !reg?.token) return null;
    try {
      const state = await apiRequest(reg.url, reg.token, 'workspace');
      return { mode: 'ide-bridge', url: reg.url, token: reg.token, state };
    } catch {
      return null;
    }
  }

  async function ensureLocalFallback() {
    if (!localWorkspace) localWorkspace = new Workspace('mcp-local');
    if (!localServer) {
      localServer = await startWorkspaceServer({
        workspace: localWorkspace,
        activity: () => localActivity,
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

  function mergeUpserts(rawUpsert, existingCompositions) {
    const byId = new Map((existingCompositions ?? []).map(item => [item.id, item]));
    return (Array.isArray(rawUpsert) ? rawUpsert : []).map(entry => {
      if (!entry || typeof entry !== 'object') throw new Error('Each upsert entry must be an object');
      const existing = byId.get(entry.id) ?? findComposition(existingCompositions ?? [], entry.id);
      if (existing) {
        const nextTitle = typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : existing.title;
        const htmlProvided = typeof entry.html === 'string';
        const nextHtml = htmlProvided
          ? entry.html
          : (nextTitle !== existing.title ? replaceFirstHeading(existing.html, nextTitle) : existing.html);
        return { ...existing, ...entry, id: existing.id, title: nextTitle, html: nextHtml };
      }
      return {
        scale: 1,
        opacity: 1,
        z: 0,
        parent: null,
        html: '',
        css: '',
        js: '',
        ...entry,
      };
    });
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
        savedBoards: listBoards({ boardsDir }).map(({ name: bName, title, savedAt, panelCount, beatCount }) => ({
          name: bName, title, savedAt, panelCount, beatCount,
        })),
        guide: await loadGuide(),
      };
    }

    if (name === 'commit_workspace') {
      const target = await resolveTarget();
      const state = target.state ?? await apiRequest(target.url, target.token, 'workspace');
      const upsert = mergeUpserts(args.upsert, state.workspace?.compositions ?? []);
      const payload = {
        upsert,
        remove: Array.isArray(args.remove) ? args.remove : [],
        ...(Array.isArray(args.removeIfPresent) ? { removeIfPresent: args.removeIfPresent } : {}),
        ignoreMissingRemovals: true,
        ...(args.focusId !== undefined ? { focusId: args.focusId } : {}),
        ...(args.beats !== undefined ? { beats: args.beats } : {}),
        ...(args.links !== undefined ? { links: args.links } : {}),
      };
      const result = await apiRequest(target.url, target.token, 'commit', payload);
      return {
        ok: true,
        mode: target.mode,
        ...(target.canvasUrl ? { canvasUrl: target.canvasUrl } : {}),
        ...result,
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
      const target = await resolveTarget();
      const cwd = typeof args.cwd === 'string' && args.cwd.trim() ? args.cwd.trim() : process.cwd();
      const prArgs = [pushScriptPath, 'pr'];
      const targetStr = String(args.target ?? '').trim();
      if (targetStr) prArgs.push(...targetStr.split(/\s+/).filter(Boolean));
      if (!prArgs.includes('--once')) prArgs.push('--once');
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
