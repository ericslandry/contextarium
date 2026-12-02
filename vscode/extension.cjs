'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');

const STORAGE_KEY = 'contextarium.workspace.v1';
const DIAGNOSTIC_SEVERITIES = ['error', 'warning', 'info', 'hint'];

function collectActiveEditorContext(vscode, { maxLines = 160, maxChars = 8000, maxDiagnostics = 12 } = {}) {
  const editor = vscode?.window?.activeTextEditor;
  const doc = editor?.document;
  if (!doc) return null;

  const file = (typeof vscode?.workspace?.asRelativePath === 'function' && doc.uri)
    ? vscode.workspace.asRelativePath(doc.uri, false)
    : (doc.fileName || doc.uri?.fsPath || '');
  if (!file) return null;

  const languageId = String(doc.languageId || '');
  const fullText = typeof doc.getText === 'function' ? String(doc.getText()) : '';
  const allLines = fullText ? fullText.split(/\r?\n/) : [];
  const totalLines = Number.isInteger(doc.lineCount) ? doc.lineCount : allLines.length;

  let selection = null;
  let excerpt = null;
  let truncated = false;

  const sel = editor.selection;
  if (sel && !sel.isEmpty && typeof doc.getText === 'function') {
    const rawSel = String(doc.getText(sel));
    truncated = rawSel.length > maxChars;
    selection = {
      startLine: (sel.start?.line ?? 0) + 1,
      endLine: (sel.end?.line ?? sel.start?.line ?? 0) + 1,
      text: truncated ? rawSel.slice(0, maxChars) : rawSel,
    };
  } else if (allLines.length > 0) {
    const cursorLine = Math.max(0, Math.min(allLines.length - 1, sel?.active?.line ?? 0));
    const half = Math.floor(maxLines / 2);
    const startIdx = allLines.length <= maxLines
      ? 0
      : Math.max(0, Math.min(allLines.length - maxLines, cursorLine - half));
    const endIdx = Math.min(allLines.length, startIdx + maxLines);
    const joined = allLines.slice(startIdx, endIdx).join('\n');
    truncated = startIdx > 0 || endIdx < allLines.length || joined.length > maxChars;
    excerpt = {
      startLine: startIdx + 1,
      endLine: endIdx,
      text: joined.length > maxChars ? joined.slice(0, maxChars) : joined,
    };
  }

  const diagnostics = [];
  if (doc.uri && typeof vscode?.languages?.getDiagnostics === 'function') {
    const rawDiags = vscode.languages.getDiagnostics(doc.uri) || [];
    for (const d of rawDiags) {
      if (diagnostics.length >= maxDiagnostics) break;
      const sevIndex = typeof d?.severity === 'number' ? d.severity : 0;
      if (sevIndex > 1) continue;
      diagnostics.push({
        severity: DIAGNOSTIC_SEVERITIES[sevIndex] || 'error',
        line: (d?.range?.start?.line ?? 0) + 1,
        message: String(d?.message ?? '').slice(0, 240),
        ...(d?.source ? { source: String(d.source) } : {}),
      });
    }
  }

  return {
    file,
    languageId,
    totalLines,
    truncated,
    ...(selection ? { selection } : {}),
    ...(excerpt ? { excerpt } : {}),
    ...(diagnostics.length ? { diagnostics } : {}),
  };
}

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

async function loadControllerModule() {
  const moduleUrl = pathToFileURL(path.join(__dirname, 'controller.mjs')).href;
  return import(moduleUrl);
}

