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

async function processVariant(entry, { isAsyncChat = false, firstPaintOffsetMs = null, notes = '' } = {}) {
  const orch = await collectAntigravityOrchestration({
    pattern: entry.pattern,
    phases: entry.pattern === 'art-director-parallel'
      ? ['art-director', 'parallel-panels']
      : ['monolith'],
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

  return {
    id: entry.id,
    label: entry.label,
    notes,
    orchestration: orch.orchestration,
    timing: {
      startedAt: entry.startedAtMs ?? orch.timing.startedAt,
      completedAt: entry.completedAtMs ?? orch.timing.completedAt,
      // Monolith blocks the foreground chat for its full wall time; async background delegation unblocks in ~2s.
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

const panelTimingsText = Array.isArray(raw.variantB?.panelCompletionMs)
  ? 'Panel completion from start: ' + raw.variantB.panelCompletionMs
      .slice()
      .sort((a, b) => a.fromStartMs - b.fromStartMs)
      .map(p => `${p.id} ${(p.fromStartMs / 1000).toFixed(1)}s (wall ${(p.wallMs / 1000).toFixed(1)}s)`)
      .join(' · ')
  : '';

const variantA = await processVariant(raw.variantA, {
  isAsyncChat: false,
  firstPaintOffsetMs: null,
  notes: 'Baseline foreground /cx monolith: chat stays blocked for the full wall time and nothing renders until the single JSON response finishes.',
});

const variantB = await processVariant(raw.variantB, {
  isAsyncChat: true,
  firstPaintOffsetMs: raw.variantB.artDirectorMs,
  notes: `Async background workflow (chat unblocks ~2s on handoff). Art Director skeleton ready at ${(raw.variantB.artDirectorMs / 1000).toFixed(1)}s. ${panelTimingsText}`,
});

const summary = buildExperimentSummary({
  id: basename(experimentDir),
  rung: 'Rung 1',
  slug: 'rung1-monolith-vs-parallel',
  title: 'Experiment #1 · Smart Monolith vs. Art Director + Parallel Smart Panels',
  surface: 'antigravity',
  hypothesis: 'Moving the smart model off the chat thread and splitting multi-panel authoring into an Art Director skeleton pass + parallel panel authors should unblock chat (<5s), paint a spatial skeleton much faster, and preserve or improve visual craft.',
  workloads: [{
    id: workload.id,
    title: workload.title,
    check: workload.check,
    variants: [variantA, variantB],
  }],
});

const finalized = await finalizeExperiment({ experimentDir, summary });
console.log(JSON.stringify({
  reviewPath: finalized.reviewPath,
  summaryPath: finalized.summaryPath,
  logUpdated: finalized.logUpdated,
  variantA: {
    models: variantA.orchestration.models,
    tokens: variantA.orchestration.totals,
    timing: variantA.timing,
    payload: variantA.payload,
    hygienePassed: variantA.hygiene.passed,
    hygiene: {
      js: variantA.hygiene.jsErrors.length + variantA.hygiene.runtimeExceptions.length,
      css: variantA.hygiene.cssErrors.length,
      overflow: variantA.hygiene.overflowWarnings.length,
      brokenFocus: variantA.hygiene.brokenFocusTargets.length,
      scopeViolations: variantA.hygiene.scopeCompliance?.violations ?? [],
    },
  },
  variantB: {
    models: variantB.orchestration.models,
    tokens: variantB.orchestration.totals,
    timing: variantB.timing,
    payload: variantB.payload,
    panelCompletionMs: raw.variantB.panelCompletionMs,
    hygienePassed: variantB.hygiene.passed,
    hygiene: {
      js: variantB.hygiene.jsErrors.length + variantB.hygiene.runtimeExceptions.length,
      css: variantB.hygiene.cssErrors.length,
      overflow: variantB.hygiene.overflowWarnings.length,
      brokenFocus: variantB.hygiene.brokenFocusTargets.length,
      scopeViolations: variantB.hygiene.scopeCompliance?.violations ?? [],
    },
  },
}, null, 2));
