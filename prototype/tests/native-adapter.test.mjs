
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { event, fixture } from './fixtures/copilot-sdk.mjs';

test('native adapter publishes workflow results, reports failures, and recovers without retrying', async () => {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '@github/copilot-sdk/extension') {
        return { url: new URL('./fixtures/copilot-sdk.mjs', import.meta.url).href, shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
  try { await import('../../plugins/contextarium/extensions/contextarium/extension.mjs'); }
  finally { hooks.deregister(); }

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
    assert.equal(initial.workspace.revision, 0);
    assert.deepEqual(initial.workspace.compositions, []);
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
    const delayedDetail = Promise.withResolvers();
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
    await invoke('request_visualization', { intent: 'Empty catalog fallback' });
    const emptyFallback = await eventually(() => events.find(message => message.type === 'delta' && message.revision === 5));
    assert.equal(emptyFallback.upsert[0].id, 'result-9');
    assert.equal(Object.hasOwn(fixture.jobs[8].agent, 'model'), false);
    assert.equal((await inspect()).lastWorkflow.fallback, 'empty-model-catalog');

    fixture.models = [{ id: 'conversation-model' }];
    await invoke('request_visualization', { intent: 'Unavailable fast model fallback' });
    await eventually(() => events.find(message => message.type === 'delta' && message.revision === 6));
    assert.equal(Object.hasOwn(fixture.jobs[9].agent, 'model'), false);
    assert.equal((await inspect()).lastWorkflow.fallback, 'no-fast-candidate');

    fixture.models = [{ id: 'gemini-3.8-flash' }, { id: 'claude-haiku-4.5', supportedReasoningEfforts: ['medium', 'low'] }];
    await invoke('request_visualization', { intent: 'Use the first available fast alternative' });
    await eventually(() => events.find(message => message.type === 'delta' && message.revision === 7));
    assert.equal(fixture.jobs[10].agent.model, 'claude-haiku-4.5');
    assert.equal(fixture.jobs[10].agent.reasoningEffort, 'low');
    assert.equal((await inspect()).lastWorkflow.fallback, null);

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

    // Opt-in external bridge enables token-gated local push and disables cleanly.
    assert.deepEqual(await invoke('configure_external_bridge', {}), { enabled: false, url: null });
    const bridge = await invoke('configure_external_bridge', { enabled: true });
    assert.equal(bridge.enabled, true);
    assert.ok(bridge.url.endsWith('/api') && bridge.token.length >= 64);
    assert.ok(bridge.pushScript.endsWith('push.mjs') && bridge.nodeExecutable.length > 0);
    assert.equal((await inspect()).externalBridge.enabled, true);
    const pushed = await fetch(bridge.url + '/commit', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridge.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        upsert: [{ id: 'ext-card', title: 'External card', x: 0, y: 0, width: 320, height: 180, html: '<p>From script</p>' }],
        remove: [], focusId: 'ext-card',
      }),
    });
    assert.equal(pushed.status, 200);
    assert.equal((await inspect()).workspace.compositions[0].id, 'ext-card');
    assert.deepEqual(await invoke('configure_external_bridge', { enabled: false }), { enabled: false, url: null, token: null });
    assert.equal((await fetch(bridge.url + '/workspace', { headers: { Authorization: 'Bearer ' + bridge.token } })).status, 404);

    await invoke('request_visualization', { intent: 'Cancel this update on shutdown' });
    const shutdownJob = await eventually(() => fixture.jobs[11]);
    event('session.shutdown');
    await eventually(() => shutdownJob.controller.signal.aborted);
    assert.equal(shutdownJob.cancelCount, 1);
    assert.equal(fixture.subscribers.size, 0);
  } finally {
    event('session.shutdown');
    await reader.cancel().catch(() => {});
    await readEvents.catch(() => {});
  }
});
