import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function resolveAsset(bundledRel, repoRel) {
  const bundled = new URL(bundledRel, import.meta.url);
  return existsSync(bundled) ? bundled : new URL(repoRel, import.meta.url);
}

const [{ Workspace }, { startWorkspaceServer }] = await Promise.all([
  import(resolveAsset('./bundled/runtime/workspace.mjs', '../runtime/workspace.mjs').href),
  import(resolveAsset('./bundled/runtime/server.mjs', '../runtime/server.mjs').href),
]);

const defaultExampleUrl = resolveAsset('./bundled/examples/about-contextarium.json', '../examples/about-contextarium.json');
const defaultGuideUrl = resolveAsset('./bundled/runtime/AUTHORING.md', '../runtime/AUTHORING.md');
const pushScriptPath = fileURLToPath(resolveAsset('./bundled/runtime/push.mjs', '../runtime/push.mjs'));
const extensionVersion = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8')).version ?? '0.5.33';

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function replaceFirstHeading(html, nextTitle) {
  const escaped = escapeHtml(nextTitle);
  return html.replace(/(<h[12]\b[^>]*>)([\s\S]*?)(<\/h[12]>)/i, `$1${escaped}$3`);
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

export function extractJsonCandidate(rawText) {
  const text = String(rawText ?? '').trim();
  const fenced = text.match(/```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```/i);
  const body = fenced ? fenced[1].trim() : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Model response did not include a JSON workspace revision');
  }
  return JSON.parse(body.slice(start, end + 1));
}

export function buildChatCompositionPrompt({ command, prompt, guide, state, editorContext = null }) {
  const topic = String(prompt ?? '').trim();
  const commandDirective = command === 'brief'
    ? 'Build a 4-5 stop guided Story Beat walkthrough (`beats`) ready for Play mode, with curved `links` and concise `caption` + optional spoken `narration` lines for each stop.'
    : command === 'lab'
      ? 'Build an interactive `.ct-sheet` simulation panel with native sliders, step/run controls, and live readouts so the user can test trade-offs hands-on directly in the canvas.'
      : command === 'compare'
        ? 'Build a side-by-side spatial contrast using clickable `links` to highlight tensions, trade-offs, and shared boundaries between the compared options.'
        : 'Compose or revise the spatial workspace to satisfy the user request cleanly.';

  const userGoal = topic || (command === 'brief'
    ? (editorContext?.file ? `Explain ${editorContext.file}` : 'Give a brief overview of this workspace')
    : command === 'lab'
      ? 'Queue backlog vs review capacity'
      : command === 'compare'
        ? 'Compare two approaches discussed in this session'
        : (editorContext?.file ? `Visualize ${editorContext.file}` : 'Visualize the current topic'));

  const sections = [
    guide,
    '',
    '## Output format (STRICT JSON ONLY)',
    'Return ONLY a single raw JSON object (no surrounding prose) with keys:',
    '{',
    '  "upsert": [{ "id", "title", "x", "y", "width", "height", "scale", "opacity", "z", "parent", "html", "css", "js" }],',
    '  "remove": [],',
    '  "removeIfPresent": [],',
    '  "focusId": "<composition-id-or-null>",',
    '  "beats": [{ "id": "<existing-or-upserted-id-or-null>", "caption": "...", "narration": "..." }] | null,',
    '  "links": [{ "from": "<id>", "to": "<id>", "label": "..." }] | null,',
    '  "summary": "One concise sentence describing what was added or updated."',
    '}',
    'Remember: write plain local CSS rules (do NOT wrap in @scope). Every non-null focusId, beat.id, link.from, and link.to must reference an existing or upserted composition ID.',
    '',
    `Directive: ${commandDirective}`,
    `User request: ${userGoal}`,
  ];

  if (editorContext && editorContext.file) {
    sections.push(
      '',
      'Active VS Code editor context (ground the explanation in this file, selection, or diagnostics when relevant to the request):',
      JSON.stringify(editorContext),
    );
  }

  sections.push(
    '',
    'Current workspace state (JSON):',
    JSON.stringify({
      workspace: state.workspace,
      presentation: state.presentation,
      diagnostics: state.diagnostics,
    }),
  );

  return sections.join('\n');
}

