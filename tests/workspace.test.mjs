
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { deleteBoard, listBoards, loadBoard, sanitizeBoardName, saveBoard } from '../runtime/boards.mjs';
import { Workspace } from '../runtime/workspace.mjs';
import { Coordinator, isVisualArtifact, sanitizeCandidate } from '../runtime/coordinator.mjs';
import { observeForeground } from '../runtime/foreground.mjs';
import { startWorkspaceServer } from '../runtime/server.mjs';
import { exportStandaloneHtml } from '../runtime/export-html.mjs';
import { createBackdrop, interpolateCamera, planFlight } from '../runtime/environment.mjs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { openCdpWebSocket } from '../runtime/cdp-ws.mjs';
import { apiRequest, assertLoopbackUrl, buildGitDiffCandidate, buildPrCandidate, ghApiGet, parsePrCommandInput, parsePrTarget, resolvePrTarget, stripAnsiAndTail, watchPr } from '../runtime/push.mjs';
import { loadTemplate } from '../runtime/templates/load.mjs';
import { createUsageTracker, formatUsageFooter } from '../runtime/usage.mjs';

const card = (id, props = {}) => ({ id, title: id, x: 0, y: 0, width: 200, height: 120, html: '<h1>' + id + '</h1>', ...props });
const document = (...compositions) => ({ format: 'contextarium-workspace', version: 1, compositions });
const delta = (upsert = [], remove = [], focusId = null) => ({ upsert, remove, focusId });

test('authority commits coherent candidates and rejects stale and invalid results', () => {
  const workspace = new Workspace('a', document(card('map')));
  const updates = [];
  workspace.subscribe(update => updates.push(update));
  const ticket = workspace.ticket();
  assert.throws(() => workspace.commit(ticket, delta([card('child', { parent: 'unknown' })])), /ancestry/);
  assert.throws(() => workspace.commit(ticket, delta([card('map', { parent: 'map' })])), /ancestry/);
  assert.throws(() => workspace.commit(ticket, delta([card('bad-z', { z: 1.5 })])), /Invalid z/);
  assert.equal(workspace.snapshot().revision, 0);
  assert.deepEqual(workspace.commit(ticket, delta([card('detail', { parent: 'map', z: -5, js: 'root.title = "works";' })], [], 'detail'),
    { follow: true, rendererId: 'view-a', epoch: 2 }), { status: 'committed', revision: 1 });
  assert.deepEqual(updates[0].guidance, { id: 'detail', rendererId: 'view-a', epoch: 2 });
  assert.equal(updates[0].focusId, 'detail');
  assert.equal(updates[0].upsert[0].z, -5);
  assert.deepEqual(updates[0].upsert.map(record => record.id), ['detail']);
  assert.equal(workspace.commit(ticket, delta([], ['map'])).status, 'stale');
  const nextTicket = workspace.ticket();
  assert.throws(() => workspace.commit(nextTicket, { ...delta(), beats: [{ id: 'missing', caption: 'Bad' }] }), /beat target/);
  assert.throws(() => workspace.commit(nextTicket, { ...delta(), beats: [{ id: null, caption: '   ' }] }), /caption/);
  assert.throws(() => workspace.commit(nextTicket, { ...delta(), links: [{ from: 'map', to: 'map', label: '' }] }), /Self-link/);
  assert.deepEqual(workspace.commit(nextTicket, {
    ...delta([card('aside', { parent: 'map' })], [], 'aside'),
    beats: [
      { id: null, caption: 'Start at overview', narration: 'Begin with the whole map.' },
      { id: 'aside', caption: 'Inspect the aside' },
    ],
    links: [{ from: 'map', to: 'aside', label: 'branches' }],
  }, { follow: false, rendererId: 'view-a', epoch: 3 }), { status: 'committed', revision: 2 });
  assert.equal(updates[1].guidance, null);
  assert.equal(updates[1].focusId, 'aside');
  assert.equal(updates[1].beats.length, 2);
  assert.equal(updates[1].beats[0].narration, 'Begin with the whole map.');
  assert.equal(updates[1].links.length, 1);
  assert.equal(workspace.export().beats.length, 2);
  assert.deepEqual(workspace.export().links, [{ from: 'map', to: 'aside', label: 'branches' }]);
  assert.equal(workspace.commit(workspace.ticket(), delta([], ['aside'])).status, 'committed');
  assert.deepEqual(workspace.export().beats, [{ id: null, caption: 'Start at overview', narration: 'Begin with the whole map.' }]);
  assert.equal(workspace.export().links, undefined);
  assert.equal(new Workspace('b', document()).commit(workspace.ticket(), delta([card('leak')])).status, 'stale');
  const beforeImport = workspace.ticket();
  assert.equal(workspace.import(document(card('another')), beforeImport).status, 'committed');
  assert.equal(workspace.commit(beforeImport, delta([card('stale')])).status, 'stale');
  assert.deepEqual(workspace.export().compositions.map(item => item.id), ['another']);
  const beforeClose = workspace.ticket();
  workspace.close();
  assert.equal(workspace.commit(beforeClose, delta([card('late')])).status, 'stale');
});

test('observer correlates completed root turns and excludes interleaved worker and replay events', () => {
  const turns = [];
  const observer = observeForeground('session', turn => turns.push(turn));
  const send = (id, type, data, extra) => observer.handle({ id, sessionId: 'session', type, data, ...extra });
  send('replay', 'user.message', { interactionId: 'old', content: 'history' }, { checkpoint: true });
  send('u', 'user.message', { messageId: 'user-id', content: 'human turn' });
  send('w', 'user.message', { messageId: 'worker-id', content: 'worker turn', parentAgentTaskId: 'task' });
  send('start', 'assistant.turn_start', { turnId: 'root', interactionId: 'root-interaction', agentMode: 'interactive' });
  send('wstart', 'assistant.turn_start', { turnId: 'worker', parentToolCallId: 'task' });
  send('wm', 'assistant.message', { messageId: 'wm', originatingMessageId: 'worker-id', content: 'not context' }, { agentId: 'worker' });
  send('other', 'assistant.message', { messageId: 'other', originatingMessageId: 'user-id', content: 'not this session' }, { sessionId: 'other' });
  send('reply', 'assistant.message', { messageId: 'reply', originatingMessageId: 'user-id', content: 'visible root reply' });
  send('reply', 'assistant.message', { messageId: 'reply', originatingMessageId: 'user-id', content: 'duplicate' });
  send('endw', 'assistant.turn_end', { turnId: 'worker', parentToolCallId: 'task' });
  assert.deepEqual(turns, []);
  send('end', 'assistant.turn_end', { turnId: 'root' });
  send('end', 'assistant.turn_end', { turnId: 'root' });
  assert.deepEqual(turns, [{ user: 'human turn', assistant: 'visible root reply' }]);
  observer.close();
});

test('observer delivers one final reply for the native multi-turn tool sequence', () => {
  const delivered = [];
  const observer = observeForeground('desktop', turn => delivered.push(turn));
  let id = 0;
  const interactionId = 'one-user-interaction';
  const user = { interactionId, messageId: 'root-user', content: 'Illustrate a buffer', parentAgentTaskId: 'root-task' };
  const send = (type, data, extra) => observer.handle({ id: String(++id), type, data, ...extra });
  const start = turnId => send('assistant.turn_start', { interactionId, agentMode: 'interactive', turnId });
  const reply = (turnId, fields) => send('assistant.message', {
    interactionId, turnId, originatingMessageId: user.messageId, messageId: 'root-' + turnId, ...fields,
  });
  send('user.message', user);
  for (const turnId of ['0', '1']) {
    start(turnId);
    reply(turnId, { content: 'An interim tool step', toolRequests: [{ name: 'invoke_canvas_action' }] });
    send('assistant.turn_end', { turnId });
  }
  start('2');
  send('user.message', { interactionId, messageId: 'worker-user', content: 'Private work', source: 'agent-worker', parentAgentTaskId: 'worker-task' }, { agentId: 'worker' });
  send('assistant.turn_start', { interactionId, turnId: '0', agentMode: 'interactive', parentToolCallId: 'worker-task' }, { agentId: 'worker' });
  assert.deepEqual(delivered, []);
  reply('2', { content: 'The buffer has capacity five.', phase: 'final_answer', toolRequests: [] });
  send('assistant.turn_end', { turnId: '2' });
  send('assistant.message', { interactionId, turnId: '0', originatingMessageId: 'worker-user', messageId: 'child-result', content: 'Worker output' }, { agentId: 'worker' });
  send('assistant.turn_end', { turnId: '0', parentToolCallId: 'worker-task' }, { agentId: 'worker' });
  send('user.message', user);
  start('2');
  reply('2', { content: 'A differently journaled replay', phase: 'final_answer' });
  send('assistant.turn_end', { turnId: '2' });
  assert.deepEqual(delivered, [{ user: user.content, assistant: 'The buffer has capacity five.' }]);
  observer.close();
});

test('coalescing publishes the current intent while foreground remains responsive', async () => {
  const workspace = new Workspace('a', document());
  const jobs = [];
  const completions = [];
  const coordinator = new Coordinator({
    workspace, delay: 5, presentation: () => ({ follow: false }),
    compose: (input, signal) => new Promise(resolve => {
      jobs.push({ input, signal });
      completions.push(resolve);
    }),
  });
  const until = async predicate => {
    for (let tries = 0; tries < 70; tries++) {
      if (predicate()) return;
      await wait(5);
    }
    throw new Error('Timed out');
  };
  coordinator.configure(true);
  coordinator.observe({ user: '/cx-feedback file The canvas loses focus' });
  coordinator.observe({ user: '/contextarium:cx-feedback The canvas is difficult to navigate' });
  coordinator.observe({ user: '/contextarium/feedback Legacy feedback command' });
  coordinator.observe({ user: 'first' });
  coordinator.observe({ user: 'second' });
  await until(() => jobs.length === 1);
  assert.deepEqual(jobs[0].input.conversation.map(turn => turn.user), ['first', 'second']);
  coordinator.observe({ user: 'third' });
  coordinator.request('explicit visualization');
  completions[0](delta([card('obsolete')]));
  await until(() => jobs.length === 2);
  assert.equal(jobs[1].input.request.intent, 'explicit visualization');
  completions[1](delta([card('current')], [], 'current'));
  await until(() => workspace.snapshot().revision === 1);
  assert.deepEqual(workspace.export().compositions.map(item => item.id), ['current']);
  coordinator.request('will be cancelled');
  await until(() => jobs.length === 3);
  coordinator.reset();
  assert.equal(jobs[2].signal.aborted, true);
  completions[2](delta([card('incorrect')]));
  await wait(5);
  assert.equal(workspace.snapshot().revision, 1);
  coordinator.close();
});

