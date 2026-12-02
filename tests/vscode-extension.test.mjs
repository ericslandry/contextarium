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
import { createVscodeController } from '../vscode/controller.mjs';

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
    assert.equal(opened.panels.length, 5);

    await browser.resize(1280, 800);
    await browser.evaluate(`location.href = ${JSON.stringify(opened.url)}`);
    await poll(() => browser.evaluate('document.querySelectorAll("#world .composition").length === 5'), 'about-contextarium mounted');

    // Manually zoom to claim human camera control (follow turns off).
    await browser.evaluate(`(() => {
      const vp = document.querySelector('#viewport');
      vp.dispatchEvent(new WheelEvent('wheel', { deltaY: -180, clientX: 640, clientY: 400, bubbles: true, cancelable: true }));
    })()`);
    await poll(() => browser.evaluate('document.querySelector("#follow").getAttribute("aria-pressed") === "false"'), 'manual zoom took camera control');
    await browser.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');

    const beforeTransform = await browser.evaluate('document.querySelector("#world").style.transform');
    await browser.evaluate('document.querySelector("#surface-toolkit").dataset.marker = "same-node"');

    // Partial upsert renames toolkit in place AND adds a new composition in one atomic commit.
    const committed = await controller.commitWorkspace({
      upsert: [
        { id: 'toolkit', title: 'Command Deck' },
        {
          id: 'vscode-note', title: 'VS Code Note', x: 1480, y: 14, width: 320, height: 220,
          html: '<section class="ct-panel"><h2>Live from VS Code</h2><p>Added via Language Model Tool.</p></section>',
        },
      ],
      focusId: null,
    });
    assert.equal(committed.ok, true);
    assert.equal(committed.revision, 1);
    assert.equal(committed.compositions.length, 6);

    await poll(
      () => browser.evaluate('document.querySelector("#surface-toolkit h2")?.textContent === "Command Deck" && Boolean(document.querySelector("#surface-vscode-note"))'),
      'renamed heading and new panel rendered live via SSE delta',
    );

    const afterState = await browser.evaluate(`(() => {
      const article = document.querySelector('#surface-toolkit');
      const jumpOption = [...document.querySelectorAll('#jump option')].find(o => o.value === 'toolkit');
      const worldTransform = document.querySelector('#world').style.transform;
      document.querySelector('#surface-toolkit [data-cmd="bridge"]').click();
      const bridgeSelected = document.querySelector('#surface-live-feeds [data-pane="feed:bridge"]').classList.contains('selected');
      document.querySelector('#beat-next').click();
      const beatCaption = document.querySelector('#beat-caption').textContent;
      return {
        marker: article.dataset.marker,
        ariaLabel: article.getAttribute('aria-label'),
        jumpText: jumpOption?.textContent,
        worldTransform,
        bridgeSelected,
        beatCaption,
      };
    })()`);

    assert.equal(afterState.marker, 'same-node', 'panel updated in place without reloading or recreating DOM article');
    assert.equal(afterState.ariaLabel, 'Command Deck');
    assert.equal(afterState.jumpText, 'Command Deck');
    assert.equal(afterState.worldTransform, beforeTransform, 'manual camera transform was not stolen');
    assert.equal(afterState.bridgeSelected, true, 'interactive panel tabs and linked brushing still work after update');
    assert.ok(afterState.beatCaption.length > 0, 'Story Beat stepping still works after update');
  } finally {
    await browser.close();
    controller.dispose();
    await rm(regDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('VS Code extension.cjs exposes Marketplace metadata, 4 Language Model Tools, CSP-locked Webview, and self-contained staging', async () => {
  const manifest = JSON.parse(await readFile(new URL('../vscode/package.json', import.meta.url), 'utf8'));
  assert.notEqual(manifest.private, true, 'Marketplace extension must not be marked private');
  assert.equal(manifest.icon, 'icon.png');
  assert.ok(existsSync(new URL('../vscode/icon.png', import.meta.url)), 'PNG icon must exist for VS Marketplace');
  assert.deepEqual(manifest.contributes.commands.map(c => c.command), [
    'contextarium.openCanvas',
    'contextarium.openExample',
    'contextarium.clearCanvas',
  ]);
  assert.deepEqual(manifest.contributes.languageModelTools.map(t => t.name), [
    'contextarium_inspect_workspace',
    'contextarium_commit_workspace',
    'contextarium_control_canvas',
    'contextarium_configure_bridge',
  ]);

  const commands = new Map();
  const tools = new Map();
  const panels = [];
  const subscriptions = [];
  const regDir = await mkdtemp(join(tmpdir(), 'contextarium-vscode-ext-'));
  const prevReg = process.env.CONTEXTARIUM_BRIDGE_REGISTRY;
  process.env.CONTEXTARIUM_BRIDGE_REGISTRY = join(regDir, 'active-bridge.json');

  class FakeTextPart { constructor(value) { this.value = value; } }
  class FakeToolResult { constructor(parts) { this.content = parts; } }

  const fakeVscode = {
    ViewColumn: { Beside: 2 },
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
          webview: { html: '' },
          revealed: 0,
          disposed: false,
          reveal() { this.revealed++; },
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
    assert.equal(commands.size, 3);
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
    assert.match(panels[0].webview.html, new RegExp(`frame-src http://127\\.0\\.0\\.1:${port};`));

    // Control tool focuses and plays Story Beats cleanly.
    const focused = await callTool('contextarium_control_canvas', { action: 'focus', targetId: 'Hello VS Code' });
    assert.equal(focused.status, 'focused');
    assert.equal(focused.id, 'card-1');
    const playing = await callTool('contextarium_control_canvas', { action: 'play' });
    assert.equal(playing.status, 'playing');

    // Bridge tool enables and disables token-gated loopback API cleanly.
    const bridgeOn = await callTool('contextarium_configure_bridge', { enabled: true });
    assert.equal(bridgeOn.enabled, true);
    assert.ok(bridgeOn.url.endsWith('/api') && bridgeOn.token.length >= 64);
    assert.ok(existsSync(join(regDir, 'active-bridge.json')));
    const bridgeOff = await callTool('contextarium_configure_bridge', { enabled: false });
    assert.equal(bridgeOff.enabled, false);
    assert.equal(existsSync(join(regDir, 'active-bridge.json')), false);

    // Clear command empties workspace cleanly.
    await commands.get('contextarium.clearCanvas')();
    assert.equal((await callTool('contextarium_inspect_workspace')).workspace.compositions.length, 0);

    // Verify self-contained .vsix staging script stages and cleans up cleanly.
    const stageScript = new URL('../vscode/scripts/stage.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
    await execFileAsync(process.execPath, [stageScript], { env });
    assert.ok(existsSync(new URL('../vscode/bundled/runtime/workspace.mjs', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/bundled/runtime/spatial.mjs', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/bundled/examples/about-contextarium.json', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/bundled/SKILL.md', import.meta.url)));
    assert.ok(existsSync(new URL('../vscode/LICENSE', import.meta.url)));
    await execFileAsync(process.execPath, [stageScript, '--clean'], { env });
    assert.equal(existsSync(new URL('../vscode/bundled', import.meta.url)), false);
  } finally {
    if (prevReg === undefined) delete process.env.CONTEXTARIUM_BRIDGE_REGISTRY;
    else process.env.CONTEXTARIUM_BRIDGE_REGISTRY = prevReg;
    for (const sub of subscriptions.reverse()) sub.dispose();
    vscodeExt.deactivate();
    await rm(regDir, { recursive: true, force: true }).catch(() => {});
  }
});
