
const ignoredCommands = /^\/(?:contextarium[:/])?(?:feedback|cx(?:-(?:brief|lab|compare|pr|bridge|narrate|feedback))?)(?:\s|$)/i;
const visualRequestCue = /\b(visuali[sz]e|diagram|map out|walk me through|flowchart|architecture|compare|comparison|trade-?offs?|contrast|simulate|model|graph|chart|timeline|breakdown|illustrate)\b/i;
const tablePattern = /^\s*\|.+\|\s*\r?\n\s*\|[\s:-]+\|/m;
const diagramPattern = /```mermaid\b|[─│┌┐└┘├┤┬┴┼→←↔⇒⇐]{3,}/;
const structuredCue = /\b(pros?\b[\s\S]*\bcons?\b|trade-?offs?|versus|\bvs\.?\b|step\s+\d|tick\s+\d|stage\s+\d|phase\s+\d|latency|throughput|bottleneck|backlog)\b/i;

export function sanitizeCandidate(candidate, snapshot, { pinnedIds = null } = {}) {
  if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.upsert) || !Array.isArray(candidate.remove)) {
    return { candidate, sanitized: null };
  }
  const pinnedSet = Array.isArray(pinnedIds) && pinnedIds.length ? new Set(pinnedIds) : null;
  const dropped = {};
  let filteredRemove = candidate.remove;
  if (pinnedSet) {
    const blocked = candidate.remove.filter(id => pinnedSet.has(id));
    if (blocked.length) {
      filteredRemove = candidate.remove.filter(id => !pinnedSet.has(id));
      dropped.pinnedRemoved = blocked;
    }
  }
  const nextIds = new Set((snapshot?.compositions ?? []).map(item => item.id));
  for (const id of filteredRemove) nextIds.delete(id);
  for (const item of candidate.upsert) {
    if (typeof item?.id === 'string' && item.id) nextIds.add(item.id);
  }
  const next = { ...candidate, remove: filteredRemove };
  if (next.focusId && !nextIds.has(next.focusId)) {
    next.focusId = null;
    dropped.focusId = candidate.focusId;
  }
  const filterChoices = choices => {
    if (!Array.isArray(choices)) return choices;
    const valid = choices.filter(entry => {
      if (!entry || typeof entry !== 'object') return false;
      const target = entry.id !== undefined ? entry.id : (entry.targetId ?? null);
      return target == null || (typeof target === 'string' && nextIds.has(target));
    });
    return valid.length ? valid : undefined;
  };
  next.upsert = next.upsert.map(item => {
    if (!item || typeof item !== 'object' || !Array.isArray(item.choices)) return item;
    const validChoices = filterChoices(item.choices);
    if (validChoices?.length === item.choices.length) return item;
    dropped.choices = (dropped.choices ?? 0) + (item.choices.length - (validChoices?.length ?? 0));
    const copy = { ...item };
    if (validChoices) copy.choices = validChoices;
    else delete copy.choices;
    return copy;
  });
  if (Array.isArray(next.beats)) {
    const validBeats = next.beats.filter(entry =>
      entry && typeof entry === 'object' &&
      (entry.id == null || (typeof entry.id === 'string' && nextIds.has(entry.id))) &&
      typeof entry.caption === 'string' && entry.caption.trim()
    ).map(entry => {
      if (!Array.isArray(entry.choices)) return entry;
      const validChoices = filterChoices(entry.choices);
      if (validChoices?.length === entry.choices.length) return entry;
      dropped.choices = (dropped.choices ?? 0) + (entry.choices.length - (validChoices?.length ?? 0));
      const copy = { ...entry };
      if (validChoices) copy.choices = validChoices;
      else delete copy.choices;
      return copy;
    });
    const droppedCount = next.beats.length - validBeats.length;
    if (droppedCount > 0) {
      dropped.beats = droppedCount;
      next.beats = validBeats.length > 0 ? validBeats : null;
    } else if (dropped.choices) {
      next.beats = validBeats;
    }
  }
  if (Array.isArray(next.links)) {
    const validLinks = next.links.filter(entry =>
      entry && typeof entry === 'object' &&
      typeof entry.from === 'string' && nextIds.has(entry.from) &&
      typeof entry.to === 'string' && nextIds.has(entry.to) &&
      entry.from !== entry.to
    );
    const droppedCount = next.links.length - validLinks.length;
    if (droppedCount > 0) {
      dropped.links = droppedCount;
      next.links = validLinks.length > 0 ? validLinks : null;
    }
  }
  return { candidate: next, sanitized: Object.keys(dropped).length ? dropped : null };
}

export function isVisualArtifact(turn) {
  const user = typeof turn?.user === 'string' ? turn.user.trim() : '';
  const assistant = typeof turn?.assistant === 'string' ? turn.assistant.trim() : '';
  if (visualRequestCue.test(user)) return true;
  if (assistant.length < 120) return false;
  if (tablePattern.test(assistant) || diagramPattern.test(assistant)) return true;
  if ((assistant.match(/^\s*\d+\.\s+\S/gm)?.length ?? 0) >= 3) return true;
  if ((assistant.match(/^\s*#{2,3}\s+\S/gm)?.length ?? 0) >= 3) return true;
  return assistant.length >= 220 && structuredCue.test(assistant);
}

export class Coordinator {
  workspace;
  compose;
  presentation;
  onStatus;
  onPublicationError;
  delay;
  #pending;
  #active;
  #timer;
  #closed = false;
  #context = [];
  #mode = 'off';

  constructor({ workspace, compose, presentation, onStatus = (_text = '', _kind = '') => {}, onPublicationError = () => {}, delay = 450 }) {
    Object.assign(this, { workspace, compose, presentation, onStatus, onPublicationError, delay });
  }

  get mode() {
    return this.#mode;
  }

  configure(setting) {
    const next = setting === true || setting === 'always' ? 'always'
      : setting === 'smart' ? 'smart'
      : 'off';
    const changed = this.#mode !== next;
    this.#mode = next;
    const automatic = next !== 'off';
    if (!automatic && this.#pending?.request.kind === 'conversation') {
      this.#pending = undefined;
      clearTimeout(this.#timer);
    }
    if (!automatic && this.#active?.kind === 'conversation') {
      this.#active.controller.abort(new Error('Automatic composition paused'));
    }
    if (changed && !this.#pending && (!this.#active || this.#active.controller.signal.aborted)) {
      this.onStatus(next === 'smart' ? 'Smart auto-composition on'
        : next === 'always' ? 'Automatic composition on' : 'Automatic composition paused', 'notice');
    }
    return automatic;
  }

  observe(turn) {
    if (this.#closed || ignoredCommands.test(turn.user?.trimStart() ?? '')) return;
    const { handled, ...record } = turn;
    this.#context = [...this.#context.slice(-3), record];
    if (handled || this.#mode === 'off') return;
    if (this.#mode === 'smart' && !isVisualArtifact(record)) return;
    if (this.#active?.kind === 'explicit' || this.#pending?.request.kind === 'explicit') return;
    this.workspace.advanceContext();
    this.#pending = { request: { kind: 'conversation' }, queuedAt: Date.now() };
    const delay = this.workspace.snapshot().compositions.length ? this.delay : Math.min(this.delay, 50);
    this.#schedule(delay);
    if (this.#active?.kind === 'conversation') this.#active.controller.abort(new Error('Superseded by a newer conversation turn'));
  }

  request(intent, context = '', options = {}) {
    if (this.#closed) return false;
    this.workspace.advanceContext();
    const strategy = options?.strategy && ['auto', 'single', 'parallel'].includes(options.strategy)
      ? options.strategy
      : null;
    this.#pending = {
      request: { kind: 'explicit', intent, context, ...(strategy ? { strategy } : {}) },
      queuedAt: Date.now(),
    };
    this.#active?.controller.abort(new Error('Superseded by a newer visualization request'));
    this.#schedule(0);
    return true;
  }

  #detail(request) {
    const raw = request?.kind === 'explicit' ? request.intent : this.#context.at(-1)?.user;
    if (typeof raw !== 'string') return null;
    const clean = raw.replace(/\s+/g, ' ').trim();
    return clean ? (clean.length > 96 ? clean.slice(0, 95) + '…' : clean) : null;
  }

  #schedule(delay) {
    if (this.#active || this.#closed) return;
    clearTimeout(this.#timer);
    const label = this.#pending?.request.stage === 'enrich' ? 'Enriching workspace' : 'Composition queued';
    this.onStatus(label, 'busy', this.#detail(this.#pending?.request));
    this.#timer = setTimeout(() => { void this.#run(); }, delay);
  }

  async #run() {
    if (!this.#pending || this.#closed) return;
    const { request, queuedAt } = this.#pending;
    this.#pending = undefined;
    const ticket = this.workspace.ticket();
    const snapshot = this.workspace.snapshot();
    const stage = request.stage ?? (snapshot.compositions.length === 0 ? 'seed' : 'update');
    const activeRequest = { ...request, stage };
    const presentation = this.presentation();
    const controller = new AbortController();
    const timing = { queuedAt, composingAt: Date.now(), publishedAt: null, publicationStatus: null, stage };
    this.#active = { controller, kind: activeRequest.kind };
    this.onStatus(stage === 'enrich' ? 'Enriching workspace' : 'Composing', 'busy', this.#detail(activeRequest));
    let composed = false;
    try {
      const rawCandidate = await this.compose({
        request: activeRequest, workspace: snapshot, presentation, conversation: structuredClone(this.#context),
      }, controller.signal, timing);
      composed = true;
      if (controller.signal.aborted) return;
      const { candidate, sanitized } = sanitizeCandidate(rawCandidate, snapshot, {
        pinnedIds: presentation?.pinnedIds ?? null,
      });
      if (sanitized) timing.sanitized = sanitized;
      const result = this.workspace.commit(ticket, candidate, presentation);
      timing.publicationStatus = result.status;
      if (result.status === 'committed') timing.publishedAt = Date.now();
      if (result.status === 'stale' && activeRequest.kind === 'explicit' && this.#pending?.request.kind !== 'explicit' &&
          this.workspace.ticket().generation === ticket.generation) {
        this.#pending = { request: activeRequest, queuedAt: Date.now() };
      }
      const followUp = stage === 'seed' && result.status === 'committed' && typeof candidate?.followUp === 'string'
        ? candidate.followUp.trim().slice(0, 1_500) : '';
      const shouldEnrich = Boolean(followUp) && !this.#pending && !this.#closed &&
        (activeRequest.kind === 'explicit' || this.#mode !== 'off');
      if (shouldEnrich) {
        this.#pending = {
          request: {
            kind: activeRequest.kind,
            stage: 'enrich',
            intent: followUp,
            ...(activeRequest.intent ? { originIntent: activeRequest.intent } : {}),
            ...(activeRequest.context ? { context: activeRequest.context } : {}),
          },
          queuedAt: Date.now(),
        };
      }
      const showResult = result.status === 'committed' || (result.status === 'unchanged' && activeRequest.kind === 'explicit');
      if (!shouldEnrich) {
        this.onStatus(result.status === 'committed' ? 'Workspace updated' :
          result.status === 'stale' ? 'Superseded update discarded' : 'Workspace is current', showResult ? 'notice' : 'idle');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : String(error);
        timing.publicationStatus = 'error';
        timing.publicationError = message;
        if (composed) this.onPublicationError(message, timing);
        this.onStatus(message || 'Composition failed', 'error');
      }
    } finally {
      this.#active = undefined;
      if (controller.signal.aborted) timing.publicationStatus = 'cancelled';
      if (this.#pending) this.#schedule(this.#pending.request.kind === 'explicit' || this.#pending.request.stage === 'enrich' ? 0 : this.delay);
    }
  }

  reset(reason = 'Workspace reset') {
    this.#pending = undefined;
    clearTimeout(this.#timer);
    this.#active?.controller.abort(new Error(reason));
  }

  close() {
    this.#closed = true;
    this.reset('Session closed');
  }
}
