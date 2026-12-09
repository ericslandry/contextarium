import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectAntigravityOrchestration } from '../dev/hill-climb/collectors/antigravity.mjs';
import { analyzeWorkspacePayload, verifyWorkspaceArtifacts } from '../dev/hill-climb/collectors/canvas.mjs';
import { normalizeCopilotRun } from '../dev/hill-climb/collectors/copilot.mjs';
import { buildExperimentSummary, createExperimentDir, finalizeExperiment, formatIsoFolderStamp } from '../dev/hill-climb/harness.mjs';
import { calculateReferenceCost, loadPriceCatalog, normalizeModelIdentity } from '../dev/hill-climb/pricing.mjs';
import { renderReviewHtml } from '../dev/hill-climb/review.mjs';
import { checkScopeCompliance, getWorkload, workloads } from '../dev/hill-climb/workloads.mjs';

test('pricing catalog matches all price.md verification examples and strips effort suffixes safely', () => {
  const catalog = loadPriceCatalog();
  assert.equal(catalog.verified_on, '2026-12-09');

  const approx = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `Expected ${expected}, got ${actual}`);

  approx(calculateReferenceCost({ model: 'gemini-4-hydrogen', uncachedInput: 100_000, outputIncludingReasoning: 15_000, date: '2026-12-09', catalog }).usd, 0.2625);
  approx(calculateReferenceCost({ model: 'gemini-4-neon-high', uncachedInput: 20_000, cacheRead: 80_000, outputIncludingReasoning: 15_000, date: '2026-12-09', catalog }).usd, 0.2970);
  approx(calculateReferenceCost({ model: 'gemini-4-carbon', uncachedInput: 100_000, outputIncludingReasoning: 15_000, date: '2026-12-09', catalog }).usd, 0.7000);
  approx(calculateReferenceCost({ model: 'claude-sonnet-5.5', uncachedInput: 100_000, outputIncludingReasoning: 15_000, date: '2026-12-09', catalog }).usd, 0.3500);
  approx(calculateReferenceCost({ model: 'claude-opus-5.5', uncachedInput: 100_000, outputIncludingReasoning: 15_000, date: '2026-12-09', catalog }).usd, 0.7000);
  approx(calculateReferenceCost({
    model: 'claude-sonnet-5.5',
    uncachedInput: 10_000,
    cacheWrite5m: 40_000,
    cacheRead: 50_000,
    outputIncludingReasoning: 5_000,
    date: '2026-12-09',
    catalog,
  }).usd, 0.1800);

  const norm = normalizeModelIdentity('gemini-4-neon-high', catalog);
  assert.equal(norm.normalizedModel, 'gemini-4-neon');
  assert.equal(norm.effort, 'high');

  const tiered = normalizeModelIdentity('gemini-4-hydrogen-tiered-high', catalog);
  assert.equal(tiered.normalizedModel, 'gemini-4-hydrogen');
  assert.equal(tiered.effort, 'high');
  approx(calculateReferenceCost({ model: 'gemini-4-hydrogen-tiered-high', uncachedInput: 100_000, outputIncludingReasoning: 15_000, date: '2026-12-09', catalog }).usd, 0.2625);

  // Verified gemini-3.5-flash-lite pricing ($0.30 in / $0.03 cache / $2.50 out per 1M).
  approx(calculateReferenceCost({ model: 'gemini-3.5-flash-lite', uncachedInput: 100_000, cacheRead: 100_000, outputIncludingReasoning: 10_000, date: '2026-12-09', catalog }).usd, 0.058);

  const unknown = calculateReferenceCost({ model: 'mystery-model-9', uncachedInput: 1000, outputIncludingReasoning: 1000, catalog });
  assert.equal(unknown.status, 'unavailable');
  assert.equal(unknown.usd, null);
});

