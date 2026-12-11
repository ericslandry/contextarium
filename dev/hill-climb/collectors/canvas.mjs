import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { findBrowserExecutable } from '../../../runtime/capture.mjs';
import { exportStandaloneHtml } from '../../../runtime/export-html.mjs';
import { startWorkspaceServer } from '../../../runtime/server.mjs';
import { Workspace } from '../../../runtime/workspace.mjs';
import { openBenchmarkBrowser, poll, testSimulation } from '../../benchmark-browser.mjs';
import { checkScopeCompliance } from '../workloads.mjs';

export function analyzeWorkspacePayload(workspaceDoc) {
  const compositions = Array.isArray(workspaceDoc?.compositions) ? workspaceDoc.compositions : [];
  const beats = Array.isArray(workspaceDoc?.beats) ? workspaceDoc.beats : [];
  const links = Array.isArray(workspaceDoc?.links) ? workspaceDoc.links : [];

  let htmlBytes = 0;
  let cssBytes = 0;
  let jsBytes = 0;
  let usesPlates = false;
  let usesLod = false;
  let usesSvg = false;
  const scales = [];

  for (const item of compositions) {
    const html = String(item?.html ?? '');
    const css = String(item?.css ?? '');
    const js = String(item?.js ?? '');
    htmlBytes += Buffer.byteLength(html, 'utf8');
    cssBytes += Buffer.byteLength(css, 'utf8');
    jsBytes += Buffer.byteLength(js, 'utf8');
    if (/\bct-plate\b|data-plate\b/i.test(html) || /\bct-plate\b/i.test(css)) usesPlates = true;
    if (/\bct-lod-stack\b|\bct-lod-far\b|\bct-lod-detail\b|data-lod\b/i.test(html + css)) usesLod = true;
    if (/<svg\b/i.test(html)) usesSvg = true;
    if (Number.isFinite(item?.scale)) scales.push(Number(item.scale));
  }

  const committedBytes = Buffer.byteLength(JSON.stringify(workspaceDoc ?? {}), 'utf8');
  return {
    committedBytes,
    htmlBytes,
    cssBytes,
    jsBytes,
    panelCount: compositions.length,
    beatCount: beats.length,
    linkCount: links.length,
    usesPlates,
    usesLod,
    usesSvg,
    minScale: scales.length ? Math.min(...scales) : null,
    maxScale: scales.length ? Math.max(...scales) : null,
  };
}

