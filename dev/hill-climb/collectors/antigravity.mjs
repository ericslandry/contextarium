import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { calculateReferenceCost, loadPriceCatalog, normalizeModelIdentity } from '../pricing.mjs';

export function defaultAntigravityBrainDir() {
  return process.env.ANTIGRAVITY_BRAIN_DIR
    || join(homedir(), '.gemini', 'antigravity', 'brain');
}

export function transcriptPathFor(conversationId, brainDir = defaultAntigravityBrainDir()) {
  return join(brainDir, String(conversationId), '.system_generated', 'logs', 'transcript.jsonl');
}

function parseIsoMs(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ms = Date.parse(value.trim());
  return Number.isFinite(ms) ? ms : null;
}

function parseGenericTimestamps(content) {
  const text = String(content ?? '');
  const createdMatch = text.match(/^Created At:\s*(.+)$/m);
  const completedMatch = text.match(/^Completed At:\s*(.+)$/m);
  return {
    createdAt: createdMatch ? parseIsoMs(createdMatch[1]) : null,
    completedAt: completedMatch ? parseIsoMs(completedMatch[1]) : null,
  };
}

function parseChildConversationIds(content) {
  const text = String(content ?? '');
  const ids = new Set();
  for (const pattern of [
    /"conversationId"\s*:\s*"([0-9a-f-]{8,})"/gi,
    /conversationId['"\s:=]+([0-9a-f-]{8,})/gi,
    /conversation:\/\/([0-9a-f-]{8,})/gi,
  ]) {
    for (const match of text.matchAll(pattern)) {
      if (match[1]) ids.add(match[1]);
    }
  }
  return [...ids];
}

export function parseTranscriptLines(rawText) {
  const entries = [];
  for (const line of String(rawText ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      entries.push(JSON.parse(trimmed));
    } catch {}
  }
  return entries;
}

export function summarizeTranscriptEntries(entries, {
  conversationId = null,
  parentId = null,
  role = 'agent',
  requestedModel = null,
  startStepIndex = 0,
  endStepIndex = Infinity,
} = {}) {
  const filtered = entries.filter(entry => {
    const idx = Number(entry?.step_index);
    if (!Number.isFinite(idx)) return true;
    return idx >= startStepIndex && idx <= endStepIndex;
  });

  const models = [];
  const seenModels = new Set();
  const catalog = loadPriceCatalog();
  const tokens = {
    input: 0,
    cacheRead: 0,
    cacheWrite: null,
    output: 0,
    reasoning: null,
    plannerCalls: 0,
  };
  let costUsd = 0;
  let costMeasuredCalls = 0;
  let costUnavailableCalls = 0;
  let costPartialCalls = 0;
  const toolCalls = [];
  const discoveredChildren = new Set();
  const commitEvents = [];
  let inspectBytes = 0;

  let startedAt = null;
  let completedAt = null;
  let firstUserAt = null;
  let lastPlannerWithoutToolsAt = null;

  for (let i = 0; i < filtered.length; i++) {
    const entry = filtered[i];
    const stepAt = parseIsoMs(entry?.created_at);
    if (stepAt !== null) {
      startedAt = startedAt === null ? stepAt : Math.min(startedAt, stepAt);
      completedAt = completedAt === null ? stepAt : Math.max(completedAt, stepAt);
    }

    if (entry?.type === 'USER_INPUT' && firstUserAt === null && stepAt !== null) {
      firstUserAt = stepAt;
    }

    if (entry?.type === 'PLANNER_RESPONSE') {
      tokens.plannerCalls += 1;
      if (typeof entry.model === 'string' && entry.model && !seenModels.has(entry.model)) {
        seenModels.add(entry.model);
        models.push(entry.model);
      }
      if (Number.isFinite(entry.input_tokens)) tokens.input += entry.input_tokens;
      if (Number.isFinite(entry.cache_read_tokens)) tokens.cacheRead += entry.cache_read_tokens;
      if (Number.isFinite(entry.output_tokens)) tokens.output += entry.output_tokens;

      if (typeof entry.model === 'string' && entry.model) {
        const callCost = calculateReferenceCost({
          model: entry.model,
          uncachedInput: Number.isFinite(entry.input_tokens) ? entry.input_tokens : 0,
          cacheRead: Number.isFinite(entry.cache_read_tokens) ? entry.cache_read_tokens : 0,
          outputIncludingReasoning: Number.isFinite(entry.output_tokens) ? entry.output_tokens : 0,
          date: entry.created_at ?? null,
          catalog,
        });
        if (callCost.status === 'measured_reference' && Number.isFinite(callCost.usd)) {
          costUsd += callCost.usd;
          costMeasuredCalls += 1;
        } else if (callCost.status === 'partial' && Number.isFinite(callCost.usd)) {
          costUsd += callCost.usd;
          costPartialCalls += 1;
        } else {
          costUnavailableCalls += 1;
        }
      }

      const calls = Array.isArray(entry.tool_calls) ? entry.tool_calls : [];
      if (calls.length === 0 && stepAt !== null) {
        lastPlannerWithoutToolsAt = stepAt;
      }

      for (let c = 0; c < calls.length; c++) {
        const call = calls[c];
        const nextGeneric = filtered[i + 1 + c]?.type === 'GENERIC' ? filtered[i + 1 + c] : null;
        const genericTimes = nextGeneric ? parseGenericTimestamps(nextGeneric.content) : { createdAt: null, completedAt: null };
        const callStart = genericTimes.createdAt ?? stepAt;
        const callEnd = genericTimes.completedAt ?? (nextGeneric ? parseIsoMs(nextGeneric.created_at) : null);
        if (callEnd !== null) {
          completedAt = completedAt === null ? callEnd : Math.max(completedAt, callEnd);
        }
        const argsJson = JSON.stringify(call?.args ?? {});
        const argBytes = Buffer.byteLength(argsJson, 'utf8');
        const toolName = String(call?.name ?? 'unknown');
        const mcpTool = toolName === 'call_mcp_tool'
          ? String(call?.args?.ToolName ?? '').replace(/^"|"$/g, '')
          : null;

        toolCalls.push({
          name: mcpTool ? `mcp:${mcpTool}` : toolName,
          stepIndex: entry.step_index ?? null,
          createdAt: callStart,
          completedAt: callEnd,
          durationMs: callStart !== null && callEnd !== null && callEnd >= callStart ? callEnd - callStart : null,
          argBytes,
        });

        if (mcpTool === 'commit_workspace') {
          commitEvents.push({
            at: callEnd ?? callStart,
            argBytes,
            stepIndex: entry.step_index ?? null,
          });
        }
        if (mcpTool === 'inspect_workspace' && nextGeneric?.content) {
          inspectBytes += Buffer.byteLength(String(nextGeneric.content), 'utf8');
        }
        if ((toolName === 'invoke_subagent' || toolName === 'run_workflow') && nextGeneric?.content) {
          for (const childId of parseChildConversationIds(nextGeneric.content)) {
            if (childId !== conversationId) discoveredChildren.add(childId);
          }
        }
      }
    }
  }

  const activeMs = startedAt !== null && completedAt !== null && completedAt >= startedAt
    ? completedAt - startedAt
    : null;
  const chatEndAt = lastPlannerWithoutToolsAt ?? completedAt;
  const chatBlockedMs = firstUserAt !== null && chatEndAt !== null && chatEndAt >= firstUserAt
    ? chatEndAt - firstUserAt
    : activeMs;

  const primaryIdentity = normalizeModelIdentity(models[0] ?? null, catalog);
  const costStatus = tokens.plannerCalls === 0
    ? 'unavailable'
    : costUnavailableCalls > 0 && costMeasuredCalls === 0 && costPartialCalls === 0
      ? 'unavailable'
      : costUnavailableCalls > 0 || costPartialCalls > 0
        ? 'partial'
        : 'measured_reference';

  return {
    id: conversationId,
    parentId,
    role,
    requestedModel,
    resolvedModel: models[0] ?? null,
    normalizedModel: primaryIdentity.normalizedModel,
    models,
    reasoningEffort: primaryIdentity.effort,
    startedAt,
    completedAt,
    activeMs,
    chatBlockedMs,
    ttftMs: null,
    tokens,
    cost: {
      usd: costStatus === 'unavailable' ? null : costUsd,
      status: costStatus,
      rateSnapshotDate: catalog.verified_on ?? null,
      nanoAiu: null,
      premiumCost: null,
    },
    toolCalls,
    commitEvents,
    inspectBytes,
    discoveredChildren: [...discoveredChildren],
    stepCount: filtered.length,
  };
}

export async function readAntigravityTranscript(conversationId, {
  brainDir = defaultAntigravityBrainDir(),
  parentId = null,
  role = 'agent',
  requestedModel = null,
  startStepIndex = 0,
  endStepIndex = Infinity,
} = {}) {
  const options = { parentId, role, requestedModel, startStepIndex, endStepIndex };
  const path = transcriptPathFor(conversationId, brainDir);
  if (!existsSync(path)) {
    return {
      found: false,
      path,
      summary: summarizeTranscriptEntries([], { conversationId, ...options }),
    };
  }
  const raw = await readFile(path, 'utf8');
  const entries = parseTranscriptLines(raw);
  return {
    found: true,
    path,
    summary: summarizeTranscriptEntries(entries, { conversationId, ...options }),
  };
}

export async function collectAntigravityOrchestration({
  brainDir = defaultAntigravityBrainDir(),
  pattern = 'monolith',
  phases = [],
  parentConversationId = null,
  parentStartStepIndex = 0,
  parentEndStepIndex = Infinity,
  parentRole = 'coordinator',
  parentRequestedModel = null,
  childAgents = [],
  autoDiscoverChildren = true,
} = {}) {
  const agents = [];
  const seen = new Set();
  const allCommits = [];
  let totalInspectBytes = 0;

  async function visit({
    conversationId,
    parentId = null,
    role = 'agent',
    requestedModel = null,
    startStepIndex = 0,
    endStepIndex = Infinity,
    recurse = true,
  }) {
    if (!conversationId || seen.has(conversationId)) return;
    seen.add(conversationId);
    const { found, path, summary } = await readAntigravityTranscript(conversationId, {
      brainDir,
      parentId,
      role,
      requestedModel,
      startStepIndex,
      endStepIndex,
    });
    const { discoveredChildren, commitEvents, inspectBytes, chatBlockedMs, ...agentRecord } = summary;
    agents.push({ ...agentRecord, transcriptFound: found, transcriptPath: path, chatBlockedMs });
    allCommits.push(...commitEvents.map(event => ({ ...event, agentId: conversationId, role })));
    totalInspectBytes += inspectBytes;

    if (recurse && autoDiscoverChildren) {
      for (const childId of discoveredChildren) {
        await visit({ conversationId: childId, parentId: conversationId, role: 'subagent', recurse: true });
      }
    }
  }

  if (parentConversationId) {
    await visit({
      conversationId: parentConversationId,
      parentId: null,
      role: parentRole,
      requestedModel: parentRequestedModel,
      startStepIndex: parentStartStepIndex,
      endStepIndex: parentEndStepIndex,
      recurse: false,
    });
  }

  for (const child of childAgents) {
    if (!child?.conversationId) continue;
    await visit({
      conversationId: child.conversationId,
      parentId: child.parentId ?? parentConversationId ?? null,
      role: child.role ?? 'worker',
      requestedModel: child.requestedModel ?? child.model ?? null,
      startStepIndex: child.startStepIndex ?? 0,
      endStepIndex: child.endStepIndex ?? Infinity,
      recurse: true,
    });
  }

  if (parentConversationId && autoDiscoverChildren) {
    const parentEntry = await readAntigravityTranscript(parentConversationId, {
      brainDir,
      startStepIndex: parentStartStepIndex,
      endStepIndex: parentEndStepIndex,
    });
    for (const childId of parentEntry.summary.discoveredChildren) {
      await visit({ conversationId: childId, parentId: parentConversationId, role: 'subagent', recurse: true });
    }
  }

  allCommits.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));

  const totals = agents.reduce((acc, agent) => {
    acc.input += agent.tokens.input || 0;
    acc.cacheRead += agent.tokens.cacheRead || 0;
    acc.output += agent.tokens.output || 0;
    acc.plannerCalls += agent.tokens.plannerCalls || 0;
    acc.toolCalls += agent.toolCalls.length;
    return acc;
  }, { input: 0, cacheRead: 0, cacheWrite: null, output: 0, reasoning: null, plannerCalls: 0, toolCalls: 0 });

  const catalog = loadPriceCatalog();
  const pricedAgents = agents.filter(a => Number.isFinite(a.cost?.usd));
  const totalUsd = pricedAgents.length ? pricedAgents.reduce((sum, a) => sum + a.cost.usd, 0) : null;
  const aggCostStatus = agents.length === 0 || pricedAgents.length === 0
    ? 'unavailable'
    : agents.every(a => a.cost?.status === 'measured_reference')
      ? 'measured_reference'
      : 'partial';

  const startMs = agents.reduce((min, a) => (a.startedAt !== null && (min === null || a.startedAt < min) ? a.startedAt : min), null);
  const endMs = agents.reduce((max, a) => (a.completedAt !== null && (max === null || a.completedAt > max) ? a.completedAt : max), null);
  const firstCommitAt = allCommits.find(c => c.at !== null)?.at ?? null;
  const finalCommitAt = [...allCommits].reverse().find(c => c.at !== null)?.at ?? null;
  const parentAgent = agents.find(a => a.id === parentConversationId) ?? agents[0] ?? null;

  return {
    orchestration: {
      pattern,
      phases,
      agentCount: agents.length,
      models: [...new Set(agents.flatMap(a => a.models ?? []).filter(Boolean))],
      totals,
      cost: {
        usd: totalUsd,
        status: aggCostStatus,
        rateSnapshotDate: catalog.verified_on ?? null,
        nanoAiu: null,
        premiumCost: null,
      },
      agents: agents.map(({ chatBlockedMs: _ignored, ...rest }) => rest),
    },
    timing: {
      startedAt: startMs,
      completedAt: endMs,
      chatBlockedMs: parentAgent?.chatBlockedMs ?? (startMs !== null && endMs !== null ? endMs - startMs : null),
      firstCommitMs: startMs !== null && firstCommitAt !== null && firstCommitAt >= startMs ? firstCommitAt - startMs : null,
      finalCommitMs: startMs !== null && finalCommitAt !== null && finalCommitAt >= startMs ? finalCommitAt - startMs : null,
      totalWallMs: startMs !== null && endMs !== null && endMs >= startMs ? endMs - startMs : null,
    },
    payload: {
      inspectBytes: totalInspectBytes,
      commitCount: allCommits.length,
    },
  };
}
