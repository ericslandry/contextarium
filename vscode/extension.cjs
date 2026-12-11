'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const STORAGE_KEY = 'contextarium.workspace.v1';
const DIAGNOSTIC_SEVERITIES = ['error', 'warning', 'info', 'hint'];

function resolveMcpLauncher(mcpPath, { nodeCommand = null, nodeEnv = null } = {}) {
  if (nodeCommand) {
    return {
      command: nodeCommand,
      args: [mcpPath],
      ...(nodeEnv && Object.keys(nodeEnv).length ? { env: nodeEnv } : {}),
    };
  }
  try {
    execFileSync('node', ['-v'], { stdio: 'ignore', timeout: 2500 });
    return { command: 'node', args: [mcpPath] };
  } catch {
    return {
      command: process.execPath,
      args: [mcpPath],
      env: { ELECTRON_RUN_AS_NODE: '1' },
    };
  }
}

function defaultAntigravityPluginDir() {
  return path.join(os.homedir(), '.gemini', 'config', 'plugins', 'contextarium');
}

function resolveBundledAsset(extensionPath, bundledRel, devRel) {
  const bundled = path.join(extensionPath, bundledRel);
  if (fs.existsSync(bundled)) return bundled;
  const dev = path.join(extensionPath, devRel);
  if (fs.existsSync(dev)) return dev;
  return null;
}

