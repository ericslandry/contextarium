
const maxCompositions = 150;
const maxBeats = 24;
const maxChoices = 8;
const maxLinks = 120;
const maxSource = 600_000;
const maxCoordinate = 1_000_000;
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const textFields = ['html', 'css', 'js'];

function text(value, field, limit = maxSource) {
  if (typeof value !== 'string' || value.length > limit) throw new Error('Invalid ' + field);
  return value;
}

function number(value, field, min = -maxCoordinate, max = maxCoordinate) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error('Invalid ' + field);
  return value;
}

function normalizeRawChoices(rawChoices) {
  if (rawChoices == null) return null;
  if (!Array.isArray(rawChoices) || rawChoices.length > maxChoices) throw new Error('Expected bounded choices array');
  return rawChoices.map(entry => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid choice');
    const id = entry.id !== undefined ? entry.id : (entry.targetId ?? null);
    if (id !== null && (typeof id !== 'string' || !idPattern.test(id))) {
      throw new Error('Invalid choice target ID');
    }
    const label = entry.label == null ? '' : text(entry.label, 'choice label', 80).trim();
    return label ? { id, label } : { id };
  });
}

function validateChoices(rawChoices, compositions) {
  const normalized = normalizeRawChoices(rawChoices);
  if (!normalized || !normalized.length) return null;
  return normalized.map(entry => {
    if (entry.id !== null && !compositions.has(entry.id)) {
      throw new Error(`Unknown choice target "${entry.id}": choice.id must match an existing or upserted composition ID (or null for overview)`);
    }
    const label = entry.label || (entry.id ? compositions.get(entry.id).title : 'Overview');
    return { id: entry.id, label };
  });
}

export function composition(value) {
  if (!value || !idPattern.test(value.id) || typeof value.id !== 'string') throw new Error('Invalid composition ID');
  const z = number(value.z ?? 0, 'z', -1000, 1000);
  if (!Number.isInteger(z)) throw new Error('Invalid z');
  const result = {
    id: value.id,
    title: text(value.title, 'title', 160),
    x: number(value.x, 'x'),
    y: number(value.y, 'y'),
    width: number(value.width, 'width', 16, 10_000),
    height: number(value.height, 'height', 16, 10_000),
    scale: number(value.scale ?? 1, 'scale', 0.001, 100),
    opacity: number(value.opacity ?? 1, 'opacity', 0, 1),
    z,
    parent: value.parent ?? null,
  };
  if (result.parent !== null && (typeof result.parent !== 'string' || !idPattern.test(result.parent))) {
    throw new Error('Invalid breadcrumb parent');
  }
  for (const field of textFields) result[field] = text(value[field] ?? '', field);
  const narration = value.narration == null ? '' : text(value.narration, 'composition narration', 600).trim();
  if (narration) result.narration = narration;
  const rawChoices = normalizeRawChoices(value.choices);
  if (rawChoices && rawChoices.length) result.choices = rawChoices;
  return result;
}

function validateScene(compositions) {
  if (compositions.size > maxCompositions) throw new Error('Too many compositions');
  let totalSource = 0;
  for (const item of compositions.values()) {
    totalSource += textFields.reduce((size, field) => size + item[field].length, 0);
    const ancestors = new Set([item.id]);
    for (let parent = item.parent; parent; parent = compositions.get(parent).parent) {
      if (ancestors.has(parent) || !compositions.has(parent)) throw new Error('Invalid breadcrumb ancestry for ' + item.id);
      ancestors.add(parent);
    }
    if (item.choices) {
      const validated = validateChoices(item.choices, compositions);
      if (validated) item.choices = validated;
      else delete item.choices;
    }
  }
  if (totalSource > 2_000_000) throw new Error('Workspace source exceeds the document size limit');
}

