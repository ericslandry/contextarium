import { readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { collectAntigravityOrchestration } from './collectors/antigravity.mjs';
import { verifyWorkspaceArtifacts } from './collectors/canvas.mjs';
import { buildExperimentSummary, finalizeExperiment } from './harness.mjs';
import { getWorkload } from './workloads.mjs';

const expDirArg = process.argv[2];
if (!expDirArg) {
  console.error('Usage: node dev/hill-climb/finalize-antigravity-run.mjs <experiment-dir>');
  process.exit(1);
}

const experimentDir = resolve(expDirArg);
const raw = JSON.parse(await readFile(join(experimentDir, 'raw-workflow-output.json'), 'utf8'));
const workload = getWorkload(raw.workloadId || 'elevator-pitch');
const outWorkloadDir = join(experimentDir, 'workloads', workload.id);

async function processVariant(entry) {
  const isAsyncChat = entry.isAsyncChat ?? (entry.pattern !== 'monolith');
  const firstPaintOffsetMs = entry.firstPaintOffsetMs
    ?? (Number.isFinite(entry.artDirectorMs) ? entry.artDirectorMs : null);
  const phases = Array.isArray(entry.phases)
    ? entry.phases
    : (entry.pattern === 'art-director-parallel' ? ['art-director', 'parallel-panels'] : ['monolith']);

  const orch = await collectAntigravityOrchestration({
    pattern: entry.pattern,
    phases,
    childAgents: entry.agents,
    autoDiscoverChildren: false,
  });

  const verified = await verifyWorkspaceArtifacts({
    workspaceDoc: entry.workspace,
    outDir: outWorkloadDir,
    variantId: entry.id,
    workload,
    skipBrowser: false,
  });

  const totalWallMs = entry.wallMs ?? orch.timing.totalWallMs;
  const firstPaintMs = firstPaintOffsetMs !== null
    ? firstPaintOffsetMs + (verified.renderMs ?? 0)
    : totalWallMs + (verified.renderMs ?? 0);

  let notes = entry.notes ?? '';
  if (!notes && Array.isArray(entry.panelCompletionMs)) {
    const panelTimingsText = 'Panel completion from start: ' + entry.panelCompletionMs
      .slice()
      .sort((a, b) => a.fromStartMs - b.fromStartMs)
      .map(p => `${p.id} ${(p.fromStartMs / 1000).toFixed(1)}s (wall ${(p.wallMs / 1000).toFixed(1)}s)`)
      .join(' · ');
    notes = `Async background workflow (chat unblocks ~2s on handoff). Art Director skeleton ready at ${(entry.artDirectorMs / 1000).toFixed(1)}s. ${panelTimingsText}`;
  }

  return {
    id: entry.id,
    label: entry.label,
    notes,
    orchestration: orch.orchestration,
    timing: {
      startedAt: entry.startedAtMs ?? orch.timing.startedAt,
      completedAt: entry.completedAtMs ?? orch.timing.completedAt,
      chatBlockedMs: isAsyncChat ? 2000 : totalWallMs,
      firstCommitMs: firstPaintOffsetMs ?? totalWallMs,
      firstRenderedMs: firstPaintMs,
      finalCommitMs: totalWallMs,
      finalRenderedMs: totalWallMs + (verified.renderMs ?? 0),
      totalWallMs,
      renderMs: verified.renderMs,
    },
    payload: {
      ...verified.payload,
      commitCount: entry.pattern === 'art-director-parallel'
        ? 1 + (entry.workspace?.compositions?.length ?? 0)
        : 1,
    },
    hygiene: verified.hygiene,
    artifacts: verified.artifacts,
  };
}

const rawVariants = Array.isArray(raw.variants)
  ? raw.variants
  : [
      raw.variantA && {
        ...raw.variantA,
        isAsyncChat: false,
        notes: 'Baseline foreground /cx monolith: chat stays blocked for the full wall time and nothing renders until the single JSON response finishes.',
      },
      raw.variantB && {
        ...raw.variantB,
        isAsyncChat: true,
      },
    ].filter(Boolean);

const processedVariants = [];
for (const entry of rawVariants) {
  processedVariants.push(await processVariant(entry));
}

const meta = raw.experiment ?? {};
const summary = buildExperimentSummary({
  id: basename(experimentDir),
  rung: meta.rung || 'Rung 1',
  slug: meta.slug || basename(experimentDir).replace(/^\d{4}-\d{2}-\d{2}T[\d-]+Z--/, ''),
  title: meta.title || basename(experimentDir),
  surface: meta.surface || 'antigravity',
  hypothesis: meta.hypothesis || '',
  workloads: [{
    id: workload.id,
    title: workload.title,
    check: workload.check,
    variants: processedVariants,
  }],
});

const finalized = await finalizeExperiment({ experimentDir, summary });
console.log(JSON.stringify({
  reviewPath: finalized.reviewPath,
  summaryPath: finalized.summaryPath,
  logUpdated: finalized.logUpdated,
  variants: processedVariants.map(v => ({
    id: v.id,
    label: v.label,
    models: v.orchestration.models,
    tokens: v.orchestration.totals,
    cost: v.orchestration.cost,
    timing: v.timing,
    payload: v.payload,
    hygienePassed: v.hygiene.passed,
    hygiene: {
      js: v.hygiene.jsErrors.length + v.hygiene.runtimeExceptions.length,
      css: v.hygiene.cssErrors.length,
      overflow: v.hygiene.overflowWarnings.length,
      brokenFocus: v.hygiene.brokenFocusTargets.length,
      scopeViolations: v.hygiene.scopeCompliance?.violations ?? [],
    },
    agents: v.orchestration.agents.map(a => ({
      role: a.role,
      model: a.resolvedModel,
      effort: a.reasoningEffort,
      activeMs: a.activeMs,
      input: a.tokens.input,
      output: a.tokens.output,
      usd: a.cost?.usd ?? null,
    })),
  })),
}, null, 2));