function installAntigravityPlugin({
  extensionPath = __dirname,
  pluginDir = defaultAntigravityPluginDir(),
  nodeCommand = null,
  nodeEnv = null,
} = {}) {
  const root = path.resolve(extensionPath || __dirname);
  const mcpPath = resolveBundledAsset(root, path.join('bundled', 'runtime', 'mcp.mjs'), path.join('..', 'runtime', 'mcp.mjs'));
  if (!mcpPath) throw new Error('Could not locate bundled Contextarium MCP server (runtime/mcp.mjs).');
  const skillsSrc = resolveBundledAsset(root, path.join('bundled', 'skills'), path.join('..', '.agents', 'skills'));
  const logoSrc = resolveBundledAsset(root, path.join('bundled', 'logo.svg'), path.join('..', 'docs', 'logo.svg'));
  let version = '0.0.0-dev';
  try {
    version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || version;
  } catch {}

  const targetDir = path.resolve(pluginDir);
  fs.mkdirSync(targetDir, { recursive: true });
  const pluginManifest = {
    name: 'contextarium',
    version,
    description: 'Spatial canvas MCP server and /cx* skills for Contextarium.',
    author: 'ericslandry',
    ...(logoSrc ? { logo: 'assets/logo.svg' } : {}),
    homepage: 'https://github.com/ericslandry/contextarium',
    repository: 'https://github.com/ericslandry/contextarium',
  };
  fs.writeFileSync(path.join(targetDir, 'plugin.json'), JSON.stringify(pluginManifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(
    path.join(targetDir, '.contextarium-managed.json'),
    JSON.stringify({ managedBy: 'ericslandry.contextarium', extensionVersion: version }, null, 2) + '\n',
    'utf8',
  );

  const launcher = resolveMcpLauncher(mcpPath, { nodeCommand, nodeEnv });
  const mcpConfig = { mcpServers: { contextarium: launcher } };
  fs.writeFileSync(path.join(targetDir, 'mcp_config.json'), JSON.stringify(mcpConfig, null, 2) + '\n', 'utf8');

  if (logoSrc) {
    const assetsDir = path.join(targetDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.copyFileSync(logoSrc, path.join(assetsDir, 'logo.svg'));
  }

  const installedSkills = [];
  if (skillsSrc) {
    const skillsDest = path.join(targetDir, 'skills');
    fs.rmSync(skillsDest, { recursive: true, force: true });
    fs.cpSync(skillsSrc, skillsDest, { recursive: true });
    for (const entry of fs.readdirSync(skillsDest, { withFileTypes: true })) {
      if (entry.isDirectory() && fs.existsSync(path.join(skillsDest, entry.name, 'SKILL.md'))) {
        installedSkills.push(entry.name);
      }
    }
    installedSkills.sort();
  }

  return { pluginDir: targetDir, mcpPath, command: launcher.command, skills: installedSkills, version };
}

function refreshManagedAntigravityPlugin({ extensionPath = __dirname, pluginDir = defaultAntigravityPluginDir() } = {}) {
  try {
    const markerPath = path.join(pluginDir, '.contextarium-managed.json');
    if (!fs.existsSync(markerPath)) return null;
    const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
    if (marker?.managedBy !== 'ericslandry.contextarium') return null;
    const root = path.resolve(extensionPath || __dirname);
    const mcpPath = resolveBundledAsset(root, path.join('bundled', 'runtime', 'mcp.mjs'), path.join('..', 'runtime', 'mcp.mjs'));
    if (!mcpPath) return null;
    const mcpConfigPath = path.join(pluginDir, 'mcp_config.json');
    let currentArg = null;
    try {
      currentArg = JSON.parse(fs.readFileSync(mcpConfigPath, 'utf8'))?.mcpServers?.contextarium?.args?.[0] ?? null;
    } catch {}
    let pkgVer = null;
    try {
      pkgVer = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version ?? null;
    } catch {}
    if (currentArg === mcpPath && marker.extensionVersion === pkgVer) return null;
    return installAntigravityPlugin({ extensionPath: root, pluginDir });
  } catch {
    return null;
  }
}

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

function collectChatHistory(chatContext, { maxTurns = 8, maxCharsPerTurn = 1600 } = {}) {
  const history = Array.isArray(chatContext?.history) ? chatContext.history : [];
  if (!history.length) return [];
  const out = [];
  for (const turn of history.slice(-maxTurns)) {
    if (!turn || typeof turn !== 'object') continue;
    if (typeof turn.prompt === 'string') {
      const text = turn.prompt.trim().slice(0, maxCharsPerTurn);
      if (text) {
        out.push({
          role: 'user',
          ...(turn.command ? { command: String(turn.command) } : {}),
          text,
        });
      }
      continue;
    }
    if (Array.isArray(turn.response)) {
      const pieces = [];
      for (const part of turn.response) {
        if (!part) continue;
        const val = typeof part.value === 'string'
          ? part.value
          : (typeof part.value?.value === 'string' ? part.value.value : '');
        if (val.trim()) pieces.push(val.trim());
      }
      const text = pieces.join('\n').trim().slice(0, maxCharsPerTurn);
      if (text) {
        out.push({
          role: 'assistant',
          ...(turn.participant ? { participant: String(turn.participant) } : {}),
          text,
        });
      }
    }
  }
  return out;
}

async function collectRequestReferences(request, vscode, { maxRefs = 6, maxCharsPerRef = 4000 } = {}) {
  const refs = Array.isArray(request?.references) ? request.references : [];
  if (!refs.length) return [];
  const out = [];
  for (const ref of refs) {
    if (out.length >= maxRefs) break;
    if (!ref || typeof ref !== 'object') continue;
    const val = ref.value;
    if (typeof val === 'string' && val.trim()) {
      out.push({
        name: String(ref.name || ref.id || 'reference'),
        text: val.trim().slice(0, maxCharsPerRef),
      });
      continue;
    }
    const uri = val?.uri ?? (val?.fsPath || val?.scheme ? val : null);
    const range = val?.range ?? null;
    if (!uri) continue;
    const label = (typeof vscode?.workspace?.asRelativePath === 'function')
      ? vscode.workspace.asRelativePath(uri, false)
      : (uri.fsPath || String(ref.name || ref.id || 'file'));
    let text = '';
    try {
      if (typeof vscode?.workspace?.openTextDocument === 'function') {
        const doc = await vscode.workspace.openTextDocument(uri);
        text = range ? doc.getText(range) : doc.getText();
      } else if (typeof uri.fsPath === 'string' && fs.existsSync(uri.fsPath)) {
        text = fs.readFileSync(uri.fsPath, 'utf8');
      }
    } catch {}
    out.push({
      name: String(ref.name || label),
      file: label,
      ...(range ? { startLine: (range.start?.line ?? 0) + 1, endLine: (range.end?.line ?? range.start?.line ?? 0) + 1 } : {}),
      ...(text ? { text: text.slice(0, maxCharsPerRef), truncated: text.length > maxCharsPerRef } : {}),
    });
  }
  return out;
}

function mapColorThemeKind(kind) {
  if (kind === 1) return 'light';
  if (kind === 3) return 'high-contrast';
  if (kind === 4) return 'high-contrast-light';
  return 'dark';
}

function detectIdeHost(appName) {
  const name = typeof appName === 'string' ? appName.trim() : '';
  if (!name) return 'vscode';
  if (/antigravity/i.test(name)) return 'antigravity';
  if (/visual studio code|vscode|code - insiders/i.test(name)) return 'vscode';
  return 'mcp';
}

function buildWebviewHtml({ url, origin, theme = 'dark' }) {
  const parsed = new URL(String(url));
  const resolvedOrigin = origin ? new URL(String(origin)).origin : parsed.origin;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(parsed.origin) || parsed.origin !== resolvedOrigin) {
    throw new Error('Refusing to render non-loopback Contextarium canvas origin: ' + parsed.origin);
  }
  if (theme && theme !== 'dark') parsed.searchParams.set('theme', theme);
  const safeUrl = parsed.href.replaceAll('"', '&quot;');
  const safeOrigin = resolvedOrigin;
  const bg = theme === 'light' ? '#f5f2eb'
    : theme === 'high-contrast-light' ? '#ffffff'
      : theme === 'high-contrast' ? '#000000'
        : '#0b0f16';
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
      background: ${bg};
      display: block;
    }
  </style>
</head>
<body>
  <iframe src="${safeUrl}" title="Contextarium spatial canvas" allow="clipboard-write"></iframe>
</body>
</html>`;
}

function createCancellationBridge(vscode, signal) {
  if (typeof vscode?.CancellationTokenSource === 'function') {
    const cts = new vscode.CancellationTokenSource();
    const onAbort = () => cts.cancel();
    if (signal?.aborted) cts.cancel();
    else signal?.addEventListener('abort', onAbort, { once: true });
    return {
      token: cts.token,
      dispose() {
        signal?.removeEventListener('abort', onAbort);
        cts.dispose();
      },
    };
  }
  const listeners = new Set();
  const token = {
    get isCancellationRequested() { return Boolean(signal?.aborted); },
    onCancellationRequested(cb) {
      listeners.add(cb);
      return { dispose() { listeners.delete(cb); } };
    },
  };
  const onAbort = () => {
    for (const cb of listeners) {
      try { cb(); } catch {}
    }
  };
  if (!signal?.aborted) signal?.addEventListener('abort', onAbort, { once: true });
  return {
    token,
    dispose() {
      signal?.removeEventListener('abort', onAbort);
      listeners.clear();
    },
  };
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

  let lastChatModel = null;

  const composeStatusItem = typeof vscode.window?.createStatusBarItem === 'function'
    ? vscode.window.createStatusBarItem(vscode.StatusBarAlignment?.Right ?? 2, 101)
    : null;
  if (composeStatusItem) {
    composeStatusItem.command = 'contextarium.cancelComposition';
    composeStatusItem.hide();
  }

  function syncComposeStatusBar(status) {
    if (!composeStatusItem) return;
    if (!status || !status.busy) {
      composeStatusItem.hide();
      return;
    }
    composeStatusItem.text = '$(sync~spin) Contextarium: Composing…';
    composeStatusItem.tooltip = status.label
      ? `Composing "${status.label}" in background. Click to cancel.`
      : 'Composing Contextarium workspace in background. Click to cancel.';
    composeStatusItem.show();
  }

  async function estimateTokenCount(model, text) {
    const content = typeof text === 'string' ? text : '';
    if (!content) return 0;
    if (typeof model?.countTokens === 'function') {
      try {
        const counted = await model.countTokens(content);
        if (typeof counted === 'number' && Number.isFinite(counted) && counted >= 0) {
          return Math.round(counted);
        }
      } catch {}
    }
    return Math.ceil(content.length / 4);
  }

  function syncConfiguredBudget() {
    const cfg = vscode.workspace?.getConfiguration?.('contextarium');
    const rawCap = Number(cfg?.get?.('sessionTokenBudget', 0) ?? 0);
    const maxEstimatedTokens = Number.isFinite(rawCap) && rawCap > 0 ? Math.floor(rawCap) : null;
    controller.setUsageBudget({ maxEstimatedTokens });
    return {
      maxEstimatedTokens,
      showUsageInChat: cfg?.get?.('showUsageInChat', true) !== false,
    };
  }

  async function executeModelComposition({
    model,
    command = '',
    promptText = '',
    editorContext = null,
    chatHistory = [],
    references = [],
    signal = null,
    notifyUsageOnComplete = false,
  }) {
    if (signal?.aborted) return { cancelled: true };
    const started = performance.now();
    const state = await controller.inspectWorkspace();
    const stage = state.workspace.compositions.length === 0 ? 'seed' : 'update';
    const composedPrompt = buildChatCompositionPrompt({
      command,
      prompt: promptText,
      guide: state.guide,
      state,
      editorContext,
      chatHistory,
      references,
      stage,
    });
    const messageFactory = vscode.LanguageModelChatMessage?.User ?? (text => ({ role: 'user', content: text }));
    const cancelBridge = createCancellationBridge(vscode, signal);
    let raw = '';
    try {
      const response = await model.sendRequest([messageFactory(composedPrompt)], {}, cancelBridge.token);
      for await (const chunk of response.text) {
        if (signal?.aborted) break;
        raw += chunk;
      }
    } finally {
      cancelBridge.dispose();
    }
    const seedIn = await estimateTokenCount(model, composedPrompt);
    const seedOut = await estimateTokenCount(model, raw);
    const modelLabel = model.id || model.name || model.family || 'copilot-lm';
    if (signal?.aborted) {
      controller.recordUsage({
        model: modelLabel,
        status: 'cancelled',
        activeMs: Math.round(performance.now() - started),
        estimatedInputTokens: seedIn,
        estimatedOutputTokens: seedOut,
      });
      return { cancelled: true };
    }
    const candidate = extractJsonCandidate(raw);
    const committed = await controller.commitWorkspace({ ...candidate, ignoreMissingRemovals: true });
    const followUp = stage === 'seed' && !committed.unchanged && typeof candidate.followUp === 'string'
      ? candidate.followUp.trim().slice(0, 1500)
      : '';
    let enrichIn = 0;
    let enrichOut = 0;
    let finalCandidate = candidate;
    let finalCommitted = committed;
    if (followUp && !signal?.aborted) {
      controller.setStatus('Enriching workspace', 'busy', followUp.slice(0, 96));
      const enrichState = await controller.inspectWorkspace();
      const enrichPrompt = buildChatCompositionPrompt({
        command,
        prompt: followUp,
        guide: enrichState.guide,
        state: enrichState,
        editorContext,
        chatHistory,
        references,
        stage: 'enrich',
      });
      const enrichCancel = createCancellationBridge(vscode, signal);
      let enrichRaw = '';
      try {
        const enrichResponse = await model.sendRequest([messageFactory(enrichPrompt)], {}, enrichCancel.token);
        for await (const chunk of enrichResponse.text) {
          if (signal?.aborted) break;
          enrichRaw += chunk;
        }
      } finally {
        enrichCancel.dispose();
      }
      enrichIn = await estimateTokenCount(model, enrichPrompt);
      enrichOut = await estimateTokenCount(model, enrichRaw);
      if (!signal?.aborted && enrichRaw.trim()) {
        finalCandidate = extractJsonCandidate(enrichRaw);
        finalCommitted = await controller.commitWorkspace({ ...finalCandidate, ignoreMissingRemovals: true });
      }
    }
    const runStatus = signal?.aborted ? 'cancelled' : 'completed';
    const usage = controller.recordUsage({
      model: modelLabel,
      status: runStatus,
      activeMs: Math.round(performance.now() - started),
      estimatedInputTokens: seedIn + enrichIn,
      estimatedOutputTokens: seedOut + enrichOut,
    });
    if (notifyUsageOnComplete && runStatus === 'completed') {
      const footer = controller.formatUsage(usage);
      if (footer) controller.setStatus('Workspace updated', 'notice', footer);
    }
    if (signal?.aborted) return { cancelled: true, usage };
    return { candidate: finalCandidate, committed: finalCommitted, usage };
  }

  async function resolveComposeModel() {
    if (typeof vscode.lm?.selectChatModels === 'function') {
      const models = await vscode.lm.selectChatModels({});
      if (Array.isArray(models) && models.length > 0) return models[0];
    }
    return lastChatModel;
  }

  controller = createVscodeController({
    host: detectIdeHost(vscode.env?.appName),
    workspacePath: vscode.workspace?.workspaceFolders?.[0]?.uri?.fsPath ?? null,
    storage,
    onQueueChange: syncComposeStatusBar,
    composeHandler: async ({ intent, context: ctxText, command }) => {
      const { showUsageInChat } = syncConfiguredBudget();
      const budgetGate = controller.checkUsageBudget();
      if (!budgetGate.allowed) {
        controller.setStatus('Usage budget reached', 'error', budgetGate.reason);
        throw new Error(`Contextarium session token budget reached (${budgetGate.reason}). Raise or clear contextarium.sessionTokenBudget in Settings.`);
      }
      const model = await resolveComposeModel();
      if (!model) {
        throw new Error('No Copilot language model is available for /api/compose in VS Code.');
      }
      await ensurePanel(false);
      const editorContext = collectActiveEditorContext(vscode);
      const chatHistory = ctxText ? [{ role: 'user', text: ctxText }] : [];
      const queued = controller.queueComposition({
        label: intent,
        run: signal => executeModelComposition({
          model,
          command,
          promptText: intent,
          editorContext,
          chatHistory,
          references: [],
          signal,
          notifyUsageOnComplete: showUsageInChat,
        }),
      });
      return { jobId: queued.jobId, label: queued.label };
    },
    ...controllerOptions,
  });

  const currentTheme = () => mapColorThemeKind(vscode.window?.activeColorTheme?.kind);

  const bridgeStatusItem = typeof vscode.window?.createStatusBarItem === 'function'
    ? vscode.window.createStatusBarItem(vscode.StatusBarAlignment?.Right ?? 2, 99)
    : null;
  if (bridgeStatusItem) {
    bridgeStatusItem.command = 'contextarium.toggleBridge';
    bridgeStatusItem.hide();
  }

  function syncBridgeStatusBar(status) {
    if (!bridgeStatusItem) return;
    if (!status || !status.enabled) {
      bridgeStatusItem.hide();
      return;
    }
    bridgeStatusItem.text = '$(plug) Contextarium Bridge';
    bridgeStatusItem.tooltip = `Loopback /api bridge active at ${status.url}. Click to disable and revoke token.`;
    bridgeStatusItem.show();
  }

  async function maybeAutoEnableBridge() {
    const autoEnable = Boolean(vscode.workspace?.getConfiguration?.('contextarium')?.get?.('autoEnableBridge', false));
    if (!autoEnable) return;
    const current = await controller.configureBridge({});
    if (!current.enabled) {
      const enabled = await controller.configureBridge({ enabled: true });
      syncBridgeStatusBar(enabled);
    }
  }

  async function ensurePanel(loadExample = false, { reveal = false } = {}) {
    if (panel) {
      if (loadExample) {
        const opened = await controller.openExample('vscode-main');
        panel.webview.html = buildWebviewHtml({ ...opened, theme: currentTheme() });
      }
      if (reveal || !panel.visible) {
        panel.reveal(panel.viewColumn, true);
      }
      await maybeAutoEnableBridge();
      return;
    }
    const opened = loadExample
      ? await controller.openExample('vscode-main')
      : await controller.openCanvas('vscode-main');
    panel = vscode.window.createWebviewPanel(
      'contextariumCanvas',
      'Contextarium',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [],
        portMapping: [{ webviewPort: opened.port, extensionHostPort: opened.port }],
      },
    );
    panel.webview.html = buildWebviewHtml({ ...opened, theme: currentTheme() });
    if (typeof panel.onDidChangeViewState === 'function') {
      panel.onDidChangeViewState(e => {
        if (e?.webviewPanel?.active) controller?.touchBridge?.();
      });
    }
    panel.onDidDispose(() => {
      panel = null;
      controller?.closeView('vscode-main');
    });
    await maybeAutoEnableBridge();
  }

  const prStatusItem = typeof vscode.window?.createStatusBarItem === 'function'
    ? vscode.window.createStatusBarItem(vscode.StatusBarAlignment?.Right ?? 2, 100)
    : null;
  if (prStatusItem) {
    prStatusItem.command = 'contextarium.stopPrWatch';
    prStatusItem.tooltip = 'Click to stop live Contextarium PR watcher';
    prStatusItem.hide();
  }

  function syncPrStatusBar(info) {
    if (!prStatusItem) return;
    if (!info || !info.watching) {
      prStatusItem.hide();
      return;
    }
    const label = info.pr ? `PR #${info.pr}` : 'PR';
    prStatusItem.text = `$(git-pull-request) Contextarium ${label}`;
    prStatusItem.tooltip = `Watching ${label}${info.repo ? ` (${info.repo})` : ''} live every ${info.intervalSec ?? 15}s. Click to stop.`;
    prStatusItem.show();
  }

  const disposables = [
    vscode.commands.registerCommand('contextarium.openCanvas', () => ensurePanel(false, { reveal: true })),
    vscode.commands.registerCommand('contextarium.openExample', () => ensurePanel(true, { reveal: true })),
    vscode.commands.registerCommand('contextarium.clearCanvas', async () => {
      await controller.controlCanvas({ action: 'clear' });
      syncPrStatusBar({ watching: false });
    }),
    vscode.commands.registerCommand('contextarium.cancelComposition', () => {
      const res = controller.cancelComposition('Composition cancelled');
      if (res.cancelled) vscode.window?.showInformationMessage?.('Cancelled background Contextarium composition.');
      return res;
    }),
    vscode.commands.registerCommand('contextarium.stopPrWatch', () => {
      controller.stopPrWatch();
      syncPrStatusBar({ watching: false });
      vscode.window?.showInformationMessage?.('Stopped Contextarium live PR watcher.');
    }),
    vscode.commands.registerCommand('contextarium.saveBoard', async nameArg => {
      const name = typeof nameArg === 'string' && nameArg.trim()
        ? nameArg.trim()
        : await vscode.window?.showInputBox?.({
          prompt: 'Save current Contextarium canvas as a named board',
          placeHolder: 'e.g. architecture-map or auth-deep-dive',
        });
      if (!name) return null;
      const meta = await controller.saveBoard(name);
      vscode.window?.showInformationMessage?.(`Saved Contextarium board "${meta.title}" (${meta.panelCount} panels).`);
      return meta;
    }),
    vscode.commands.registerCommand('contextarium.switchBoard', async nameArg => {
      let chosen = typeof nameArg === 'string' && nameArg.trim() ? nameArg.trim() : null;
      if (!chosen) {
        const saved = controller.listBoards();
        if (!saved.length) {
          vscode.window?.showInformationMessage?.('No saved Contextarium boards yet. Run "Contextarium: Save Named Board" first.');
          return null;
        }
        const picked = await vscode.window?.showQuickPick?.(
          saved.map(b => ({ label: b.title, description: `${b.panelCount} panels · ${b.beatCount} beats`, boardName: b.name })),
          { placeHolder: 'Select a saved Contextarium board to load' },
        );
        chosen = picked?.boardName ?? picked?.label ?? null;
      }
      if (!chosen) return null;
      await ensurePanel(false);
      const loaded = await controller.loadBoard(chosen);
      syncPrStatusBar({ watching: false });
      vscode.window?.showInformationMessage?.(`Loaded Contextarium board "${loaded.title}" (${loaded.panelCount} panels).`);
      return loaded;
    }),
    vscode.commands.registerCommand('contextarium.deleteBoard', async nameArg => {
      let chosen = typeof nameArg === 'string' && nameArg.trim() ? nameArg.trim() : null;
      if (!chosen) {
        const saved = controller.listBoards();
        if (!saved.length) {
          vscode.window?.showInformationMessage?.('No saved Contextarium boards to delete.');
          return null;
        }
        const picked = await vscode.window?.showQuickPick?.(
          saved.map(b => ({ label: b.title, description: b.name, boardName: b.name })),
          { placeHolder: 'Select a saved Contextarium board to delete' },
        );
        chosen = picked?.boardName ?? picked?.label ?? null;
      }
      if (!chosen) return null;
      const res = controller.deleteBoard(chosen);
      if (res.deleted) vscode.window?.showInformationMessage?.(`Deleted Contextarium board "${res.name}".`);
      return res;
    }),
    vscode.commands.registerCommand('contextarium.toggleBridge', async () => {
      const current = await controller.configureBridge({});
      if (current.enabled) {
        const off = await controller.configureBridge({ enabled: false });
        syncBridgeStatusBar(off);
        vscode.window?.showInformationMessage?.('Contextarium loopback bridge disabled and token revoked.');
        return off;
      }
      await ensurePanel(false);
      const on = await controller.configureBridge({ enabled: true });
      syncBridgeStatusBar(on);
      vscode.window?.showInformationMessage?.(`Contextarium loopback bridge enabled at ${on.url}.`);
      return on;
    }),
    vscode.commands.registerCommand('contextarium.setupAntigravity', async options => {
      const extensionPath = context.extensionPath || context.extensionUri?.fsPath || __dirname;
      const result = installAntigravityPlugin({
        extensionPath,
        ...(options?.pluginDir ? { pluginDir: options.pluginDir } : {}),
        ...(options?.nodeCommand ? { nodeCommand: options.nodeCommand } : {}),
      });
      try {
        const cfg = vscode.workspace?.getConfiguration?.('contextarium');
        if (cfg && typeof cfg.update === 'function') {
          await cfg.update('autoEnableBridge', true, vscode.ConfigurationTarget?.Global ?? true);
        }
      } catch {}
      if (panel) {
        const on = await controller.configureBridge({ enabled: true });
        syncBridgeStatusBar(on);
      }
      vscode.window?.showInformationMessage?.(
        `Contextarium Antigravity plugin installed (${result.skills.length} /cx* skills + MCP server) and auto-bridge enabled. Ready in Antigravity IDE, App, and agy CLI.`,
      );
      return result;
    }),
  ];
  refreshManagedAntigravityPlugin({
    extensionPath: context.extensionPath || context.extensionUri?.fsPath || __dirname,
  });
  if (prStatusItem) disposables.push(prStatusItem);
  if (bridgeStatusItem) disposables.push(bridgeStatusItem);
  if (composeStatusItem) disposables.push(composeStatusItem);
  if (typeof vscode.window?.onDidChangeActiveColorTheme === 'function') {
    disposables.push(vscode.window.onDidChangeActiveColorTheme(colorTheme => {
      controller?.setTheme(mapColorThemeKind(colorTheme?.kind));
    }));
  }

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
          const enabling = options?.input?.enabled === true;
          const state = enabling ? 'Enabling'
            : options?.input?.enabled === false ? 'Disabling'
              : 'Checking';
          return {
            invocationMessage: `${state} Contextarium loopback bridge`,
            ...(enabling ? {
              confirmationMessages: {
                title: 'Enable Contextarium Loopback Bridge?',
                message: 'Allows local MCP clients and CLI watchers on this machine to read and update the open Contextarium canvas via 127.0.0.1 (~/.contextarium/active-bridge.json).',
              },
            } : {}),
          };
        },
        async invoke(options) {
          if (options?.input?.enabled === true) await ensurePanel(false);
          const res = await controller.configureBridge(options?.input ?? {});
          syncBridgeStatusBar(res);
          return jsonResult(res);
        },
      }),
    );
  }

  if (vscode.chat && typeof vscode.chat.createChatParticipant === 'function') {
    const participant = vscode.chat.createChatParticipant('contextarium.chat', async (request, chatContext, stream, token) => {
      const cmd = request.command || '';
      const promptText = String(request.prompt ?? '').trim();

      if (cmd === 'clear') {
        await controller.controlCanvas({ action: 'clear' });
        syncPrStatusBar({ watching: false });
        stream.markdown('Cleared the Contextarium canvas.');
        return;
      }

      if (cmd === 'boards') {
        const parts = promptText.split(/\s+/).filter(Boolean);
        const sub = (parts[0] || 'list').toLowerCase();
        const restName = parts.slice(1).join(' ').trim();
        try {
          if (sub === 'save') {
            if (!restName) {
              stream.markdown('Provide a board name, for example: `@contextarium /boards save architecture-map`.');
              return;
            }
            const meta = await controller.saveBoard(restName);
            stream.markdown(`Saved board **${meta.title}** (\`${meta.name}\`, ${meta.panelCount} panels, ${meta.beatCount} beats).`);
            return;
          }
          if (sub === 'load' || sub === 'open' || sub === 'switch') {
            if (!restName) {
              stream.markdown('Provide a board name to load, for example: `@contextarium /boards load architecture-map`.');
              return;
            }
            await ensurePanel(false);
            const loaded = await controller.loadBoard(restName);
            syncPrStatusBar({ watching: false });
            stream.markdown(`Loaded board **${loaded.title}** (\`${loaded.name}\`, ${loaded.panelCount} panels, ${loaded.beatCount} beats).`);
            return;
          }
          if (sub === 'delete' || sub === 'rm' || sub === 'remove') {
            if (!restName) {
              stream.markdown('Provide a board name to delete, for example: `@contextarium /boards delete architecture-map`.');
              return;
            }
            const deleted = controller.deleteBoard(restName);
            stream.markdown(deleted.deleted
              ? `Deleted saved board \`${deleted.name}\`.`
              : `No saved board named \`${deleted.name}\` was found.`);
            return;
          }
          const saved = controller.listBoards();
          if (!saved.length) {
            stream.markdown('No saved boards yet. Save the current canvas with `@contextarium /boards save <name>`.');
            return;
          }
          const lines = saved.map(b => `- **${b.title}** (\`${b.name}\`): ${b.panelCount} panels, ${b.beatCount} beats`);
          stream.markdown(`Saved Contextarium boards:\n\n${lines.join('\n')}\n\nLoad any board with \`@contextarium /boards load <name>\`.`);
        } catch (error) {
          stream.markdown(`Board command failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        return;
      }

      if (cmd === 'bridge') {
        const arg = promptText.toLowerCase();
        if (arg === 'on' || arg === 'enable') {
          await ensurePanel(false);
          const status = await controller.configureBridge({ enabled: true });
          syncBridgeStatusBar(status);
          stream.markdown(`Loopback bridge enabled at \`${status.url}\` (active registry updated at \`~/.contextarium/active-bridge.json\`).`);
          return;
        }
        if (arg === 'off' || arg === 'disable') {
          const status = await controller.configureBridge({ enabled: false });
          syncBridgeStatusBar(status);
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
        const lower = promptText.toLowerCase();
        if (lower === 'stop' || lower === 'off') {
          const stopped = controller.stopPrWatch();
          syncPrStatusBar({ watching: false });
          stream.markdown(stopped.stopped
            ? 'Stopped the live Contextarium PR watcher.'
            : 'No live PR watcher is currently running.');
          return;
        }
        if (lower === 'status') {
          const st = controller.prWatchStatus();
          stream.markdown(st.watching
            ? `Watching **${st.pr ? `PR #${st.pr}` : 'pull request'}**${st.repo ? ` (${st.repo})` : ''} live every ${st.intervalSec}s. Run \`@contextarium /pr stop\` to stop.`
            : 'No live PR watcher is running. Run `@contextarium /pr` to watch the current branch PR live (0 AI calls).');
          return;
        }
        await ensurePanel(false);
        const cwd = vscode.workspace?.workspaceFolders?.[0]?.uri?.fsPath || process.cwd();
        const isOneShot = /\B--once\b/.test(promptText);
        if (isOneShot) {
          stream.progress('Syncing GitHub pull request once (0 AI calls)...');
          try {
            const result = await controller.syncPr({ target: promptText, cwd });
            const prLabel = result.pr ? `PR #${result.pr}` : 'pull request';
            stream.markdown(`Synced **${prLabel}**${result.repo ? ` (${result.repo})` : ''} once onto the Contextarium canvas (0 AI calls).`);
          } catch (error) {
            stream.markdown(`Could not sync PR: ${error instanceof Error ? error.message : String(error)}`);
          }
          return;
        }
        stream.progress('Starting live GitHub pull request watcher (0 AI calls)...');
        try {
          const result = await controller.startPrWatch({
            target: promptText,
            cwd,
            onUpdate: info => syncPrStatusBar({ watching: true, pr: info.pr, repo: info.repo, intervalSec: 15 }),
            onExit: () => syncPrStatusBar({ watching: false }),
          });
          syncPrStatusBar(result);
          const prLabel = result.pr ? `PR #${result.pr}` : 'pull request';
          stream.markdown(`Watching **${prLabel}**${result.repo ? ` (${result.repo})` : ''} live every ${result.intervalSec}s (0 AI calls). Click the status bar indicator or run \`@contextarium /pr stop\` to stop.`);
        } catch (error) {
          syncPrStatusBar({ watching: false });
          stream.markdown(`Could not watch PR: ${error instanceof Error ? error.message : String(error)}`);
        }
        return;
      }

      await ensurePanel(false);
      if (!request.model) {
        stream.markdown('No Copilot language model is available in this chat session.');
        return;
      }
      lastChatModel = request.model;

      const { showUsageInChat } = syncConfiguredBudget();
      const budgetGate = controller.checkUsageBudget();
      if (!budgetGate.allowed) {
        controller.setStatus('Usage budget reached', 'error', budgetGate.reason);
        stream.markdown(
          `Session token budget reached (${budgetGate.reason}). Raise \`contextarium.sessionTokenBudget\` (or set it to \`0\` for unlimited) in VS Code Settings to run more AI compositions. Zero-AI commands (\`/pr\`, \`/bridge\`, \`/boards\`, \`/clear\`) remain unrestricted.`,
        );
        return;
      }

      const editorContext = collectActiveEditorContext(vscode);
      const chatHistory = collectChatHistory(chatContext);
      const references = await collectRequestReferences(request, vscode);
      const asyncMode = vscode.workspace?.getConfiguration?.('contextarium')?.get?.('asyncComposition', true) !== false;
      const label = promptText || (cmd ? `/${cmd}` : (editorContext?.file || 'workspace'));

      if (asyncMode) {
        const queued = controller.queueComposition({
          label,
          run: signal => executeModelComposition({
            model: request.model,
            command: cmd,
            promptText,
            editorContext,
            chatHistory,
            references,
            signal,
            notifyUsageOnComplete: showUsageInChat,
          }),
        });
        queued.settled.then(outcome => {
          if (outcome?.status === 'error') {
            vscode.window?.showWarningMessage?.(`Contextarium background update failed: ${outcome.error}`);
          }
        }).catch(() => {});
        stream.markdown(`Composing **${label}** on the Contextarium canvas in the background. Watch panels update live, or click the status bar indicator to cancel.`);
        if (typeof stream.button === 'function') {
          stream.button({ command: 'contextarium.openCanvas', title: 'Reveal Contextarium Canvas' });
        }
        return;
      }

      stream.progress('Composing Contextarium workspace...');
      controller.setStatus('Composing', 'busy', cmd ? `/${cmd}` : null);
      try {
        const { candidate, committed, usage } = await executeModelComposition({
          model: request.model,
          command: cmd,
          promptText,
          editorContext,
          chatHistory,
          references,
          signal: token?.isCancellationRequested ? AbortSignal.abort() : null,
        });
        const usageLine = showUsageInChat ? controller.formatUsage(usage) : '';
        const usageSuffix = usageLine ? `\n\n*${usageLine}*` : '';
        if (committed.unchanged) {
          const msg = typeof candidate.summary === 'string' && candidate.summary.trim()
            ? candidate.summary.trim()
            : `No changes were made to the canvas (still ${committed.compositions.length} panel${committed.compositions.length === 1 ? '' : 's'}). Try naming the topic or file you want mapped, or run \`@contextarium /clear\` to start fresh.`;
          stream.markdown(msg + usageSuffix);
        } else {
          const summary = typeof candidate.summary === 'string' && candidate.summary.trim()
            ? candidate.summary.trim()
            : `Updated Contextarium (${committed.compositions.length} panel${committed.compositions.length === 1 ? '' : 's'}, ${committed.beats} beat${committed.beats === 1 ? '' : 's'}).`;
          stream.markdown(summary + usageSuffix);
        }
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

  if (typeof vscode.window?.onDidChangeWindowState === 'function') {
    disposables.push(vscode.window.onDidChangeWindowState(e => {
      if (e?.focused) controller?.touchBridge?.();
    }));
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

module.exports = {
  activate,
  deactivate,
  buildWebviewHtml,
  collectActiveEditorContext,
  collectChatHistory,
  collectRequestReferences,
  installAntigravityPlugin,
  refreshManagedAntigravityPlugin,
  detectIdeHost,
  mapColorThemeKind,
  STORAGE_KEY,
};
