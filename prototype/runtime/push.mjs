import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

function parseFlags(args) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--') && i + 1 < args.length) flags[arg.slice(2)] = args[++i];
    else rest.push(arg);
  }
  return { flags, rest };
}

export async function apiRequest(baseUrl, token, path, body) {
  const url = baseUrl.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Bridge request failed (' + response.status + ')');
  return data;
}

export function buildGitDiffCandidate(numstatOutput, branch = 'working tree') {
  const entries = numstatOutput.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [addedRaw, deletedRaw, ...fileParts] = line.split('\t');
    const file = fileParts.join('\t');
    const added = addedRaw === '-' ? 0 : Number(addedRaw) || 0;
    const deleted = deletedRaw === '-' ? 0 : Number(deletedRaw) || 0;
    const group = file.includes('/') ? file.split('/')[0] : '(root)';
    return { file, group, added, deleted, binary: addedRaw === '-' };
  }).filter(entry => entry.file);

  if (!entries.length) {
    return {
      upsert: [{
        id: 'diff-summary', title: 'Working tree clean', x: 0, y: 0, width: 640, height: 220, scale: 1, opacity: 1, z: 0, parent: null,
        html: `<section class="ct-stage"><span class="ct-eyebrow">GIT DIFF · ${escapeHtml(branch)}</span><h1>Working tree is clean</h1><p class="ct-lead">No uncommitted file changes were detected in this repository.</p></section>`,
        css: 'h1 { font-size: 52px; margin: 10px 0; }', js: '',
      }],
      remove: [], focusId: 'diff-summary', beats: [{ id: 'diff-summary', caption: 'No uncommitted changes in the working tree.' }], links: [],
    };
  }

  const byGroup = new Map();
  let totalAdded = 0;
  let totalDeleted = 0;
  for (const entry of entries) {
    totalAdded += entry.added;
    totalDeleted += entry.deleted;
    const list = byGroup.get(entry.group) ?? [];
    list.push(entry);
    byGroup.set(entry.group, list);
  }
  const groups = [...byGroup.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  const maxChurn = Math.max(1, ...entries.map(e => e.added + e.deleted));

  const summary = {
    id: 'diff-summary', title: 'Git diff overview', x: 0, y: 0, width: 780, height: 260, scale: 1, opacity: 1, z: 0, parent: null,
    html: `<section class="ct-stage"><span class="ct-eyebrow">GIT DIFF · ${escapeHtml(branch)}</span><h1>${entries.length} files changed</h1>` +
      `<p class="ct-lead"><strong class="add">+${totalAdded}</strong> insertions and <strong class="del">-${totalDeleted}</strong> deletions across ${groups.length} area${groups.length === 1 ? '' : 's'}.</p></section>`,
    css: 'h1 { font-size: 64px; margin: 8px 0 10px; letter-spacing: -.04em; } .add { color: var(--ct-ok); } .del { color: var(--ct-earth); }',
    js: '',
  };

  const upsert = [summary];
  const links = [];
  const beats = [{ id: null, caption: `Overview — ${entries.length} changed files (+${totalAdded} / -${totalDeleted}) across ${groups.length} area${groups.length === 1 ? '' : 's'}.` }];

  groups.forEach(([group, files], index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const id = 'diff-' + group.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+/, 'area-').slice(0, 48);
    const groupAdded = files.reduce((s, f) => s + f.added, 0);
    const groupDeleted = files.reduce((s, f) => s + f.deleted, 0);
    const rows = files.slice(0, 8).map(f => {
      const pct = Math.max(8, Math.round(((f.added + f.deleted) / maxChurn) * 100));
      const stat = f.binary ? 'bin' : `+${f.added} / -${f.deleted}`;
      return `<li><span class="name">${escapeHtml(f.file)}</span><span class="stat">${stat}</span><span class="bar"><i style="width:${pct}%"></i></span></li>`;
    }).join('');
    const more = files.length > 8 ? `<p class="more">+${files.length - 8} more files</p>` : '';
    const height = Math.min(460, 145 + Math.min(files.length, 8) * 34);
    upsert.push({
      id, title: group, x: col * 420, y: 340 + row * 480, width: 380, height, scale: 1, opacity: 1, z: 0, parent: 'diff-summary',
      html: `<section class="ct-callout area"><span class="ct-eyebrow">${escapeHtml(group)}</span><h2>${files.length} file${files.length === 1 ? '' : 's'} <small>+${groupAdded} / -${groupDeleted}</small></h2><ul>${rows}</ul>${more}</section>`,
      css: '.area { padding: 18px 22px; } h2 { font-size: 28px; margin: 8px 0 12px; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; } ' +
        'h2 small { font: 500 13px/1 var(--ct-mono); color: var(--ct-muted); } ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; } ' +
        'li { display: grid; grid-template-columns: 1fr auto; gap: 3px 10px; font: 400 12px/1.3 var(--ct-mono); } .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } ' +
        '.stat { color: var(--ct-signal); } .bar { grid-column: 1 / -1; height: 4px; border-radius: 99px; background: #28334688; overflow: hidden; } ' +
        '.bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--ct-ok), var(--ct-signal)); } .more { margin: 10px 0 0; font: 400 12px var(--ct-mono); color: var(--ct-muted); }',
      js: '',
    });
    links.push({ from: 'diff-summary', to: id, label: `+${groupAdded}/-${groupDeleted}` });
    if (index < 4) beats.push({ id, caption: `${group}: ${files.length} file${files.length === 1 ? '' : 's'} (+${groupAdded} / -${groupDeleted}).` });
  });

  return { upsert, remove: [], focusId: null, beats, links };
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const [command, ...rawArgs] = process.argv.slice(2);
  const { flags, rest } = parseFlags(rawArgs);
  const baseUrl = flags.url ?? process.env.CONTEXTARIUM_URL;
  const token = flags.token ?? process.env.CONTEXTARIUM_TOKEN;
  if (!command || !baseUrl || !token) {
    console.error('Usage: CONTEXTARIUM_URL=... CONTEXTARIUM_TOKEN=... node prototype/runtime/push.mjs <inspect|commit|card|control|status|diff> [...]');
    process.exit(1);
  }
  if (command === 'inspect') {
    console.log(JSON.stringify(await apiRequest(baseUrl, token, 'workspace'), null, 2));
    return;
  }
  if (command === 'commit') {
    const source = rest[0] === '-' || !rest[0] ? await readStdin() : await readFile(rest[0], 'utf8');
    console.log(JSON.stringify(await apiRequest(baseUrl, token, 'commit', JSON.parse(source))));
    return;
  }
  if (command === 'card') {
    const id = flags.id || 'ext-' + Date.now();
    const title = flags.title || id;
    let x = flags.x !== undefined ? Number(flags.x) : undefined;
    let y = flags.y !== undefined ? Number(flags.y) : undefined;
    if (x === undefined || y === undefined) {
      const current = await apiRequest(baseUrl, token, 'workspace');
      const items = current.workspace.compositions;
      const right = items.length ? Math.max(...items.map(i => i.x + i.width * i.scale)) + 48 : 0;
      x ??= right;
      y ??= 0;
    }
    const html = flags.html ?? `<section class="ct-callout"><span class="ct-eyebrow">EXTERNAL</span><h2>${escapeHtml(title)}</h2><p class="ct-lead">${escapeHtml(flags.text ?? '')}</p></section>`;
    const result = await apiRequest(baseUrl, token, 'commit', {
      upsert: [{
        id, title, x, y,
        width: Number(flags.width ?? 420), height: Number(flags.height ?? 240),
        scale: Number(flags.scale ?? 1), opacity: Number(flags.opacity ?? 1),
        z: Number(flags.z ?? 0), parent: flags.parent ?? null,
        html, css: flags.css ?? '', js: flags.js ?? '',
      }],
      remove: [], focusId: flags.focus === 'false' ? null : id,
    });
    console.log(JSON.stringify(result));
    return;
  }
  if (command === 'control') {
    const [action, target] = rest;
    const payload = { action };
    if (action === 'focus') payload.targetId = target ?? flags.target;
    if (action === 'step' || (action === 'play' && target !== undefined)) payload.beatIndex = Number(target);
    console.log(JSON.stringify(await apiRequest(baseUrl, token, 'control', payload)));
    return;
  }
  if (command === 'status') {
    const [kind, ...textParts] = rest;
    console.log(JSON.stringify(await apiRequest(baseUrl, token, 'status', { kind, text: textParts.join(' '), detail: flags.detail })));
    return;
  }
  if (command === 'diff') {
    const cwd = flags.cwd ?? process.cwd();
    const ref = rest[0] ?? 'HEAD';
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
    const numstat = execFileSync('git', ['diff', '--numstat', ref], { cwd, encoding: 'utf8' });
    await apiRequest(baseUrl, token, 'status', { kind: 'busy', text: 'Mapping git diff', detail: branch });
    const candidate = buildGitDiffCandidate(numstat, branch);
    const result = await apiRequest(baseUrl, token, 'commit', candidate);
    console.log(JSON.stringify(result));
    return;
  }
  throw new Error('Unknown command: ' + command);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