test('workloads include elevator-pitch and scope compliance detects forbidden leaks', () => {
  const pitch = getWorkload('elevator-pitch');
  assert.ok(pitch.intent.includes('linear chat scrolls away'));
  assert.ok(workloads.length >= 4);

  const cleanDoc = {
    compositions: [
      { id: 'chat-scroll', title: 'Lost in scrollback', html: '<p>Great mental models scroll off screen.</p>' },
      { id: 'spatial-map', title: 'Living spatial canvas', html: '<p>Your explanation updates in place beside chat.</p>' },
    ],
    beats: [{ id: 'chat-scroll', caption: 'Why linear chat loses the thread' }],
    links: [{ from: 'chat-scroll', to: 'spatial-map', label: 'Persists beside chat' }],
  };
  assert.equal(checkScopeCompliance(cleanDoc, pitch).passed, true);

  const leakyDoc = {
    compositions: [
      { id: 'setup', title: 'Copilot & VS Code setup', html: '<p>Uses MCP revision fencing and PR sync.</p>' },
    ],
  };
  const check = checkScopeCompliance(leakyDoc, pitch);
  assert.equal(check.passed, false);
  const labels = check.violations.map(v => v.label);
  assert.ok(labels.includes('Copilot'));
  assert.ok(labels.includes('VS Code'));
  assert.ok(labels.includes('revision fencing'));
  assert.ok(labels.includes('PR sync'));
});

test('antigravity collector parses parent and child transcripts with tokens, models, and timing', async () => {
  const brain = await mkdtemp(join(tmpdir(), 'contextarium-agy-transcript-'));
  try {
    const parentId = '11111111-1111-1111-1111-111111111111';
    const childId = '22222222-2222-2222-2222-222222222222';

    const parentLogDir = join(brain, parentId, '.system_generated', 'logs');
    const childLogDir = join(brain, childId, '.system_generated', 'logs');
    await mkdir(parentLogDir, { recursive: true });
    await mkdir(childLogDir, { recursive: true });

    const parentLines = [
      { step_index: 0, type: 'USER_INPUT', created_at: '2026-12-08T20:00:00Z', content: '/cx visualize' },
      {
        step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T20:00:02Z',
        model: 'gemini-4-neon-high', input_tokens: 1000, cache_read_tokens: 500, output_tokens: 120,
        tool_calls: [{ name: 'invoke_subagent', args: { TypeName: 'self', Role: 'Canvas Composer' } }],
      },
      {
        step_index: 2, type: 'GENERIC', created_at: '2026-12-08T20:00:03Z',
        content: `Created At: 2026-12-08T20:00:02Z\nCompleted At: 2026-12-08T20:00:03Z\n{"conversationId":"${childId}"}`,
      },
      {
        step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T20:00:04Z',
        model: 'gemini-4-neon-high', input_tokens: 200, cache_read_tokens: 1000, output_tokens: 60,
        tool_calls: [],
      },
    ];
    const childLines = [
      { step_index: 0, type: 'USER_INPUT', created_at: '2026-12-08T20:00:03Z', content: 'Compose canvas' },
      {
        step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T20:00:05Z',
        model: 'gemini-4-neon-high', input_tokens: 2200, cache_read_tokens: 0, output_tokens: 900,
        tool_calls: [
          { name: 'call_mcp_tool', args: { ServerName: 'contextarium_contextarium', ToolName: 'inspect_workspace' } },
          { name: 'call_mcp_tool', args: { ServerName: 'contextarium_contextarium', ToolName: 'commit_workspace', Arguments: { upsert: [{ id: 'p1' }] } } },
        ],
      },
      {
        step_index: 2, type: 'GENERIC', created_at: '2026-12-08T20:00:06Z',
        content: 'Created At: 2026-12-08T20:00:05Z\nCompleted At: 2026-12-08T20:00:06Z\n{"guide":"..."}',
      },
      {
        step_index: 3, type: 'GENERIC', created_at: '2026-12-08T20:00:15Z',
        content: 'Created At: 2026-12-08T20:00:14Z\nCompleted At: 2026-12-08T20:00:15Z\n{"status":"committed"}',
      },
    ];

    await writeFile(join(parentLogDir, 'transcript.jsonl'), parentLines.map(l => JSON.stringify(l)).join('\n') + '\n');
    await writeFile(join(childLogDir, 'transcript.jsonl'), childLines.map(l => JSON.stringify(l)).join('\n') + '\n');

    const result = await collectAntigravityOrchestration({
      brainDir: brain,
      pattern: 'async-subagent',
      phases: ['delegate', 'compose'],
      parentConversationId: parentId,
      childAgents: [{ conversationId: childId, role: 'canvas-composer', requestedModel: 'inherit' }],
    });

    assert.equal(result.orchestration.agentCount, 2);
    assert.deepEqual(result.orchestration.models, ['gemini-4-neon-high']);
    assert.equal(result.orchestration.totals.input, 3400);
    assert.equal(result.orchestration.totals.cacheRead, 1500);
    assert.equal(result.orchestration.totals.output, 1080);
    assert.equal(result.timing.chatBlockedMs, 4000);
    assert.equal(result.timing.firstCommitMs, 15000);
    assert.equal(result.timing.totalWallMs, 15000);
    assert.equal(result.payload.commitCount, 1);
    assert.ok(result.payload.inspectBytes > 0);
  } finally {
    await rm(brain, { recursive: true, force: true });
  }
});

