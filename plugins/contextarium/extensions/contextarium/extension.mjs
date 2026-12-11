
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, defineWorkflow, joinSession } from '@github/copilot-sdk/extension';
import { matchingFastModels } from '../../../../runtime/background-model.mjs';
import { deleteBoard, listBoards, loadBoard, saveBoard } from '../../../../runtime/boards.mjs';
import { captureCanvasView } from '../../../../runtime/capture.mjs';
import { Coordinator } from '../../../../runtime/coordinator.mjs';
import { observeForeground } from '../../../../runtime/foreground.mjs';
import { collectRuntimeMetrics, startWorkspaceServer } from '../../../../runtime/server.mjs';
import { createUsageTracker } from '../../../../runtime/usage.mjs';
import { Workspace } from '../../../../runtime/workspace.mjs';

const load = path => readFile(new URL(path, import.meta.url), 'utf8');
const pluginVersion = JSON.parse(await load('../../../../plugin.json')).version ?? 'unknown';
const pushScript = fileURLToPath(new URL('../../../../runtime/push.mjs', import.meta.url));
const guide = (await load('../../../../runtime/AUTHORING.md'))
  .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();

const schema = {
  type: 'object',
  required: ['upsert', 'remove', 'focusId', 'beats', 'links', 'followUp'],
  additionalProperties: false,
  properties: {
    upsert: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'title', 'x', 'y', 'width', 'height', 'scale', 'opacity', 'z', 'parent', 'html', 'css', 'js'],
        properties: {
          ...Object.fromEntries(['id', 'title', 'html', 'css', 'js'].map(key => [key, { type: 'string' }])),
          ...Object.fromEntries(['x', 'y', 'width', 'height', 'scale', 'opacity'].map(key => [key, { type: 'number' }])),
          z: { type: 'integer' },
          parent: { type: ['string', 'null'] },
        },
      },
    },
    remove: { type: 'array', items: { type: 'string' } },
    focusId: { type: ['string', 'null'] },
    beats: {
      type: ['array', 'null'],
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'caption', 'narration', 'reveal', 'focusSelector', 'region'],
        properties: {
          id: { type: ['string', 'null'] },
          caption: { type: 'string' },
          narration: { type: ['string', 'null'] },
          reveal: { type: ['integer', 'null'] },
          focusSelector: { type: ['string', 'null'] },
          region: {
            type: ['object', 'null'],
            additionalProperties: false,
            required: ['x', 'y', 'width', 'height'],
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
            },
          },
        },
      },
    },
    links: {
      type: ['array', 'null'],
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['from', 'to', 'label'],
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          label: { type: ['string', 'null'] },
        },
      },
    },
    followUp: { type: ['string', 'null'] },
  },
};

const directorSchema = {
  type: 'object',
  required: ['storyContract', 'panels', 'remove', 'focusId', 'beats', 'links'],
  additionalProperties: false,
  properties: {
    storyContract: { type: 'string' },
    panels: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'title', 'x', 'y', 'width', 'height', 'scale', 'opacity', 'z', 'parent', 'brief'],
        properties: {
          ...Object.fromEntries(['id', 'title', 'brief'].map(key => [key, { type: 'string' }])),
          ...Object.fromEntries(['x', 'y', 'width', 'height', 'scale', 'opacity'].map(key => [key, { type: 'number' }])),
          z: { type: 'integer' },
          parent: { type: ['string', 'null'] },
        },
      },
    },
    remove: { type: 'array', items: { type: 'string' } },
    focusId: { type: ['string', 'null'] },
    beats: schema.properties.beats,
    links: schema.properties.links,
  },
};

const panelSchema = {
  type: 'object',
  required: ['html', 'css', 'js'],
  additionalProperties: false,
  properties: {
    html: { type: 'string' },
    css: { type: 'string' },
    js: { type: 'string' },
  },
};

