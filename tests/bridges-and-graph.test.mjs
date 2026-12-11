import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBenchmarkBrowser, poll } from '../dev/benchmark-browser.mjs';
import { captureCanvasView, findBrowserExecutable } from '../runtime/capture.mjs';
import {
  listActiveBridges,
  listBridgeManifests,
  loadBridgeManifest,
  readActiveBridge,
  registerActiveBridge,
  runBridge,
  saveBridgeManifest,
  touchActiveBridge,
  validateBridgeManifest,
} from '../runtime/bridges.mjs';
import { buildGraphCandidate, buildTableCandidate, buildTimelineCandidate, resolveOntology } from '../runtime/graph-renderer.mjs';
import { apiRequest } from '../runtime/push.mjs';
import { startWorkspaceServer } from '../runtime/server.mjs';
import { Workspace } from '../runtime/workspace.mjs';

const card = (id, props = {}) => ({ id, title: id, x: 0, y: 0, width: 200, height: 120, html: '<p>' + id + '</p>', ...props });

test('forgiving commit removals, beat targetId alias, and explicit beat validation errors', async () => {
  const workspace = new Workspace('forgiving', { format: 'contextarium-workspace', version: 1, compositions: [card('a'), card('b')] });

  // Strict default still throws on unknown removals and gives explicit guidance on bad beat targets.
  assert.throws(() => workspace.commit(workspace.ticket(), { upsert: [], remove: ['missing'] }), /Unknown or duplicate removal/);
  assert.throws(
    () => workspace.commit(workspace.ticket(), { upsert: [], remove: [], beats: [{ id: 'beat-1', caption: 'Bad' }] }),
    /beat\.id must match an existing or upserted composition ID/,
  );

  // targetId works as an alias for beat.id, and removeIfPresent skips missing IDs without throwing.
  const res = workspace.commit(workspace.ticket(), {
    upsert: [card('c')],
    remove: [],
    removeIfPresent: ['b', 'already-gone'],
    beats: [{ targetId: 'c', caption: 'Inspect C' }],
    focusId: 'c',
  });
  assert.deepEqual(res, { status: 'committed', revision: 1, skippedRemovals: ['already-gone'] });
  assert.deepEqual(workspace.export().compositions.map(c => c.id), ['a', 'c']);
  assert.deepEqual(workspace.export().beats, [{ id: 'c', caption: 'Inspect C' }]);

  // ignoreMissingRemovals over /api/commit works idempotently.
  const server = await startWorkspaceServer({
    workspace, activity: () => ({ kind: 'idle', text: '' }), onImport: () => {}, onPresentation: () => {},
  });
  server.open('view');
  try {
    const bridge = server.configureBridge(true);
    const apiRes = await apiRequest(bridge.url, bridge.token, 'commit', {
      upsert: [card('d')],
      remove: ['a', 'not-there'],
      ignoreMissingRemovals: true,
    });
    assert.equal(apiRes.status, 'committed');
    assert.deepEqual(apiRes.skippedRemovals, ['not-there']);
    assert.deepEqual(workspace.export().compositions.map(c => c.id), ['c', 'd']);
  } finally {
    server.close();
  }
});

