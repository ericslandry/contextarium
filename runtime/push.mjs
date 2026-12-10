#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { listBridgeManifests, readActiveBridge, runBridge, saveBridgeManifest } from './bridges.mjs';
import { buildGraphCandidate } from './graph-renderer.mjs';

const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

const safeUrl = value => (typeof value === 'string' && /^https?:\/\//i.test(value.trim()) ? value.trim() : null);

function formatPatchHtml(patch, maxLines = 14) {
  if (typeof patch !== 'string' || !patch.trim()) return '';
  const lines = patch.split(/\r?\n/);
  const shown = lines.slice(0, maxLines).map(line => {
    const cls = line.startsWith('@@') ? 'hunk'
      : line.startsWith('+') && !line.startsWith('+++') ? 'add'
      : line.startsWith('-') && !line.startsWith('---') ? 'del'
      : 'ctx';
    return `<span class="dl ${cls}">${escapeHtml(line)}</span>`;
  }).join('\n');
  const tail = lines.length > maxLines ? `\n<span class="dl more">… ${lines.length - maxLines} more lines</span>` : '';
  return `<pre class="patch" data-native-scroll>${shown}${tail}</pre>`;
}

function parseFlags(args) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--once') flags.once = true;
    else if (arg === '--allow-repo-bridge') flags.allowRepoBridge = true;
    else if (arg.startsWith('--') && i + 1 < args.length) flags[arg.slice(2)] = args[++i];
    else rest.push(arg);
  }
  return { flags, rest };
}

const loopbackHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const repoPattern = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;
const shaPattern = /^[0-9a-f]{7,64}$/i;
const maxStdinBytes = 8_000_000;

export function assertLoopbackUrl(baseUrl) {
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error('Invalid Contextarium bridge URL');
  }
  if (parsed.protocol !== 'http:' || !loopbackHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error('Refusing to send bridge token to non-loopback URL: ' + parsed.origin);
  }
  return parsed.href.replace(/\/+$/, '');
}

function validateRepo(repo) {
  if (typeof repo !== 'string' || !repoPattern.test(repo)) {
    throw new Error('Invalid GitHub repository (expected owner/repo): ' + repo);
  }
  const [owner, name] = repo.split('/');
  if (owner === '.' || owner === '..' || name === '.' || name === '..') {
    throw new Error('Invalid GitHub repository: ' + repo);
  }
  return repo;
}

export async function apiRequest(baseUrl, token, path, body) {
  const safeBase = assertLoopbackUrl(baseUrl);
  const url = safeBase + '/' + path.replace(/^\/+/, '');
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error ?? 'Bridge request failed (' + response.status + ')');
    error.source = 'bridge';
    error.status = response.status;
    throw error;
  }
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

export function parsePrTarget(target, repoFlag = null) {
  if (typeof target !== 'string' || !target.trim()) throw new Error('Provide a PR number or GitHub PR URL');
  const raw = target.trim();
  const urlMatch = raw.match(/^https?:\/\/[^/]+\/([^/?#]+\/[^/?#]+)\/pull\/(\d+)(?:[/?#]|$)/i);
  if (urlMatch) return { repo: validateRepo(urlMatch[1]), number: Number(urlMatch[2]) };
  const shortMatch = raw.match(/^([^/\s#?]+\/[^/\s#?]+)#(\d+)$/);
  if (shortMatch) return { repo: validateRepo(shortMatch[1]), number: Number(shortMatch[2]) };
  const numMatch = raw.match(/^#?(\d+)$/);
  if (numMatch) return { repo: repoFlag ? validateRepo(repoFlag) : null, number: Number(numMatch[1]) };
  throw new Error('Expected a PR number (e.g. 42), owner/repo#42, or GitHub PR URL');
}

export function parsePrCommandInput(input = '', { allowOnce = true, allowInterval = true } = {}) {
  const tokens = String(input ?? '').trim().split(/\s+/).filter(Boolean);
  let target = null;
  let repoFlag = null;
  let once = false;
  let intervalSec = null;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === '--once') {
      if (allowOnce) once = true;
      continue;
    }
    if (tok === '--repo') {
      if (i + 1 >= tokens.length) throw new Error('Expected owner/repo after --repo');
      repoFlag = validateRepo(tokens[++i]);
      continue;
    }
    if (tok === '--interval') {
      if (i + 1 >= tokens.length) throw new Error('Expected seconds after --interval');
      const val = Number(tokens[++i]);
      if (!Number.isFinite(val) || val < 1 || val > 86400) {
        throw new Error('Invalid --interval value (expected seconds between 1 and 86400)');
      }
      if (allowInterval) intervalSec = Math.max(5, Math.round(val));
      continue;
    }
    if (tok.startsWith('-')) {
      throw new Error('Unsupported PR option: ' + tok);
    }
    if (target !== null) {
      throw new Error('Unexpected extra PR argument: ' + tok);
    }
    parsePrTarget(tok, repoFlag);
    target = tok;
  }
  const argv = [];
  if (target) argv.push(target);
  if (repoFlag) argv.push('--repo', repoFlag);
  if (once) argv.push('--once');
  if (intervalSec !== null) argv.push('--interval', String(intervalSec));
  return { target, repoFlag, once, intervalSec, argv };
}

export function resolvePrTarget({ target, repoFlag = null, cwd = process.cwd(), runGh = defaultRunGh } = {}) {
  if (typeof target === 'string' && target.trim()) {
    const parsed = parsePrTarget(target, repoFlag);
    const repo = parsed.repo ?? validateRepo(runGh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], cwd).trim());
    return { repo, number: parsed.number };
  }
  let raw;
  try {
    raw = runGh(['pr', 'view', '--json', 'number,url'], cwd);
  } catch (error) {
    const detail = String(error?.stderr ?? error?.message ?? '').trim();
    throw new Error('No pull request found for the current branch. Pass a PR number or GitHub PR URL.' + (detail ? ' (' + detail + ')' : ''));
  }
  const info = JSON.parse(raw);
  if (info?.url) return parsePrTarget(info.url, repoFlag);
  if (Number.isInteger(info?.number)) {
    const repo = validateRepo(repoFlag ?? runGh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], cwd).trim());
    return { repo, number: info.number };
  }
  throw new Error('Could not determine pull request from current branch. Pass a PR number or GitHub PR URL.');
}

function slugId(prefix, value) {
  const clean = String(value).replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+/, 'area-').replace(/-+/g, '-');
  return (prefix + (clean || 'root')).slice(0, 72);
}

