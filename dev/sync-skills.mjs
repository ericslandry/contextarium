#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSkillDocuments } from './skills-source/catalog.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const normalize = text => String(text).replace(/\r\n/g, '\n').trimEnd() + '\n';

export function syncSkills({ root = repoRoot, check = false } = {}) {
  const docs = buildSkillDocuments();
  const stale = [];
  const updated = [];
  const ok = [];

  for (const entry of docs) {
    const abs = join(root, entry.relPath);
    const next = normalize(entry.content);
    const prev = existsSync(abs) ? normalize(readFileSync(abs, 'utf8')) : null;
    if (prev !== next) {
      if (check) {
        stale.push(entry.relPath);
      } else {
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, next, 'utf8');
        updated.push(entry.relPath);
      }
    } else {
      ok.push(entry.relPath);
    }
  }

  return { stale, updated, ok, total: docs.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const check = process.argv.includes('--check');
  const result = syncSkills({ check });
  for (const file of result.updated) console.log(`updated ${file}`);
  for (const file of result.ok) console.log(`ok      ${file}`);
  for (const file of result.stale) console.error(`stale   ${file}`);
  if (result.stale.length > 0) {
    console.error(`\n${result.stale.length} skill file(s) out of sync. Run: node dev/sync-skills.mjs`);
    process.exit(1);
  }
}