test('copilot collector normalizes workflow detail, usage metrics, and reasoning tokens', () => {
  const normalized = normalizeCopilotRun({
    runDetail: {
      createdAt: 1000,
      completedAt: 11000,
      consumed: { nanoAiu: 25_000_000 },
      phases: [{ phaseId: 'p1', title: 'Compose', status: 'completed', startedAt: 1200, completedAt: 10800 }],
      agents: [{
        agentId: 'a1', phaseId: 'p1', label: 'composer', agentType: 'custom',
        model: { requested: 'claude-sonnet-4.5', resolved: 'claude-sonnet-4.5' },
        reasoningEffort: { requested: 'low', resolved: 'low' },
        startedAt: 1500, completedAt: 10500, activeMs: 9000, consumedNanoAiu: 25_000_000,
      }],
    },
    usageMetrics: { totalNanoAiu: 25_000_000, totalPremiumRequestCost: 1 },
    assistantUsageEvents: [{
      model: 'claude-sonnet-4.5', reasoningEffort: 'low',
      inputTokens: 4000, cacheReadTokens: 1200, cacheWriteTokens: 800,
      outputTokens: 1500, reasoningTokens: 420, outputTtftMs: 850, cost: 1,
    }],
    runTiming: { queuedAt: 1000, admissionMs: 120, publishedAt: 11200 },
    paintedAt: 11500,
  });

  assert.equal(normalized.orchestration.agentCount, 1);
  assert.equal(normalized.orchestration.totals.reasoning, 420);
  assert.equal(normalized.orchestration.agents[0].ttftMs, 850);
  assert.equal(normalized.orchestration.cost.nanoAiu, 25_000_000);
  assert.equal(normalized.timing.chatBlockedMs, 120);
  assert.equal(normalized.timing.firstRenderedMs, 10500);
});