const workflow = defineWorkflow({
  meta: {
    name: 'contextarium-compose',
    description: 'Curate the Contextarium workspace in the background.',
    phases: [{ title: 'Compose the workspace' }],
    limits: { timeoutSeconds: 330, maxTotalSubagents: 8 },
  },
  async run(ctx) {
    const { agentOptions, composeMode, directorOptions, workerOptions, ...input } = ctx.args;
    if (composeMode === 'parallel') {
      ctx.phase('Plan spatial layout');
      const directorOpts = directorOptions ?? {};
      const directorPrompt = guide +
        '\n\nYou are the Smart Art Director. Plan a concise spatial layout (140-240px open terrain between panels, multiscale `scale` + `parent` where helpful, `beats` always starting with panel #1, `links`, a compact `storyContract` locking the exact concrete example entities, shared `data-ct-stepper` group, and 1-line step/turn progression so parallel panels tell the exact same story, and a focused `brief` for each panel). Do NOT author panel HTML/CSS/JS yet.\n\nCurrent session input (JSON):\n' +
        JSON.stringify(input);
      const plan = await ctx.agent(directorPrompt, {
        schema: directorSchema,
        timeoutSeconds: 180,
        ...(directorOpts.model == null ? {} : { model: directorOpts.model }),
        ...(directorOpts.reasoningEffort == null ? {} : { reasoningEffort: directorOpts.reasoningEffort }),
        ...(directorOpts.contextTier == null ? {} : { contextTier: directorOpts.contextTier }),
      });
      const planned = Array.isArray(plan?.panels) ? plan.panels.slice(0, 6) : [];
      if (!planned.length) {
        return {
          upsert: [],
          remove: plan?.remove ?? [],
          focusId: plan?.focusId ?? null,
          beats: plan?.beats ?? null,
          links: plan?.links ?? null,
          followUp: null,
        };
      }
      ctx.phase('Author panels in parallel');
      const wOpts = workerOptions ?? {};
      const authored = await Promise.all(planned.map(panel => {
        const panelPrompt = guide +
          '\n\nAuthor ONLY the HTML, plain local CSS (no @scope), and plain top-level JS for this single Contextarium panel. Follow `storyContract` verbatim so linked panels share the exact same entities, labels, and step progression. Use consistent `.ct-plate` vs `.ct-panel` framing, `.ct-btn`, `.ct-meta`, `.ct-tag`, `.ct-pulse`, `.ct-signal-flow`, `.ct-draw`, and lean incremental `data-ct-stepper` (`data-step-min` / compact step cards rather than duplicating full SVG trees).\n\nPanel assignment (JSON):\n' +
          JSON.stringify({ storyContract: plan?.storyContract ?? '', panel, layout: planned.map(({ id, title, x, y, width, height, scale, parent }) => ({ id, title, x, y, width, height, scale, parent })), request: input.request });
        return ctx.agent(panelPrompt, {
          schema: panelSchema,
          timeoutSeconds: 180,
          ...(wOpts.model == null ? {} : { model: wOpts.model }),
          ...(wOpts.reasoningEffort == null ? {} : { reasoningEffort: wOpts.reasoningEffort }),
          ...(wOpts.contextTier == null ? {} : { contextTier: wOpts.contextTier }),
        });
      }));
      const upsert = planned.map((panel, index) => {
        const { brief, ...geom } = panel;
        const body = authored[index] ?? {};
        return {
          ...geom,
          html: typeof body.html === 'string' ? body.html : '',
          css: typeof body.css === 'string' ? body.css : '',
          js: typeof body.js === 'string' ? body.js : '',
        };
      });
      return {
        upsert,
        remove: plan?.remove ?? [],
        focusId: plan?.focusId ?? null,
        beats: plan?.beats ?? null,
        links: plan?.links ?? null,
        followUp: null,
      };
    }
    ctx.phase('Compose the workspace');
    const { model, reasoningEffort, contextTier } = agentOptions ?? {};
    return ctx.agent(guide + '\n\nCurrent session input (JSON):\n' + JSON.stringify(input), {
      schema, timeoutSeconds: 300,
      ...(model == null ? {} : { model }),
      ...(reasoningEffort == null ? {} : { reasoningEffort }),
      ...(contextTier == null ? {} : { contextTier }),
    });
  },
});

let session;
let activeSessionId;
let workspace;
let coordinator;
let usageTracker;
let observer;
let unsubscribe;
let server;
let startingServer;
let presentation;
let activity = { text: 'Automatic composition paused', kind: 'idle' };
let lastWorkflow = null;
let lastWorkflowFailure = null;
let recentWorkflows = [];
const fastDefault = Object.freeze({ mode: 'fast' });
const hybridDefault = Object.freeze({ mode: 'hybrid' });
let backgroundAgent = null;
let cachedFastAgent = null;
let cachedCatalogEmpty = false;
let catalogLoaded = false;
let warmingFastAgent = null;
let shutDown = false;
let activated = false;
let captureQueue = Promise.resolve();
const enqueueCapture = task => {
  const run = captureQueue.then(task, task);
  captureQueue = run.then(() => {}, () => {});
  return run;
};
const bridgeRegistryPath = () => process.env.CONTEXTARIUM_BRIDGE_REGISTRY || join(process.env.CONTEXTARIUM_HOME || join(homedir(), '.contextarium'), 'active-bridge.json');

function setStatus(text, kind = 'notice', detail = null) {
  activity = detail ? { text, kind, detail } : { text, kind };
  server?.broadcastStatus(activity);
}

function recordPublicationError(message, timing) {
  if (lastWorkflow && lastWorkflow.timing === timing) {
    lastWorkflow.status = 'error';
    lastWorkflow.error = message;
    lastWorkflowFailure = lastWorkflow;
  } else {
    const diagnostic = {
      runId: null, attempt: null, status: 'error', hostStatus: null,
      elapsedMs: null, admissionMs: null, timing, agentOptions: {}, fallback: null,
      error: message, reason: null, failure: null, agents: null,
    };
    lastWorkflow = diagnostic;
    lastWorkflowFailure = diagnostic;
  }
}

