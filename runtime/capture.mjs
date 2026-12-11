import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { openCdpWebSocket } from './cdp-ws.mjs';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const browserCandidates = {
  win32: [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ],
  darwin: [
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ],
  linux: [
    '/usr/bin/microsoft-edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ],
};

export function findBrowserExecutable(override = null) {
  if (override) return existsSync(override) ? override : null;
  if (process.env.CONTEXTARIUM_BROWSER) {
    return existsSync(process.env.CONTEXTARIUM_BROWSER) ? process.env.CONTEXTARIUM_BROWSER : null;
  }
  const candidates = browserCandidates[process.platform] ?? browserCandidates.linux;
  return candidates.find(candidate => existsSync(candidate)) ?? null;
}

async function pollUntil(check, description, timeoutMs = 12_000, intervalMs = 45) {
  for (const deadline = Date.now() + timeoutMs; Date.now() < deadline;) {
    const value = await check();
    if (value) return value;
    await delay(intervalMs);
  }
  throw new Error('Timed out waiting for ' + description);
}

export async function captureCanvasView({
  url = '',
  targetId = null,
  expectedCount = 0,
  width = 960,
  height = 600,
  format = 'png',
  quality = 85,
  browserPath = null,
  timeoutMs = 15_000,
} = {}) {
  const executable = findBrowserExecutable(browserPath);
  if (!executable) {
    throw new Error('No Chromium or Edge binary found for capture_canvas. Set CONTEXTARIUM_BROWSER to a browser path.');
  }
  const boundedWidth = Math.max(320, Math.min(1280, Math.round(Number(width) || 960)));
  const boundedHeight = Math.max(320, Math.min(900, Math.round(Number(height) || 600)));
  const imageFormat = format === 'jpeg' ? 'jpeg' : 'png';
  const profile = await mkdtemp(join(tmpdir(), 'contextarium-capture-'));
  const ciLinuxFlags = process.platform === 'linux' && process.env.CI === 'true'
    ? ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    : [];
  const browser = spawn(executable, [
    '--headless=new', '--disable-background-networking', '--no-first-run',
    '--no-proxy-server', ...ciLinuxFlags, '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });

  const consoleErrors = [];
  let spawnError = null;
  browser.on('error', err => { spawnError = err; });
  let socket;

  try {
    const startupTimeout = process.env.CI === 'true' ? Math.max(timeoutMs, 25_000) : Math.min(timeoutMs, 10_000);
    const wsUrl = await pollUntil(async () => {
      if (spawnError) throw spawnError;
      try {
        const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0].trim();
        const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        return pages.find(page => page.type === 'page')?.webSocketDebuggerUrl;
      } catch { return false; }
    }, 'headless browser debug target', startupTimeout);

    socket = await openCdpWebSocket(wsUrl);
    const pending = new Map();
    let seq = 0;
    socket.addEventListener('message', ({ data }) => {
      const event = JSON.parse(data);
      if (event.method === 'Runtime.exceptionThrown') {
        const msg = event.params.exceptionDetails?.exception?.description ?? event.params.exceptionDetails?.text ?? 'Runtime exception';
        consoleErrors.push(String(msg).slice(0, 240));
      }
      const cb = pending.get(event.id);
      if (!cb) return;
      pending.delete(event.id);
      if (event.error) cb.reject(new Error(event.error.message));
      else cb.resolve(event.result);
    });
    socket.addEventListener('close', () => {
      for (const { reject } of pending.values()) reject(new Error('Capture browser closed'));
      pending.clear();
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
    await rpc('Network.enable');
    // Keep temporary capture views read-only and isolated from the user's live workspace and presentation state.
    await rpc('Network.setBlockedURLs', {
      urls: ['presentation', 'import', 'load-example', 'remove', 'demo'].map(route => new URL(route, url).href),
    });
    await rpc('Emulation.setDeviceMetricsOverride', {
      width: boundedWidth, height: boundedHeight, deviceScaleFactor: 1, mobile: false,
    });
    await rpc('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await rpc('Page.navigate', { url });

    const safeExpectedCount = Math.max(0, Math.floor(Number(expectedCount) || 0));
    if (safeExpectedCount > 0) {
      await pollUntil(
        () => evaluate(`document.querySelectorAll('#world .composition').length >= ${safeExpectedCount}`),
        'workspace compositions to mount',
        timeoutMs,
      );
    } else {
      await pollUntil(
        () => evaluate("Boolean(document.querySelector('#empty:not([hidden])') || document.querySelector('#world .composition'))"),
        'canvas initial render',
        timeoutMs,
      );
    }

    if (targetId) {
      const focused = await evaluate(`(() => {
        const target = ${JSON.stringify(targetId)};
        const jump = document.querySelector('#jump');
        if (!document.getElementById('surface-' + target)) return false;
        jump.value = target;
        jump.dispatchEvent(new Event('change'));
        return true;
      })()`);
      if (!focused) throw new Error('Composition not mounted in capture view: ' + targetId);
    }

    await evaluate('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))');

    const { data: dataBase64 } = await rpc('Page.captureScreenshot', {
      format: imageFormat,
      ...(imageFormat === 'jpeg' ? { quality } : {}),
    });

    const bytes = Buffer.from(dataBase64, 'base64').length;
    return {
      format: imageFormat,
      mimeType: imageFormat === 'jpeg' ? 'image/jpeg' : 'image/png',
      width: boundedWidth,
      height: boundedHeight,
      targetId: targetId ?? null,
      bytes,
      dataBase64,
      consoleErrors,
    };
  } finally {
    socket?.close();
    browser.kill();
    if (browser.pid && browser.exitCode === null) await Promise.race([once(browser, 'exit'), delay(2000)]);
    await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }).catch(() => {});
  }
}