test('two-stage seed publishes fast first landmark and runs at most one enrich pass', async () => {
  const workspace = new Workspace('two-stage', document());
  const jobs = [];
  const statuses = [];
  const completions = [];
  const coordinator = new Coordinator({
    workspace, delay: 5, presentation: () => ({ follow: true, rendererId: 'v', epoch: 0 }),
    onStatus: (text, kind) => { statuses.push({ text, kind }); },
    compose: (input, signal) => new Promise(resolve => {
      jobs.push({ input, signal });
      completions.push(resolve);
    }),
  });
  const until = async predicate => {
    for (let tries = 0; tries < 70; tries++) {
      if (predicate()) return;
      await wait(5);
    }
    throw new Error('Timed out');
  };
  coordinator.request('Explain agent loops');
  await until(() => jobs.length === 1);
  assert.equal(jobs[0].input.request.stage, 'seed');
  completions[0]({ ...delta([card('overview')], [], 'overview'), followUp: 'Add interactive lab and links' });
  await until(() => workspace.snapshot().revision === 1 && jobs.length === 2);
  assert.equal(jobs[1].input.request.stage, 'enrich');
  assert.equal(jobs[1].input.request.intent, 'Add interactive lab and links');
  assert.equal(jobs[1].input.request.originIntent, 'Explain agent loops');
  assert.ok(statuses.some(s => s.text === 'Enriching workspace' && s.kind === 'busy'));
  // Even if stage 2 returns a followUp, stage 3 must never be scheduled.
  completions[1]({ ...delta([card('lab', { parent: 'overview' })]), followUp: 'Should be ignored' });
  await until(() => workspace.snapshot().revision === 2);
  await wait(25);
  assert.equal(jobs.length, 2);
  assert.deepEqual(workspace.export().compositions.map(item => item.id), ['overview', 'lab']);
  // Subsequent updates on non-empty workspaces start in update stage.
  coordinator.request('Refine lab');
  await until(() => jobs.length === 3);
  assert.equal(jobs[2].input.request.stage, 'update');
  // Resetting to an empty workspace re-enables seed, and a newer request aborts enrich cleanly.
  assert.equal(workspace.import(document(), workspace.ticket()).status, 'committed');
  coordinator.reset();
  completions[2](delta());
  coordinator.request('Fresh topic');
  await until(() => jobs.length === 4);
  assert.equal(jobs[3].input.request.stage, 'seed');
  completions[3]({ ...delta([card('seed-only')]), followUp: 'Slow enrich' });
  await until(() => jobs.length === 5);
  assert.equal(jobs[4].input.request.stage, 'enrich');
  coordinator.request('User changed mind');
  assert.equal(jobs[4].signal.aborted, true);
  completions[4](delta([card('stale-enrich')]));
  await until(() => jobs.length === 6);
  assert.equal(jobs[5].input.request.intent, 'User changed mind');
  completions[5](delta([card('final-choice')]));
  await until(() => workspace.snapshot().revision === 2);
  assert.deepEqual(workspace.export().compositions.map(item => item.id), ['seed-only', 'final-choice']);
  coordinator.close();
});

test('smart automatic mode admits visual artifacts and skips casual turns and control commands', async () => {
  assert.equal(isVisualArtifact({ user: 'thanks!', assistant: 'You are welcome!' }), false);
  assert.equal(isVisualArtifact({ user: 'What flag prints verbose?', assistant: 'Pass --verbose.' }), false);
  assert.equal(isVisualArtifact({
    user: 'How do queues behave?',
    assistant: '| Rate | Backlog |\n| --- | --- |\n| 4 | 0 |\n| 8 | 15 |\nWhen arrival exceeds capacity, backlog grows linearly each tick across the window.',
  }), true);
  assert.equal(isVisualArtifact({
    user: 'Explain the deploy flow',
    assistant: 'Here is how the release pipeline runs from commit to production:\n1. Build artifacts and run checks.\n2. Publish the manifest.\n3. Verify rollout health.',
  }), true);
  assert.equal(isVisualArtifact({ user: 'Compare REST vs GraphQL', assistant: 'REST uses resources; GraphQL uses a schema.' }), true);

  const workspace = new Workspace('smart', document());
  const jobs = [];
  const coordinator = new Coordinator({
    workspace, delay: 5, presentation: () => ({ follow: false }),
    compose: input => {
      jobs.push(input);
      return delta([card('auto-' + jobs.length)]);
    },
  });
  coordinator.configure('smart');
  assert.equal(coordinator.mode, 'smart');
  coordinator.observe({ user: 'Sounds great, thanks!', assistant: 'Glad to help.' });
  coordinator.observe({ user: '/cx clear', assistant: 'Workspace cleared.' });
  coordinator.observe({ user: '/contextarium:cx focus overview', assistant: 'Returned to overview.' });
  coordinator.observe({ user: '/cx-pr 162', assistant: 'Synced PR #162 and started watcher.' });
  coordinator.observe({ user: '/contextarium:cx-bridge on', assistant: 'Bridge enabled.' });
  coordinator.observe({ user: '/cx-narrate explainer.html', assistant: 'Narrated explainer.' });
  await wait(30);
  assert.equal(jobs.length, 0);
  coordinator.observe({
    user: 'How does the pipeline work?',
    assistant: 'The pipeline executes in three sequential phases:\n1. Ingest events from the client.\n2. Validate and commit revisions.\n3. Stream deltas to connected views.',
  });
  for (let tries = 0; tries < 50 && jobs.length === 0; tries++) await wait(5);
  assert.equal(jobs.length, 1);
  coordinator.close();
});

