import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { registerActiveBridge } from '../runtime/bridges.mjs';
import { createMcpHandler, MCP_TOOLS } from '../runtime/mcp.mjs';
import { apiRequest } from '../runtime/push.mjs';
import { startWorkspaceServer } from '../runtime/server.mjs';
import { Workspace } from '../runtime/workspace.mjs';

test('MCP server attaches to active IDE loopback bridge for inspect, commit, control, boards, and sync_pr', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'contextarium-mcp-ide-'));
  const registryPath = join(dir, 'active-bridge.json');
  const boardsDir = join(dir, 'boards');
  const workspace = new Workspace('ide-host');
  let lastControl = null;
  const server = await startWorkspaceServer({
    workspace,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
    bridgeRegistryPath: registryPath,
    onImport: () => {},
    onPresentation: () => {},
    onExternalCommit: () => {},
    onExternalStatus: () => {},
    onExternalControl: cmd => { lastControl = cmd; },
  });
  server.open('ide-view');
  server.configureBridge(true);

  const prCalls = [];
  const mcp = createMcpHandler({
    bridgeRegistryPath: registryPath,
    boardsDir,
    runPrSync: async info => {
      prCalls.push(info);
      return { pr: 77, repo: 'ericslandry/contextarium', status: 'committed', revision: 3 };
    },
  });

  try {
    const init = await mcp.handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
    assert.equal(init.result.protocolVersion, '2025-03-26');
    assert.equal(init.result.serverInfo.name, 'contextarium');

    const listed = await mcp.handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.deepEqual(listed.result.tools.map(t => t.name), MCP_TOOLS.map(t => t.name));

    const inspectRes = await mcp.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'inspect_workspace', arguments: {} } });
    const inspected = JSON.parse(inspectRes.result.content[0].text);
    assert.equal(inspected.mode, 'ide-bridge');
    assert.match(inspected.guide, /Author a Contextarium workspace/);
    assert.equal(inspected.workspace.compositions.length, 0);

    const commitRes = await mcp.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'commit_workspace',
        arguments: {
          upsert: [{
            id: 'intro', title: 'OAuth PKCE', x: 0, y: 0, width: 420, height: 220,
            html: '<section class="ct-panel"><h2>OAuth PKCE</h2></section>',
          }],
          beats: [{ id: 'intro', caption: 'Start here' }],
          focusId: 'intro',
        },
      },
    });
    const committed = JSON.parse(commitRes.result.content[0].text);
    assert.equal(committed.ok, true);
    assert.equal(committed.mode, 'ide-bridge');
    assert.equal(workspace.snapshot().compositions.length, 1);

    // Partial rename preserves geometry and updates first heading.
    await mcp.callTool('commit_workspace', { upsert: [{ id: 'intro', title: 'PKCE Overview' }] });
    assert.equal(workspace.snapshot().compositions[0].title, 'PKCE Overview');
    assert.match(workspace.snapshot().compositions[0].html, /<h2>PKCE Overview<\/h2>/);

    // Named board save, clear, and reload through MCP.
    const saved = await mcp.callTool('manage_boards', { action: 'save', name: 'MCP Test Board' });
    assert.equal(saved.status, 'saved');
    await mcp.callTool('control_canvas', { action: 'clear' });
    assert.equal(lastControl.action, 'clear');
    assert.equal(workspace.snapshot().compositions.length, 0);

    const loaded = await mcp.callTool('manage_boards', { action: 'load', name: 'mcp-test-board' });
    assert.equal(loaded.status, 'loaded');
    assert.equal(workspace.snapshot().compositions.length, 1);
    assert.equal(workspace.snapshot().compositions[0].id, 'intro');

    const prRes = await mcp.callTool('sync_pr', { target: '77', cwd: dir });
    assert.equal(prRes.pr, 77);
    assert.equal(prCalls.length, 1);
    assert.ok(prCalls[0].args.includes('--once'));

    // Staged panel-by-panel enrichment with merge: true + busy status HUD, followed by capture_canvas over MCP.
    const stage1 = await mcp.callTool('commit_workspace', {
      upsert: [{ id: 'intro', html: '<section class="ct-panel"><h2>PKCE Overview</h2><p>Stage 1</p></section>' }],
      status: { kind: 'busy', text: 'Authoring panels', detail: '1/1 ready' },
    });
    assert.equal(stage1.ok, true);
    assert.equal(stage1.panelCount, 1);
    assert.equal(stage1.beatCount, 1);
    assert.equal(workspace.snapshot().compositions[0].width, 420);

    const shotMsg = await mcp.handleMessage({
      jsonrpc: '2.0',
      id: 99,
      method: 'tools/call',
      params: { name: 'capture_canvas', arguments: { targetId: 'intro', width: 640, height: 420, format: 'png' } },
    });
    assert.equal(shotMsg.result.content[0].type, 'image');
    assert.equal(shotMsg.result.content[0].mimeType, 'image/png');
    const shotBuf = Buffer.from(shotMsg.result.content[0].data, 'base64');
    assert.deepEqual([...shotBuf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    const shotMeta = JSON.parse(shotMsg.result.content[1].text);
    assert.equal(shotMeta.mode, 'ide-bridge');
    assert.equal(shotMeta.targetId, 'intro');
    assert.equal(shotMeta.width, 640);
    assert.equal(shotMeta.height, 420);
  } finally {
    mcp.dispose();
    server.close();
    workspace.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

test('MCP server falls back cleanly to local loopback browser mode when no IDE bridge is active', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'contextarium-mcp-local-'));
  const mcp = createMcpHandler({
    bridgeRegistryPath: join(dir, 'missing-bridge.json'),
    boardsDir: join(dir, 'boards'),
  });
  try {
    const inspected = await mcp.callTool('inspect_workspace', {});
    assert.equal(inspected.mode, 'local-browser');
    assert.ok(inspected.canvasUrl.startsWith('http://127.0.0.1:'));
    const committed = await mcp.callTool('commit_workspace', {
      upsert: [{ id: 'local-1', title: 'Local Card', x: 0, y: 0, width: 320, height: 180, html: '<p>Hi</p>' }],
    });
    assert.equal(committed.ok, true);
    assert.equal(committed.mode, 'local-browser');
    const after = await mcp.callTool('inspect_workspace', {});
    assert.equal(after.workspace.compositions.length, 1);
    assert.equal(typeof after.runtimeMetrics?.nodeVersion, 'string');
    assert.ok(after.runtimeMetrics?.memoryMb?.rss > 0);

    // sync_pr rejects injected CLI flags and non-existent working directories.
    await assert.rejects(
      () => mcp.callTool('sync_pr', { target: '42 --url http://127.0.0.1:9999' }),
      /Unsupported PR option: --url/,
    );
    await assert.rejects(
      () => mcp.callTool('sync_pr', { target: '42 --cwd /tmp' }),
      /Unsupported PR option: --cwd/,
    );
    await assert.rejects(
      () => mcp.callTool('sync_pr', { target: '42', cwd: join(dir, 'no-such-dir') }),
      /Working directory does not exist/,
    );
  } finally {
    mcp.dispose();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

test('MCP server falls through unreachable bridge window to next live IDE window', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'contextarium-mcp-multi-'));
  const registryPath = join(dir, 'active-bridge.json');
  const workspace = new Workspace('live-win');
  const server = await startWorkspaceServer({
    workspace,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
    host: 'vscode',
    workspacePath: dir,
    bridgeRegistryPath: registryPath,
  });
  const mcp = createMcpHandler({ bridgeRegistryPath: registryPath, boardsDir: join(dir, 'boards') });
  try {
    const liveBridge = server.configureBridge(true);
    // Register a higher-ranked unreachable window on the same pid/port 1 so tryIdeBridge must fall through to liveBridge.
    registerActiveBridge({
      registryPath,
      windowKey: `${process.pid}:stale-port`,
      url: 'http://127.0.0.1:1/api',
      token: 'unreachable',
      pid: process.pid,
      workspacePath: process.cwd(),
    });
    const inspected = await mcp.callTool('inspect_workspace', {});
    assert.equal(inspected.mode, 'ide-bridge');
    assert.ok(inspected.runtimeMetrics?.bridgeWindows >= 1);
    const committed = await mcp.callTool('commit_workspace', {
      upsert: [{ id: 'mw-1', title: 'Multi Window', x: 0, y: 0, width: 300, height: 180, html: '<p>OK</p>' }],
    });
    assert.equal(committed.ok, true);
    assert.equal(workspace.snapshot().compositions[0].id, 'mw-1');
    assert.ok(liveBridge.url.startsWith('http://127.0.0.1:'));
  } finally {
    mcp.dispose();
    server.close();
    workspace.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

test('contextarium setup-agy installs plugin manifest, npx MCP config, logo, and all /cx* skills', async () => {
  const { installAgyPlugin } = await import('../bin/contextarium.mjs');
  const { existsSync } = await import('node:fs');
  const { readFile } = await import('node:fs/promises');
  const dir = await mkdtemp(join(tmpdir(), 'contextarium-setup-agy-'));
  try {
    const res = installAgyPlugin({ pluginDir: dir });
    assert.deepEqual(res.mcpServer, { command: 'npx', args: ['-y', 'contextarium'] });
    assert.ok(res.skills.includes('cx') && res.skills.includes('cx-brief') && res.skills.includes('cx-narrate'));
    const manifest = JSON.parse(await readFile(join(dir, 'plugin.json'), 'utf8'));
    assert.equal(manifest.name, 'contextarium');
    assert.equal(manifest.logo, 'assets/logo.svg');
    const marker = JSON.parse(await readFile(join(dir, '.contextarium-managed.json'), 'utf8'));
    assert.equal(marker.managedBy, 'contextarium-cli');
    const mcpCfg = JSON.parse(await readFile(join(dir, 'mcp_config.json'), 'utf8'));
    assert.deepEqual(mcpCfg.mcpServers.contextarium, { command: 'npx', args: ['-y', 'contextarium'] });
    assert.ok(existsSync(join(dir, 'assets', 'logo.svg')));
    assert.ok(existsSync(join(dir, 'skills', 'cx', 'SKILL.md')));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

test('contextarium setup-skills installs and uninstalls bundled cx* skills without disturbing user skills', async () => {
  const { installCliSkills } = await import('../bin/contextarium.mjs');
  const { existsSync } = await import('node:fs');
  const { mkdir, writeFile } = await import('node:fs/promises');
  const dir = await mkdtemp(join(tmpdir(), 'contextarium-setup-skills-'));
  try {
    const customUserSkill = join(dir, 'my-custom-skill');
    await mkdir(customUserSkill, { recursive: true });
    await writeFile(join(customUserSkill, 'SKILL.md'), '---\nname: my-custom-skill\ndescription: keep me\n---\n', 'utf8');

    const installed = installCliSkills({ dir });
    assert.equal(installed.action, 'installed');
    assert.equal(installed.skills.length, 7);
    assert.ok(installed.skills.includes('cx') && installed.skills.includes('cx-brief') && installed.skills.includes('cx-pr'));
    assert.ok(existsSync(join(dir, 'cx-brief', 'SKILL.md')));
    assert.ok(existsSync(join(customUserSkill, 'SKILL.md')), 'unrelated user skill must be preserved on install');

    const removed = installCliSkills({ dir, uninstall: true });
    assert.equal(removed.action, 'uninstalled');
    assert.equal(removed.removed.length, 7);
    assert.equal(existsSync(join(dir, 'cx-brief', 'SKILL.md')), false);
    assert.ok(existsSync(join(customUserSkill, 'SKILL.md')), 'unrelated user skill must be preserved on uninstall');

    assert.throws(() => installCliSkills({ target: 'unknown-cli' }), /Unknown skills target/);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

test('MCP inspect_workspace surfaces prContext after PR commit, clears on clear, and sync_pr supports stop action', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'contextarium-mcp-prctx-'));
  const registryPath = join(dir, 'active-bridge.json');
  const workspace = new Workspace('prctx-win');
  const server = await startWorkspaceServer({
    workspace,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
    host: 'vscode',
    workspacePath: dir,
    bridgeRegistryPath: registryPath,
  });
  const mcp = createMcpHandler({ bridgeRegistryPath: registryPath, boardsDir: join(dir, 'boards') });
  try {
    const bridge = server.configureBridge(true);
    await apiRequest(bridge.url, bridge.token, 'commit', {
      upsert: [{ id: 'pr-12-summary', title: 'PR #12', x: 0, y: 0, width: 400, height: 220, html: '<p>PR</p>' }],
      remove: [],
      prContext: {
        repo: 'acme/app',
        number: 12,
        title: 'Add Safe Review Companion',
        headSha: 'abc1234',
        mode: 'live',
        intervalSec: 15,
        layoutMode: 'full',
        failedChecks: [{ name: 'lint', conclusion: 'failure', logTail: 'Lint error on line 3' }],
        openReviewComments: [{ who: 'alice', tag: 'file.mjs:3', excerpt: 'Fix import' }],
        changedFilesCount: 2,
      },
    });
    const inspected = await mcp.callTool('inspect_workspace', {});
    assert.equal(inspected.prContext?.number, 12);
    assert.equal(inspected.prContext?.failedChecks[0]?.name, 'lint');

    const stopped = await mcp.callTool('sync_pr', { action: 'stop' });
    assert.equal(stopped.status, 'stopped');

    const stoppedTarget = await mcp.callTool('sync_pr', { target: 'stop' });
    assert.equal(stoppedTarget.status, 'stopped');

    await mcp.callTool('control_canvas', { action: 'clear' });
    const cleared = await mcp.callTool('inspect_workspace', {});
    assert.equal(cleared.prContext, undefined);
    assert.equal(cleared.sessionUsage.commitCount, 0);
    assert.match(cleared.sessionUsage.billingNote, /managed by your host MCP client/);
    await mcp.callTool('commit_workspace', {
      upsert: [{ id: 'usage-1', title: 'Usage 1', x: 0, y: 0, width: 320, height: 180, html: '<p>Tracked</p>' }],
    });
    const afterCommit = await mcp.callTool('inspect_workspace', {});
    assert.equal(afterCommit.sessionUsage.commitCount, 1);
    assert.equal(afterCommit.sessionUsage.panelsWritten, 1);
    assert.ok(afterCommit.sessionUsage.totalSourceBytes > 0);
  } finally {
    mcp.dispose();
    server.close();
    workspace.close();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});