test('ontology resolver, hybrid graph/table/timeline renderers, and persistent item-level diffs', () => {
  const ontology = resolveOntology({
    schema: { nodeTypes: ['Service', 'Database'], edgeTypes: ['CALLS'] },
    ontology: { nodes: { Service: { color: '#f0b44c', shape: 'hexagon' } } },
    nodes: [{ id: 'n1', type: 'Service' }, { id: 'n2', type: 'Queue' }],
    edges: [{ from: 'n1', to: 'n2', type: 'PUBLISHES' }],
  });
  assert.equal(ontology.nodes.Service.color, '#f0b44c');
  assert.equal(ontology.nodes.Service.shape, 'hexagon');
  // Newly discovered type gets a deterministic accessible color + shape pairing.
  assert.match(ontology.nodes.Queue.color, /^#[0-9a-f]{6}$/i);
  assert.ok(ontology.nodes.Queue.shape);
  assert.deepEqual(ontology.nodes.Queue, resolveOntology({ nodes: [{ id: 'x', type: 'Queue' }] }).nodes.Queue);

  const first = buildGraphCandidate({
    nodes: [
      { id: 'svc-api', type: 'Service', name: 'API Gateway', summary: 'Entry point', source: 'prod' },
      { id: 'db-main', type: 'Database', name: 'Primary DB', summary: 'Postgres store' },
    ],
    edges: [{ from: 'svc-api', to: 'db-main', type: 'DEPENDS_ON' }],
  }, { namespace: 'kg', title: 'Service Map', ontology: { nodes: { Service: { color: '#f0b44c', shape: 'hexagon' } } } });

  const workspace = new Workspace('graph-test');
  assert.equal(workspace.commit(workspace.ticket(), first.candidate).status, 'committed');
  assert.equal(workspace.export().compositions.length, 3); // hero + 2 type panels
  assert.equal(workspace.export().links.length, 2);
  assert.equal(workspace.export().beats.at(-1).id, null); // ends back on overview

  // Second poll adds a new node, updates an existing node, and removes Database panel -> persistent diff cues + removeIfPresent.
  const second = buildGraphCandidate({
    nodes: [
      { id: 'svc-api', type: 'Service', name: 'API Gateway v2', summary: 'Updated entry point' },
      { id: 'q-jobs', type: 'Queue', name: 'Job Queue', summary: 'Async workers' },
    ],
    edges: [{ from: 'svc-api', to: 'q-jobs', type: 'ENQUEUES' }],
  }, { namespace: 'kg', title: 'Service Map' }, first.meta);

  assert.equal(second.diff.added, 1);
  assert.equal(second.diff.changed, 1);
  assert.equal(second.diff.removed, 1);
  assert.deepEqual(second.candidate.removeIfPresent, ['kg-type-Database']);
  const hero = second.candidate.upsert.find(c => c.id === 'kg-hero');
  assert.match(hero.html, /Since last sync:/);
  assert.match(hero.html, /\+1 entity/);
  const queuePanel = second.candidate.upsert.find(c => c.id === 'kg-type-Queue');
  assert.match(queuePanel.html, /ct-lod-stack/);
  assert.match(queuePanel.html, /class="rec-tag">NEW</);
  assert.equal(workspace.commit(workspace.ticket(), second.candidate).status, 'committed');
  assert.equal(workspace.export().compositions.some(c => c.id === 'kg-type-Database'), false);

  const xssGraph = buildGraphCandidate({
    nodes: [{ id: 'x1', type: '<img src=x onerror=alert(1)>', name: '<b>Bad</b>', summary: '<script>evil()</script>' }],
    edges: [],
  }, { namespace: 'xss', title: 'XSS Check' });
  const xssHero = xssGraph.candidate.upsert.find(c => c.id === 'xss-hero');
  assert.doesNotMatch(xssHero.js, /inspector\.innerHTML\s*=/, 'renderInspector must use DOM APIs instead of innerHTML');
  assert.doesNotMatch(xssHero.html, /<img\s+src=x/i, 'node type must be HTML-escaped in hero markup');

  // Table & timeline renderers produce valid workspace commits with recency tags.
  const t1 = buildTableCandidate({ rows: [{ id: 'r1', name: 'Alpha', status: 'ok' }] }, { title: 'Services' });
  const t2 = buildTableCandidate({ rows: [{ id: 'r1', name: 'Alpha', status: 'ok' }, { id: 'r2', name: 'Beta', status: 'warn' }] }, { title: 'Services' }, t1.meta);
  assert.match(t2.candidate.upsert[0].html, /data-recency="new"/);
  const tblWs = new Workspace('tbl');
  assert.equal(tblWs.commit(tblWs.ticket(), t2.candidate).status, 'committed');

  const tl1 = buildTimelineCandidate({ events: [{ id: 'e1', time: '10:00', title: 'Started' }] }, { title: 'Events' });
  const tl2 = buildTimelineCandidate({ events: [{ id: 'e1', time: '10:00', title: 'Started' }, { id: 'e2', time: '10:05', title: 'Deployed' }] }, { title: 'Events' }, tl1.meta);
  assert.match(tl2.candidate.upsert[0].html, /NEW/);
  const tlWs = new Workspace('tl');
  assert.equal(tlWs.commit(tlWs.ticket(), tl2.candidate).status, 'committed');
});

test('persistent bridge manifests, opt-in registry discovery, and automatic reconnection across server restarts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'contextarium-bridges-'));
  const repoDir = join(dir, 'repo');
  const homeDir = join(dir, 'home');
  const registryPath = join(homeDir, 'active-bridge.json');

  assert.throws(() => validateBridgeManifest({ format: 'wrong', version: 1 }), /Contextarium bridge manifest/);
  assert.throws(() => validateBridgeManifest({ format: 'contextarium-bridge', version: 1, name: '../bad', command: ['echo'] }), /Invalid bridge name/);

  const manifest = {
    format: 'contextarium-bridge',
    version: 1,
    name: 'kg-demo',
    title: 'KG Demo',
    command: ['kg-cli', 'export', '--json'],
    schemaCommand: ['kg-cli', 'schema', '--json'],
    renderer: 'graph',
    interval: 5,
  };
  const savedUser = saveBridgeManifest(manifest, { scope: 'user', cwd: repoDir, home: homeDir });
  assert.equal(existsSync(savedUser.path), true);
  assert.equal(listBridgeManifests({ cwd: repoDir, home: homeDir }).length, 1);

  // User scope always takes precedence over repo scope so cloned repos cannot shadow personal bridges.
  saveBridgeManifest({ ...manifest, title: 'Repo KG Demo' }, { scope: 'repo', cwd: repoDir, home: homeDir });
  const loaded = loadBridgeManifest('kg-demo', { cwd: repoDir, home: homeDir });
  assert.equal(loaded.scope, 'user');
  assert.equal(loaded.manifest.title, 'KG Demo');

  // Repo-only manifests require explicit --allow-repo-bridge opt-in.
  saveBridgeManifest({ ...manifest, name: 'repo-only', title: 'Repo Only' }, { scope: 'repo', cwd: repoDir, home: homeDir });
  assert.throws(
    () => loadBridgeManifest('repo-only', { cwd: repoDir, home: homeDir }),
    /Refusing to execute repository-scoped bridge.*--allow-repo-bridge/,
  );
  const allowedRepo = loadBridgeManifest('repo-only', { cwd: repoDir, home: homeDir, allowRepoBridge: true });
  assert.equal(allowedRepo.scope, 'repo');
  assert.equal(allowedRepo.manifest.title, 'Repo Only');

  const ws1 = new Workspace('session-1');
  const s1 = await startWorkspaceServer({
    workspace: ws1, activity: () => ({ kind: 'idle', text: '' }),
    onImport: () => {}, onPresentation: () => {}, bridgeRegistryPath: registryPath,
  });
  let s2;
  try {
    s1.open('v1');
    assert.equal(readActiveBridge({ registryPath }), null); // opt-in only!
    const b1 = s1.configureBridge(true);
    const active1 = readActiveBridge({ registryPath });
    assert.equal(active1.url, b1.url);
    assert.equal(active1.token, b1.token);

    let pollCount = 0;
    const execCmd = cmd => {
      if (cmd[1] === 'schema') return JSON.stringify({ nodeTypes: ['Service', 'Store'] });
      pollCount++;
      return JSON.stringify({
        nodes: [
          { id: 'a', type: 'Service', name: 'Alpha ' + pollCount },
          ...(pollCount >= 2 ? [{ id: 'b', type: 'Store', name: 'Ledger' }] : []),
        ],
        edges: pollCount >= 2 ? [{ from: 'a', to: 'b', type: 'WRITES' }] : [],
      });
    };

    const ws2 = new Workspace('session-2');
    const summary = await runBridge({
      nameOrPath: 'kg-demo',
      cwd: repoDir,
      home: homeDir,
      registryPath,
      once: false,
      maxPolls: 2,
      reconnectWaitMs: 5,
      maxReconnectChecks: 2,
      api: apiRequest,
      execCmd,
      sleep: async () => {
        // Simulate mid-session canvas restart on a brand-new port & bearer token between poll 1 and poll 2!
        if (pollCount === 1 && !s2) {
          s2 = await startWorkspaceServer({
            workspace: ws2, activity: () => ({ kind: 'idle', text: '' }),
            onImport: () => {}, onPresentation: () => {}, bridgeRegistryPath: registryPath,
          });
          s2.open('v2');
          s2.configureBridge(true);
          s1.close(); // s1 closing must NOT delete s2's newer registry entry!
        }
      },
    });
    assert.equal(summary.reconnections, 1);
    assert.equal(ws1.export().compositions.length, 2); // poll 1 committed to s1
    assert.equal(ws2.export().compositions.length, 3); // poll 2 auto-reconnected & committed to s2!

    s2.configureBridge(false);
    assert.equal(readActiveBridge({ registryPath }), null);
  } finally {
    s1.close();
    s2?.close();
    await rm(dir, { recursive: true, force: true });
  }
});

