import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { openCdpWebSocket } from '../runtime/cdp-ws.mjs';

export async function poll(check, description, timeout = 10_000, interval = 50) {
  for (const end = Date.now() + timeout; Date.now() < end;) {
    const result = await check();
    if (result) return result;
    await delay(interval);
  }
  throw new Error('Timed out: ' + description);
}

export async function openBenchmarkBrowser(browserPath) {
  if (!browserPath) throw new Error('Set CONTEXTARIUM_BROWSER to Edge or Chromium');
  const profile = await mkdtemp(join(tmpdir(), 'contextarium-benchmark-browser-'));
  const ciLinuxFlags = process.platform === 'linux' && process.env.CI === 'true'
    ? ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    : [];
  const browser = spawn(browserPath, ['--headless=new', '--disable-background-networking', '--no-first-run',
    '--no-proxy-server', ...ciLinuxFlags, '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
    { windowsHide: true, stdio: 'ignore' });
  const errors = [];
  let failure;
  browser.on('error', error => { failure = error; });
  let socket;
  const close = async () => {
    socket?.close();
    browser.kill();
    if (browser.pid && browser.exitCode === null) await Promise.race([once(browser, 'exit'), delay(2000)]);
    await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 });
  };
  try {
    const address = await poll(async () => {
      if (failure) throw failure;
      try {
        const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0].trim();
        const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        return pages.find(page => page.type === 'page')?.webSocketDebuggerUrl;
      } catch { return false; }
    }, 'Chromium page', process.env.CI === 'true' ? 45_000 : 10_000);
    socket = await openCdpWebSocket(address);
    const pending = new Map();
    let sequence = 0;
    socket.addEventListener('message', ({ data }) => {
      const event = JSON.parse(data);
      if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text);
      const callback = pending.get(event.id);
      if (!callback) return;
      pending.delete(event.id);
      if (event.error) callback.reject(new Error(event.error.message));
      else callback.resolve(event.result);
    });
    socket.addEventListener('close', () => {
      for (const { reject } of pending.values()) reject(new Error('The benchmark browser closed'));
      pending.clear();
    });
    const rpc = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const reply = await rpc('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
      return reply.result.value;
    };
    await rpc('Runtime.enable');
    await rpc('Network.enable');
    return {
      errors, close, evaluate,
      resize: (width, height) => rpc('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),
      async navigate(url, { blockPresentation = true } = {}) {
        // Keep the workspace/authoring input identical across otherwise isolated renderer instances.
        if (blockPresentation) await rpc('Network.setBlockedURLs', { urls: [new URL('presentation', url).href] });
        await rpc('Page.navigate', { url });
        await poll(() => evaluate("Boolean(document.querySelector('#empty:not([hidden])'))"), 'empty Contextarium canvas');
        await evaluate(`{
          window.benchmarkPaintedAt = null;
          const world = document.querySelector('#world');
          const visible = () => [...world.children].some(node => Number(node.style.opacity) > 0 && node.getBoundingClientRect().width > 0);
          const observer = new MutationObserver(() => {
            if (!visible()) return;
            observer.disconnect();
            requestAnimationFrame(() => requestAnimationFrame(() => { window.benchmarkPaintedAt = Date.now(); }));
          });
          observer.observe(world, { childList: true, subtree: true, attributes: true });
        }`);
      },
      async screenshot(path) {
        await evaluate('document.fonts.ready.then(() => new Promise(requestAnimationFrame))');
        const { data } = await rpc('Page.captureScreenshot', { format: 'png' });
        await writeFile(path, Buffer.from(data, 'base64'));
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function testSimulation(browser) {
  return browser.evaluate(String.raw`(async () => {
    const world = document.querySelector('#world');
    const byName = (selector, name) => [...world.querySelectorAll(selector)].find(control => {
      const labelledBy = control.getAttribute('aria-labelledby')?.split(/\s+/).map(id => document.getElementById(id)?.textContent).join(' ');
      const labels = [...(control.labels || [])].map(label => label.textContent).join(' ');
      return (labelledBy || control.getAttribute('aria-label') || labels || control.textContent).trim().toLowerCase() === name;
    });
    const step = byName('button', 'step');
    const reset = byName('button', 'reset');
    const arrivals = byName('input[type=number], input[type=range]', 'arrivals');
    const backlog = byName('output', 'backlog');
    const svg = world.querySelector('svg');
    if (!step || !reset || !arrivals || !backlog || !svg) return { passed: false, reason: 'Missing a required named control or SVG' };
    const svgState = () => [svg.outerHTML, ...[svg, ...svg.querySelectorAll('*')].map(node => {
      const style = getComputedStyle(node);
      return [style.fill, style.stroke, style.transform, style.opacity, style.width, style.height].join(',');
    })].join('\n');
    const initialSvg = svgState();
    const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const samples = [Number(backlog.value)];
    const initialArrivals = Number(arrivals.value);
    step.click(); await settle(); samples.push(Number(backlog.value));
    const svgChanged = svgState() !== initialSvg;
    step.click(); await settle(); samples.push(Number(backlog.value));
    reset.click(); await settle(); samples.push(Number(backlog.value));
    const resetArrivals = Number(arrivals.value);
    arrivals.value = '2'; arrivals.dispatchEvent(new Event('input', { bubbles: true }));
    arrivals.dispatchEvent(new Event('change', { bubbles: true }));
    step.click(); await settle(); samples.push(Number(backlog.value));
    return { passed: samples.join(',') === '0,3,6,0,0' && initialArrivals === 8 && resetArrivals === 8 && svgChanged,
      samples, initialArrivals, resetArrivals, svgChanged };
  })()`);
}
