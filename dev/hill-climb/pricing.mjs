import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
export const defaultPriceMdPath = resolve(repoRoot, 'test-results/hill-climb/price.md');

const KNOWN_EFFORT_SUFFIXES = [
  { suffix: '-tiered-xhigh', effort: 'xhigh' },
  { suffix: '-tiered-extra', effort: 'extra' },
  { suffix: '-tiered-high', effort: 'high' },
  { suffix: '-tiered-medium', effort: 'medium' },
  { suffix: '-tiered-low', effort: 'low' },
  { suffix: '-xhigh', effort: 'xhigh' },
  { suffix: '-extra', effort: 'extra' },
  { suffix: '-high', effort: 'high' },
  { suffix: '-medium', effort: 'medium' },
  { suffix: '-low', effort: 'low' },
  { suffix: '-thinking', effort: 'thinking' },
];

const FALLBACK_CATALOG = {
  schema_version: 1,
  verified_on: '2026-12-09',
  currency: 'USD',
  unit_tokens: 1_000_000,
  billing_basis: 'gemini_enterprise_standard_consumption_reference',
  models: {
    'gemini-4-hydrogen': {
      display_name: 'Gemini 4 Hydrogen',
      rates: [{ effective_from: null, effective_until: null, input: 1.5, cache_read: 0.075, output_including_reasoning: 7.5 }],
    },
    'gemini-4-neon': {
      display_name: 'Gemini 4 Neon',
      rates: [{ effective_from: null, effective_until: null, input: 3.0, cache_read: 0.15, output_including_reasoning: 15.0 }],
    },
    'gemini-4-carbon': {
      display_name: 'Gemini 4 Carbon',
      rates: [{ effective_from: '2026-12-01', effective_until: null, input: 4.0, cache_read: 0.2, output_including_reasoning: 20.0 }],
    },
    'claude-sonnet-5.5': {
      display_name: 'Claude Sonnet 5.5 (Thinking)',
      rates: [{ effective_from: null, effective_until: null, input: 2.0, cache_read: 0.2, cache_write_5m: 2.5, cache_write_1h: 4.0, output_including_reasoning: 10.0 }],
    },
    'claude-opus-5.5': {
      display_name: 'Claude Opus 5.5 (Thinking)',
      rates: [{ effective_from: null, effective_until: null, input: 4.0, cache_read: 0.2, cache_write_5m: 5.0, cache_write_1h: 8.0, output_including_reasoning: 20.0 }],
    },
    'gemini-4-argon': {
      display_name: 'Gemini 4 Argon',
      rates: [{ effective_from: '2026-12-01', effective_until: null, input: 4.0, cache_read: 0.2, output_including_reasoning: 20.0 }],
    },
    'gemini-3.8-flash': {
      display_name: 'Gemini 3.8 Flash',
      rates: [
        { effective_from: null, effective_until: '2027-01-01', input: 0.75, cache_read: 0.075, output_including_reasoning: 3.75, promotional: true },
        { effective_from: '2027-01-01', effective_until: null, input: 1.5, cache_read: 0.15, output_including_reasoning: 7.5 },
      ],
    },
    'gemini-3.7-flash': {
      display_name: 'Gemini 3.7 Flash',
      rates: [
        { effective_from: null, effective_until: '2027-01-01', input: 0.75, cache_read: 0.075, output_including_reasoning: 3.75, promotional: true },
        { effective_from: '2027-01-01', effective_until: null, input: 1.5, cache_read: 0.15, output_including_reasoning: 7.5 },
      ],
    },
    'gemini-3.6-flash': {
      display_name: 'Gemini 3.6 Flash',
      rates: [
        { effective_from: null, effective_until: '2027-01-01', input: 0.75, cache_read: 0.075, output_including_reasoning: 3.75, promotional: true },
        { effective_from: '2027-01-01', effective_until: null, input: 1.5, cache_read: 0.15, output_including_reasoning: 7.5 },
      ],
    },
    'gemini-3.5-flash-lite': {
      display_name: 'Gemini 3.5 Flash-Lite',
      rates: [{ effective_from: null, effective_until: null, input: 0.3, cache_read: 0.03, output_including_reasoning: 2.5 }],
    },
    'gemini-3.1-pro-preview': {
      display_name: 'Gemini 3.1 Pro Preview',
      rates: [
        { effective_from: null, effective_until: null, max_prompt_tokens_inclusive: 200000, input: 2.0, cache_read: 0.2, output_including_reasoning: 12.0 },
        { effective_from: null, effective_until: null, min_prompt_tokens_exclusive: 200000, input: 4.0, cache_read: 0.4, output_including_reasoning: 18.0 },
      ],
    },
  },
};