const errorMessage = error => error instanceof Error ? error.message : String(error);

function workflowError({ status, error, reason, failure }) {
  if (error || reason || failure?.reason) return error || reason || failure.reason;
  if (failure?.type === 'workflow_limit_reached') {
    return 'Workflow reached its ' + failure.kind + ' limit (' + failure.value + ')';
  }
  return 'Workflow ' + status + (failure?.type ? ' (' + failure.type + ')' : '');
}

async function modelCatalog() {
  const { list, modelPriceCategories } = await session.rpc.model.list({});
  const models = list.filter(model => typeof model?.id === 'string').map(model => ({
    id: model.id, name: model.name ?? model.id,
    supportedReasoningEfforts: model.supportedReasoningEfforts ?? [],
    supportedContextTiers: model.supportedContextTiers ?? ['default', ...(
      model.billing?.tokenPrices?.longContext ? ['long_context'] : [])],
  }));
  cachedFastAgent = matchingFastModels(models)[0]?.settings ?? null;
  cachedCatalogEmpty = models.length === 0;
  catalogLoaded = true;
  return {
    models,
    priceCategories: modelPriceCategories ?? [],
  };
}

function warmFastModel() {
  if (catalogLoaded || warmingFastAgent || backgroundAgent !== null || shutDown) return;
  warmingFastAgent = modelCatalog().catch(() => {}).finally(() => { warmingFastAgent = null; });
}

async function configureBackgroundAgent({ model = undefined, reasoningEffort = undefined, contextTier = undefined, mode = undefined } = {}) {
  if (mode !== undefined) {
    if (!['fast', 'hybrid'].includes(mode) || model !== undefined || reasoningEffort !== undefined || contextTier !== undefined) {
      throw new Error('Supply only mode "fast" or "hybrid" to configure automatic model selection');
    }
    backgroundAgent = mode === 'hybrid' ? { mode: 'hybrid' } : null;
    cachedFastAgent = null;
    catalogLoaded = false;
    return { backgroundAgent: mode === 'hybrid' ? hybridDefault : fastDefault };
  }
  if (model !== null && (typeof model !== 'string' || !model)) throw new Error('Supply a model ID or null to inherit');
  if (reasoningEffort != null && (typeof reasoningEffort !== 'string' || !reasoningEffort)) {
    throw new Error('Supply a reasoning effort or null');
  }
  if (contextTier != null && !['default', 'long_context'].includes(contextTier)) throw new Error('Invalid context tier');
  if (model) {
    const { models } = await modelCatalog();
    const available = models.find(entry => entry.id === model);
    if (!available) throw new Error('Background model is not selectable in this session: ' + model);
    if (reasoningEffort && available.supportedReasoningEfforts.length && !available.supportedReasoningEfforts.includes(reasoningEffort)) {
      throw new Error('Background model does not advertise reasoning effort ' + reasoningEffort + ': ' + model);
    }
    if (contextTier && !available.supportedContextTiers.includes(contextTier)) {
      throw new Error('Background model does not advertise context tier ' + contextTier + ': ' + model);
    }
  }
  backgroundAgent = {
    ...(model == null ? {} : { model }),
    ...(reasoningEffort == null ? {} : { reasoningEffort }),
    ...(contextTier == null ? {} : { contextTier }),
  };
  cachedFastAgent = null;
  catalogLoaded = false;
  return { backgroundAgent };
}

