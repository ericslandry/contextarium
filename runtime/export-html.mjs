import { readFile } from 'node:fs/promises';
import { SPATIAL_MODULE_FILES } from './spatial/manifest.mjs';

const fontFiles = [
  'bricolage-grotesque.woff2',
  'ibm-plex-sans.woff2',
  'ibm-plex-mono.woff2',
  'ibm-plex-mono-medium.woff2',
];

const fontDataCache = new Map();

const normalizeEol = text => String(text).replace(/\r\n/g, '\n');

const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

const safeJson = value => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

async function inlineCssFonts(css) {
  let result = css;
  for (const name of fontFiles) {
    let encoded = fontDataCache.get(name);
    if (!encoded) {
      encoded = (await readFile(new URL('./fonts/' + name, import.meta.url))).toString('base64');
      fontDataCache.set(name, encoded);
    }
    result = result.replaceAll("url('" + name + "')", "url('data:font/woff2;base64," + encoded + "')");
  }
  return result;
}

const standaloneCsp =
  "default-src 'none'; " +
  "script-src 'unsafe-inline' 'unsafe-eval'; " +
  "style-src 'unsafe-inline'; " +
  "img-src 'self' data: blob:; " +
  "font-src 'self' data:; " +
  "media-src 'self' data: blob:; " +
  "connect-src 'none'; " +
  "object-src 'none'; " +
  "base-uri 'none'; " +
  "form-action 'none';";

export function stripModuleGlue(source) {
  return normalizeEol(source)
    .replace(/^\s*import\s+[\s\S]*?\s+from\s+['"]\.\/[^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s+(?=function\b|const\b|let\b|class\b)/gm, '');
}

export async function exportStandaloneHtml(workspaceDocument, narration = null) {
  const [template, rawCss, rawEnv, rawSpatial, ...rawModules] = (await Promise.all([
    readFile(new URL('./index.html', import.meta.url), 'utf8'),
    readFile(new URL('./spatial.css', import.meta.url), 'utf8'),
    readFile(new URL('./environment.mjs', import.meta.url), 'utf8'),
    readFile(new URL('./spatial.mjs', import.meta.url), 'utf8'),
    ...SPATIAL_MODULE_FILES.map(file => readFile(new URL('./' + file, import.meta.url), 'utf8')),
  ])).map(normalizeEol);
  const css = (await inlineCssFonts(rawCss)).replace(/<\/style/gi, '<\\/style');
  const bundledParts = [rawEnv, ...rawModules, rawSpatial].map(stripModuleGlue);
  const bundleJs = bundledParts.join('\n').replace(/<\/script/gi, '<\\/script');
  const firstTitle = workspaceDocument?.compositions?.[0]?.title;
  const title = firstTitle ? `${firstTitle} — Contextarium` : 'Contextarium Explainer';
  const narrationTag = narration
    ? `<script id="contextarium-narration">window.__CONTEXTARIUM_NARRATION__ = ${safeJson(narration)};</script>`
    : '<!-- CONTEXTARIUM_NARRATION_SLOT -->';

  return template
    .replace(/<meta\s+charset="utf-8"\s*\/?>/i, m => `${m}\n  <meta http-equiv="Content-Security-Policy" content="${standaloneCsp}">`)
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/<link\s+rel="stylesheet"\s+href="spatial\.css"\s*\/?>/, () => `<style>\n${css}\n</style>`)
    .replace(
      /<script\s+type="module"\s+src="spatial\.mjs"><\/script>/,
      () => `<script id="contextarium-data">window.__CONTEXTARIUM_STANDALONE__ = ${safeJson(workspaceDocument)};</script>\n${narrationTag}\n<script>(() => {\n"use strict";\n${bundleJs}\n})();</script>`,
    );
}