export function buildPrCandidate({ repo, pr, files = [], checkRuns = [], reviews = [], comments = [], reviewComments = [] }, previous = null) {
  const num = pr.number;
  const prefix = 'pr-' + num + '-';
  const stateLabel = pr.merged_at ? 'MERGED' : pr.draft ? 'DRAFT' : String(pr.state || 'open').toUpperCase();
  const headSha = String(pr.head?.sha ?? '').slice(0, 7);
  const headRef = pr.head?.ref ?? 'head';
  const baseRef = pr.base?.ref ?? 'main';
  const author = pr.user?.login ?? 'unknown';
  const totalAdded = pr.additions ?? files.reduce((s, f) => s + (f.additions || 0), 0);
  const totalDeleted = pr.deletions ?? files.reduce((s, f) => s + (f.deletions || 0), 0);
  const prUrl = safeUrl(pr.html_url) ?? (repo ? `https://github.com/${repo}/pull/${num}` : null);

  const passedChecks = checkRuns.filter(c => c.status === 'completed' && ['success', 'neutral', 'skipped'].includes(c.conclusion));
  const failedChecks = checkRuns.filter(c => c.status === 'completed' && !['success', 'neutral', 'skipped'].includes(c.conclusion));
  const runningChecks = checkRuns.filter(c => c.status !== 'completed');
  const totalActivity = reviews.length + Math.max(comments.length, pr.comments ?? 0) + Math.max(reviewComments.length, pr.review_comments ?? 0);

  const changeReasons = [];
  if (previous) {
    if (previous.headSha !== headSha) changeReasons.push('new commit ' + headSha);
    if (previous.failedCount !== failedChecks.length || previous.passedCount !== passedChecks.length || previous.runningCount !== runningChecks.length) {
      changeReasons.push('CI checks updated');
    }
    if (previous.activityCount !== totalActivity) changeReasons.push('new review activity');
    if (previous.fileCount !== files.length) changeReasons.push('changed files updated');
  }

  const stateTone = pr.merged_at ? 'merged' : pr.draft ? 'draft' : stateLabel === 'CLOSED' ? 'closed' : 'open';
  const ghLinkPill = prUrl
    ? `<a class="ct-btn ct-btn--info gh-link" href="${escapeHtml(prUrl)}" target="_blank" rel="noopener noreferrer">Open on GitHub ↗</a>`
    : '';
  const checkSummaryHtml = (checkRuns.length || ghLinkPill)
    ? `<div class="pills">` +
      (failedChecks.length ? `<button class="ct-btn ct-btn--warn fail" type="button" data-focus="${prefix}checks">✕ ${failedChecks.length} failed</button>` : '') +
      (runningChecks.length ? `<button class="ct-btn ct-btn--accent run" type="button" data-focus="${prefix}checks">● ${runningChecks.length} running</button>` : '') +
      (passedChecks.length ? `<button class="ct-btn ct-btn--success ok" type="button" data-focus="${prefix}checks">✓ ${passedChecks.length} passed</button>` : '') +
      `${ghLinkPill}</div>`
    : '<p class="meta">No CI checks reported yet.</p>';

  const summaryHeight = 300;
  const summary = {
    id: prefix + 'summary',
    title: `PR #${num}: ${pr.title ?? 'Pull request'}`.slice(0, 155),
    x: 0, y: 0, width: 820, height: summaryHeight, scale: 1, opacity: 1, z: 0, parent: null,
    html: `<section class="ct-plate pr-head">` +
      `<div class="pr-top-row"><span class="ct-tag">${escapeHtml(repo ?? 'GITHUB PR')} · #${num}</span><span class="pr-state pr-state--${stateTone}">${escapeHtml(stateLabel)}</span></div>` +
      `<h1>${escapeHtml(pr.title ?? 'Pull request #' + num)}</h1>` +
      `<div class="pr-meta-row">` +
        `<span class="pr-author">@${escapeHtml(author)}</span>` +
        `<code class="pr-branch">${escapeHtml(headRef)} → ${escapeHtml(baseRef)}</code>` +
        `<code class="pr-sha">${escapeHtml(headSha || 'pending')}</code>` +
        `<span class="pr-churn"><span class="add">+${totalAdded}</span> / <span class="del">-${totalDeleted}</span> · ${files.length} file${files.length === 1 ? '' : 's'}</span>` +
      `</div>` +
      `${checkSummaryHtml}</section>`,
    css: '.pr-head { padding: 24px 28px; display: flex; flex-direction: column; justify-content: space-between; gap: 12px; box-sizing: border-box; width: 100%; height: 100%; } ' +
      '.pr-top-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; } ' +
      '.pr-state { font: 700 11px/1 var(--ct-mono); letter-spacing: .1em; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--ct-border); background: rgba(18, 26, 38, 0.85); color: var(--ct-fg-muted); } ' +
      '.pr-state--open { color: var(--ct-success); border-color: rgba(92, 203, 138, 0.48); background: rgba(92, 203, 138, 0.14); } ' +
      '.pr-state--draft { color: var(--ct-info); border-color: rgba(127, 176, 218, 0.45); background: rgba(127, 176, 218, 0.14); } ' +
      '.pr-state--merged { color: #c4a7ff; border-color: rgba(196, 167, 255, 0.45); background: rgba(196, 167, 255, 0.14); } ' +
      '.pr-state--closed { color: var(--ct-warn); border-color: rgba(229, 142, 115, 0.45); background: rgba(229, 142, 115, 0.14); } ' +
      '.pr-head h1 { font-size: 36px; margin: 0; letter-spacing: -.03em; line-height: 1.08; color: var(--ct-fg); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } ' +
      '.pr-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; font-size: 13.5px; color: var(--ct-fg-muted); } ' +
      '.pr-author { font-weight: 700; color: var(--ct-fg); } ' +
      '.pr-branch, .pr-sha { font: 500 12px/1.2 var(--ct-mono); padding: 3px 8px; border-radius: 6px; background: rgba(18, 26, 38, 0.9); border: 1px solid rgba(141, 151, 168, 0.24); color: var(--ct-fg); } ' +
      '.pr-sha { color: var(--ct-accent); } ' +
      '.pr-churn { font: 500 12.5px/1.2 var(--ct-mono); color: var(--ct-fg-muted); } ' +
      '.add { color: var(--ct-success); font-weight: 600; } .del { color: var(--ct-warn); font-weight: 600; } ' +
      '.pills { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 10px; border-top: 1px solid rgba(141, 151, 168, 0.18); align-items: center; } ' +
      '.pills .ct-btn { min-height: 30px; padding: 5px 12px; font: 600 12px/1.2 var(--ct-mono); text-decoration: none; } ' +
      '.meta { margin: 6px 0 0; font: 400 13px var(--ct-mono); color: var(--ct-fg-muted); }',
    js: '',
  };

  const orderedChecks = [...failedChecks, ...runningChecks, ...passedChecks];
  const checkRows = orderedChecks.slice(0, 8).map(c => {
    const failed = c.status === 'completed' && !['success', 'neutral', 'skipped'].includes(c.conclusion);
    const ok = c.status === 'completed' && !failed;
    const cls = failed ? 'fail' : ok ? 'ok' : 'run';
    const mark = failed ? '✕' : ok ? '✓' : '●';
    const statusText = c.status === 'completed' ? (c.conclusion || 'done') : c.status.replace(/_/g, ' ');
    const checkUrl = safeUrl(c.html_url ?? c.details_url);
    const nameHtml = checkUrl
      ? `<a class="cname" href="${escapeHtml(checkUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.name)} ↗</a>`
      : `<span class="cname">${escapeHtml(c.name)}</span>`;
    return `<li class="${cls}"><span class="mark${cls === 'run' ? ' ct-pulse' : ''}">${mark}</span>${nameHtml}<span class="cstate">${escapeHtml(statusText)}</span></li>`;
  }).join('') || '<li class="empty">No check runs reported yet.</li>';
  const moreChecks = orderedChecks.length > 8 ? `<p class="more">+${orderedChecks.length - 8} more checks</p>` : '';

  const checksTone = failedChecks.length ? 'has-fail' : runningChecks.length ? 'has-run' : 'has-ok';
  const checksHeading = failedChecks.length
    ? `${failedChecks.length} failing`
    : runningChecks.length
      ? `${runningChecks.length} in progress`
      : passedChecks.length
        ? `${passedChecks.length} passing`
        : 'Checks healthy';
  const checksCard = {
    id: prefix + 'checks',
    title: `PR #${num} checks`,
    x: 1000, y: 0, width: 460,
    height: Math.min(420, 120 + Math.max(1, Math.min(orderedChecks.length, 8)) * 38 + (moreChecks ? 26 : 0)),
    scale: 1, opacity: 1, z: 0, parent: prefix + 'summary',
    html: `<section class="ct-panel checks ${checksTone}">` +
      `<header class="card-head"><span class="ct-tag">CI CHECKS · ${checkRuns.length}</span><span class="status-pill">${escapeHtml(checksHeading)}</span></header>` +
      `<h2>${escapeHtml(checksHeading)}</h2>` +
      `<ul>${checkRows}</ul>${moreChecks}</section>`,
    css: '.checks { padding: 18px 20px; box-sizing: border-box; width: 100%; height: 100%; display: flex; flex-direction: column; gap: 10px; } ' +
      '.checks.has-fail { border-color: rgba(229, 142, 115, 0.55); } ' +
      '.checks.has-run { border-color: rgba(240, 180, 76, 0.45); } ' +
      '.checks.has-ok { border-color: rgba(92, 203, 138, 0.4); } ' +
      '.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; } ' +
      '.status-pill { font: 600 10.5px/1 var(--ct-mono); padding: 3px 8px; border-radius: 999px; background: rgba(92, 203, 138, 0.14); color: var(--ct-success); border: 1px solid rgba(92, 203, 138, 0.4); } ' +
      '.has-fail .status-pill { background: rgba(229, 142, 115, 0.16); color: var(--ct-warn); border-color: rgba(229, 142, 115, 0.48); } ' +
      '.has-run .status-pill { background: rgba(240, 180, 76, 0.16); color: var(--ct-accent); border-color: rgba(240, 180, 76, 0.48); } ' +
      'h2 { font-size: 22px; margin: 0; letter-spacing: -.02em; color: var(--ct-fg); } ' +
      'ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; font: 500 12.5px/1.3 var(--ct-mono); } ' +
      'li { display: grid; grid-template-columns: 18px 1fr auto; gap: 8px; align-items: center; padding: 7px 10px; border-radius: 8px; background: rgba(11, 15, 22, 0.72); border: 1px solid rgba(141, 151, 168, 0.16); } ' +
      'li.fail { border-color: rgba(229, 142, 115, 0.4); background: rgba(229, 142, 115, 0.08); } ' +
      'li.run { border-color: rgba(240, 180, 76, 0.32); } ' +
      'li.empty { grid-template-columns: 1fr; color: var(--ct-fg-muted); } ' +
      '.cname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ct-fg); text-decoration: none; } ' +
      'a.cname:hover { text-decoration: underline; color: var(--ct-accent); } ' +
      '.cstate { font-size: 11px; padding: 2px 7px; border-radius: 999px; background: rgba(18, 26, 38, 0.9); } ' +
      'li.ok .mark, li.ok .cstate { color: var(--ct-success); } li.fail .mark, li.fail .cstate { color: var(--ct-warn); } li.run .mark, li.run .cstate { color: var(--ct-accent); } ' +
      '.more { margin: 2px 0 0; font: 400 11.5px var(--ct-mono); color: var(--ct-fg-muted); }',
    js: '',
  };

  const recentEvents = [
    ...reviews.map(r => ({
      time: r.submitted_at || '',
      who: r.user?.login ?? 'reviewer',
      tag: String(r.state || 'REVIEW').replace(/_/g, ' '),
      text: (r.body || '').trim().slice(0, 110) || String(r.state || '').replace(/_/g, ' ').toLowerCase(),
      url: safeUrl(r.html_url),
    })),
    ...comments.map(c => ({
      time: c.created_at || '',
      who: c.user?.login ?? 'commenter',
      tag: 'COMMENT',
      text: (c.body || '').replace(/\s+/g, ' ').trim().slice(0, 110),
      url: safeUrl(c.html_url),
    })),
    ...reviewComments.map(c => {
      const filePart = (c.path || '').split('/').pop();
      const linePart = c.line ?? c.original_line ?? '';
      return {
        time: c.created_at || '',
        who: c.user?.login ?? 'reviewer',
        tag: filePart ? `${filePart}${linePart ? ':' + linePart : ''}` : 'INLINE',
        text: (c.body || '').replace(/\s+/g, ' ').trim().slice(0, 110),
        url: safeUrl(c.html_url),
      };
    }),
  ].sort((a, b) => b.time.localeCompare(a.time)).slice(0, 6);

  const eventRows = recentEvents.map(e => {
    const tagHtml = e.url
      ? `<a class="ev-link" href="${escapeHtml(e.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(e.tag)} ↗</a>`
      : `<span class="ev-tag">${escapeHtml(e.tag)}</span>`;
    return `<li><div class="ev-top"><strong>@${escapeHtml(e.who)}</strong>${tagHtml}</div><p>${escapeHtml(e.text)}</p></li>`;
  }).join('') || '<li class="empty">No reviews or comments yet.</li>';

  const pulseBanner = changeReasons.length
    ? `<div class="pulse">Live update · ${escapeHtml(changeReasons.join(' · '))}</div>` : '';

  const activityCard = {
    id: prefix + 'activity',
    title: `PR #${num} review activity`,
    x: 1000, y: checksCard.height + 120, width: 460,
    height: Math.min(480, 128 + (pulseBanner ? 40 : 0) + Math.max(1, recentEvents.length) * 66),
    scale: 1, opacity: 1, z: 0, parent: prefix + 'summary',
    html: `<section class="ct-panel act"><header class="card-head"><span class="ct-tag">LIVE REVIEW STREAM</span><span class="ct-meta">${totalActivity} total</span></header><h2>Reviews &amp; comments</h2>${pulseBanner}<ul>${eventRows}</ul></section>`,
    css: '.act { padding: 18px 20px; box-sizing: border-box; width: 100%; height: 100%; display: flex; flex-direction: column; gap: 10px; border-color: rgba(240, 180, 76, 0.32); } ' +
      '.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; } ' +
      'h2 { font-size: 22px; margin: 0; letter-spacing: -.02em; color: var(--ct-fg); } ' +
      '.pulse { padding: 6px 10px; border-radius: 8px; background: rgba(240, 180, 76, 0.14); border: 1px solid rgba(240, 180, 76, 0.45); color: var(--ct-accent); font: 600 11.5px/1.3 var(--ct-mono); } ' +
      'ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; } ' +
      'li { padding: 9px 11px; border-radius: 9px; background: rgba(11, 15, 22, 0.72); border: 1px solid rgba(141, 151, 168, 0.18); } ' +
      '.ev-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; font: 600 12px/1.2 var(--ct-mono); color: var(--ct-info); } ' +
      '.ev-link, .ev-tag { font-size: 11px; padding: 2px 7px; border-radius: 999px; background: rgba(240, 180, 76, 0.12); border: 1px solid rgba(240, 180, 76, 0.35); color: var(--ct-accent); text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } ' +
      '.ev-link:hover { border-color: var(--ct-accent); text-decoration: underline; } ' +
      'li p { margin: 5px 0 0; font-size: 12.5px; line-height: 1.4; color: #d4dce8; } li.empty { font: 400 12.5px var(--ct-mono); color: var(--ct-fg-muted); }',
    js: '',
  };

  const byGroup = new Map();
  for (const file of files) {
    const name = file.filename ?? file.path ?? '';
    if (!name) continue;
    const group = name.includes('/') ? name.split('/')[0] : '(root)';
    const list = byGroup.get(group) ?? [];
    list.push({
      name,
      added: file.additions || 0,
      deleted: file.deletions || 0,
      status: file.status || 'modified',
      url: safeUrl(file.blob_url) ?? (prUrl ? prUrl + '/files' : null),
      patch: typeof file.patch === 'string' ? file.patch : '',
    });
    byGroup.set(group, list);
  }
  const groups = [...byGroup.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 6);
  const maxChurn = Math.max(1, ...files.map(f => (f.additions || 0) + (f.deletions || 0)));

  const upsert = [summary, checksCard, activityCard];
  const links = [
    { from: summary.id, to: checksCard.id, label: failedChecks.length ? `${failedChecks.length} failing` : `${checkRuns.length} checks` },
    { from: summary.id, to: activityCard.id, label: `${totalActivity} updates` },
  ];
  const beats = [
    { id: null, caption: `PR #${num} overview — ${pr.title ?? ''} (+${totalAdded} / -${totalDeleted} across ${files.length} files).`.slice(0, 215) },
    { id: checksCard.id, caption: failedChecks.length ? `CI checks: ${failedChecks.length} failing, ${passedChecks.length} passing.` : `CI checks: ${passedChecks.length} passed, ${runningChecks.length} running.` },
    { id: activityCard.id, caption: recentEvents.length ? `Latest activity from @${recentEvents[0].who} (${recentEvents[0].tag.toLowerCase()}).` : 'Waiting for review comments and approvals.' },
  ];

  const areaIds = [];
  const rowHeights = [];
  const preparedAreas = groups.map(([group, groupFiles], index) => {
    const row = Math.floor(index / 2);
    const hasMore = groupFiles.length > 6;
    const height = Math.min(350, 102 + Math.max(1, Math.min(groupFiles.length, 6)) * 42 + (hasMore ? 26 : 0));
    rowHeights[row] = Math.max(rowHeights[row] ?? 0, height);
    return { group, groupFiles, index, row, col: index % 2, height, hasMore };
  });

  const rowTopY = [];
  let cursorY = summaryHeight + 140;
  for (let r = 0; r < rowHeights.length; r++) {
    rowTopY[r] = cursorY;
    cursorY += rowHeights[r] + 92;
  }

  for (const item of preparedAreas) {
    const { group, groupFiles, index, row, col, height, hasMore } = item;
    const id = slugId(prefix + 'area-', group);
    areaIds.push(id);
    const displayGroup = group === '(root)' ? 'Repository root' : group;
    const ga = groupFiles.reduce((s, f) => s + f.added, 0);
    const gd = groupFiles.reduce((s, f) => s + f.deleted, 0);
    let anyDiff = false;
    const rows = groupFiles.slice(0, 6).map(f => {
      const pct = Math.max(8, Math.round(((f.added + f.deleted) / maxChurn) * 100));
      const extLink = f.url ? `<a class="flink" href="${escapeHtml(f.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${escapeHtml(f.name)} on GitHub">↗</a>` : '';
      const patchHtml = formatPatchHtml(f.patch);
      if (patchHtml) {
        anyDiff = true;
        const header = `<span class="chev" aria-hidden="true">▸</span><span class="fname">${escapeHtml(f.name)}</span><span class="fstat"><span class="add">+${f.added}</span>/<span class="del">-${f.deleted}</span></span>${extLink}<span class="fbar"><i style="width:${pct}%"></i></span>`;
        return `<li class="has-diff"><details class="fdiff"><summary>${header}</summary>${patchHtml}</details></li>`;
      }
      const header = `<span class="chev chev--plain" aria-hidden="true">·</span><span class="fname">${escapeHtml(f.name)}</span><span class="fstat"><span class="add">+${f.added}</span>/<span class="del">-${f.deleted}</span></span>${extLink}<span class="fbar"><i style="width:${pct}%"></i></span>`;
      return `<li class="plain">${header}</li>`;
    }).join('');
    const more = hasMore ? `<p class="more">+${groupFiles.length - 6} more files</p>` : '';
    const diffHint = anyDiff ? '<span class="ct-meta">Click file to inspect diff</span>' : '';
    upsert.push({
      id, title: `${displayGroup} (${groupFiles.length})`, x: col * 430, y: rowTopY[row],
      width: 390, height,
      scale: 1, opacity: 1, z: 0, parent: summary.id,
      html: `<section class="ct-panel area"><header class="area-head"><span class="ct-tag">${escapeHtml(displayGroup)}</span>${diffHint}</header><h2>${groupFiles.length} file${groupFiles.length === 1 ? '' : 's'} <small><span class="add">+${ga}</span> / <span class="del">-${gd}</span></small></h2><ul>${rows}</ul>${more}</section>`,
      css: '.area { padding: 16px 18px; min-height: 100%; height: auto; box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; } ' +
        '.area-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; } ' +
        'h2 { font-size: 20px; margin: 0; display: flex; justify-content: space-between; align-items: baseline; color: var(--ct-fg); } ' +
        'h2 small { font: 600 12px var(--ct-mono); color: var(--ct-fg-muted); } ' +
        '.add { color: var(--ct-success); } .del { color: var(--ct-warn); } ' +
        'ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; font: 500 12px/1.3 var(--ct-mono); } ' +
        'li { padding: 7px 9px; border-radius: 8px; background: rgba(11, 15, 22, 0.72); border: 1px solid rgba(141, 151, 168, 0.16); transition: border-color 140ms ease; } ' +
        'li.has-diff:hover { border-color: rgba(127, 176, 218, 0.48); } ' +
        'li.plain, .fdiff > summary { display: grid; grid-template-columns: 12px 1fr auto auto; gap: 4px 6px; align-items: center; } ' +
        '.fdiff > summary { list-style: none; cursor: pointer; } .fdiff > summary::-webkit-details-marker { display: none; } ' +
        '.chev { color: var(--ct-info); font-size: 11px; transition: transform 140ms ease; display: inline-block; } ' +
        '.chev--plain { color: var(--ct-fg-muted); } ' +
        '.fdiff[open] > summary .chev { transform: rotate(90deg); color: var(--ct-accent); } ' +
        '.fdiff > summary:hover .fname { color: var(--ct-fg); text-decoration: underline; } ' +
        '.fname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ct-fg); } ' +
        '.fstat { font-size: 11px; color: var(--ct-fg-muted); } .flink { color: var(--ct-info); text-decoration: none; padding: 0 2px; } .flink:hover { color: var(--ct-accent); } ' +
        '.fbar { grid-column: 1 / -1; height: 3px; border-radius: 99px; background: rgba(40, 51, 70, 0.7); overflow: hidden; margin-top: 2px; } ' +
        '.fbar i { display: block; height: 100%; background: linear-gradient(90deg, var(--ct-success), var(--ct-accent)); } ' +
        '.patch { margin: 8px 0 2px; padding: 8px 10px; border-radius: 7px; background: #080c13; border: 1px solid rgba(141, 151, 168, 0.22); font: 400 11px/1.4 var(--ct-mono); max-height: 200px; overflow: auto; white-space: pre; } ' +
        '.dl.add { display: inline-block; min-width: 100%; background: rgba(92, 203, 138, 0.1); color: var(--ct-success); } ' +
        '.dl.del { display: inline-block; min-width: 100%; background: rgba(229, 142, 115, 0.1); color: var(--ct-warn); } ' +
        '.dl.hunk { color: var(--ct-info); } .dl.more { color: var(--ct-fg-muted); } ' +
        '.more { margin: 2px 0 0; font: 400 11px var(--ct-mono); color: var(--ct-fg-muted); }',
      js: '',
    });
    const linkFrom = row === 0 ? summary.id : areaIds[index - 2];
    links.push({ from: linkFrom, to: id, label: `+${ga}/-${gd}` });
    if (index < 2) beats.push({ id, caption: `${displayGroup}: ${groupFiles.length} changed file${groupFiles.length === 1 ? '' : 's'} (+${ga} / -${gd}).` });
  }

  const remove = previous ? previous.areaIds.filter(id => !areaIds.includes(id)) : [];
  let focusId = null;
  if (previous) {
    if (failedChecks.length > previous.failedCount) focusId = checksCard.id;
    else if (totalActivity > previous.activityCount) focusId = activityCard.id;
    else if (headSha !== previous.headSha) focusId = summary.id;
  }

  const meta = {
    headSha,
    fileCount: files.length,
    failedCount: failedChecks.length,
    passedCount: passedChecks.length,
    runningCount: runningChecks.length,
    activityCount: totalActivity,
    areaIds,
    fingerprint: JSON.stringify([stateLabel, pr.title, headSha, totalAdded, totalDeleted,
      files.map(f => [f.filename, f.additions, f.deletions, f.patch?.length ?? 0]),
      checkRuns.map(c => [c.name, c.status, c.conclusion]),
      reviews.map(r => [r.id, r.state]),
      comments.map(c => [c.id, c.updated_at]),
      reviewComments.map(c => [c.id, c.updated_at])]),
  };

  return { candidate: { upsert, remove, focusId, beats, links }, meta };
}