async function collectRunDetail(diagnostic, cancellation) {
  if (cancellation) {
    const { result, error } = await cancellation;
    diagnostic.cancelError = error ?? null;
    diagnostic.hostStatus = result?.status ?? diagnostic.hostStatus;
    diagnostic.reason ??= result?.reason ?? null;
  }
  try {
    const detail = await session.workflow.getRunDetail(diagnostic.runId);
    diagnostic.hostStatus = detail.status ?? diagnostic.hostStatus;
    diagnostic.activeMs = detail.consumed?.activeMs ?? null;
    diagnostic.consumedNanoAiu = detail.consumed?.nanoAiu ?? null;
    diagnostic.approvedTimeoutSeconds = detail.approved?.timeoutSeconds ?? null;
    diagnostic.hostTimes = { createdAt: detail.createdAt ?? null, startedAt: detail.startedAt ?? null, completedAt: detail.completedAt ?? null };
    diagnostic.failure ??= detail.terminal?.failure ?? null;
    diagnostic.error ??= detail.terminal?.error ?? null;
    diagnostic.reason ??= detail.terminal?.reason ?? null;
    diagnostic.agents = detail.agents?.map(({ model, activeMs, consumedNanoAiu }) => ({
      model: model?.resolved ?? model?.requested ?? null, activeMs, consumedNanoAiu: consumedNanoAiu ?? null,
    })) ?? null;
    diagnostic.agentDetails = detail.agents?.map(({ model, reasoningEffort, context, startedAt, completedAt, activeMs, consumedNanoAiu }) => {
      const requestedModel = model?.requested ?? diagnostic.agentOptions.model ?? null;
      const resolvedModel = model?.resolved ?? null;
      return {
        requestedModel, resolvedModel, modelMatch: requestedModel && resolvedModel ? requestedModel === resolvedModel : null,
        requestedReasoningEffort: reasoningEffort?.requested ?? diagnostic.agentOptions.reasoningEffort ?? null,
        resolvedReasoningEffort: reasoningEffort?.resolved ?? null,
        requestedContextTier: context?.requestedTier ?? diagnostic.agentOptions.contextTier ?? null,
        resolvedContextTier: context?.resolvedTier ?? null,
        startedAt: startedAt ?? null, completedAt: completedAt ?? null, activeMs: activeMs ?? null,
        consumedNanoAiu: consumedNanoAiu ?? null,
      };
    }) ?? null;
    if (diagnostic.runId) {
      usageTracker?.recordRunDetail(diagnostic.runId, {
        activeMs: diagnostic.activeMs,
        consumedNanoAiu: diagnostic.consumedNanoAiu,
        agents: diagnostic.agents,
      });
    }
  } catch (error) {
    diagnostic.detailError = errorMessage(error);
  }
}

async function compose(input, signal, timing) {
  let agentOptions = backgroundAgent;
  let fallback = null;
  const compact = {
    ...input,
    workspace: {
      generation: input.workspace.generation,
      revision: input.workspace.revision,
      beats: input.workspace.beats ?? [],
      links: input.workspace.links ?? [],
      compositions: input.workspace.compositions.map(({ html, css, js, ...item }, index) => {
        const fields = { html, css, js };
        const include = item.id === input.presentation?.selection ? 10_000 : index < 5 ? 2_000 : 0;
        return { ...item, source: Object.fromEntries(Object.entries(fields).map(([key, value]) =>
          [key, { preview: value.slice(0, include), truncated: value.length > include }])) };
      }),
    },
  };
  const started = performance.now();
  let admissionMs = null;
  let run;
  let result;
  let failureMessage;
  let cancellation;
  const cancel = () => {
    cancellation ??= session.workflow.cancel(run.runId)
      .then(result => ({ result }), error => ({ error: errorMessage(error) }));
  };
  try {
    signal.throwIfAborted();
    const budgetGate = usageTracker?.checkBudget();
    if (budgetGate && !budgetGate.allowed) {
      setStatus('Usage budget reached', 'error', budgetGate.reason);
      throw new Error(`Contextarium session usage budget reached (${budgetGate.reason}). Call set_usage_budget to raise or clear the cap.`);
    }
    const useParallel = input?.request?.strategy === 'parallel' || (input?.request?.strategy !== 'single' && backgroundAgent?.mode === 'hybrid');
    if (agentOptions === null || useParallel) {
      if (warmingFastAgent) await warmingFastAgent;
      signal.throwIfAborted();
      if (!catalogLoaded) {
        await modelCatalog();
        signal.throwIfAborted();
      }
      if (useParallel) {
        const workerOptions = cachedFastAgent ?? {};
        const directorOptions = (backgroundAgent && !backgroundAgent.mode) ? backgroundAgent : {};
        agentOptions = workerOptions;
        if (!cachedFastAgent) {
          fallback = cachedCatalogEmpty ? 'empty-model-catalog' : 'no-fast-candidate';
        }
        const admitting = performance.now();
        run = await session.workflow.start(workflow, {
          args: { ...compact, composeMode: 'parallel', directorOptions, workerOptions },
          notifyOnComplete: false,
          logPhaseNames: false,
        });
        admissionMs = Math.round(performance.now() - admitting);
      } else if (cachedFastAgent) {
        agentOptions = cachedFastAgent;
      } else {
        agentOptions = {};
        fallback = cachedCatalogEmpty ? 'empty-model-catalog' : 'no-fast-candidate';
      }
    }
    if (!run) {
      const admitting = performance.now();
      run = await session.workflow.start(workflow, { args: { ...compact, agentOptions }, notifyOnComplete: false, logPhaseNames: false });
      admissionMs = Math.round(performance.now() - admitting);
    }
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    signal.throwIfAborted();
    result = await session.workflow.waitForRun(run.runId, { signal });
    signal.throwIfAborted();
    if (result.status !== 'completed') throw new Error(workflowError(result));
    return result.result;
  } catch (error) {
    if (run && !result) cancel();
    failureMessage = errorMessage(error);
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
    const diagnostic = {
      runId: run?.runId ?? null,
      attempt: result?.attempt ?? run?.attempt ?? null,
      stage: input?.request?.stage ?? null,
      requestKind: input?.request?.kind ?? null,
      status: signal.aborted ? 'cancelled' : result?.status ?? 'error',
      hostStatus: result?.status ?? null,
      elapsedMs: Math.round(performance.now() - started),
      admissionMs, timing, agentOptions: agentOptions ?? {}, fallback,
      error: result?.error ?? (signal.aborted ? null : failureMessage ?? null),
      reason: result?.reason ?? (signal.aborted ? errorMessage(signal.reason) : null),
      failure: result?.failure ?? null,
      agents: null,
    };
    lastWorkflow = diagnostic;
    recentWorkflows.push(diagnostic);
    if (recentWorkflows.length > 5) recentWorkflows.shift();
    if (failureMessage && !signal.aborted) lastWorkflowFailure = diagnostic;
    if (diagnostic.runId) {
      usageTracker?.recordRun({
        runId: diagnostic.runId,
        model: null,
        status: diagnostic.status,
        activeMs: diagnostic.elapsedMs,
      });
    }
    // Diagnostic RPCs must never hold up publication or the next request.
    if (run) void collectRunDetail(diagnostic, cancellation);
  }
}

