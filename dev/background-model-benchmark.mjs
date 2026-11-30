import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { benchmarkMatrix, candidates, eligibleProfiles, summarizeTiming, workloads } from './background-model-plan.mjs';
import { openBenchmarkBrowser, poll, testSimulation } from './benchmark-browser.mjs';

const { values } = parseArgs({ options: {
  preflight: { type: 'boolean' }, live: { type: 'boolean' }, budget: { type: 'string' },
  sdk: { type: 'string' }, cli: { type: 'string' }, out: { type: 'string' },
} });
if (values.preflight && values.live) throw new Error('Choose --preflight or --live');
const maxCases = (candidates.length + 1) * workloads.length;
if (!values.live && !values.preflight) {
  console.log(JSON.stringify({ maxWorkflows: maxCases, foregroundPrompts: 0, profiles: ['inherited', ...candidates], workloads }, null, 2));
  process.exit(0);
}
const budget = Number(values.budget);
if (values.live && (!Number.isSafeInteger(budget) || budget < 1 || budget > maxCases)) {
  throw new Error('Supply an explicitly approved --budget from 1 to ' + maxCases);
}

const checkout = fileURLToPath(new URL('../', import.meta.url));
const sdkPath = values.sdk ?? (process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs/GitHub Copilot/copilot-sdk/index.js'));
const cliPath = values.cli ?? (process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'GitHubCopilotCLI/copilot.exe'));
if (!sdkPath || !cliPath) throw new Error('Supply --sdk <index.js> and --cli <copilot binary>');
const output = resolve(checkout, values.out ?? 'test-results/background-model-' + new Date().toISOString().replaceAll(':', '-'));
const workingDirectory = values.live ? join(output, 'empty-workspace') : tmpdir();
if (values.live) await mkdir(workingDirectory, { recursive: true });
const { CopilotClient, RuntimeConnection } = await import(pathToFileURL(resolve(sdkPath)).href);
const client = new CopilotClient({ mode: 'coding-agent', runtime: RuntimeConnection.forSpawnedStdio({ path: resolve(cliPath) }) });
const createSession = () => client.createSession({
  workingDirectory, plugins: { directories: [checkout] }, extensions: { enabled: true, sdkPath: dirname(resolve(sdkPath)) },
  canvases: { requestRenderer: true }, state: { disableEmbeddings: true, infiniteSessions: { enabled: false } },
});
const canvasId = 'contextarium-experiment';
const writeJson = (name, document) => writeFile(join(output, name), JSON.stringify(document, null, 2) + '\n');
const foreground = async session => {
  const current = await session.rpc.model.getCurrent();
  return { modelId: current.model ?? current.modelId ?? null, autoTier: current.autoTier ?? null,
    fusionTier: current.fusionTier ?? null, reasoningEffort: current.reasoningEffort ?? null, contextTier: current.contextTier ?? null };
};

async function openCanvas(session) {
  await poll(async () => (await session.rpc.canvas.list()).canvases.some(canvas => (canvas.id ?? canvas.canvasId) === canvasId),
    'local Contextarium extension and Canvas registration');
  const instanceId = randomUUID();
  const opened = await session.rpc.canvas.open({ instanceId, canvasId });
  const url = new URL(opened.url);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw new Error('Expected the Contextarium loopback renderer');
  return { instanceId, url: url.href };
}

