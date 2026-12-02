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

  const openCommand = vscode.commands.registerCommand('contextarium.openExample', async () => {
    if (panel) {
      panel.reveal(vscode.ViewColumn.Beside);
      return;
    }
    const opened = await controller.openExample('vscode-main');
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
  });

  const disposables = [openCommand];

  if (vscode.lm && typeof vscode.lm.registerTool === 'function') {
    const renameTool = vscode.lm.registerTool('contextarium_rename_panel', {
      prepareInvocation(options) {
        const id = options?.input?.id ?? '';
        const title = options?.input?.title ?? '';
        return {
          invocationMessage: `Renaming Contextarium panel "${id}" to "${title}"`,
        };
      },
      async invoke(options) {
        const result = controller.renamePanel(options?.input ?? {});
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(JSON.stringify(result)),
        ]);
      },
    });
    disposables.push(renameTool);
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
