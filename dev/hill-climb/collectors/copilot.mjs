const diff = (end, start) => (Number.isFinite(end) && Number.isFinite(start) && end >= start ? end - start : null);

/**
 * Normalize Copilot SDK workflow detail (`session.workflow.getRunDetail`),
 * session usage metrics (`session.rpc.usage.getMetrics`), and `assistant.usage`
 * events into the unified hill-climb orchestration schema.
 */
export function normalizeCopilotRun({
  runDetail = null,
  usageMetrics = null,
  assistantUsageEvents = [],
  runTiming = null,
  paintedAt = null,
  pattern = 'copilot-workflow',
} = {}) {
  const events = Array.isArray(assistantUsageEvents) ? assistantUsageEvents : [];
  const rawAgents = Array.isArray(runDetail?.agents) ? runDetail.agents : [];

  const agents = rawAgents.map((agent, index) => {
    const requestedModel = agent?.model?.requested ?? null;
    const resolvedModel = agent?.model?.resolved ?? null;
    const matchedEvent = events[index] ?? null;

    return {
      id: agent?.agentId ?? `agent-${index + 1}`,
      parentId: null,
      role: agent?.label ?? agent?.agentType ?? `worker-${index + 1}`,
      phaseId: agent?.phaseId ?? null,
      requestedModel,
      resolvedModel,
      modelMatch: requestedModel && resolvedModel ? requestedModel === resolvedModel : null,
      reasoningEffort: agent?.reasoningEffort?.resolved ?? agent?.reasoningEffort?.requested ?? matchedEvent?.reasoningEffort ?? null,
      contextTier: agent?.context?.resolvedTier ?? agent?.context?.requestedTier ?? null,
      startedAt: agent?.startedAt ?? null,
      completedAt: agent?.completedAt ?? null,
      activeMs: agent?.activeMs ?? diff(agent?.completedAt, agent?.startedAt),
      ttftMs: matchedEvent?.outputTtftMs ?? null,
      tokens: {
        input: matchedEvent?.inputTokens ?? null,
        cacheRead: matchedEvent?.cacheReadTokens ?? null,
        cacheWrite: matchedEvent?.cacheWriteTokens ?? null,
        output: matchedEvent?.outputTokens ?? null,
        reasoning: matchedEvent?.reasoningTokens ?? null,
        plannerCalls: matchedEvent ? 1 : null,
      },
      cost: {
        nanoAiu: agent?.consumedNanoAiu ?? null,
        premiumCost: matchedEvent?.cost ?? null,
      },
      toolCalls: [],
    };
  });

  const totals = {
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    reasoning: 0,
    plannerCalls: events.length || agents.length,
    toolCalls: 0,
  };

  if (events.length > 0) {
    for (const ev of events) {
      if (Number.isFinite(ev?.inputTokens)) totals.input += ev.inputTokens;
      if (Number.isFinite(ev?.cacheReadTokens)) totals.cacheRead += ev.cacheReadTokens;
      if (Number.isFinite(ev?.cacheWriteTokens)) totals.cacheWrite += ev.cacheWriteTokens;
      if (Number.isFinite(ev?.outputTokens)) totals.output += ev.outputTokens;
      if (Number.isFinite(ev?.reasoningTokens)) totals.reasoning += ev.reasoningTokens;
    }
  } else if (usageMetrics?.modelMetrics) {
    for (const metric of Object.values(usageMetrics.modelMetrics)) {
      if (!metric?.usage) continue;
      totals.input += metric.usage.inputTokens ?? 0;
      totals.cacheRead += metric.usage.cacheReadTokens ?? 0;
      totals.cacheWrite += metric.usage.cacheWriteTokens ?? 0;
      totals.output += metric.usage.outputTokens ?? 0;
    }
    totals.reasoning = usageMetrics.tokenDetails?.reasoning?.tokenCount ?? null;
  } else {
    totals.input = null;
    totals.cacheRead = null;
    totals.cacheWrite = null;
    totals.output = null;
    totals.reasoning = null;
  }

  const totalNanoAiu = runDetail?.consumed?.nanoAiu
    ?? usageMetrics?.totalNanoAiu
    ?? (agents.some(a => Number.isFinite(a.cost?.nanoAiu))
      ? agents.reduce((sum, a) => sum + (a.cost?.nanoAiu ?? 0), 0)
      : null);

  const models = [...new Set([
    ...agents.map(a => a.resolvedModel || a.requestedModel),
    ...events.map(e => e?.model),
    ...(usageMetrics?.modelMetrics ? Object.keys(usageMetrics.modelMetrics) : []),
  ].filter(Boolean))];

  const queuedAt = runTiming?.queuedAt ?? runDetail?.createdAt ?? null;
  const publishedAt = runTiming?.publishedAt ?? runDetail?.completedAt ?? null;

  return {
    orchestration: {
      pattern,
      phases: (runDetail?.phases ?? []).map(p => ({
        id: p.phaseId ?? p.title ?? null,
        title: p.title ?? null,
        status: p.status ?? null,
        startedAt: p.startedAt ?? null,
        completedAt: p.completedAt ?? null,
      })),
      agentCount: agents.length,
      models,
      totals,
      cost: {
        nanoAiu: totalNanoAiu,
        premiumCost: usageMetrics?.totalPremiumRequestCost ?? null,
      },
      agents,
    },
    timing: {
      startedAt: queuedAt,
      completedAt: publishedAt,
      chatBlockedMs: runTiming?.admissionMs ?? 0,
      firstCommitMs: diff(publishedAt, queuedAt),
      firstRenderedMs: diff(paintedAt, queuedAt),
      finalCommitMs: diff(publishedAt, queuedAt),
      finalRenderedMs: diff(paintedAt, queuedAt),
      totalWallMs: diff(publishedAt, queuedAt),
    },
  };
}
