export const candidates = [
  { id: 'mai-code-2-flash', name: 'MAI Code 2 Flash' },
  { id: 'claude-haiku-4.5', name: 'Claude Haiku 4.5' },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
];

export const workloads = [
  {
    id: 'queue-explainer',
    intent: 'Create a concise spatial explanation of why a queue grows when 8 requests arrive and 5 are served each tick. Start empty. Show the arrival and service rates, the 3 requests remaining after tick 1, and the 9 remaining after tick 3. Use a clear visual hierarchy and readable labels.',
    check: 'Shows 8 arriving, 5 served, 3 remaining after tick 1, and 9 after tick 3. The visual makes the cause of growth apparent.',
  },
  {
    id: 'relay-architecture',
    intent: 'Create a medium-complexity spatial architecture diagram of a shoreline sensor relay. Show readings flowing from sensors to a gateway, then to a durable queue, a worker, and a research store. The worker acknowledges a queued item only after the store confirms the write. A transient write failure returns the item to the queue for retry. Make the main flow, acknowledgement, and retry path visually distinct and label their direction. Show where data is durable.',
    check: 'All five stages appear in order. Acknowledgement follows a confirmed write. The retry returns to the durable queue. The three paths are visually distinguishable.',
  },
  {
    id: 'buffer-simulation',
    intent: 'Create a working, visually clear buffer simulation using authored HTML, CSS, SVG and JavaScript. Backlog starts at 0 and changes per tick to max(0, backlog + arrivals - 5). Arrivals default to 8 and are editable from 0 to 12 in a native numeric or range input labelled Arrivals. Use native buttons labelled Step and Reset. Step advances one tick, and Reset restores backlog to 0 and arrivals to 8. Give the numeric backlog an output with accessible name Backlog. Use an SVG visual that responds to changes, with readable controls at a narrow panel width.',
    check: 'Step produces 3 and then 6, Reset produces 0, and stepping with 2 arrivals leaves the backlog at 0. The SVG visibly responds to state and controls are readable and usable.',
  },
];

export function eligibleProfiles(models) {
  const profiles = [{ id: 'inherited', name: 'Inherited model', settings: { model: null } }];
  for (const candidate of candidates) {
    const model = models.find(model => model.id === candidate.id);
    if (!model) continue;
    const reasoningEffort = ['minimal', 'low'].find(effort => model.supportedReasoningEfforts?.includes(effort));
    profiles.push({ ...candidate, settings: { model: candidate.id, ...(reasoningEffort ? { reasoningEffort } : {}) } });
  }
  return profiles;
}

export function benchmarkMatrix(profiles) {
  return workloads.flatMap((workload, index) => {
    // Change profile order by workload so the baseline does not always run cold.
    const start = index % profiles.length;
    return [...profiles.slice(start), ...profiles.slice(0, start)].map(profile => ({ workload, profile }));
  });
}

const difference = (end, start) => Number.isFinite(end) && Number.isFinite(start) && end >= start ? end - start : null;

export function summarizeTiming(run, paintedAt) {
  const { queuedAt, composingAt, publishedAt } = run?.timing ?? {};
  const host = run?.hostTimes;
  const agent = run?.agentDetails?.[0];
  const publicationMs = difference(publishedAt, queuedAt);
  const childWallMs = difference(agent?.completedAt, agent?.startedAt);
  return {
    coordinatorQueueMs: difference(composingAt, queuedAt),
    admissionRpcMs: run?.admissionMs ?? null,
    hostWorkflowQueueMs: difference(host?.startedAt, host?.createdAt),
    setupAndAgentQueueMs: difference(agent?.startedAt, host?.startedAt),
    agentActiveMs: agent?.activeMs ?? null,
    childWallMs,
    workflowAfterChildMs: difference(host?.completedAt, agent?.completedAt),
    workflowToPublicationMs: difference(publishedAt, host?.completedAt),
    publicationMs,
    publicationToRenderMs: difference(paintedAt, publishedAt),
    firstRenderedMs: difference(paintedAt, queuedAt),
    outsideChildMs: difference(publicationMs, childWallMs),
    consumedNanoAiu: run?.consumedNanoAiu ?? null,
  };
}
