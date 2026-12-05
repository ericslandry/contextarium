#!/usr/bin/env node
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startStdioServer } from '../runtime/mcp.mjs';
import { runPushCli } from '../runtime/push.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function installAgyPlugin({
  pluginDir = join(homedir(), '.gemini', 'config', 'plugins', 'contextarium'),
  local = false,
} = {}) {
  const pkg = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
  const targetDir = resolve(pluginDir);
  mkdirSync(targetDir, { recursive: true });

  const pluginManifest = {
    name: 'contextarium',
    description: 'Spatial canvas MCP server and /cx* skills for Contextarium.',
    author: 'ericslandry',
    homepage: 'https://github.com/ericslandry/contextarium',
    repository: 'https://github.com/ericslandry/contextarium',
    managedBy: 'contextarium-cli',
    version: pkg.version || '0.0.0-dev',
  };
  writeFileSync(join(targetDir, 'plugin.json'), JSON.stringify(pluginManifest, null, 2) + '\n', 'utf8');

  const mcpServer = local
    ? { command: 'node', args: [join(packageRoot, 'runtime', 'mcp.mjs')] }
    : { command: 'npx', args: ['-y', 'contextarium'] };
  writeFileSync(join(targetDir, 'mcp_config.json'), JSON.stringify({ mcpServers: { contextarium: mcpServer } }, null, 2) + '\n', 'utf8');

  const logoSrc = join(packageRoot, 'docs', 'logo.svg');
  if (existsSync(logoSrc)) {
    const assetsDir = join(targetDir, 'assets');
    mkdirSync(assetsDir, { recursive: true });
    copyFileSync(logoSrc, join(assetsDir, 'logo.svg'));
  }

  const skills = [];
  const skillsSrc = join(packageRoot, '.agents', 'skills');
  if (existsSync(skillsSrc)) {
    const skillsDest = join(targetDir, 'skills');
    rmSync(skillsDest, { recursive: true, force: true });
    cpSync(skillsSrc, skillsDest, { recursive: true });
    for (const entry of readdirSync(skillsDest, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(join(skillsDest, entry.name, 'SKILL.md'))) {
        skills.push(entry.name);
      }
    }
    skills.sort();
  }

  return { pluginDir: targetDir, mcpServer, skills, version: pluginManifest.version };
}

function main() {
  const args = process.argv.slice(2);
  const first = args[0];

  if (!first || first === 'mcp') {
    startStdioServer();
    return;
  }
  if (first === '--version' || first === '-v') {
    const pkg = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
    console.log(pkg.version);
    return;
  }
  if (first === 'setup-agy') {
    let pluginDir;
    let local = false;
    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--dir' && i + 1 < args.length) pluginDir = args[++i];
      else if (args[i] === '--local') local = true;
    }
    const res = installAgyPlugin({ ...(pluginDir ? { pluginDir } : {}), local });
    console.log(`Installed Contextarium Antigravity plugin at ${res.pluginDir}`);
    console.log(`  MCP server: ${res.mcpServer.command} ${res.mcpServer.args.join(' ')}`);
    console.log(`  Skills (${res.skills.length}): ${res.skills.map(s => '/' + s).join(', ')}`);
    console.log('Ready in agy CLI, Antigravity IDE, and Antigravity App.');
    return;
  }
  if (first === '--help' || first === '-h' || first === 'help') {
    console.log(`Contextarium CLI & MCP Server

Usage:
  npx -y contextarium                 Start the zero-dependency stdio MCP server
  npx -y contextarium setup-agy       Install MCP server + /cx* skills for agy CLI & Antigravity
  npx -y contextarium mcp             Start the zero-dependency stdio MCP server
  npx -y contextarium pr [num|--once] Watch a GitHub PR live (0 AI calls)
  npx -y contextarium diff [ref]      Map a local git diff onto the canvas
  npx -y contextarium bridge <subcmd> Manage/run persistent .bridge.json watchers
  npx -y contextarium export-html     Export the live canvas to standalone HTML
  npx -y contextarium <inspect|commit|card|control|status|graph> [...]
`);
    return;
  }
  runPushCli(args).catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
