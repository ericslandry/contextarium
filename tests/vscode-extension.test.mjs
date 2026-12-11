import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { openBenchmarkBrowser, poll } from '../dev/benchmark-browser.mjs';
import { findBrowserExecutable } from '../runtime/capture.mjs';
import { createVscodeController, extractJsonCandidate } from '../vscode/controller.mjs';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const vscodeExt = require('../vscode/extension.cjs');

test('VS Code controller updates panels live over SSE without stealing manual camera or breaking interactivity', async () => {
  const browserPath = findBrowserExecutable();
  assert.ok(browserPath, 'Expected Edge or Chromium executable for live Webview round-trip test');

  const regDir = await mkdtemp(join(tmpdir(), 'contextarium-vscode-reg-'));
  const controller = createVscodeController({ bridgeRegistryPath: join(regDir, 'active-bridge.json') });
  const browser = await openBenchmarkBrowser(browserPath);
  try {
    const opened = await controller.openExample('vscode-test');
    assert.ok(opened.url.startsWith('http://127.0.0.1:'));
    assert.equal(opened.panels.length, 6);

    await browser.resize(1280, 800);
    await browser.evaluate(`location.href = ${JSON.stringify(opened.url)}`);
    await poll(() => browser.evaluate('document.querySelectorAll("#world .composition").length === 6'), 'about-contextarium mounted');

    // Manually zoom to claim human camera control (follow turns off).
    await browser.evaluate(`(() => {
      const vp = document.querySelector('#viewport');
      vp.dispatchEvent(new WheelEvent('wheel', { deltaY: -180, clientX: 640, clientY: 400, bubbles: true, cancelable: true }));
    })()`);
    await poll(() => browser.evaluate('document.querySelector("#follow").getAttribute("aria-pressed") === "false"'), 'manual zoom took camera control');
    await browser.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');

    const beforeTransform = await browser.evaluate('document.querySelector("#world").style.transform');
    await browser.evaluate('document.querySelector("#surface-temporal-evolution").dataset.marker = "same-node"');

    // Partial upsert renames temporal-evolution in place AND adds a new composition in one atomic commit.
    const committed = await controller.commitWorkspace({
      upsert: [
        { id: 'temporal-evolution', title: 'Living Timeline' },
        {
          id: 'vscode-note', title: 'VS Code Note', x: 1480, y: 14, width: 320, height: 220,
          html: '<section class="ct-panel"><h2>Live from VS Code</h2><p>Added via Language Model Tool.</p></section>',
        },
      ],
      focusId: null,
    });
    assert.equal(committed.ok, true);
    assert.equal(committed.revision, 1);
    assert.equal(committed.compositions.length, 7);

    await poll(
      () => browser.evaluate('document.querySelector("#surface-temporal-evolution h2")?.textContent === "Living Timeline" && Boolean(document.querySelector("#surface-vscode-note"))'),
      'renamed heading and new panel rendered live via SSE delta',
    );

    const afterState = await browser.evaluate(`(() => {
      const article = document.querySelector('#surface-temporal-evolution');
      const jumpOption = [...document.querySelectorAll('#jump option')].find(o => o.value === 'temporal-evolution');
      const worldTransform = document.querySelector('#world').style.transform;
      document.querySelector('#surface-temporal-evolution [data-step-btn="2"]').click();
      const step2Active = document.querySelector('#surface-temporal-evolution [data-step-btn="2"]').getAttribute('aria-pressed') === 'true';
      document.querySelector('#beat-next').click();
      const beatCaption = document.querySelector('#beat-caption').textContent;
      return {
        marker: article.dataset.marker,
        ariaLabel: article.getAttribute('aria-label'),
        jumpText: jumpOption?.textContent,
        worldTransform,
        step2Active,
        beatCaption,
      };
    })()`);

    assert.equal(afterState.marker, 'same-node', 'panel updated in place without reloading or recreating DOM article');
    assert.equal(afterState.ariaLabel, 'Living Timeline');
    assert.equal(afterState.jumpText, 'Living Timeline');
    assert.equal(afterState.worldTransform, beforeTransform, 'manual camera transform was not stolen');
    assert.equal(afterState.step2Active, true, 'interactive panel stepper still works after update');
    assert.ok(afterState.beatCaption.length > 0, 'Story Beat stepping still works after update');

    // Live VS Code theme sync updates documentElement.dataset.theme over SSE without stealing camera.
    controller.setTheme('light');
    await poll(() => browser.evaluate('document.documentElement.dataset.theme === "light"'), 'live light theme applied over SSE');
    const lightCheck = await browser.evaluate(`(() => {
      const root = getComputedStyle(document.documentElement);
      const menuBg = getComputedStyle(document.querySelector('.menu-panel')).backgroundColor;
      const capsuleBg = getComputedStyle(document.querySelector('.capsule')).backgroundColor;
      return { ctBg: root.getPropertyValue('--ct-bg').trim(), menuBg, capsuleBg };
    })()`);
    assert.equal(lightCheck.ctBg, '#f5f2eb');
    assert.match(lightCheck.menuBg, /255,\s*255,\s*255|srgb\s+1\s+1\s+1/, 'menu-panel follows light surface token: ' + lightCheck.menuBg);
    assert.match(lightCheck.capsuleBg, /255,\s*255,\s*255|srgb\s+1\s+1\s+1/, 'capsule follows light surface token: ' + lightCheck.capsuleBg);
    controller.setTheme('dark');
    await poll(() => browser.evaluate('!document.documentElement.dataset.theme'), 'live dark theme restored over SSE');

    // Pinning a panel in VS Code Webview protects it from removal in controller.commitWorkspace().
    await browser.evaluate('document.querySelector("#surface-temporal-evolution .curation-pin").click()');
    await poll(() => controller.inspectWorkspace().then(s => s.presentation?.pinnedIds?.includes('temporal-evolution')), 'VS Code presentation received pinnedIds');
    const pinProtected = await controller.commitWorkspace({
      upsert: [],
      remove: ['temporal-evolution', 'vscode-note'],
    });
    assert.equal(pinProtected.ok, true);
    assert.deepEqual(pinProtected.pinnedSkipped, ['temporal-evolution']);
    assert.ok(pinProtected.compositions.some(c => c.id === 'temporal-evolution'), 'pinned temporal-evolution panel survived removal');
    assert.ok(!pinProtected.compositions.some(c => c.id === 'vscode-note'), 'unpinned vscode-note was removed');
  } finally {
    await browser.close();
    controller.dispose();
    await rm(regDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('VS Code extension.cjs exposes Marketplace metadata, 4 Language Model Tools, CSP-locked Webview, and self-contained staging', async () => {
  const manifest = JSON.parse(await readFile(new URL('../vscode/package.json', import.meta.url), 'utf8'));
  const pluginManifest = JSON.parse(await readFile(new URL('../plugin.json', import.meta.url), 'utf8'));
  const rootPkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.version, pluginManifest.version, 'vscode/package.json and plugin.json versions must stay in sync');
  assert.equal(manifest.version, rootPkg.version, 'vscode/package.json and root package.json versions must stay in sync');
  assert.notEqual(manifest.private, true, 'Marketplace extension must not be marked private');
  assert.equal(manifest.icon, 'icon.png');
  assert.ok(existsSync(new URL('../vscode/icon.png', import.meta.url)), 'PNG icon must exist for VS Marketplace');
  const vscodeReadme = await readFile(new URL('../vscode/README.md', import.meta.url), 'utf8');
  const openvsxReadme = await readFile(new URL('../vscode/README.openvsx.md', import.meta.url), 'utf8');
  const vscodeIgnore = await readFile(new URL('../vscode/.vscodeignore', import.meta.url), 'utf8');
  const publishWorkflow = await readFile(new URL('../.github/workflows/publish-vscode.yml', import.meta.url), 'utf8');
  assert.match(vscodeReadme, /## Step 1: Explore with zero AI/);
  assert.match(vscodeReadme, /docs\/tools\/vscode\.md/);
  assert.match(vscodeReadme, /open-vsx\.org\/extension\/ericslandry\/contextarium/);
  assert.doesNotMatch(vscodeReadme, /Antigravity IDE/);
  assert.match(openvsxReadme, /docs\/tools\/antigravity\.md/);
  assert.match(openvsxReadme, /docs\/tools\/cursor\.md/);
  assert.match(openvsxReadme, /docs\/tools\/windsurf\.md/);
  assert.match(openvsxReadme, /docs\/tools\/vscodium\.md/);
  assert.match(openvsxReadme, /marketplace\.visualstudio\.com\/items\?itemName=ericslandry\.contextarium/);
  assert.doesNotMatch(openvsxReadme, /Copilot Chat Commands/);
  assert.match(vscodeIgnore, /^README\.openvsx\.md$/m);
  assert.match(publishWorkflow, /cp README\.openvsx\.md README\.md/);
  assert.match(publishWorkflow, /ovsx publish contextarium-openvsx\.vsix/);
  assert.deepEqual(manifest.contributes.commands.map(c => c.command), [
    'contextarium.openCanvas',
    'contextarium.openExample',
    'contextarium.clearCanvas',
    'contextarium.stopPrWatch',
    'contextarium.saveBoard',
    'contextarium.switchBoard',
    'contextarium.deleteBoard',
    'contextarium.toggleBridge',
    'contextarium.setupAntigravity',
    'contextarium.cancelComposition',
  ]);
  assert.equal(manifest.contributes.configuration.properties['contextarium.autoEnableBridge'].default, false);
  assert.equal(manifest.contributes.configuration.properties['contextarium.asyncComposition'].default, true);
  assert.deepEqual(manifest.contributes.languageModelTools.map(t => t.name), [
    'contextarium_inspect_workspace',
    'contextarium_commit_workspace',
    'contextarium_control_canvas',
    'contextarium_configure_bridge',
  ]);
  assert.equal(manifest.contributes.chatParticipants.length, 1);
  assert.equal(manifest.contributes.chatParticipants[0].id, 'contextarium.chat');
  assert.equal(manifest.contributes.chatParticipants[0].name, 'contextarium');
  assert.deepEqual(manifest.contributes.chatParticipants[0].commands.map(c => c.name), [
    'brief',
    'lab',
    'compare',
    'pr',
    'bridge',
    'boards',
    'clear',
  ]);
  assert.equal(manifest.contributes.walkthroughs.length, 2);
  assert.equal(manifest.contributes.walkthroughs[0].id, 'contextarium.gettingStarted');
  assert.equal(manifest.contributes.walkthroughs[0].steps.length, 3);
  assert.equal(manifest.contributes.walkthroughs[1].id, 'contextarium.gettingStartedMcp');
  assert.equal(manifest.contributes.walkthroughs[1].steps.length, 3);
  assert.equal(vscodeExt.detectIdeHost('Visual Studio Code'), 'vscode');
  assert.equal(vscodeExt.detectIdeHost('Antigravity'), 'antigravity');
  assert.equal(vscodeExt.detectIdeHost('Cursor'), 'mcp');
  assert.equal(vscodeExt.detectIdeHost('Grok Build'), 'mcp');
  assert.equal(vscodeExt.detectIdeHost('Windsurf'), 'mcp');
  assert.equal(vscodeExt.detectIdeHost('Devin Desktop'), 'mcp');
  assert.equal(vscodeExt.detectIdeHost('VSCodium'), 'mcp');
  assert.equal(vscodeExt.mapColorThemeKind(1), 'light');
  assert.equal(vscodeExt.mapColorThemeKind(2), 'dark');
  assert.equal(vscodeExt.mapColorThemeKind(3), 'high-contrast');
  assert.equal(vscodeExt.mapColorThemeKind(4), 'high-contrast-light');
  const lightHtml = vscodeExt.buildWebviewHtml({ url: 'http://127.0.0.1:4321/abc/', origin: 'http://127.0.0.1:4321', theme: 'light' });
  assert.match(lightHtml, /\?theme=light/);
  assert.match(lightHtml, /content="default-src 'none'; style-src 'unsafe-inline'; frame-src http:\/\/127\.0\.0\.1:4321;"/);
  assert.doesNotMatch(lightHtml, /<script\b/i);
  assert.doesNotMatch(lightHtml, /acquireVsCodeApi|postMessage|contextarium:keydown/);
  assert.throws(
    () => vscodeExt.buildWebviewHtml({ url: 'https://evil.example/abc/', origin: 'https://evil.example' }),
    /non-loopback/i,
  );

  const commands = new Map();
  const tools = new Map();
  const panels = [];
  const subscriptions = [];
  const regDir = await mkdtemp(join(tmpdir(), 'contextarium-vscode-ext-'));
  const prevReg = process.env.CONTEXTARIUM_BRIDGE_REGISTRY;
  process.env.CONTEXTARIUM_BRIDGE_REGISTRY = join(regDir, 'active-bridge.json');

  class FakeTextPart { constructor(value) { this.value = value; } }
  class FakeToolResult { constructor(parts) { this.content = parts; } }
  const lmModels = [];

  const fakeVscode = {
    ViewColumn: { Active: -1, Beside: 2 },
    LanguageModelTextPart: FakeTextPart,
    LanguageModelToolResult: FakeToolResult,
    commands: {
      registerCommand(name, fn) {
        commands.set(name, fn);
        return { dispose() { commands.delete(name); } };
      },
    },
    window: {
      createWebviewPanel(viewType, title, column, options) {
        let onDispose = null;
        const p = {
          viewType, title, column, options,
          viewColumn: column,
          visible: true,
          webview: { html: '' },
          revealed: 0,
          revealCalls: [],
          disposed: false,
          reveal(targetCol, preserveFocus) {
            this.revealed++;
            this.revealCalls.push({ targetCol, preserveFocus });
          },
          onDidDispose(cb) { onDispose = cb; },
          dispose() {
            if (this.disposed) return;
            this.disposed = true;
            onDispose?.();
          },
        };
        panels.push(p);
        return p;
      },
    },
    lm: {
      selectChatModels: async () => lmModels,
      registerTool(name, handler) {
        tools.set(name, handler);
        return { dispose() { tools.delete(name); } };
      },
    },
  };

  const callTool = async (name, input = {}) => {
    const res = await tools.get(name).invoke({ input });
    return JSON.parse(res.content[0].value);
  };

  try {
    await vscodeExt.activate({ subscriptions }, fakeVscode);
    assert.equal(commands.size, 10);
    assert.equal(tools.size, 4);

    // Inspect returns version + shared authoring guide even before opening a panel.
    const inspected = await callTool('contextarium_inspect_workspace');
    assert.equal(inspected.version, manifest.version);
    assert.match(inspected.guide, /Author a Contextarium workspace/);
    assert.equal(inspected.workspace.compositions.length, 0);

    // Commit auto-opens the Webview tab beside Copilot Chat with strict CSP and portMapping.
    const created = await callTool('contextarium_commit_workspace', {
      upsert: [{ id: 'card-1', title: 'Hello VS Code', x: 0, y: 0, width: 420, height: 240, html: '<section class="ct-panel"><h2>Hello VS Code</h2></section>' }],
      beats: [{ id: 'card-1', caption: 'First stop' }],
    });
    assert.equal(created.ok, true);
    assert.equal(panels.length, 1);
    const port = panels[0].options.portMapping[0].extensionHostPort;
    assert.deepEqual(panels[0].options.localResourceRoots, [], 'Webview must explicitly set localResourceRoots: []');
    assert.equal(panels[0].column, fakeVscode.ViewColumn.Active, 'new canvas opens in the active column instead of forcing a split');
    assert.match(panels[0].webview.html, new RegExp(`frame-src http://127\\.0\\.0\\.1:${port};`));

    // Repeating an identical commit succeeds as unchanged without throwing, and never calls panel.reveal(ViewColumn.Beside) on a visible panel.
    const repeated = await callTool('contextarium_commit_workspace', { upsert: [], remove: [] });
    assert.equal(repeated.ok, true);
    assert.equal(repeated.unchanged, true);
    assert.equal(panels[0].revealed, 0, 'visible panel must not be re-revealed or moved to ViewColumn.Beside on updates');

    // Explicit openCanvas reveals in place using panel.viewColumn (never resetting layout via ViewColumn.Beside).
    panels[0].viewColumn = 1;
    await commands.get('contextarium.openCanvas')();
    assert.equal(panels[0].revealCalls.at(-1).targetCol, 1);

    // Control tool focuses and plays Story Beats cleanly.
    const focused = await callTool('contextarium_control_canvas', { action: 'focus', targetId: 'Hello VS Code' });
    assert.equal(focused.status, 'focused');
    assert.equal(focused.id, 'card-1');
    const playing = await callTool('contextarium_control_canvas', { action: 'play' });
    assert.equal(playing.status, 'playing');

    // Bridge tool prompts for confirmation on enable, omits raw token from LLM output, and cleans up registry on disable.
    const prepEnable = tools.get('contextarium_configure_bridge').prepareInvocation({ input: { enabled: true } });
    assert.ok(prepEnable.confirmationMessages?.title, 'enabling bridge via LLM tool must request confirmation');
    const prepCheck = tools.get('contextarium_configure_bridge').prepareInvocation({ input: {} });
    assert.equal(prepCheck.confirmationMessages, undefined, 'checking bridge status should not prompt');
    const bridgeOn = await callTool('contextarium_configure_bridge', { enabled: true });
    assert.equal(bridgeOn.enabled, true);
    assert.equal('token' in bridgeOn, false, 'LLM tool output must not expose raw bearer token');
    assert.ok(bridgeOn.url.endsWith('/api') && bridgeOn.registryPath.endsWith('active-bridge.json'));
    assert.ok(existsSync(join(regDir, 'active-bridge.json')));
    const bridgeOff = await callTool('contextarium_configure_bridge', { enabled: false });
    assert.equal(bridgeOff.enabled, false);
    assert.equal(existsSync(join(regDir, 'active-bridge.json')), false);

    // Clear command empties workspace cleanly.
    await commands.get('contextarium.clearCanvas')();
    assert.equal((await callTool('contextarium_inspect_workspace')).workspace.compositions.length, 0);

    // Toggle Loopback Bridge command turns the bridge on and off via Command Palette.
    const toggledOn = await commands.get('contextarium.toggleBridge')();
    assert.equal(toggledOn.enabled, true);
    assert.ok(existsSync(join(regDir, 'active-bridge.json')));
    const toggledOff = await commands.get('contextarium.toggleBridge')();
    assert.equal(toggledOff.enabled, false);
    assert.equal(existsSync(join(regDir, 'active-bridge.json')), false);

    // Verify self-contained .vsix staging script stages and cleans up cleanly.
    const stageScript = new URL('../vscode/scripts/stage.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
    await execFileAsync(process.execPath, [stageScript], { env });
    assert.ok(existsSync(new URL('../vscode/bundled/runtime/workspace.mjs', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/bundled/runtime/spatial.mjs', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/bundled/examples/about-contextarium.json', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/bundled/runtime/AUTHORING.md', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/bundled/skills/cx/SKILL.md', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/bundled/logo.svg', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/LICENSE', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/CHANGELOG.md', import.meta.url)));

    // Verify one-click Antigravity plugin install & refresh using staged assets into a temp dir.
    const agyPluginDir = await mkdtemp(join(tmpdir(), 'contextarium-agy-plugin-'));
    try {
      const installed = await commands.get('contextarium.setupAntigravity')({
        pluginDir: agyPluginDir,
        nodeCommand: 'node',
      });
      assert.equal(installed.command, 'node');
      assert.ok(installed.mcpPath.endsWith(join('bundled', 'runtime', 'mcp.mjs')));
      assert.ok(installed.skills.includes('cx') && installed.skills.includes('cx-brief'));
      const agyManifest = JSON.parse(await readFile(join(agyPluginDir, 'plugin.json'), 'utf8'));
      assert.equal(agyManifest.logo, 'assets/logo.svg');
      const agyMarker = JSON.parse(await readFile(join(agyPluginDir, '.contextarium-managed.json'), 'utf8'));
      assert.equal(agyMarker.managedBy, 'ericslandry.contextarium');
      const agyMcp = JSON.parse(await readFile(join(agyPluginDir, 'mcp_config.json'), 'utf8'));
      assert.equal(agyMcp.mcpServers.contextarium.args[0], installed.mcpPath);
      assert.ok(existsSync(join(agyPluginDir, 'assets', 'logo.svg')));
      assert.ok(existsSync(join(agyPluginDir, 'skills', 'cx-narrate', 'SKILL.md')));
      // Refresh returns null when already up to date, and refreshes when mcp path goes stale.
      assert.equal(vscodeExt.refreshManagedAntigravityPlugin({ extensionPath: new URL('../vscode', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), pluginDir: agyPluginDir }), null);
      const staleConfig = { mcpServers: { contextarium: { command: 'node', args: ['/old/v0.5.0/mcp.mjs'] } } };
      const { writeFileSync } = await import('node:fs');
      writeFileSync(join(agyPluginDir, 'mcp_config.json'), JSON.stringify(staleConfig), 'utf8');
      const refreshed = vscodeExt.refreshManagedAntigravityPlugin({ extensionPath: new URL('../vscode', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), pluginDir: agyPluginDir });
      assert.ok(refreshed && refreshed.mcpPath === installed.mcpPath);
    } finally {
      await rm(agyPluginDir, { recursive: true, force: true }).catch(() => {});
    }

    await execFileAsync(process.execPath, [stageScript, '--clean'], { env });
    assert.equal(existsSync(new URL('../vscode/bundled', import.meta.url)), false);
    assert.equal(existsSync(new URL('../vscode/CHANGELOG.md', import.meta.url)), false);
  } finally {
    if (prevReg === undefined) delete process.env.CONTEXTARIUM_BRIDGE_REGISTRY;
    else process.env.CONTEXTARIUM_BRIDGE_REGISTRY = prevReg;
    for (const sub of subscriptions.reverse()) sub.dispose();
    vscodeExt.deactivate();
    await rm(regDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('VS Code @contextarium Chat Participant handles /brief, /pr, /bridge, /clear and persists workspaceState across reload', async () => {
  assert.deepEqual(extractJsonCandidate('```json\n{"upsert":[]}\n```'), { upsert: [] });
  assert.deepEqual(extractJsonCandidate('Here is the update: {"focusId": null} done.'), { focusId: null });
  assert.throws(() => extractJsonCandidate('no json here'), /did not include a JSON/);

  const longDoc = Array.from({ length: 240 }, (_, i) => `const line${i + 1} = ${i + 1};`).join('\n');
  const excerptCtx = vscodeExt.collectActiveEditorContext({
    workspace: { asRelativePath: () => 'src/big.js' },
    window: {
      activeTextEditor: {
        document: { uri: { fsPath: '/repo/src/big.js' }, languageId: 'javascript', lineCount: 240, getText: () => longDoc },
        selection: { isEmpty: true, active: { line: 120 } },
      },
    },
  });
  assert.equal(excerptCtx.file, 'src/big.js');
  assert.equal(excerptCtx.truncated, true);
  assert.ok(excerptCtx.excerpt.startLine > 1 && excerptCtx.excerpt.endLine < 240);
  assert.equal(vscodeExt.collectActiveEditorContext({ window: {} }), null);

  const regDir = await mkdtemp(join(tmpdir(), 'contextarium-vscode-chat-'));
  const prevReg = process.env.CONTEXTARIUM_BRIDGE_REGISTRY;
  process.env.CONTEXTARIUM_BRIDGE_REGISTRY = join(regDir, 'active-bridge.json');

  const persisted = new Map();
  const workspaceState = {
    get: key => persisted.get(key),
    update: async (key, value) => { persisted.set(key, value); },
  };

  let chatHandler = null;
  let participantObj = null;
  const panels = [];
  const tools = new Map();
  let prCalls = [];
  let prWatchCalls = [];
  let prWatchStops = 0;
  let statusBarItem = null;

  class FakeTextPart { constructor(value) { this.value = value; } }
  class FakeToolResult { constructor(parts) { this.content = parts; } }

  const asyncSetting = { value: true };
  const budgetSetting = { value: 0 };
  const showUsageSetting = { value: true };
  let lmModels = [];

  const makeFakeVscode = () => ({
    ViewColumn: { Active: -1, Beside: 2 },
    Uri: { joinPath: (base, part) => `${base}/${part}` },
    LanguageModelTextPart: FakeTextPart,
    LanguageModelToolResult: FakeToolResult,
    LanguageModelChatMessage: { User: text => ({ role: 'user', content: text }) },
    workspace: {
      workspaceFolders: [{ uri: { fsPath: regDir } }],
      getConfiguration: () => ({
        get: (key, fallback) => {
          if (key === 'asyncComposition') return asyncSetting.value;
          if (key === 'sessionTokenBudget') return budgetSetting.value;
          if (key === 'showUsageInChat') return showUsageSetting.value;
          return fallback;
        },
      }),
      asRelativePath: uri => uri?.relative || 'src/auth.ts',
      openTextDocument: async uri => ({
        getText: () => (uri?.relative === 'PresetEditor.java'
          ? 'public class PresetEditor { void updatePreset() {} }'
          : 'export function verifyPkce() {}'),
      }),
    },
    languages: {
      getDiagnostics: () => [
        { severity: 0, range: { start: { line: 11 } }, message: 'Missing PKCE verifier check', source: 'ts' },
        { severity: 2, range: { start: { line: 2 } }, message: 'Info hint ignored', source: 'ts' },
      ],
    },
    commands: {
      registerCommand: () => ({ dispose() {} }),
    },
    window: {
      createStatusBarItem() {
        statusBarItem = {
          text: '',
          tooltip: '',
          command: '',
          visible: false,
          show() { this.visible = true; },
          hide() { this.visible = false; },
          dispose() { this.visible = false; },
        };
        return statusBarItem;
      },
      activeTextEditor: {
        document: {
          uri: { fsPath: join(regDir, 'src', 'auth.ts'), relative: 'src/auth.ts' },
          fileName: join(regDir, 'src', 'auth.ts'),
          languageId: 'typescript',
          lineCount: 25,
          getText: range => (range ? 'export function verifyPkce(v: string) { return v.length >= 43; }' : 'line1\nline2'),
        },
        selection: { isEmpty: false, start: { line: 10 }, end: { line: 12 }, active: { line: 11 } },
      },
      createWebviewPanel(viewType, title, column, options) {
        let onDispose = null;
        const p = {
          viewType, title, column, options,
          webview: { html: '' },
          reveal() {},
          onDidDispose(cb) { onDispose = cb; },
          dispose() { onDispose?.(); },
        };
        panels.push(p);
        return p;
      },
    },
    lm: {
      selectChatModels: async () => lmModels,
      registerTool(name, handler) {
        tools.set(name, handler);
        return { dispose() { tools.delete(name); } };
      },
    },
    chat: {
      createChatParticipant(id, handler) {
        chatHandler = handler;
        participantObj = { id, iconPath: null, dispose() { chatHandler = null; } };
        return participantObj;
      },
    },
  });

  const makeStream = () => {
    const events = { progress: [], markdown: [], buttons: [] };
    return {
      events,
      progress(msg) { events.progress.push(msg); },
      markdown(msg) { events.markdown.push(msg); },
      button(btn) { events.buttons.push(btn); },
    };
  };

  const subs1 = [];
  const subs2 = [];
  try {
    await vscodeExt.activate(
      { subscriptions: subs1, workspaceState, extensionUri: 'ext://contextarium' },
      makeFakeVscode(),
      {
        boardsDir: join(regDir, 'boards'),
        runPrSync: async info => {
          prCalls.push(info);
          return { pr: 42, repo: 'ericslandry/contextarium', status: 'committed', revision: 2 };
        },
        spawnPrWatch: async info => {
          prWatchCalls.push(info);
          return {
            initial: { pr: 42, repo: 'ericslandry/contextarium' },
            stop() { prWatchStops++; },
          };
        },
      },
    );
    assert.equal(participantObj.id, 'contextarium.chat');
    assert.equal(participantObj.iconPath, 'ext://contextarium/icon.png');

    // 1. @contextarium /brief defaults to non-blocking background queue (<1s) AND supports asyncComposition: false inline mode.
    asyncSetting.value = false;
    const briefStream = makeStream();
    await chatHandler(
      {
        command: 'brief',
        prompt: 'OAuth PKCE flow',
        references: [
          { name: 'PresetEditor.java', value: { uri: { relative: 'PresetEditor.java' } } },
        ],
        model: {
          async sendRequest(messages) {
            assert.match(messages[0].content, /OAuth PKCE flow/);
            assert.match(messages[0].content, /4-5 stop guided Story Beat/);
            assert.match(messages[0].content, /Active VS Code editor context/);
            assert.match(messages[0].content, /src\/auth\.ts/);
            assert.match(messages[0].content, /verifyPkce/);
            assert.match(messages[0].content, /Missing PKCE verifier check/);
            assert.doesNotMatch(messages[0].content, /Info hint ignored/);
            assert.match(messages[0].content, /Recent Copilot Chat history/);
            assert.match(messages[0].content, /CaptureOneMetadataPresetCreator/);
            assert.match(messages[0].content, /Explicitly attached files\/references/);
            assert.match(messages[0].content, /PresetEditor\.java/);
            assert.match(messages[0].content, /updatePreset/);
            return {
              text: (async function* () {
                yield '```json\n';
                yield JSON.stringify({
                  upsert: [
                    {
                      id: 'pkce-intro', title: 'OAuth PKCE', x: 0, y: 0, width: 520, height: 260,
                      html: '<section class="ct-stage"><h1>OAuth PKCE</h1><p>Proof Key for Code Exchange.</p></section>',
                    },
                  ],
                  focusId: 'pkce-intro',
                  beats: [{ id: 'pkce-intro', caption: 'Why PKCE protects public clients.' }],
                  summary: 'Composed an OAuth PKCE walkthrough.',
                });
                yield '\n```';
              })(),
            };
          },
        },
      },
      {
        history: [
          { prompt: 'Explain CaptureOneMetadataPresetCreator preset XML flow' },
          { participant: 'copilot', response: [{ value: { value: 'PresetEditor reads XML nodes and writes preset keys.' } }] },
        ],
      },
      briefStream,
      {},
    );
    assert.equal(panels.length, 1);
    assert.equal(briefStream.events.markdown.length, 1);
    assert.match(briefStream.events.markdown[0], /^Composed an OAuth PKCE walkthrough\.\n\n\*~.+ est\. tokens this run · .+ session total\*$/);
    assert.equal(briefStream.events.buttons[0].command, 'contextarium.openCanvas');
    const savedDoc = persisted.get(vscodeExt.STORAGE_KEY);
    assert.equal(savedDoc.format, 'contextarium-workspace');
    assert.equal(savedDoc.compositions.length, 1);
    assert.equal(savedDoc.compositions[0].id, 'pkce-intro');

    // 2. @contextarium /pr runs live polling by default, updates status bar, supports status/stop and --once.
    const prWatchStream = makeStream();
    await chatHandler({ command: 'pr', prompt: '42' }, {}, prWatchStream, {});
    assert.equal(prWatchCalls.length, 1);
    assert.equal(prWatchCalls[0].cwd, regDir);
    assert.ok(prWatchCalls[0].args.includes('pr') && prWatchCalls[0].args.includes('42') && prWatchCalls[0].args.includes('--interval'));
    assert.match(prWatchStream.events.markdown[0], /Watching \*\*PR #42\*\*/);
    assert.equal(statusBarItem.visible, true);
    assert.match(statusBarItem.text, /PR #42/);

    const prStatusStream = makeStream();
    await chatHandler({ command: 'pr', prompt: 'status' }, {}, prStatusStream, {});
    assert.match(prStatusStream.events.markdown[0], /Watching \*\*PR #42\*\*/);

    const prStopStream = makeStream();
    await chatHandler({ command: 'pr', prompt: 'stop' }, {}, prStopStream, {});
    assert.equal(prWatchStops, 1);
    assert.equal(statusBarItem.visible, false);
    assert.match(prStopStream.events.markdown[0], /Stopped/);

    const prOnceStream = makeStream();
    await chatHandler({ command: 'pr', prompt: '42 --once' }, {}, prOnceStream, {});
    assert.equal(prCalls.length, 1);
    assert.ok(prCalls[0].args.includes('--once'));
    assert.match(prOnceStream.events.markdown[0], /PR #42/);

    // Reject injected CLI flags in @contextarium /pr.
    const prBadFlagStream = makeStream();
    await chatHandler({ command: 'pr', prompt: '42 --url http://127.0.0.1:9999 --once' }, {}, prBadFlagStream, {});
    assert.match(prBadFlagStream.events.markdown[0], /Unsupported PR option: --url/);

    // 3. /pr auto-cleanup leaves the loopback bridge disabled; @contextarium /bridge on, status, off works cleanly.
    const bridgeAfterPrStream = makeStream();
    await chatHandler({ command: 'bridge', prompt: '' }, {}, bridgeAfterPrStream, {});
    assert.match(bridgeAfterPrStream.events.markdown[0], /disabled/i);
    const bridgeOnStream = makeStream();
    await chatHandler({ command: 'bridge', prompt: 'on' }, {}, bridgeOnStream, {});
    assert.match(bridgeOnStream.events.markdown[0], /enabled/i);
    const bridgeStatusStream = makeStream();
    await chatHandler({ command: 'bridge', prompt: '' }, {}, bridgeStatusStream, {});
    assert.match(bridgeStatusStream.events.markdown[0], /enabled/i);
    const bridgeOffStream = makeStream();
    await chatHandler({ command: 'bridge', prompt: 'off' }, {}, bridgeOffStream, {});
    assert.match(bridgeOffStream.events.markdown[0], /disabled/i);

    // 4. Reload extension with persisted workspaceState -> restores pkce-intro automatically!
    for (const sub of subs1.reverse()) sub.dispose();
    vscodeExt.deactivate();

    await vscodeExt.activate(
      { subscriptions: subs2, workspaceState, extensionUri: 'ext://contextarium' },
      makeFakeVscode(),
      { boardsDir: join(regDir, 'boards') },
    );
    const restoredRaw = await tools.get('contextarium_inspect_workspace').invoke({ input: {} });
    const restored = JSON.parse(restoredRaw.content[0].value);
    assert.equal(restored.workspace.compositions.length, 1);
    assert.equal(restored.workspace.compositions[0].id, 'pkce-intro');

    // 4b. @contextarium /boards save, list, clear, load, delete with 0 AI calls.
    const boardSaveStream = makeStream();
    await chatHandler({ command: 'boards', prompt: 'save Auth Deep Dive' }, {}, boardSaveStream, {});
    assert.match(boardSaveStream.events.markdown[0], /Saved board \*\*Auth Deep Dive\*\*/);

    const boardListStream = makeStream();
    await chatHandler({ command: 'boards', prompt: 'list' }, {}, boardListStream, {});
    assert.match(boardListStream.events.markdown[0], /auth-deep-dive/);

    // 5. @contextarium /clear empties workspace and persists empty board.
    const clearStream = makeStream();
    await chatHandler({ command: 'clear', prompt: '' }, {}, clearStream, {});
    assert.match(clearStream.events.markdown[0], /Cleared/);
    assert.equal(persisted.get(vscodeExt.STORAGE_KEY).compositions.length, 0);

    // 6. @contextarium /boards load restores the saved named board after /clear, then delete removes it.
    const boardLoadStream = makeStream();
    await chatHandler({ command: 'boards', prompt: 'load auth-deep-dive' }, {}, boardLoadStream, {});
    assert.match(boardLoadStream.events.markdown[0], /Loaded board \*\*Auth Deep Dive\*\*/);
    assert.equal(persisted.get(vscodeExt.STORAGE_KEY).compositions.length, 1);
    assert.equal(persisted.get(vscodeExt.STORAGE_KEY).compositions[0].id, 'pkce-intro');

    const boardDelStream = makeStream();
    await chatHandler({ command: 'boards', prompt: 'delete auth-deep-dive' }, {}, boardDelStream, {});
    assert.match(boardDelStream.events.markdown[0], /Deleted saved board `auth-deep-dive`/);

    // 7. Async extension-host queue (default asyncComposition = true) unblocks chat immediately,
    // commits in background, supersedes older jobs, and supports POST /api/compose.
    asyncSetting.value = true;
    let resolve1, resolve2;
    const delayed1 = { promise: new Promise(r => { resolve1 = r; }), resolve: resolve1 };
    const delayed2 = { promise: new Promise(r => { resolve2 = r; }), resolve: resolve2 };
    let reqCount = 0;
    const slowModel = {
      async sendRequest(_messages, _opts, token) {
        const idx = ++reqCount;
        const gate = idx === 1 ? delayed1 : delayed2;
        return {
          text: (async function* () {
            const aborted = await Promise.race([
              gate.promise.then(() => false),
              new Promise(resolve => {
                if (token?.isCancellationRequested) resolve(true);
                else token?.onCancellationRequested?.(() => resolve(true));
              }),
            ]);
            if (aborted) return;
            yield JSON.stringify({
              upsert: [{ id: 'async-panel-' + idx, title: 'Async ' + idx, x: 0, y: 0, width: 420, height: 220, html: '<p>Async</p>' }],
              focusId: 'async-panel-' + idx,
              summary: 'Done ' + idx,
            });
          })(),
        };
      },
    };
    lmModels = [slowModel];
    const asyncStream1 = makeStream();
    await chatHandler({ command: '', prompt: 'First async graph', model: slowModel }, {}, asyncStream1, {});
    assert.match(asyncStream1.events.markdown[0], /in the background/i);
    assert.equal(asyncStream1.events.buttons[0].command, 'contextarium.openCanvas');
    await new Promise(r => setTimeout(r, 20));

    // Supersede job 1 with job 2 before job 1 finishes.
    const asyncStream2 = makeStream();
    await chatHandler({ command: '', prompt: 'Second async graph', model: slowModel }, {}, asyncStream2, {});
    assert.match(asyncStream2.events.markdown[0], /in the background/i);
    delayed1.resolve();
    delayed2.resolve();
    await poll(async () => {
      const s = JSON.parse((await tools.get('contextarium_inspect_workspace').invoke({ input: {} })).content[0].value);
      return s.workspace.compositions.some(c => c.id === 'async-panel-2');
    }, 'second async job committed after superseding first');
    const afterAsync = JSON.parse((await tools.get('contextarium_inspect_workspace').invoke({ input: {} })).content[0].value);
    assert.equal(afterAsync.workspace.compositions.some(c => c.id === 'async-panel-1'), false);

    // POST /api/compose triggers the VS Code background queue cleanly.
    const bridgeInfo = JSON.parse((await tools.get('contextarium_configure_bridge').invoke({ input: { enabled: true } })).content[0].value);
    const bridgeReg = JSON.parse(await readFile(bridgeInfo.registryPath, 'utf8'));
    lmModels = [{
      async sendRequest() {
        return {
          text: (async function* () {
            yield JSON.stringify({
              upsert: [{ id: 'via-api-compose', title: 'Via Compose API', x: 600, y: 0, width: 380, height: 200, html: '<p>Composed</p>' }],
              focusId: 'via-api-compose',
            });
          })(),
        };
      },
    }];
    const composeRes = await fetch(bridgeInfo.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridgeReg.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: 'Map via compose API', command: 'brief' }),
    });
    assert.equal(composeRes.status, 202);
    await poll(async () => {
      const s = JSON.parse((await tools.get('contextarium_inspect_workspace').invoke({ input: {} })).content[0].value);
      return s.workspace.compositions.some(c => c.id === 'via-api-compose');
    }, 'POST /api/compose committed async panel');

    // sessionUsage telemetry tracks runs/tokens and sessionTokenBudget blocks further AI authoring while leaving /pr unrestricted.
    const usageSnap = JSON.parse((await tools.get('contextarium_inspect_workspace').invoke({ input: {} })).content[0].value).sessionUsage;
    assert.ok(usageSnap.runs >= 2);
    assert.ok(usageSnap.totalEstimatedTokens > 0);
    budgetSetting.value = 1;
    const cappedStream = makeStream();
    await chatHandler({ command: 'brief', prompt: 'Should hit cap', model: lmModels[0] }, {}, cappedStream, {});
    assert.match(cappedStream.events.markdown[0], /Session token budget reached/);
    assert.match(cappedStream.events.markdown[0], /Zero-AI commands/);
    const cappedComposeRes = await fetch(bridgeInfo.url + '/compose', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + bridgeReg.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: 'Blocked by cap' }),
    });
    assert.equal(cappedComposeRes.status, 400);
    // Zero-AI /pr remains unrestricted even when AI budget is reached.
    const prAllowedStream = makeStream();
    await chatHandler({ command: 'pr', prompt: 'status' }, {}, prAllowedStream, {});
    assert.match(prAllowedStream.events.markdown[0], /PR watcher/);
    budgetSetting.value = 0;

    await tools.get('contextarium_configure_bridge').invoke({ input: { enabled: false } });
  } finally {
    if (prevReg === undefined) delete process.env.CONTEXTARIUM_BRIDGE_REGISTRY;
    else process.env.CONTEXTARIUM_BRIDGE_REGISTRY = prevReg;
    for (const sub of subs1.reverse()) sub.dispose();
    for (const sub of subs2.reverse()) sub.dispose();
    vscodeExt.deactivate();
    await rm(regDir, { recursive: true, force: true }).catch(() => {});
  }
});
