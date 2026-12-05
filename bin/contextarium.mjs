#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { startStdioServer } from '../runtime/mcp.mjs';
import { runPushCli } from '../runtime/push.mjs';

const args = process.argv.slice(2);
const first = args[0];

if (!first || first === 'mcp') {
  startStdioServer();
} else if (first === '--version' || first === '-v') {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  console.log(pkg.version);
} else if (first === '--help' || first === '-h' || first === 'help') {
  console.log(`Contextarium CLI & MCP Server

Usage:
  npx -y contextarium                 Start the zero-dependency stdio MCP server
  npx -y contextarium mcp             Start the zero-dependency stdio MCP server
  npx -y contextarium pr [num|--once] Watch a GitHub PR live (0 AI calls)
  npx -y contextarium diff [ref]      Map a local git diff onto the canvas
  npx -y contextarium bridge <subcmd> Manage/run persistent .bridge.json watchers
  npx -y contextarium export-html     Export the live canvas to standalone HTML
  npx -y contextarium <inspect|commit|card|control|status|graph> [...]
`);
} else {
  runPushCli(args).catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}
