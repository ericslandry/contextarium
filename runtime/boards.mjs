import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';

export function defaultBoardsDir() {
  if (process.env.CONTEXTARIUM_BOARDS_DIR) return resolve(process.env.CONTEXTARIUM_BOARDS_DIR);
  const home = process.env.CONTEXTARIUM_HOME || join(homedir(), '.contextarium');
  return join(home, 'boards');
}

export function sanitizeBoardName(rawName) {
  const title = String(rawName ?? '').trim();
  if (!title) throw new Error('Board name must not be empty');
  if (title.includes('..') || title.includes('/') || title.includes('\\')) {
    throw new Error('Board name must not contain path separators or traversal segments');
  }
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!slug || slug === '.' || slug === '..') {
    throw new Error('Board name must contain at least one letter or digit');
  }
  return { slug, title };
}

function boardFilePath(slug, boardsDir) {
  const dir = resolve(boardsDir || defaultBoardsDir());
  const filePath = resolve(dir, `${slug}.board.json`);
  const rel = relative(dir, filePath);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error('Invalid board path');
  return { dir, filePath };
}

function validateWorkspaceDoc(doc) {
  if (!doc || typeof doc !== 'object' || doc.format !== 'contextarium-workspace' || doc.version !== 1 || !Array.isArray(doc.compositions)) {
    throw new Error('Expected a valid contextarium-workspace v1 document');
  }
  return doc;
}

export function saveBoard(rawName, workspaceDoc, { boardsDir = null, title = null } = {}) {
  const { slug, title: derivedTitle } = sanitizeBoardName(rawName);
  const doc = validateWorkspaceDoc(workspaceDoc);
  const { dir, filePath } = boardFilePath(slug, boardsDir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const record = {
    format: 'contextarium-board',
    version: 1,
    name: slug,
    title: String(title || derivedTitle).trim() || slug,
    savedAt: new Date().toISOString(),
    panelCount: doc.compositions.length,
    beatCount: Array.isArray(doc.beats) ? doc.beats.length : 0,
    workspace: doc,
  };
  writeFileSync(filePath, JSON.stringify(record, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  return {
    name: record.name,
    title: record.title,
    savedAt: record.savedAt,
    panelCount: record.panelCount,
    beatCount: record.beatCount,
    path: filePath,
  };
}

export function listBoards({ boardsDir = null } = {}) {
  const dir = resolve(boardsDir || defaultBoardsDir());
  if (!existsSync(dir)) return [];
  const entries = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.board.json')) continue;
    const filePath = join(dir, file);
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      if (parsed?.format !== 'contextarium-board' || parsed?.version !== 1) continue;
      validateWorkspaceDoc(parsed.workspace);
      entries.push({
        name: String(parsed.name || file.replace(/\.board\.json$/, '')),
        title: String(parsed.title || parsed.name || file.replace(/\.board\.json$/, '')),
        savedAt: String(parsed.savedAt || ''),
        panelCount: Number(parsed.panelCount ?? parsed.workspace.compositions.length),
        beatCount: Number(parsed.beatCount ?? (parsed.workspace.beats?.length ?? 0)),
        path: filePath,
      });
    } catch {}
  }
  return entries.sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.name.localeCompare(b.name));
}

export function loadBoard(rawName, { boardsDir = null } = {}) {
  const { slug } = sanitizeBoardName(rawName);
  const { filePath } = boardFilePath(slug, boardsDir);
  if (!existsSync(filePath)) throw new Error(`No saved board named "${slug}"`);
  const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  if (parsed?.format !== 'contextarium-board' || parsed?.version !== 1) {
    throw new Error(`Invalid board file format for "${slug}"`);
  }
  const workspace = validateWorkspaceDoc(parsed.workspace);
  return {
    meta: {
      name: String(parsed.name || slug),
      title: String(parsed.title || slug),
      savedAt: String(parsed.savedAt || ''),
      panelCount: workspace.compositions.length,
      beatCount: Array.isArray(workspace.beats) ? workspace.beats.length : 0,
      path: filePath,
    },
    workspace,
  };
}

export function deleteBoard(rawName, { boardsDir = null } = {}) {
  const { slug } = sanitizeBoardName(rawName);
  const { filePath } = boardFilePath(slug, boardsDir);
  if (!existsSync(filePath)) return { deleted: false, name: slug };
  unlinkSync(filePath);
  return { deleted: true, name: slug };
}
