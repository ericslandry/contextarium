import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function createDeferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function resolveAsset(bundledRel, repoRel) {
  const bundled = new URL(bundledRel, import.meta.url);
  return existsSync(bundled) ? bundled : new URL(repoRel, import.meta.url);
}

const [{ Workspace }, { collectRuntimeMetrics, findComposition, mergeUpsertEntries, startWorkspaceServer }, { sanitizeCandidate }, boardsApi, { parsePrCommandInput }, { createUsageTracker, formatUsageFooter }] = await Promise.all([
  import(resolveAsset('./bundled/runtime/workspace.mjs', '../runtime/workspace.mjs').href),
  import(resolveAsset('./bundled/runtime/server.mjs', '../runtime/server.mjs').href),
  import(resolveAsset('./bundled/runtime/coordinator.mjs', '../runtime/coordinator.mjs').href),
  import(resolveAsset('./bundled/runtime/boards.mjs', '../runtime/boards.mjs').href),
  import(resolveAsset('./bundled/runtime/push.mjs', '../runtime/push.mjs').href),
  import(resolveAsset('./bundled/runtime/usage.mjs', '../runtime/usage.mjs').href),
]);

const defaultExampleUrl = resolveAsset('./bundled/examples/about-contextarium.json', '../docs/examples/about-contextarium.json');
const defaultGuideUrl = resolveAsset('./bundled/runtime/AUTHORING.md', '../runtime/AUTHORING.md');
const pushScriptPath = fileURLToPath(resolveAsset('./bundled/runtime/push.mjs', '../runtime/push.mjs'));
const extensionVersion = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8')).version ?? '0.0.0-dev';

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

