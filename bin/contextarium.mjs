#!/usr/bin/env node
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStdioServer } from '../runtime/mcp.mjs';
import { runPushCli } from '../runtime/push.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function isEntrypoint(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    const a = realpathSync(fileURLToPath(metaUrl));
    const b = realpathSync(process.argv[1]);
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch {
    return false;
  }
}

const SKILL_TARGET_DIRS = {
  codex: () => [join(homedir(), '.agents', 'skills')],
  gemini: () => [join(homedir(), '.agents', 'skills')],
  claude: () => [join(homedir(), '.claude', 'skills')],
  grok: () => [join(homedir(), '.grok', 'skills')],
  devin: () => [join(homedir(), '.config', 'devin', 'skills')],
  all: () => [join(homedir(), '.agents', 'skills'), join(homedir(), '.claude', 'skills')],
};

function listBundledSkillNames() {
  const skillsSrc = join(packageRoot, '.agents', 'skills');
  if (!existsSync(skillsSrc)) return [];
  const names = [];
  for (const entry of readdirSync(skillsSrc, { withFileTypes: true })) {
    if (entry.isDirectory() && existsSync(join(skillsSrc, entry.name, 'SKILL.md'))) {
      names.push(entry.name);
    }
  }
  return names.sort();
}

export function installCliSkills({
  target = 'all',
  dir = null,
  uninstall = false,
} = {}) {
  const skillsSrc = join(packageRoot, '.agents', 'skills');
  const bundledSkills = listBundledSkillNames();
  let dirs;
  if (dir) {
    dirs = [resolve(dir)];
  } else {
    const key = String(target || 'all').toLowerCase();
    if (!Object.hasOwn(SKILL_TARGET_DIRS, key)) {
      throw new Error(`Unknown skills target "${target}". Expected codex, claude, gemini, grok, devin, all, or --dir <path>.`);
    }
    dirs = SKILL_TARGET_DIRS[key]();
  }
  const uniqueDirs = [...new Set(dirs.map(d => resolve(d)))];

  if (uninstall) {
    const removed = [];
    for (const destRoot of uniqueDirs) {
      for (const name of bundledSkills) {
        const destSkill = join(destRoot, name);
        if (existsSync(destSkill)) {
          rmSync(destSkill, { recursive: true, force: true });
          removed.push(destSkill);
        }
      }
    }
    return { action: 'uninstalled', dirs: uniqueDirs, skills: bundledSkills, removed };
  }

  for (const destRoot of uniqueDirs) {
    mkdirSync(destRoot, { recursive: true });
    for (const name of bundledSkills) {
      const destSkill = join(destRoot, name);
      rmSync(destSkill, { recursive: true, force: true });
      cpSync(join(skillsSrc, name), destSkill, { recursive: true });
    }
  }
  return { action: 'installed', dirs: uniqueDirs, skills: bundledSkills };
}

export function installAgyPlugin({
  pluginDir = join(homedir(), '.gemini', 'config', 'plugins', 'contextarium'),
  local = false,
} = {}) {
  const pkg = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
  const targetDir = resolve(pluginDir);
  mkdirSync(targetDir, { recursive: true });

  const logoSrc = join(packageRoot, 'docs', 'logo.svg');
  const hasLogo = existsSync(logoSrc);
  const pluginManifest = {
    name: 'contextarium',
    version: pkg.version || '0.0.0-dev',
    description: 'Spatial canvas MCP server and /cx* skills for Contextarium.',
    author: 'ericslandry',
    ...(hasLogo ? { logo: 'assets/logo.svg' } : {}),
    homepage: 'https://github.com/ericslandry/contextarium',
    repository: 'https://github.com/ericslandry/contextarium',
  };
  writeFileSync(join(targetDir, 'plugin.json'), JSON.stringify(pluginManifest, null, 2) + '\n', 'utf8');
  writeFileSync(
    join(targetDir, '.contextarium-managed.json'),
    JSON.stringify({ managedBy: 'contextarium-cli', version: pluginManifest.version }, null, 2) + '\n',
    'utf8',
  );

  const mcpServer = local
    ? { command: 'node', args: [join(packageRoot, 'runtime', 'mcp.mjs')] }
    : { command: 'npx', args: ['-y', 'contextarium'] };
  writeFileSync(join(targetDir, 'mcp_config.json'), JSON.stringify({ mcpServers: { contextarium: mcpServer } }, null, 2) + '\n', 'utf8');

  if (hasLogo) {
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
  if (first === 'setup-skills') {
    let target = null;
    let dir = null;
    let uninstall = false;
    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--dir' && i + 1 < args.length) dir = args[++i];
      else if (args[i] === '--uninstall' || args[i] === '--remove') uninstall = true;
      else if (!args[i].startsWith('-') && !target) target = args[i];
    }
    const res = installCliSkills({ target: target || 'all', dir, uninstall });
    if (res.action === 'uninstalled') {
      console.log(`Removed ${res.removed.length} Contextarium skill folder(s) from ${res.dirs.join(', ')}`);
    } else {
      console.log(`Installed ${res.skills.length} Contextarium skills into:`);
      for (const d of res.dirs) console.log(`  ${d}`);
      console.log(`  Skills: ${res.skills.join(', ')}`);
      console.log('Restart your CLI session to load the skills (Codex: $cx-brief or /skills · Claude Code: /cx-brief · Gemini CLI: /skills list).');
    }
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
  npx -y contextarium                                  Start the zero-dependency stdio MCP server
  npx -y contextarium setup-skills [codex|claude|gemini|grok|devin|all] [--dir <path>] [--uninstall]
                                                       Install/remove the 7 cx* skills for Codex, Claude Code, Gemini, Grok, and Devin CLIs
  npx -y contextarium setup-agy                        Install full Antigravity plugin (MCP server + /cx* skills + logo)
  npx -y contextarium mcp                              Start the zero-dependency stdio MCP server
  npx -y contextarium pr [num|--once] Watch a GitHub PR live (0 AI calls)
  npx -y contextarium diff [ref]      Map a local git diff onto the canvas
  npx -y contextarium bridge <subcmd> Manage/run persistent .bridge.json watchers
  npx -y contextarium export-html     Export the live canvas to standalone HTML
  npx -y contextarium <inspect|commit|card|control|compose|status|graph> [...]
`);
    return;
  }
  runPushCli(args).catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}

if (isEntrypoint(import.meta.url)) {
  main();
}
