import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workloads as benchmarkWorkloads } from '../background-model-plan.mjs';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const canonicalPromptPath = resolve(repoRoot, 'test-results/hill-climb/prompt.md');

const DEFAULT_ELEVATOR_PITCH_PROMPT = [
  '/cx Create an enticing, elevator-pitch introductory tutorial that makes someone want to try Contextarium.',
  '',
  'Audience:',
  '- Developers who already use agentic IDEs and CLIs (no need to explain what AI coding agents are).',
  '',
  'Core message:',
  '- Focus on one simple premise: linear chat scrolls away, burying great explanations and mental models under newer messages. Contextarium gives your session a persistent spatial canvas right beside your chat that updates and grows in place as you talk, so understanding stays in sight.',
  '- Use multiple connected panels to concretely illustrate this contrast—show how an idea gets lost in scrollback versus how it takes shape and evolves across turns on the canvas.',
  '',
  'Tone & scope:',
  '- Keep it approachable, visual, and jargon-free—this is an elevator pitch, not a technical architecture doc.',
  '- Do NOT include tool-specific setup or integrations (Copilot, VS Code, Antigravity, etc.—those will be a separate tutorial).',
  '- Do NOT mention secondary features or skills (labs, PR sync, zero-AI bridges, exports, saved boards, narration, etc.).',
  '- Do NOT include internal implementation details (protocols, revision fencing, state synchronization, etc.).',
].join('\n');

export function loadCanonicalPrompt(promptPath = canonicalPromptPath) {
  try {
    if (existsSync(promptPath)) {
      const text = readFileSync(promptPath, 'utf8')
        .split(/\r?\n/)
        .map(line => line.replace(/^ {4}/, '').trimEnd())
        .join('\n')
        .trim();
      if (text) return text;
    }
  } catch {}
  return DEFAULT_ELEVATOR_PITCH_PROMPT;
}

const ELEVATOR_PITCH_FORBIDDEN_PATTERNS = [
  { label: 'Copilot', pattern: /\bcopilot\b/i },
  { label: 'VS Code', pattern: /\bvs\s*code\b|\bvisual studio code\b/i },
  { label: 'Antigravity', pattern: /\bantigravity\b/i },
  { label: 'Claude Code', pattern: /\bclaude code\b/i },
  { label: 'PR sync', pattern: /\bpr\s+sync\b|\bpull request\s+sync\b|\b\/cx-pr\b/i },
  { label: 'zero-AI bridge', pattern: /\bzero-?ai\b|\bloopback\s+bridge\b|\b\/cx-bridge\b/i },
  { label: 'saved boards', pattern: /\bsaved\s+boards?\b|\b\/cx-boards\b/i },
  { label: 'narration', pattern: /\bnarration\b|\bedge-tts\b|\b\/cx-narrate\b/i },
  { label: 'HTML export', pattern: /\bhtml\s+export\b|\boffline\s+export\b/i },
  { label: 'revision fencing', pattern: /\brevision\s+fencing\b|\bfreshness\s+fencing\b|\bstate\s+synchronization\b/i },
  { label: 'MCP / SSE protocol', pattern: /\bmcp\b|\bsse\b|\bjson-?rpc\b/i },
];

export const elevatorPitchWorkload = {
  id: 'elevator-pitch',
  title: 'Contextarium Elevator Pitch (Multi-Panel)',
  sourcePath: 'test-results/hill-climb/prompt.md',
  get intent() {
    return loadCanonicalPrompt();
  },
  check: 'Multiple connected panels concretely contrast linear scrollback loss vs. persistent spatial canvas evolution; approachable and jargon-free; no tool-specific setup, secondary skills/features, or internal protocol jargon.',
  minPanels: 3,
  expectLinks: true,
  expectBeats: true,
  forbiddenPatterns: ELEVATOR_PITCH_FORBIDDEN_PATTERNS,
};

export const workloads = [
  elevatorPitchWorkload,
  ...benchmarkWorkloads.map(entry => ({
    ...entry,
    title: entry.id.replace(/(^|-)([a-z])/g, (_, sep, ch) => (sep ? ' ' : '') + ch.toUpperCase()),
  })),
];

export function getWorkload(id) {
  const match = workloads.find(entry => entry.id === id);
  if (!match) {
    throw new Error(`Unknown hill-climb workload "${id}". Known workloads: ${workloads.map(w => w.id).join(', ')}`);
  }
  return match;
}

function stripTags(html) {
  return String(html ?? '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function checkScopeCompliance(workspaceDoc, workload) {
  const patterns = workload?.forbiddenPatterns;
  if (!Array.isArray(patterns) || !patterns.length) {
    return { checked: false, passed: true, violations: [] };
  }
  const corpusParts = [];
  for (const comp of workspaceDoc?.compositions ?? []) {
    if (comp?.title) corpusParts.push(String(comp.title));
    if (comp?.html) corpusParts.push(stripTags(comp.html));
    if (comp?.narration) corpusParts.push(String(comp.narration));
  }
  for (const beat of workspaceDoc?.beats ?? []) {
    if (beat?.caption) corpusParts.push(String(beat.caption));
    if (beat?.narration) corpusParts.push(String(beat.narration));
  }
  for (const link of workspaceDoc?.links ?? []) {
    if (link?.label) corpusParts.push(String(link.label));
  }
  const corpus = corpusParts.join('\n');
  const violations = [];
  for (const { label, pattern } of patterns) {
    const match = corpus.match(pattern);
    if (match) {
      violations.push({ label, matched: match[0] });
    }
  }
  return {
    checked: true,
    passed: violations.length === 0,
    violations,
  };
}