test('harness creates ISO-dated folder, renders review.html, and updates LOG.md idempotently', async () => {
  const root = await mkdtemp(join(tmpdir(), 'contextarium-hill-climb-'));
  try {
    const logPath = join(root, 'LOG.md');
    await writeFile(logPath, [
      '# Log',
      '',
      '## Experiment Index',
      '',
      '| Experiment Folder | Rung | Surface | Variants | `T_chat` | `T_first_paint` | `T_final` | Model / Cost | Hygiene | Eric\'s Verdict | Decision |',
      '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
      '| *(none yet)* | — | — | — | — | — | — | — | — | — | — |',
      '',
      '## Notes',
    ].join('\n'), 'utf8');

    const fixedDate = new Date('2026-12-08T16:40:00.000Z');
    assert.equal(formatIsoFolderStamp(fixedDate), '2026-12-08T16-40-00Z');

    const exp = await createExperimentDir({ rootDir: root, slug: 'Smoke Test!', timestamp: fixedDate });
    assert.equal(exp.id, '2026-12-08T16-40-00Z--smoke-test');

    const sampleDoc = {
      format: 'contextarium-workspace',
      version: 1,
      compositions: [
        {
          id: 'scrollback',
          title: 'Lost in Scrollback',
          x: 0, y: 0, width: 420, height: 280, scale: 1, opacity: 1, z: 1, parent: null,
          html: '<div class="ct-plate"><h2>Lost in Scrollback</h2><p>Chat messages disappear upward.</p></div>',
          css: '.ct-plate { padding: 16px; }',
          js: '',
        },
        {
          id: 'spatial',
          title: 'Persistent Canvas',
          x: 520, y: 0, width: 440, height: 280, scale: 1.25, opacity: 1, z: 2, parent: null,
          html: '<div class="ct-plate"><h2>Persistent Canvas</h2><svg viewBox="0 0 100 40"><rect width="100" height="40" rx="6" fill="currentColor" opacity="0.15"/></svg></div>',
          css: '.ct-plate { padding: 16px; }',
          js: '',
        },
      ],
      beats: [
        { id: 'scrollback', caption: 'Linear chat buries mental models' },
        { id: 'spatial', caption: 'Spatial canvas keeps understanding in sight' },
      ],
      links: [{ from: 'scrollback', to: 'spatial', label: 'Evolves in place' }],
    };

    const payloadStats = analyzeWorkspacePayload(sampleDoc);
    assert.equal(payloadStats.panelCount, 2);
    assert.equal(payloadStats.usesPlates, true);
    assert.equal(payloadStats.usesSvg, true);
    assert.equal(payloadStats.minScale, 1);
    assert.equal(payloadStats.maxScale, 1.25);

    const verified = await verifyWorkspaceArtifacts({
      workspaceDoc: sampleDoc,
      outDir: join(exp.workloadsDir, 'elevator-pitch'),
      variantId: 'baseline',
      workload: getWorkload('elevator-pitch'),
      skipBrowser: true,
    });
    assert.equal(verified.hygiene.passed, true);
    assert.ok(existsSync(verified.artifacts.playableHtml));
    assert.ok(existsSync(verified.artifacts.workspaceJson));

    const summary = buildExperimentSummary({
      id: exp.id,
      rung: 'Rung 0',
      slug: 'smoke-test',
      surface: 'antigravity',
      hypothesis: 'Verify Rung 0 harness captures artifacts and metrics cleanly.',
      workloads: [{
        id: 'elevator-pitch',
        title: 'Contextarium Elevator Pitch (Multi-Panel)',
        check: getWorkload('elevator-pitch').check,
        variants: [{
          id: 'baseline',
          label: 'Smoke Baseline',
          orchestration: {
            pattern: 'monolith',
            agentCount: 1,
            models: ['gemini-4-neon-high'],
            totals: { input: 1200, cacheRead: 400, output: 500 },
            agents: [{
              id: 'a1', role: 'coordinator', resolvedModel: 'gemini-4-neon-high',
              activeMs: 4200, tokens: { input: 1200, cacheRead: 400, output: 500 }, toolCalls: [{ name: 'mcp:commit_workspace' }],
            }],
          },
          timing: { chatBlockedMs: 4200, firstRenderedMs: 4500, finalRenderedMs: 4500 },
          payload: verified.payload,
          hygiene: verified.hygiene,
          artifacts: verified.artifacts,
        }],
      }],
    });

    const html = renderReviewHtml(summary, { experimentDir: exp.dir });
    assert.ok(html.includes('Smoke Baseline'));
    assert.ok(html.includes('gemini-4-neon-high'));
    assert.ok(html.includes('HYGIENE PASS'));

    const finalized = await finalizeExperiment({ experimentDir: exp.dir, summary, logPath });
    assert.equal(finalized.logUpdated, true);
    assert.ok(existsSync(finalized.reviewPath));
    assert.ok(existsSync(finalized.summaryPath));

    // Idempotent second finalize should not duplicate the row.
    await finalizeExperiment({ experimentDir: exp.dir, summary, logPath });
    const updatedLog = await readFile(logPath, 'utf8');
    assert.equal(updatedLog.includes('*(none yet)*'), false);
    assert.equal(updatedLog.split(exp.id).length - 1, 2); // link text + href in one single row
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
