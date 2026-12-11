export function createPanelManager(ctx) {
  const { dom, items, mounted, pinnedIds, bus, boundSteppers, scriptErrors, cssErrors, motion, worldLinks } = ctx;

  const emitBus = (eventName, payload, sourceId = null) => {
    if (typeof eventName !== 'string' || !eventName) return;
    if (eventName === 'select') {
      ctx.activeSelection = payload?.key == null ? null : { ...payload, sourceId: payload.sourceId ?? sourceId };
    }
    const listeners = bus.get(eventName);
    if (!listeners?.size) return;
    for (const listener of [...listeners]) {
      try { listener(payload, { event: eventName, sourceId }); }
      catch (error) { console.warn('Composition event handler failed', error); }
    }
  };

  const onBus = (eventName, handler, signal) => {
    if (typeof eventName !== 'string' || !eventName || typeof handler !== 'function') return () => {};
    let listeners = bus.get(eventName);
    if (!listeners) {
      listeners = new Set();
      bus.set(eventName, listeners);
    }
    listeners.add(handler);
    const unsubscribe = () => {
      listeners.delete(handler);
      if (!listeners.size) bus.delete(eventName);
    };
    signal?.addEventListener('abort', unsubscribe, { once: true });
    return unsubscribe;
  };

  const collectDiagnostics = () => {
    const list = [];
    for (const [id, message] of scriptErrors) {
      if (items.has(id)) list.push({ id, kind: 'script-error', message });
    }
    for (const [id, message] of cssErrors) {
      if (items.has(id)) list.push({ id, kind: 'css-error', message });
    }
    for (const [id, entry] of mounted) {
      const item = items.get(id);
      if (!item || item.opacity === 0) continue;
      for (const el of entry.root.querySelectorAll('[data-focus]')) {
        const target = el.getAttribute('data-focus');
        if (target && !items.has(target)) {
          list.push({ id, kind: 'missing-focus-target', target, message: 'Missing data-focus target: ' + target });
        }
        if (list.length >= 40) break;
      }
      if (list.length < 40 && entry.root.clientWidth > 0 && entry.root.clientHeight > 0 && !entry.root.querySelector('[data-native-scroll]')) {
        const style = getComputedStyle(entry.root);
        const overflowX = entry.root.scrollWidth - entry.root.clientWidth;
        const overflowY = entry.root.scrollHeight - entry.root.clientHeight;
        if ((overflowX > 24 && style.overflowX !== 'auto' && style.overflowX !== 'scroll') ||
            (overflowY > 24 && style.overflowY !== 'auto' && style.overflowY !== 'scroll')) {
          list.push({
            id, kind: 'overflow',
            message: `Content overflows box (${entry.root.scrollWidth}x${entry.root.scrollHeight} > ${entry.root.clientWidth}x${entry.root.clientHeight})`,
          });
        }
      }
      if (list.length >= 40) break;
    }
    return list.slice(0, 40);
  };

  const select = id => {
    ctx.selected = id && items.get(id)?.opacity > 0 ? id : null;
    for (const [key, entry] of mounted) entry.node.setAttribute('aria-current', key === ctx.selected ? 'true' : 'false');
    for (const group of worldLinks.children) {
      const active = Boolean(ctx.selected && (group.dataset.from === ctx.selected || group.dataset.to === ctx.selected));
      group.dataset.active = String(active);
    }
    dom.byId('jump').value = ctx.selected ?? '';
    ctx.actions.report?.();
  };

  const updateCompositionControls = () => {
    const jump = dom.byId('jump');
    const visibleItems = [...items.values()].filter(item => item.opacity > 0);
    const hasContent = visibleItems.length > 0;
    /** @type {(HTMLOptionElement | HTMLOptGroupElement)[]} */
    const nodes = [new Option(hasContent ? 'Overview' : 'Focus…', '')];
    if (hasContent) {
      const panelGroup = document.createElement('optgroup');
      panelGroup.label = 'Panels';
      for (const item of visibleItems) panelGroup.append(new Option(item.title, item.id));
      nodes.push(panelGroup);
    }
    if (ctx.beats.length > 0) {
      const beatGroup = document.createElement('optgroup');
      beatGroup.label = 'Story Beats';
      ctx.beats.forEach((beat, idx) => {
        const fallbackTitle = beat.id ? (items.get(beat.id)?.title ?? beat.id) : 'Overview';
        const rawLabel = (beat.caption || fallbackTitle).trim();
        const shortLabel = rawLabel.length > 52 ? rawLabel.slice(0, 51) + '…' : rawLabel;
        beatGroup.append(new Option(`${idx + 1}. ${shortLabel}`, `beat:${idx}`));
      });
      nodes.push(beatGroup);
    }
    jump.replaceChildren(...nodes);
    jump.value = ctx.selected ?? '';
    jump.disabled = !hasContent && !ctx.beats.length;
    dom.byId('select-text').disabled = !hasContent;
    const firstContent = !dom.empty.hidden && hasContent;
    dom.empty.hidden = hasContent;
    return firstContent;
  };

  const clearBeatReveals = () => {
    for (const entry of mounted.values()) {
      delete entry.node.dataset.revealActive;
      for (const el of entry.root.querySelectorAll('[data-reveal]')) {
        delete el.dataset.revealed;
      }
    }
  };

  const applyBeatReveal = beat => {
    clearBeatReveals();
    if (!beat || !beat.id || !Number.isInteger(beat.reveal)) return;
    const entry = mounted.get(beat.id);
    if (!entry) return;
    const nodes = entry.root.querySelectorAll('[data-reveal]');
    if (!nodes.length) return;
    entry.node.dataset.revealActive = 'true';
    for (const el of nodes) {
      const step = Number(el.dataset.reveal);
      el.dataset.revealed = String(!Number.isFinite(step) || step <= beat.reveal);
    }
  };

  const hasBalancedCssBraces = css => {
    const text = String(css ?? '');
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"' || ch === "'") {
        i++;
        while (i < text.length) {
          if (text[i] === '\\') { i += 2; continue; }
          if (text[i] === ch) break;
          i++;
        }
        continue;
      }
      if (ch === '/' && text[i + 1] === '*') {
        const end = text.indexOf('*/', i + 2);
        if (end === -1) return false;
        i = end + 1;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth < 0) return false;
      }
    }
    return depth === 0;
  };

  const unwrapRedundantScope = (css, scopeId, itemId) => {
    const text = String(css ?? '');
    if (!/@scope\b/i.test(text)) return text;
    const redundant = new Set(['', `(#${scopeId})`, `(#${itemId})`]);
    let out = '';
    let i = 0;
    let depth = 0;
    const n = text.length;
    const skipString = (start, quote) => {
      let j = start + 1;
      while (j < n) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === quote) return j + 1;
        j++;
      }
      return n;
    };
    const skipComment = start => {
      const end = text.indexOf('*/', start + 2);
      return end === -1 ? n : end + 2;
    };
    while (i < n) {
      const ch = text[i];
      if (ch === '"' || ch === "'") {
        const end = skipString(i, ch);
        out += text.slice(i, end);
        i = end;
        continue;
      }
      if (ch === '/' && text[i + 1] === '*') {
        const end = skipComment(i);
        out += text.slice(i, end);
        i = end;
        continue;
      }
      if (depth === 0 && ch === '@' && text.slice(i, i + 6).toLowerCase() === '@scope' && !/[a-z0-9_-]/i.test(text[i + 6] ?? '')) {
        let j = i + 6;
        while (j < n && text[j] !== '{' && text[j] !== ';') {
          if (text[j] === '"' || text[j] === "'") j = skipString(j, text[j]);
          else if (text[j] === '/' && text[j + 1] === '*') j = skipComment(j);
          else j++;
        }
        if (j < n && text[j] === '{') {
          const prelude = text.slice(i + 6, j).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, '');
          if (redundant.has(prelude)) {
            let k = j + 1;
            let innerDepth = 1;
            while (k < n && innerDepth > 0) {
              const c = text[k];
              if (c === '"' || c === "'") k = skipString(k, c);
              else if (c === '/' && text[k + 1] === '*') k = skipComment(k);
              else if (c === '{') { innerDepth++; k++; }
              else if (c === '}') { innerDepth--; k++; }
              else k++;
            }
            if (innerDepth === 0) {
              out += unwrapRedundantScope(text.slice(j + 1, k - 1), scopeId, itemId);
              i = k;
              continue;
            }
          }
        }
      }
      if (ch === '{') depth++;
      else if (ch === '}' && depth > 0) depth--;
      out += ch;
      i++;
    }
    return out;
  };

  const fitOverflowHeights = () => {
    let changed = false;
    for (const [id, entry] of mounted) {
      const item = items.get(id);
      if (!item || item.opacity === 0) continue;
      const { node, root } = entry;
      if (root.clientHeight <= 0 || root.querySelector('[data-native-scroll]')) continue;
      const rootStyle = getComputedStyle(root);
      if (['hidden', 'clip', 'auto', 'scroll'].includes(rootStyle.overflowY)) continue;

      let needed = root.scrollHeight;
      const frame = root.children.length === 1 ? root.firstElementChild : null;
      if (frame) {
        const frameStyle = getComputedStyle(frame);
        if (['hidden', 'clip', 'auto', 'scroll'].includes(frameStyle.overflowY)) continue;
        if (frame.scrollHeight > frame.clientHeight + 1) {
          const padBottom = Math.ceil(parseFloat(frameStyle.paddingBottom) || 0);
          const frameRect = frame.getBoundingClientRect();
          const scale = Math.max(0.001, (item.scale || 1) * ctx.camera.zoom);
          let childBottom = frame.scrollHeight;
          for (const child of frame.children) {
            const r = child.getBoundingClientRect();
            if (r.height > 0) childBottom = Math.max(childBottom, (r.bottom - frameRect.top) / scale);
          }
          needed = Math.max(needed, Math.min(frame.scrollHeight + padBottom, Math.ceil(childBottom) + padBottom));
        }
        const lodDetail = frame.matches('.ct-lod-stack, .ct-landmark') ? frame.querySelector(':scope > .ct-lod-detail') : null;
        if (lodDetail) {
          const detailStyle = getComputedStyle(lodDetail);
          if (!['hidden', 'clip', 'auto', 'scroll'].includes(detailStyle.overflowY) && lodDetail.scrollHeight > lodDetail.clientHeight + 1) {
            const padBottom = Math.ceil(parseFloat(detailStyle.paddingBottom) || 0);
            needed = Math.max(needed, lodDetail.scrollHeight + padBottom);
          }
        }
      }

      const baseHeight = item.height;
      let target = baseHeight;
      if (needed > baseHeight + 2) {
        let maxAllowed = Math.min(baseHeight * 2, baseHeight + 360);
        const scale = item.scale || 1;
        const left = item.x;
        const right = item.x + item.width * scale;
        const baseBottom = item.y + baseHeight * scale;
        for (const other of items.values()) {
          if (other.id === id || other.opacity === 0 || (other.z ?? 0) !== (item.z ?? 0)) continue;
          const otherRight = other.x + other.width * (other.scale || 1);
          if (other.x < right - 4 && otherRight > left + 4 && other.y >= baseBottom - 4) {
            const clearanceLocal = Math.floor((other.y - 16 - item.y) / scale);
            if (clearanceLocal >= baseHeight) maxAllowed = Math.min(maxAllowed, clearanceLocal);
            else maxAllowed = baseHeight;
          }
        }
        target = Math.min(Math.ceil(needed), Math.max(baseHeight, maxAllowed));
      }

      if (target !== entry.fittedHeight) {
        entry.fittedHeight = target;
        if (entry.justCreated) {
          node.style.transition = 'none';
          node.style.height = target + 'px';
          void node.offsetHeight;
          node.style.transition = '';
        } else {
          node.style.height = target + 'px';
        }
        changed = true;
      }
      entry.justCreated = false;
    }
    return changed;
  };

  const syncCurationState = (id, entry) => {
    if (!entry) return;
    const pinned = pinnedIds.has(id);
    if (pinned) entry.node.dataset.pinned = 'true';
    else delete entry.node.dataset.pinned;
    if (entry.pinBtn) {
      entry.pinBtn.textContent = pinned ? 'Pinned' : 'Pin';
      entry.pinBtn.setAttribute('aria-pressed', String(pinned));
      entry.pinBtn.setAttribute('aria-label', pinned ? 'Unpin panel' : 'Pin panel');
      entry.pinBtn.title = pinned ? 'Unpin panel (protected from updates)' : 'Pin panel (protect from updates)';
    }
    if (entry.dismissBtn) {
      entry.dismissBtn.disabled = pinned;
      entry.dismissBtn.title = pinned ? 'Unpin panel to remove' : 'Remove panel';
    }
  };

  const buildCurationBar = id => {
    if (ctx.standaloneDoc) return null;
    const bar = document.createElement('div');
    bar.className = 'composition-curation';
    bar.setAttribute('data-no-pan', '');
    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'curation-pin';
    pinBtn.textContent = 'Pin';
    pinBtn.setAttribute('aria-label', 'Pin panel');
    pinBtn.setAttribute('aria-pressed', 'false');
    pinBtn.addEventListener('click', event => {
      event.stopPropagation();
      const nowPinned = !pinnedIds.has(id);
      if (nowPinned) pinnedIds.add(id);
      else pinnedIds.delete(id);
      syncCurationState(id, mounted.get(id));
      const title = items.get(id)?.title ?? id;
      ctx.actions.showActivity?.((nowPinned ? 'Pinned ' : 'Unpinned ') + title, 'notice');
      ctx.actions.report?.();
    });
    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'curation-dismiss';
    dismissBtn.textContent = '×';
    dismissBtn.setAttribute('aria-label', 'Remove panel');
    dismissBtn.title = 'Remove panel';
    dismissBtn.addEventListener('click', async event => {
      event.stopPropagation();
      if (pinnedIds.has(id) || dismissBtn.disabled) return;
      const title = items.get(id)?.title ?? id;
      dismissBtn.disabled = true;
      try {
        await ctx.actions.post('remove', { id, base: { generation: ctx.generation, revision: ctx.revision } });
        ctx.actions.showActivity?.('Removed ' + title, 'notice');
      } catch (error) {
        dismissBtn.disabled = pinnedIds.has(id);
        ctx.actions.showActivity?.(error.message, 'error');
      }
    });
    bar.append(pinBtn, dismissBtn);
    return { bar, pinBtn, dismissBtn };
  };

  const applyMount = (item, { animate = false } = {}) => {
    let entry = mounted.get(item.id);
    const created = !entry;
    if (!entry) {
      const node = document.createElement('article');
      const root = document.createElement('div');
      node.className = 'composition';
      node.id = 'surface-' + item.id;
      root.className = 'composition-surface';
      const curation = buildCurationBar(item.id);
      node.append(root);
      if (curation) node.append(curation.bar);
      let narrationBtn = null;
      if (ctx.standaloneDoc && (ctx.narrationAudio || ctx.speechNarration)) {
        narrationBtn = document.createElement('button');
        narrationBtn.type = 'button';
        narrationBtn.className = 'composition-narration-btn';
        narrationBtn.setAttribute('data-no-pan', '');
        narrationBtn.setAttribute('aria-pressed', 'false');
        narrationBtn.textContent = '▶ Listen';
        narrationBtn.hidden = true;
        narrationBtn.addEventListener('click', event => {
          event.stopPropagation();
          if (ctx.playing && (ctx.activePanelPlayback?.panelId === item.id || (ctx.beatIndex >= 0 && ctx.beats[ctx.beatIndex]?.id === item.id))) {
            ctx.actions.stopPlayback?.();
          } else {
            ctx.actions.playPanel?.(item.id);
          }
        });
        node.append(narrationBtn);
      }
      dom.world.append(node);
      entry = {
        node,
        root,
        curationBar: curation?.bar ?? null,
        pinBtn: curation?.pinBtn ?? null,
        dismissBtn: curation?.dismissBtn ?? null,
        narrationBtn,
        source: null,
        lod: null,
        fittedHeight: item.height,
        justCreated: true,
        dispose: () => {},
      };
      mounted.set(item.id, entry);
    }
    const { node, root } = entry;
    syncCurationState(item.id, entry);
    if (entry.narrationBtn) entry.narrationBtn.hidden = !(ctx.actions.panelHasNarration?.(item.id));
    const sourceChanged = !(entry.source?.html === item.html && entry.source.css === item.css && entry.source.js === item.js);
    const heightChanged = entry.source?.height !== item.height || entry.source?.width !== item.width;
    if (created || sourceChanged || heightChanged) entry.fittedHeight = item.height;
    node.style.left = item.x + 'px';
    node.style.top = item.y + 'px';
    node.style.width = item.width + 'px';
    node.style.height = entry.fittedHeight + 'px';
    node.style.transform = 'scale(' + item.scale + ')';
    node.style.zIndex = String(item.z ?? 0);
    ctx.actions.updateLod?.(entry, item);
    if (created && animate && !motion.matches && item.opacity > 0) {
      node.style.opacity = '0';
      node.classList.add('arrived');
      node.addEventListener('animationend', () => node.classList.remove('arrived'), { once: true });
      requestAnimationFrame(() => {
        if (mounted.get(item.id)?.node === node) node.style.opacity = item.opacity;
      });
    } else {
      node.style.opacity = item.opacity;
    }
    node.style.pointerEvents = item.opacity ? '' : 'none';
    node.inert = item.opacity === 0;
    node.setAttribute('aria-label', item.title);
    if (entry.source?.html === item.html && entry.source.css === item.css && entry.source.js === item.js) return;

    entry.dispose();
    entry.source = item;
    if (entry.curationBar) node.replaceChildren(root, entry.curationBar);
    else node.replaceChildren(root);
    root.innerHTML = item.html;
    const controller = new AbortController();
    const cleanup = [];
    cssErrors.delete(item.id);
    if (item.css) {
      const normalizedCss = unwrapRedundantScope(item.css, node.id, item.id);
      if (!hasBalancedCssBraces(normalizedCss)) {
        cssErrors.set(item.id, 'Composition CSS contains unbalanced braces');
      } else {
        const style = document.createElement('style');
        style.textContent = '@scope (#' + node.id + ') {\n' + normalizedCss + '\n}';
        node.prepend(style);
        if (normalizedCss.replace(/\/\*[\s\S]*?\*\//g, '').trim()) {
          try {
            const outer = /** @type {any} */ (style.sheet?.cssRules?.[0]);
            if (!outer || (outer.cssRules && outer.cssRules.length === 0)) {
              cssErrors.set(item.id, 'Composition CSS produced no valid rules');
            }
          } catch {}
        }
      }
    }
    entry.dispose = () => {
      controller.abort();
      for (const callback of cleanup.reverse()) {
        try { callback(); } catch (error) { console.warn('Composition cleanup failed', error); }
      }
    };
    const drawSvgElement = target => {
      if (!target) return;
      if (typeof target.getTotalLength === 'function' && !target.hasAttribute('pathLength')) {
        try {
          const len = target.getTotalLength();
          if (Number.isFinite(len) && len > 0) target.style.setProperty('--ct-path-len', String(Math.ceil(len)));
        } catch {}
      }
      if (motion.matches) target.classList.add('is-drawn');
      else requestAnimationFrame(() => target.classList.add('is-drawn'));
    };
    const prepareStrokeDraws = () => {
      for (const el of root.querySelectorAll('.ct-draw')) drawSvgElement(el);
    };
    const lifecycle = {
      signal: controller.signal,
      onCleanup: callback => { if (typeof callback === 'function') cleanup.push(callback); },
      focus: (id, options) => {
        if (id) ctx.actions.focus?.(id, true);
        else ctx.actions.overview?.(true, true);
        if (options && options.select !== undefined) {
          emitBus('select', { key: options.select, targetId: id || null, sourceId: item.id, detail: options.detail ?? null }, item.id);
        }
      },
      emit: (eventName, payload) => emitBus(eventName, payload, item.id),
      on: (eventName, handler) => onBus(eventName, handler, controller.signal),
      select: (key, detail = null) => emitBus('select', { key, targetId: null, sourceId: item.id, detail }, item.id),
      get selection() { return ctx.activeSelection; },
      drawSvg: target => {
        const els = typeof target === 'string'
          ? [...root.querySelectorAll(target)]
          : target
            ? [target]
            : [...root.querySelectorAll('.ct-draw')];
        els.forEach(drawSvgElement);
      },
    };
    entry.steppers = [];
    const createPanelStepper = (options = {}) => {
      const container = options.container ?? root.querySelector('[data-ct-stepper]') ?? root.firstElementChild ?? root;
      boundSteppers.add(container);
      const attr = options.attr ?? container.getAttribute('data-step-attr') ?? 'data-step';
      const rawEvent = options.event !== undefined ? options.event : (container.getAttribute('data-ct-stepper') || 'step');
      const eventName = typeof rawEvent === 'string' ? rawEvent.trim() : '';
      const buttonSelector = options.buttonSelector ?? '[data-step-btn]';
      const sync = options.sync !== undefined ? Boolean(options.sync) : container.getAttribute('data-step-sync') !== 'false';
      const containerButtons = [...container.querySelectorAll(buttonSelector)];
      const buttons = containerButtons.length ? containerButtons : [...root.querySelectorAll(buttonSelector)];
      const steps = [];
      for (const btn of buttons) {
        const val = btn.getAttribute('data-step-btn');
        if (val != null && !steps.includes(val)) steps.push(val);
      }
      const initial = options.initial ?? container.getAttribute('data-initial') ?? steps[0] ?? '1';
      let current = String(initial);
      const stepRank = value => {
        const num = Number(value);
        if (Number.isFinite(num)) return num;
        const idx = steps.indexOf(String(value));
        return idx >= 0 ? idx : 0;
      };
      const apply = (rawStep, { broadcast = false } = {}) => {
        const next = String(rawStep);
        current = next;
        container.setAttribute(attr, next);
        let activeBtn = null;
        for (const btn of buttons) {
          const isActive = btn.getAttribute('data-step-btn') === next;
          if (isActive && !activeBtn) activeBtn = btn;
          btn.setAttribute('aria-pressed', String(isActive));
          btn.classList.toggle('is-active', isActive);
        }
        const statusEl = container.querySelector('[data-step-status]') ?? root.querySelector('[data-step-status]');
        if (statusEl) {
          const label = options.labels?.[next] ?? activeBtn?.getAttribute('data-step-label');
          if (label != null) statusEl.textContent = label;
        }
        const showScope = containerButtons.length ? container : root;
        for (const el of showScope.querySelectorAll('[data-step-show]')) {
          const allowed = String(el.getAttribute('data-step-show') ?? '')
            .split(',')
            .map(part => part.trim())
            .filter(Boolean);
          el.setAttribute('data-step-state', allowed.includes(next) ? 'active' : 'future');
        }
        const nextRank = stepRank(next);
        for (const el of showScope.querySelectorAll('[data-step-min]')) {
          const minRank = stepRank(el.getAttribute('data-step-min'));
          if (nextRank < minRank) el.setAttribute('data-step-state', 'future');
          else if (nextRank === minRank) el.setAttribute('data-step-state', 'active');
          else el.setAttribute('data-step-state', el.hasAttribute('data-step-dim-past') ? 'past' : 'active');
        }
        if (typeof options.onChange === 'function') {
          options.onChange(next, { step: next, index: steps.indexOf(next), steps });
        }
        if (broadcast && sync && eventName) {
          emitBus(eventName, { step: next }, item.id);
        }
      };
      for (const btn of buttons) {
        btn.addEventListener('click', () => {
          ctx.actions.clearSubSteps?.();
          const next = btn.getAttribute('data-step-btn');
          if (next != null) apply(next, { broadcast: true });
        }, { signal: controller.signal });
      }
      if (sync && eventName) {
        onBus(eventName, payload => {
          const incoming = payload && typeof payload === 'object' ? (payload.step ?? payload.turn ?? payload.value) : payload;
          if (incoming != null && String(incoming) !== current) apply(String(incoming), { broadcast: false });
        }, controller.signal);
      }
      apply(current, { broadcast: false });
      const api = {
        get step() { return current; },
        steps,
        set: (step, opts) => apply(step, opts),
        next: () => {
          const idx = steps.indexOf(current);
          if (idx >= 0 && idx + 1 < steps.length) apply(steps[idx + 1], { broadcast: true });
        },
        prev: () => {
          const idx = steps.indexOf(current);
          if (idx > 0) apply(steps[idx - 1], { broadcast: true });
        },
      };
      entry.steppers.push(api);
      return api;
    };
    lifecycle.stepper = createPanelStepper;
    scriptErrors.delete(item.id);
    if (item.js) {
      try {
        const compilePanelScript = source => {
          const trimmed = String(source ?? '').trim();
          const stripped = trimmed.replace(/^(?:\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)\s*)*/, '');
          const looksLikeWrapper = /^(?:async\s+)?(?:function\s*\(|(?:\([^)]*\)|[a-zA-Z_$][\w$]*)\s*=>)/.test(stripped);
          if (looksLikeWrapper) {
            const expr = trimmed.replace(/;\s*$/, '');
            try {
              const fn = new Function('"use strict";\nreturn (' + expr + ');')();
              if (typeof fn === 'function') return fn;
            } catch {}
          }
          return new Function('root', 'lifecycle', '"use strict";\n' + source);
        };
        const unmount = compilePanelScript(item.js)(root, lifecycle);
        if (typeof unmount === 'function') cleanup.push(unmount);
      } catch (error) {
        entry.dispose();
        entry.dispose = () => {};
        scriptErrors.set(item.id, String(error?.message ?? error).slice(0, 200));
        const notice = document.createElement('span');
        notice.className = 'composition-error';
        notice.textContent = 'Composition script stopped';
        node.append(notice);
        console.warn('Composition script stopped', error);
        ctx.actions.report?.();
      }
    }
    for (const el of root.querySelectorAll('[data-ct-stepper]')) {
      if (!boundSteppers.has(el)) createPanelStepper({ container: el });
    }
    prepareStrokeDraws();
  };

  const remove = (id, { animate = false } = {}) => {
    scriptErrors.delete(id);
    cssErrors.delete(id);
    pinnedIds.delete(id);
    const entry = mounted.get(id);
    if (entry) {
      entry.dispose();
      mounted.delete(id);
      if (animate && !motion.matches) {
        const { node } = entry;
        node.removeAttribute('id');
        node.setAttribute('aria-hidden', 'true');
        node.inert = true;
        node.classList.add('leaving');
        setTimeout(() => node.remove(), 320);
      } else {
        entry.node.remove();
      }
    }
    items.delete(id);
  };

  const reconcile = snapshot => {
    const changedGeneration = ctx.generation !== snapshot.generation;
    if (changedGeneration) {
      pinnedIds.clear();
    }
    ctx.generation = snapshot.generation;
    ctx.revision = snapshot.revision;
    dom.world.classList.remove('animated');
    for (const ghost of dom.world.querySelectorAll('.leaving')) ghost.remove();
    const incoming = new Set(snapshot.compositions.map(item => item.id));
    for (const id of items.keys()) if (!incoming.has(id)) remove(id);
    if (changedGeneration) {
      ctx.actions.stopAnimation?.();
      clearBeatReveals();
      for (const id of [...items.keys()]) remove(id);
      ctx.activeSelection = null;
      bus.clear();
      scriptErrors.clear();
      cssErrors.clear();
      ctx.history = [];
      ctx.historyIndex = -1;
      ctx.pendingInvitation = null;
      ctx.activityTarget = null;
      ctx.activityPinned = false;
      dom.activityAction.hidden = true;
      ctx.actions.clearOffscreenBeacon?.();
    }
    for (const item of snapshot.compositions) {
      items.set(item.id, item);
      applyMount(item);
    }
    fitOverflowHeights();
    const firstContent = updateCompositionControls();
    ctx.links = Array.isArray(snapshot.links) ? snapshot.links : [];
    select(changedGeneration ? null : ctx.selected);
    ctx.actions.renderLinks?.();
    if (changedGeneration) ctx.overviewMode = true;
    ctx.actions.setBeats?.(snapshot.beats, changedGeneration);
    if (changedGeneration || (firstContent && ctx.follow && ctx.overviewMode)) ctx.actions.overview?.(false, false);
    requestAnimationFrame(() => dom.world.classList.add('animated'));
    document.fonts?.ready.then(() => {
      if (fitOverflowHeights()) ctx.actions.renderLinks?.();
    }).catch(() => {});
  };

  Object.assign(ctx.actions, {
    emitBus,
    onBus,
    collectDiagnostics,
    select,
    updateCompositionControls,
    clearBeatReveals,
    applyBeatReveal,
    fitOverflowHeights,
    applyMount,
    remove,
    reconcile,
  });
}
