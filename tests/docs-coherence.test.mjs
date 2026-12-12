import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { syncSkills } from '../dev/sync-skills.mjs';
import { exportStandaloneHtml, stripModuleGlue } from '../runtime/export-html.mjs';
import { MCP_TOOLS } from '../runtime/mcp.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

function stripFencedCode(markdown) {
  return String(markdown).replace(/^```[\s\S]*?^```/gm, '');
}

function githubSlug(headingText) {
  return headingText
    .trim()
    .toLowerCase()
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/ /g, '-');
}

function collectHeadingSlugs(markdown) {
  const clean = stripFencedCode(markdown);
  const counts = new Map();
  const slugs = new Set();
  for (const line of clean.split(/\r?\n/)) {
    const match = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const base = githubSlug(match[1]);
    if (!base) continue;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    slugs.add(seen === 0 ? base : `${base}-${seen}`);
  }
  return slugs;
}

function extractRelativeLinks(markdown) {
  const clean = stripFencedCode(markdown);
  const links = [];
  const mdLinkRe = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of clean.matchAll(mdLinkRe)) {
    links.push(match[1]);
  }
  const htmlAttrRe = /\b(?:href|src)=["']([^"']+)["']/g;
  for (const match of clean.matchAll(htmlAttrRe)) {
    links.push(match[1]);
  }
  return links.filter(target =>
    target &&
    !target.startsWith('http://') &&
    !target.startsWith('https://') &&
    !target.startsWith('mailto:') &&
    !target.startsWith('command:') &&
    !target.startsWith('data:') &&
    !target.startsWith('ghapp://')
  );
}