function validateRegion(raw) {
  if (raw == null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid beat region');
  const x = number(raw.x, 'beat region x', 0, 0.95);
  const y = number(raw.y, 'beat region y', 0, 0.95);
  const width = number(raw.width, 'beat region width', 0.05, 1);
  const height = number(raw.height, 'beat region height', 0.05, 1);
  if (x + width > 1.001 || y + height > 1.001) throw new Error('Beat region exceeds panel bounds');
  return {
    x,
    y,
    width: Math.min(width, 1 - x),
    height: Math.min(height, 1 - y),
  };
}

function validateBeats(beats, compositions) {
  if (!Array.isArray(beats) || beats.length > maxBeats) throw new Error('Expected bounded beats array');
  return beats.map(entry => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid beat');
    const id = entry.id !== undefined ? entry.id : (entry.targetId ?? null);
    if (id !== null && (typeof id !== 'string' || !idPattern.test(id) || !compositions.has(id))) {
      throw new Error(`Unknown beat target "${id}": beat.id must match an existing or upserted composition ID (or null for overview)`);
    }
    const caption = text(entry.caption, 'beat caption', 220).trim();
    if (!caption) throw new Error('Beat caption cannot be empty');
    const narration = entry.narration == null ? '' : text(entry.narration, 'beat narration', 600).trim();
    const choices = validateChoices(entry.choices, compositions);
    const reveal = entry.reveal == null ? null : entry.reveal;
    if (reveal !== null && (!Number.isInteger(reveal) || reveal < 1 || reveal > 24)) {
      throw new Error('Invalid beat reveal step');
    }
    const step = entry.step == null ? '' : text(String(entry.step), 'beat step', 40).trim();
    const focusSelector = entry.focusSelector == null ? '' : text(entry.focusSelector, 'beat focusSelector', 120).trim();
    const region = validateRegion(entry.region);
    return {
      id,
      caption,
      ...(narration ? { narration } : {}),
      ...(choices ? { choices } : {}),
      ...(reveal !== null ? { reveal } : {}),
      ...(id !== null && step ? { step } : {}),
      ...(id !== null && focusSelector ? { focusSelector } : {}),
      ...(id !== null && region ? { region } : {}),
    };
  });
}

function validateLinks(links, compositions) {
  if (!Array.isArray(links) || links.length > maxLinks) throw new Error('Expected bounded links array');
  return links.map(entry => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid link');
    const { from, to } = entry;
    if (typeof from !== 'string' || !idPattern.test(from) || !compositions.has(from)) {
      throw new Error('Unknown link source: ' + from);
    }
    if (typeof to !== 'string' || !idPattern.test(to) || !compositions.has(to)) {
      throw new Error('Unknown link target: ' + to);
    }
    if (from === to) throw new Error('Self-link is not allowed: ' + from);
    const label = entry.label == null ? '' : text(entry.label, 'link label', 80).trim();
    return { from, to, label };
  });
}

function validateDocument(document) {
  if (document?.format !== 'contextarium-workspace' || document.version !== 1 || !Array.isArray(document.compositions)) {
    throw new Error('Expected a Contextarium workspace document, version 1');
  }
  const result = new Map();
  for (const value of document.compositions) {
    const item = composition(value);
    if (result.has(item.id)) throw new Error('Duplicate composition ID: ' + item.id);
    result.set(item.id, item);
  }
  validateScene(result);
  const beats = document.beats == null ? [] : validateBeats(document.beats, result);
  const links = document.links == null ? [] : validateLinks(document.links, result);
  return { compositions: result, beats, links };
}

export class Workspace {
  #items = new Map();
  #beats = [];
  #links = [];
  #revision = 0;
  #generation = 0;
  #freshness = 0;
  #closed = false;
  #listeners = new Set();

  constructor(sessionId, initialDocument) {
    this.sessionId = sessionId;
    if (initialDocument !== undefined) {
      const validated = validateDocument(initialDocument);
      this.#items = validated.compositions;
      this.#beats = validated.beats;
      this.#links = validated.links;
    }
  }

