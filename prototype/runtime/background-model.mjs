export const fastModelCandidates = [
  { id: 'mai-code-2-flash', name: 'MAI Code 2 Flash' },
  { id: 'claude-haiku-4.5', name: 'Claude Haiku 4.5' },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
];

export function matchingFastModels(models) {
  const profiles = [];
  for (const candidate of fastModelCandidates) {
    const model = models.find(model => model?.id === candidate.id);
    if (!model) continue;
    const reasoningEffort = ['minimal', 'low'].find(effort => model.supportedReasoningEfforts?.includes(effort));
    profiles.push({ ...candidate, settings: { model: candidate.id, ...(reasoningEffort ? { reasoningEffort } : {}) } });
  }
  return profiles;
}