async function activate(context, vscodeOverride, controllerOptions = {}) {
  const vscode = vscodeOverride || require('vscode');
  const {
    createVscodeController,
    buildChatCompositionPrompt,
    extractJsonCandidate,
  } = await loadControllerModule();

  const storage = context.workspaceState
    ? {
        load: () => context.workspaceState.get(STORAGE_KEY),
        save: doc => context.workspaceState.update(STORAGE_KEY, doc),
      }
    : null;

  controller = createVscodeController({ storage, ...controllerOptions });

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

  if (vscode.chat && typeof vscode.chat.createChatParticipant === 'function') {
    const participant = vscode.chat.createChatParticipant('contextarium.chat', async (request, _chatContext, stream, token) => {
      const cmd = request.command || '';
      const promptText = String(request.prompt ?? '').trim();

      if (cmd === 'clear') {
        await controller.controlCanvas({ action: 'clear' });
        stream.markdown('Cleared the Contextarium canvas.');
        return;
      }

      if (cmd === 'bridge') {
        const arg = promptText.toLowerCase();
        if (arg === 'on' || arg === 'enable') {
          await ensurePanel(false);
          const status = await controller.configureBridge({ enabled: true });
          stream.markdown(`Loopback bridge enabled at \`${status.url}\` (active registry updated at \`~/.contextarium/active-bridge.json\`).`);
          return;
        }
        if (arg === 'off' || arg === 'disable') {
          await controller.configureBridge({ enabled: false });
          stream.markdown('Loopback bridge disabled and session token revoked.');
          return;
        }
        const status = await controller.configureBridge({});
        stream.markdown(status.enabled
          ? `Loopback bridge is **enabled** at \`${status.url}\`. Run \`@contextarium /bridge off\` to disable it.`
          : 'Loopback bridge is **disabled**. Run `@contextarium /bridge on` to enable it.');
        return;
      }

      if (cmd === 'pr') {
        await ensurePanel(false);
        stream.progress('Syncing GitHub pull request with zero AI calls...');
        const cwd = vscode.workspace?.workspaceFolders?.[0]?.uri?.fsPath || process.cwd();
        try {
          const result = await controller.syncPr({ target: promptText, cwd });
          const prLabel = result.pr ? `PR #${result.pr}` : 'pull request';
          stream.markdown(`Synced **${prLabel}**${result.repo ? ` (${result.repo})` : ''} onto the Contextarium canvas (0 AI calls).`);
        } catch (error) {
          stream.markdown(`Could not sync PR: ${error instanceof Error ? error.message : String(error)}`);
        }
        return;
      }

      await ensurePanel(false);
      if (!request.model) {
        stream.markdown('No Copilot language model is available in this chat session.');
        return;
      }

      const state = await controller.inspectWorkspace();
      const editorContext = collectActiveEditorContext(vscode);
      const composedPrompt = buildChatCompositionPrompt({
        command: cmd,
        prompt: promptText,
        guide: state.guide,
        state,
        editorContext,
      });

      stream.progress('Composing Contextarium workspace...');
      controller.setStatus('Composing', 'busy', cmd ? `/${cmd}` : null);
      try {
        const messageFactory = vscode.LanguageModelChatMessage?.User ?? (text => ({ role: 'user', content: text }));
        const response = await request.model.sendRequest([messageFactory(composedPrompt)], {}, token);
        let raw = '';
        for await (const chunk of response.text) raw += chunk;
        const candidate = extractJsonCandidate(raw);
        const committed = await controller.commitWorkspace({ ...candidate, ignoreMissingRemovals: true });
        const summary = typeof candidate.summary === 'string' && candidate.summary.trim()
          ? candidate.summary.trim()
          : `Updated Contextarium (${committed.compositions.length} panel${committed.compositions.length === 1 ? '' : 's'}, ${committed.beats} beat${committed.beats === 1 ? '' : 's'}).`;
        stream.markdown(summary);
        if (typeof stream.button === 'function') {
          stream.button({ command: 'contextarium.openCanvas', title: 'Reveal Contextarium Canvas' });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        controller.setStatus('Composition failed', 'error', message.slice(0, 90));
        stream.markdown(`Could not update Contextarium: ${message}`);
      }
    });
    if (vscode.Uri && typeof vscode.Uri.joinPath === 'function' && context.extensionUri) {
      participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'icon.png');
    }
    disposables.push(participant);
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

module.exports = { activate, deactivate, buildWebviewHtml, collectActiveEditorContext, STORAGE_KEY };