async function listTrackedMarkdownFiles() {
  const files = [
    join(repoRoot, 'README.md'),
    join(repoRoot, 'AGENTS.md'),
    join(repoRoot, 'SECURITY.md'),
    join(repoRoot, 'vscode', 'README.md'),
    join(repoRoot, 'vscode', 'README.openvsx.md'),
    join(repoRoot, 'runtime', 'AUTHORING.md'),
  ];
  for (const docDir of [join(repoRoot, 'docs'), join(repoRoot, 'docs', 'tools')]) {
    if (!existsSync(docDir)) continue;
    for (const entry of await readdir(docDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        files.push(join(docDir, entry.name));
      }
    }
  }
  for (const skillRoot of [join(repoRoot, 'skills'), join(repoRoot, '.agents', 'skills')]) {
    for (const entry of await readdir(skillRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillFile = join(skillRoot, entry.name, 'SKILL.md');
      if (existsSync(skillFile)) files.push(skillFile);
    }
  }
  return files;
}

function extractNarration(html) {
  const match = html.match(/<script\s+id="contextarium-narration">\s*window\.__CONTEXTARIUM_NARRATION__\s*=\s*([\s\S]*?);\s*<\/script>/);
  if (!match) return null;
  return JSON.parse(match[1]);
}

test('markdown links and heading anchors resolve cleanly without pointing to deleted explainer.html', async () => {
  assert.equal(existsSync(join(repoRoot, 'docs', 'explainer.html')), false, 'docs/explainer.html must stay deleted');
  const mdFiles = await listTrackedMarkdownFiles();
  const headingCache = new Map();

  for (const filePath of mdFiles) {
    const content = await readFile(filePath, 'utf8');
    if (!filePath.endsWith('ROADMAP.md')) {
      assert.doesNotMatch(content, /docs\/explainer\.html\b/, `${filePath} must not link to deleted docs/explainer.html`);
    }
    const baseDir = dirname(filePath);
    for (const target of extractRelativeLinks(content)) {
      const [rawPath, rawAnchor] = target.split('#');
      const resolved = rawPath ? resolve(baseDir, rawPath) : filePath;
      assert.ok(existsSync(resolved), `${filePath}: broken relative link target "${target}" -> ${resolved}`);
      if (rawAnchor && resolved.endsWith('.md')) {
        let slugs = headingCache.get(resolved);
        if (!slugs) {
          slugs = collectHeadingSlugs(await readFile(resolved, 'utf8'));
          headingCache.set(resolved, slugs);
        }
        assert.ok(
          slugs.has(rawAnchor),
          `${filePath}: missing heading anchor "#${rawAnchor}" in ${resolved} (available: ${[...slugs].join(', ')})`,
        );
      }
    }
  }
});

test('skill, command, and MCP tool catalogs stay in parity with docs', async () => {
  const copilotDoc = await readFile(join(repoRoot, 'docs', 'tools', 'copilot-app.md'), 'utf8');
  const copilotSkills = (await readdir(join(repoRoot, 'skills'), { withFileTypes: true }))
    .filter(e => e.isDirectory() && existsSync(join(repoRoot, 'skills', e.name, 'SKILL.md')))
    .map(e => e.name)
    .sort();
  for (const skill of copilotSkills) {
    assert.ok(copilotDoc.includes(`/${skill}`), `docs/tools/copilot-app.md missing skill /${skill}`);
  }

  const agyDoc = await readFile(join(repoRoot, 'docs', 'tools', 'antigravity.md'), 'utf8');
  const agySkills = (await readdir(join(repoRoot, '.agents', 'skills'), { withFileTypes: true }))
    .filter(e => e.isDirectory() && existsSync(join(repoRoot, '.agents', 'skills', e.name, 'SKILL.md')))
    .map(e => e.name)
    .sort();
  for (const skill of agySkills) {
    assert.ok(agyDoc.includes(`/${skill}`), `docs/tools/antigravity.md missing skill /${skill}`);
  }

  const mcpDoc = await readFile(join(repoRoot, 'docs', 'MCP.md'), 'utf8');
  for (const tool of MCP_TOOLS) {
    assert.ok(mcpDoc.includes(`\`${tool.name}\``), `docs/MCP.md missing MCP tool ${tool.name}`);
  }

  const vsManifest = JSON.parse(await readFile(join(repoRoot, 'vscode', 'package.json'), 'utf8'));
  const vsGuide = await readFile(join(repoRoot, 'docs', 'tools', 'vscode.md'), 'utf8');
  const vsReadme = await readFile(join(repoRoot, 'vscode', 'README.md'), 'utf8');
  const vsOpenVsxReadme = await readFile(join(repoRoot, 'vscode', 'README.openvsx.md'), 'utf8');

  const chatCommands = vsManifest.contributes.chatParticipants[0].commands.map(c => c.name);
  for (const cmd of chatCommands) {
    assert.ok(vsGuide.includes(`/${cmd}`), `docs/tools/vscode.md missing @contextarium /${cmd}`);
  }
  const paletteTitles = new Set(vsManifest.contributes.commands.map(c => c.title));
  const toolDocs = [];
  for (const entry of await readdir(join(repoRoot, 'docs', 'tools'), { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.md')) {
      toolDocs.push([`docs/tools/${entry.name}`, await readFile(join(repoRoot, 'docs', 'tools', entry.name), 'utf8')]);
    }
  }
  for (const [label, doc] of [
    ['vscode/README.md', vsReadme],
    ['vscode/README.openvsx.md', vsOpenVsxReadme],
    ['docs/MCP.md', mcpDoc],
    ...toolDocs,
  ]) {
    for (const match of doc.matchAll(/`(Contextarium: [^`]+)`/g)) {
      assert.ok(paletteTitles.has(match[1]), `${label} references unknown Command Palette command "${match[1]}"`);
    }
  }
});

test('runtime defaults, walkthroughs, and docs remain host-isolated and free of stale dismiss behavior', async () => {
  const indexHtml = await readFile(join(repoRoot, 'runtime', 'index.html'), 'utf8');
  for (const forbidden of [/Ask Copilot/i, /Copilot updates/i, /in Copilot chat/i]) {
    assert.doesNotMatch(indexHtml, forbidden, `runtime/index.html leaked host-specific phrase ${forbidden}`);
  }

  const spatialJs = await readFile(join(repoRoot, 'runtime', 'spatial', 'host-copy.mjs'), 'utf8');
  const genericBlock = spatialJs.match(/generic:\s*\{[\s\S]*?\n\s*\},/)?.[0] ?? '';
  assert.ok(genericBlock.length > 0, 'HOST_COPY.generic must exist in runtime/spatial/host-copy.mjs');
  for (const forbidden of [/Ask Copilot/i, /Copilot updates/i, /in Copilot chat/i]) {
    assert.doesNotMatch(genericBlock, forbidden, `HOST_COPY.generic leaked host-specific phrase ${forbidden}`);
  }

  const vsManifest = JSON.parse(await readFile(join(repoRoot, 'vscode', 'package.json'), 'utf8'));
  assert.equal(vsManifest.contributes.walkthroughs.length, 2);
  for (const walkthrough of vsManifest.contributes.walkthroughs) {
    for (const step of walkthrough.steps) {
      const text = `${step.title}\n${step.description}`;
      assert.ok(
        !(text.includes('Antigravity') && text.includes('@contextarium')),
        `Walkthrough step ${step.id} mixes Antigravity and @contextarium instructions`,
      );
    }
  }

  const mdFiles = (await listTrackedMarkdownFiles()).filter(filePath => !filePath.endsWith('ROADMAP.md'));
  for (const filePath of mdFiles) {
    const content = await readFile(filePath, 'utf8');
    for (const stale of [/dims the panel/i, /signals Copilot to prune/i, /pin\/dismiss/i]) {
      assert.doesNotMatch(content, stale, `${filePath} contains stale dismiss wording (${stale})`);
    }
  }

  const toolGuideFiles = (await readdir(join(repoRoot, 'docs', 'tools'), { withFileTypes: true }))
    .filter(e => e.isFile() && e.name.endsWith('.md'))
    .map(e => join(repoRoot, 'docs', 'tools', e.name));
  const noEmdashFiles = [
    join(repoRoot, 'README.md'),
    join(repoRoot, 'docs', 'MCP.md'),
    join(repoRoot, 'docs', 'CLI.md'),
    join(repoRoot, 'docs', 'ADVANCED.md'),
    ...toolGuideFiles,
    join(repoRoot, 'vscode', 'README.md'),
    join(repoRoot, 'vscode', 'README.openvsx.md'),
    join(repoRoot, 'docs', 'examples', 'index.html'),
  ];
  for (const filePath of noEmdashFiles) {
    const content = await readFile(filePath, 'utf8');
    assert.doesNotMatch(content, /—/, `${filePath} must not contain emdashes`);
  }

  const examplesDir = join(repoRoot, 'docs', 'examples');
  for (const entry of await readdir(examplesDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const content = await readFile(join(examplesDir, entry.name), 'utf8');
    for (const stale of [/dims the panel/i, /signals Copilot to prune/i, /pin\/dismiss/i]) {
      assert.doesNotMatch(content, stale, `${entry.name} contains stale dismiss wording (${stale})`);
    }
  }
});

test('docs/examples/ HTML explainers and gallery index.html stay in sync with JSON and runtime', async () => {
  const spatialSource = await readFile(join(repoRoot, 'runtime', 'spatial.mjs'), 'utf8');
  assert.equal(
    stripModuleGlue(spatialSource),
    stripModuleGlue(spatialSource.replace(/\r?\n/g, '\r\n')),
    'stripModuleGlue must produce identical output for LF and CRLF inputs',
  );

  const examplesDir = join(repoRoot, 'docs', 'examples');
  const entries = await readdir(examplesDir, { withFileTypes: true });
  const jsonFiles = entries.filter(e => e.isFile() && e.name.endsWith('.json')).map(e => e.name).sort();
  const htmlFiles = entries.filter(e => e.isFile() && e.name.endsWith('.html') && e.name !== 'index.html').map(e => e.name).sort();

  assert.deepEqual(
    htmlFiles,
    jsonFiles.map(name => name.replace(/\.json$/, '.html')),
    'Every example JSON must have a matching HTML explainer and vice versa',
  );

  const galleryHtml = await readFile(join(examplesDir, 'index.html'), 'utf8');
  assert.ok(!galleryHtml.includes('__CONTEXTARIUM_STANDALONE__'), 'docs/examples/index.html should be the lightweight gallery landing page');

  for (const jsonName of jsonFiles) {
    const base = jsonName.slice(0, -5);
    const htmlName = `${base}.html`;
    const doc = JSON.parse(await readFile(join(examplesDir, jsonName), 'utf8'));
    const actualHtml = (await readFile(join(examplesDir, htmlName), 'utf8')).replace(/\r\n/g, '\n');
    const narration = extractNarration(actualHtml);
    const beatCount = Array.isArray(doc.beats) ? doc.beats.length : 0;

    if (beatCount > 0) {
      assert.ok(narration && typeof narration.src === 'string' && narration.src.startsWith('data:audio/mpeg;base64,'), `${htmlName} must embed neural MP3 narration`);
      assert.equal(narration.beats?.length, beatCount, `${htmlName} narration beat count must match ${jsonName}`);
    } else {
      assert.equal(narration, null, `${htmlName} has 0 beats and should not embed narration`);
    }

    const expectedHtml = (await exportStandaloneHtml(doc, narration)).replace(/\r\n/g, '\n');
    assert.equal(actualHtml, expectedHtml, `${htmlName} drifted from ${jsonName} or runtime; run node dev/sync-examples.mjs`);

    assert.ok(galleryHtml.includes(`href="${htmlName}"`), `docs/examples/index.html missing link to ${htmlName}`);
    assert.ok(galleryHtml.includes(`href="${jsonName}"`), `docs/examples/index.html missing link to ${jsonName}`);
  }

  for (const attr of [...galleryHtml.matchAll(/\b(?:href|src)=["']([^"']+)["']/g), ...galleryHtml.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)]) {
    const target = attr[1];
    if (!target || /^(https?:|data:|mailto:|#)/.test(target)) continue;
    const resolved = resolve(examplesDir, target.split('#')[0]);
    assert.ok(existsSync(resolved), `docs/examples/index.html asset link broken: ${target} -> ${resolved}`);
  }
});

test('bundled skills/ and .agents/skills/ stay in sync with dev/skills-source/catalog.mjs', () => {
  const result = syncSkills({ root: repoRoot, check: true });
  assert.deepEqual(result.stale, [], `Skill files out of sync (run node dev/sync-skills.mjs): ${result.stale.join(', ')}`);
  assert.ok(result.ok.length >= 15);
});

test('narration cloud-TTS confirmation and AI token usage disclaimers are prominent across skills and docs', async () => {
  for (const skillPath of ['skills/cx-narrate/SKILL.md', '.agents/skills/cx-narrate/SKILL.md']) {
    const content = await readFile(join(repoRoot, skillPath), 'utf8');
    assert.match(content, /edge-tts/, `${skillPath} must mention edge-tts cloud service`);
    assert.match(content, /confirm/i, `${skillPath} must require user confirmation before cloud TTS`);
  }
  const readme = await readFile(join(repoRoot, 'README.md'), 'utf8');
  assert.match(readme, /AI usage, costs & cloud narration/);
  assert.match(readme, /edge-tts/);
  assert.match(readme, /consume tokens/i);
  const sec = await readFile(join(repoRoot, 'SECURITY.md'), 'utf8');
  assert.match(sec, /Optional cloud TTS/);
  assert.match(sec, /edge-tts/);
});
