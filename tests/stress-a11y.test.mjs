import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { openCdpWebSocket } from '../runtime/cdp-ws.mjs';
import { Coordinator } from '../runtime/coordinator.mjs';
import { startWorkspaceServer } from '../runtime/server.mjs';
import { Workspace } from '../runtime/workspace.mjs';

const defaultEdge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browserPath = process.env.CONTEXTARIUM_BROWSER || (process.platform === 'win32' ? defaultEdge : undefined);

async function eventually(check, description, timeout = 9_000) {
  for (const end = Date.now() + timeout; Date.now() < end;) {
    const result = await check();
    if (result) return result;
    await wait(40);
  }
  throw new Error('Timed out: ' + description);
}

function buildLargeScene(count = 30) {
  const compositions = [];
  const links = [];
  const beats = [{ id: null, caption: 'Overview of the 30-panel workspace.' }];
  for (let i = 0; i < count; i++) {
    const col = i % 6;
    const row = Math.floor(i / 6);
    const id = 'node-' + i;
    const nested = i % 5 === 4;
    const target = 'node-' + ((i + 1) % count);
    compositions.push({
      id,
      title: `Module ${i + 1}`,
      x: col * 420 + (nested ? 40 : 0),
      y: row * 280 + (nested ? 30 : 0),
      width: 360,
      height: 210,
      scale: nested ? 0.32 : 1,
      opacity: 1,
      z: i === 0 ? -5 : i === count - 1 ? 5 : 0,
      parent: i === 0 ? null : 'node-0',
      html: `<section class="${nested ? 'ct-stage' : 'ct-callout'}">` +
        `<span class="ct-eyebrow">${nested ? 'DETAIL' : 'MODULE'} ${i + 1}</span>` +
        `<h2 class="ct-lod-far">M${i + 1}</h2>` +
        `<div class="ct-lod-detail"><h2>Module ${i + 1}</h2><p>Independent composition ${i + 1} with live cleanup.</p>` +
        `<button class="ct-pill" type="button" data-focus="${target}">Jump to ${target}</button></div></section>`,
      css: 'h2 { margin: 6px 0; font-size: 24px; } p { margin: 0 0 10px; font-size: 14px; }',
      js: `window.mountedIds = (window.mountedIds || 0) + 1; lifecycle.onCleanup(() => { window.cleanedIds = (window.cleanedIds || 0) + 1; });`,
    });
    if (i > 0) links.push({ from: 'node-' + (i - 1), to: id, label: `edge ${i}` });
    if (i < 7) beats.push({ id, caption: `Inspecting module ${i + 1} of ${count}.` });
  }
  return { format: 'contextarium-workspace', version: 1, compositions, links, beats };
}

test('stress: 50 rapid revisions, burst cancellation, and SSE reconnect maintain authoritative parity', async () => {
  const workspace = new Workspace('stress-authority', { format: 'contextarium-workspace', version: 1, compositions: [] });
  let activity = { text: 'Ready', kind: 'idle' };
  const server = await startWorkspaceServer({
    workspace, activity: () => activity, onImport: () => {}, onPresentation: () => {},
  });
  const viewUrl = server.open('stress-view');
  try {
    // Commit 50 rapid sequential revisions.
    for (let rev = 0; rev < 50; rev++) {
      const id = 'item-' + (rev % 25);
      const res = workspace.commit(workspace.ticket(), {
        upsert: [{ id, title: 'Item ' + rev, x: (rev % 5) * 300, y: Math.floor(rev / 5) * 200, width: 240, height: 140, html: `<p>v${rev}</p>` }],
        remove: [],
        focusId: id,
      }, { follow: false, rendererId: 'stress-view', epoch: 0 });
      assert.equal(res.status, 'committed');
    }
    assert.equal(workspace.snapshot().revision, 50);
    assert.equal(workspace.export().compositions.length, 25);

    // Connect an SSE client after the burst and verify it immediately receives the coherent snapshot.
    const stream = await fetch(viewUrl + 'events');
    const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
    const chunk = (await reader.read()).value;
    const firstEvent = JSON.parse(chunk.split('\n\n')[0].slice(6));
    assert.equal(firstEvent.type, 'snapshot');
    assert.equal(firstEvent.snapshot.revision, 50);
    assert.equal(firstEvent.snapshot.compositions.length, 25);
    await reader.cancel();

    // Burst 15 rapid explicit requests into Coordinator and verify only the final intent commits.
    let started = 0;
    let aborted = 0;
    const coordinator = new Coordinator({
      workspace, delay: 5, presentation: () => ({ follow: false }),
      compose: async (input, signal) => {
        started++;
        signal.addEventListener('abort', () => { aborted++; }, { once: true });
        await wait(25);
        return {
          upsert: [{ id: 'winner', title: input.request.intent, x: 0, y: 0, width: 300, height: 160, html: '<p>done</p>' }],
          remove: [], focusId: 'winner',
        };
      },
    });
    for (let i = 1; i <= 15; i++) {
      coordinator.request('Burst intent ' + i);
      if (i % 5 === 0) await wait(5);
    }
    await eventually(() => workspace.export().compositions.some(c => c.id === 'winner' && c.title === 'Burst intent 15'), 'final burst intent wins');
    assert.ok(started <= 4, 'coalescing prevented stampede: started=' + started);
    assert.ok(aborted >= started - 1);
    coordinator.close();
  } finally {
    server.close();
    workspace.close();
  }
});