test('transport serves revisioned snapshots and exposes only renderer operations', async () => {
  const workspace = new Workspace('a', document(card('map')));
  const server = await startWorkspaceServer({
    workspace, activity: () => ({ text: 'Ready', kind: 'idle' }), onImport: () => {}, onPresentation: () => {},
  });
  const address = server.open('view');
  const url = new URL(address);
  try {
    assert.match(await (await fetch(address)).text(), /Spatial workspace/);
    const noSlash = await fetch(address.slice(0, -1), { redirect: 'manual' });
    assert.equal(noSlash.status, 308);
    assert.equal(noSlash.headers.get('location'), new URL(address).pathname);
    function post(route, body, origin = url.origin) {
      return fetch(address + route, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    }
    assert.equal((await post('import', {}, 'https://different.example')).status, 403);
    assert.equal((await post('workflow', {})).status, 404);
    assert.equal((await post('demo', {})).status, 404);
    assert.equal((await post('import', { document: document(card('new')), base: { generation: 5, revision: 0 } })).status, 409);
    assert.equal((await post('import', { document: document(card('new')), base: workspace.ticket() })).status, 200);
    const stream = await fetch(address + 'events');
    const reader = stream.body.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    assert.match(first, /"type":"snapshot".*"generation":1.*"id":"new"/);
    await reader.cancel();
    assert.equal((await (await fetch(address + 'export')).json()).compositions[0].id, 'new');
    const htmlExport = await fetch(address + 'export.html');
    assert.equal(htmlExport.status, 200);
    assert.match(htmlExport.headers.get('content-type'), /text\/html/);
    const htmlBody = await htmlExport.text();
    assert.match(htmlBody, /window\.__CONTEXTARIUM_STANDALONE__/);
    assert.match(htmlBody, /data:font\/woff2;base64,/);
    assert.doesNotMatch(htmlBody, /href="spatial\.css"|src="spatial\.mjs"/);
    assert.doesNotMatch(htmlBody, /id="contextarium-narration"/);
    const speechHtmlExport = await fetch(address + 'export.html?narration=speech');
    assert.equal(speechHtmlExport.status, 200);
    assert.match(await speechHtmlExport.text(), /window\.__CONTEXTARIUM_NARRATION__\s*=\s*\{"mode":"speech"\}/);
    server.closeView('view');
    assert.equal((await fetch(address)).status, 404);
    const reopened = server.open('second');
    assert.equal((await (await fetch(reopened + 'export')).json()).compositions[0].id, 'new');
  } finally {
    server.close();
  }
});

test('external loopback bridge is opt-in, rejects browser origins and bad tokens, and supports push CLI and git diff', async () => {
  const workspace = new Workspace('ext', document(card('base')));
  const server = await startWorkspaceServer({
    workspace, activity: () => ({ text: 'Ready', kind: 'idle' }), onImport: () => {}, onPresentation: () => {},
  });
  const viewUrl = server.open('view');
  const origin = new URL(viewUrl).origin;
  try {
    // Disabled by default.
    assert.equal((await fetch(origin + '/api/workspace')).status, 404);
    const bridge = server.configureBridge(true);
    assert.equal(bridge.enabled, true);
    assert.equal(bridge.url, origin + '/api');
    assert.ok(bridge.token.length >= 64);

    // Reject missing/wrong token and reject any request carrying a browser Origin header.
    assert.equal((await fetch(bridge.url + '/workspace')).status, 401);
    assert.equal((await fetch(bridge.url + '/workspace', { headers: { Authorization: 'Bearer wrong' } })).status, 401);
    assert.equal((await fetch(bridge.url + '/workspace', {
      headers: { Authorization: 'Bearer ' + bridge.token, Origin: origin },
    })).status, 403);

    // Authorized inspect, status, commit (using git diff builder), and control succeed.
    const initial = await apiRequest(bridge.url, bridge.token, 'workspace');
    assert.equal(initial.workspace.compositions[0].id, 'base');
    await apiRequest(bridge.url, bridge.token, 'status', { kind: 'busy', text: 'Mapping diff', detail: 'main' });
    const diffCandidate = buildGitDiffCandidate('12\t3\tprototype/runtime/server.mjs\n4\t1\tplugin.json\n', 'main');
    const committed = await apiRequest(bridge.url, bridge.token, 'commit', diffCandidate);
    assert.equal(committed.status, 'committed');
    assert.equal(workspace.export().links.length, 2);
    assert.ok(workspace.export().beats.length >= 2);
    const focused = await apiRequest(bridge.url, bridge.token, 'control', { action: 'focus', targetId: 'diff-summary' });
    assert.equal(focused.id, 'diff-summary');

    // Disabling revokes the token immediately.
    assert.deepEqual(server.configureBridge(false), { enabled: false, url: null, token: null });
    assert.equal((await fetch(bridge.url + '/workspace', { headers: { Authorization: 'Bearer ' + bridge.token } })).status, 404);
  } finally {
    server.close();
  }
});

test('security hardening rejects non-loopback bridge URLs, invalid repo paths, and non-object JSON payloads', async () => {
  // Never send bearer tokens outside loopback.
  assert.equal(assertLoopbackUrl('http://127.0.0.1:4321/api/'), 'http://127.0.0.1:4321/api');
  assert.equal(assertLoopbackUrl('http://localhost:4321/api'), 'http://localhost:4321/api');
  assert.throws(() => assertLoopbackUrl('https://evil.example/api'), /non-loopback/i);
  assert.throws(() => assertLoopbackUrl('http://192.168.1.5:4321/api'), /non-loopback/i);
  await assert.rejects(() => apiRequest('https://evil.example/api', 'secret-token', 'workspace'), /non-loopback/i);

  // Reject path traversal and query injection in GitHub repo names.
  assert.throws(() => parsePrTarget('42', '../victim'), /Invalid GitHub repository/);
  assert.throws(() => parsePrTarget('42', 'owner/..'), /Invalid GitHub repository/);
  assert.throws(() => parsePrTarget('42', 'owner/repo?foo=bar'), /Invalid GitHub repository/);
  assert.throws(() => parsePrTarget('owner/..#42'), /Invalid GitHub repository/);

  // Reject CLI argument injection in PR command input.
  assert.deepEqual(parsePrCommandInput('42 --repo acme/app --once').argv, ['42', '--repo', 'acme/app', '--once']);
  assert.throws(() => parsePrCommandInput('42 --url http://127.0.0.1:9999'), /Unsupported PR option: --url/);
  assert.throws(() => parsePrCommandInput('42 --token stolen'), /Unsupported PR option: --token/);
  assert.throws(() => parsePrCommandInput('42 --cwd /etc'), /Unsupported PR option: --cwd/);

  // apiRequest refuses HTTP redirects (redirect: 'error').
  const redirectServer = createServer((_req, res) => {
    res.writeHead(302, { Location: 'https://evil.example/steal' });
    res.end();
  });
  await new Promise(resolve => redirectServer.listen(0, '127.0.0.1', () => resolve(undefined)));
  try {
    const addr = redirectServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    await assert.rejects(() => apiRequest(`http://127.0.0.1:${port}/api`, 'tok', 'workspace'));
  } finally {
    redirectServer.close();
  }

  // Bridge rejects non-object JSON payloads, sends offline CSP on live canvas and standalone exports,
  // serializes concurrent captures, and avoids $-pattern expansion in titles.
  let activeCaptures = 0;
  let maxConcurrentCaptures = 0;
  const workspace = new Workspace('sec', document(card('one', { title: "Price $& $' Test" })));
  const server = await startWorkspaceServer({
    workspace,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
    onImport: () => {},
    onPresentation: () => {},
    captureView: async ({ width, height, format }) => {
      activeCaptures++;
      maxConcurrentCaptures = Math.max(maxConcurrentCaptures, activeCaptures);
      await wait(40);
      activeCaptures--;
      return { format, mimeType: 'image/png', width, height, targetId: null, bytes: 4, dataBase64: 'AAAA', consoleErrors: [] };
    },
  });
  const viewUrl = server.open('view');
  try {
    const liveHtmlRes = await fetch(viewUrl);
    assert.equal(liveHtmlRes.status, 200);
    const liveCsp = liveHtmlRes.headers.get('content-security-policy') || '';
    assert.match(liveCsp, /default-src 'none'/);
    assert.match(liveCsp, /connect-src 'self'/);
    assert.match(liveCsp, /img-src 'self' data: blob:/);
    assert.match(liveCsp, /object-src 'none'/);
    assert.equal(liveHtmlRes.headers.get('referrer-policy'), 'no-referrer');

    const bridge = server.configureBridge(true);
    const badPayload = await fetch(bridge.url + '/commit', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridge.token, 'Content-Type': 'application/json' },
      body: 'null',
    });
    assert.equal(badPayload.status, 400);
    assert.equal(badPayload.headers.get('x-content-type-options'), 'nosniff');

    const exported = await fetch(bridge.url + '/export.html', {
      headers: { Authorization: 'Bearer ' + bridge.token },
    });
    assert.equal(exported.status, 200);
    assert.equal(exported.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(exported.headers.get('referrer-policy'), 'no-referrer');
    const exportedText = await exported.text();
    assert.match(exportedText, /<meta http-equiv="Content-Security-Policy" content="[^"]*connect-src 'none'[^"]*">/);
    assert.match(exportedText, /<meta name="referrer" content="no-referrer">/);
    assert.match(exportedText, /<title>Price \$&amp; \$&#39; Test — Contextarium<\/title>/);

    // Concurrent /api/capture requests are serialized (never launch overlapping browsers).
    const [cap1, cap2] = await Promise.all([
      apiRequest(bridge.url, bridge.token, 'capture', { format: 'png' }),
      apiRequest(bridge.url, bridge.token, 'capture', { format: 'png' }),
    ]);
    assert.equal(cap1.mimeType, 'image/png');
    assert.equal(cap2.mimeType, 'image/png');
    assert.equal(maxConcurrentCaptures, 1, 'concurrent captures must be serialized');
  } finally {
    server.close();
  }
});

test('PR watcher parses targets and produces live delta updates for commits, CI failures, and removed file areas', () => {
  assert.deepEqual(parsePrTarget('https://github.com/ericslandry/contextarium/pull/13'), { repo: 'ericslandry/contextarium', number: 13 });
  assert.deepEqual(parsePrTarget('ericslandry/contextarium#42'), { repo: 'ericslandry/contextarium', number: 42 });
  assert.deepEqual(parsePrTarget('#9', 'ericslandry/contextarium'), { repo: 'ericslandry/contextarium', number: 9 });
  assert.throws(() => parsePrTarget('not-a-pr'), /Expected a PR/);

  const basePr = {
    number: 13, title: 'Default fast canvas model', state: 'open', draft: false,
    user: { login: 'ericslandry' }, head: { ref: 'fast-model', sha: 'aaaa111222' }, base: { ref: 'main' },
    additions: 40, deletions: 10,
  };
  const first = buildPrCandidate({
    repo: 'ericslandry/contextarium',
    pr: basePr,
    files: [
      { filename: 'prototype/runtime/server.mjs', additions: 30, deletions: 5 },
      { filename: 'docs/COPILOT-PLUGIN.md', additions: 10, deletions: 5 },
    ],
    checkRuns: [{ name: 'unit-tests', status: 'in_progress', conclusion: null }],
    reviews: [],
    comments: [],
  });
  const workspace = new Workspace('pr-live', document());
  assert.equal(workspace.commit(workspace.ticket(), first.candidate, { follow: true, rendererId: 'v', epoch: 0 }).status, 'committed');
  assert.equal(workspace.export().compositions.length, 5);
  assert.equal(workspace.export().links.length, 4);
  assert.ok(workspace.export().beats.length >= 3);

  // Simulate a live PR update: CI check fails, a review comment arrives, and docs/ changes are reverted.
  const second = buildPrCandidate({
    repo: 'ericslandry/contextarium',
    pr: { ...basePr, head: { ref: 'fast-model', sha: 'bbbb333444' } },
    files: [{ filename: 'prototype/runtime/server.mjs', additions: 32, deletions: 5 }],
    checkRuns: [{ name: 'unit-tests', status: 'completed', conclusion: 'failure' }],
    reviews: [{ id: 1, user: { login: 'teammate' }, state: 'CHANGES_REQUESTED', body: 'Check edge case', submitted_at: '2026-11-29T12:00:00Z' }],
    comments: [],
  }, first.meta);
  assert.equal(second.candidate.focusId, 'pr-13-checks');
  assert.deepEqual(second.candidate.remove, ['pr-13-area-docs']);
  assert.equal(workspace.commit(workspace.ticket(), second.candidate, { follow: false, rendererId: 'v', epoch: 1 }).status, 'committed');
  assert.equal(workspace.export().compositions.some(c => c.id === 'pr-13-area-docs'), false);
});

test('PR watcher treats gh HTTP 304 non-zero exit as unchanged and only reports repeated real failures', async () => {
  // gh api -i exits non-zero on 304 Not Modified with HTTP/2.0 304 on stdout and "gh: HTTP 304" on stderr.
  const notModified = ghApiGet('repos/acme/app/pulls/162', 'W/"etag-1"', process.cwd(), () => {
    const err = new Error('Command failed: gh api -i repos/acme/app/pulls/162');
    err.status = 1;
    err.stdout = 'HTTP/2.0 304 Not Modified\r\netag: W/"etag-2"\r\n\r\n';
    err.stderr = 'gh: HTTP 304\n';
    throw err;
  });
  assert.deepEqual(notModified, { modified: false, etag: 'W/"etag-2"', data: null });

  // Also treat stderr-only HTTP 304 as not modified without losing the cached ETag.
  const stderrOnly304 = ghApiGet('repos/acme/app/pulls/162', 'W/"etag-2"', process.cwd(), () => {
    const err = new Error('gh failed');
    err.status = 1;
    err.stdout = '';
    err.stderr = 'gh: Not Modified (HTTP 304)\n';
    throw err;
  });
  assert.deepEqual(stderrOnly304, { modified: false, etag: 'W/"etag-2"', data: null });

  // Real HTTP 500 still throws.
  assert.throws(() => ghApiGet('repos/acme/app/pulls/162', null, process.cwd(), () => {
    const err = new Error('Command failed');
    err.status = 1;
    err.stderr = 'gh: Internal Server Error (HTTP 500)\n';
    throw err;
  }), /HTTP 500/);

  // Multi-poll watchPr flow:
  // Poll 1: initial 200 commit -> Poll 2: 304 (silent) -> Poll 3 & 4: transient failures (silent) ->
  // Poll 5: 3rd consecutive failure (posts error once) -> Poll 6: 4th failure (no duplicate toast) ->
  // Poll 7: 304 recovery (clears error to idle).
  const apiCalls = [];
  const loggedErrors = [];
  let currentPoll = 0;
  const mockPr = {
    number: 162, title: 'Fix 304 handling', state: 'open', draft: false,
    user: { login: 'dev' }, head: { ref: 'fix-304', sha: '1111222333' }, base: { ref: 'main' },
    additions: 5, deletions: 2,
  };
  const runGh = args => {
    const endpoint = args[2];
    if (endpoint === 'repos/acme/app/pulls/162') currentPoll++;
    if (currentPoll === 1) {
      const payload = endpoint.endsWith('/pulls/162') ? mockPr
        : endpoint.includes('/check-runs') ? { check_runs: [] }
        : [];
      return `HTTP/2.0 200 OK\r\netag: W/"e-${endpoint}"\r\n\r\n${JSON.stringify(payload)}`;
    }
    if (currentPoll === 2 || currentPoll === 7) {
      const err = new Error('Command failed');
      err.status = 1;
      err.stdout = `HTTP/2.0 304 Not Modified\r\netag: W/"e-${endpoint}"\r\n\r\n`;
      err.stderr = 'gh: HTTP 304\n';
      throw err;
    }
    const err = new Error('network timeout');
    err.status = 1;
    err.stderr = 'Post https://api.github.com: dial tcp timeout\n';
    throw err;
  };
  const api = async (_url, _token, path, body) => {
    apiCalls.push({ poll: currentPoll, path, body });
    return { status: 'committed', revision: apiCalls.length };
  };

  await watchPr({
    target: 'acme/app#162', intervalSec: 5, once: false, baseUrl: 'http://127.0.0.1:9999/api', token: 'tok',
    errorThreshold: 3, api, runGh, sleep: async () => {}, onError: msg => loggedErrors.push(msg), maxPolls: 7,
  });

  // Only 1 commit (poll 1); poll 2 (304) produced zero commits and zero errors.
  assert.equal(apiCalls.filter(c => c.path === 'commit').length, 1);
  // 4 transient failures were logged to stderr (polls 3, 4, 5, 6), but only ONE error toast was posted (on poll 5).
  assert.equal(loggedErrors.length, 4);
  const errorToasts = apiCalls.filter(c => c.path === 'status' && c.body.kind === 'error');
  assert.equal(errorToasts.length, 1);
  assert.equal(errorToasts[0].poll, 5);
  // Poll 7 (304 recovery) cleared the canvas error back to idle.
  const recovery = apiCalls.filter(c => c.path === 'status' && c.body.kind === 'idle');
  assert.equal(recovery.length, 1);
  assert.equal(recovery[0].poll, 7);

  // One-shot (--once) failure posts error and rejects so callers see non-zero exit.
  const onceCalls = [];
  await assert.rejects(() => watchPr({
    target: 'acme/app#162', once: true, baseUrl: 'http://127.0.0.1:9999/api', token: 'tok',
    api: async (_u, _t, path, body) => { onceCalls.push({ path, body }); return {}; },
    runGh: () => { const err = new Error('boom'); err.stderr = 'gh: HTTP 500'; throw err; },
    onError: () => {},
  }), /HTTP 500/);
  assert.equal(onceCalls.some(c => c.path === 'status' && c.body.kind === 'error'), true);
});

test('PR watcher auto-detects current branch PR, prioritizes failing checks, links to GitHub, and renders inline comments and diff previews', () => {
  // Auto-detect current branch PR via `gh pr view --json number,url` when target is omitted.
  assert.deepEqual(
    resolvePrTarget({
      runGh: args => {
        assert.deepEqual(args, ['pr', 'view', '--json', 'number,url']);
        return JSON.stringify({ number: 77, url: 'https://github.com/ericslandry/contextarium/pull/77' });
      },
    }),
    { repo: 'ericslandry/contextarium', number: 77 },
  );
  assert.throws(
    () => resolvePrTarget({ runGh: () => { const err = new Error('no pr'); err.stderr = 'no pull requests found for branch'; throw err; } }),
    /No pull request found for the current branch/,
  );

  // Build candidate with 9 checks (the 9th is failing), inline review comment, diff patch, and safe vs unsafe URLs.
  const checkRuns = [
    ...Array.from({ length: 8 }, (_, i) => ({
      name: 'pass-' + i, status: 'completed', conclusion: 'success', html_url: 'https://github.com/acme/app/runs/' + i,
    })),
    { name: 'lint-check', status: 'completed', conclusion: 'failure', html_url: 'https://github.com/acme/app/runs/999' },
  ];
  const { candidate } = buildPrCandidate({
    repo: 'acme/app',
    pr: {
      number: 77, title: 'Polish PR view', state: 'open', draft: false,
      html_url: 'https://github.com/acme/app/pull/77',
      user: { login: 'dev' }, head: { ref: 'pr-polish', sha: 'abcdef1234' }, base: { ref: 'main' },
      additions: 14, deletions: 3,
    },
    files: [{
      filename: 'prototype/runtime/push.mjs',
      additions: 14, deletions: 3,
      blob_url: 'https://github.com/acme/app/blob/abcdef1/prototype/runtime/push.mjs',
      patch: '@@ -1,3 +1,4 @@\n context\n-old line\n+new line\n+another line',
    }],
    checkRuns,
    reviews: [],
    comments: [{ id: 1, user: { login: 'lead' }, body: 'Looks good', created_at: '2026-11-29T10:00:00Z', html_url: 'javascript:alert(1)' }],
    reviewComments: [{
      id: 2, user: { login: 'reviewer' }, path: 'prototype/runtime/push.mjs', line: 42,
      body: 'Handle 304 here', created_at: '2026-11-29T11:00:00Z',
      html_url: 'https://github.com/acme/app/pull/77#discussion_r2',
    }],
  });

  const summary = candidate.upsert.find(c => c.id === 'pr-77-summary');
  const checks = candidate.upsert.find(c => c.id === 'pr-77-checks');
  const activity = candidate.upsert.find(c => c.id === 'pr-77-activity');
  const area = candidate.upsert.find(c => c.id === 'pr-77-area-prototype');

  // Deep link to GitHub PR in summary.
  assert.match(summary.html, /href="https:\/\/github\.com\/acme\/app\/pull\/77"/);
  // Failing check was sorted to the top (ahead of the 8 passing checks) with its GitHub log link and "+1 more checks".
  assert.match(checks.html, /<li class="fail">.*href="https:\/\/github\.com\/acme\/app\/runs\/999".*lint-check/);
  assert.match(checks.html, /\+1 more checks/);
  // Inline review comment shows file:line + GitHub link; unsafe javascript: URL was rejected.
  assert.match(activity.html, /push\.mjs:42 ↗/);
  assert.match(activity.html, /href="https:\/\/github\.com\/acme\/app\/pull\/77#discussion_r2"/);
  assert.doesNotMatch(activity.html, /javascript:/);
  // Expandable native <details> color-coded diff preview + GitHub file link.
  assert.match(area.html, /<details class="fdiff">/);
  assert.match(area.html, /<pre class="patch" data-native-scroll>/);
  assert.match(area.html, /<span class="dl add">\+new line<\/span>/);
  assert.match(area.html, /<span class="dl del">-old line<\/span>/);
  assert.match(area.html, /href="https:\/\/github\.com\/acme\/app\/blob\/abcdef1\/prototype\/runtime\/push\.mjs"/);
});

test('exportStandaloneHtml supports narration slot and embedded audio timeline', async () => {
  const doc = {
    format: 'contextarium-workspace', version: 1,
    beats: [{ id: null, caption: 'Overview', narration: 'Welcome to the spatial explainer.' }],
    compositions: [card('intro')],
  };
  const silentHtml = await exportStandaloneHtml(doc);
  assert.match(silentHtml, /<!-- CONTEXTARIUM_NARRATION_SLOT -->/);
  assert.doesNotMatch(silentHtml, /id="contextarium-narration"/);
  const narratedHtml = await exportStandaloneHtml(doc, {
    src: 'data:audio/mpeg;base64,//uQxAAAA',
    total: 2.5,
    beats: [{ start: 0, end: 2.5 }],
  });
  assert.match(narratedHtml, /id="contextarium-narration"/);
  assert.match(narratedHtml, /window\.__CONTEXTARIUM_NARRATION__/);
  assert.match(narratedHtml, /#beat-play\[data-attract="true"\]/);
  assert.match(narratedHtml, /(?:function\s+dismissPlayAttract\(|const\s+dismissPlayAttract\s*=)/);
});

test('coordinator sanitizes dangling beat/link/focus targets on seed and preserves enrich flow', async () => {
  const workspace = new Workspace('sanitize', document());
  const jobs = [];
  const timings = [];
  const coordinator = new Coordinator({
    workspace, delay: 5, presentation: () => ({ follow: true, rendererId: 'v', epoch: 0 }),
    compose: (input, _signal, timing) => {
      jobs.push(input);
      timings.push(timing);
      if (input.request.stage === 'seed') {
        return {
          upsert: [card('overview')],
          remove: [],
          focusId: 'host',
          beats: [
            { id: null, caption: 'Whole system' },
            { id: 'host', caption: 'Inspect host (not yet created)' },
          ],
          links: [
            { from: 'overview', to: 'host', label: 'future' },
            { from: 'overview', to: 'overview', label: 'self' },
          ],
          followUp: 'Add host panel and full walkthrough',
        };
      }
      return {
        upsert: [card('host', { parent: 'overview' })],
        remove: [],
        focusId: 'host',
        beats: [
          { id: null, caption: 'Whole system' },
          { id: 'host', caption: 'Inspect host' },
        ],
        links: [{ from: 'overview', to: 'host', label: 'drives' }],
        followUp: null,
      };
    },
  });
  coordinator.request('Build a 4-5 stop walkthrough');
  for (let tries = 0; tries < 80 && workspace.snapshot().revision < 2; tries++) await wait(5);
  assert.equal(jobs.length, 2);
  assert.equal(workspace.snapshot().revision, 2);
  assert.deepEqual(timings[0].sanitized, { focusId: 'host', beats: 1, links: 2 });
  assert.deepEqual(workspace.export().compositions.map(c => c.id), ['overview', 'host']);
  assert.equal(workspace.export().beats.length, 2);
  assert.equal(workspace.export().links.length, 1);

  // When every proposed beat is dangling, sanitizeCandidate falls back to null instead of clearing existing beats.
  const onlyDangling = sanitizeCandidate({
    upsert: [], remove: [], focusId: null,
    beats: [{ id: 'missing', caption: 'Ghost' }], links: [{ from: 'overview', to: 'missing', label: '' }],
  }, workspace.snapshot());
  assert.equal(onlyDangling.candidate.beats, null);
  assert.equal(onlyDangling.candidate.links, null);
  assert.deepEqual(onlyDangling.sanitized, { beats: 1, links: 1 });
  coordinator.close();
});

test('explicit visualizations are not invalidated as stale by triggering turns under automatic mode', async () => {
  const workspace = new Workspace('explicit-auto', document());
  const jobs = [];
  const completions = [];
  const coordinator = new Coordinator({
    workspace, delay: 5, presentation: () => ({ follow: false }),
    compose: (input, signal) => new Promise(resolve => {
      jobs.push({ input, signal });
      completions.push(resolve);
    }),
  });
  const until = async predicate => {
    for (let tries = 0; tries < 70; tries++) {
      if (predicate()) return;
      await wait(5);
    }
    throw new Error('Timed out');
  };
  coordinator.configure('always');
  // /cx-brief, /cx-lab, /cx-compare, and /cx commands are ignored by observe().
  coordinator.observe({ user: '/cx-brief explain consensus', assistant: 'Queued.' });
  coordinator.observe({ user: '/cx-lab queue backlog', assistant: 'Queued.' });
  coordinator.observe({ user: '/cx-compare REST vs GraphQL', assistant: 'Queued.' });
  coordinator.observe({ user: '/cx map the service', assistant: 'Queued.' });
  await wait(30);
  assert.equal(jobs.length, 0);

  // Plain visualization request while automatic mode is always must not bump freshness and cause a duplicate run.
  coordinator.request('Visualize the ring buffer');
  await until(() => jobs.length === 1);
  coordinator.observe({ user: 'Visualize the ring buffer', assistant: 'Queued a ring buffer diagram.' });
  completions[0](delta([card('ring-buffer')]));
  await until(() => workspace.snapshot().revision === 1);
  await wait(30);
  assert.equal(jobs.length, 1);
  assert.deepEqual(workspace.export().compositions.map(c => c.id), ['ring-buffer']);

  // A handled turn from observeForeground().markHandled() never schedules a duplicate run even after fast explicit completion.
  coordinator.observe({ user: 'Compare queues and streams', assistant: 'Queued.', handled: true });
  await wait(30);
  assert.equal(jobs.length, 1);
  coordinator.close();
});

test('PR watcher distinguishes GitHub 401/404 from bridge closure and paginates to newest comments and reviews', async () => {
  // GitHub 404 under --once must reject and report PR sync error instead of exiting 0 as "bridge closed".
  const gh404Calls = [];
  const gh404Errors = [];
  await assert.rejects(() => watchPr({
    target: 'acme/app#99999', once: true, baseUrl: 'http://127.0.0.1:9999/api', token: 'tok',
    api: async (_u, _t, path, body) => { gh404Calls.push({ path, body }); return {}; },
    runGh: () => { const err = new Error('not found'); err.stderr = 'gh: Not Found (HTTP 404)\n'; throw err; },
    onError: msg => gh404Errors.push(msg),
  }), /HTTP 404/);
  assert.equal(gh404Errors.length, 1);
  assert.equal(gh404Calls.some(c => c.path === 'status' && c.body.kind === 'error'), true);

  // GitHub 401 in continuous mode counts failures and shows error toast instead of exiting as bridge closed.
  const gh401Api = [];
  const gh401Errors = [];
  await watchPr({
    target: 'acme/app#42', once: false, maxPolls: 2, errorThreshold: 2,
    baseUrl: 'http://127.0.0.1:9999/api', token: 'tok', sleep: async () => {},
    api: async (_u, _t, path, body) => { gh401Api.push({ path, body }); return {}; },
    runGh: () => { const err = new Error('unauth'); err.stderr = 'gh: Unauthorized (HTTP 401)\n'; throw err; },
    onError: msg => gh401Errors.push(msg),
  });
  assert.equal(gh401Errors.length, 2);
  assert.equal(gh401Api.some(c => c.path === 'status' && c.body.kind === 'error'), true);

  // Genuine bridge 401 in continuous mode exits cleanly without throwing.
  let bridgePolls = 0;
  await watchPr({
    target: 'acme/app#42', once: false, maxPolls: 5,
    baseUrl: 'http://127.0.0.1:9999/api', token: 'tok', sleep: async () => {},
    api: async () => { bridgePolls++; const err = new Error('Unauthorized external bridge token'); err.status = 401; throw err; },
    runGh: () => { throw new Error('should not run after bridge 401'); },
    onError: () => { throw new Error('should not call onError on bridge close'); },
  });
  assert.equal(bridgePolls, 1);

  // Pagination: Link rel="last" fetches the newest page of comments/reviews and sort=created&direction=desc fetches newest inline comments.
  const requestedEndpoints = [];
  const commits = [];
  const prPayload = {
    number: 88, title: 'Busy PR', state: 'open', draft: false, comments: 102, review_comments: 30,
    user: { login: 'dev' }, head: { ref: 'busy', sha: '1234567890' }, base: { ref: 'main' },
    additions: 10, deletions: 2,
  };
  const runGh = args => {
    const endpoint = args[2];
    requestedEndpoints.push(endpoint);
    if (endpoint === 'repos/acme/app/pulls/88') {
      return `HTTP/2.0 200 OK\r\netag: W/"pr"\r\n\r\n${JSON.stringify(prPayload)}`;
    }
    if (endpoint.includes('/files')) return 'HTTP/2.0 200 OK\r\netag: W/"f"\r\n\r\n[]';
    if (endpoint.includes('/check-runs')) return 'HTTP/2.0 200 OK\r\netag: W/"c"\r\n\r\n{"check_runs":[]}';
    if (endpoint === 'repos/acme/app/pulls/88/reviews?per_page=100') {
      return 'HTTP/2.0 200 OK\r\netag: W/"r1"\r\nlink: <https://api.github.com/repositories/1/pulls/88/reviews?per_page=100&page=2>; rel="last"\r\n\r\n' +
        JSON.stringify([{ id: 1, user: { login: 'old-rev' }, state: 'COMMENTED', body: 'Old review', submitted_at: '2026-11-01T00:00:00Z' }]);
    }
    if (endpoint === 'repos/acme/app/pulls/88/reviews?per_page=100&page=2') {
      return 'HTTP/2.0 200 OK\r\netag: W/"r2"\r\n\r\n' +
        JSON.stringify([{ id: 101, user: { login: 'new-rev' }, state: 'APPROVED', body: 'Newest review on page 2', submitted_at: '2026-11-29T20:00:00Z' }]);
    }
    if (endpoint === 'repos/acme/app/issues/88/comments?per_page=100') {
      return 'HTTP/2.0 200 OK\r\netag: W/"ic1"\r\nlink: <https://api.github.com/repositories/1/issues/88/comments?per_page=100&page=2>; rel="last"\r\n\r\n' +
        JSON.stringify([{ id: 1, user: { login: 'old-user' }, body: 'Old comment #1', created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z' }]);
    }
    if (endpoint === 'repos/acme/app/issues/88/comments?per_page=100&page=2') {
      return 'HTTP/2.0 200 OK\r\netag: W/"ic2"\r\n\r\n' +
        JSON.stringify([{ id: 102, user: { login: 'new-user' }, body: 'Newest issue comment on page 2', created_at: '2026-11-29T21:00:00Z', updated_at: '2026-11-29T21:00:00Z' }]);
    }
    if (endpoint === 'repos/acme/app/pulls/88/comments?sort=created&direction=desc&per_page=100') {
      // Returned newest-first; buildPrCandidate must keep the newest item at index 0, not slice(-5).
      return 'HTTP/2.0 200 OK\r\netag: W/"rc1"\r\n\r\n' + JSON.stringify([
        { id: 30, user: { login: 'inline-new' }, path: 'a.mjs', line: 10, body: 'Newest inline comment', created_at: '2026-11-29T22:00:00Z', updated_at: '2026-11-29T22:00:00Z' },
        ...Array.from({ length: 10 }, (_, i) => ({
          id: i + 1, user: { login: 'inline-old' }, path: 'a.mjs', line: i + 1, body: 'Old inline ' + i,
          created_at: `2026-11-01T00:0${i}:00Z`, updated_at: `2026-11-01T00:0${i}:00Z`,
        })),
      ]);
    }
    throw new Error('Unexpected endpoint: ' + endpoint);
  };
  await watchPr({
    target: 'acme/app#88', once: true, baseUrl: 'http://127.0.0.1:9999/api', token: 'tok',
    api: async (_u, _t, path, body) => { if (path === 'commit') commits.push(body); return { status: 'committed', revision: 1 }; },
    runGh,
  });
  assert.equal(commits.length, 1);
  const activityHtml = commits[0].upsert.find(c => c.id === 'pr-88-activity').html;
  assert.match(activityHtml, /Newest inline comment/);
  assert.match(activityHtml, /Newest issue comment on page 2/);
  assert.match(activityHtml, /Newest review on page 2/);
  assert.ok(requestedEndpoints.includes('repos/acme/app/pulls/88/reviews?per_page=100&page=2'));
  assert.ok(requestedEndpoints.includes('repos/acme/app/issues/88/comments?per_page=100&page=2'));
  assert.ok(requestedEndpoints.includes('repos/acme/app/pulls/88/comments?sort=created&direction=desc&per_page=100'));
});

test('all bundled SKILL.md files have valid YAML frontmatter and expose only the cx* slash family', async () => {
  for (const rel of ['../skills/', '../.agents/skills/']) {
    const skillsRoot = new URL(rel, import.meta.url);
    const dirs = (await readdir(skillsRoot, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort();
    assert.ok(dirs.includes('cx'), `${rel}cx skill must exist`);
    const userInvocable = [];
    for (const dir of dirs) {
      const raw = await readFile(new URL(dir + '/SKILL.md', skillsRoot), 'utf8');
      const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
      assert.ok(match, `${rel}${dir}/SKILL.md must start with YAML frontmatter`);
      const fields = {};
      for (const line of match[1].split(/\r?\n/)) {
        if (!line.trim()) continue;
        const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
        assert.ok(kv, `${rel}${dir}/SKILL.md has malformed frontmatter line: ${line}`);
        const [, key, rawVal] = kv;
        const quoted = (rawVal.startsWith('"') && rawVal.endsWith('"')) || (rawVal.startsWith("'") && rawVal.endsWith("'"));
        if (!quoted) {
          assert.ok(!rawVal.includes(': '), `${rel}${dir}/SKILL.md frontmatter key "${key}" contains unquoted ": " which breaks YAML parsers`);
        }
        fields[key] = quoted ? rawVal.slice(1, -1) : rawVal;
      }
      assert.equal(fields.name, dir, `${rel}${dir}/SKILL.md name must match directory`);
      assert.ok(fields.description && fields.description.length > 10, `${rel}${dir}/SKILL.md must have a description`);
      if (raw.includes('open_canvas')) {
        assert.ok(raw.includes('canvasOpen') && raw.includes('recommendedInstanceId'),
          `${rel}${dir}/SKILL.md must check canvasOpen and reuse recommendedInstanceId to prevent duplicate canvas tabs`);
      }
      if (fields['user-invocable'] !== 'false') userInvocable.push(fields.name);
    }
    assert.ok(userInvocable.every(name => name === 'cx' || name.startsWith('cx-')),
      `Only the cx* family should be user-invocable in ${rel}: ` + JSON.stringify(userInvocable));
    assert.ok(userInvocable.includes('cx'));
    assert.ok(!dirs.includes('contextarium'), `redundant ${rel}contextarium directory should be removed`);
  }
  const guideText = await readFile(new URL('../runtime/AUTHORING.md', import.meta.url), 'utf8');
  assert.match(guideText, /^# Author a Contextarium workspace/);
});

test('named board store saves, lists, loads, deletes safely and rejects path traversal', async () => {
  assert.throws(() => sanitizeBoardName('../escape'), /traversal|separators/);
  assert.throws(() => sanitizeBoardName('a/b'), /separators/);
  assert.throws(() => sanitizeBoardName('   '), /empty/);
  assert.equal(sanitizeBoardName('Architecture Map #1').slug, 'architecture-map-1');

  const dir = await mkdtemp(join(tmpdir(), 'contextarium-boards-test-'));
  try {
    const ws = new Workspace('board-unit');
    ws.commit(ws.ticket(), {
      upsert: [{ id: 'arch-1', title: 'Core', x: 0, y: 0, width: 320, height: 180, html: '<p>Core</p>' }],
      remove: [],
      beats: [{ id: 'arch-1', caption: 'Core overview' }],
    });
    const saved = saveBoard('Architecture Map', ws.export(), { boardsDir: dir });
    assert.equal(saved.name, 'architecture-map');
    assert.equal(saved.panelCount, 1);
    assert.equal(saved.beatCount, 1);

    const listed = listBoards({ boardsDir: dir });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].title, 'Architecture Map');

    const loaded = loadBoard('Architecture Map', { boardsDir: dir });
    assert.equal(loaded.workspace.compositions[0].id, 'arch-1');

    assert.deepEqual(deleteBoard('architecture-map', { boardsDir: dir }), { deleted: true, name: 'architecture-map' });
    assert.equal(listBoards({ boardsDir: dir }).length, 0);
    assert.throws(() => loadBoard('architecture-map', { boardsDir: dir }), /No saved board/);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

test('sanitizeCandidate and Workspace.commit protect pinned panels from removal', () => {
  const { candidate: sanitizedWithPins, sanitized: pinMeta } = sanitizeCandidate(
    { upsert: [], remove: ['pinned-a', 'normal-b'], focusId: null },
    { compositions: [card('pinned-a'), card('normal-b')] },
    { pinnedIds: ['pinned-a'] },
  );
  assert.deepEqual(sanitizedWithPins.remove, ['normal-b']);
  assert.deepEqual(pinMeta.pinnedRemoved, ['pinned-a']);

  const ws = new Workspace('pin-enforce-test');
  ws.commit(ws.ticket(), { upsert: [card('pinned-a'), card('normal-b')], remove: [] });
  const res = ws.commit(
    ws.ticket(),
    { upsert: [{ ...card('pinned-a'), title: 'Updated Pinned' }], remove: ['pinned-a', 'normal-b'] },
    { pinnedIds: ['pinned-a'] },
  );
  assert.equal(res.status, 'committed');
  assert.deepEqual(res.pinnedSkipped, ['pinned-a']);
  const ids = ws.snapshot().compositions.map(c => c.id);
  assert.deepEqual(ids, ['pinned-a', 'normal-b'].filter(id => id !== 'normal-b'));
  assert.equal(ws.snapshot().compositions[0].title, 'Updated Pinned');
});

test('per-panel narration and explicit branching choices validate, sanitize, and prune dangling targets', async () => {
  const ws = new Workspace('branch-test');
  const commit = ws.commit(ws.ticket(), {
    upsert: [
      {
        ...card('hub'),
        title: 'Decision Hub',
        narration: 'Choose which subsystem to explore next.',
        choices: [{ id: 'branch-a', label: 'Explore A' }, { targetId: 'branch-b' }, { id: null }],
      },
      { ...card('branch-a'), title: 'Branch Alpha', narration: 'Welcome to Branch Alpha.' },
      { ...card('branch-b'), title: 'Branch Beta', narration: 'Welcome to Branch Beta.' },
    ],
    remove: [],
    beats: [
      { id: 'hub', caption: 'Pick a path', choices: [{ id: 'branch-a', label: 'Go Alpha' }, { id: 'branch-b' }] },
      { id: 'branch-a', caption: 'Alpha deep dive' },
    ],
  });
  assert.equal(commit.status, 'committed');
  const exported = ws.export();
  const hub = exported.compositions.find(c => c.id === 'hub');
  assert.equal(hub.narration, 'Choose which subsystem to explore next.');
  assert.deepEqual(hub.choices, [
    { id: 'branch-a', label: 'Explore A' },
    { id: 'branch-b', label: 'Branch Beta' },
    { id: null, label: 'Overview' },
  ]);
  assert.deepEqual(exported.beats[0].choices, [
    { id: 'branch-a', label: 'Go Alpha' },
    { id: 'branch-b', label: 'Branch Beta' },
  ]);

  // Unknown choice targets are rejected by Workspace.
  assert.throws(() => ws.commit(ws.ticket(), {
    upsert: [{ ...card('branch-a'), choices: [{ id: 'missing-panel', label: 'Bad' }] }],
    remove: [],
  }), /Unknown choice target/);

  // Removing a target panel prunes dangling choice entries on both compositions and beats.
  const pruned = ws.commit(ws.ticket(), { upsert: [], remove: ['branch-b'] });
  assert.equal(pruned.status, 'committed');
  const afterRemove = ws.export();
  assert.deepEqual(afterRemove.compositions.find(c => c.id === 'hub').choices, [
    { id: 'branch-a', label: 'Explore A' },
    { id: null, label: 'Overview' },
  ]);
  assert.deepEqual(afterRemove.beats[0].choices, [{ id: 'branch-a', label: 'Go Alpha' }]);

  // sanitizeCandidate strips dangling choice targets without failing the commit.
  const { candidate: sanitized, sanitized: meta } = sanitizeCandidate(
    {
      upsert: [{ ...card('hub'), choices: [{ id: 'branch-a', label: 'Keep' }, { id: 'ghost', label: 'Drop' }] }],
      remove: [],
      beats: [{ id: 'hub', caption: 'Hub', choices: [{ id: 'branch-a', label: 'Keep' }, { targetId: 'ghost' }] }],
    },
    ws.snapshot(),
  );
  assert.equal(meta.choices, 2);
  assert.deepEqual(sanitized.upsert[0].choices, [{ id: 'branch-a', label: 'Keep' }]);
  assert.deepEqual(sanitized.beats[0].choices, [{ id: 'branch-a', label: 'Keep' }]);

  // Standalone narrated HTML includes per-panel narration map and choice UI hooks.
  const html = await exportStandaloneHtml(afterRemove, {
    src: 'data:audio/mpeg;base64,//uQxAAAA',
    total: 4,
    beats: [{ start: 0, end: 2 }, { start: 2, end: 4 }],
    panels: { hub: { start: 0, end: 2 }, 'branch-a': { start: 2, end: 4 } },
  });
  assert.match(html, /id="story-choices"/);
  assert.match(html, /(?:function\s+presentChoices\(|const\s+presentChoices\s*=)/);
  assert.match(html, /(?:function\s+playPanel\(|const\s+playPanel\s*=)/);
  assert.match(html, /"panels":\{"hub":\{"start":0,"end":2\}/);
});

test('environment.mjs planFlight and interpolateCamera compute scale-weighted flights', () => {
  const shortHop = planFlight({ x: 0, y: 0, zoom: 1 }, { x: 120, y: 40, zoom: 1 });
  assert.equal(shortHop.arc, 0);
  assert.ok(shortHop.duration >= 500 && shortHop.duration <= 900);

  const deepZoom = planFlight({ x: 0, y: 0, zoom: 0.4 }, { x: 2400, y: 1200, zoom: 3.2 });
  assert.ok(deepZoom.arc > 0.2);
  assert.ok(deepZoom.duration > shortHop.duration);

  const mid = interpolateCamera({ x: 0, y: 0, zoom: 0.5 }, { x: 1000, y: 0, zoom: 2.5 }, 0.5, deepZoom.arc, 0.002);
  assert.ok(mid.x > 500 && mid.x < 1000, 'inverse-zoom weighting leads position smoothly toward zoomed-in target: ' + mid.x);
  assert.ok(mid.zoom < Math.exp((Math.log(0.5) + Math.log(2.5)) / 2), 'arc dips zoom slightly at midpoint');

  const end = interpolateCamera({ x: 0, y: 0, zoom: 0.5 }, { x: 1000, y: 0, zoom: 2.5 }, 1, deepZoom.arc, 0.002);
  assert.equal(end.x, 1000);
  assert.ok(Math.abs(end.zoom - 2.5) < 1e-6);
});

test('Workspace.commit validates optional beat reveal, step, focusSelector, and region fields', () => {
  const ws = new Workspace('beat-subframe');
  const ok = ws.commit(ws.ticket(), {
    upsert: [card('diagram', { width: 800, height: 500 })],
    remove: [],
    beats: [
      { id: 'diagram', caption: 'Step 1', reveal: 1, step: 1, focusSelector: '.step-a' },
      { id: 'diagram', caption: 'Step 2', reveal: 2, step: 'retry', region: { x: 0.1, y: 0.2, width: 0.4, height: 0.5 } },
    ],
  });
  assert.equal(ok.status, 'committed');
  const exported = ws.export();
  assert.equal(exported.beats[0].reveal, 1);
  assert.equal(exported.beats[0].step, '1');
  assert.equal(exported.beats[0].focusSelector, '.step-a');
  assert.equal(exported.beats[1].step, 'retry');
  assert.deepEqual(exported.beats[1].region, { x: 0.1, y: 0.2, width: 0.4, height: 0.5 });

  assert.throws(() => ws.commit(ws.ticket(), {
    upsert: [], remove: [],
    beats: [{ id: 'diagram', caption: 'Bad reveal', reveal: 0 }],
  }), /Invalid beat reveal/);

  assert.throws(() => ws.commit(ws.ticket(), {
    upsert: [], remove: [],
    beats: [{ id: 'diagram', caption: 'Bad region', region: { x: 0.8, y: 0, width: 0.5, height: 0.5 } }],
  }), /exceeds panel bounds/);
});

test('environment.mjs keeps calm dust dots on manual zoom and restricts streaks to flights', () => {
  const prevDpr = globalThis.devicePixelRatio;
  const prevDoc = globalThis.document;
  globalThis.devicePixelRatio = 1;
  globalThis.document = /** @type {any} */ ({ documentElement: { dataset: { theme: 'high-contrast' } } });
  try {
    const strokes = [];
    let arcs = 0;
    const ctx = {
      setTransform() {},
      clearRect() {},
      beginPath() {},
      moveTo(x, y) { this._mx = x; this._my = y; },
      lineTo(x, y) { strokes.push({ dx: x - this._mx, dy: y - this._my }); },
      stroke() {},
      arc() { arcs++; },
      fill() {},
    };
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    const draw = createBackdrop(canvas);

    // Prime previous camera frame.
    draw({ x: 0, y: 0, zoom: 1 }, 1280, 800, 0, 0, false, false);
    strokes.length = 0;
    arcs = 0;

    // Rapid manual mouse-wheel zoom + cursor-anchor shift (flying = false) must produce zero lightspeed streaks.
    draw({ x: 240, y: -180, zoom: 2.2 }, 1280, 800, 0, 0, false, false);
    assert.equal(strokes.length, 0, 'manual wheel zoom must not emit radial dust streaks');
    assert.ok(arcs > 0, 'manual wheel zoom still renders calm dust dots');

    // Programmatic camera flight (flying = true) draws bounded pan-aligned streaks.
    strokes.length = 0;
    draw({ x: 640, y: -180, zoom: 2.2 }, 1280, 800, 0, 0, true, false);
    assert.ok(strokes.length > 0, 'smooth programmatic flight emits subtle motion streaks');
    assert.ok(strokes.every(s => Math.hypot(s.dx, s.dy) <= 23), 'flight streaks stay cleanly bounded');
  } finally {
    if (prevDpr === undefined) delete globalThis.devicePixelRatio;
    else globalThis.devicePixelRatio = prevDpr;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('external loopback bridge supports /api/compose, /api/capture auth/origin guards, and 501 when unconfigured', async () => {
  const { startWorkspaceServer } = await import('../runtime/server.mjs');
  const wsUnconfigured = new Workspace('compose-501');
  const srvUnconfigured = await startWorkspaceServer({
    workspace: wsUnconfigured,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
    onImport: () => {},
    onPresentation: () => {},
  });
  const unconfBridge = srvUnconfigured.configureBridge(true);
  try {
    const info501 = await (await fetch(unconfBridge.url + '/workspace', {
      headers: { Authorization: 'Bearer ' + unconfBridge.token },
    })).json();
    assert.deepEqual(info501.capabilities, { capture: true, compose: false });

    const res501 = await fetch(unconfBridge.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + unconfBridge.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: 'Draw architecture' }),
    });
    assert.equal(res501.status, 501);
  } finally {
    srvUnconfigured.close();
    wsUnconfigured.close();
  }

  const ws = new Workspace('compose-ok');
  const composeCalls = [];
  const srv = await startWorkspaceServer({
    workspace: ws,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
    onImport: () => {},
    onPresentation: () => {},
    onCompose: req => {
      composeCalls.push(req);
      return { jobId: 'job-1' };
    },
    composeStatus: () => ({ busy: true, label: 'Draw architecture' }),
    captureView: async ({ targetId, width, height, format }) => ({
      format, mimeType: 'image/' + format, width, height, targetId, bytes: 12, dataBase64: 'AAAA', consoleErrors: [],
    }),
  });
  const bridge = srv.configureBridge(true);
  try {
    const info = await (await fetch(bridge.url + '/workspace', {
      headers: { Authorization: 'Bearer ' + bridge.token },
    })).json();
    assert.deepEqual(info.capabilities, { capture: true, compose: true });
    assert.deepEqual(info.compose, { busy: true, label: 'Draw architecture' });

    assert.equal((await fetch(bridge.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridge.token, 'Content-Type': 'application/json', Origin: 'http://evil.local' },
      body: JSON.stringify({ intent: 'Blocked' }),
    })).status, 403);
    assert.equal((await fetch(bridge.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong', 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: 'Blocked' }),
    })).status, 401);
    assert.equal((await fetch(bridge.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridge.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: '   ' }),
    })).status, 400);

    const queued = await fetch(bridge.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridge.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: 'Draw architecture', command: 'brief', strategy: 'parallel' }),
    });
    assert.equal(queued.status, 202);
    assert.deepEqual(await queued.json(), { status: 'queued', jobId: 'job-1' });
    assert.deepEqual(composeCalls[0], { intent: 'Draw architecture', context: '', command: 'brief', strategy: 'parallel' });

    const capRes = await fetch(bridge.url + '/capture', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridge.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ width: 640, height: 420, format: 'png' }),
    });
    assert.equal(capRes.status, 200);
    assert.equal((await capRes.json()).bytes, 12);

    srv.configureBridge(false);
    assert.equal((await fetch(bridge.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridge.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: 'After close' }),
    })).status, 404);
  } finally {
    srv.close();
    ws.close();
  }
});

