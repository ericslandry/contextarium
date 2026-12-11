#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { openCdpWebSocket } from '../runtime/cdp-ws.mjs';
import { findBrowserExecutable } from '../runtime/capture.mjs';
import { collectRuntimeMetrics, startWorkspaceServer } from '../runtime/server.mjs';
import { Workspace } from '../runtime/workspace.mjs';

function makePanels(count = 30) {
  const panels = [];
  for (let i = 0; i < count; i++) {
    const col = i % 6;
    const row = Math.floor(i / 6);
    panels.push({
      id: `panel-${i}`,
      title: `Component ${i + 1}`,
      x: col * 380,
      y: row * 280,
      width: 320,
      height: 220,
      scale: 1,
      opacity: 1,
      z: 0,
      parent: null,
      html: `<section class="ct-panel"><h3>Component ${i + 1}</h3><p>Metric sample ${i * 7}</p></section>`,
      css: '.ct-panel { padding: 14px; }',
      js: '',
    });
  }
  return panels;
}

async function measureBrowserPage(url) {
  const browserPath = findBrowserExecutable();
  if (!browserPath) return { skipped: true, reason: 'No Chromium/Edge binary found' };
  const profile = await mkdtemp(join(tmpdir(), 'contextarium-res-'));
  const ciLinuxFlags = process.platform === 'linux' && process.env.CI === 'true'
    ? ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    : [];
  const browser = spawn(browserPath, [
    '--headless=new', '--disable-background-networking', '--no-first-run',
    '--no-proxy-server', ...ciLinuxFlags, '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let socket;
  try {
    let wsUrl = null;
    for (let i = 0; i < 120 && !wsUrl; i++) {
      try {
        const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0].trim();
        const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        wsUrl = pages.find(p => p.type === 'page')?.webSocketDebuggerUrl ?? null;
      } catch {}
      if (!wsUrl) await delay(50);
    }
    if (!wsUrl) return { skipped: true, reason: 'CDP debug target timed out' };
    socket = await openCdpWebSocket(wsUrl);
    const pending = new Map();
    let seq = 0;
    socket.addEventListener('message', ({ data }) => {
      const ev = JSON.parse(data);
      const cb = pending.get(ev.id);
      if (!cb) return;
      pending.delete(ev.id);
      if (ev.error) cb.reject(new Error(ev.error.message));
      else cb.resolve(ev.result);
    });
    const rpc = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    await rpc('Performance.enable');
    await rpc('Page.enable');
    await rpc('Page.navigate', { url });
    for (let i = 0; i < 80; i++) {
      const res = await rpc('Runtime.evaluate', {
        expression: 'document.querySelectorAll("#world .composition").length',
        returnByValue: true,
      });
      if (res.result?.value >= 30) break;
      await delay(50);
    }
    const { metrics } = await rpc('Performance.getMetrics');
    const byName = Object.fromEntries(metrics.map(m => [m.name, m.value]));
    return {
      skipped: false,
      jsHeapUsedMb: Math.round(((byName.JSHeapUsedSize ?? 0) / 1048576) * 10) / 10,
      jsHeapTotalMb: Math.round(((byName.JSHeapTotalSize ?? 0) / 1048576) * 10) / 10,
      nodes: byName.Nodes ?? null,
      layoutCount: byName.LayoutCount ?? null,
    };
  } finally {
    socket?.close();
    browser.kill();
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 }).catch(() => {});
  }
}

export async function runResourceMeasurement() {
  const workspace = new Workspace('resource-check');
  const server = await startWorkspaceServer({
    workspace,
    activity: () => ({ text: 'Ready', kind: 'idle' }),
  });
  try {
    const idleNode = collectRuntimeMetrics({ server });
    workspace.import({ format: 'contextarium-workspace', version: 1, compositions: makePanels(30) }, workspace.ticket());
    const url = server.open('res-view');
    const browserMetrics = await measureBrowserPage(url);
    const activeNode = collectRuntimeMetrics({ server });
    return {
      idleNode,
      activeNode,
      browser30Panels: browserMetrics,
    };
  } finally {
    server.close();
    workspace.close();
  }
}

if (process.argv[1]?.endsWith('measure-resources.mjs')) {
  const report = await runResourceMeasurement();
  console.log(JSON.stringify(report, null, 2));
}
