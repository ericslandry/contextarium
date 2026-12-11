const assert = require('node:assert/strict');
const fs = require('node:fs');
const vscode = require('vscode');

const EXPECTED_COMMANDS = [
  'contextarium.openCanvas',
  'contextarium.openExample',
  'contextarium.clearCanvas',
  'contextarium.stopPrWatch',
  'contextarium.saveBoard',
  'contextarium.switchBoard',
  'contextarium.deleteBoard',
  'contextarium.toggleBridge',
  'contextarium.setupAntigravity',
  'contextarium.cancelComposition',
];

async function run() {
  const ext = vscode.extensions.getExtension('ericslandry.contextarium');
  assert.ok(ext, 'Expected ericslandry.contextarium extension to be discovered by VS Code Extension Host');
  await ext.activate();
  assert.equal(ext.isActive, true, 'Extension should be active after activation');

  const registered = new Set(await vscode.commands.getCommands(true));
  for (const cmd of EXPECTED_COMMANDS) {
    assert.ok(registered.has(cmd), `Missing registered VS Code command: ${cmd}`);
  }

  // Open the example canvas webview panel cleanly without errors.
  await vscode.commands.executeCommand('contextarium.openExample');

  // Toggle loopback bridge ON -> verifies isolated active-bridge.json registry entry creation.
  const registryPath = process.env.CONTEXTARIUM_BRIDGE_REGISTRY;
  assert.ok(registryPath, 'CONTEXTARIUM_BRIDGE_REGISTRY should be set for integration isolation');

  const enabledStatus = await vscode.commands.executeCommand('contextarium.toggleBridge');
  assert.equal(enabledStatus?.enabled, true, 'toggleBridge should enable loopback bridge');
  assert.ok(typeof enabledStatus?.url === 'string' && enabledStatus.url.startsWith('http://127.0.0.1:'));
  assert.equal(fs.existsSync(registryPath), true, 'active-bridge.json should be written when bridge is enabled');
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  assert.ok(registry.windows && typeof registry.windows === 'object' && Object.keys(registry.windows).length >= 1, 'registry should track the active window');

  // Save and delete a named board inside isolated CONTEXTARIUM_HOME, then clear canvas.
  const saved = await vscode.commands.executeCommand('contextarium.saveBoard', 'integration-check');
  assert.equal(saved?.name, 'integration-check');
  assert.ok(saved?.panelCount >= 1);
  const deleted = await vscode.commands.executeCommand('contextarium.deleteBoard', 'integration-check');
  assert.equal(deleted?.deleted, true);

  // Toggle loopback bridge OFF -> revokes token and clears isolated registry.
  const disabledStatus = await vscode.commands.executeCommand('contextarium.toggleBridge');
  assert.equal(disabledStatus?.enabled, false, 'toggleBridge second call should disable loopback bridge');
  assert.equal(fs.existsSync(registryPath), false, 'active-bridge.json should be removed when last bridge disables');

  await vscode.commands.executeCommand('contextarium.clearCanvas');
}

module.exports = { run };