const emptyInput = { type: 'object', properties: {}, additionalProperties: false };
const displayName = 'Contextarium';
const canvas = createCanvas({
  id: 'contextarium-experiment',
  displayName,
  description: 'A living spatial workspace for this Copilot session. Check inspect_workspace (canvasOpen / openInstanceIds) before opening, and always reuse openInstanceIds[0] or the fixed instanceId "contextarium" so Copilot focuses the existing tab instead of opening duplicates.',
  actions: [
    {
      name: 'inspect_workspace',
      description: 'Read canvasOpen, openInstanceIds, recommendedInstanceId, current workspace, authoring guidance, presentation context, savedBoards, and recent workflow diagnostics.',
      inputSchema: emptyInput,
      handler: async () => {
        const openInstanceIds = [...openCounts.keys()];
        return {
          version: pluginVersion,
          canvasOpen: openInstanceIds.length > 0,
          openInstanceIds,
          recommendedInstanceId: openInstanceIds[0] ?? 'contextarium',
          workspace: workspace?.snapshot() ?? null, presentation: presentation ?? null,
          diagnostics: server?.diagnostics() ?? [],
          ...(server?.prContext() ? { prContext: server.prContext() } : {}),
          guide, status: activity.text,
          automaticMode: coordinator?.mode ?? 'off', externalBridge: server?.bridgeStatus() ?? { enabled: false, url: null },
          savedBoards: listBoards().map(({ name, title, savedAt, panelCount, beatCount }) => ({ name, title, savedAt, panelCount, beatCount })),
          backgroundAgent: backgroundAgent ?? fastDefault,
          lastUsage: lastWorkflow?.agents ?? null, lastWorkflow, lastWorkflowFailure, recentWorkflows,
          lifecycleLog,
          sessionUsage: usageTracker?.snapshot() ?? null,
          runtimeMetrics: collectRuntimeMetrics({ server, registryPath: bridgeRegistryPath() }),
        };
      },
    },
    {
      name: 'set_usage_budget',
      description: 'Read or configure an opt-in session usage budget for Contextarium background AI runs (unlimited by default; pass 0 or null to clear a limit). Zero-AI tools like /cx-pr, /cx-bridge, control_canvas, and manage_boards are never blocked.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          maxRuns: { type: ['integer', 'null'] },
          maxNanoAiu: { type: ['number', 'null'] },
          resetUsage: { type: 'boolean' },
        },
      },
      handler: ({ input }) => {
        if (!usageTracker) usageTracker = createUsageTracker();
        return usageTracker.setBudget(input ?? {});
      },
    },
    {
      name: 'list_background_models',
      description: 'Read model IDs and options available to this Copilot session without starting a composition.',
      inputSchema: emptyInput,
      handler: modelCatalog,
    },
    {
      name: 'set_background_model',
      description: 'Set a canvas-only model override, explicitly inherit Copilot routing with model null, restore automatic fast selection with mode fast, or enable Art Director -> parallel fast workers with mode hybrid. Only use on explicit user request.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          model: { type: ['string', 'null'] }, reasoningEffort: { type: ['string', 'null'] },
          contextTier: { enum: ['default', 'long_context', null] }, mode: { enum: ['fast', 'hybrid'] },
        },
      },
      handler: ({ input }) => configureBackgroundAgent(input),
    },
    {
      name: 'request_visualization',
      description: 'Only on an explicit user visualization request, queue a Contextarium background composition.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['intent'],
        properties: {
          intent: { type: 'string' },
          context: { type: 'string' },
          strategy: { enum: ['auto', 'single', 'parallel'] },
        },
      },
      handler: async ({ input }) => {
        const { intent, context, strategy } = input ?? {};
        if (typeof intent !== 'string' || !intent.trim()) throw new Error('Provide a visualization intent');
        activated = true;
        observer?.markHandled();
        coordinator.request(
          intent.trim().slice(0, 4_000),
          typeof context === 'string' ? context.slice(0, 7_000) : '',
          ...(strategy ? [{ strategy }] : []),
        );
        return { status: 'queued' };
      },
    },
    {
      name: 'control_canvas',
      description: 'Immediately control the open Contextarium canvas without starting a background model run: focus a composition or overview, play/pause/step Story Beats, or clear the workspace.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['action'],
        properties: {
          action: { enum: ['focus', 'overview', 'play', 'pause', 'step', 'clear'] },
          targetId: { type: ['string', 'null'] },
          beatIndex: { type: ['integer', 'null'] },
        },
      },
      handler: async ({ input }) => {
        const { action, targetId, beatIndex } = input ?? {};
        if (!['focus', 'overview', 'play', 'pause', 'step', 'clear'].includes(action)) {
          throw new Error('Provide a valid canvas control action');
        }
        if (action !== 'clear' && (!server || !server.hasOpenViews())) {
          throw new Error('Open the Contextarium canvas before controlling it');
        }
        activated = true;
        const snapshot = workspace.snapshot();
        if (action === 'overview') {
          server.broadcastControl({ action: 'focus', id: null });
          return { status: 'overview' };
        }
        if (action === 'focus') {
          const query = typeof targetId === 'string' ? targetId.trim() : '';
          if (!query) throw new Error('Provide a targetId or title to focus');
          const lower = query.toLowerCase();
          const match = snapshot.compositions.find(item => item.id === query)
            ?? snapshot.compositions.find(item => item.title.toLowerCase() === lower)
            ?? snapshot.compositions.find(item => item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower));
          if (!match) throw new Error('No matching composition found for: ' + query);
          server.broadcastControl({ action: 'focus', id: match.id });
          return { status: 'focused', id: match.id, title: match.title };
        }
        if (action === 'play') {
          const beats = snapshot.beats ?? [];
          if (!beats.length) return { status: 'no-beats', message: 'This workspace has no Story Beats yet.' };
          const index = Number.isInteger(beatIndex) ? Math.max(0, Math.min(beats.length - 1, beatIndex)) : null;
          server.broadcastControl({ action: 'play', beatIndex: index });
          return { status: 'playing', beats: beats.length };
        }
        if (action === 'pause') {
          server.broadcastControl({ action: 'pause' });
          return { status: 'paused' };
        }
        if (action === 'step') {
          const beats = snapshot.beats ?? [];
          if (!beats.length) return { status: 'no-beats', message: 'This workspace has no Story Beats yet.' };
          if (!Number.isInteger(beatIndex) || beatIndex < 0 || beatIndex >= beats.length) {
            throw new Error('beatIndex must be between 0 and ' + (beats.length - 1));
          }
          server.broadcastControl({ action: 'step', beatIndex });
          return { status: 'stepped', beatIndex, beat: beats[beatIndex] };
        }
        coordinator.reset('Workspace cleared');
        workspace.import({ format: 'contextarium-workspace', version: 1, compositions: [] }, workspace.ticket());
        setStatus('Workspace cleared', 'notice');
        return { status: 'cleared' };
      },
    },
    {
      name: 'capture_canvas',
      description: 'Capture a bounded PNG or JPEG screenshot of the current Contextarium overview or a named composition via headless Chromium/Edge so you can verify contrast, framing, and zoom readability.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          targetId: { type: ['string', 'null'] },
          width: { type: 'integer', minimum: 320, maximum: 1280 },
          height: { type: 'integer', minimum: 320, maximum: 900 },
          format: { enum: ['png', 'jpeg'] },
        },
      },
      handler: async ({ input }) => {
        if (!server) throw new Error('Open the Contextarium canvas before capturing a screenshot');
        const { targetId, width = 960, height = 600, format = 'png' } = input ?? {};
        if (!['png', 'jpeg'].includes(format)) throw new Error('format must be "png" or "jpeg"');
        const snapshot = workspace.snapshot();
        let resolvedTarget = null;
        if (targetId != null && String(targetId).trim()) {
          const query = String(targetId).trim();
          const lower = query.toLowerCase();
          resolvedTarget = snapshot.compositions.find(item => item.id === query)
            ?? snapshot.compositions.find(item => item.title.toLowerCase() === lower)
            ?? snapshot.compositions.find(item => item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower));
          if (!resolvedTarget) throw new Error('No matching composition found for: ' + query);
        }
        return enqueueCapture(async () => {
          const captureInstanceId = 'capture-' + randomUUID();
          const captureUrl = server.open(captureInstanceId);
          try {
            const shot = await captureCanvasView({
              url: captureUrl,
              targetId: resolvedTarget?.id ?? null,
              expectedCount: snapshot.compositions.length,
              width,
              height,
              format,
            });
            return {
              ...shot,
              targetTitle: resolvedTarget?.title ?? null,
              diagnostics: server.diagnostics(),
            };
          } finally {
            server?.closeView(captureInstanceId);
          }
        });
      },
    },
    {
      name: 'manage_boards',
      description: 'List, save, load, or delete named Contextarium workspace boards stored locally under ~/.contextarium/boards/ without starting a background model run.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['action'],
        properties: {
          action: { enum: ['list', 'save', 'load', 'delete'] },
          name: { type: ['string', 'null'] },
        },
      },
      handler: async ({ input }) => {
        const { action, name } = input ?? {};
        if (action === 'list') return { boards: listBoards() };
        if (action === 'save') {
          const meta = saveBoard(name, workspace.export());
          setStatus(`Saved board "${meta.title}"`, 'notice');
          return { status: 'saved', board: meta };
        }
        if (action === 'load') {
          const { meta, workspace: doc } = loadBoard(name);
          coordinator.reset(`Loaded board "${meta.title}"`);
          server?.clearPrContext();
          const imported = workspace.import(doc, workspace.ticket());
          if (imported.status !== 'committed') throw new Error(`Failed to load board "${meta.name}"`);
          activated = true;
          setStatus(`Loaded board "${meta.title}"`, 'notice');
          return { status: 'loaded', board: meta };
        }
        if (action === 'delete') {
          return deleteBoard(name);
        }
        throw new Error('Provide a valid manage_boards action: list, save, load, or delete');
      },
    },
    {
      name: 'configure_external_bridge',
      description: 'Enable or disable the opt-in local loopback (/api) push bridge so trusted local scripts, git hooks, test runners, or other agents can update this Contextarium workspace.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: { enabled: { type: 'boolean' } },
      },
      handler: async ({ input }) => {
        const { enabled } = input ?? {};
        if (enabled === undefined) return server?.bridgeStatus() ?? { enabled: false, url: null };
        if (typeof enabled !== 'boolean') throw new Error('Provide a boolean enabled value');
        if (!server) throw new Error('Open the Contextarium canvas before enabling the external bridge');
        const result = server.configureBridge(enabled);
        return result.enabled
          ? { enabled: true, url: result.url, registryPath: bridgeRegistryPath(), pushScript, nodeExecutable: process.execPath }
          : { enabled: false, url: null };
      },
    },
    {
      name: 'set_automatic_composition',
      description: 'Configure background composition mode ("off", "smart" for artifact-triggered turns, or "always" for every turn; boolean enabled is also accepted). Only use on explicit user request.',
      inputSchema: {
        type: 'object', additionalProperties: false,
        properties: {
          enabled: { type: 'boolean' },
          mode: { enum: ['off', 'smart', 'always'] },
        },
      },
      handler: async ({ input }) => {
        const { enabled, mode } = input ?? {};
        if (mode !== undefined) {
          if (!['off', 'smart', 'always'].includes(mode)) throw new Error('Provide mode "off", "smart", or "always"');
          if (mode !== 'off') activated = true;
          const automatic = coordinator.configure(mode);
          return { automatic, mode: coordinator.mode };
        }
        if (typeof enabled !== 'boolean') throw new Error('Provide a boolean enabled value or mode ("off", "smart", "always")');
        if (enabled) activated = true;
        const automatic = coordinator.configure(enabled);
        return { automatic };
      },
    },
  ],
  open: async ({ sessionId, instanceId }) => {
    const canRotate = shutDown || awaitingClearReopen || activated ||
      (session.sessionId && sessionId === session.sessionId && sessionId !== activeSessionId);
    recordLifecycle('open', { sameSession: sessionId === activeSessionId, canRotate });
    try {
      if (typeof sessionId !== 'string' || !sessionId || closedSessionIds.has(sessionId) ||
          (sessionId !== activeSessionId && !canRotate)) {
        throw new Error('Canvas session is inactive');
      }
      if (shutDown || sessionId !== activeSessionId) {
        const previousSessionId = activeSessionId;
        if (!shutDown) closeSession();
        if (previousSessionId && previousSessionId !== sessionId) closedSessionIds.add(previousSessionId);
        startSession(sessionId);
      }
      awaitingClearReopen = false;
      const openEpoch = sessionEpoch;
      startingServer ??= startWorkspaceServer({
        workspace, activity: () => activity,
        host: 'copilot-app',
        workspacePath: process.cwd(),
        loadExample: async () => JSON.parse(await load('../../../../docs/examples/about-contextarium.json')),
        bridgeRegistryPath: bridgeRegistryPath(),
        onImport: () => { coordinator.reset(); setStatus('Workspace imported'); },
        onPresentation: value => { presentation = value; },
        onExternalCommit: () => { activity = { text: 'Workspace updated', kind: 'notice' }; },
        onExternalStatus: value => { activity = value; },
        onExternalControl: ({ action }) => { if (action === 'clear') coordinator.reset('Workspace cleared'); },
        onCompose: ({ intent, context, strategy }) => {
          activated = true;
          observer?.markHandled();
          coordinator.request(intent, context, { strategy });
          return { status: 'queued' };
        },
        onViewConnect: connectedInstanceId => {
          unclosedBeforeReset.delete(connectedInstanceId);
          recordLifecycle('sse-connect');
        },
        onHttpRequest: info => {
          if (info.status >= 400 || info.route === '/' || info.route === 'events') recordLifecycle('http', info);
        },
      }).catch(error => { startingServer = undefined; throw error; });
      const started = await startingServer;
      if (shutDown || openEpoch !== sessionEpoch) {
        started.close();
        if (startingServer) startingServer = undefined;
        throw new Error('Canvas session closed');
      }
      server = started;
      activated = true;
      warmFastModel();
      openCounts.set(instanceId, (openCounts.get(instanceId) ?? 0) + 1);
      const url = server.open(instanceId);
      recordLifecycle('open-ok', { port: Number(new URL(url).port) });
      return { url, title: displayName };
    } catch (error) {
      recordLifecycle('open-error', { message: errorMessage(error) });
      throw error;
    }
  },
  onClose: async ({ sessionId = null, instanceId = null } = {}) => {
    recordLifecycle('onClose', { sameSession: !sessionId || sessionId === activeSessionId });
    if (sessionId && sessionId !== activeSessionId) return;
    const staleBeforeReset = unclosedBeforeReset.get(instanceId) ?? 0;
    if (staleBeforeReset > 0) {
      if (staleBeforeReset === 1) unclosedBeforeReset.delete(instanceId);
      else unclosedBeforeReset.set(instanceId, staleBeforeReset - 1);
      return;
    }
    const remaining = (openCounts.get(instanceId) ?? 0) - 1;
    if (remaining > 0) {
      openCounts.set(instanceId, remaining);
      return;
    }
    openCounts.delete(instanceId);
    server?.closeView(instanceId);
  },
});