  ticket() {
    return { sessionId: this.sessionId, generation: this.#generation, revision: this.#revision, freshness: this.#freshness };
  }

  snapshot() {
    return { generation: this.#generation, revision: this.#revision, ...this.export() };
  }

  export() {
    return {
      format: 'contextarium-workspace',
      version: 1,
      compositions: structuredClone([...this.#items.values()]),
      ...(this.#beats.length ? { beats: structuredClone(this.#beats) } : {}),
      ...(this.#links.length ? { links: structuredClone(this.#links) } : {}),
    };
  }

  advanceContext() {
    this.#freshness++;
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #publish(update) {
    for (const listener of this.#listeners) listener(update);
  }

  import(document, base) {
    if (this.#closed || base?.generation !== this.#generation || base.revision !== this.#revision) return { status: 'stale' };
    const next = validateDocument(document);
    this.#items = next.compositions;
    this.#beats = next.beats;
    this.#links = next.links;
    this.#generation++;
    this.#revision = 0;
    const snapshot = this.snapshot();
    this.#publish({ type: 'snapshot', snapshot });
    return { status: 'committed', revision: this.#revision };
  }

  commit(ticket, candidate, presentation, options = {}) {
    const current = this.ticket();
    if (this.#closed || Object.keys(current).some(key => current[key] !== ticket?.[key])) return { status: 'stale' };
    if (!Array.isArray(candidate?.upsert) || !Array.isArray(candidate.remove) ||
        candidate.upsert.length > maxCompositions || candidate.remove.length > maxCompositions) {
      throw new Error('Expected bounded upsert and remove arrays');
    }
    const removeIfPresent = candidate.removeIfPresent ?? [];
    if (!Array.isArray(removeIfPresent) || removeIfPresent.length > maxCompositions) {
      throw new Error('Expected bounded removeIfPresent array');
    }
    const ignoreMissing = Boolean(options?.ignoreMissingRemovals);
    const pinnedSet = !options?.allowPinnedRemoval && Array.isArray(presentation?.pinnedIds) && presentation.pinnedIds.length
      ? new Set(presentation.pinnedIds)
      : null;
    const next = new Map(this.#items);
    const removals = new Set();
    const requestedRemovals = new Set();
    const skippedRemovals = [];
    const pinnedSkipped = [];
    for (const id of candidate.remove) {
      if (pinnedSet?.has(id) && next.has(id)) {
        if (!pinnedSkipped.includes(id)) pinnedSkipped.push(id);
        continue;
      }
      requestedRemovals.add(id);
      if (!next.delete(id)) {
        if (ignoreMissing) {
          if (!removals.has(id) && !skippedRemovals.includes(id)) skippedRemovals.push(id);
          continue;
        }
        throw new Error('Unknown or duplicate removal: ' + id);
      }
      removals.add(id);
    }
    for (const id of removeIfPresent) {
      if (typeof id !== 'string') throw new Error('Invalid removal ID');
      if (pinnedSet?.has(id) && next.has(id)) {
        if (!pinnedSkipped.includes(id)) pinnedSkipped.push(id);
        continue;
      }
      requestedRemovals.add(id);
      if (next.delete(id)) removals.add(id);
      else if (!removals.has(id) && !skippedRemovals.includes(id)) skippedRemovals.push(id);
    }
    const updates = new Map();
    for (const value of candidate.upsert) {
      const item = composition(value);
      if (updates.has(item.id) || removals.has(item.id) || requestedRemovals.has(item.id)) {
        throw new Error('Ambiguous update: ' + item.id);
      }
      updates.set(item.id, item);
      next.set(item.id, item);
    }
    if (removals.size) {
      for (const [id, item] of next) {
        if (!updates.has(id) && item.choices) {
          const kept = item.choices.filter(choice => choice.id === null || next.has(choice.id));
          if (kept.length !== item.choices.length) {
            const cloned = structuredClone(item);
            if (kept.length) cloned.choices = kept;
            else delete cloned.choices;
            next.set(id, cloned);
            updates.set(id, cloned);
          }
        }
      }
    }
    validateScene(next);
    const nextBeats = candidate.beats == null
      ? this.#beats
        .filter(beat => beat.id === null || next.has(beat.id))
        .map(beat => {
          if (!beat.choices) return beat;
          const kept = beat.choices.filter(choice => choice.id === null || next.has(choice.id));
          if (kept.length === beat.choices.length) return beat;
          const copy = { ...beat };
          if (kept.length) copy.choices = kept;
          else delete copy.choices;
          return copy;
        })
      : validateBeats(candidate.beats, next);
    const beatsChanged = JSON.stringify(nextBeats) !== JSON.stringify(this.#beats);
    const nextLinks = candidate.links == null
      ? this.#links.filter(link => next.has(link.from) && next.has(link.to))
      : validateLinks(candidate.links, next);
    const linksChanged = JSON.stringify(nextLinks) !== JSON.stringify(this.#links);
    const target = candidate.focusId || null;
    if (target && !next.has(target)) throw new Error('Unknown focus target: ' + target);
    const guidance = target && presentation?.follow ? {
      id: target, rendererId: presentation.rendererId, epoch: presentation.epoch,
    } : null;
    const skippedMeta = {
      ...(skippedRemovals.length ? { skippedRemovals } : {}),
      ...(pinnedSkipped.length ? { pinnedSkipped } : {}),
    };
    if (!updates.size && !removals.size && !guidance && !beatsChanged && !linksChanged) {
      return { status: 'unchanged', ...skippedMeta };
    }

    const baseRevision = this.#revision;
    this.#items = next;
    this.#beats = nextBeats;
    this.#links = nextLinks;
    this.#revision++;
    this.#publish({
      type: 'delta', generation: this.#generation, baseRevision, revision: this.#revision,
      upsert: structuredClone([...updates.values()]), remove: [...removals], guidance, focusId: target,
      ...(beatsChanged ? { beats: structuredClone(this.#beats) } : {}),
      ...(linksChanged ? { links: structuredClone(this.#links) } : {}),
    });
    return { status: 'committed', revision: this.#revision, ...skippedMeta };
  }

  close() {
    this.#closed = true;
    this.#generation++;
    this.#listeners.clear();
    this.#items.clear();
    this.#beats = [];
    this.#links = [];
  }
}
