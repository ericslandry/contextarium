'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');

function buildWebviewHtml({ url, origin }) {
  const safeUrl = String(url).replaceAll('"', '&quot;');
  const safeOrigin = String(origin).replaceAll('"', '');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; frame-src ${safeOrigin};">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Contextarium</title>
  <style>
    html, body, iframe {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      border: 0;
      overflow: hidden;
      background: #0b0f16;
      display: block;
    }
  </style>
</head>
<body>
  <iframe src="${safeUrl}" title="Contextarium spatial canvas" allow="clipboard-write"></iframe>
</body>
</html>`;
}

let controller = null;
let panel = null;

async function loadControllerFactory() {
  const moduleUrl = pathToFileURL(path.join(__dirname, 'controller.mjs')).href;
  const mod = await import(moduleUrl);
  return mod.createVscodeController;
}

async function activate(context, vscodeOverride) {
  const vscode = vscodeOverride || require('vscode');
  const createVscodeController = await loadControllerFactory();
  controller = createVscodeController();

  async function ensurePanel(loadExample = false) {
    if (panel) {
      if (loadExample) {
        const opened = await controller.openExample('vscode-main');
        panel.webview.html = buildWebviewHtml(opened);
      }
      panel.reveal(vscode.ViewColumn.Beside, true);
      return;
    }
    const opened = loadExample
      ? await controller.openExample('vscode-main')
      : await controller.openCanvas('vscode-main');
    panel = vscode.window.createWebviewPanel(
      'contextariumCanvas',
      'Contextarium',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        portMapping: [{ webviewPort: opened.port, extensionHostPort: opened.port }],
      },
    );
    panel.webview.html = buildWebviewHtml(opened);
    panel.onDidDispose(() => {
      panel = null;
      controller?.closeView('vscode-main');
    });
  }

  const disposables = [
    vscode.commands.registerCommand('contextarium.openCanvas', () => ensurePanel(false)),
    vscode.commands.registerCommand('contextarium.openExample', () => ensurePanel(true)),
    vscode.commands.registerCommand('contextarium.clearCanvas', async () => {
      await controller.controlCanvas({ action: 'clear' });
    }),
  ];

  const jsonResult = value => new vscode.LanguageModelToolResult([
    new vscode.LanguageModelTextPart(JSON.stringify(value)),
  ]);

  if (vscode.lm && typeof vscode.lm.registerTool === 'function') {
    disposables.push(
      vscode.lm.registerTool('contextarium_inspect_workspace', {
        prepareInvocation() {
          return { invocationMessage: 'Inspecting Contextarium workspace' };
        },
        async invoke() {
          return jsonResult(await controller.inspectWorkspace());
        },
      }),
      vscode.lm.registerTool('contextarium_commit_workspace', {
        prepareInvocation(options) {
          const count = Array.isArray(options?.input?.upsert) ? options.input.upsert.length : 0;
          return {
            invocationMessage: count
              ? `Updating ${count} Contextarium panel${count === 1 ? '' : 's'}`
              : 'Updating Contextarium workspace',
          };
        },
        async invoke(options) {
          await ensurePanel(false);
          return jsonResult(await controller.commitWorkspace(options?.input ?? {}));
        },
      }),
      vscode.lm.registerTool('contextarium_control_canvas', {
        prepareInvocation(options) {
          return { invocationMessage: `Controlling Contextarium canvas (${options?.input?.action ?? 'action'})` };
        },
        async invoke(options) {
          if (options?.input?.action !== 'clear') await ensurePanel(false);
          return jsonResult(await controller.controlCanvas(options?.input ?? {}));
        },
      }),
      vscode.lm.registerTool('contextarium_configure_bridge', {
        prepareInvocation(options) {
          const state = options?.input?.enabled === true ? 'Enabling'
            : options?.input?.enabled === false ? 'Disabling'
              : 'Checking';
          return { invocationMessage: `${state} Contextarium loopback bridge` };
        },
        async invoke(options) {
          if (options?.input?.enabled === true) await ensurePanel(false);
          return jsonResult(await controller.configureBridge(options?.input ?? {}));
        },
      }),
    );
  }

  context.subscriptions.push(...disposables, {
    dispose() {
      panel?.dispose();
      panel = null;
      controller?.dispose();
      controller = null;
    },
  });
}

function deactivate() {
  panel?.dispose();
  panel = null;
  controller?.dispose();
  controller = null;
}

module.exports = { activate, deactivate, buildWebviewHtml };