let sessionEpoch = 0;
let awaitingClearReopen = false;
const openCounts = new Map();
const unclosedBeforeReset = new Map();
const closedSessionIds = new Set();
const lifecycleLog = [];

function recordLifecycle(event, detail = {}) {
  lifecycleLog.push({ at: new Date().toISOString(), event, shutDown, ...detail });
  if (lifecycleLog.length > 12) lifecycleLog.shift();
}

function resetWorkspaceForClear() {
  if (shutDown || !workspace) return;
  awaitingClearReopen = true;
  recordLifecycle('session.clear');
  coordinator?.reset('Workspace cleared');
  workspace.import({ format: 'contextarium-workspace', version: 1, compositions: [] }, workspace.ticket());
  setStatus('Automatic composition paused', 'idle');
}

function closeSession() {
  recordLifecycle('session.shutdown');
  shutDown = true;
  awaitingClearReopen = false;
  sessionEpoch++;
  for (const [id, count] of openCounts) {
    if (count > 0) unclosedBeforeReset.set(id, (unclosedBeforeReset.get(id) ?? 0) + count);
  }
  openCounts.clear();
  activated = false;
  presentation = undefined;
  cachedFastAgent = null;
  cachedCatalogEmpty = false;
  catalogLoaded = false;
  warmingFastAgent = null;
  unsubscribe?.();
  unsubscribe = undefined;
  observer?.close();
  observer = undefined;
  coordinator?.close();
  coordinator = undefined;
  const activeServer = server;
  server = undefined;
  startingServer = undefined;
  activeServer?.close();
  workspace?.close();
  workspace = undefined;
}