test('openCdpWebSocket fallback client handles RFC 6455 handshake, masked send, ping, and large payloads on Node 20', async () => {
  const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
  const decodeFrame = buf => {
    const opcode = buf[0] & 0x0f;
    const masked = (buf[1] & 0x80) !== 0;
    let len = buf[1] & 0x7f;
    let offset = 2;
    if (len === 126) { len = buf.readUInt16BE(2); offset = 4; }
    const mask = masked ? buf.subarray(offset, offset + 4) : null;
    if (masked) offset += 4;
    if (buf.length < offset + len) return null;
    const out = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) out[i] = mask ? (buf[offset + i] ^ mask[i & 3]) : buf[offset + i];
    return { opcode, payload: out, bytes: offset + len };
  };
  const encodeServerText = text => {
    const data = Buffer.from(text, 'utf8');
    if (data.length < 126) return Buffer.concat([Buffer.from([0x81, data.length]), data]);
    const hdr = Buffer.allocUnsafe(4);
    hdr[0] = 0x81; hdr[1] = 126; hdr.writeUInt16BE(data.length, 2);
    return Buffer.concat([hdr, data]);
  };

  const server = createServer();
  const seenPongs = [];
  server.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(String(req.headers['sec-websocket-key']) + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.write(Buffer.from([0x89, 0x02, 0x68, 0x69])); // ping "hi"
    let pending = Buffer.alloc(0);
    socket.on('data', chunk => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= 2) {
        const frame = decodeFrame(pending);
        if (!frame) break;
        pending = pending.subarray(frame.bytes);
        if (frame.opcode === 0xA) seenPongs.push(frame.payload.toString('utf8'));
        else if (frame.opcode === 0x1) socket.write(encodeServerText('echo:' + frame.payload.toString('utf8')));
        else if (frame.opcode === 0x8) socket.end();
      }
    });
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const socket = await openCdpWebSocket(`ws://127.0.0.1:${port}/devtools/page/1`, { forceFallback: true });
  try {
    const messages = [];
    socket.addEventListener('message', ev => messages.push(ev.data));
    const largeText = 'x'.repeat(300);
    socket.send('hello');
    socket.send(largeText);
    for (let i = 0; i < 40 && messages.length < 2; i++) await wait(15);
    assert.deepEqual(messages, ['echo:hello', 'echo:' + largeText]);
    assert.deepEqual(seenPongs, ['hi']);
  } finally {
    socket.close();
    server.close();
  }
});

