
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import * as nodeModule from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { event, fixture } from './fixtures/copilot-sdk.mjs';

test('native adapter publishes workflow results, reports failures, and recovers without retrying', async () => {
  const regDir = await mkdtemp(join(tmpdir(), 'contextarium-native-reg-'));
  const regFile = join(regDir, 'active-bridge.json');
  process.env.CONTEXTARIUM_BRIDGE_REGISTRY = regFile;
  const fixtureUrl = new URL('./fixtures/copilot-sdk.mjs', import.meta.url).href;
  if (typeof nodeModule.registerHooks === 'function') {
    const hooks = nodeModule.registerHooks({
      resolve(specifier, context, next) {
        if (specifier === '@github/copilot-sdk/extension') {
          return { url: fixtureUrl, shortCircuit: true };
        }
        return next(specifier, context);
      },
    });
    try { await import('../plugins/contextarium/extensions/contextarium/extension.mjs'); }
    finally { hooks.deregister(); }
  } else {
    nodeModule.register(
      `data:text/javascript,${encodeURIComponent(
        `export async function resolve(specifier, context, nextResolve) {
          if (specifier === '@github/copilot-sdk/extension') {
            return { url: ${JSON.stringify(fixtureUrl)}, shortCircuit: true };
          }
          return nextResolve(specifier, context);
        }`,
      )}`,
    );
    await import('../plugins/contextarium/extensions/contextarium/extension.mjs');
  }

  const { canvas } = fixture;
  assert.equal(canvas.id, 'contextarium-experiment');
  assert.equal(canvas.displayName, 'Contextarium');
  const sessionId = 'native-sdk-fixture';
  const instanceId = 'native-canvas-instance';
  const invoke = (name, input) => canvas.actions.find(action => action.name === name).handler({
    sessionId, instanceId, extensionId: 'contextarium', canvasId: canvas.id, actionName: name, input,
  });
  const inspect = () => invoke('inspect_workspace', {});
  const eventually = async check => {
    for (let tries = 0; tries < 100; tries++) {
      const result = await check();
      if (result) return result;
      await delay(15);
    }
    throw new Error('Expected integration event did not arrive');
  };
  await assert.rejects(() => canvas.open({ sessionId: 'wrong', instanceId }), /inactive/);
  await assert.rejects(() => invoke('control_canvas', { action: 'overview' }), /Open the Contextarium canvas/);
  await assert.rejects(() => invoke('capture_canvas', {}), /Open the Contextarium canvas/);
  const { url, title } = await canvas.open({ sessionId, instanceId });
  assert.equal(title, 'Contextarium');
  const stream = await fetch(url + 'events');
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
  const events = [];
  const readEvents = (async () => {
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += value;
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop();
      for (const block of blocks) events.push(JSON.parse(block.slice(6)));
    }
  })();
  try {
    const initial = await invoke('inspect_workspace', {});
    assert.match(initial.version, /^\d+\.\d+\.\d+/);
    assert.equal(initial.canvasOpen, true);
    assert.deepEqual(initial.openInstanceIds, ['native-canvas-instance']);
    assert.equal(initial.recommendedInstanceId, 'native-canvas-instance');
    assert.deepEqual(initial.recentWorkflows, []);
    assert.equal(initial.workspace.revision, 0);
    assert.deepEqual(initial.workspace.compositions, []);
    assert.deepEqual(initial.diagnostics, []);
    assert.equal(initial.status, 'Automatic composition paused');
    assert.deepEqual(initial.backgroundAgent, { mode: 'fast' });
    const snapshot = await eventually(() => events.find(message => message.type === 'snapshot'));
    assert.deepEqual(snapshot.snapshot.compositions, []);
    await assert.rejects(() => invoke('request_visualization', {}), /Provide a visualization intent/);
    assert.deepEqual(await invoke('set_automatic_composition', { enabled: true }), { automatic: true });
    event('user.message', { interactionId: 'human', messageId: 'user', content: 'Focus on the estuary' });
    event('assistant.turn_start', { interactionId: 'human', turnId: 'turn', agentMode: 'interactive' });
    event('assistant.message', { interactionId: 'human', messageId: 'worker-message', content: 'Hidden worker output' }, { agentId: 'child' });
    event('assistant.message', { interactionId: 'human', messageId: 'root-message', content: 'Use a new composition', originatingMessageId: 'user' });
    event('assistant.turn_end', { turnId: 'turn' });
    const update = await eventually(() => events.find(message => message.type === 'delta'));
    assert.equal(update.revision, 1);
    assert.equal(update.upsert[0].id, 'result-1');
    const afterFirst = await inspect();
    assert.equal(afterFirst.recentWorkflows.length, 1);
    assert.equal(afterFirst.recentWorkflows[0].stage, 'seed');
    assert.equal(fixture.jobs[0].args.request.stage, 'seed');
    assert.deepEqual(fixture.jobs[0].args.conversation, [{ user: 'Focus on the estuary', assistant: 'Use a new composition' }]);
    assert.deepEqual(fixture.jobs[0].args.workspace.beats, []);
    assert.deepEqual(fixture.jobs[0].args.workspace.links, []);
    assert.match(fixture.jobs[0].prompt, /^# Author a Contextarium workspace/);
    assert.doesNotMatch(fixture.jobs[0].prompt, /# Report Contextarium feedback/);
    assert.deepEqual(events.filter(message => message.type === 'status' && message.kind === 'busy').map(message => message.text),
      ['Composition queued', 'Composing']);
    assert.equal(fixture.jobs[0].options.notifyOnComplete, false);
    assert.equal(Object.hasOwn(fixture.jobs[0].agent, 'tools'), false);
    assert.equal(fixture.workflow.meta.limits.timeoutSeconds, 330);
    assert.equal(fixture.jobs[0].agent.timeoutSeconds, 300);
    assert.equal(fixture.jobs[0].agent.model, 'mai-code-2-flash');
    assert.equal(fixture.jobs[0].agent.reasoningEffort, 'minimal');
    assert.deepEqual((await invoke('list_background_models', {})).models.map(model => model.id), ['mai-code-2-flash']);
    await assert.rejects(() => invoke('set_background_model', { model: 'unavailable' }), /not selectable/);
    await assert.rejects(() => invoke('set_background_model', { model: 'mai-code-2-flash', reasoningEffort: 'high' }), /does not advertise/);
    const settings = { model: 'mai-code-2-flash', reasoningEffort: 'minimal', contextTier: 'default' };
    assert.deepEqual(await invoke('set_background_model', settings), { backgroundAgent: settings });
    assert.equal(fixture.jobs.length, 1);
    assert.deepEqual(await invoke('set_automatic_composition', { enabled: false }), { automatic: false });
    assert.deepEqual(await invoke('request_visualization', { intent: 'Show the reading room' }), { status: 'queued' });
    const secondJob = await eventually(() => fixture.jobs[1]);
    assert.equal(secondJob.args.request.intent, 'Show the reading room');
    for (const [key, value] of Object.entries(settings)) assert.equal(secondJob.agent[key], value);
    assert.doesNotMatch(secondJob.prompt, /mai-code-2-flash|agentOptions/);
    event('user.message', { interactionId: 'ack', messageId: 'ack-user', content: 'Show the reading room' });
    event('assistant.turn_start', { interactionId: 'ack', turnId: 'ack-turn', agentMode: 'interactive' });
    event('assistant.message', { interactionId: 'ack', messageId: 'ack-reply', content: 'Queued' });
    event('assistant.turn_end', { turnId: 'ack-turn' });
    const explicitUpdate = await eventually(() => events.find(message => message.type === 'delta' && message.revision === 2));
    assert.equal(explicitUpdate.upsert[0].id, 'result-2');
    assert.equal(fixture.jobs.length, 2);
    assert.deepEqual((await inspect()).backgroundAgent, settings);

    const beforeFailure = (await inspect()).workspace;
    const timeoutError = 'Workflow agent reached its execution deadline';
    let resolveDelayedDetail;
    const delayedDetail = {
      promise: new Promise(resolve => { resolveDelayedDetail = resolve; }),
      resolve: resolveDelayedDetail,
    };
    fixture.plans.set('Deadline', { outcome: { status: 'error', error: timeoutError }, detail: delayedDetail.promise });
    await invoke('request_visualization', { intent: 'Deadline' });
    await eventually(() => events.some(message => message.type === 'status' && message.kind === 'error' && message.text === timeoutError));
    const failed = await inspect();
    assert.deepEqual(failed.workspace, beforeFailure);
    assert.equal(failed.status, timeoutError);
    assert.equal(failed.lastWorkflowFailure.runId, fixture.jobs[2].runId);
    assert.equal(failed.lastWorkflowFailure.status, 'error');
    assert.equal(failed.lastWorkflowFailure.error, timeoutError);
    assert.ok(failed.lastWorkflowFailure.elapsedMs >= 0);
    assert.equal(failed.lastUsage, null);
    await delay(100);
    assert.equal(fixture.jobs.length, 3);
    assert.equal(fixture.jobs[2].cancelCount, 0);

    await invoke('request_visualization', { intent: 'Recover after the deadline' });
    const recovered = await eventually(() => events.find(message => message.type === 'delta' && message.revision === 3));
    assert.equal(recovered.upsert[0].id, 'result-4');
    assert.equal((await inspect()).lastWorkflow.status, 'completed');
    delayedDetail.resolve({
      status: 'error', approved: { timeoutSeconds: 330 }, consumed: { activeMs: 303_000, nanoAiu: 10_000 },
      agents: [{
        model: { requested: 'mai-code-2-flash', resolved: 'fixture-model' },
        reasoningEffort: { requested: 'minimal', resolved: 'low' }, context: { requestedTier: 'default', resolvedTier: 'default' },
        startedAt: 100, completedAt: 300_100, activeMs: 300_000, consumedNanoAiu: 10_000,
      }],
    });
    const diagnostics = await eventually(async () => {
      const value = await inspect();
      return value.lastWorkflowFailure.agents && value;
    });
    assert.equal(diagnostics.lastWorkflow.runId, fixture.jobs[3].runId);
    assert.equal(diagnostics.lastWorkflowFailure.activeMs, 303_000);
    assert.equal(diagnostics.lastWorkflowFailure.approvedTimeoutSeconds, 330);
    assert.equal(diagnostics.lastWorkflowFailure.consumedNanoAiu, 10_000);
    assert.deepEqual(diagnostics.lastWorkflowFailure.agents, [{ model: 'fixture-model', activeMs: 300_000, consumedNanoAiu: 10_000 }]);
    assert.deepEqual(diagnostics.lastWorkflowFailure.agentDetails[0], {
      requestedModel: 'mai-code-2-flash', resolvedModel: 'fixture-model', modelMatch: false,
      requestedReasoningEffort: 'minimal', resolvedReasoningEffort: 'low', requestedContextTier: 'default', resolvedContextTier: 'default',
      startedAt: 100, completedAt: 300_100, activeMs: 300_000, consumedNanoAiu: 10_000,
    });
    assert.equal(diagnostics.lastWorkflow.timing.publicationStatus, 'committed');
    assert.ok(diagnostics.lastWorkflow.timing.publishedAt >= diagnostics.lastWorkflow.timing.queuedAt);
    assert.deepEqual(await invoke('set_background_model', { model: null }), { backgroundAgent: {} });

    const waitError = 'Workflow status RPC disconnected';
    fixture.plans.set('Lost wait', { waitError: new Error(waitError) });
    await invoke('request_visualization', { intent: 'Lost wait' });
    await eventually(() => events.some(message => message.type === 'status' && message.kind === 'error' && message.text === waitError));
    assert.equal(fixture.jobs[4].cancelCount, 1);
    assert.equal(Object.hasOwn(fixture.jobs[4].agent, 'model'), false);
    assert.equal((await inspect()).workspace.revision, 3);

    const budgetFailure = { type: 'workflow_limit_reached', kind: 'timeoutSeconds', value: 330, runId: '6' };
    fixture.plans.set('Workflow budget', { outcome: { status: 'error', failure: budgetFailure, reason: 'Workflow exceeded its active time limit' } });
    await invoke('request_visualization', { intent: 'Workflow budget' });
    await eventually(() => events.some(message => message.type === 'status' && message.text === 'Workflow exceeded its active time limit'));
    assert.deepEqual((await inspect()).lastWorkflowFailure.failure, budgetFailure);
    assert.equal((await inspect()).workspace.revision, 3);

    fixture.plans.set('Obsolete update', { delayMs: 200, ignoreCancellation: true });
    await invoke('request_visualization', { intent: 'Obsolete update' });
    const obsolete = await eventually(() => fixture.jobs[6]);
    await invoke('request_visualization', { intent: 'Replace the obsolete update' });
    const replacement = await eventually(() => events.find(message => message.type === 'delta' && message.revision === 4));
    assert.equal(obsolete.cancelCount, 1);
    assert.equal(replacement.upsert[0].id, 'result-8');
    assert.equal((await inspect()).workspace.compositions.some(item => item.id === 'result-7'), false);

    assert.deepEqual(await invoke('set_background_model', { mode: 'fast' }), { backgroundAgent: { mode: 'fast' } });
    fixture.models = [];
    const listCallsBeforeEmpty = fixture.modelListCalls;
    await invoke('request_visualization', { intent: 'Empty catalog fallback' });
    const emptyFallback = await eventually(() => events.find(message => message.type === 'delta' && message.revision === 5));
    assert.equal(emptyFallback.upsert[0].id, 'result-9');
    assert.equal(Object.hasOwn(fixture.jobs[8].agent, 'model'), false);
    assert.equal((await inspect()).lastWorkflow.fallback, 'empty-model-catalog');
    assert.equal(fixture.modelListCalls, listCallsBeforeEmpty + 1);

    // Consecutive composition reuses cached empty catalog without re-querying model.list.
    await invoke('request_visualization', { intent: 'Cached empty catalog fallback' });
    await eventually(() => events.find(message => message.type === 'delta' && message.revision === 6));
    assert.equal(fixture.modelListCalls, listCallsBeforeEmpty + 1);
    assert.equal((await inspect()).lastWorkflow.fallback, 'empty-model-catalog');

    fixture.models = [{ id: 'conversation-model', name: 'conversation-model', supportedReasoningEfforts: [], supportedContextTiers: [] }];
    assert.deepEqual(await invoke('set_background_model', { mode: 'fast' }), { backgroundAgent: { mode: 'fast' } });
    await invoke('request_visualization', { intent: 'Unavailable fast model fallback' });
    await eventually(() => events.find(message => message.type === 'delta' && message.revision === 7));
    assert.equal(Object.hasOwn(fixture.jobs[10].agent, 'model'), false);
    assert.equal((await inspect()).lastWorkflow.fallback, 'no-fast-candidate');

    // Newer Haiku 5.5 with empty supportedReasoningEfforts defaults to low effort over Gemini 4 Flash.
    fixture.models = [
      { id: 'gemini-4-flash', name: 'gemini-4-flash', supportedReasoningEfforts: [], supportedContextTiers: [] },
      { id: 'claude-haiku-5.5', name: 'claude-haiku-5.5', supportedReasoningEfforts: [], supportedContextTiers: [] },
    ];
    assert.deepEqual(await invoke('set_background_model', { mode: 'fast' }), { backgroundAgent: { mode: 'fast' } });
    await invoke('request_visualization', { intent: 'Use the first available fast alternative' });
    await eventually(() => events.find(message => message.type === 'delta' && message.revision === 8));
    assert.equal(fixture.jobs[11].agent.model, 'claude-haiku-5.5');
    assert.equal(fixture.jobs[11].agent.reasoningEffort, 'low');
    assert.equal((await inspect()).lastWorkflow.fallback, null);

    // Publication validation errors are recorded in lastWorkflow and lastWorkflowFailure.
    fixture.plans.set('Bad publication', {
      result: {
        upsert: [{
          id: 'orphan-child', title: 'Orphan', x: 0, y: 0, width: 200, height: 120,
          scale: 1, opacity: 1, z: 0, parent: 'missing-parent', html: '<p>Bad</p>', css: '', js: '',
        }],
        remove: [], focusId: null, beats: null, links: null, followUp: null,
      },
    });
    await invoke('request_visualization', { intent: 'Bad publication' });
    await eventually(() => events.some(message => message.type === 'status' && message.kind === 'error' && /ancestry/i.test(message.text)));
    const pubFailed = await inspect();
    assert.equal(pubFailed.lastWorkflow.status, 'error');
    assert.equal(pubFailed.lastWorkflow.hostStatus, 'completed');
    assert.match(pubFailed.lastWorkflow.error, /ancestry/i);
    assert.equal(pubFailed.lastWorkflowFailure.runId, pubFailed.lastWorkflow.runId);
    assert.match(pubFailed.lastWorkflowFailure.timing.publicationError, /ancestry/i);

    // Explicit visualization under automatic mode "always" commits once without duplicate re-run.
    assert.deepEqual(await invoke('set_automatic_composition', { mode: 'always' }), { automatic: true, mode: 'always' });
    const jobsBeforeExplicit = fixture.jobs.length;
    event('user.message', { interactionId: 'exp-auto', messageId: 'exp-u', content: 'Visualize the ring buffer' });
    event('assistant.turn_start', { interactionId: 'exp-auto', turnId: 'exp-t', agentMode: 'interactive' });
    await invoke('request_visualization', { intent: 'Visualize the ring buffer' });
    event('assistant.message', { interactionId: 'exp-auto', messageId: 'exp-a', content: 'Queued ring buffer diagram.', originatingMessageId: 'exp-u' });
    event('assistant.turn_end', { turnId: 'exp-t' });
    await eventually(() => events.find(message => message.type === 'delta' && message.revision === 9));
    await delay(120);
    assert.equal(fixture.jobs.length, jobsBeforeExplicit + 1);
    assert.deepEqual(await invoke('set_automatic_composition', { mode: 'off' }), { automatic: false, mode: 'off' });

    // Instant canvas controls must work without spawning a background workflow.
    const jobsBeforeControl = fixture.jobs.length;
    const focused = await invoke('control_canvas', { action: 'focus', targetId: 'Integrated candidate' });
    assert.equal(focused.status, 'focused');
    assert.ok(await eventually(() => events.some(message => message.type === 'control' && message.action === 'focus' && message.id === focused.id)));
    assert.deepEqual(await invoke('control_canvas', { action: 'overview' }), { status: 'overview' });
    assert.ok(await eventually(() => events.some(message => message.type === 'control' && message.action === 'focus' && message.id === null)));
    assert.equal((await invoke('control_canvas', { action: 'play' })).status, 'no-beats');
    assert.deepEqual(await invoke('control_canvas', { action: 'pause' }), { status: 'paused' });
    assert.deepEqual(await invoke('control_canvas', { action: 'clear' }), { status: 'cleared' });
    assert.deepEqual((await inspect()).workspace.compositions, []);
    assert.equal(fixture.jobs.length, jobsBeforeControl);

    // Smart automatic mode skips casual replies and admits visual artifacts.
    assert.deepEqual(await invoke('set_automatic_composition', { mode: 'smart' }), { automatic: true, mode: 'smart' });
    assert.equal((await inspect()).automaticMode, 'smart');
    event('user.message', { interactionId: 'casual', messageId: 'casual-u', content: 'Thanks!' });
    event('assistant.turn_start', { interactionId: 'casual', turnId: 'casual-t', agentMode: 'interactive' });
    event('assistant.message', { interactionId: 'casual', messageId: 'casual-a', content: 'Happy to help.', originatingMessageId: 'casual-u' });
    event('assistant.turn_end', { turnId: 'casual-t' });
    await delay(100);
    assert.equal(fixture.jobs.length, jobsBeforeControl);
    assert.deepEqual(await invoke('set_automatic_composition', { mode: 'off' }), { automatic: false, mode: 'off' });

    // Opt-in external bridge enables token-gated local push without leaking the raw token into LLM tool output.
    assert.deepEqual(await invoke('configure_external_bridge', {}), { enabled: false, url: null });
    const bridge = await invoke('configure_external_bridge', { enabled: true });
    assert.equal(bridge.enabled, true);
    assert.equal('token' in bridge, false, 'LLM tool output must not expose raw bearer token');
    assert.equal(bridge.registryPath, regFile);
    assert.equal(existsSync(regFile), true);
    const activeReg = JSON.parse(readFileSync(regFile, 'utf8'));
    assert.ok(bridge.url.endsWith('/api') && activeReg.token.length >= 64);
    assert.ok(bridge.pushScript.endsWith('push.mjs') && bridge.nodeExecutable.length > 0);
    assert.equal((await inspect()).externalBridge.enabled, true);
    const pushed = await fetch(bridge.url + '/commit', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + activeReg.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        upsert: [{ id: 'ext-card', title: 'External card', x: 0, y: 0, width: 320, height: 180, html: '<p>From script</p>' }],
        remove: [], focusId: 'ext-card',
      }),
    });
    assert.equal(pushed.status, 200);
    assert.equal((await inspect()).workspace.compositions[0].id, 'ext-card');
    await assert.rejects(() => invoke('capture_canvas', { targetId: 'no-such-panel' }), /No matching composition/);
    await assert.rejects(() => invoke('capture_canvas', { format: 'gif' }), /png.*jpeg/);
    const shot = await invoke('capture_canvas', { targetId: 'ext-card', width: 640, height: 420, format: 'png' });
    assert.equal(shot.mimeType, 'image/png');
    assert.equal(shot.targetId, 'ext-card');
    assert.equal(shot.targetTitle, 'External card');
    assert.equal(shot.width, 640);
    assert.equal(shot.height, 420);
    assert.ok(shot.bytes > 500);
    assert.deepEqual([...Buffer.from(shot.dataBase64, 'base64').subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    assert.deepEqual(shot.consoleErrors, []);
    assert.deepEqual(await invoke('configure_external_bridge', { enabled: false }), { enabled: false, url: null });
    assert.equal(existsSync(regFile), false);
    assert.equal((await fetch(bridge.url + '/workspace', { headers: { Authorization: 'Bearer ' + activeReg.token } })).status, 404);

    // Staged hybrid Art Director -> parallel fast workers (strategy: "parallel" & mode: "hybrid"), plus /api/compose.
    assert.deepEqual(await invoke('set_background_model', { mode: 'hybrid' }), { backgroundAgent: { mode: 'hybrid' } });
    fixture.plans.set('Hybrid parallel map', {
      agentHandler({ callIndex }) {
        if (callIndex === 0) {
          return {
            panels: [
              { id: 'par-1', title: 'Parallel 1', x: 0, y: 0, width: 420, height: 240, scale: 1, opacity: 1, z: 0, parent: null, brief: 'Overview' },
              { id: 'par-2', title: 'Parallel 2', x: 580, y: 0, width: 420, height: 240, scale: 1, opacity: 1, z: 0, parent: null, brief: 'Detail' },
            ],
            remove: [],
            focusId: 'par-1',
            beats: [{ id: 'par-1', caption: 'First stop' }],
            links: [{ from: 'par-1', to: 'par-2', label: 'flows to' }],
          };
        }
        return { html: `<section class="ct-plate"><p>Worker ${callIndex}</p></section>`, css: '', js: '' };
      },
    });
    assert.deepEqual(await invoke('request_visualization', { intent: 'Hybrid parallel map', strategy: 'parallel' }), { status: 'queued' });
    const parallelDelta = await eventually(() => events.find(message => message.type === 'delta' && message.upsert.some(u => u.id === 'par-1')));
    assert.equal(parallelDelta.upsert.length, 2);
    assert.equal(parallelDelta.upsert[0].html.includes('Worker 1'), true);
    assert.equal(parallelDelta.upsert[1].html.includes('Worker 2'), true);
    const parallelJob = fixture.jobs.at(-1);
    assert.equal(parallelJob.calls.length, 3);
    assert.equal(Object.hasOwn(parallelJob.calls[0].agent, 'model'), false, 'Art Director inherits frontier session model');
    assert.equal(parallelJob.calls[1].agent.model, 'claude-haiku-5.5', 'Parallel worker uses fast model');
    assert.equal(parallelJob.calls[2].agent.model, 'claude-haiku-5.5');
    assert.deepEqual(await invoke('set_background_model', { mode: 'fast' }), { backgroundAgent: { mode: 'fast' } });

    const composeBridge = await invoke('configure_external_bridge', { enabled: true });
    const composeReg = JSON.parse(readFileSync(regFile, 'utf8'));
    fixture.plans.set('Via native compose', {
      result: {
        upsert: [{ id: 'native-compose-1', title: 'Native Compose', x: 0, y: 0, width: 320, height: 180, scale: 1, opacity: 1, z: 0, parent: null, html: '<p>Hi</p>', css: '', js: '' }],
        remove: [], focusId: 'native-compose-1', beats: null, links: null, followUp: null,
      },
    });
    const composeResp = await fetch(composeBridge.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + composeReg.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: 'Via native compose' }),
    });
    assert.equal(composeResp.status, 202);
    await eventually(async () => (await inspect()).workspace.compositions.some(c => c.id === 'native-compose-1'));
    await invoke('configure_external_bridge', { enabled: false });

    // Closing the canvas view rejects non-clear control_canvas commands.
    await canvas.onClose({ instanceId });
    await assert.rejects(() => invoke('control_canvas', { action: 'overview' }), /Open the Contextarium canvas/);

    // Simulate a /clear reload race: open(instanceId) arrives before stale onClose(instanceId) from old view.
    const reloaded1 = await canvas.open({ sessionId, instanceId });
    const reloaded2 = await canvas.open({ sessionId, instanceId });
    await canvas.onClose({ instanceId }); // stale close for reloaded1 must NOT kill reloaded2
    assert.equal((await fetch(reloaded2.url)).status, 200);
    await canvas.onClose({ instanceId }); // real close for reloaded2
    assert.equal((await fetch(reloaded2.url)).status, 404);

    // session.clear resets workspace in place while keeping the view open.
    const activeAfterOpen = await canvas.open({ sessionId, instanceId });
    event('session.clear');
    assert.deepEqual((await inspect()).workspace.compositions, []);
    assert.equal((await fetch(activeAfterOpen.url)).status, 200);

    await invoke('request_visualization', { intent: 'Cancel this update on shutdown' });
    const shutdownJob = await eventually(() => fixture.jobs.find(job => job.args.request.intent === 'Cancel this update on shutdown'));
    event('session.shutdown');
    await eventually(() => shutdownJob.controller.signal.aborted);
    assert.equal(shutdownJob.cancelCount, 1);
    assert.equal(fixture.subscribers.size, 0);

    // Simulate Copilot /clear reopening the Canvas after session.shutdown with a new sessionId,
    // followed by a stale onClose(instanceId) from the previous tab before SSE connects.
    const reopened = await canvas.open({ sessionId: 'cleared-session-2', instanceId });
    assert.equal(reopened.title, 'Contextarium');
    await canvas.onClose({ instanceId }); // stale close from pre-shutdown view must NOT kill reopened view
    assert.equal((await fetch(reopened.url)).status, 200);
    assert.deepEqual((await inspect()).workspace.compositions, []);
    assert.equal(fixture.subscribers.size, 1);

    // Once the reopened view connects its SSE stream, a subsequent real onClose closes it cleanly.
    const sseAbort = new AbortController();
    const reopenedStream = await fetch(new URL('events', reopened.url), { signal: sseAbort.signal });
    assert.equal(reopenedStream.status, 200);
    sseAbort.abort();
    await canvas.onClose({ instanceId });
    assert.equal((await fetch(reopened.url)).status, 404);

    // Simulate Copilot /clear rotating directly to a new sessionId without a prior session.shutdown.
    const rotated = await canvas.open({ sessionId: 'cleared-session-3', instanceId });
    assert.equal((await fetch(rotated.url)).status, 200);
    // Stale shutdown/onClose tagged with the previous sessionId must not disrupt the new session.
    event('session.shutdown', { sessionId: 'cleared-session-2' });
    await canvas.onClose({ sessionId: 'cleared-session-2', instanceId });
    assert.equal((await fetch(rotated.url)).status, 200);
    // Opening an already-closed previous sessionId is rejected as inactive.
    await assert.rejects(() => canvas.open({ sessionId: 'cleared-session-2', instanceId }), /inactive/);

    // Verify session.clear event resets cleanly, rotates session, and exposes runtimeMetrics.
    event('session.clear');
    const afterClear = await canvas.open({ sessionId: 'cleared-session-4', instanceId });
    assert.equal((await fetch(afterClear.url)).status, 200);
    const afterInspect = await inspect();
    assert.equal(typeof afterInspect.runtimeMetrics?.nodeVersion, 'string');
    assert.ok(afterInspect.runtimeMetrics?.memoryMb?.rss > 0);
    assert.ok(afterInspect.lifecycleLog.some(entry => entry.event === 'session.clear'));
    assert.equal(afterInspect.sessionUsage.runs, 0);
    assert.deepEqual(afterInspect.sessionUsage.budget, { maxRuns: null, maxNanoAiu: null, maxEstimatedTokens: null });

    // Opt-in session budget allows up to maxRuns and blocks further background AI runs until cleared.
    fixture.plans.set('Budget check 1', {
      upsert: [{ id: 'budget-card', title: 'Budget 1', x: 0, y: 0, width: 320, height: 180, html: '<p>One</p>' }],
      focusId: 'budget-card',
    });
    assert.deepEqual((await invoke('set_usage_budget', { maxRuns: 1 })).budget, { maxRuns: 1, maxNanoAiu: null, maxEstimatedTokens: null });
    await invoke('request_visualization', { intent: 'Budget check 1' });
    await eventually(async () => (await inspect()).sessionUsage?.runs === 1);
    const gatedSnap = (await inspect()).sessionUsage;
    assert.equal(gatedSnap.budgetExceeded, true);
    assert.ok(gatedSnap.totalActiveMs >= 0);

    await invoke('request_visualization', { intent: 'Budget check 2' });
    await eventually(async () => /usage budget reached/i.test((await inspect()).lastWorkflowFailure?.error ?? ''));
    await invoke('set_usage_budget', { maxRuns: 0 });
    assert.equal((await inspect()).sessionUsage.budgetExceeded, false);
  } finally {
    event('session.shutdown');
    await reader.cancel().catch(() => {});
    await readEvents.catch(() => {});
    delete process.env.CONTEXTARIUM_BRIDGE_REGISTRY;
    await rm(regDir, { recursive: true, force: true }).catch(() => {});
  }
});
