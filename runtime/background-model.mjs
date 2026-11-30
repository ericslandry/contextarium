export const fastModelCandidates = [
  { id: 'mai-code-2-flash', name: 'MAI Code 2 Flash', match: /^mai[-_.a-z0-9]*flash\b/i },
  { id: 'claude-haiku', name: 'Claude Haiku', match: /^claude[-_.a-z0-9]*haiku\b/i },
  { id: 'gemini-flash', name: 'Gemini Flash', match: /^gemini[-_.a-z0-9]*flash\b/i },
];

function modelVersion(id) {
  const tokens = id.replace(/[-_.]\d{8}\b/g, '').match(/\d+(?:\.\d+)*/g);
  return tokens ? tokens.flatMap(token => token.split('.').map(Number)) : [0];
}

function compareFastCandidate(a, b, preferredId) {
  const va = modelVersion(a.id);
  const vb = modelVersion(b.id);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const diff = (vb[i] ?? 0) - (va[i] ?? 0);
    if (diff !== 0) return diff;
  }
  const penalty = id => (/(?:^|[-_.])(lite|preview|exp|beta)\b/i.test(id) ? 1 : 0);
  const pDiff = penalty(a.id) - penalty(b.id);
  if (pDiff !== 0) return pDiff;
  if (a.id === preferredId && b.id !== preferredId) return -1;
  if (b.id === preferredId && a.id !== preferredId) return 1;
  return a.id.length - b.id.length || a.id.localeCompare(b.id);
}

export function matchingFastModels(models) {
  const list = Array.isArray(models) ? models.filter(model => typeof model?.id === 'string') : [];
  const profiles = [];
  for (const candidate of fastModelCandidates) {
    const matches = list
      .filter(model => model.id === candidate.id || candidate.match.test(model.id))
      .sort((a, b) => compareFastCandidate(a, b, candidate.id));
    const model = matches[0];
    if (!model) continue;
    const advertised = Array.isArray(model.supportedReasoningEfforts) && model.supportedReasoningEfforts.length > 0;
    const reasoningEffort = advertised
      ? ['minimal', 'low'].find(effort => model.supportedReasoningEfforts.includes(effort))
      : 'low';
    profiles.push({
      id: model.id,
      name: model.name ?? candidate.name,
      settings: { model: model.id, ...(reasoningEffort ? { reasoningEffort } : {}) },
    });
  }
  return profiles;
}