const defaultBrowser = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : null;
const browserPath = process.env.CONTEXTARIUM_BROWSER || defaultBrowser;

test('browser supports lifecycle linked-brushing bus, semantic CSS tokens, and passive render diagnostics',
  { skip: browserPath ? false : 'Set CONTEXTARIUM_BROWSER to Chromium', timeout: 30_000 }, async () => {
    const workspace = new Workspace('bus-and-diag');
    const server = await startWorkspaceServer({
      workspace, activity: () => ({ kind: 'idle', text: '' }), onImport: () => {}, onPresentation: () => {},
    });
    const url = server.open('view');
    const bridge = server.configureBridge(true);
    let browser;
    try {
      browser = await openBenchmarkBrowser(browserPath);
      await browser.resize(1200, 760);
      await browser.navigate(url, { blockPresentation: false });

      // Commit two linked panels + one broken panel (script error + broken data-focus target).
      const commitRes = workspace.commit(workspace.ticket(), {
        upsert: [
          {
            id: 'sender', title: 'Sender', x: 0, y: 0, width: 320, height: 220,
            html: '<section class="ct-panel"><svg width="40" height="20"><rect class="swatch" width="40" height="20"/></svg><button id="pick" type="button" data-select="item-42">Pick 42</button><button id="jump-sel" type="button">Jump & Select</button></section>',
            css: '@scope (#surface-sender) { .swatch { fill: rgb(240, 180, 76); } @media (prefers-reduced-motion: reduce) { .swatch { opacity: 1; } } }',
            js: "root.querySelector('#jump-sel').addEventListener('click', () => lifecycle.focus('receiver', { select: 'item-99' }), { signal: lifecycle.signal });",
          },
          {
            id: 'receiver', title: 'Receiver', x: 380, y: 0, width: 320, height: 220,
            html: '<section class="ct-panel ct-lod-stack"><div class="ct-lod-far">FAR</div><div class="ct-lod-detail"><output id="rx">none</output></div></section>',
            js: "lifecycle.on('select', p => { root.querySelector('#rx').textContent = String(p?.key ?? 'none'); });",
          },
          {
            id: 'broken', title: 'Broken', x: 0, y: 280, width: 320, height: 180,
            html: '<button data-focus="does-not-exist">Dead link</button>',
            css: '} body { display: none !important; }',
            js: 'throw new Error("boom in panel script");',
          },
          {
            id: 'tall-auto', title: 'Auto-fit panel', x: 760, y: 0, width: 320, height: 180,
            html: '<section class="ct-panel"><div style="height:210px">Tall content</div><button type="button">Bottom CTA</button></section>',
          },
          {
            id: 'boxed-top', title: 'Boxed top', x: 1140, y: 0, width: 320, height: 180,
            html: '<section class="ct-panel"><div style="height:240px">Blocked below</div></section>',
          },
          {
            id: 'boxed-below', title: 'Boxed below', x: 1140, y: 196, width: 320, height: 120,
            html: '<section class="ct-panel"><p>Neighbor below</p></section>',
          },
        ],
        remove: [],
      });
      assert.equal(commitRes.status, 'committed');
      await poll(() => browser.evaluate("Boolean(document.querySelector('#pick'))"), 'panels mounted');

      // Verify semantic CSS token alias resolves (--ct-bg === #0b0f16, --ct-fg === #ece5d6).
      assert.equal(await browser.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ct-bg').trim()"), '#0b0f16');
      assert.equal(await browser.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ct-fg').trim()"), '#ece5d6');

      // Verify redundant author-written @scope (#surface-<id>) is unwrapped instead of dropping styles.
      assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('#surface-sender .swatch')).fill"), 'rgb(240, 180, 76)');

      // Verify vertical overflow auto-fits cleanly when space below is open, while respecting neighbors below.
      const fitCheck = await browser.evaluate(`(() => {
        const autoEl = document.querySelector('#surface-tall-auto');
        const autoSurf = autoEl.querySelector('.composition-surface');
        const boxedEl = document.querySelector('#surface-boxed-top');
        return {
          autoHeight: parseFloat(autoEl.style.height),
          autoScroll: autoSurf.scrollHeight,
          autoClient: autoSurf.clientHeight,
          boxedHeight: parseFloat(boxedEl.style.height),
        };
      })()`);
      assert.ok(fitCheck.autoHeight >= 250, 'open-below panel expanded to fit content + bottom padding: ' + JSON.stringify(fitCheck));
      assert.ok(fitCheck.autoScroll <= fitCheck.autoClient + 2, 'expanded panel has no vertical spill: ' + JSON.stringify(fitCheck));
      assert.equal(fitCheck.boxedHeight, 180, 'panel with neighbor directly below does not collide');

      // Declarative data-select triggers linked brushing across panels.
      await browser.evaluate("document.querySelector('#pick').click()");
      assert.equal(await browser.evaluate("document.querySelector('#rx').textContent"), 'item-42');

      // Programmatic lifecycle.focus(id, { select }) moves camera AND broadcasts selection.
      await browser.evaluate("document.querySelector('#jump-sel').click()");
      assert.equal(await browser.evaluate("document.querySelector('#rx').textContent"), 'item-99');

      // Human curation controls: Pin reports pinnedIds passively, disables ×, and blocks removal; × directly removes unpinned panels.
      await browser.evaluate("document.querySelector('#surface-sender .curation-pin').click()");
      assert.equal(await browser.evaluate("document.querySelector('#surface-sender').dataset.pinned"), 'true');
      assert.equal(await browser.evaluate("document.querySelector('#surface-sender .curation-pin').textContent"), 'Pinned');
      assert.equal(await browser.evaluate("document.querySelector('#surface-sender .curation-dismiss').disabled"), true);
      const curationState = await poll(async () => {
        const res = await apiRequest(bridge.url, bridge.token, 'workspace');
        return res.presentation?.pinnedIds?.includes('sender') ? res.presentation : null;
      }, 'pinnedIds reported passively over presentation');
      assert.deepEqual(curationState.pinnedIds, ['sender']);

      // External bridge /api/commit also respects pinnedIds and returns pinnedSkipped.
      const blockedPinCommit = await apiRequest(bridge.url, bridge.token, 'commit', {
        upsert: [],
        remove: ['sender'],
      });
      assert.deepEqual(blockedPinCommit.pinnedSkipped, ['sender']);
      assert.ok((await apiRequest(bridge.url, bridge.token, 'workspace')).workspace.compositions.some(c => c.id === 'sender'));

      // Passive render diagnostics report script-error, css-error, overflow, and missing-focus-target back to GET /api/workspace.
      const diagResponse = await poll(async () => {
        const snap = await apiRequest(bridge.url, bridge.token, 'workspace');
        return snap.diagnostics?.some(d => d.kind === 'script-error') &&
          snap.diagnostics?.some(d => d.kind === 'css-error') &&
          snap.diagnostics?.some(d => d.kind === 'overflow') &&
          snap.diagnostics?.some(d => d.kind === 'missing-focus-target') ? snap : null;
      }, 'render diagnostics reported');
      assert.equal(diagResponse.diagnostics.find(d => d.kind === 'script-error').id, 'broken');
      assert.match(diagResponse.diagnostics.find(d => d.kind === 'script-error').message, /boom in panel script/);
      assert.equal(diagResponse.diagnostics.find(d => d.kind === 'css-error').id, 'broken');
      assert.match(diagResponse.diagnostics.find(d => d.kind === 'css-error').message, /unbalanced braces/i);
      assert.notEqual(await browser.evaluate("getComputedStyle(document.body).display"), 'none', 'unbalanced CSS must not escape @scope');
      assert.equal(diagResponse.diagnostics.find(d => d.kind === 'overflow').id, 'boxed-top');
      assert.ok(!diagResponse.diagnostics.some(d => d.id === 'tall-auto'), 'auto-fitted panel should not report overflow');
      assert.equal(diagResponse.diagnostics.find(d => d.kind === 'missing-focus-target').target, 'does-not-exist');

      // Clicking × on an unpinned panel removes it immediately from both DOM and authoritative workspace.
      await browser.evaluate("document.querySelector('#surface-boxed-below .curation-dismiss').click()");
      await poll(async () => {
        const inDom = await browser.evaluate("Boolean(document.querySelector('#surface-boxed-below'))");
        if (inDom) return false;
        const snap = await apiRequest(bridge.url, bridge.token, 'workspace');
        return !snap.workspace.compositions.some(c => c.id === 'boxed-below');
      }, 'unpinned panel directly removed via ×');

      // Removing the remaining broken and blocked-overflow panels clears diagnostics cleanly.
      workspace.commit(workspace.ticket(), { upsert: [], remove: ['broken', 'boxed-top'] });
      await poll(async () => {
        const snap = await apiRequest(bridge.url, bridge.token, 'workspace');
        return snap.diagnostics?.length === 0 ? snap : null;
      }, 'diagnostics cleared after removal');

      // captureCanvasView captures a bounded JPEG overview without disturbing the live view.
      assert.ok(findBrowserExecutable());
      const capUrl = server.open('cap-test');
      try {
        const jpegShot = await captureCanvasView({ url: capUrl, expectedCount: 3, width: 640, height: 400, format: 'jpeg' });
        assert.equal(jpegShot.mimeType, 'image/jpeg');
        assert.equal(jpegShot.width, 640);
        assert.equal(jpegShot.height, 400);
        assert.ok(jpegShot.bytes > 500);
        assert.deepEqual([...Buffer.from(jpegShot.dataBase64, 'base64').subarray(0, 2)], [0xff, 0xd8]);
        assert.deepEqual(jpegShot.consoleErrors, []);
      } finally {
        server.closeView('cap-test');
      }
    } finally {
      server.close();
      workspace.close();
      await browser?.close();
    }
  });

test('multi-window active-bridge registry supports concurrent servers, workspace matching, focus promotion, and dead-PID pruning', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'contextarium-multi-win-'));
  const registryPath = join(dir, 'active-bridge.json');
  const wsA = new Workspace('win-a');
  const wsB = new Workspace('win-b');
  const repoA = join(dir, 'repo-a');
  const repoB = join(dir, 'repo-b');
  const srvA = await startWorkspaceServer({
    workspace: wsA,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
    host: 'vscode',
    workspacePath: repoA,
    bridgeRegistryPath: registryPath,
  });
  const srvB = await startWorkspaceServer({
    workspace: wsB,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
    host: 'copilot-app',
    workspacePath: repoB,
    bridgeRegistryPath: registryPath,
  });
  try {
    const bA = srvA.configureBridge(true);
    const bB = srvB.configureBridge(true);
    assert.ok(existsSync(registryPath));

    const all = listActiveBridges({ registryPath });
    assert.equal(all.length, 2);
    assert.equal(readActiveBridge({ registryPath, workspacePath: join(repoA, 'src') }).url, bA.url);
    assert.equal(readActiveBridge({ registryPath, workspacePath: repoB }).url, bB.url);

    // Focus promotion moves activeKey back to srvA without dropping srvB.
    assert.equal(srvA.touchBridge(), true);
    assert.equal(readActiveBridge({ registryPath }).url, bA.url);
    assert.equal(listActiveBridges({ registryPath }).length, 2);

    // Dead PID entries are pruned automatically when reading or registering.
    registerActiveBridge({
      registryPath,
      windowKey: '99999999:dead-win',
      url: 'http://127.0.0.1:59999/api',
      token: 'dead-token',
      pid: 99999999,
      workspacePath: repoA,
    });
    assert.equal(listActiveBridges({ registryPath }).length, 2);

    // Closing srvB preserves srvA; closing srvA deletes the registry file.
    srvB.close();
    assert.equal(listActiveBridges({ registryPath }).length, 1);
    assert.equal(readActiveBridge({ registryPath }).url, bA.url);
    assert.equal(touchActiveBridge({ registryPath, url: bB.url }), false);

    srvA.close();
    assert.equal(existsSync(registryPath), false);
  } finally {
    srvA.close();
    srvB.close();
    wsA.close();
    wsB.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

test('extracted CSS/JS templates render cleanly across graph, table, and timeline builders', () => {
  const graph = buildGraphCandidate({
    title: 'Template Graph',
    nodes: [{ id: 'n1', title: 'Alpha', type: 'Service' }],
    edges: [],
  });
  const hero = graph.candidate.upsert.find(p => p.id === 'graph-hero');
  const group = graph.candidate.upsert.find(p => p.id === 'graph-type-Service');
  assert.match(hero.css, /\.graph-stage svg/);
  assert.match(hero.js, /const data =/);
  assert.match(group.css, /\.ecard\[data-selected="true"\]/);
  assert.match(group.js, /const heroId =/);

  const table = buildTableCandidate({ title: 'Rows', columns: ['id'], rows: [{ id: 'r1' }] });
  assert.match(table.candidate.upsert[0].css, /\.tbl-wrap/);

  const timeline = buildTimelineCandidate({ title: 'Events', events: [{ id: 'e1', time: '10:00', label: 'Start' }] });
  assert.match(timeline.candidate.upsert[0].css, /\.tl-list/);
});