function parseScalar(raw) {
  const value = String(raw ?? '').trim();
  if (value === 'null' || value === '~' || value === '') return null;
  if (value === 'true') return true;
  if (value === 'false') return false;
  if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
    return value.slice(1, -1);
  }
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function parseInlineObject(raw) {
  const inner = raw.trim().replace(/^\{/, '').replace(/\}$/, '').trim();
  const obj = {};
  if (!inner) return obj;
  for (const part of inner.split(',')) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const key = part.slice(0, colon).trim();
    const val = part.slice(colon + 1).trim();
    if (key) obj[key] = parseScalar(val);
  }
  return obj;
}

export function parsePriceCatalogMarkdown(markdown) {
  const match = String(markdown ?? '').match(/```yaml\s*\r?\n([\s\S]*?)\r?\n```/i);
  if (!match) return null;
  const lines = match[1].split(/\r?\n/);

  const catalog = {
    schema_version: 1,
    verified_on: null,
    currency: 'USD',
    unit_tokens: 1_000_000,
    billing_basis: null,
    models: {},
  };

  let inModels = false;
  let currentModelKey = null;
  let inRates = false;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.match(/^ */)[0].length;
    const trimmed = line.trim();

    if (indent === 0) {
      inModels = false;
      currentModelKey = null;
      inRates = false;
      const colon = trimmed.indexOf(':');
      if (colon === -1) continue;
      const key = trimmed.slice(0, colon).trim();
      const val = trimmed.slice(colon + 1).trim();
      if (key === 'models') {
        inModels = true;
      } else if (['schema_version', 'verified_on', 'currency', 'unit_tokens', 'billing_basis'].includes(key)) {
        catalog[key] = parseScalar(val);
      }
      continue;
    }

    if (!inModels) continue;

    if (indent === 2 && trimmed.endsWith(':')) {
      currentModelKey = trimmed.slice(0, -1).trim();
      catalog.models[currentModelKey] = { rates: [] };
      inRates = false;
      continue;
    }

    if (!currentModelKey) continue;

    if (indent === 4) {
      inRates = false;
      const colon = trimmed.indexOf(':');
      if (colon === -1) continue;
      const key = trimmed.slice(0, colon).trim();
      const val = trimmed.slice(colon + 1).trim();
      if (key === 'rates') {
        inRates = true;
      } else if (val.startsWith('{') && val.endsWith('}')) {
        catalog.models[currentModelKey][key] = parseInlineObject(val);
      } else {
        catalog.models[currentModelKey][key] = parseScalar(val);
      }
      continue;
    }

    if (inRates && indent >= 6 && trimmed.startsWith('- {')) {
      catalog.models[currentModelKey].rates.push(parseInlineObject(trimmed.slice(1).trim()));
    }
  }

  return Object.keys(catalog.models).length ? catalog : null;
}

let cachedCatalog = null;
let cachedPath = null;

export function loadPriceCatalog(priceMdPath = defaultPriceMdPath) {
  if (cachedCatalog && cachedPath === priceMdPath) return cachedCatalog;
  let parsed = null;
  try {
    if (priceMdPath && existsSync(priceMdPath)) {
      parsed = parsePriceCatalogMarkdown(readFileSync(priceMdPath, 'utf8'));
    }
  } catch {}
  cachedCatalog = parsed ?? FALLBACK_CATALOG;
  cachedPath = priceMdPath;
  return cachedCatalog;
}

export function normalizeModelIdentity(rawModel, catalog = loadPriceCatalog()) {
  if (typeof rawModel !== 'string' || !rawModel.trim()) {
    return { rawModel: null, normalizedModel: null, effort: null };
  }
  const clean = rawModel.trim().toLowerCase();
  if (catalog.models[clean]) {
    return { rawModel, normalizedModel: clean, effort: null };
  }
  for (const { suffix, effort } of KNOWN_EFFORT_SUFFIXES) {
    if (clean.endsWith(suffix)) {
      const base = clean.slice(0, -suffix.length);
      if (catalog.models[base]) {
        return { rawModel, normalizedModel: base, effort };
      }
    }
  }
  return { rawModel, normalizedModel: null, effort: null };
}