export function buildChatCompositionPrompt({
  command,
  prompt,
  guide,
  state,
  editorContext = null,
  chatHistory = [],
  references = [],
  stage = null,
}) {
  const topic = String(prompt ?? '').trim();
  const commandDirective = command === 'brief'
    ? 'Build a 4-5 stop guided Story Beat walkthrough (`beats`) ready for Play mode, always including panel #1 as the first panel stop (never skipping from Overview straight to panel #2), with curved `links` and concise `caption` + optional spoken `narration` lines for each stop.'
    : command === 'lab'
      ? 'Build an interactive `.ct-sheet` simulation panel with native sliders, step/run controls, and live readouts so the user can test trade-offs hands-on directly in the canvas.'
      : command === 'compare'
        ? 'Build a side-by-side spatial contrast using clickable `links` to highlight tensions, trade-offs, and shared boundaries between the compared options.'
        : 'Compose or revise the spatial workspace to satisfy the user request cleanly. When the user asks to visualize a completely new topic, file, or conversation session unrelated to existing panels, remove the unrelated previous panels (via `remove`) unless they appear in `presentation.pinnedIds`.';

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
    '  "beats": [{ "id": "<existing-or-upserted-id-or-null>", "caption": "...", "narration": "...", "reveal": 1, "focusSelector": ".step", "region": { "x": 0, "y": 0, "width": 0.5, "height": 0.5 } }] | null,',
    '  "links": [{ "from": "<id>", "to": "<id>", "label": "..." }] | null,',
    ...(stage === 'seed' ? ['  "followUp": "<optional enrichment plan string or null>",'] : []),
    '  "summary": "One concise sentence describing what was added or updated."',
    '}',
    'Remember: write plain local CSS rules (do NOT wrap in @scope). Prefer built-in `.ct-btn`, `.ct-meta`, `.ct-tag`, `.ct-pulse`, `.ct-signal-flow`, `.ct-draw`, and `data-ct-stepper` primitives to keep panels lean. Every non-null focusId, beat.id, link.from, and link.to must reference an existing or upserted composition ID.',
    '',
    ...(stage ? [`Stage: ${stage}`] : []),
    `Directive: ${commandDirective}`,
    `User request: ${userGoal}`,
  ];

  if (Array.isArray(chatHistory) && chatHistory.length > 0) {
    sections.push(
      '',
      'Recent Copilot Chat history from this session (use this when the user refers to "above", "this session", or prior discussion):',
      JSON.stringify(chatHistory),
    );
  }

  if (Array.isArray(references) && references.length > 0) {
    sections.push(
      '',
      'Explicitly attached files/references from the chat prompt:',
      JSON.stringify(references),
    );
  }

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
  host = 'vscode',
  storage = null,
  boardsDir = null,
  runPrSync = null,
  spawnPrWatch = null,
  composeHandler = null,
  onQueueChange = null,
  workspacePath = null,
  bridgeRegistryPath = process.env.CONTEXTARIUM_BRIDGE_REGISTRY || join(process.env.CONTEXTARIUM_HOME || join(homedir(), '.contextarium'), 'active-bridge.json'),
} = {}) {
  let workspace = null;
  let server = null;
  let unsubscribeWorkspace = null;
  let presentation = null;
  let activity = { text: 'Ready', kind: 'idle' };
  let cachedGuide = null;
  let activePrWatch = null;
  let prAutoEnabledBridge = false;
  let activeJob = null;
  let pendingJob = null;
  let queueTimer = null;
  let jobSeq = 0;
  const usageTracker = createUsageTracker();

  function compositionStatus() {
    return {
      busy: Boolean(activeJob || pendingJob),
      activeJobId: activeJob?.id ?? null,
      label: activeJob?.label ?? pendingJob?.label ?? null,
      queued: Boolean(pendingJob),
    };
  }

  function notifyQueue() {
    onQueueChange?.(compositionStatus());
  }

  function applyStatus(text, kind = 'notice', detail = null) {
    activity = detail ? { text, kind, detail } : { text, kind };
    server?.broadcastStatus(activity);
  }

  function cancelComposition(reason = 'Composition cancelled') {
    const hadJob = Boolean(activeJob || pendingJob);
    if (queueTimer) {
      clearTimeout(queueTimer);
      queueTimer = null;
    }
    if (pendingJob) {
      const dropped = pendingJob;
      pendingJob = null;
      dropped.settled.resolve({ status: 'cancelled', reason });
    }
    if (activeJob) {
      activeJob.controller.abort(new Error(reason));
    }
    if (hadJob) {
      applyStatus(reason, 'notice');
      notifyQueue();
    }
    return { cancelled: hadJob };
  }

  function scheduleDrain() {
    if (activeJob || !pendingJob || queueTimer) return;
    queueTimer = setTimeout(() => {
      queueTimer = null;
      void drainQueue();
    }, 0);
  }

  async function drainQueue() {
    if (activeJob || !pendingJob) return;
    const job = pendingJob;
    pendingJob = null;
    activeJob = job;
    applyStatus('Composing', 'busy', job.label);
    notifyQueue();
    try {
      const result = await job.run(job.controller.signal, { setStatus: applyStatus });
      if (job.controller.signal.aborted) {
        job.settled.resolve({ status: 'cancelled', reason: job.controller.signal.reason?.message ?? 'Cancelled' });
      } else {
        job.settled.resolve({ status: 'completed', result });
      }
    } catch (error) {
      if (job.controller.signal.aborted) {
        job.settled.resolve({ status: 'cancelled', reason: job.controller.signal.reason?.message ?? 'Cancelled' });
      } else {
        const message = error instanceof Error ? error.message : String(error);
        applyStatus('Composition failed', 'error', message.slice(0, 90));
        job.settled.resolve({ status: 'error', error: message });
      }
    } finally {
      if (activeJob === job) activeJob = null;
      notifyQueue();
      if (pendingJob) scheduleDrain();
    }
  }

  function queueComposition({ label = 'workspace', run }) {
    if (typeof run !== 'function') throw new Error('queueComposition requires a run callback');
    const cleanLabel = String(label || 'workspace').replace(/\s+/g, ' ').trim().slice(0, 96) || 'workspace';
    if (pendingJob) {
      const superseded = pendingJob;
      pendingJob = null;
      superseded.settled.resolve({ status: 'cancelled', superseded: true });
    }
    const job = {
      id: 'job-' + (++jobSeq),
      label: cleanLabel,
      run,
      controller: new AbortController(),
      settled: createDeferred(),
    };
    pendingJob = job;
    if (activeJob) {
      activeJob.controller.abort(new Error('Superseded by a newer visualization request'));
    }
    applyStatus('Composition queued', 'busy', cleanLabel);
    notifyQueue();
    scheduleDrain();
    return {
      status: 'queued',
      jobId: job.id,
      label: cleanLabel,
      settled: job.settled.promise,
    };
  }

  function releasePrAutoBridge() {
    if (!prAutoEnabledBridge) return;
    prAutoEnabledBridge = false;
    server?.configureBridge(false);
  }

  function stopActivePrWatch() {
    if (!activePrWatch) return false;
    const current = activePrWatch;
    activePrWatch = null;
    try { current.stop(); } catch {}
    releasePrAutoBridge();
    return true;
  }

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
        host,
        workspacePath,
        loadExample: async () => JSON.parse(await readFile(exampleUrl, 'utf8')),
        bridgeRegistryPath,
        onImport: () => { activity = { text: 'Workspace imported', kind: 'notice' }; },
        onPresentation: value => { presentation = value; },
        onExternalCommit: () => { activity = { text: 'Workspace updated', kind: 'notice' }; },
        onExternalStatus: value => { activity = value; },
        onExternalControl: ({ action }) => { if (action === 'clear') cancelComposition('Workspace cleared'); },
        onCompose: composeHandler ? (req => composeHandler(req)) : null,
        composeStatus: composeHandler ? (() => compositionStatus()) : null,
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
        ...(server?.prContext() ? { prContext: server.prContext() } : {}),
        status: activity.text,
        externalBridge: server?.bridgeStatus() ?? { enabled: false, url: null },
        sessionUsage: usageTracker.snapshot(),
        runtimeMetrics: collectRuntimeMetrics({ server, registryPath: bridgeRegistryPath }),
        guide: await loadGuide(),
      };
    },

    setStatus(text, kind = 'notice', detail = null) {
      applyStatus(text, kind, detail);
    },

    queueComposition,

    cancelComposition,

    compositionStatus,

    sessionUsage() {
      return usageTracker.snapshot();
    },

    checkUsageBudget() {
      return usageTracker.checkBudget();
    },

    setUsageBudget(opts = {}) {
      return usageTracker.setBudget(opts);
    },

    recordUsage(run) {
      return usageTracker.recordRun(run);
    },

    formatUsage(runUsage) {
      return formatUsageFooter(runUsage, usageTracker.snapshot());
    },

    setTheme(theme) {
      const normalized = ['dark', 'light', 'high-contrast', 'high-contrast-light'].includes(theme) ? theme : 'dark';
      server?.broadcastControl({ action: 'theme', theme: normalized });
      return normalized;
    },

    async commitWorkspace(input = {}) {
      await ensureStarted();
      const snap = workspace.snapshot();
      const rawUpsert = Array.isArray(input.upsert) ? input.upsert : [];
      const upsert = mergeUpsertEntries(rawUpsert, snap.compositions);

      const rawCandidate = {
        upsert,
        remove: Array.isArray(input.remove) ? input.remove : [],
        ...(Array.isArray(input.removeIfPresent) ? { removeIfPresent: input.removeIfPresent } : {}),
        ...(input.focusId !== undefined ? { focusId: input.focusId } : {}),
        ...(input.beats !== undefined ? { beats: input.beats } : {}),
        ...(input.links !== undefined ? { links: input.links } : {}),
      };
      const { candidate, sanitized } = sanitizeCandidate(rawCandidate, snap, {
        pinnedIds: presentation?.pinnedIds ?? null,
      });
      const result = workspace.commit(workspace.ticket(), candidate, presentation, {
        ignoreMissingRemovals: Boolean(input.ignoreMissingRemovals),
      });
      const pinnedSkipped = [...new Set([...(sanitized?.pinnedRemoved ?? []), ...(result.pinnedSkipped ?? [])])];
      if (result.status === 'stale') {
        throw new Error('Workspace changed concurrently; inspect and retry.');
      }
      if (result.status === 'unchanged') {
        const currentSnap = workspace.snapshot();
        return {
          ok: true,
          unchanged: true,
          revision: currentSnap.revision,
          compositions: listPanels(),
          beats: (currentSnap.beats ?? []).length,
          links: (currentSnap.links ?? []).length,
          ...(pinnedSkipped.length ? { pinnedSkipped } : {}),
        };
      }
      if (result.status !== 'committed') {
        throw new Error('Workspace update was rejected (' + result.status + ').');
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
        ...(pinnedSkipped.length ? { pinnedSkipped } : {}),
      };
    },

    async controlCanvas({ action = '', targetId = null, beatIndex = null } = {}) {
      await ensureStarted();
      if (!['focus', 'overview', 'play', 'pause', 'step', 'clear'].includes(action)) {
        throw new Error('Provide a valid action: focus, overview, play, pause, step, or clear');
      }
      if (action === 'clear') {
        cancelComposition('Workspace cleared');
        stopActivePrWatch();
        server?.clearPrContext();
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

    async configureBridge({ enabled = undefined } = {}) {
      await ensureStarted();
      if (enabled === undefined) return server.bridgeStatus();
      if (typeof enabled !== 'boolean') throw new Error('Provide a boolean enabled value or omit to check status');
      prAutoEnabledBridge = false;
      const result = server.configureBridge(enabled);
      return enabled
        ? { enabled: true, url: result.url, registryPath: bridgeRegistryPath, pushScript: pushScriptPath, nodeExecutable: process.execPath }
        : { enabled: false, url: null };
    },

    touchBridge() {
      return server?.touchBridge?.() ?? false;
    },

    async syncPr({ target = '', cwd = process.cwd() } = {}) {
      await ensureStarted();
      const parsed = parsePrCommandInput(target, { allowOnce: true, allowInterval: false });
      const args = [pushScriptPath, 'pr', ...parsed.argv];
      if (!args.includes('--once')) args.push('--once');
      const wasEnabled = server.bridgeStatus().enabled;
      const bridge = server.configureBridge(true);
      try {
        if (runPrSync) {
          return await runPrSync({ args, cwd, url: bridge.url, token: bridge.token });
        }
        const { stdout } = await execFileAsync(process.execPath, args, {
          cwd,
          env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CONTEXTARIUM_URL: bridge.url, CONTEXTARIUM_TOKEN: bridge.token },
          timeout: 30_000,
        });
        return JSON.parse(stdout.trim());
      } finally {
        if (!wasEnabled && !activePrWatch) server.configureBridge(false);
      }
    },

    async startPrWatch({ target = '', cwd = process.cwd(), intervalSec = 15, onUpdate = null, onExit = null } = {}) {
      await ensureStarted();
      const parsed = parsePrCommandInput(target, { allowOnce: false, allowInterval: true });
      const parsedInterval = Math.max(5, Math.round(Number(parsed.intervalSec ?? intervalSec) || 15));
      const args = [pushScriptPath, 'pr', ...parsed.argv.filter(t => t !== '--once')];
      if (!args.includes('--interval')) args.push('--interval', String(parsedInterval));
      const wasEnabledBeforeStop = server.bridgeStatus().enabled && !prAutoEnabledBridge;
      stopActivePrWatch();
      const bridge = server.configureBridge(true);
      prAutoEnabledBridge = !wasEnabledBeforeStop;

      if (spawnPrWatch) {
        let stopped = false;
        let handle;
        try {
          handle = await spawnPrWatch({
            args,
            cwd,
            intervalSec: parsedInterval,
            url: bridge.url,
            token: bridge.token,
            onUpdate: info => {
              if (activePrWatch && activePrWatch.handle === handle) {
                activePrWatch.pr = info.pr ?? activePrWatch.pr;
                activePrWatch.repo = info.repo ?? activePrWatch.repo;
              }
              onUpdate?.(info);
            },
            onExit: info => {
              if (activePrWatch && activePrWatch.handle === handle) {
                activePrWatch = null;
                releasePrAutoBridge();
              }
              onExit?.(info);
            },
          });
        } catch (error) {
          releasePrAutoBridge();
          throw error;
        }
        const initial = handle?.initial ?? {};
        activePrWatch = {
          handle,
          pr: initial.pr ?? null,
          repo: initial.repo ?? null,
          intervalSec: parsedInterval,
          target: parsed.argv.join(' '),
          stop() {
            if (stopped) return;
            stopped = true;
            handle?.stop?.();
          },
        };
        return { watching: true, pr: activePrWatch.pr, repo: activePrWatch.repo, intervalSec: parsedInterval };
      }

      return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, args, {
          cwd,
          env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CONTEXTARIUM_URL: bridge.url, CONTEXTARIUM_TOKEN: bridge.token },
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let settled = false;
        let stdoutBuf = '';
        let stderrBuf = '';
        const watchRecord = {
          child,
          pr: null,
          repo: null,
          intervalSec: parsedInterval,
          target: parsed.argv.join(' '),
          stop() {
            try { child.kill(); } catch {}
          },
        };
        activePrWatch = watchRecord;

        const startupTimer = setTimeout(() => {
          if (settled) return;
          settled = true;
          stopActivePrWatch();
          reject(new Error('Timed out waiting for initial PR sync'));
        }, 30_000);

        child.stdout.setEncoding('utf8');
        child.stdout.on('data', chunk => {
          stdoutBuf += chunk;
          const lines = stdoutBuf.split(/\r?\n/);
          stdoutBuf = lines.pop() ?? '';
          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue;
            try {
              const info = JSON.parse(trimmedLine);
              watchRecord.pr = info.pr ?? watchRecord.pr;
              watchRecord.repo = info.repo ?? watchRecord.repo;
              if (!settled) {
                settled = true;
                clearTimeout(startupTimer);
                resolve({ watching: true, pr: watchRecord.pr, repo: watchRecord.repo, intervalSec: parsedInterval });
              } else {
                onUpdate?.(info);
              }
            } catch {}
          }
        });

        child.stderr.setEncoding('utf8');
        child.stderr.on('data', chunk => {
          stderrBuf = (stderrBuf + chunk).slice(-1200);
        });

        child.on('error', err => {
          clearTimeout(startupTimer);
          if (activePrWatch === watchRecord) {
            activePrWatch = null;
            releasePrAutoBridge();
          }
          if (!settled) {
            settled = true;
            reject(err);
          } else {
            onExit?.({ error: err.message });
          }
        });

        child.on('exit', code => {
          clearTimeout(startupTimer);
          if (activePrWatch === watchRecord) {
            activePrWatch = null;
            releasePrAutoBridge();
          }
          if (!settled) {
            settled = true;
            reject(new Error(stderrBuf.trim() || `PR watcher exited with code ${code ?? 1}`));
          } else {
            onExit?.({ code });
          }
        });
      });
    },

    stopPrWatch() {
      return { stopped: stopActivePrWatch() };
    },

    prWatchStatus() {
      if (!activePrWatch) return { watching: false, pr: null, repo: null, intervalSec: null };
      return {
        watching: true,
        pr: activePrWatch.pr,
        repo: activePrWatch.repo,
        intervalSec: activePrWatch.intervalSec,
      };
    },

    listBoards() {
      return boardsApi.listBoards({ boardsDir });
    },

    async saveBoard(name) {
      await ensureStarted();
      const meta = boardsApi.saveBoard(name, workspace.export(), { boardsDir });
      activity = { text: `Saved board "${meta.title}"`, kind: 'notice' };
      server?.broadcastStatus(activity);
      return meta;
    },

    async loadBoard(name) {
      await ensureStarted();
      cancelComposition('Loaded board');
      stopActivePrWatch();
      server?.clearPrContext();
      const { meta, workspace: doc } = boardsApi.loadBoard(name, { boardsDir });
      const imported = workspace.import(doc, workspace.ticket());
      if (imported.status !== 'committed') throw new Error(`Failed to load board "${meta.name}"`);
      activity = { text: `Loaded board "${meta.title}"`, kind: 'notice' };
      server?.broadcastStatus(activity);
      return { ...meta, panels: listPanels() };
    },

    deleteBoard(name) {
      return boardsApi.deleteBoard(name, { boardsDir });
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
      cancelComposition('Session disposed');
      stopActivePrWatch();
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
