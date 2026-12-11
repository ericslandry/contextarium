
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { openCdpWebSocket } from '../runtime/cdp-ws.mjs';
import { openDemo } from '../runtime/demo.mjs';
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

test('browser renders both scenes, publishes without stealing the camera, and cleans up executable content',
  { timeout: 45_000, skip: browserPath ? false : 'Set CONTEXTARIUM_BROWSER to a Chromium or Edge binary' },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'contextarium-redesign-'));
    const demo = await openDemo();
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
      let sequence = 0;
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
        const id = ++sequence;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
      const evaluate = async expression => {
        const reply = await rpc('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
        return reply.result.value;
      };
      const present = selector => evaluate('Boolean(document.querySelector(' + JSON.stringify(selector) + '))');
      const transform = () => evaluate("document.querySelector('#world').style.transform");
      const textLine = selector => evaluate(`(() => {
        const text = document.querySelector(${JSON.stringify(selector)}).firstChild;
        const range = document.createRange();
        range.setStart(text, 0);
        range.setEnd(text, Math.min(14, text.length));
        const rect = range.getBoundingClientRect();
        return { x: rect.left + 1, y: (rect.top + rect.bottom) / 2, end: rect.right - 1 };
      })()`);
      const dragMouse = async ({ x, y, end }) => {
        await rpc('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, x, y });
        await rpc('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: (x + end) / 2, y });
        await rpc('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: end, y });
        await rpc('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, x: end, y });
      };
      const screenshot = async name => {
        if (!process.env.CONTEXTARIUM_SCREENSHOTS) return;
        const out = resolve(process.env.CONTEXTARIUM_SCREENSHOTS);
        await mkdir(out, { recursive: true });
        const png = await rpc('Page.captureScreenshot', { format: 'png' });
        await writeFile(join(out, name + '.png'), Buffer.from(png.data, 'base64'));
      };
      const resize = (width, height) => rpc('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await rpc('Runtime.enable');
      await resize(1, 1);
      await rpc('Page.navigate', { url: demo.url });
      await eventually(() => present('[data-step]'), 'shared-document simulation');
      await resize(1280, 800);
      await eventually(() => evaluate("document.querySelector('#world').style.transform.includes('scale')"), 'first overview draw');
      await eventually(() => evaluate("document.querySelector('.relay-board').getBoundingClientRect().width > 400"), 'fit after initially hidden viewport');
      assert.equal(await evaluate("document.querySelectorAll('iframe').length"), 0);
      assert.equal(await evaluate("getComputedStyle(document.querySelector('.relay-board')).backgroundColor"), 'rgba(0, 0, 0, 0)');
      assert.equal(await evaluate("document.querySelector('.relay-board').classList.contains('ct-plate')"), true);
      assert.equal(await evaluate("document.querySelector('.relay-board').dataset.plate"), 'PLATE 01 · EXECUTION LOOP');
      assert.notEqual(await evaluate("getComputedStyle(document.querySelector('.relay-board')).backgroundImage"), 'none');
      assert.equal(await evaluate("document.querySelectorAll('#world-links .world-link-pill').length"), 3);
      assert.equal(await evaluate("document.querySelector('#orbital-rings').getAttribute('aria-pressed')"), 'true');
      await evaluate("document.querySelector('#orbital-rings').click()");
      assert.equal(await evaluate("document.querySelector('#orbital-rings').getAttribute('aria-pressed')"), 'false');
      await evaluate("document.querySelector('#orbital-rings').click()");
      assert.equal(await evaluate("document.querySelector('#orbital-rings').getAttribute('aria-pressed')"), 'true');
      assert.equal(await evaluate("getComputedStyle(document.querySelector('.lab')).backgroundColor"), 'rgb(239, 231, 214)');
      assert.equal(await evaluate("document.querySelector('#surface-relay svg').ownerDocument === document"), true);
      assert.equal(await evaluate("document.querySelector('#viewport').getBoundingClientRect().bottom === innerHeight"), true);
      assert.equal(await evaluate("document.querySelector('#viewport').getBoundingClientRect().top === 0"), true);
      await eventually(() => evaluate("document.querySelector('#backdrop').width === innerWidth"), 'backdrop resized to viewport');
      assert.equal(await present('[aria-label="Zoom in"], [aria-label="Zoom out"], #breadcrumbs, .brand'), false);
      assert.equal(await evaluate("Math.abs(document.querySelector('#overview').getBoundingClientRect().top - document.querySelector('#menu summary').getBoundingClientRect().top) < 2"), true);
      assert.equal(await evaluate("document.querySelector('#story').hidden"), false);
      assert.equal(await evaluate("document.querySelector('#beat-controls').hidden"), false);
      assert.equal(await evaluate("Boolean(document.querySelector('#canvas-controls #beat-controls'))"), true);
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '1 / 6');
      assert.equal(await evaluate("document.querySelector('#beat-prev').disabled"), true);
      // Play from Overview starts at Beat 1 (does not skip Beat 0).
      await evaluate("document.querySelector('#beat-play').click()");
      assert.equal(await evaluate("document.querySelector('#beat-play').getAttribute('aria-pressed')"), 'true');
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '1 / 6');
      await evaluate("document.querySelector('#beat-play').click()");
      assert.equal(await evaluate("document.querySelector('#beat-play').getAttribute('aria-pressed')"), 'false');
      // Repeated Next clicks never shift top-bar Prev/Play/Next button positions, and Beat 2 visits Panel #1 ('relay').
      const navPos0 = await evaluate("['beat-prev','beat-play','beat-next'].map(id => document.getElementById(id).getBoundingClientRect().x)");
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '2 / 6');
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'relay');
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#surface-relay')).outlineStyle"), 'none');
      const navPos1 = await evaluate("['beat-prev','beat-play','beat-next'].map(id => document.getElementById(id).getBoundingClientRect().x)");
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '3 / 6');
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'sensor-detail');
      const navPos2 = await evaluate("['beat-prev','beat-play','beat-next'].map(id => document.getElementById(id).getBoundingClientRect().x)");
      for (let k = 0; k < 3; k++) {
        assert.ok(Math.abs(navPos0[k] - navPos1[k]) < 0.5 && Math.abs(navPos1[k] - navPos2[k]) < 0.5, 'top-bar beat buttons stay fixed horizontally');
      }
      // Unified dropdown can jump directly to a Story Beat.
      await evaluate("document.querySelector('#jump').value='beat:3'; document.querySelector('#jump').dispatchEvent(new Event('change'))");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '4 / 6');
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'buffer');
      await evaluate("document.querySelector('#overview').click()");
      await evaluate("document.querySelector('#jump').value='beat:0'; document.querySelector('#jump').dispatchEvent(new Event('change'))");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '1 / 6');
      await eventually(() => evaluate("document.querySelector('#surface-sensor-detail').dataset.lod === 'far'"), 'sensor detail settles at far LOD');
      await eventually(() => evaluate("getComputedStyle(document.querySelector('#surface-sensor-detail .ct-lod-detail')).opacity === '0'"), 'built-in ct-lod-detail hides at far');
      assert.equal(await evaluate("document.querySelector('#surface-relay').dataset.lod"), 'near');
      assert.equal(await evaluate("document.querySelectorAll('#world-links .world-link').length"), 3);
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#surface-relay')).zIndex"), '0');
      const standaloneHtml = await (await fetch(demo.url + 'export.html')).text();
      const standalonePath = join(dir, 'explainer.html');
      await writeFile(standalonePath, standaloneHtml, 'utf8');
      const speechHtml = await (await fetch(demo.url + 'export.html?narration=speech')).text();
      const speechPath = join(dir, 'explainer-speech.html');
      await writeFile(speechPath, speechHtml, 'utf8');
      // Verify export dialog (silent, robotic browser voice, non-clickable /cx-narrate note) + JSON export + Save picker.
      await evaluate(`(() => {
        window.exportLog = [];
        const origClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (this.download) window.exportLog.push({ kind: 'download', filename: this.download, attached: this.isConnected });
          else origClick.call(this);
        };
        window.showSaveFilePicker = async () => { throw new DOMException('Blocked in subframe', 'SecurityError'); };
        document.querySelector('#export-html').click();
      })()`);
      assert.equal(await evaluate("document.querySelector('#export-dialog').open"), true);
      assert.equal(await evaluate("document.querySelectorAll('#export-dialog input[name=\"narration-mode\"]').length"), 2);
      assert.match(await evaluate("document.querySelector('#export-speech-option').textContent"), /robotic/i);
      assert.match(await evaluate("document.querySelector('#export-narrate-note').textContent"), /runtime\/narrate\.py/);
      assert.match(await evaluate("document.querySelector('#export-narrate-note').textContent"), /\/cx-narrate/);
      // Silent export submits directly.
      await evaluate("document.querySelector('#export-submit').click()");
      await eventually(() => evaluate("document.querySelector('#status').textContent === 'Downloaded contextarium-explainer.html'"), 'silent HTML export feedback');
      // Browser voice export requests export.html?narration=speech.
      await evaluate(`(() => {
        document.querySelector('#export-html').click();
        const speech = document.querySelector('#export-mode-speech');
        speech.checked = true;
        speech.dispatchEvent(new Event('change'));
        document.querySelector('#export-submit').click();
      })()`);
      await eventually(() => evaluate("window.exportLog.length === 2 && document.querySelector('#status').textContent === 'Downloaded contextarium-explainer.html'"), 'speech HTML export feedback');
      await evaluate("document.querySelector('#export').click()");
      await eventually(() => evaluate("document.querySelector('#status').textContent === 'Downloaded contextarium-workspace.json'"), 'JSON export feedback');
      assert.deepEqual(await evaluate('window.exportLog'), [
        { kind: 'download', filename: 'contextarium-explainer.html', attached: true },
        { kind: 'download', filename: 'contextarium-explainer.html', attached: true },
        { kind: 'download', filename: 'contextarium-workspace.json', attached: true },
      ]);
      await evaluate(`(() => {
        window.savedBytes = null;
        window.showSaveFilePicker = async () => ({
          name: 'picked-workspace.json',
          async createWritable() {
            return {
              async write(blob) { window.savedBytes = await blob.text(); },
              async close() {},
              async abort() {},
            };
          },
        });
        document.querySelector('#export').click();
      })()`);
      await eventually(() => evaluate("document.querySelector('#status').textContent === 'Saved picked-workspace.json'"), 'Save picker feedback');
      assert.equal(JSON.parse(await evaluate('window.savedBytes')).format, 'contextarium-workspace');
      await evaluate(`(() => {
        window.showSaveFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
        document.querySelector('#export').click();
      })()`);
      await wait(60);
      assert.equal(await evaluate("document.querySelector('#status').textContent"), 'Saved picked-workspace.json');
      await eventually(() => present('#activity[data-kind="idle"]'), 'quiet canvas while idle');
      await screenshot('relay-overview');
      const step = await evaluate(`(() => {
        const { x, y, width, height } = document.querySelector('[data-step]').getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      })()`);
      await rpc('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...step });
      await rpc('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...step });
      assert.equal(await evaluate("document.querySelector('[data-queue]').value"), '1');
      const initialZoom = await evaluate("new DOMMatrix(getComputedStyle(document.querySelector('#world')).transform).a");
      await evaluate("document.querySelector('.relay-board').click(); document.querySelector('#overview').focus()");
      const wheel = await evaluate(`(() => {
        const { left, top } = document.querySelector('#viewport').getBoundingClientRect();
        return { x: left + 8, y: top + 8 };
      })()`);
      const deltaY = -180;
      await rpc('Input.dispatchMouseEvent', { type: 'mouseWheel', deltaX: 0, deltaY, ...wheel });
      const wheelZoom = initialZoom * Math.exp(-deltaY * 0.0018);
      await eventually(() => evaluate("Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('#world')).transform).a - " + wheelZoom + ") < 0.0001"), 'wheel zoom applied');
      const manual = await evaluate("document.querySelector('#world').style.transform");
      await evaluate(`{
        const activity = document.querySelector('#activity');
        window.observedActivity = [];
        new MutationObserver(records => window.observedActivity.push(activity.dataset.kind, ...records.map(record => record.oldValue)))
          .observe(activity, { attributeFilter: ['data-kind'], attributeOldValue: true });
        document.querySelector('#demo-update').click();
      }`);
      await eventually(() => evaluate("window.observedActivity.includes('busy')"), 'background activity indicator');
      await eventually(() => present('#viewport.is-busy'), 'top progress sweep activates while composing');
      await eventually(() => present('#surface-demo-update'), 'coalesced background publication');
      await eventually(() => evaluate("document.querySelector('#status').textContent === 'Workspace updated'"), 'publication feedback');
      assert.equal(await present('#viewport.is-busy'), false);
      assert.equal(await evaluate("document.querySelector('#activity-action').hidden"), false);
      assert.equal(await evaluate("document.querySelector('#activity-action').textContent"), 'View New observation →');
      assert.equal(await evaluate("document.activeElement === document.querySelector('#overview')"), true);
      assert.equal(await evaluate("document.querySelector('[data-queue]').value"), '1');
      assert.equal(await evaluate("document.querySelector('#world').style.transform"), manual);
      assert.equal(await evaluate("document.querySelector('#follow').getAttribute('aria-pressed')"), 'false');
      await evaluate("document.querySelector('#back').click()");
      await eventually(() => evaluate("document.querySelector('#world').style.transform !== " + JSON.stringify(manual)), 'view history');
      await evaluate("document.querySelector('#activity-action').click()");
      assert.equal(await evaluate("document.querySelector('#activity-action').hidden"), true);
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'demo-update');
      assert.equal(await evaluate("document.querySelector('#follow').getAttribute('aria-pressed')"), 'false');
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '2 / 6');
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'relay');
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#surface-relay')).outlineStyle"), 'none');
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '3 / 6');
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'sensor-detail');
      await eventually(() => evaluate("document.querySelector('#surface-sensor-detail').dataset.lod === 'near'"), 'semantic zoom reveals nested detail');
      await evaluate("document.querySelector('#demo-update').click()");
      await eventually(() => evaluate("document.querySelector('#offscreen-beacon').hidden === false"), 'off-screen update compass appears while zoomed elsewhere');
      assert.equal(await evaluate("document.querySelector('#beacon-label').textContent"), 'New observation');
      await evaluate("document.querySelector('#offscreen-beacon').click()");
      assert.equal(await evaluate("document.querySelector('#offscreen-beacon').hidden"), true);
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'demo-update');
      await evaluate("document.querySelector('.inline-jump[data-focus=\"buffer\"]').click()");
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'buffer');
      await evaluate("document.querySelector('.world-link[data-to=\"verified\"] .world-link-pill').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'verified');
      await evaluate("document.querySelector('.world-link[data-to=\"verified\"] .world-link-dot[data-endpoint=\"to\"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'relay');
      await evaluate("document.querySelector('.world-link[data-to=\"buffer\"] .world-link-dot[data-endpoint=\"from\"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('#jump').value"), 'buffer');
      await evaluate("document.querySelector('#beat-play').click()");
      assert.equal(await evaluate("document.querySelector('#beat-play').getAttribute('aria-pressed')"), 'true');
      await evaluate("document.querySelector('#beat-play').click()");
      assert.equal(await evaluate("document.querySelector('#beat-play').getAttribute('aria-pressed')"), 'false');

      // Story Beat [ and ] shortcuts continue working even when focus is on a button inside a panel or toolbar.
      await evaluate("document.querySelector('#beat-next').focus(); document.querySelector('#beat-next').dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true, cancelable: true }))");
      const beatAfterBracket = await evaluate("document.querySelector('#beat-index').textContent");
      await evaluate("document.querySelector('.inline-jump[data-focus=\"buffer\"]').focus(); document.querySelector('.inline-jump[data-focus=\"buffer\"]').dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true, cancelable: true }))");
      const beatAfterBack = await evaluate("document.querySelector('#beat-index').textContent");
      assert.notEqual(beatAfterBracket, beatAfterBack, '[ and ] navigate beats even when a button has focus');
      // Typing ] inside a text/number input must NOT trigger beat navigation.
      await evaluate("const inp = document.querySelector('#surface-buffer input'); inp.focus(); inp.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true, cancelable: true }))");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), beatAfterBack);

      // Import trusted synthetic code and verify mount and teardown in the actual document.
      await evaluate("window.cleanupCount = 0");
      const importDocument = async (compositions, generation, revision, extra = {}) => evaluate(`fetch('import', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({
          base: {generation:${generation},revision:${revision}},
          document:{format:'contextarium-workspace',version:1,compositions:${JSON.stringify(compositions)},...${JSON.stringify(extra)}}
        })}).then(response=>response.status)`);
      const teardown = {
        id: 'teardown', title: 'Lifecycle', x: 0, y: 0, width: 340, height: 200, z: -10,
        html: '<p data-marker>before</p>',
        css: 'p { color: yellow; }',
        js: "root.querySelector('p').textContent = 'mounted'; lifecycle.onCleanup(() => { window.cleanupCount++; });",
      };
      assert.equal(await importDocument([teardown], 0, 2), 200);
      await eventually(() => present('[data-marker]'), 'imported executable composition');
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#surface-teardown')).zIndex"), '-10');
      assert.equal(await evaluate("document.querySelector('[data-marker]').textContent"), 'mounted');
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      const importedCamera = await transform();
      await wait(120);
      assert.equal(await transform(), importedCamera, 'import settles the previous flight');
      await evaluate("document.querySelector('#scene').value='reading'; document.querySelector('#scene').dispatchEvent(new Event('change'))");
      await eventually(() => present('#surface-essay'), 'editorial reading scene');
      assert.equal(await evaluate("document.querySelector('#story').hidden"), true);
      assert.equal(await evaluate('window.cleanupCount'), 1);
      await screenshot('reading-overview');
      await resize(430, 660);
      await evaluate("document.querySelector('#jump').value='essay'; document.querySelector('#jump').dispatchEvent(new Event('change'))");
      await eventually(() => evaluate("document.querySelector('#jump').value === 'essay'"), 'reading focus selected');
      await eventually(() => present('#back:not(:disabled)'), 'reading focus has reached its endpoint');
      assert.equal(await evaluate("document.querySelector('#surface-essay').getBoundingClientRect().width > 360"), true);
      assert.equal(await evaluate("document.querySelector('#surface-essay').getBoundingClientRect().top > document.querySelector('#canvas-controls').getBoundingClientRect().bottom"), true);
      assert.equal(await evaluate("parseFloat(getComputedStyle(document.querySelector('.columns p')).fontSize) * document.querySelector('.essay').getBoundingClientRect().width / document.querySelector('.essay').offsetWidth >= 13"), true);
      assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
      assert.equal(await evaluate("document.querySelector('#select-text').offsetTop === document.querySelector('#jump').offsetTop"), true);
      await screenshot('reading-narrow-focus');
      const beforePan = await transform();
      await dragMouse(await textLine('.columns p'));
      await eventually(async () => await transform() !== beforePan, 'plain drag pans over composition text');
      assert.equal(await evaluate("getSelection().type === 'Range'"), false);
      assert.equal(await evaluate("document.activeElement.id"), 'viewport');
      await evaluate("document.querySelector('#select-text').click()");
      const beforeSelection = await transform();
      const line = await textLine('.columns p');
      assert.equal(await evaluate(`document.elementFromPoint(${line.x}, ${line.y}).matches('.columns p')`), true);
      await dragMouse(line);
      assert.equal(await evaluate("getSelection().toString().trim().length > 0"), true);
      assert.equal(await transform(), beforeSelection);
      await evaluate("document.querySelector('#select-text').click()");
      assert.equal(await evaluate("getSelection().type === 'Range'"), false);
      const metrics = await evaluate(`new Promise(resolve => {
        const intervals = [];
        let previous;
        let cycles = 0;
        function step(time) {
          if (previous !== undefined) intervals.push(time - previous);
          previous = time;
          document.querySelector('#viewport').dispatchEvent(new WheelEvent('wheel', {
            bubbles: true, cancelable: true, deltaY: cycles < 40 ? -64 : 64, clientX: innerWidth / 2, clientY: innerHeight / 2
          }));
          if (++cycles < 80) requestAnimationFrame(step);
          else resolve({ samples: intervals.length, p95: intervals.sort((a,b)=>a-b)[Math.ceil(intervals.length*.95)-1] });
        }
        requestAnimationFrame(step);
      })`);
      assert.equal(metrics.samples, 79);
      console.log('Narrow direct-rendering zoom sample:', metrics);
      // Verify progressive within-panel reveals and sub-region camera punches.
      await resize(1280, 800);
      const revealPanel = {
        id: 'reveal-card', title: 'Staged Architecture', x: 0, y: 0, width: 900, height: 500,
        html: '<section class="ct-plate" data-plate="PLATE 02"><div class="r1" data-reveal="1" style="width:260px;height:140px">Step 1</div><div class="r2" data-reveal="2" style="width:260px;height:140px">Step 2</div></section>',
      };
      assert.equal(await importDocument([revealPanel], 2, 0, {
        beats: [
          { id: 'reveal-card', caption: 'Full panel' },
          { id: 'reveal-card', caption: 'Step 1 only', reveal: 1, focusSelector: '.r1' },
          { id: 'reveal-card', caption: 'Step 2 region', reveal: 2, region: { x: 0.05, y: 0.3, width: 0.4, height: 0.35 } },
        ],
      }), 200);
      await eventually(() => present('#surface-reveal-card'), 'reveal panel mounted');
      await evaluate("document.querySelector('#beat-next').click()");
      const fullZoom = await evaluate("new DOMMatrix(getComputedStyle(document.querySelector('#world')).transform).a");
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#surface-reveal-card').dataset.revealActive"), 'true');
      assert.equal(await evaluate("document.querySelector('#surface-reveal-card .r1').dataset.revealed"), 'true');
      assert.equal(await evaluate("document.querySelector('#surface-reveal-card .r2').dataset.revealed"), 'false');
      await eventually(() => evaluate("Math.abs(parseFloat(getComputedStyle(document.querySelector('#surface-reveal-card .r2')).opacity) - 0.12) < 0.05"), 'unrevealed element faintly ghosted');
      await eventually(() => evaluate(`new DOMMatrix(getComputedStyle(document.querySelector('#world')).transform).a > ${fullZoom} * 1.15`), 'focusSelector zooms closer than full panel');
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#surface-reveal-card .r2').dataset.revealed"), 'true');
      await eventually(() => evaluate("parseFloat(getComputedStyle(document.querySelector('#surface-reveal-card .r2')).opacity) > 0.95"), 'step 2 revealed');
      await evaluate("document.querySelector('#overview').click()");
      assert.equal(await evaluate("Boolean(document.querySelector('#surface-reveal-card').dataset.revealActive)"), false);
      assert.equal(await importDocument([], 3, 0), 200);
      await eventually(() => present('#empty:not([hidden])'), 'empty workspace guidance');
      await eventually(() => present('#activity[data-kind="idle"]'), 'import notice expires');
      await screenshot('empty-workspace');
      await evaluate("document.querySelector('#follow').click(); document.querySelector('#demo-update').click()");
      await eventually(() => present('#empty[data-state="drafting"]'), 'live drafting state while composing on empty canvas');
      assert.equal(await evaluate("document.querySelector('#empty-title').textContent"), 'Drafting workspace…');
      await eventually(() => evaluate(`(() => {
        const first = document.querySelector('#surface-demo-update')?.getBoundingClientRect();
        return first && Math.abs((first.left + first.right) / 2 - innerWidth / 2) < 1;
      })()`), 'first composition fits the untouched overview');
      assert.equal(await present('#empty[hidden]'), true);
      assert.equal(await importDocument([], 4, 1), 200);
      await eventually(() => present('#empty:not([hidden])'), 'reset to an empty workspace');
      const reset = await transform();
      await dragMouse({ x: 35, y: 500, end: 125 });
      const pannedEmpty = await eventually(async () => {
        const current = await transform();
        return current !== reset && current;
      }, 'manual pan in the empty workspace');
      await evaluate("document.querySelector('#demo-update').click()");
      await eventually(() => present('#surface-demo-update'), 'first publication after manual navigation');
      assert.equal(await transform(), pannedEmpty);

      await rpc('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await evaluate("document.querySelector('#jump').value='demo-update'; document.querySelector('#jump').dispatchEvent(new Event('change'))");
      assert.equal(await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
        const focused = document.querySelector('#surface-demo-update').getBoundingClientRect();
        resolve(Math.abs((focused.left + focused.right) / 2 - innerWidth / 2) < 1);
      })))`), true);

      // Long connector link labels wrap cleanly to fit inside a 200px corridor without clipping into adjacent panels,
      // arrow-wrapped panel scripts `(root, lifecycle) => { ... }` execute automatically,
      // and Story Beats drive `data-ct-stepper` via explicit `beat.step` and auto-sub-steps during Play mode.
      assert.equal(await importDocument([
        {
          id: 'left-p', title: 'Left', x: 0, y: 0, width: 400, height: 240,
          html: '<button type="button" data-arrow-btn>idle</button>',
          css: '',
          js: "(root, lifecycle) => { const b = root.querySelector('[data-arrow-btn]'); b.addEventListener('click', () => { b.textContent = 'clicked'; }, { signal: lifecycle.signal }); }",
        },
        {
          id: 'right-p', title: 'Right', x: 600, y: 0, width: 400, height: 240,
          html: '<div data-ct-stepper="sub-beat-demo" data-initial="1"><button type="button" class="ct-btn" data-step-btn="1">T1</button><button type="button" class="ct-btn" data-step-btn="2">T2</button><span data-step-status></span></div>',
          css: '',
          js: '',
        },
      ], 5, 1, {
        links: [{ from: 'left-p', to: 'right-p', label: 'Same 4 turns, persistent view' }],
        beats: [
          { id: 'left-p', caption: 'Left beat' },
          { id: 'right-p', caption: 'Right step 1', step: '1' },
          { id: 'right-p', caption: 'Right step 2', step: '2' },
        ],
      }), 200);
      await eventually(() => evaluate("document.querySelectorAll('#world-links .world-link-label tspan').length >= 2"), 'long link label wraps into multiple tspans');
      const wrappedPillWidth = await evaluate("Number(document.querySelector('#world-links .world-link-pill').getAttribute('width'))");
      assert.ok(wrappedPillWidth < 180, 'wrapped link pill fits cleanly inside 200px gap, got ' + wrappedPillWidth);
      await evaluate("document.querySelector('[data-arrow-btn]').click()");
      assert.equal(await evaluate("document.querySelector('[data-arrow-btn]').textContent"), 'clicked', 'arrow-wrapped panel JS executes click handlers');
      await evaluate("document.querySelector('#beat-next').click()");
      await evaluate("document.querySelector('#beat-next').click()");
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#surface-right-p [data-ct-stepper]').getAttribute('data-step')"), '2', 'explicit beat.step activates stepper phase 2');

      // Automatic Play-mode sub-beats: a beat targeting a 2-step panel stays on the panel while stepping 1 -> 2 before advancing.
      assert.equal(await importDocument([
        {
          id: 'auto-step-p', title: 'Auto Step', x: 0, y: 0, width: 420, height: 240,
          html: '<div data-ct-stepper="auto-demo" data-initial="1"><button type="button" class="ct-btn" data-step-btn="1">One</button><button type="button" class="ct-btn" data-step-btn="2">Two</button></div>',
          css: '', js: '',
        },
      ], 6, 0, {
        beats: [
          { id: 'auto-step-p', caption: 'Short' },
          { id: null, caption: 'Overview' },
        ],
      }), 200);
      await eventually(() => present('#surface-auto-step-p [data-ct-stepper]'), 'auto-step panel mounted');
      await evaluate("document.querySelector('#beat-play').click()");
      await eventually(() => evaluate("document.querySelector('#surface-auto-step-p [data-ct-stepper]').getAttribute('data-step') === '2'"), 'Play mode automatically advances stepper from step 1 to step 2', 6000);
      await evaluate("document.querySelector('#beat-play').click()");

      // Verify opt-in craft primitives (.ct-btn vs .ct-meta/.ct-tag), .ct-draw auto-measurement,
      // and zero-JS declarative data-ct-stepper cross-panel sync.
      assert.equal(await importDocument([
        {
          id: 'craft-a', title: 'Craft A', x: 0, y: 0, width: 420, height: 260,
          html: `<section class="ct-plate" data-ct-stepper="craft-turn" data-initial="1">
            <span class="ct-meta"><span class="ct-dot ct-dot--info"></span><span data-step-status>Step 1</span></span>
            <span class="ct-tag">Read-only badge</span>
            <div class="ct-btn-group">
              <button type="button" class="ct-btn ct-btn--accent" data-step-btn="1" data-step-label="Step 1 · Seed">Turn 1</button>
              <button type="button" class="ct-btn" data-step-btn="2" data-step-label="Step 2 · Enrich">Turn 2</button>
            </div>
            <p class="step1-box" data-step-min="1" data-step-dim-past>Base</p>
            <p class="step2-box" data-step-show="2">Detail</p>
            <svg width="120" height="24" viewBox="0 0 120 24">
              <path class="ct-draw ct-signal-flow" d="M 4 12 L 116 12" stroke="var(--ct-info)" stroke-width="2" fill="none" />
            </svg>
          </section>`,
          css: '', js: '',
        },
        {
          id: 'craft-b', title: 'Craft B', x: 580, y: 0, width: 380, height: 220,
          html: `<section class="ct-panel" data-ct-stepper="craft-turn" data-initial="1">
            <span class="ct-meta" data-step-status>Synced 1</span>
            <button type="button" class="ct-btn" data-step-btn="1" data-step-label="Synced 1">1</button>
            <button type="button" class="ct-btn" data-step-btn="2" data-step-label="Synced 2">2</button>
          </section>`,
          css: '', js: '',
        },
      ], 7, 0), 200);
      await eventually(() => present('#surface-craft-a .ct-draw.is-drawn'), 'ct-draw auto-measures and draws');
      const craftCheck = await evaluate(`(() => {
        const btn = document.querySelector('#surface-craft-a .ct-btn');
        const meta = document.querySelector('#surface-craft-a .ct-meta');
        const tag = document.querySelector('#surface-craft-a .ct-tag');
        const path = document.querySelector('#surface-craft-a .ct-draw');
        return {
          btnBorder: parseFloat(getComputedStyle(btn).borderTopWidth),
          btnCursor: getComputedStyle(btn).cursor,
          metaBorder: parseFloat(getComputedStyle(meta).borderTopWidth),
          metaCursor: getComputedStyle(meta).cursor,
          tagBorder: parseFloat(getComputedStyle(tag).borderTopWidth),
          pathLen: Number(path.style.getPropertyValue('--ct-path-len')),
          step2Before: document.querySelector('#surface-craft-a .step2-box').getAttribute('data-step-state'),
        };
      })()`);
      assert.ok(craftCheck.btnBorder >= 1 && craftCheck.btnCursor === 'pointer');
      assert.equal(craftCheck.metaBorder, 0);
      assert.equal(craftCheck.metaCursor, 'default');
      assert.equal(craftCheck.tagBorder, 0);
      assert.ok(craftCheck.pathLen >= 100);
      assert.equal(craftCheck.step2Before, 'future');
      await evaluate("document.querySelector('#surface-craft-a [data-step-btn=\"2\"]').click()");
      const syncedCheck = await evaluate(`(() => ({
        aPressed: document.querySelector('#surface-craft-a [data-step-btn="2"]').getAttribute('aria-pressed'),
        aStatus: document.querySelector('#surface-craft-a [data-step-status]').textContent,
        aBase: document.querySelector('#surface-craft-a .step1-box').getAttribute('data-step-state'),
        aDetail: document.querySelector('#surface-craft-a .step2-box').getAttribute('data-step-state'),
        bPressed: document.querySelector('#surface-craft-b [data-step-btn="2"]').getAttribute('aria-pressed'),
        bStatus: document.querySelector('#surface-craft-b [data-step-status]').textContent,
      }))()`);
      assert.equal(syncedCheck.aPressed, 'true');
      assert.equal(syncedCheck.aStatus, 'Step 2 · Enrich');
      assert.equal(syncedCheck.aBase, 'past');
      assert.equal(syncedCheck.aDetail, 'active');
      assert.equal(syncedCheck.bPressed, 'true');
      assert.equal(syncedCheck.bStatus, 'Synced 2');

      // Verify root .ct-plate-block keeps buttons clickable (no pointer-events: none trap) and stacked HTML
      // [data-step-show] scenes swap cleanly in place instead of being pushed below overflow: hidden.
      assert.equal(await importDocument([
        {
          id: 'plate-block-root', title: 'Plate Block Root', x: 0, y: 0, width: 420, height: 260,
          html: `<section class="ct-plate-block" data-ct-stepper="scene-swap" data-initial="1">
            <div class="ct-btn-group">
              <button type="button" class="ct-btn" data-step-btn="1">S1</button>
              <button type="button" class="ct-btn" data-step-btn="2">S2</button>
              <button type="button" class="ct-btn" data-focus="plate-block-root">Self</button>
            </div>
            <div class="vp" style="height:120px;overflow:hidden;">
              <div class="sc" data-step-show="1" style="display:flex;height:100%;">Scene 1</div>
              <div class="sc" data-step-show="2" style="display:flex;height:100%;">Scene 2</div>
            </div>
            <svg width="80" height="20"><g class="svg-s2" data-step-show="2"><rect width="40" height="10"/></g></svg>
          </section>`,
          css: '', js: '',
        },
      ], 8, 0), 200);
      await eventually(() => present('#surface-plate-block-root [data-focus]'), 'root .ct-plate-block mounted');
      const pbCheck = await evaluate(`(() => {
        const focusBtn = document.querySelector('#surface-plate-block-root [data-focus]');
        const s2Btn = document.querySelector('#surface-plate-block-root [data-step-btn="2"]');
        const svgG = document.querySelector('#surface-plate-block-root .svg-s2');
        const ptrBefore = getComputedStyle(focusBtn).pointerEvents;
        const svgDisplayFuture = getComputedStyle(svgG).display;
        s2Btn.click();
        const vp = document.querySelector('#surface-plate-block-root .vp').getBoundingClientRect();
        const s1 = document.querySelector('#surface-plate-block-root .sc[data-step-show="1"]');
        const s2 = document.querySelector('#surface-plate-block-root .sc[data-step-show="2"]').getBoundingClientRect();
        return {
          ptrBefore,
          svgDisplayFuture,
          s1Display: getComputedStyle(s1).display,
          s2VisibleInVp: s2.height > 20 && s2.top >= vp.top - 1 && s2.top < vp.bottom - 1,
        };
      })()`);
      assert.notEqual(pbCheck.ptrBefore, 'none', 'buttons inside root .ct-plate-block remain clickable');
      assert.notEqual(pbCheck.svgDisplayFuture, 'none', 'SVG [data-step-show] preserves smooth opacity crossfade');
      assert.equal(pbCheck.s1Display, 'none', 'inactive HTML [data-step-show] collapses out of layout flow');
      assert.equal(pbCheck.s2VisibleInVp, true, 'active Step 2 scene renders visibly inside overflow: hidden viewport');

      // Open the exported standalone HTML file directly via file:// with no server involved.
      await resize(1280, 800);
      await rpc('Page.navigate', { url: pathToFileURL(standalonePath).href });
      await eventually(() => present('#surface-relay'), 'standalone HTML renders offline');
      await eventually(() => present('#activity[data-kind="idle"]'), 'standalone HTML has no connecting banner');
      assert.equal(await evaluate("document.querySelector('#follow').hidden"), true);
      assert.equal(await evaluate("document.querySelector('#import').hidden"), true);
      assert.equal(await evaluate("document.querySelector('#beat-mute').hidden"), true);
      assert.equal(await evaluate("document.querySelector('#story').hidden"), false);
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '1 / 6');
      assert.equal(await evaluate("document.querySelectorAll('#world-links .world-link').length"), 3);
      await evaluate("document.querySelector('[data-step]').click()");
      assert.equal(await evaluate("document.querySelector('[data-queue]').value"), '1');
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '2 / 6');
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '3 / 6');
      await eventually(() => evaluate("document.querySelector('#surface-sensor-detail').dataset.lod === 'near'"), 'standalone semantic zoom works offline');

      // Inject a synthetic silent MP3 narration payload and confirm the mute toggle and audio clock controls wire cleanly.
      const silentMp3Frame = Buffer.concat([Buffer.from([0xff, 0xf3, 0x40, 0xc4]), Buffer.alloc(140)]);
      const narrationScript = '<script id="contextarium-narration">window.__CONTEXTARIUM_NARRATION__ = ' + JSON.stringify({
        src: 'data:audio/mpeg;base64,' + Buffer.concat([silentMp3Frame, silentMp3Frame]).toString('base64'),
        total: 6.0,
        beats: [{ start: 0, end: 1.0 }, { start: 1.0, end: 2.0 }, { start: 2.0, end: 3.0 }, { start: 3.0, end: 4.0 }, { start: 4.0, end: 5.0 }, { start: 5.0, end: 6.0 }],
      }) + ';</script>';
      const narratedPath = join(dir, 'explainer-narrated.html');
      await writeFile(narratedPath, standaloneHtml.replace('<!-- CONTEXTARIUM_NARRATION_SLOT -->', narrationScript), 'utf8');
      await rpc('Page.navigate', { url: pathToFileURL(narratedPath).href });
      await eventually(() => present('#surface-relay'), 'narrated standalone HTML renders offline');
      assert.equal(await evaluate("document.querySelector('#beat-mute').hidden"), false);
      await evaluate("document.querySelector('#beat-mute').click()");
      assert.equal(await evaluate("document.querySelector('#beat-mute').getAttribute('aria-pressed')"), 'true');
      await evaluate("document.querySelector('#beat-mute').click()");
      assert.equal(await evaluate("document.querySelector('#beat-mute').getAttribute('aria-pressed')"), 'false');
      await evaluate("document.querySelector('#beat-play').click()");
      assert.equal(await evaluate("document.querySelector('#beat-play').getAttribute('aria-pressed')"), 'true');
      await evaluate("document.querySelector('#beat-play').click()");
      assert.equal(await evaluate("document.querySelector('#beat-play').getAttribute('aria-pressed')"), 'false');

      // Open the browser-speech standalone HTML offline and verify mute toggle + speechSynthesis auto-advance.
      await rpc('Page.navigate', { url: pathToFileURL(speechPath).href });
      await eventually(() => present('#surface-relay'), 'browser-speech standalone HTML renders offline');
      assert.equal(await evaluate("document.querySelector('#beat-mute').hidden"), false);
      await evaluate(`(() => {
        window.spoken = [];
        window.utterances = [];
        window.cancelled = 0;
        window.speechSynthesis.speak = utt => {
          window.spoken.push(utt.text);
          window.utterances.push(utt);
        };
        window.speechSynthesis.cancel = () => { window.cancelled++; };
        document.querySelector('#beat-play').click();
      })()`);
      assert.equal(await evaluate('window.spoken.length'), 1);
      assert.match(await evaluate('window.spoken[0]'), /ordinary chat/i);
      // Completing utterance 1 must automatically advance Play to beat 2 (Panel #1) and speak beat 2.
      await evaluate('window.utterances[0].onstart?.(); window.utterances[0].onend?.();');
      await eventually(() => evaluate("document.querySelector('#beat-index').textContent === '2 / 6'"), 'speech playback advances to beat 2');
      await eventually(() => evaluate('window.spoken.length === 2'), 'speech playback speaks beat 2');
      assert.match(await evaluate('window.spoken[1]'), /relay loop/i);
      // Clicking Next mid-speech must keep playing and immediately start speaking beat 3.
      await evaluate("document.querySelector('#beat-next').click()");
      assert.equal(await evaluate("document.querySelector('#beat-index').textContent"), '3 / 6');
      assert.equal(await evaluate("document.querySelector('#beat-play').getAttribute('aria-pressed')"), 'true');
      await eventually(() => evaluate('window.spoken.length === 3'), 'clicking Next mid-speech speaks beat 3');
      assert.match(await evaluate('window.spoken[2]'), /Zooming inside one turn/i);
      await evaluate("document.querySelector('#beat-mute').click()");
      assert.equal(await evaluate("document.querySelector('#beat-mute').getAttribute('aria-pressed')"), 'true');
      assert.ok((await evaluate('window.cancelled')) >= 1);
      await evaluate("document.querySelector('#beat-play').click()");

      // Verify host-aware empty-state / export copy and 1-click Load example canvas on an empty workspace.
      const emptyWs = new Workspace('host-copy-test');
      const aboutDoc = JSON.parse(await readFile(new URL('../docs/examples/about-contextarium.json', import.meta.url), 'utf8'));
      const hostServer = await startWorkspaceServer({
        workspace: emptyWs,
        activity: () => ({ text: 'Ready', kind: 'idle' }),
        host: 'vscode',
        loadExample: async () => aboutDoc,
        onImport: () => {},
        onPresentation: () => {},
      });
      try {
        const viewUrl = hostServer.open('host-view');
        const badOrigin = await fetch(viewUrl + 'load-example', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
          body: JSON.stringify({ base: { generation: 0, revision: 0 } }),
        });
        assert.equal(badOrigin.status, 403);

        await rpc('Page.navigate', { url: viewUrl });
        await eventually(() => evaluate("document.querySelector('#empty').hidden === false && document.querySelector('#load-example').hidden === false"), 'empty canvas renders Load example canvas button');
        const vsEmptyBody = await evaluate("document.querySelector('#empty-body').textContent");
        const vsNarrateNote = await evaluate("document.querySelector('#export-narrate-note').textContent");
        assert.match(vsEmptyBody, /@contextarium/);
        assert.doesNotMatch(vsEmptyBody, /Ask Copilot/);
        assert.match(vsNarrateNote, /runtime\/narrate\.py/);
        assert.doesNotMatch(vsNarrateNote, /\/cx-narrate/);

        await rpc('Page.navigate', { url: viewUrl + '?host=antigravity' });
        await eventually(() => evaluate("document.querySelector('#empty-body').textContent.includes('Antigravity')"), 'antigravity host copy');
        assert.doesNotMatch(await evaluate("document.querySelector('#empty-body').textContent"), /Ask Copilot/);
        assert.match(await evaluate("document.querySelector('#export-narrate-note').textContent"), /\/cx-narrate/);

        await rpc('Page.navigate', { url: viewUrl + '?host=mcp' });
        await eventually(() => evaluate("document.querySelector('#empty-body').textContent.includes('MCP')"), 'mcp host copy');
        assert.doesNotMatch(await evaluate("document.querySelector('#export-narrate-note').textContent"), /\/cx-narrate/);

        await evaluate("document.querySelector('#load-example').click()");
        await eventually(() => evaluate(`document.querySelectorAll('#world .composition').length === ${aboutDoc.compositions.length} && document.querySelector('#empty').hidden === true`), '1-click Load example canvas mounts about-contextarium');
      } finally {
        hostServer.close();
        emptyWs.close();
      }
      assert.deepEqual(errors, []);
    } finally {
      socket?.close();
      demo.close();
      browser.kill();
      if (browser.exitCode === null) await Promise.race([once(browser, 'exit'), wait(2000)]);
      await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 }).catch(() => {});
    }
  });