test('Safe Review Companion renders adaptive layout, Live/Snapshot badges, ANSI-stripped CI log tails, Copy-for-chat prompts, and prContext', async () => {
  // Template loader caches extracted CSS/JS files cleanly.
  const panelJs = loadTemplate('pr-panel.js');
  assert.equal(panelJs, loadTemplate('pr-panel.js'));
  assert.match(panelJs, /navigator\.clipboard/);
  assert.doesNotMatch(panelJs, /fetch\(|post\(/);

  // ANSI stripping keeps last non-empty lines and bounds char count.
  const stripped = stripAnsiAndTail('\u001b[31mERR!\u001b[0m line1\n\nline2\n\u001b[32mline3\u001b[0m', { maxLines: 2, maxChars: 100 });
  assert.equal(stripped, 'line2\nline3');

  // Compact layout when <= 5 files and 0 failed checks + Snapshot badge + auto-open small diff.
  const compact = buildPrCandidate({
    repo: 'acme/app',
    pr: {
      number: 5, title: 'Tight bugfix', state: 'open', draft: false,
      user: { login: 'alice' }, head: { ref: 'fix', sha: 'abc1234' }, base: { ref: 'main' },
    },
    files: [{ filename: 'src/a.mjs', additions: 4, deletions: 2, patch: '@@ -1 +1 @@\n-old\n+new' }],
    checkRuns: [{ id: 10, name: 'unit', status: 'completed', conclusion: 'success' }],
  }, null, { mode: 'snapshot' });
  const compactSummary = compact.candidate.upsert.find(c => c.id === 'pr-5-summary');
  const compactArea = compact.candidate.upsert.find(c => c.id === 'pr-5-area-src');
  assert.match(compactSummary.html, /data-layout="compact"/);
  assert.match(compactSummary.html, /pr-mode--snapshot">Snapshot</);
  assert.match(compactArea.html, /<details class="fdiff" open>/);
  assert.equal(compact.meta.prContext.layoutMode, 'compact');
  assert.equal(compact.meta.prContext.mode, 'snapshot');

  // watchPr live mode + best-effort CI job log excerpt + Copy for chat buttons + prContext payload.
  const commits = [];
  const runGh = args => {
    const endpoint = args[2] ?? args[1];
    if (endpoint === 'repos/acme/app/pulls/91') {
      return 'HTTP/2.0 200 OK\r\netag: W/"pr"\r\n\r\n' + JSON.stringify({
        number: 91, title: 'Fix CI failure', state: 'open', draft: false,
        html_url: 'https://github.com/acme/app/pull/91',
        user: { login: 'dev' }, head: { ref: 'ci-fix', sha: 'deadbeef1' }, base: { ref: 'main' },
      });
    }
    if (endpoint.includes('/files')) return 'HTTP/2.0 200 OK\r\netag: W/"f"\r\n\r\n[]';
    if (endpoint.includes('/check-runs')) {
      return 'HTTP/2.0 200 OK\r\netag: W/"c"\r\n\r\n' + JSON.stringify({
        check_runs: [
          { id: 5001, name: 'test-suite', status: 'completed', conclusion: 'failure', details_url: 'https://github.com/acme/app/actions/runs/1/jobs/5001' },
          { id: 5002, name: 'missing-log', status: 'completed', conclusion: 'failure', details_url: 'https://github.com/acme/app/actions/runs/1/jobs/5002' },
        ],
      });
    }
    if (endpoint === 'repos/acme/app/actions/jobs/5001/logs') {
      return '\u001b[31mAssertionError: expected 1 to equal 2\u001b[0m\nat tests/unit.mjs:42:5';
    }
    if (endpoint === 'repos/acme/app/actions/jobs/5002/logs') {
      throw new Error('404 Not Found');
    }
    return 'HTTP/2.0 200 OK\r\netag: W/"empty"\r\n\r\n' + JSON.stringify(
      endpoint.includes('pulls/91/comments')
        ? [{ id: 1, user: { login: 'rev' }, path: 'src/a.mjs', line: 9, body: 'Please guard null here', created_at: '2026-12-10T10:00:00Z' }]
        : [],
    );
  };
  await watchPr({
    target: 'acme/app#91', intervalSec: 20, once: false, maxPolls: 1,
    baseUrl: 'http://127.0.0.1:9999/api', token: 'tok',
    api: async (_u, _t, path, body) => { if (path === 'commit') commits.push(body); return { status: 'committed', revision: 1 }; },
    runGh,
  });
  assert.equal(commits.length, 1);
  const fullSummary = commits[0].upsert.find(c => c.id === 'pr-91-summary');
  const fullChecks = commits[0].upsert.find(c => c.id === 'pr-91-checks');
  const fullActivity = commits[0].upsert.find(c => c.id === 'pr-91-activity');
  assert.match(fullSummary.html, /Live · 20s/);
  assert.match(fullChecks.html, /<details class="ci-log">/);
  assert.match(fullChecks.html, /AssertionError: expected 1 to equal 2/);
  assert.match(fullChecks.html, /data-copy-prompt="/);
  assert.match(fullChecks.js, /navigator\.clipboard/);
  assert.match(fullActivity.html, /data-copy-prompt="/);
  assert.equal(commits[0].prContext.number, 91);
  assert.equal(commits[0].prContext.failedChecks.length, 2);
  assert.match(commits[0].prContext.failedChecks[0].logTail, /AssertionError/);
  assert.equal(commits[0].prContext.openReviewComments.length, 1);
});

test('usage tracker meters AI runs and async detail without double counting and enforces opt-in budgets', () => {
  const tracker = createUsageTracker();
  assert.deepEqual(tracker.snapshot().budget, { maxRuns: null, maxNanoAiu: null, maxEstimatedTokens: null });
  assert.equal(tracker.checkBudget().allowed, true);

  const run1 = tracker.recordRun({
    runId: 'run-1',
    model: 'claude-haiku-4.5',
    status: 'completed',
    activeMs: 500,
    estimatedInputTokens: 900,
    estimatedOutputTokens: 300,
  });
  assert.equal(run1.estimatedTotalTokens, 1200);
  // Detail update for the same runId updates activeMs/nanoAiu delta and must NOT double-count model runs.
  assert.equal(tracker.recordRunDetail('run-1', {
    activeMs: 900,
    consumedNanoAiu: 450,
    agents: [{ model: 'claude-haiku-4.5', activeMs: 900, consumedNanoAiu: 450 }],
  }), true);
  assert.equal(tracker.recordRunDetail('run-1', {
    activeMs: 900,
    consumedNanoAiu: 450,
    agents: [{ model: 'claude-haiku-4.5', activeMs: 900, consumedNanoAiu: 450 }],
  }), true);

  const snap = tracker.snapshot();
  assert.equal(snap.runs, 1);
  assert.equal(snap.totalActiveMs, 900);
  assert.equal(snap.totalConsumedNanoAiu, 450);
  assert.equal(snap.totalEstimatedTokens, 1200);
  assert.equal(snap.byModel['claude-haiku-4.5'].runs, 1);
  assert.equal(snap.byModel['claude-haiku-4.5'].consumedNanoAiu, 450);

  // Enforce opt-in maxEstimatedTokens cap and allow clearing via 0/null.
  tracker.setBudget({ maxEstimatedTokens: 1200 });
  const gate = tracker.checkBudget();
  assert.equal(gate.allowed, false);
  assert.equal(gate.exceeded, 'maxEstimatedTokens');
  assert.match(formatUsageFooter(run1, tracker.snapshot()), /1\.2k est\. tokens this run .* 1\.2k session total \/ 1\.2k budget/);

  tracker.setBudget({ maxEstimatedTokens: 0 });
  assert.equal(tracker.checkBudget().allowed, true);
  assert.throws(() => tracker.setBudget({ maxRuns: -1 }), /positive number/);

  tracker.recordCommit({ panelsWritten: 3, sourceBytes: 2400 });
  assert.equal(tracker.snapshot().commitCount, 1);
  assert.equal(tracker.snapshot().panelsWritten, 3);
  tracker.reset();
  assert.equal(tracker.snapshot().runs, 0);
  assert.equal(tracker.snapshot().commitCount, 0);
});