let browser;
try {
  const probe = await createSession();
  const { list, modelPriceCategories, providers } = await probe.rpc.model.list({});
  const profiles = eligibleProfiles(list);
  const auth = await client.getAuthStatus();
  const { extensions } = await probe.rpc.extensions.list();
  const metadata = {
    authenticated: auth.isAuthenticated, authType: auth.authType ?? null, providerCount: providers?.length ?? 0,
    selectableModels: list.map(model => model.id), profiles,
    recognizedCandidates: (modelPriceCategories ?? []).filter(model => candidates.some(candidate => candidate.id === model.id || candidate.match?.test(model.id))),
    extensionStatus: extensions.find(extension => extension.id === 'plugin:contextarium:contextarium')?.status ?? null,
  };
  console.log(JSON.stringify(metadata, null, 2));
  const initialForeground = await foreground(probe);
  if (values.live) {
    const matrix = benchmarkMatrix(profiles);
    if (!auth.isAuthenticated || profiles.length < 2) throw new Error('A signed-in session with at least one selectable explicit candidate is required');
    if (matrix.length > budget) throw new Error(`The eligible matrix requires ${matrix.length} launches, above the approved budget of ${budget}`);
    await openCanvas(probe);
    await probe.disconnect();
    const defaultBrowser = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : null;
    browser = await openBenchmarkBrowser(process.env.CONTEXTARIUM_BROWSER || defaultBrowser);
    const rows = [];
    const substituted = new Set();
    let launches = 0;
    for (const { profile, workload } of matrix) {
      if (substituted.has(profile.id)) {
        rows.push({ profile: profile.id, workload: workload.id, skipped: 'A previous run resolved to a different model' });
        continue;
      }
      const session = await createSession();
      let launched = false;
      const artifact = `${workload.id}--${randomUUID().slice(0, 8)}`;
      let record = { profile: profile.id, workload: workload.id, artifact, review: workload.check };
      try {
        const before = await foreground(session);
        if (JSON.stringify(before) !== JSON.stringify(initialForeground)) throw new Error('The foreground model differs from the preflight session');
        const { instanceId, url } = await openCanvas(session);
        const invoke = (actionName, input = {}) => session.rpc.canvas.action.invoke({ instanceId, actionName, input });
        await invoke('set_background_model', profile.settings);
        browser.errors.length = 0;
        await browser.resize(1280, 800);
        await browser.navigate(url);
        const start = await invoke('inspect_workspace');
        if (start.workspace?.generation !== 0 || start.workspace.revision || start.workspace.compositions.length || start.presentation) {
          throw new Error('Expected a fresh empty workspace with an identical presentation input');
        }
        if (JSON.stringify(start.backgroundAgent) !== JSON.stringify(Object.fromEntries(Object.entries(profile.settings).filter(([, value]) => value != null)))) {
          throw new Error('The Canvas did not confirm the requested background configuration');
        }
        if (launches >= budget) throw new Error('The approved workflow budget is exhausted');
        launches++;
        launched = true;
        const accepted = await invoke('request_visualization', { intent: workload.intent });
        if (accepted.status !== 'queued') throw new Error('The composition request was not queued');
        let snapshot = await poll(async () => {
          const value = await invoke('inspect_workspace');
          return value.lastWorkflow?.timing?.publicationStatus && value;
        }, 'workflow and workspace publication', 345_000, 150);
        snapshot = await poll(async () => {
          const value = await invoke('inspect_workspace');
          return (value.lastWorkflow?.agentDetails || value.lastWorkflow?.detailError || !value.lastWorkflow?.runId) && value;
        }, 'workflow timing, usage and model detail', 5000, 100).catch(() => snapshot);
        const run = snapshot.lastWorkflow;
        if (run.agentDetails?.some(agent => agent.modelMatch === false)) substituted.add(profile.id);
        const foregroundAfter = await foreground(session);
        record = {
          ...record, run, foregroundBefore: before, foregroundAfter,
          foregroundUnchanged: JSON.stringify(before) === JSON.stringify(foregroundAfter),
          firstUsefulVisualMs: null, metrics: summarizeTiming(run, null),
        };
        if (run.timing.publicationStatus === 'committed') {
          const paintedAt = await poll(() => browser.evaluate('window.benchmarkPaintedAt'), 'first rendered composition').catch(() => null);
          record.metrics = summarizeTiming(run, paintedAt);
          const response = await fetch(new URL('export', url));
          if (!response.ok) throw new Error('Workspace export returned ' + response.status);
          await writeJson(artifact + '.workspace.json', await response.json());
          await browser.screenshot(join(output, artifact + '.wide.png'));
          await browser.resize(430, 660);
          await delay(120);
          await browser.screenshot(join(output, artifact + '.narrow.png'));
          if (workload.id === 'buffer-simulation') record.functionality = await testSimulation(browser);
        }
        record.rendererErrors = [...browser.errors];
        rows.push(record);
      } catch (error) {
        rows.push({ ...record, launched, error: error.message });
        if (!launched) throw error;
      } finally {
        await writeJson('results.json', { metadata, budget, launches, rows });
        await session.disconnect().catch(() => {});
      }
    }
  } else {
    await probe.disconnect();
  }
} finally {
  try { await browser?.close(); }
  finally { await client.stop(); }
}
