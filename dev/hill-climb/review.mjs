import { relative } from 'node:path';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function relHref(fromDir, targetPath) {
  if (!targetPath) return null;
  const rel = fromDir ? relative(fromDir, targetPath) : targetPath;
  return rel.replaceAll('\\', '/');
}

export function formatDuration(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const mins = Math.floor(ms / 60_000);
  const secs = ((ms % 60_000) / 1000).toFixed(0).padStart(2, '0');
  return `${mins}m ${secs}s`;
}

export function formatInt(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return Math.round(value).toLocaleString('en-US');
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function formatUsd(usd) {
  if (usd === null || usd === undefined || !Number.isFinite(usd)) return '—';
  if (usd === 0) return '$0.00';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(3)}`;
}

function formatCost(cost) {
  if (!cost) return '—';
  const parts = [];
  if (Number.isFinite(cost.usd)) parts.push(formatUsd(cost.usd));
  if (Number.isFinite(cost.nanoAiu)) parts.push(`${(cost.nanoAiu / 1e9).toFixed(4)} AIU`);
  if (Number.isFinite(cost.premiumCost)) parts.push(`${cost.premiumCost}x prem`);
  return parts.length ? parts.join(' · ') : '—';
}

function formatTokens(tokens) {
  if (!tokens) return '—';
  const parts = [];
  if (Number.isFinite(tokens.input)) parts.push(`in ${formatInt(tokens.input)}`);
  if (Number.isFinite(tokens.cacheRead) && tokens.cacheRead > 0) parts.push(`cache ${formatInt(tokens.cacheRead)}`);
  if (Number.isFinite(tokens.output)) parts.push(`out ${formatInt(tokens.output)}`);
  if (Number.isFinite(tokens.reasoning)) parts.push(`reason ${formatInt(tokens.reasoning)}`);
  return parts.length ? parts.join(' · ') : '—';
}

function renderHygieneBadges(hygiene) {
  if (!hygiene) return '<span class="badge muted">not checked</span>';
  const badges = [];
  badges.push(hygiene.passed
    ? '<span class="badge ok">HYGIENE PASS</span>'
    : '<span class="badge fail">HYGIENE FAIL</span>');

  const jsCount = (hygiene.jsErrors?.length ?? 0) + (hygiene.runtimeExceptions?.length ?? 0);
  const cssCount = hygiene.cssErrors?.length ?? 0;
  const overflowCount = hygiene.overflowWarnings?.length ?? 0;
  const focusCount = hygiene.brokenFocusTargets?.length ?? 0;
  const deadCount = hygiene.deadControls?.length ?? 0;

  if (jsCount > 0) badges.push(`<span class="badge fail">${jsCount} JS err</span>`);
  if (cssCount > 0) badges.push(`<span class="badge fail">${cssCount} CSS err</span>`);
  if (focusCount > 0) badges.push(`<span class="badge fail">${focusCount} broken focus</span>`);
  if (deadCount > 0) {
    const detail = (hygiene.deadControls ?? []).map(d => `${d.id}:${d.kind}(${d.label})`).join(', ');
    badges.push(`<span class="badge fail" title="${esc(detail)}">${deadCount} dead control${deadCount === 1 ? '' : 's'}</span>`);
  }
  if (overflowCount > 0) badges.push(`<span class="badge warn">${overflowCount} overflow warn</span>`);
  if (hygiene.scopeCompliance?.checked) {
    const violations = hygiene.scopeCompliance.violations ?? [];
    if (violations.length === 0) {
      badges.push('<span class="badge ok">scope clean</span>');
    } else {
      const labels = violations.map(v => v.label).join(', ');
      badges.push(`<span class="badge fail" title="${esc(labels)}">${violations.length} scope leak (${esc(labels)})</span>`);
    }
  }
  if (hygiene.functionalPass !== null && hygiene.functionalPass !== undefined) {
    badges.push(hygiene.functionalPass
      ? '<span class="badge ok">sim pass</span>'
      : '<span class="badge fail">sim fail</span>');
  }
  return badges.join(' ');
}

function renderAgentsTable(orchestration) {
  const agents = orchestration?.agents ?? [];
  if (!agents.length) return '<p class="muted">No agent orchestration records captured.</p>';
  const hasTtft = agents.some(agent => Number.isFinite(agent.ttftMs));
  const rows = agents.map(agent => {
    const modelLabel = agent.resolvedModel || agent.requestedModel || '—';
    const effort = agent.reasoningEffort && !modelLabel.toLowerCase().endsWith('-' + agent.reasoningEffort.toLowerCase())
      ? ` (${agent.reasoningEffort})`
      : '';
    const costLabel = formatCost(agent.cost);
    const toolsCount = Array.isArray(agent.toolCalls) ? agent.toolCalls.length : 0;
    return `<tr>
      <td><code>${esc(agent.role || 'agent')}</code>${agent.parentId ? ' <span class="muted">↳ child</span>' : ''}</td>
      <td><code>${esc(modelLabel + effort)}</code></td>
      <td>${esc(formatDuration(agent.activeMs))}</td>
      ${hasTtft ? `<td>${esc(formatDuration(agent.ttftMs))}</td>` : ''}
      <td>${esc(formatTokens(agent.tokens))}</td>
      <td>${esc(costLabel)}</td>
      <td>${toolsCount}</td>
    </tr>`;
  }).join('');

  return `<table class="agents-table">
    <thead>
      <tr><th>Agent / Role</th><th>Model</th><th>Active</th>${hasTtft ? '<th title="Time to first streamed token">First Token</th>' : ''}<th>Tokens</th><th>Ref. Cost</th><th>Tools</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function renderVariantCard(variant, experimentDir) {
  const t = variant.timing ?? {};
  const o = variant.orchestration ?? {};
  const p = variant.payload ?? {};
  const wideHref = relHref(experimentDir, variant.artifacts?.widePng);
  const narrowHref = relHref(experimentDir, variant.artifacts?.narrowPng);
  const playableHref = relHref(experimentDir, variant.artifacts?.playableHtml);
  const jsonHref = relHref(experimentDir, variant.artifacts?.workspaceJson);
  const modelsText = (o.models?.length ? o.models : o.agents?.map(a => a.resolvedModel || a.requestedModel).filter(Boolean) ?? [])
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(', ') || '—';
  const costText = formatCost(o.cost);
  const costTitle = o.cost?.status
    ? `${o.cost.status}${o.cost.rateSnapshotDate ? ` · price.md ${o.cost.rateSnapshotDate}` : ''} (USD reference inference cost)`
    : '';

  return `<article class="variant">
    <header class="variant-head">
      <div>
        <h3>${esc(variant.label || variant.id)}</h3>
        <div class="meta-line">
          <span>Pattern: <code>${esc(o.pattern || '—')}</code></span>
          <span>Agents: <strong>${formatInt(o.agentCount ?? o.agents?.length ?? 0)}</strong></span>
          <span>Model(s): <code>${esc(modelsText)}</code></span>
        </div>
      </div>
      <div class="actions">
        ${playableHref ? `<a class="btn primary" href="${esc(playableHref)}" target="_blank">Open Playable Canvas ↗</a>` : ''}
        ${jsonHref ? `<a class="btn" href="${esc(jsonHref)}" target="_blank">JSON</a>` : ''}
      </div>
    </header>

    <div class="metrics-grid">
      <div class="metric" title="Time the user's chat input is blocked waiting for a response"><span class="k">Chat Blocked</span><span class="v">${esc(formatDuration(t.chatBlockedMs))}</span></div>
      <div class="metric" title="Time until the first spatial layout or panel renders on canvas"><span class="k">First Paint</span><span class="v">${esc(formatDuration(t.firstRenderedMs ?? t.firstCommitMs))}</span></div>
      <div class="metric" title="End-to-end wall time until the final polished composition renders"><span class="k">Tail Latency</span><span class="v">${esc(formatDuration(t.finalRenderedMs ?? t.finalCommitMs ?? t.totalWallMs))}</span></div>
      <div class="metric"><span class="k">Tokens</span><span class="v small">${esc(formatTokens(o.totals))}</span></div>
      <div class="metric" title="${esc(costTitle)}"><span class="k">Ref. Cost</span><span class="v">${esc(costText)}</span></div>
      <div class="metric"><span class="k">Payload</span><span class="v small">${formatInt(p.panelCount)}p · ${formatInt(p.beatCount)}b · ${formatInt(p.linkCount)}l · ${esc(formatBytes(p.committedBytes))}</span></div>
    </div>

    <div class="hygiene-row">
      ${renderHygieneBadges(variant.hygiene)}
      ${p.usesPlates ? '<span class="badge neutral">plates</span>' : ''}
      ${p.usesLod ? '<span class="badge neutral">LOD</span>' : ''}
      ${p.usesSvg ? '<span class="badge neutral">SVG</span>' : ''}
      ${p.minScale !== null && p.maxScale !== null && p.minScale !== p.maxScale ? `<span class="badge neutral">scale ${p.minScale}–${p.maxScale}</span>` : ''}
    </div>

    <div class="shots">
      ${wideHref
        ? `<figure class="shot wide"><a href="${esc(wideHref)}" target="_blank"><img src="${esc(wideHref)}" alt="${esc(variant.label)} wide capture" loading="lazy"></a><figcaption>Wide · 1280 × 800</figcaption></figure>`
        : '<div class="shot placeholder">No wide capture</div>'}
      ${narrowHref
        ? `<figure class="shot narrow"><a href="${esc(narrowHref)}" target="_blank"><img src="${esc(narrowHref)}" alt="${esc(variant.label)} narrow capture" loading="lazy"></a><figcaption>Narrow · 430 × 660</figcaption></figure>`
        : '<div class="shot placeholder">No narrow capture</div>'}
    </div>

    <details class="orch-details" open>
      <summary>Session &amp; Agent Orchestration (${formatInt(o.agents?.length ?? 0)} agent${(o.agents?.length ?? 0) === 1 ? '' : 's'})</summary>
      ${renderAgentsTable(o)}
    </details>

    ${variant.notes ? `<p class="notes">${esc(variant.notes)}</p>` : ''}
  </article>`;
}

export function renderReviewHtml(summary, { experimentDir = null } = {}) {
  const exp = summary?.experiment ?? {};
  const workloads = Array.isArray(summary?.workloads) ? summary.workloads : [];

  const sections = workloads.map(wl => {
    const variants = Array.isArray(wl.variants) ? wl.variants : [];
    return `<section class="workload" id="${esc(wl.id)}">
      <div class="workload-head">
        <h2>${esc(wl.title || wl.id)}</h2>
        ${wl.check ? `<p class="check"><strong>Review criteria:</strong> ${esc(wl.check)}</p>` : ''}
      </div>
      <div class="variants-grid cols-${Math.min(variants.length || 1, 2)}">
        ${variants.map(v => renderVariantCard(v, experimentDir)).join('\n')}
      </div>
    </section>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Hill-Climb · ${esc(exp.id || exp.slug || 'Experiment')}</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0f16;
      --surface: #121824;
      --surface-2: #182132;
      --border: #263248;
      --fg: #ece5d6;
      --muted: #9aa7b8;
      --accent: #f0b44c;
      --ok: #38c172;
      --warn: #f0b44c;
      --fail: #f06464;
      font: 15px/1.5 system-ui, -apple-system, Segoe UI, sans-serif;
    }
    * { box-sizing: border-box; }
    body { margin: 0 auto; padding: 28px 20px 80px; max-width: 1640px; background: var(--bg); color: var(--fg); }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 0.9em; color: #d8e2f0; }
    .page-header { border-bottom: 1px solid var(--border); padding-bottom: 18px; margin-bottom: 28px; }
    .page-header h1 { margin: 0 0 8px; font-size: clamp(22px, 3.2vw, 32px); }
    .header-meta { display: flex; flex-wrap: wrap; gap: 14px; color: var(--muted); font-size: 13px; }
    .hypothesis { margin: 12px 0 0; color: var(--fg); max-width: 90ch; }
    .workload { margin-bottom: 44px; }
    .workload-head h2 { margin: 0 0 6px; font-size: 21px; }
    .check { margin: 0 0 16px; color: var(--muted); font-size: 14px; max-width: 95ch; }
    .variants-grid { display: grid; gap: 18px; grid-template-columns: 1fr; }
    .variants-grid.cols-2 { grid-template-columns: repeat(auto-fit, minmax(640px, 1fr)); }
    .variant { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 18px; display: flex; flex-direction: column; gap: 14px; }
    .variant-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .variant-head h3 { margin: 0 0 4px; font-size: 18px; }
    .meta-line { display: flex; flex-wrap: wrap; gap: 12px; font-size: 13px; color: var(--muted); }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn { display: inline-flex; align-items: center; padding: 6px 11px; border-radius: 6px; border: 1px solid var(--border); background: var(--surface-2); color: var(--fg); font-size: 13px; font-weight: 500; }
    .btn.primary { border-color: rgba(240,180,76,0.5); background: rgba(240,180,76,0.14); color: var(--accent); }
    .metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; }
    .metric { background: var(--surface-2); border: 1px solid var(--border); border-radius: 7px; padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; }
    .metric .k { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
    .metric .v { font-size: 15px; font-weight: 600; }
    .metric .v.small { font-size: 12.5px; font-weight: 500; }
    .hygiene-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 600; border: 1px solid var(--border); }
    .badge.ok { background: rgba(56,193,114,0.14); border-color: rgba(56,193,114,0.45); color: #7ee3a6; }
    .badge.warn { background: rgba(240,180,76,0.14); border-color: rgba(240,180,76,0.45); color: #f7ce7c; }
    .badge.fail { background: rgba(240,100,100,0.14); border-color: rgba(240,100,100,0.45); color: #ff9c9c; }
    .badge.neutral { background: var(--surface-2); color: var(--muted); font-weight: 500; }
    .shots { display: grid; grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr); gap: 12px; align-items: start; }
    .shot { margin: 0; }
    .shot img { width: 100%; height: auto; display: block; border-radius: 6px; border: 1px solid var(--border); background: #070a0f; }
    .shot figcaption { margin-top: 5px; font-size: 12px; color: var(--muted); }
    .shot.placeholder { padding: 36px 12px; text-align: center; border: 1px dashed var(--border); border-radius: 6px; color: var(--muted); font-size: 13px; }
    .orch-details { border-top: 1px solid var(--border); padding-top: 10px; }
    .orch-details summary { cursor: pointer; font-size: 13px; color: var(--muted); font-weight: 600; }
    .agents-table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12.5px; }
    .agents-table th, .agents-table td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
    .agents-table th { color: var(--muted); font-weight: 600; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.03em; }
    .muted { color: var(--muted); }
    .notes { margin: 0; font-size: 13px; color: var(--muted); }
    @media (max-width: 780px) {
      .shots { grid-template-columns: 1fr; }
      .variants-grid.cols-2 { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header class="page-header">
    <h1>${esc(exp.title || exp.id || 'Hill-Climb Experiment')}</h1>
    <div class="header-meta">
      <span><strong>ID:</strong> <code>${esc(exp.id || '—')}</code></span>
      <span><strong>Rung:</strong> ${esc(exp.rung ?? '—')}</span>
      <span><strong>Surface:</strong> ${esc(exp.surface || '—')}</span>
      <span><strong>Date:</strong> ${esc(exp.startedAt || '—')}</span>
      <span><strong>Git:</strong> <code>${esc(exp.gitSha || '—')}</code></span>
      <span><a href="summary.json" target="_blank">summary.json</a></span>
      <span><a href="../LOG.md">LOG.md</a></span>
    </div>
    ${exp.hypothesis ? `<p class="hypothesis"><strong>Hypothesis:</strong> ${esc(exp.hypothesis)}</p>` : ''}
  </header>
  <main>
    ${sections || '<p class="muted">No workloads recorded in this experiment.</p>'}
  </main>
</body>
</html>
`;
}