function defaultRunGh(args, cwd) {
  return execFileSync('gh', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

export function ghApiGet(endpoint, etag = null, cwd = process.cwd(), runGh = defaultRunGh) {
  const args = ['api', '-i', endpoint];
  if (etag) args.push('-H', 'If-None-Match: ' + etag);
  let raw;
  try {
    raw = runGh(args, cwd);
  } catch (error) {
    const stdout = String(error?.stdout ?? '');
    const stderr = String(error?.stderr ?? '');
    const message = String(error?.message ?? '');
    const stdoutStatus = stdout.match(/^HTTP\/\S+\s+(\d+)/m);
    if ((stdoutStatus && Number(stdoutStatus[1]) === 304) || /\bHTTP\s+304\b|\b304\s+Not\s+Modified\b/i.test(stderr + '\n' + message)) {
      const nextEtag = stdout.match(/^etag:\s*(.+)$/im)?.[1]?.trim() ?? etag;
      return { modified: false, etag: nextEtag, data: null };
    }
    const err = new Error(stderr.trim() || message || 'gh api request failed');
    err.source = 'github';
    throw err;
  }
  const split = raw.search(/\r?\n\r?\n/);
  const headersBlock = split >= 0 ? raw.slice(0, split) : raw;
  const bodyBlock = split >= 0 ? raw.slice(split).trim() : '';
  const statusMatch = headersBlock.match(/^HTTP\/\S+\s+(\d+)/m);
  const status = statusMatch ? Number(statusMatch[1]) : 200;
  const nextEtag = headersBlock.match(/^etag:\s*(.+)$/im)?.[1]?.trim() ?? etag;
  if (status === 304) return { modified: false, etag: nextEtag, data: null };
  const linkHeader = headersBlock.match(/^link:\s*(.+)$/im)?.[1] ?? '';
  const lastMatch = linkHeader.match(/<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/i);
  const nextMatch = linkHeader.match(/<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="next"/i);
  const lastPage = lastMatch ? Number(lastMatch[1]) : nextMatch ? Number(nextMatch[1]) : null;
  return {
    modified: true,
    etag: nextEtag,
    data: bodyBlock ? JSON.parse(bodyBlock) : null,
    ...(lastPage && lastPage > 1 ? { lastPage } : {}),
  };
}

export async function watchPr({
  target, repoFlag = null, intervalSec = 15, once = false, cwd = process.cwd(), baseUrl, token,
  errorThreshold = 3, api = apiRequest, runGh = defaultRunGh, sleep = delay,
  onError = msg => console.error('PR sync error:', msg), maxPolls = Infinity,
}) {
  const { repo, number: num } = resolvePrTarget({ target, repoFlag, cwd, runGh });
  const cache = {
    pr: { etag: null, data: null },
    files: { etag: null, data: [] },
    checks: { etag: null, data: [] },
    reviews: { etag: null, data: [], page: 1 },
    comments: { etag: null, data: [], page: 1 },
    reviewComments: { etag: null, data: [] },
  };
  let previous = null;
  let stopped = false;
  let consecutiveFailures = 0;
  let errorShown = false;
  let polls = 0;
  const stop = () => { stopped = true; };
  process.once('SIGINT', stop);

  const callBridge = async (path, body) => {
    try {
      return await api(baseUrl, token, path, body);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      err.source = 'bridge';
      throw err;
    }
  };

  const poll = (key, endpoint, extract = d => d) => {
    const res = ghApiGet(endpoint, cache[key].etag, cwd, runGh);
    cache[key].etag = res.etag;
    if (res.modified && res.data !== null) cache[key].data = extract(res.data);
    return res.modified;
  };

  const pollLatest = (key, baseEndpoint) => {
    const entry = cache[key];
    const endpoint = entry.page > 1 ? `${baseEndpoint}?per_page=100&page=${entry.page}` : `${baseEndpoint}?per_page=100`;
    const res = ghApiGet(endpoint, entry.etag, cwd, runGh);
    entry.etag = res.etag;
    if (!res.modified) return false;
    let items = Array.isArray(res.data) ? res.data : [];
    if (res.lastPage && res.lastPage > entry.page) {
      const lastRes = ghApiGet(`${baseEndpoint}?per_page=100&page=${res.lastPage}`, null, cwd, runGh);
      entry.page = res.lastPage;
      entry.etag = lastRes.etag;
      const lastItems = Array.isArray(lastRes.data) ? lastRes.data : [];
      items = lastItems.length >= 10 ? lastItems : [...items.slice(-(10 - lastItems.length)), ...lastItems];
    } else if (items.length === 0 && entry.page > 1) {
      entry.page = 1;
      entry.etag = null;
      const firstRes = ghApiGet(`${baseEndpoint}?per_page=100`, null, cwd, runGh);
      entry.etag = firstRes.etag;
      items = Array.isArray(firstRes.data) ? firstRes.data : [];
    }
    entry.data = items;
    return true;
  };

  try {
    while (!stopped && polls < maxPolls) {
      polls++;
      try {
        if (!previous) await callBridge('status', { kind: 'busy', text: 'Syncing PR #' + num, detail: repo });
        const prChanged = poll('pr', `repos/${repo}/pulls/${num}`);
        const filesChanged = poll('files', `repos/${repo}/pulls/${num}/files?per_page=100`);
        const headSha = typeof cache.pr.data?.head?.sha === 'string' && shaPattern.test(cache.pr.data.head.sha)
          ? cache.pr.data.head.sha : null;
        const checksChanged = headSha ? poll('checks', `repos/${repo}/commits/${headSha}/check-runs?per_page=100`, d => d.check_runs ?? []) : false;
        const reviewsChanged = pollLatest('reviews', `repos/${repo}/pulls/${num}/reviews`);
        const commentsChanged = pollLatest('comments', `repos/${repo}/issues/${num}/comments`);
        const reviewCommentsChanged = poll('reviewComments', `repos/${repo}/pulls/${num}/comments?sort=created&direction=desc&per_page=100`);

        consecutiveFailures = 0;
        let committed = false;
        if (!previous || prChanged || filesChanged || checksChanged || reviewsChanged || commentsChanged || reviewCommentsChanged) {
          const { candidate, meta } = buildPrCandidate({
            repo, pr: cache.pr.data, files: cache.files.data, checkRuns: cache.checks.data,
            reviews: cache.reviews.data, comments: cache.comments.data, reviewComments: cache.reviewComments.data,
          }, previous);
          if (!previous || meta.fingerprint !== previous.fingerprint) {
            const result = await callBridge('commit', candidate);
            previous = meta;
            committed = true;
            console.log(JSON.stringify({ pr: num, repo, status: result.status, revision: result.revision, headSha: meta.headSha }));
          }
        }
        if (errorShown) {
          errorShown = false;
          if (!committed) await callBridge('status', { kind: 'idle', text: '' }).catch(() => {});
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        const isBridgeClosed = error?.source === 'bridge' &&
          (error.status === 401 || error.status === 404 || /401|404|Unauthorized|disabled|ECONNREFUSED|fetch failed/i.test(msg));
        if (isBridgeClosed) {
          if (!once) {
            console.error('Contextarium bridge closed:', msg);
            return;
          }
          onError(msg);
          throw error;
        }
        consecutiveFailures++;
        onError(msg);
        if (once) {
          await callBridge('status', { kind: 'error', text: 'PR #' + num + ' sync failed' }).catch(() => {});
          throw error;
        }
        if (consecutiveFailures >= errorThreshold && !errorShown) {
          errorShown = true;
          await callBridge('status', { kind: 'error', text: 'PR #' + num + ' sync failed' }).catch(() => {});
        }
      }
      if (once || stopped || polls >= maxPolls) return;
      await sleep(Math.max(5, intervalSec) * 1000);
    }
  } finally {
    process.off('SIGINT', stop);
  }
}

async function readStdin() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > maxStdinBytes) throw new Error('Standard input exceeds 8 MB limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function runPushCli(argv = process.argv.slice(2)) {
  const [command, ...rawArgs] = argv;
  const { flags, rest } = parseFlags(rawArgs);
  const cwd = flags.cwd ?? process.cwd();
  if (command === 'bridge') {
    const [sub, target] = rest;
    if (sub === 'list') {
      console.log(JSON.stringify(listBridgeManifests({ cwd }), null, 2));
      return;
    }
    if (sub === 'save') {
      const source = target === '-' || !target ? await readStdin() : await readFile(target, 'utf8');
      const saved = saveBridgeManifest(JSON.parse(source), { scope: flags.scope ?? 'user', cwd });
      console.log(JSON.stringify({ saved: saved.path, scope: saved.scope, name: saved.manifest.name }));
      return;
    }
    if (sub === 'run') {
      const explicitUrl = flags.url ?? process.env.CONTEXTARIUM_URL ?? null;
      const explicitToken = flags.token ?? process.env.CONTEXTARIUM_TOKEN ?? null;
      await runBridge({
        nameOrPath: target,
        cwd,
        allowRepoBridge: Boolean(flags.allowRepoBridge),
        baseUrl: explicitUrl,
        token: explicitToken,
        once: Boolean(flags.once),
        intervalSec: flags.interval ? Number(flags.interval) : null,
        api: apiRequest,
      });
      return;
    }
    throw new Error('Usage: node runtime/push.mjs bridge <list|save|run> [...]');
  }
  const discovered = (!flags.url && !process.env.CONTEXTARIUM_URL) ? readActiveBridge() : null;
  const baseUrl = flags.url ?? process.env.CONTEXTARIUM_URL ?? discovered?.url;
  const token = flags.token ?? process.env.CONTEXTARIUM_TOKEN ?? discovered?.token;
  if (!command || !baseUrl || !token) {
    console.error('Usage: [CONTEXTARIUM_URL=... CONTEXTARIUM_TOKEN=...] node runtime/push.mjs <inspect|commit|card|control|compose|status|diff|pr|graph|bridge|export-html> [...]');
    process.exit(1);
  }
  if (command === 'graph') {
    const source = rest[0] === '-' || !rest[0] ? await readStdin() : await readFile(rest[0], 'utf8');
    const data = JSON.parse(source);
    const { candidate } = buildGraphCandidate(data, {
      title: flags.title ?? data?.title,
      namespace: flags.namespace ?? 'graph',
    });
    console.log(JSON.stringify(await apiRequest(baseUrl, token, 'commit', { ...candidate, ignoreMissingRemovals: true })));
    return;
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
  if (command === 'compose') {
    const intent = rest.join(' ').trim() || String(flags.intent ?? '').trim();
    if (!intent) throw new Error('Usage: node runtime/push.mjs compose "<intent>" [--context "..."] [--command brief|lab|compare] [--strategy auto|single|parallel]');
    const payload = {
      intent,
      ...(flags.context !== undefined ? { context: String(flags.context) } : {}),
      ...(flags.command !== undefined ? { command: String(flags.command) } : {}),
      ...(flags.strategy !== undefined ? { strategy: String(flags.strategy) } : {}),
    };
    console.log(JSON.stringify(await apiRequest(baseUrl, token, 'compose', payload)));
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
    if (typeof ref !== 'string' || !ref.trim() || ref.startsWith('-')) {
      throw new Error('Invalid git revision reference: ' + ref);
    }
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
    const numstat = execFileSync('git', ['diff', '--numstat', ref, '--'], { cwd, encoding: 'utf8' });
    await apiRequest(baseUrl, token, 'status', { kind: 'busy', text: 'Mapping git diff', detail: branch });
    const candidate = buildGitDiffCandidate(numstat, branch);
    const result = await apiRequest(baseUrl, token, 'commit', candidate);
    console.log(JSON.stringify(result));
    return;
  }
  if (command === 'pr') {
    await watchPr({
      target: rest[0],
      repoFlag: flags.repo ?? null,
      intervalSec: Number(flags.interval ?? 15),
      once: Boolean(flags.once),
      cwd: flags.cwd ?? process.cwd(),
      baseUrl,
      token,
    });
    return;
  }
  if (command === 'export-html') {
    const outPath = resolve(rest[0] ?? 'contextarium-explainer.html');
    const safeBase = assertLoopbackUrl(baseUrl);
    const response = await fetch(safeBase + '/export.html', {
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token },
    });
    if (!response.ok) throw new Error('HTML export failed (' + response.status + ')');
    const html = await response.text();
    await writeFile(outPath, html, 'utf8');
    console.log(JSON.stringify({ exported: outPath, bytes: Buffer.byteLength(html) }));
    return;
  }
  throw new Error('Unknown command: ' + command);
}

function isEntrypoint(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    const a = realpathSync(fileURLToPath(metaUrl));
    const b = realpathSync(process.argv[1]);
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch {
    return false;
  }
}

if (isEntrypoint(import.meta.url)) {
  runPushCli().catch(error => { console.error(error.message); process.exit(1); });
}