test('stress & a11y: 30-panel workspace performs cleanly in narrow 360px sidebar with full keyboard and ARIA accessibility',
  { timeout: 45_000, skip: browserPath ? false : 'Set CONTEXTARIUM_BROWSER to a Chromium or Edge binary' },
  async () => {
    const scene = buildLargeScene(30);
    const workspace = new Workspace('stress-browser', scene);
    const server = await startWorkspaceServer({
      workspace, activity: () => ({ text: '', kind: 'idle' }), onImport: () => {}, onPresentation: () => {},
    });
    const url = server.open('view');
    const dir = await mkdtemp(join(tmpdir(), 'contextarium-stress-'));
    const ciLinuxFlags = process.platform === 'linux' && process.env.CI === 'true'
      ? ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
      : [];
    const browser = spawn(browserPath, ['--headless=new', '--disable-background-networking', '--no-first-run',
      '--no-proxy-server', ...ciLinuxFlags, '--remote-debugging-port=0', '--user-data-dir=' + dir, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
    const errors = [];
    browser.on('error', error => errors.push(error));
    let socket;
    try {
      const target = await eventually(async () => {
        if (errors.length) throw errors[0];
        try {
          const port = (await readFile(join(dir, 'DevToolsActivePort'), 'utf8')).split('\n')[0].trim();
          return (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(page => page.type === 'page');
        } catch { return false; }
      }, 'Chromium debug target', process.env.CI === 'true' ? 25_000 : 9_000);
      socket = await openCdpWebSocket(target.webSocketDebuggerUrl);
      const pending = new Map();
      let seq = 0;
      socket.addEventListener('message', ({ data }) => {
        const event = JSON.parse(data);
        if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.text);
        const reply = pending.get(event.id);
        if (reply) {
          pending.delete(event.id);
          if (event.error) reply.reject(new Error(event.error.message));
          else reply.resolve(event.result);
        }
      });
      const rpc = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
      const evaluate = async expression => {
        const reply = await rpc('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
        return reply.result.value;
      };

      await rpc('Runtime.enable');
      await rpc('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
      await rpc('Page.navigate', { url });
      await eventually(() => evaluate("document.querySelectorAll('.composition').length === 30"), 'all 30 compositions mounted');
      await eventually(() => evaluate("document.querySelectorAll('#world-links .world-link').length === 29"), 'all 29 world links rendered');

      // Narrow 360px sidebar layout checks: single-row top bar and zero horizontal overflow.
      assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
      assert.equal(await evaluate("Math.abs(document.querySelector('#overview').getBoundingClientRect().top - document.querySelector('#menu summary').getBoundingClientRect().top) < 2"), true);
      assert.equal(await evaluate("Math.abs(document.querySelector('#overview').getBoundingClientRect().top - document.querySelector('#beat-next').getBoundingClientRect().top) < 2"), true);
      server.broadcastStatus({ text: 'Composing', kind: 'busy', detail: 'Very long topic name that should truncate cleanly in narrow sidebar' });
      await eventually(() => evaluate("document.querySelector('#viewport').classList.contains('is-busy')"), 'busy bar activates');
      assert.equal(await evaluate("document.querySelector('#activity').getBoundingClientRect().right <= innerWidth"), true);
      assert.equal(await evaluate("document.querySelector('#status').getBoundingClientRect().height < 28"), true);
      server.broadcastStatus({ text: '', kind: 'idle' });

      // Accessibility audit: every visible chrome/link interactive element must have an accessible name.
      const unnamed = await evaluate(`(() => {
        const els = [...document.querySelectorAll('#canvas-controls button, #canvas-controls select, #canvas-controls summary, #story button, .world-link [role="button"]')];
        return els.filter(el => !el.hidden && !(el.getAttribute('aria-label') || el.textContent.trim())).map(el => el.outerHTML);
      })()`);
      assert.deepEqual(unnamed, []);
      assert.equal(await evaluate("document.querySelector('#beat-caption').getAttribute('aria-live')"), 'polite');

      // Keyboard navigation audit: menu Escape focus restoration, ]/[ beat stepping, Enter on link dot, Escape to Overview.
      await evaluate("document.querySelector('#menu').open = true; document.querySelector('#export').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#menu').open"), false);
      assert.equal(await evaluate("document.activeElement === document.querySelector('#menu summary')"), true);

      await evaluate("document.querySelector('#viewport').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '2 / 8');
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'node-0');
      await evaluate("document.querySelector('#viewport').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '1 / 8');

      await evaluate("const dot = document.querySelector('.world-link[data-to=\"node-2\"] .world-link-dot[data-endpoint=\"from\"]'); dot.focus(); dot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'node-2');

      await evaluate("const portal = document.querySelector('#surface-node-2 [data-focus=\"node-3\"]'); portal.click()");
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'node-3');

      await evaluate("document.querySelector('#viewport').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#jump').value"), '');

      // Spatial quick jump via '/' filters panels, focuses selection on Enter, and Ctrl+K / Escape dismisses cleanly.
      await evaluate("document.querySelector('#viewport').focus(); window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#quick-jump').hidden"), false);
      await evaluate("const inp = document.querySelector('#quick-jump-input'); inp.value = 'node-14'; inp.dispatchEvent(new Event('input', { bubbles: true }));");
      assert.equal(await evaluate("document.querySelectorAll('#quick-jump-list .qj-item').length"), 1);
      await evaluate("document.querySelector('#quick-jump-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#quick-jump').hidden"), true);
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'node-14');
      assert.equal(await evaluate("document.querySelector('#follow').getAttribute('aria-pressed')"), 'false');
      await evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#quick-jump').hidden"), false);
      await evaluate("document.querySelector('#quick-jump-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#quick-jump').hidden"), true);

      // Live mutation churn on 30-panel scene: remove 5, add 5, verify exact cleanup count and link pruning.
      const removeIds = ['node-25', 'node-26', 'node-27', 'node-28', 'node-29'];
      const addItems = Array.from({ length: 5 }, (_, k) => ({
        id: 'fresh-' + k, title: 'Fresh ' + k, x: k * 400, y: 1500, width: 320, height: 180,
        html: `<p>Fresh ${k}</p>`, css: '', js: '',
      }));
      assert.equal(workspace.commit(workspace.ticket(), { upsert: addItems, remove: removeIds, focusId: null }).status, 'committed');
      await eventually(() => evaluate("document.querySelector('#surface-fresh-4') !== null"), 'live batch upsert applied');
      assert.equal(await evaluate('window.cleanedIds'), 5);
      assert.equal(await evaluate("document.querySelectorAll('#world-links .world-link').length"), 24);

      // Wait for leaving ghosts to clear before measuring steady-state 80-frame zoom performance.
      await eventually(() => evaluate("document.querySelectorAll('.composition.leaving').length === 0"), 'leaving compositions cleaned up');

      // 80-frame steady-state zoom benchmark on 30-panel workspace in narrow 360x640 sidebar (after 5-frame compositor warm-up).
      const metrics = await evaluate(`new Promise(resolve => {
        const intervals = [];
        let prev;
        let n = 0;
        function step(now) {
          if (n >= 5) {
            if (prev !== undefined) intervals.push(now - prev);
            prev = now;
          }
          document.querySelector('#viewport').dispatchEvent(new WheelEvent('wheel', {
            bubbles: true, cancelable: true, deltaY: n < 45 ? -64 : 64, clientX: innerWidth / 2, clientY: innerHeight / 2,
          }));
          if (++n < 85) requestAnimationFrame(step);
          else {
            const sorted = [...intervals].sort((a, b) => a - b);
            resolve({
              samples: intervals.length,
              p50: sorted[Math.floor(sorted.length * 0.5)],
              p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
              max: sorted[sorted.length - 1],
            });
          }
        }
        requestAnimationFrame(step);
      })`);
      console.log('30-panel narrow 360x640 zoom sample:', metrics);
      assert.equal(metrics.samples, 79);
      assert.ok(metrics.p50 < 25, '30-panel narrow zoom p50 stayed near 60fps: ' + metrics.p50 + 'ms');
      assert.ok(metrics.p95 < 120, '30-panel narrow zoom p95 stayed smooth: ' + metrics.p95 + 'ms');
      assert.deepEqual(errors, []);
    } finally {
      socket?.close();
      server.close();
      workspace.close();
      browser.kill();
      if (browser.exitCode === null) await Promise.race([once(browser, 'exit'), wait(2000)]);
      await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 }).catch(() => {});
    }
  });
