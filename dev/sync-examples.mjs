#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportStandaloneHtml } from '../runtime/export-html.mjs';

const examplesDir = resolve(fileURLToPath(new URL('../docs/examples', import.meta.url)));
const checkOnly = process.argv.includes('--check');

function extractNarration(html) {
  const match = html.match(/<script\s+id="contextarium-narration">\s*window\.__CONTEXTARIUM_NARRATION__\s*=\s*([\s\S]*?);\s*<\/script>/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function normalizeText(text) {
  return String(text).replace(/\r\n/g, '\n');
}

export async function syncExamples({ check = false } = {}) {
  const entries = (await readdir(examplesDir, { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith('.json'))
    .map(entry => entry.name)
    .sort();

  const results = [];
  let drifted = 0;

  for (const jsonName of entries) {
    const baseName = jsonName.slice(0, -5);
    const jsonPath = join(examplesDir, jsonName);
    const htmlName = `${baseName}.html`;
    const htmlPath = join(examplesDir, htmlName);
    const doc = JSON.parse(await readFile(jsonPath, 'utf8'));
    const beatCount = Array.isArray(doc.beats) ? doc.beats.length : 0;

    let narration = null;
    let narrationNote = beatCount > 0 ? 'silent (needs narrate.py)' : 'silent (0 beats)';
    if (existsSync(htmlPath) && beatCount > 0) {
      const existingHtml = await readFile(htmlPath, 'utf8');
      const existingNarration = extractNarration(existingHtml);
      if (existingNarration && Array.isArray(existingNarration.beats) && existingNarration.beats.length === beatCount) {
        narration = existingNarration;
        narrationNote = existingNarration.src
          ? `narrated (${beatCount} beats)`
          : `narration metadata (${beatCount} beats)`;
      } else if (existingNarration) {
        narrationNote = `beat count mismatch (${existingNarration.beats?.length ?? 0} vs ${beatCount}); dropped stale narration`;
      }
    }

    const expected = normalizeText(await exportStandaloneHtml(doc, narration));
    const current = existsSync(htmlPath) ? normalizeText(await readFile(htmlPath, 'utf8')) : null;
    const inSync = current === expected;
    if (!inSync) {
      drifted += 1;
      if (!check) {
        await writeFile(htmlPath, expected, 'utf8');
      }
    }
    results.push({
      jsonName,
      htmlName,
      panels: Array.isArray(doc.compositions) ? doc.compositions.length : 0,
      beats: beatCount,
      inSync,
      narrationNote,
    });
  }

  return { results, drifted };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { results, drifted } = await syncExamples({ check: checkOnly });
  for (const item of results) {
    const state = item.inSync ? 'ok' : (checkOnly ? 'DRIFT' : 'updated');
    console.log(`${state.padEnd(7)} ${item.htmlName} <- ${item.jsonName} (${item.panels} panels, ${item.beats} beats, ${item.narrationNote})`);
  }
  if (checkOnly && drifted > 0) {
    console.error(`${drifted} example HTML file(s) out of sync. Run: node dev/sync-examples.mjs`);
    process.exit(1);
  }
}