function startSession(sessionId) {
  shutDown = false;
  sessionEpoch++;
  activeSessionId = sessionId;
  activated = false;
  presentation = undefined;
  activity = { text: 'Automatic composition paused', kind: 'idle' };
  lastWorkflow = null;
  lastWorkflowFailure = null;
  recentWorkflows = [];
  workspace = new Workspace(sessionId);
  usageTracker = createUsageTracker();
  coordinator = new Coordinator({
    workspace, compose, presentation: () => presentation, onStatus: setStatus, onPublicationError: recordPublicationError,
  });
  observer = observeForeground(sessionId, turn => coordinator.observe(turn));
  unsubscribe?.();
  unsubscribe = session.on(event => {
    const eventSessionId = event.sessionId ?? event.data?.sessionId ?? null;
    if (event.type === 'session.shutdown') {
      if (!eventSessionId || eventSessionId === activeSessionId) closeSession();
    } else if (event.type === 'session.clear' || event.type === 'session.reset') {
      if (!eventSessionId || eventSessionId === activeSessionId) resetWorkspaceForClear();
    } else if (activated) {
      observer.handle(event);
    }
  });
}

session = await joinSession({ canvases: { definitions: [canvas] }, workflows: [workflow] });
startSession(session.sessionId);
process.once('exit', closeSession);
