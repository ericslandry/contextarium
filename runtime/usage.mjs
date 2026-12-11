function normalizeCap(value, name, { integer = false } = {}) {
  if (value === undefined) return undefined;
  if (value === null || value === 0) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a positive number or null/0 for unlimited`);
  }
  if (integer && !Number.isInteger(value)) {
    throw new Error(`${name} must be an integer or null/0 for unlimited`);
  }
  return value;
}

function nonNegNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function formatCompactCount(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(n);
}

/**
 * Create a lightweight in-memory session usage and opt-in budget tracker.
 * All limits default to `null` (unlimited) unless explicitly configured.
 */
export function createUsageTracker({
  maxRuns = null,
  maxNanoAiu = null,
  maxEstimatedTokens = null,
} = {}) {
  const budget = {
    maxRuns: normalizeCap(maxRuns, 'maxRuns', { integer: true }) ?? null,
    maxNanoAiu: normalizeCap(maxNanoAiu, 'maxNanoAiu') ?? null,
    maxEstimatedTokens: normalizeCap(maxEstimatedTokens, 'maxEstimatedTokens', { integer: true }) ?? null,
  };

  let state = emptyState();
  const seenRuns = new Map();

  function emptyState() {
    return {
      startedAt: new Date().toISOString(),
      updatedAt: null,
      runs: 0,
      completedRuns: 0,
      cancelledRuns: 0,
      failedRuns: 0,
      totalActiveMs: 0,
      totalConsumedNanoAiu: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      totalEstimatedTokens: 0,
      commitCount: 0,
      panelsWritten: 0,
      totalSourceBytes: 0,
      byModel: {},
      lastRun: null,
    };
  }

  function addModelMetrics(modelName, { runsDelta = 0, activeMsDelta = 0, nanoAiuDelta = 0, estTokensDelta = 0 } = {}) {
    const key = typeof modelName === 'string' && modelName.trim() ? modelName.trim() : 'default';
    if (!state.byModel[key]) {
      state.byModel[key] = { runs: 0, activeMs: 0, consumedNanoAiu: 0, estimatedTokens: 0 };
    }
    const bucket = state.byModel[key];
    bucket.runs += runsDelta;
    bucket.activeMs += activeMsDelta;
    bucket.consumedNanoAiu += nanoAiuDelta;
    bucket.estimatedTokens += estTokensDelta;
  }

  function checkBudget() {
    if (budget.maxRuns !== null && state.runs >= budget.maxRuns) {
      return {
        allowed: false,
        exceeded: 'maxRuns',
        limit: budget.maxRuns,
        current: state.runs,
        reason: `reached ${state.runs}/${budget.maxRuns} AI runs in this session`,
      };
    }
    if (budget.maxNanoAiu !== null && state.totalConsumedNanoAiu >= budget.maxNanoAiu) {
      return {
        allowed: false,
        exceeded: 'maxNanoAiu',
        limit: budget.maxNanoAiu,
        current: state.totalConsumedNanoAiu,
        reason: `consumed ${state.totalConsumedNanoAiu}/${budget.maxNanoAiu} nano-AIU in this session`,
      };
    }
    if (budget.maxEstimatedTokens !== null && state.totalEstimatedTokens >= budget.maxEstimatedTokens) {
      return {
        allowed: false,
        exceeded: 'maxEstimatedTokens',
        limit: budget.maxEstimatedTokens,
        current: state.totalEstimatedTokens,
        reason: `used ~${state.totalEstimatedTokens}/${budget.maxEstimatedTokens} estimated tokens in this session`,
      };
    }
    return { allowed: true };
  }

  function snapshot() {
    const gate = checkBudget();
    return {
      ...structuredClone(state),
      budget: { ...budget },
      budgetExceeded: !gate.allowed,
    };
  }

  /**
   * Configure or clear opt-in session usage caps.
   * @param {{ maxRuns?: number | null, maxNanoAiu?: number | null, maxEstimatedTokens?: number | null, resetUsage?: boolean }} [options]
   */
  function setBudget({
    maxRuns: nextRuns = undefined,
    maxNanoAiu: nextAiu = undefined,
    maxEstimatedTokens: nextTokens = undefined,
    resetUsage = false,
  } = {}) {
    const parsedRuns = normalizeCap(nextRuns, 'maxRuns', { integer: true });
    const parsedAiu = normalizeCap(nextAiu, 'maxNanoAiu');
    const parsedTokens = normalizeCap(nextTokens, 'maxEstimatedTokens', { integer: true });
    if (parsedRuns !== undefined) budget.maxRuns = parsedRuns;
    if (parsedAiu !== undefined) budget.maxNanoAiu = parsedAiu;
    if (parsedTokens !== undefined) budget.maxEstimatedTokens = parsedTokens;
    if (resetUsage) reset();
    return { budget: { ...budget }, usage: snapshot() };
  }

  function reset() {
    state = emptyState();
    seenRuns.clear();
  }

  function recordRun({
    runId = null,
    model = null,
    status = 'completed',
    activeMs = 0,
    consumedNanoAiu = 0,
    estimatedInputTokens = 0,
    estimatedOutputTokens = 0,
  } = {}) {
    const ms = nonNegNumber(activeMs);
    const aiu = nonNegNumber(consumedNanoAiu);
    const inTok = nonNegNumber(estimatedInputTokens);
    const outTok = nonNegNumber(estimatedOutputTokens);
    const totalTok = inTok + outTok;

    state.runs += 1;
    if (status === 'cancelled' || status === 'aborted') state.cancelledRuns += 1;
    else if (status === 'completed') state.completedRuns += 1;
    else state.failedRuns += 1;

    state.totalActiveMs += ms;
    state.totalConsumedNanoAiu += aiu;
    state.estimatedInputTokens += inTok;
    state.estimatedOutputTokens += outTok;
    state.totalEstimatedTokens += totalTok;
    state.updatedAt = new Date().toISOString();

    const modelKey = typeof model === 'string' && model.trim() ? model.trim() : null;
    if (modelKey || aiu > 0 || totalTok > 0) {
      addModelMetrics(modelKey ?? 'session-default', {
        runsDelta: 1,
        activeMsDelta: ms,
        nanoAiuDelta: aiu,
        estTokensDelta: totalTok,
      });
    }

    const entry = {
      runId: runId ?? null,
      model: modelKey,
      status,
      activeMs: ms,
      consumedNanoAiu: aiu,
      estimatedInputTokens: inTok,
      estimatedOutputTokens: outTok,
      estimatedTotalTokens: totalTok,
      at: state.updatedAt,
    };
    state.lastRun = entry;
    if (typeof runId === 'string' && runId) {
      seenRuns.set(runId, {
        activeMs: ms,
        consumedNanoAiu: aiu,
        recordedModelKey: modelKey || aiu > 0 || totalTok > 0 ? (modelKey ?? 'session-default') : null,
        detailModelsApplied: false,
        entry,
      });
      if (seenRuns.size > 64) {
        const oldest = seenRuns.keys().next().value;
        if (oldest) seenRuns.delete(oldest);
      }
    }
    return { ...entry };
  }

  function recordRunDetail(runId, { activeMs = null, consumedNanoAiu = null, agents = null } = {}) {
    if (typeof runId !== 'string' || !runId) return false;
    const prev = seenRuns.get(runId);
    if (!prev) return false;

    const nextMs = activeMs !== null && activeMs !== undefined ? nonNegNumber(activeMs) : prev.activeMs;
    const nextAiu = consumedNanoAiu !== null && consumedNanoAiu !== undefined ? nonNegNumber(consumedNanoAiu) : prev.consumedNanoAiu;

    const msDelta = Math.max(0, nextMs - prev.activeMs);
    const aiuDelta = Math.max(0, nextAiu - prev.consumedNanoAiu);
    state.totalActiveMs += msDelta;
    state.totalConsumedNanoAiu += aiuDelta;
    state.updatedAt = new Date().toISOString();
    prev.activeMs = nextMs;
    prev.consumedNanoAiu = nextAiu;
    prev.entry.activeMs = nextMs;
    prev.entry.consumedNanoAiu = nextAiu;

    if (Array.isArray(agents) && agents.length > 0 && !prev.detailModelsApplied) {
      prev.detailModelsApplied = true;
      for (const agent of agents) {
        const m = typeof agent?.model === 'string' && agent.model.trim() ? agent.model.trim() : null;
        if (!m) continue;
        const alreadyCountedRun = prev.recordedModelKey === m;
        addModelMetrics(m, {
          runsDelta: alreadyCountedRun ? 0 : 1,
          activeMsDelta: alreadyCountedRun ? Math.max(0, nonNegNumber(agent.activeMs) - prev.entry.activeMs) : nonNegNumber(agent.activeMs),
          nanoAiuDelta: nonNegNumber(agent.consumedNanoAiu),
        });
      }
      if (!prev.entry.model && typeof agents[0]?.model === 'string') {
        prev.entry.model = agents[0].model;
      }
    }
    return true;
  }

  function recordCommit({ panelsWritten = 0, sourceBytes = 0 } = {}) {
    state.commitCount += 1;
    state.panelsWritten += nonNegNumber(panelsWritten);
    state.totalSourceBytes += nonNegNumber(sourceBytes);
    state.updatedAt = new Date().toISOString();
  }

  return {
    setBudget,
    checkBudget,
    recordRun,
    recordRunDetail,
    recordCommit,
    reset,
    snapshot,
  };
}

export function formatUsageFooter(runUsage, snapshot) {
  const runTokens = nonNegNumber(runUsage?.estimatedTotalTokens ?? (nonNegNumber(runUsage?.estimatedInputTokens) + nonNegNumber(runUsage?.estimatedOutputTokens)));
  const totalTokens = nonNegNumber(snapshot?.totalEstimatedTokens);
  const budgetCap = nonNegNumber(snapshot?.budget?.maxEstimatedTokens);
  const parts = [];
  if (runTokens > 0) parts.push(`~${formatCompactCount(runTokens)} est. tokens this run`);
  if (totalTokens > 0) {
    parts.push(`${formatCompactCount(totalTokens)} session total${budgetCap > 0 ? ` / ${formatCompactCount(budgetCap)} budget` : ''}`);
  } else if (budgetCap > 0) {
    parts.push(`${formatCompactCount(budgetCap)} budget`);
  }
  return parts.join(' · ');
}