export async function verifyWorkspaceArtifacts({
  workspaceDoc = null,
  outDir = '',
  variantId = 'variant',
  workload = null,
  browserPath = null,
  skipBrowser = false,
} = {}) {
  await mkdir(outDir, { recursive: true });
  const workspaceJsonPath = join(outDir, `${variantId}.workspace.json`);
  const playableHtmlPath = join(outDir, `${variantId}.playable.html`);
  const widePngPath = join(outDir, `${variantId}.wide.png`);
  const narrowPngPath = join(outDir, `${variantId}.narrow.png`);

  const workspace = new Workspace('hill-climb-' + variantId);
  const validated = workspace.import(workspaceDoc, workspace.ticket());
  if (validated.status !== 'committed') {
    throw new Error(`Workspace import failed (${validated.status}): ${validated.error ?? 'invalid workspace document'}`);
  }
  const canonicalDoc = workspace.export();
  const payload = analyzeWorkspacePayload(canonicalDoc);
  const scope = checkScopeCompliance(canonicalDoc, workload);

  await writeFile(workspaceJsonPath, JSON.stringify(canonicalDoc, null, 2) + '\n', 'utf8');
  const standaloneHtml = await exportStandaloneHtml(canonicalDoc);
  await writeFile(playableHtmlPath, standaloneHtml, 'utf8');

  const hygiene = {
    jsErrors: [],
    cssErrors: [],
    overflowWarnings: [],
    brokenFocusTargets: [],
    deadControls: [],
    runtimeExceptions: [],
    scopeCompliance: scope,
    functionalPass: null,
    functionalDetail: null,
    passed: scope.passed,
  };

  let renderMs = null;
  let capturedWide = false;
  let capturedNarrow = false;

  if (!skipBrowser) {
    const executable = findBrowserExecutable(browserPath);
    if (!executable) {
      throw new Error('No Chromium or Edge binary found. Set CONTEXTARIUM_BROWSER to a valid browser path.');
    }
    const liveWorkspace = new Workspace('hill-climb-live-' + variantId);
    const server = await startWorkspaceServer({
      workspace: liveWorkspace,
      activity: () => ({ text: 'Ready', kind: 'idle' }),
      onPresentation: () => {},
    });
    const browser = await openBenchmarkBrowser(executable);
    try {
      const url = server.open('hill-climb-verify');
      await browser.resize(1280, 800);
      await browser.navigate(url, { blockPresentation: false });
      const importAt = Date.now();
      const liveImport = liveWorkspace.import(canonicalDoc, liveWorkspace.ticket());
      if (liveImport.status !== 'committed') {
        throw new Error(`Live workspace import failed: ${liveImport.status}`);
      }
      if (canonicalDoc.compositions.length > 0) {
        await poll(
          () => browser.evaluate(`document.querySelectorAll('#world > article').length >= ${canonicalDoc.compositions.length}`),
          'rendered compositions',
          12_000,
          50,
        );
        const paintedAt = await poll(
          () => browser.evaluate('window.benchmarkPaintedAt'),
          'first rendered paint',
          5_000,
          50,
        ).catch(() => Date.now());
        renderMs = Math.max(0, paintedAt - importAt);
      } else {
        renderMs = 0;
      }
      await delay(400);

      await browser.screenshot(widePngPath);
      capturedWide = true;

      // Verify interactive clickability (no pointer-events: none on visible controls) and stepper step switching.
      hygiene.deadControls = await browser.evaluate(String.raw`(() => {
        const issues = [];
        for (const article of document.querySelectorAll('#world > article.composition')) {
          const panelId = article.id.replace(/^surface-/, '');
          const prevLod = article.dataset.lod;
          article.dataset.lod = 'near';
          for (const btn of article.querySelectorAll('.composition-surface button, .composition-surface [data-focus]')) {
            if (btn.closest('.surface-chrome') || btn.closest('.ct-lod-far') || btn.closest('[data-step-state="future"]')) continue;
            const style = getComputedStyle(btn);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            if (style.pointerEvents === 'none') {
              issues.push({
                id: panelId,
                kind: 'unclickable-control',
                label: (btn.textContent || btn.getAttribute('aria-label') || btn.tagName).trim().slice(0, 60),
              });
            }
          }
          for (const stepper of article.querySelectorAll('[data-ct-stepper]')) {
            const btns = [...stepper.querySelectorAll('[data-step-btn]')];
            if (btns.length < 2) continue;
            const initialStep = stepper.getAttribute('data-step');
            const secondBtn = btns.find(b => b.getAttribute('data-step-btn') !== initialStep) || btns[1];
            const targetStep = secondBtn.getAttribute('data-step-btn');
            secondBtn.click();
            if (stepper.getAttribute('data-step') !== targetStep) {
              issues.push({ id: panelId, kind: 'stepper-no-transition', label: targetStep });
            } else {
              const shown = [...stepper.querySelectorAll('[data-step-show]')].filter(el => {
                const allowed = String(el.getAttribute('data-step-show') || '').split(',').map(s => s.trim());
                return allowed.includes(targetStep);
              });
              for (const el of shown) {
                const rect = el.getBoundingClientRect();
                const clipParent = el.parentElement;
                const parentRect = clipParent ? clipParent.getBoundingClientRect() : null;
                const clippedOut = parentRect && getComputedStyle(clipParent).overflow === 'hidden'
                  && (rect.bottom <= parentRect.top + 1 || rect.top >= parentRect.bottom - 1);
                if (rect.width === 0 || rect.height === 0 || clippedOut) {
                  issues.push({ id: panelId, kind: 'stepper-blank-step', label: targetStep });
                }
              }
            }
            const firstBtn = btns.find(b => b.getAttribute('data-step-btn') === initialStep) || btns[0];
            firstBtn?.click();
          }
          if (prevLod !== undefined) article.dataset.lod = prevLod;
        }
        return issues;
      })()`);

      if (workload?.id === 'buffer-simulation') {
        const sim = await testSimulation(browser);
        hygiene.functionalPass = Boolean(sim?.passed);
        hygiene.functionalDetail = sim;
      }

      await browser.resize(430, 660);
      await delay(250);
      await browser.screenshot(narrowPngPath);
      capturedNarrow = true;

      // Give passive diagnostics one final cycle to flush over /presentation.
      await delay(200);
      const diagnostics = server.diagnostics();
      for (const diag of diagnostics) {
        if (diag.kind === 'script-error') hygiene.jsErrors.push(diag);
        else if (diag.kind === 'css-error') hygiene.cssErrors.push(diag);
        else if (diag.kind === 'overflow') hygiene.overflowWarnings.push(diag);
        else if (diag.kind === 'missing-focus-target') hygiene.brokenFocusTargets.push(diag);
      }
      hygiene.runtimeExceptions = [...browser.errors];
      hygiene.passed = (
        hygiene.jsErrors.length === 0 &&
        hygiene.cssErrors.length === 0 &&
        hygiene.brokenFocusTargets.length === 0 &&
        hygiene.deadControls.length === 0 &&
        hygiene.runtimeExceptions.length === 0 &&
        scope.passed &&
        (hygiene.functionalPass === null || hygiene.functionalPass === true)
      );
    } finally {
      await Promise.resolve(browser.close()).catch(() => {});
      await Promise.resolve(server.close()).catch(() => {});
    }
  }

  return {
    payload,
    hygiene,
    renderMs,
    artifacts: {
      workspaceJson: workspaceJsonPath,
      playableHtml: playableHtmlPath,
      widePng: capturedWide ? widePngPath : null,
      narrowPng: capturedNarrow ? narrowPngPath : null,
    },
  };
}
