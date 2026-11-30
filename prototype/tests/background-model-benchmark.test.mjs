import assert from 'node:assert/strict';
import { test } from 'node:test';
import { benchmarkMatrix, eligibleProfiles, summarizeTiming, workloads } from '../../dev/background-model-plan.mjs';
import { openBenchmarkBrowser, poll, testSimulation } from '../../dev/benchmark-browser.mjs';
import { startWorkspaceServer } from '../runtime/server.mjs';
import { Workspace } from '../runtime/workspace.mjs';

test('background-model plan uses identical workloads, matches newest fast families, and defaults empty efforts to low', () => {
  const profiles = eligibleProfiles([
    { id: 'mai-code-2-flash', supportedReasoningEfforts: ['low', 'minimal'] },
    { id: 'claude-haiku-4.5', supportedReasoningEfforts: [] },
    { id: 'claude-haiku-5.5', supportedReasoningEfforts: [] },
    { id: 'gemini-3.8-flash' },
    { id: 'gemini-4-flash-lite' },
    { id: 'gemini-4-flash', supportedReasoningEfforts: ['medium', 'high'] },
    { id: 'other-model', supportedReasoningEfforts: ['low'] },
  ]);
  assert.deepEqual(profiles.map(profile => profile.settings), [
    { model: null },
    { model: 'mai-code-2-flash', reasoningEffort: 'minimal' },
    { model: 'claude-haiku-5.5', reasoningEffort: 'low' },
    { model: 'gemini-4-flash' },
  ]);
  const rows = benchmarkMatrix(profiles);
  assert.equal(rows.length, 12);
  for (const workload of workloads) assert.equal(rows.filter(row => row.workload === workload).length, 4);
  assert.equal(rows[4].profile.id, 'mai-code-2-flash');

  const timing = summarizeTiming({
    timing: { queuedAt: 100, composingAt: 104, publishedAt: 145 }, admissionMs: 7,
    hostTimes: { createdAt: 107, startedAt: 109, completedAt: 143 },
    agentDetails: [{ startedAt: 112, completedAt: 140, activeMs: 25 }], consumedNanoAiu: 0,
  }, 149);
  assert.deepEqual(timing, {
    coordinatorQueueMs: 4, admissionRpcMs: 7, hostWorkflowQueueMs: 2, setupAndAgentQueueMs: 3,
    agentActiveMs: 25, childWallMs: 28, workflowAfterChildMs: 3, workflowToPublicationMs: 2,
    publicationMs: 45, publicationToRenderMs: 4, firstRenderedMs: 49, outsideChildMs: 17, consumedNanoAiu: 0,
  });
  assert.equal(summarizeTiming(null, null).agentActiveMs, null);
});

const defaultBrowser = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : null;
const browserPath = process.env.CONTEXTARIUM_BROWSER || defaultBrowser;
test('benchmark capture records a paint and exercises trusted JavaScript with a deterministic composition',
  { skip: browserPath ? false : 'Set CONTEXTARIUM_BROWSER to Chromium', timeout: 30_000 }, async () => {
    const workspace = new Workspace('background-benchmark-fixture');
    let presentations = 0;
    const server = await startWorkspaceServer({ workspace, activity: () => ({ kind: 'idle', text: '' }),
      onImport() {}, onPresentation() { presentations++; } });
    let browser;
    try {
      browser = await openBenchmarkBrowser(browserPath);
      await browser.resize(430, 660);
      await browser.navigate(server.open('benchmark-fixture'));
      const start = Date.now();
      const composition = {
        id: 'benchmark-buffer', title: 'Buffer', x: 0, y: 0, width: 300, height: 240,
        html: '<label>Arrivals<input type="number" value="8" min="0" max="12"></label><output aria-label="Backlog">0</output>' +
          '<button>Step</button><button>Reset</button><svg viewBox="0 0 100 20"><rect width="0" height="20" /></svg>',
        js: `const [step, reset] = root.querySelectorAll('button');
          const arrivals = root.querySelector('input'); const backlog = root.querySelector('output');
          const set = value => { backlog.value = value; root.querySelector('rect').setAttribute('width', value * 5); };
          step.addEventListener('click', () => set(Math.max(0, Number(backlog.value) + Number(arrivals.value) - 5)), { signal: lifecycle.signal });
          reset.addEventListener('click', () => { arrivals.value = 8; set(0); }, { signal: lifecycle.signal });`,
      };
      assert.equal(workspace.commit(workspace.ticket(), { upsert: [composition], remove: [] }).status, 'committed');
      const painted = await poll(() => browser.evaluate('window.benchmarkPaintedAt'), 'deterministic canvas paint');
      assert.ok(painted >= start);
      assert.deepEqual(await testSimulation(browser), {
        passed: true, samples: [0, 3, 6, 0, 0], initialArrivals: 8, resetArrivals: 8, svgChanged: true,
      });
      assert.equal(presentations, 0);
      assert.deepEqual(browser.errors, []);
    } finally {
      server.close();
      workspace.close();
      await browser?.close();
    }
  });
