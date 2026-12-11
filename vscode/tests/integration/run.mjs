import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTests } from '@vscode/test-electron';

const here = dirname(fileURLToPath(import.meta.url));
const extensionDevelopmentPath = resolve(here, '..', '..');
const extensionTestsPath = resolve(here, 'suite.cjs');
const tempRoot = await mkdtemp(join(tmpdir(), 'contextarium-vscode-e2e-'));
const tempHome = join(tempRoot, 'contextarium-home');
const tempWorkspace = join(tempRoot, 'workspace');
const { mkdirSync } = await import('node:fs');
mkdirSync(tempHome, { recursive: true });
mkdirSync(tempWorkspace, { recursive: true });
delete process.env.ELECTRON_RUN_AS_NODE;

try {
  await runTests({
    extensionDevelopmentPath,
    extensionTestsPath,
    cachePath: join(extensionDevelopmentPath, '.vscode-test'),
    launchArgs: [
      tempWorkspace,
      '--disable-gpu',
      '--disable-extensions',
      '--disable-workspace-trust',
    ],
    extensionTestsEnv: {
      CONTEXTARIUM_HOME: tempHome,
      CONTEXTARIUM_BRIDGE_REGISTRY: join(tempHome, 'active-bridge.json'),
    },
  });
} finally {
  await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
}
