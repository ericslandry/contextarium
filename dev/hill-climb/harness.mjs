import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDuration, formatInt, formatUsd, renderReviewHtml } from './review.mjs';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
export const defaultHillClimbRoot = resolve(repoRoot, 'test-results/hill-climb');

export function sanitizeSlug(slug) {
  return String(slug ?? 'experiment')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'experiment';
}

export function formatIsoFolderStamp(date = new Date()) {
  const iso = (date instanceof Date ? date : new Date(date)).toISOString();
  return iso.replace(/\.\d{3}Z$/, 'Z').replaceAll(':', '-');
}

export function currentGitSha(cwd = repoRoot) {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

export async function createExperimentDir({
  rootDir = defaultHillClimbRoot,
  slug = 'experiment',
  timestamp = new Date(),
} = {}) {
  const id = `${formatIsoFolderStamp(timestamp)}--${sanitizeSlug(slug)}`;
  const dir = join(rootDir, id);
  await mkdir(join(dir, 'workloads'), { recursive: true });
  return { id, dir, workloadsDir: join(dir, 'workloads') };
}

export function buildExperimentSummary({
  id = '',
  rung = 'Rung 0',
  slug = 'experiment',
  title = null,
  surface = 'antigravity',
  hypothesis = '',
  startedAt = new Date().toISOString(),
  gitSha = currentGitSha(),
  workloads = [],
} = {}) {
  return {
    schemaVersion: 1,
    experiment: {
      id,
      rung,
      slug: sanitizeSlug(slug),
      title: title || `${rung}: ${slug}`,
      surface,
      hypothesis,
      startedAt,
      gitSha,
    },
    workloads,
  };
}

function summarizeVariantRow(summary) {
  const exp = summary.experiment ?? {};
  const allVariants = (summary.workloads ?? []).flatMap(w => w.variants ?? []);
  const variantNames = [...new Set(allVariants.map(v => v.label || v.id))].join(' vs. ') || '—';

  const pickRange = getter => {
    const vals = allVariants.map(getter).filter(v => v !== null && v !== undefined && Number.isFinite(v));
    if (!vals.length) return '—';
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return min === max ? formatDuration(min) : `${formatDuration(min)}–${formatDuration(max)}`;
  };

  const models = [...new Set(allVariants.flatMap(v => v.orchestration?.models ?? []).filter(Boolean))];
  const usdVals = allVariants.map(v => v.orchestration?.cost?.usd).filter(v => Number.isFinite(v));
  const usdSummary = usdVals.length
    ? (usdVals.length === 1 ? formatUsd(usdVals[0]) : `${formatUsd(Math.min(...usdVals))}–${formatUsd(Math.max(...usdVals))}`)
    : null;
  const totalIn = allVariants.reduce((sum, v) => sum + (v.orchestration?.totals?.input ?? 0), 0);
  const totalOut = allVariants.reduce((sum, v) => sum + (v.orchestration?.totals?.output ?? 0), 0);
  const modelCost = [
    models.length ? models.join(', ') : '—',
    usdSummary ? `${usdSummary} ref` : null,
    (totalIn || totalOut) ? `in ${formatInt(totalIn)} / out ${formatInt(totalOut)}` : null,
  ].filter(Boolean).join(' · ');

  const passCount = allVariants.filter(v => v.hygiene?.passed === true).length;
  const hygieneLabel = allVariants.length ? `${passCount}/${allVariants.length} pass` : '—';

  return `| [${exp.id}](./${exp.id}/review.html) | ${exp.rung ?? '—'} | ${exp.surface ?? '—'} | ${variantNames} | ${pickRange(v => v.timing?.chatBlockedMs)} | ${pickRange(v => v.timing?.firstRenderedMs ?? v.timing?.firstCommitMs)} | ${pickRange(v => v.timing?.finalRenderedMs ?? v.timing?.finalCommitMs ?? v.timing?.totalWallMs)} | ${modelCost} | ${hygieneLabel} | *(pending)* | \`pending\` |`;
}

export async function updateHillClimbLog(logPath, summary) {
  if (!existsSync(logPath)) return false;
  const content = await readFile(logPath, 'utf8');
  const expId = summary?.experiment?.id;
  if (!expId) return false;

  const row = summarizeVariantRow(summary);
  const lines = content.split(/\r?\n/);
  const headingIdx = lines.findIndex(line => /^##\s+Experiment Index\b/i.test(line));
  if (headingIdx === -1) return false;

  let tableEnd = -1;
  let existingRowIdx = -1;
  let placeholderIdx = -1;

  for (let i = headingIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s+/.test(line)) break;
    if (line.startsWith('|')) {
      tableEnd = i;
      if (line.includes(`[${expId}](`)) existingRowIdx = i;
      if (line.includes('*(none yet)*')) placeholderIdx = i;
    }
  }

  if (tableEnd === -1) return false;

  if (existingRowIdx !== -1) {
    lines[existingRowIdx] = row;
  } else if (placeholderIdx !== -1) {
    lines[placeholderIdx] = row;
  } else {
    lines.splice(tableEnd + 1, 0, row);
  }

  await writeFile(logPath, lines.join('\n'), 'utf8');
  return true;
}

export async function finalizeExperiment({
  experimentDir = '',
  summary = /** @type {any} */ ({}),
  logPath = join(defaultHillClimbRoot, 'LOG.md'),
} = {}) {
  const normalized = {
    schemaVersion: 1,
    ...summary,
    experiment: {
      id: basename(experimentDir),
      gitSha: currentGitSha(),
      startedAt: new Date().toISOString(),
      ...summary.experiment,
    },
  };
  const summaryPath = join(experimentDir, 'summary.json');
  const reviewPath = join(experimentDir, 'review.html');

  await writeFile(summaryPath, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
  const html = renderReviewHtml(normalized, { experimentDir });
  await writeFile(reviewPath, html, 'utf8');
  const logUpdated = logPath ? await updateHillClimbLog(logPath, normalized) : false;

  return { summaryPath, reviewPath, logUpdated, summary: normalized };
}
