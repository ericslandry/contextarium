import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const vscodeDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(vscodeDir, '..');
const bundledDir = join(vscodeDir, 'bundled');
const stagedLicense = join(vscodeDir, 'LICENSE');
const stagedChangelog = join(vscodeDir, 'CHANGELOG.md');

if (process.argv.includes('--clean')) {
  await rm(bundledDir, { recursive: true, force: true });
  await rm(stagedLicense, { force: true });
  await rm(stagedChangelog, { force: true });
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
  join(repoRoot, '.agents', 'skills'),
  join(bundledDir, 'skills'),
  { recursive: true },
);
await cp(
  join(repoRoot, 'docs', 'logo.svg'),
  join(bundledDir, 'logo.svg'),
);
await cp(
  join(repoRoot, 'docs', 'examples', 'about-contextarium.json'),
  join(bundledDir, 'examples', 'about-contextarium.json'),
);
await cp(join(repoRoot, 'LICENSE'), stagedLicense);
await cp(join(repoRoot, 'CHANGELOG.md'), stagedChangelog);

console.log('Staged runtime (including AUTHORING.md), skills, logo, example, LICENSE, and CHANGELOG.md into vscode/.');
