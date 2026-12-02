import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { openBenchmarkBrowser, poll } from '../dev/benchmark-browser.mjs';
import { findBrowserExecutable } from '../runtime/capture.mjs';
import { createVscodeController } from '../vscode/controller.mjs';

const require = createRequire(import.meta.url);
const vscodeExt = require('../vscode/extension.cjs');

test('VS Code Milestone 1 controller updates a panel title live over SSE without stealing manual camera or breaking interactivity', async () => {
  const browserPath = findBrowserExecutable();
  assert.ok(browserPath, 'Expected Edge or Chromium executable for live Webview round-trip test');

  const controller = createVscodeController();
  const browser = await openBenchmarkBrowser(browserPath);
  try {
    const opened = await controller.openExample('vscode-test');
    assert.ok(opened.url.startsWith('http://127.0.0.1:'));
    assert.equal(opened.panels.length, 5);

    await browser.resize(1280, 800);
    // Navigate directly without navigate()'s empty-canvas wait since about-contextarium.json loads immediately.
    await browser.evaluate(`location.href = ${JSON.stringify(opened.url)}`);
    await poll(() => browser.evaluate('document.querySelectorAll("#world .composition").length === 5'), 'about-contextarium mounted');

    // Manually pan and zoom to claim human camera control (follow turns off).
    await browser.evaluate(`(() => {
      const vp = document.querySelector('#viewport');
      vp.dispatchEvent(new WheelEvent('wheel', { deltaY: -180, clientX: 640, clientY: 400, bubbles: true, cancelable: true }));
    })()`);
    await poll(() => browser.evaluate('document.querySelector("#follow").getAttribute("aria-pressed") === "false"'), 'manual zoom took camera control');
    await browser.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');

    const beforeTransform = await browser.evaluate('document.querySelector("#world").style.transform');
    const beforeHeading = await browser.evaluate('document.querySelector("#surface-toolkit h2").textContent');
    assert.equal(beforeHeading, 'Drive with /cx*');

    // Mark the DOM article node so we can prove in-place update without reload or replacement.
    await browser.evaluate('document.querySelector("#surface-toolkit").dataset.marker = "same-node"');

    // Invoke the same rename path as the VS Code Language Model Tool.
    const renamed = controller.renamePanel({ id: 'toolkit', title: 'Command Deck' });
    assert.equal(renamed.ok, true);
    assert.equal(renamed.id, 'toolkit');
    assert.equal(renamed.title, 'Command Deck');
    assert.equal(renamed.revision, 1);

    await poll(
      () => browser.evaluate('document.querySelector("#surface-toolkit h2")?.textContent === "Command Deck"'),
      'renamed heading rendered live via SSE delta',
    );

    const afterState = await browser.evaluate(`(() => {
      const article = document.querySelector('#surface-toolkit');
      const jumpOption = [...document.querySelectorAll('#jump option')].find(o => o.value === 'toolkit');
      const worldTransform = document.querySelector('#world').style.transform;
      // Exercise interactive panel tab + linked brushing after rename.
      document.querySelector('#surface-toolkit [data-cmd="bridge"]').click();
      const bridgeSelected = document.querySelector('#surface-live-feeds [data-pane="feed:bridge"]').classList.contains('selected');
      // Step Story Beat after rename.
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
    assert.equal(afterState.worldTransform, beforeTransform, 'manual camera transform was not stolen by the rename');
    assert.equal(afterState.bridgeSelected, true, 'interactive panel tabs and linked brushing still work after rename');
    assert.ok(afterState.beatCaption.length > 0, 'Story Beat stepping still works after rename');
  } finally {
    await browser.close();
    controller.dispose();
  }
});

test('VS Code extension.cjs activates, builds CSP-locked loopback Webview HTML, and handles Language Model Tool calls', async () => {
  const manifest = JSON.parse(await readFile(new URL('../vscode/package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.contributes.commands[0].command, 'contextarium.openExample');
  assert.equal(manifest.contributes.languageModelTools[0].name, 'contextarium_rename_panel');

  const commands = new Map();
  const tools = new Map();
  const panels = [];
  const subscriptions = [];

  class FakeTextPart {
    constructor(value) { this.value = value; }
  }
  class FakeToolResult {
    constructor(parts) { this.content = parts; }
  }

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

  try {
    await vscodeExt.activate({ subscriptions }, fakeVscode);
    assert.ok(commands.has('contextarium.openExample'));
    assert.ok(tools.has('contextarium_rename_panel'));

    // Calling tool before opening canvas fails with a clear message.
    await assert.rejects(
      () => tools.get('contextarium_rename_panel').invoke({ input: { id: 'toolkit', title: 'New' } }),
      /not open/i,
    );

    // Open example canvas and verify Webview options + strict CSP iframe HTML.
    await commands.get('contextarium.openExample')();
    assert.equal(panels.length, 1);
    const panel = panels[0];
    assert.equal(panel.options.enableScripts, true);
    assert.equal(panel.options.retainContextWhenHidden, true);
    assert.equal(panel.options.portMapping.length, 1);
    const port = panel.options.portMapping[0].extensionHostPort;
    assert.match(panel.webview.html, new RegExp(`frame-src http://127\\.0\\.0\\.1:${port};`));
    assert.match(panel.webview.html, new RegExp(`<iframe src="http://127\\.0\\.0\\.1:${port}/[0-9a-f-]+/"`));

    // Invoke Language Model Tool to rename a panel by partial title.
    const prep = tools.get('contextarium_rename_panel').prepareInvocation({ input: { id: 'Live PRs', title: 'Live Streams' } });
    assert.match(prep.invocationMessage, /Live Streams/);
    const res = await tools.get('contextarium_rename_panel').invoke({ input: { id: 'Live PRs', title: 'Live Streams' } });
    const payload = JSON.parse(res.content[0].value);
    assert.equal(payload.ok, true);
    assert.equal(payload.id, 'live-feeds');
    assert.equal(payload.title, 'Live Streams');

    // Re-running command reveals existing tab instead of opening a duplicate.
    await commands.get('contextarium.openExample')();
    assert.equal(panels.length, 1);
    assert.equal(panel.revealed, 1);
  } finally {
    for (const sub of subscriptions.reverse()) sub.dispose();
    vscodeExt.deactivate();
  }
});