function toIsoDate(value) {
  if (!value) return new Date().toISOString().slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString().slice(0, 10);
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function selectRateRow(modelEntry, { date = null, totalPromptTokens = 0 } = {}) {
  const rates = Array.isArray(modelEntry?.rates) ? modelEntry.rates : [];
  const isoDate = toIsoDate(date);
  const dateMatches = rates.filter(row => {
    if (row.effective_from && isoDate < row.effective_from) return false;
    if (row.effective_until && isoDate >= row.effective_until) return false;
    return true;
  });
  if (!dateMatches.length) return null;
  if (dateMatches.length === 1) return dateMatches[0];
  return dateMatches.find(row => {
    if (Number.isFinite(row.max_prompt_tokens_inclusive) && totalPromptTokens > row.max_prompt_tokens_inclusive) return false;
    if (Number.isFinite(row.min_prompt_tokens_exclusive) && totalPromptTokens <= row.min_prompt_tokens_exclusive) return false;
    return true;
  }) ?? dateMatches[0];
}

/**
 * Calculate reference USD inference cost per test-results/hill-climb/price.md.
 * Expects mutually exclusive token counts (`uncachedInput`, `cacheRead`,
 * `cacheWrite`, `cacheWrite5m`, `cacheWrite1h`, `outputIncludingReasoning`).
 */
export function calculateReferenceCost({
  model = null,
  uncachedInput = 0,
  cacheRead = 0,
  cacheWrite = 0,
  cacheWrite5m = 0,
  cacheWrite1h = 0,
  outputIncludingReasoning = 0,
  date = null,
  catalog = loadPriceCatalog(),
} = {}) {
  const identity = normalizeModelIdentity(model, catalog);
  if (!identity.normalizedModel) {
    return {
      usd: null,
      status: 'unavailable',
      currency: catalog.currency || 'USD',
      verifiedOn: catalog.verified_on ?? null,
      billingBasis: catalog.billing_basis ?? null,
      ...identity,
      unpricedComponents: ['unknown_model'],
    };
  }

  const modelEntry = catalog.models[identity.normalizedModel];
  const totalPromptTokens = (Number(uncachedInput) || 0)
    + (Number(cacheRead) || 0)
    + (Number(cacheWrite) || 0)
    + (Number(cacheWrite5m) || 0)
    + (Number(cacheWrite1h) || 0);
  const row = selectRateRow(modelEntry, { date, totalPromptTokens });
  if (!row) {
    return {
      usd: null,
      status: 'unavailable',
      currency: catalog.currency || 'USD',
      verifiedOn: catalog.verified_on ?? null,
      billingBasis: catalog.billing_basis ?? null,
      ...identity,
      unpricedComponents: ['no_effective_rate_for_date'],
    };
  }

  const unit = Number(catalog.unit_tokens) || 1_000_000;
  const unpricedComponents = [];
  let sum = 0;

  const addTerm = (count, rate, name) => {
    const n = Number(count) || 0;
    if (n <= 0) return;
    if (!Number.isFinite(rate)) {
      unpricedComponents.push(name);
      return;
    }
    sum += n * rate;
  };

  addTerm(uncachedInput, row.input, 'uncached_input');
  addTerm(cacheRead, row.cache_read, 'cache_read');
  addTerm(cacheWrite, row.cache_write, 'cache_write');
  addTerm(cacheWrite5m, row.cache_write_5m, 'cache_write_5m');
  addTerm(cacheWrite1h, row.cache_write_1h, 'cache_write_1h');
  addTerm(outputIncludingReasoning, row.output_including_reasoning, 'output_including_reasoning');

  const usd = sum / unit;
  return {
    usd,
    status: unpricedComponents.length ? 'partial' : 'measured_reference',
    currency: catalog.currency || 'USD',
    verifiedOn: catalog.verified_on ?? null,
    billingBasis: catalog.billing_basis ?? null,
    displayName: modelEntry.display_name ?? identity.normalizedModel,
    ...identity,
    rates: row,
    unpricedComponents,
  };
}
