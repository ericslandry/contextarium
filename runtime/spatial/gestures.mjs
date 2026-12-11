export function bindGestures(ctx) {
  const { dom, items, mounted, touches, motion, clamp, worldLinks } = ctx;

  const interactive = 'button,input,select,textarea,label,a[href],summary,[contenteditable]:not([contenteditable="false"]),' +
    '[role="button"],[role="link"],[tabindex],[data-focus],[data-select],.world-link-dot,.world-link-hit,.world-link-pill,.world-link-label,[data-native-scroll],[data-no-pan]';
  const isInteractive = target => {
    const element = target instanceof Element ? target.closest(interactive) : null;
    return element && element !== dom.viewport;
  };
  const scrollable = target => target.closest('input,select,textarea,[data-native-scroll]');
  const textInputSelector = 'input,textarea,select,[contenteditable]:not([contenteditable="false"])';
  const isTextInput = target => target instanceof Element && Boolean(target.closest(textInputSelector));

  dom.viewport.addEventListener('wheel', event => {
    if (!event.ctrlKey && scrollable(event.target)) return;
    event.preventDefault();
    ctx.actions.takeControl();
    const distance = event.deltaY * [1, 16, dom.viewport.clientHeight][event.deltaMode];
    ctx.actions.atZoom(ctx.camera.zoom * Math.exp(clamp(-distance * 0.0018, -1, 1)), event.clientX, event.clientY);
    clearTimeout(ctx.wheelHistory);
    ctx.wheelHistory = setTimeout(() => ctx.actions.record(), 160);
  }, { passive: false });

  const beginDrag = event => {
    ctx.actions.takeControl();
    ctx.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, viewX: ctx.camera.x, viewY: ctx.camera.y };
    dom.viewport.setPointerCapture(event.pointerId);
    dom.viewport.classList.add('panning');
  };

  dom.viewport.addEventListener('pointerdown', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (ctx.playing && !dom.story.contains(target)) ctx.actions.stopPlayback();
    const onBackground = !target?.closest('.composition');
    if (event.pointerType === 'touch') {
      if (isInteractive(target) || (ctx.selectingText && !onBackground)) return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size === 1) beginDrag(event);
      if (touches.size === 2) {
        dom.viewport.setPointerCapture(event.pointerId);
        ctx.drag = undefined;
        const [a, b] = [...touches.values()];
        ctx.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
      return;
    }
    if (ctx.drag || ctx.pendingDrag) return;
    if (event.button === 1) {
      event.preventDefault();
      beginDrag(event);
    } else if (event.button === 0 && (ctx.space || (!isInteractive(target) && (!ctx.selectingText || onBackground)))) {
      event.preventDefault();
      dom.viewport.focus({ preventScroll: true });
      ctx.pendingDrag = event;
    }
  });

  window.addEventListener('pointermove', event => {
    if (ctx.pendingDrag?.pointerId === event.pointerId &&
        Math.hypot(event.clientX - ctx.pendingDrag.clientX, event.clientY - ctx.pendingDrag.clientY) >= 4) {
      beginDrag(ctx.pendingDrag);
      ctx.pendingDrag = undefined;
    }
    if (touches.has(event.pointerId)) touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (ctx.pinch && touches.size === 2) {
      const [a, b] = [...touches.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      ctx.camera.x -= (x - ctx.pinch.x) / ctx.camera.zoom;
      ctx.camera.y -= (y - ctx.pinch.y) / ctx.camera.zoom;
      ctx.actions.atZoom((ctx.camera.zoom * distance) / Math.max(ctx.pinch.distance, 1), x, y);
      ctx.pinch = { distance, x, y };
    } else if (ctx.drag?.id === event.pointerId) {
      ctx.camera = {
        ...ctx.camera,
        x: ctx.drag.viewX - (event.clientX - ctx.drag.x) / ctx.camera.zoom,
        y: ctx.drag.viewY - (event.clientY - ctx.drag.y) / ctx.camera.zoom,
      };
      ctx.actions.redraw();
      ctx.actions.report?.();
    }
  });

  const endGesture = event => {
    if (ctx.pendingDrag?.pointerId === event.pointerId) ctx.pendingDrag = undefined;
    const wasTouch = touches.delete(event.pointerId);
    if (ctx.drag?.id === event.pointerId || (ctx.pinch && wasTouch)) {
      ctx.drag = undefined;
      ctx.pinch = undefined;
      dom.viewport.classList.remove('panning');
      ctx.actions.redraw();
      ctx.actions.record();
      ctx.actions.report?.();
    }
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) window.addEventListener(type, endGesture);

  dom.viewport.addEventListener('click', event => {
    if (getSelection()?.type === 'Range') return;
    const linkGroup = event.target instanceof HTMLElement || event.target instanceof SVGElement ? event.target.closest('.world-link') : null;
    if (linkGroup instanceof HTMLElement || linkGroup instanceof SVGElement) {
      if (worldLinks.contains(linkGroup)) {
        if (ctx.activeChoices && linkGroup.dataset.choiceLink === 'true' && linkGroup.dataset.to) {
          ctx.actions.chooseBranch(linkGroup.dataset.to);
          return;
        }
        ctx.actions.followWorldLink(event.target, linkGroup);
        return;
      }
    }
    const focusTrigger = event.target instanceof Element ? event.target.closest('[data-focus]') : null;
    if (focusTrigger && dom.viewport.contains(focusTrigger)) {
      const targetId = focusTrigger.getAttribute('data-focus');
      const normalizedTarget = targetId || null;
      if (ctx.activeChoices && ctx.activeChoices.choices.some(c => c.id === normalizedTarget)) {
        ctx.actions.chooseBranch(normalizedTarget);
        return;
      }
      if (targetId) ctx.actions.focus(targetId, true);
      else ctx.actions.overview(true, true);
      const selectKey = focusTrigger.getAttribute('data-select');
      if (selectKey !== null) {
        const sourceNode = focusTrigger.closest('.composition');
        const sourceId = sourceNode ? sourceNode.id.slice(8) : null;
        ctx.actions.emitBus('select', { key: selectKey || null, targetId: targetId || null, sourceId }, sourceId);
      }
      return;
    }
    const selectTrigger = event.target instanceof Element ? event.target.closest('[data-select]') : null;
    if (selectTrigger && dom.viewport.contains(selectTrigger)) {
      const selectKey = selectTrigger.getAttribute('data-select');
      const sourceNode = selectTrigger.closest('.composition');
      const sourceId = sourceNode ? sourceNode.id.slice(8) : null;
      ctx.actions.emitBus('select', { key: selectKey || null, targetId: null, sourceId }, sourceId);
      return;
    }
    const clickTarget = event.target instanceof Element ? event.target : null;
    if (isInteractive(clickTarget)) return;
    const node = /** @type {HTMLElement | null} */ (clickTarget?.closest('.composition') ?? null);
    if (node && ctx.activeChoices && node.dataset.choiceTarget === 'true') {
      ctx.actions.chooseBranch(node.id.slice(8));
      return;
    }
    if (node && node.id.slice(8) !== ctx.selected) {
      ctx.actions.select(node.id.slice(8));
      ctx.actions.record();
    }
  });

  dom.viewport.addEventListener('dblclick', event => {
    const dblTarget = event.target instanceof Element ? event.target : null;
    if (ctx.selectingText || isInteractive(dblTarget)) return;
    const node = dblTarget?.closest('.composition');
    if (node) ctx.actions.focus(node.id.slice(8), true);
    else if (items.size) ctx.actions.overview();
  });

  window.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element) {
      const linkGroup = event.target.closest('.world-link');
      if (linkGroup && worldLinks.contains(linkGroup)) {
        event.preventDefault();
        ctx.actions.followWorldLink(event.target, linkGroup);
        return;
      }
      if (event.target.hasAttribute('data-focus') && event.target.tagName !== 'BUTTON' && event.target.tagName !== 'A') {
        event.preventDefault();
        const targetId = event.target.getAttribute('data-focus');
        if (targetId) ctx.actions.focus(targetId, true);
        else ctx.actions.overview(true, true);
        const selectKey = event.target.getAttribute('data-select');
        if (selectKey !== null) {
          const sourceNode = event.target.closest('.composition');
          const sourceId = sourceNode ? sourceNode.id.slice(8) : null;
          ctx.actions.emitBus('select', { key: selectKey || null, targetId: targetId || null, sourceId }, sourceId);
        }
        return;
      }
      if (event.target.hasAttribute('data-select') && event.target.tagName !== 'BUTTON' && event.target.tagName !== 'A') {
        event.preventDefault();
        const selectKey = event.target.getAttribute('data-select');
        const sourceNode = event.target.closest('.composition');
        const sourceId = sourceNode ? sourceNode.id.slice(8) : null;
        ctx.actions.emitBus('select', { key: selectKey || null, targetId: null, sourceId }, sourceId);
        return;
      }
    }
    if (event.key === 'Escape' && ctx.activeChoices) {
      ctx.actions.clearChoices();
      event.preventDefault();
      return;
    }
    if (ctx.activeChoices && !event.ctrlKey && !event.metaKey && !event.altKey && !isInteractive(event.target) && /^[1-8]$/.test(event.key)) {
      const choice = ctx.activeChoices.choices[Number(event.key) - 1];
      if (choice) {
        event.preventDefault();
        ctx.actions.chooseBranch(choice.id);
        return;
      }
    }
    if (!event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && !isTextInput(event.target)) {
      if (event.key === '[' && ctx.beats.length && ctx.beatIndex > 0) {
        ctx.actions.goToBeat(ctx.beatIndex - 1, { keepPlaying: ctx.playing });
        event.preventDefault();
        return;
      }
      if (event.key === ']' && ctx.beats.length && ctx.beatIndex < ctx.beats.length - 1) {
        ctx.actions.goToBeat(ctx.beatIndex < 0 ? 0 : ctx.beatIndex + 1, { keepPlaying: ctx.playing });
        event.preventDefault();
        return;
      }
    }
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isInteractive(event.target)) return;
    if (event.code === 'Space') { ctx.space = true; event.preventDefault(); }
    if (event.target !== dom.viewport && event.target !== document.body && event.target !== document.documentElement) return;
    const movement = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (movement) {
      ctx.actions.takeControl();
      ctx.camera.x += (movement[0] * 55) / ctx.camera.zoom;
      ctx.camera.y += (movement[1] * 55) / ctx.camera.zoom;
      ctx.actions.redraw();
      ctx.actions.record();
      event.preventDefault();
    }
    if (event.key === '+' || event.key === '=') ctx.actions.zoomBy(1.3);
    if (event.key === '-') ctx.actions.zoomBy(1 / 1.3);
    if (event.key === 'Home') ctx.actions.overview();
  });

  window.addEventListener('keyup', event => { if (event.code === 'Space') ctx.space = false; });
  window.addEventListener('blur', () => { ctx.space = false; ctx.pendingDrag = undefined; });

  const resize = new ResizeObserver(() => {
    ctx.chromeInset = Math.min(dom.controls.offsetTop + dom.controls.offsetHeight + 8, dom.viewport.clientHeight / 2);
    ctx.storyInset = dom.story.hidden ? 0 : Math.min((dom.story.offsetHeight || 42) + 22, dom.viewport.clientHeight / 3);
    dom.viewport.style.setProperty('--chrome-inset', ctx.chromeInset + 'px');
    if (ctx.overviewMode && items.size && !ctx.animation && dom.viewport.clientWidth >= 32 && dom.viewport.clientHeight >= 32) {
      ctx.camera = ctx.actions.fit([...items.values()]);
      if (ctx.historyIndex < 0) ctx.actions.record();
      else if (ctx.history[ctx.historyIndex].selection === null) ctx.history[ctx.historyIndex] = { ...ctx.camera, selection: null };
    }
    ctx.actions.redraw();
    ctx.actions.report?.();
  });
  resize.observe(dom.viewport);
  resize.observe(dom.controls);
  resize.observe(dom.story);
  motion.addEventListener('change', () => ctx.actions.redraw());
  window.addEventListener('pagehide', () => {
    ctx.actions.stopBusyAnimation?.();
    ctx.actions.stopSpeech?.();
    ctx.stream?.close();
    for (const entry of mounted.values()) entry.dispose();
  });

  dom.byId('overview').onclick = () => ctx.actions.overview();
  dom.byId('jump').onchange = event => {
    const value = /** @type {HTMLSelectElement} */ (event.target).value;
    if (value.startsWith('beat:')) {
      const idx = Number(value.slice(5));
      if (Number.isInteger(idx)) ctx.actions.goToBeat(idx);
    } else if (value) {
      ctx.actions.focus(value, true);
    } else {
      ctx.actions.overview();
    }
  };
  dom.byId('back').onclick = () => ctx.actions.travelHistory(-1);
  dom.byId('forward').onclick = () => ctx.actions.travelHistory(1);
  dom.byId('select-text').onclick = event => {
    ctx.selectingText = !ctx.selectingText;
    dom.viewport.classList.toggle('selecting', ctx.selectingText);
    /** @type {Element} */ (event.currentTarget).setAttribute('aria-pressed', String(ctx.selectingText));
    const selection = getSelection();
    if (!ctx.selectingText && dom.viewport.contains(selection?.anchorNode)) selection.removeAllRanges();
  };
  dom.byId('follow').onclick = () => {
    ctx.follow = !ctx.follow;
    ctx.epoch++;
    if (!ctx.follow) ctx.actions.stopAnimation();
    ctx.actions.syncFollowButton();
    ctx.actions.report?.();
  };
  if (dom.byId('orbital-rings')) {
    dom.byId('orbital-rings').onclick = () => {
      ctx.orbitalRings = !ctx.orbitalRings;
      ctx.actions.syncOrbitalRingsButton();
      ctx.actions.redraw();
    };
    ctx.actions.syncOrbitalRingsButton();
  }

  window.addEventListener('pointerdown', event => {
    if (dom.menu.open && event.target instanceof Node && !dom.menu.contains(event.target)) ctx.closeMenu();
  });

  window.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (dom.quickJump && !dom.quickJump.hidden) ctx.actions.closeQuickJump();
      else ctx.actions.openQuickJump();
      return;
    }
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !ctx.actions.isEditableTarget(event.target)) {
      event.preventDefault();
      ctx.actions.openQuickJump();
      return;
    }
    if (event.key !== 'Escape') return;
    if (dom.quickJump && !dom.quickJump.hidden) {
      ctx.actions.closeQuickJump();
      return;
    }
    if (dom.menu.open) {
      ctx.closeMenu();
      dom.menu.querySelector('summary')?.focus();
      return;
    }
    if (ctx.selectingText) { dom.byId('select-text').click(); return; }
    if (!ctx.overviewMode && items.size && (event.target === dom.viewport || event.target === document.body || event.target === document.documentElement)) {
      ctx.actions.overview();
    }
  });

  dom.beacon.onclick = () => {
    if (!ctx.offscreenTarget) return;
    const id = ctx.offscreenTarget;
    ctx.actions.clearOffscreenBeacon();
    ctx.actions.focus(id, true);
  };
}
