
export class Coordinator {
  #pending;
  #active;
  #timer;
  #closed = false;
  #context = [];
  #automatic = false;

  constructor({ workspace, compose, presentation, onStatus = () => {}, delay = 450 }) {
    Object.assign(this, { workspace, compose, presentation, onStatus, delay });
  }

  configure(automatic) {
    const changed = this.#automatic !== automatic;
    this.#automatic = automatic;
    if (!automatic && this.#pending?.request.kind === 'conversation') {
      this.#pending = undefined;
      clearTimeout(this.#timer);
    }
    if (!automatic && this.#active?.kind === 'conversation') {
      this.#active.controller.abort(new Error('Automatic composition paused'));
    }
    if (changed && !this.#pending && (!this.#active || this.#active.controller.signal.aborted)) {
      this.onStatus(automatic ? 'Automatic composition on' : 'Automatic composition paused', 'notice');
    }
    return this.#automatic;
  }

  observe(turn) {
    if (this.#closed || /^\/(?:contextarium[:/])?feedback(?:\s|$)/i.test(turn.user?.trimStart())) return;
    this.#context = [...this.#context.slice(-3), turn];
    if (!this.#automatic) return;
    this.workspace.advanceContext();
    if (this.#pending?.request.kind !== 'explicit') {
      this.#pending = { request: { kind: 'conversation' }, queuedAt: Date.now() };
      const delay = this.workspace.snapshot().compositions.length ? this.delay : Math.min(this.delay, 50);
      this.#schedule(delay);
    }
    if (this.#active?.kind === 'conversation') this.#active.controller.abort(new Error('Superseded by a newer conversation turn'));
  }

  request(intent, context = '') {
    if (this.#closed) return false;
    this.workspace.advanceContext();
    this.#pending = { request: { kind: 'explicit', intent, context }, queuedAt: Date.now() };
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
    this.onStatus('Composition queued', 'busy', this.#detail(this.#pending?.request));
    this.#timer = setTimeout(() => { void this.#run(); }, delay);
  }

  async #run() {
    if (!this.#pending || this.#closed) return;
    const { request, queuedAt } = this.#pending;
    this.#pending = undefined;
    const ticket = this.workspace.ticket();
    const presentation = this.presentation();
    const controller = new AbortController();
    const timing = { queuedAt, composingAt: Date.now(), publishedAt: null, publicationStatus: null };
    this.#active = { controller, kind: request.kind };
    this.onStatus('Composing', 'busy', this.#detail(request));
    try {
      const candidate = await this.compose({
        request, workspace: this.workspace.snapshot(), presentation, conversation: structuredClone(this.#context),
      }, controller.signal, timing);
      if (controller.signal.aborted) return;
      const result = this.workspace.commit(ticket, candidate, presentation);
      timing.publicationStatus = result.status;
      if (result.status === 'committed') timing.publishedAt = Date.now();
      if (result.status === 'stale' && request.kind === 'explicit' && this.#pending?.request.kind !== 'explicit' &&
          this.workspace.ticket().generation === ticket.generation) {
        this.#pending = { request, queuedAt: Date.now() };
      }
      const showResult = result.status === 'committed' || (result.status === 'unchanged' && request.kind === 'explicit');
      this.onStatus(result.status === 'committed' ? 'Workspace updated' :
        result.status === 'stale' ? 'Superseded update discarded' : 'Workspace is current', showResult ? 'notice' : 'idle');
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : String(error);
        timing.publicationStatus = 'error';
        timing.publicationError = message;
        this.onStatus(message || 'Composition failed', 'error');
      }
    } finally {
      this.#active = undefined;
      if (controller.signal.aborted) timing.publicationStatus = 'cancelled';
      if (this.#pending) this.#schedule(this.#pending.request.kind === 'explicit' ? 0 : this.delay);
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
