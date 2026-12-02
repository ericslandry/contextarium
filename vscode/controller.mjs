import { readFile } from 'node:fs/promises';
import { Workspace } from '../runtime/workspace.mjs';
import { startWorkspaceServer } from '../runtime/server.mjs';

const defaultExampleUrl = new URL('../examples/about-contextarium.json', import.meta.url);

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function replaceFirstHeading(html, nextTitle) {
  const escaped = escapeHtml(nextTitle);
  const replaced = html.replace(/(<h[12]\b[^>]*>)([\s\S]*?)(<\/h[12]>)/i, `$1${escaped}$3`);
  return replaced;
}

export function createVscodeController({ exampleUrl = defaultExampleUrl } = {}) {
  let workspace = null;
  let server = null;
  let presentation = null;
  let activity = { text: 'Ready', kind: 'idle' };

  async function ensureStarted() {
    if (!workspace) {
      workspace = new Workspace('vscode-milestone-1');
      const doc = JSON.parse(await readFile(exampleUrl, 'utf8'));
      const imported = workspace.import(doc, workspace.ticket());
      if (imported.status !== 'committed') throw new Error('Failed to load example workspace');
    }
    if (!server) {
      server = await startWorkspaceServer({
        workspace,
        activity: () => activity,
        onImport: () => { activity = { text: 'Workspace imported', kind: 'notice' }; },
        onPresentation: value => { presentation = value; },
      });
    }
  }

  function listPanels() {
    if (!workspace) return [];
    return workspace.snapshot().compositions.map(item => ({ id: item.id, title: item.title }));
  }

  return {
    async openExample(instanceId = 'vscode-main') {
      await ensureStarted();
      const url = server.open(instanceId);
      const parsed = new URL(url);
      return {
        url,
        origin: parsed.origin,
        port: Number(parsed.port),
        panels: listPanels(),
      };
    },

    renamePanel({ id, title } = {}) {
      if (!workspace || !server) {
        throw new Error('Contextarium canvas is not open. Run "Contextarium: Open Example Canvas" first.');
      }
      const query = typeof id === 'string' ? id.trim() : '';
      const nextTitle = typeof title === 'string' ? title.trim() : '';
      if (!query) throw new Error('Provide a composition id or current panel title.');
      if (!nextTitle || nextTitle.length > 160) throw new Error('Provide a non-empty title (at most 160 characters).');

      const snapshot = workspace.snapshot();
      const lower = query.toLowerCase();
      const match = snapshot.compositions.find(item => item.id === query)
        ?? snapshot.compositions.find(item => item.id.toLowerCase() === lower)
        ?? snapshot.compositions.find(item => item.title.toLowerCase() === lower)
        ?? snapshot.compositions.find(item => item.title.toLowerCase().includes(lower) || item.id.toLowerCase().includes(lower));
      if (!match) {
        const available = snapshot.compositions.map(item => `${item.id} ("${item.title}")`).join(', ');
        throw new Error(`No panel matched "${query}". Available panels: ${available}`);
      }

      const updated = {
        ...match,
        title: nextTitle,
        html: replaceFirstHeading(match.html, nextTitle),
      };
      const result = workspace.commit(workspace.ticket(), {
        upsert: [updated],
        remove: [],
        focusId: null,
      }, presentation);
      if (result.status !== 'committed') {
        throw new Error('Workspace changed concurrently; retry the rename.');
      }
      activity = { text: 'Renamed ' + match.id, kind: 'notice' };
      server.broadcastStatus(activity);
      return {
        ok: true,
        id: match.id,
        previousTitle: match.title,
        title: nextTitle,
        revision: result.revision,
      };
    },

    snapshot() {
      return workspace?.snapshot() ?? null;
    },

    presentation() {
      return presentation;
    },

    closeView(instanceId = 'vscode-main') {
      server?.closeView(instanceId);
    },

    dispose() {
      const activeServer = server;
      const activeWorkspace = workspace;
      server = null;
      workspace = null;
      presentation = null;
      activeServer?.close();
      activeWorkspace?.close();
    },
  };
}