export function createVscodeController({
  exampleUrl = defaultExampleUrl,
  guideUrl = defaultGuideUrl,
  storage = null,
  runPrSync = null,
  bridgeRegistryPath = process.env.CONTEXTARIUM_BRIDGE_REGISTRY || join(process.env.CONTEXTARIUM_HOME || join(homedir(), '.contextarium'), 'active-bridge.json'),
} = {}) {
  let workspace = null;
  let server = null;
  let unsubscribeWorkspace = null;
  let presentation = null;
  let activity = { text: 'Ready', kind: 'idle' };
  let cachedGuide = null;

  async function loadGuide() {
    if (cachedGuide === null) {
      try {
        cachedGuide = (await readFile(guideUrl, 'utf8')).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
      } catch {
        cachedGuide = '';
      }
    }
    return cachedGuide;
  }

  function persistWorkspace() {
    if (!storage?.save || !workspace) return;
    try {
      const exported = workspace.export();
      Promise.resolve(storage.save(exported)).catch(() => {});
    } catch {}
  }

  async function ensureStarted() {
    if (!workspace) {
      workspace = new Workspace('vscode-session');
      if (storage?.load) {
        try {
          const saved = await storage.load();
          if (saved && saved.format === 'contextarium-workspace' && saved.version === 1 && Array.isArray(saved.compositions) && saved.compositions.length > 0) {
            workspace.import(saved, workspace.ticket());
          }
        } catch {}
      }
      unsubscribeWorkspace = workspace.subscribe(() => persistWorkspace());
    }
    if (!server) {
      server = await startWorkspaceServer({
        workspace,
        activity: () => activity,
        bridgeRegistryPath,
        onImport: () => { activity = { text: 'Workspace imported', kind: 'notice' }; },
        onPresentation: value => { presentation = value; },
        onExternalCommit: () => { activity = { text: 'Workspace updated', kind: 'notice' }; },
        onExternalStatus: value => { activity = value; },
        onExternalControl: () => {},
      });
    }
  }

  function listPanels() {
    if (!workspace) return [];
    return workspace.snapshot().compositions.map(item => ({
      id: item.id,
      title: item.title,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      scale: item.scale,
      z: item.z,
      parent: item.parent,
    }));
  }

  return {
    async openCanvas(instanceId = 'vscode-main') {
      await ensureStarted();
      const url = server.open(instanceId);
      const parsed = new URL(url);
      return {
        url,
        origin: parsed.origin,
        port: Number(parsed.port),
        panels: listPanels(),
      };
    },

    async openExample(instanceId = 'vscode-main') {
      await ensureStarted();
      const doc = JSON.parse(await readFile(exampleUrl, 'utf8'));
      const imported = workspace.import(doc, workspace.ticket());
      if (imported.status !== 'committed') throw new Error('Failed to load example workspace');
      const url = server.open(instanceId);
      const parsed = new URL(url);
      return {
        url,
        origin: parsed.origin,
        port: Number(parsed.port),
        panels: listPanels(),
      };
    },

    async inspectWorkspace() {
      await ensureStarted();
      const snap = workspace.snapshot();
      return {
        version: extensionVersion,
        workspace: {
          generation: snap.generation,
          revision: snap.revision,
          beats: snap.beats ?? [],
          links: snap.links ?? [],
          compositions: listPanels(),
        },
        presentation,
        diagnostics: server?.diagnostics() ?? [],
        status: activity.text,
        externalBridge: server?.bridgeStatus() ?? { enabled: false, url: null },
        guide: await loadGuide(),
      };
    },

    setStatus(text, kind = 'notice', detail = null) {
      activity = detail ? { text, kind, detail } : { text, kind };
      server?.broadcastStatus(activity);
    },

    async commitWorkspace(input = {}) {
      await ensureStarted();
      const snap = workspace.snapshot();
      const byId = new Map(snap.compositions.map(item => [item.id, item]));
      const rawUpsert = Array.isArray(input.upsert) ? input.upsert : [];
      const upsert = rawUpsert.map(entry => {
        if (!entry || typeof entry !== 'object') throw new Error('Each upsert entry must be an object');
        const existing = byId.get(entry.id) ?? findComposition(snap.compositions, entry.id);
        if (existing) {
          const nextTitle = typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : existing.title;
          const htmlProvided = typeof entry.html === 'string';
          const nextHtml = htmlProvided
            ? entry.html
            : (nextTitle !== existing.title ? replaceFirstHeading(existing.html, nextTitle) : existing.html);
          return {
            ...existing,
            ...entry,
            id: existing.id,
            title: nextTitle,
            html: nextHtml,
          };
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

      const candidate = {
        upsert,
        remove: Array.isArray(input.remove) ? input.remove : [],
        ...(Array.isArray(input.removeIfPresent) ? { removeIfPresent: input.removeIfPresent } : {}),
        ...(input.focusId !== undefined ? { focusId: input.focusId } : {}),
        ...(input.beats !== undefined ? { beats: input.beats } : {}),
        ...(input.links !== undefined ? { links: input.links } : {}),
      };
      const result = workspace.commit(workspace.ticket(), candidate, presentation, {
        ignoreMissingRemovals: Boolean(input.ignoreMissingRemovals),
      });
      if (result.status !== 'committed') {
        throw new Error('Workspace changed concurrently; inspect and retry.');
      }
      activity = { text: 'Workspace updated', kind: 'notice' };
      server.broadcastStatus(activity);
      const updatedSnap = workspace.snapshot();
      return {
        ok: true,
        revision: result.revision,
        compositions: listPanels(),
        beats: (updatedSnap.beats ?? []).length,
        links: (updatedSnap.links ?? []).length,
      };
    },

    async controlCanvas({ action, targetId = null, beatIndex = null } = {}) {
      await ensureStarted();
      if (!['focus', 'overview', 'play', 'pause', 'step', 'clear'].includes(action)) {
        throw new Error('Provide a valid action: focus, overview, play, pause, step, or clear');
      }
      if (action === 'clear') {
        workspace.import({ format: 'contextarium-workspace', version: 1, compositions: [] }, workspace.ticket());
        activity = { text: 'Workspace cleared', kind: 'notice' };
        server.broadcastStatus(activity);
        return { status: 'cleared' };
      }
      if (!server.hasOpenViews()) throw new Error('Open the Contextarium canvas before controlling it');
      const snap = workspace.snapshot();
      if (action === 'overview') {
        server.broadcastControl({ action: 'focus', id: null });
        return { status: 'overview' };
      }
      if (action === 'focus') {
        const match = findComposition(snap.compositions, targetId);
        if (!match) {
          const available = snap.compositions.map(item => `${item.id} ("${item.title}")`).join(', ');
          throw new Error(`No panel matched "${targetId}". Available panels: ${available}`);
        }
        server.broadcastControl({ action: 'focus', id: match.id });
        return { status: 'focused', id: match.id, title: match.title };
      }
      if (action === 'play') {
        const beats = snap.beats ?? [];
        if (!beats.length) return { status: 'no-beats' };
        const index = Number.isInteger(beatIndex) ? Math.max(0, Math.min(beats.length - 1, beatIndex)) : null;
        server.broadcastControl({ action: 'play', beatIndex: index });
        return { status: 'playing', beats: beats.length };
      }
      if (action === 'pause') {
        server.broadcastControl({ action: 'pause' });
        return { status: 'paused' };
      }
      const beats = snap.beats ?? [];
      if (!Number.isInteger(beatIndex) || beatIndex < 0 || beatIndex >= beats.length) {
        throw new Error('beatIndex must be between 0 and ' + Math.max(0, beats.length - 1));
      }
      server.broadcastControl({ action: 'step', beatIndex });
      return { status: 'stepped', beatIndex, beat: beats[beatIndex] };
    },

    async configureBridge({ enabled } = {}) {
      await ensureStarted();
      if (enabled === undefined) return server.bridgeStatus();
      if (typeof enabled !== 'boolean') throw new Error('Provide a boolean enabled value or omit to check status');
      const result = server.configureBridge(enabled);
      return enabled ? { ...result, pushScript: pushScriptPath, nodeExecutable: process.execPath } : result;
    },

    async syncPr({ target = '', cwd = process.cwd() } = {}) {
      await ensureStarted();
      const bridge = server.configureBridge(true);
      const args = [pushScriptPath, 'pr'];
      const trimmed = String(target ?? '').trim();
      if (trimmed) args.push(...trimmed.split(/\s+/).filter(Boolean));
      if (!args.includes('--once')) args.push('--once');
      if (runPrSync) {
        return runPrSync({ args, cwd, url: bridge.url, token: bridge.token });
      }
      const { stdout } = await execFileAsync(process.execPath, args, {
        cwd,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CONTEXTARIUM_URL: bridge.url, CONTEXTARIUM_TOKEN: bridge.token },
        timeout: 30_000,
      });
      return JSON.parse(stdout.trim());
    },

    snapshot() {
      return workspace?.snapshot() ?? null;
    },

    presentation() {
      return presentation;
    },

    hasOpenViews() {
      return Boolean(server?.hasOpenViews());
    },

    closeView(instanceId = 'vscode-main') {
      server?.closeView(instanceId);
    },

    dispose() {
      unsubscribeWorkspace?.();
      unsubscribeWorkspace = null;
      const activeServer = server;
      const activeWorkspace = workspace;
      server = null;
      workspace = null;
      presentation = null;
      activeServer?.close();
      activeWorkspace?.close();
    },
  };
}
