import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const vscodeDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(vscodeDir, '..');
const bundledDir = join(vscodeDir, 'bundled');
const stagedLicense = join(vscodeDir, 'LICENSE');

if (process.argv.includes('--clean')) {
  await rm(bundledDir, { recursive: true, force: true });
  await rm(stagedLicense, { force: true });
  console.log('Cleaned staged VS Code package files.');
  process.exit(0);
}

await rm(bundledDir, { recursive: true, force: true });
await mkdir(join(bundledDir, 'examples'), { recursive: true });

await cp(join(repoRoot, 'runtime'), join(bundledDir, 'runtime'), {
  recursive: true,
  filter: src => !src.includes('__pycache__') && !src.endsWith('.pyc'),
});
await cp(
  join(repoRoot, 'examples', 'about-contextarium.json'),
  join(bundledDir, 'examples', 'about-contextarium.json'),
);
await cp(
  join(repoRoot, 'skills', 'contextarium', 'SKILL.md'),
  join(bundledDir, 'SKILL.md'),
);
await cp(join(repoRoot, 'LICENSE'), stagedLicense);

console.log('Staged runtime, example, authoring guide, and LICENSE into vscode/bundled/.');
