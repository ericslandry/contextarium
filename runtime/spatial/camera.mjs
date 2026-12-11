export function createCameraController(ctx, { interpolateCamera, planFlight }) {
  const { dom, clamp, items, mounted, motion, drawBackdrop, minZoom, maxZoom } = ctx;

  const effectiveHeight = item => mounted.get(item.id)?.fittedHeight ?? item.height;

  const computeLod = (effective, previous) => {
    if (previous === 'far') return effective >= 0.28 ? (effective >= 0.58 ? 'near' : 'mid') : 'far';
    if (previous === 'near') return effective < 0.52 ? (effective < 0.24 ? 'far' : 'mid') : 'near';
    if (previous === 'mid') return effective < 0.24 ? 'far' : effective >= 0.58 ? 'near' : 'mid';
    return effective < 0.26 ? 'far' : effective < 0.55 ? 'mid' : 'near';
  };

  const updateLod = (entry, item) => {
    const lod = computeLod(item.scale * ctx.camera.zoom, entry.lod);
    if (lod !== entry.lod) {
      entry.lod = lod;
      entry.node.dataset.lod = lod;
    }
  };

  const clearOffscreenBeacon = () => {
    ctx.offscreenTarget = null;
    dom.beacon.hidden = true;
  };

  const updateOffscreenBeacon = (width, height) => {
    if (!ctx.offscreenTarget || width < 64 || height < 64) {
      if (!dom.beacon.hidden) dom.beacon.hidden = true;
      return;
    }
    const item = items.get(ctx.offscreenTarget);
    if (!item || item.opacity === 0) return clearOffscreenBeacon();
    const left = width / 2 + (item.x - ctx.camera.x) * ctx.camera.zoom;
    const top = height / 2 + (item.y - ctx.camera.y) * ctx.camera.zoom;
    const right = left + item.width * item.scale * ctx.camera.zoom;
    const bottom = top + effectiveHeight(item) * item.scale * ctx.camera.zoom;
    if (right > 24 && left < width - 24 && bottom > ctx.chromeInset + 16 && top < height - ctx.storyInset - 16) {
      return clearOffscreenBeacon();
    }
    const cx = width / 2;
    const cy = height / 2;
    const tx = (left + right) / 2;
    const ty = (top + bottom) / 2;
    const dx = tx - cx;
    const dy = ty - cy;
    const minX = Math.min(92, width * 0.25);
    const maxX = width - minX;
    const minY = Math.min(ctx.chromeInset + 26, height * 0.4);
    const maxY = Math.max(minY, height - ctx.storyInset - 26);
    let t = Infinity;
    if (dx > 0) t = Math.min(t, (maxX - cx) / dx);
    else if (dx < 0) t = Math.min(t, (minX - cx) / dx);
    if (dy > 0) t = Math.min(t, (maxY - cy) / dy);
    else if (dy < 0) t = Math.min(t, (minY - cy) / dy);
    const px = Number.isFinite(t) ? clamp(cx + dx * t, minX, maxX) : cx;
    const py = Number.isFinite(t) ? clamp(cy + dy * t, minY, maxY) : minY;
    dom.beacon.style.left = Math.round(px) + 'px';
    dom.beacon.style.top = Math.round(py) + 'px';
    dom.beaconArrow.style.transform = `rotate(${Math.round((Math.atan2(dy, dx) * 180) / Math.PI)}deg)`;
    if (dom.beaconLabel.textContent !== item.title) {
      dom.beaconLabel.textContent = item.title;
      dom.beacon.setAttribute('aria-label', 'Fly to off-screen update: ' + item.title);
    }
    dom.beacon.hidden = false;
  };

  const sceneAnchor = () => {
    let sx = 0;
    let sy = 0;
    let count = 0;
    for (const item of items.values()) {
      if (item.opacity <= 0) continue;
      sx += item.x + (item.width * item.scale) / 2;
      sy += item.y + (effectiveHeight(item) * item.scale) / 2;
      count++;
    }
    return count ? { x: sx / count, y: sy / count } : { x: 0, y: 0 };
  };

  const draw = () => {
    ctx.pendingDraw = 0;
    const { width, height } = dom.viewport.getBoundingClientRect();
    const x = width / 2 - ctx.camera.x * ctx.camera.zoom;
    const y = height / 2 - ctx.camera.y * ctx.camera.zoom;
    dom.world.style.transform = `translate(${x}px,${y}px) scale(${ctx.camera.zoom})`;
    for (const [id, entry] of mounted) {
      const item = items.get(id);
      if (item) updateLod(entry, item);
    }
    updateOffscreenBeacon(width, height);
    drawBackdrop(ctx.camera, width, height, x, y, Boolean(ctx.animation), motion.matches, ctx.ambientPhase, {
      rings: ctx.orbitalRings,
      anchor: sceneAnchor(),
    });
  };

  const redraw = () => {
    if (!ctx.pendingDraw) ctx.pendingDraw = requestAnimationFrame(draw);
  };

  const stopAnimation = () => {
    if (!ctx.animation) return;
    cancelAnimationFrame(ctx.animation);
    ctx.animation = 0;
    redraw();
  };

  const syncFollowButton = () => {
    const button = dom.byId('follow');
    button.setAttribute('aria-pressed', String(ctx.follow));
    const state = button.querySelector('.toggle-state');
    if (state) state.textContent = ctx.follow ? 'On' : 'Off';
  };

  const syncOrbitalRingsButton = () => {
    const button = dom.byId('orbital-rings');
    if (!button) return;
    button.setAttribute('aria-pressed', String(ctx.orbitalRings));
    const state = button.querySelector('.toggle-state');
    if (state) state.textContent = ctx.orbitalRings ? 'On' : 'Off';
  };

  const updateHistory = () => {
    dom.byId('back').disabled = ctx.historyIndex <= 0;
    dom.byId('forward').disabled = ctx.historyIndex >= ctx.history.length - 1;
  };

  const record = () => {
    const previous = ctx.history[ctx.historyIndex];
    if (previous && previous.x === ctx.camera.x && previous.y === ctx.camera.y &&
        previous.zoom === ctx.camera.zoom && previous.selection === ctx.selected) return;
    ctx.history = [...ctx.history.slice(0, ctx.historyIndex + 1), { ...ctx.camera, selection: ctx.selected }].slice(-80);
    ctx.historyIndex = ctx.history.length - 1;
    updateHistory();
  };

  const takeControl = () => {
    ctx.actions.stopPlayback?.({ keepChoices: Boolean(ctx.activeChoices) });
    stopAnimation();
    ctx.overviewMode = false;
    ctx.follow = false;
    ctx.epoch++;
    if (ctx.beats.length && !ctx.beatDetached) {
      ctx.beatDetached = true;
      ctx.actions.updateStory?.();
    }
    syncFollowButton();
    ctx.actions.report?.();
  };

  const fly = (target, remember = true, onArrive = null) => {
    stopAnimation();
    const from = { ...ctx.camera };
    const started = performance.now();
    const { duration, arc } = planFlight(from, target);
    const changed = from.x !== target.x || from.y !== target.y || from.zoom !== target.zoom;
    const travel = frame => {
      const ratio = motion.matches || !changed ? 1 : clamp((frame - started) / duration, 0, 1);
      if (ratio < 1) {
        ctx.camera = interpolateCamera(from, target, ratio, arc, minZoom);
        ctx.animation = requestAnimationFrame(travel);
      } else {
        ctx.animation = 0;
        ctx.camera = { x: target.x, y: target.y, zoom: target.zoom };
        if (remember) record();
        ctx.actions.report?.();
        onArrive?.();
      }
      cancelAnimationFrame(ctx.pendingDraw);
      draw();
    };
    ctx.animation = requestAnimationFrame(travel);
  };

  const fit = values => {
    const visible = values.filter(item => item.opacity > 0);
    if (!visible.length) return { x: 0, y: 0, zoom: 1 };
    const left = Math.min(...visible.map(item => item.x));
    const top = Math.min(...visible.map(item => item.y));
    const right = Math.max(...visible.map(item => item.x + item.width * item.scale));
    const bottom = Math.max(...visible.map(item => item.y + effectiveHeight(item) * item.scale));
    const margin = Math.min(100, dom.viewport.clientWidth * 0.12);
    const availableHeight = dom.viewport.clientHeight - ctx.chromeInset - ctx.storyInset;
    const zoom = clamp(Math.min((dom.viewport.clientWidth - margin) / (right - left),
      (availableHeight - Math.min(margin, availableHeight * 0.2)) / (bottom - top)), minZoom, maxZoom);
    return {
      x: (left + right) / 2,
      y: (top + bottom) / 2 - (ctx.chromeInset - ctx.storyInset) / (2 * zoom),
      zoom,
    };
  };

  const fitSubregion = (item, beat) => {
    const fullTarget = fit([item]);
    const capTarget = subTarget => {
      const cappedZoom = Math.min(subTarget.zoom, Math.max(fullTarget.zoom * 2.8, 2.5));
      if (cappedZoom >= subTarget.zoom) return subTarget;
      const centerY = subTarget.y + (ctx.chromeInset - ctx.storyInset) / (2 * subTarget.zoom);
      return { x: subTarget.x, y: centerY - (ctx.chromeInset - ctx.storyInset) / (2 * cappedZoom), zoom: cappedZoom };
    };
    const entry = mounted.get(item.id);
    if (beat?.focusSelector && entry) {
      try {
        const el = entry.root.querySelector(beat.focusSelector);
        if (el) {
          const totalScale = Math.max(0.001, (item.scale || 1) * ctx.camera.zoom);
          const nodeRect = entry.node.getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          const localX = (elRect.left - nodeRect.left) / totalScale;
          const localY = (elRect.top - nodeRect.top) / totalScale;
          const localW = elRect.width / totalScale;
          const localH = elRect.height / totalScale;
          if (localW > 4 && localH > 4) {
            return capTarget(fit([{
              x: item.x + localX * item.scale,
              y: item.y + localY * item.scale,
              width: localW,
              height: localH,
              scale: item.scale,
              opacity: item.opacity,
            }]));
          }
        }
      } catch {}
    }
    if (beat?.region) {
      const h = effectiveHeight(item);
      return capTarget(fit([{
        x: item.x + beat.region.x * item.width * item.scale,
        y: item.y + beat.region.y * h * item.scale,
        width: beat.region.width * item.width,
        height: beat.region.height * h,
        scale: item.scale,
        opacity: item.opacity,
      }]));
    }
    return fullTarget;
  };

  const overview = (manual = true, animate = true, onArrive = null) => {
    if (manual) {
      takeControl();
      ctx.actions.clearBeatReveals?.();
    }
    ctx.overviewMode = true;
    ctx.actions.select?.(null);
    if (dom.viewport.clientWidth < 32 || dom.viewport.clientHeight < 32) return;
    const target = fit([...items.values()]);
    if (animate) fly(target, true, onArrive);
    else {
      ctx.camera = target;
      redraw();
      record();
      ctx.actions.report?.();
      onArrive?.();
    }
  };

  const focus = (id, manual, onArrive = null, beat = null) => {
    const item = items.get(id);
    if (!item || item.opacity === 0) return;
    if (id === ctx.activityTarget) {
      ctx.activityPinned = false;
      ctx.actions.showActivity?.('', 'idle');
    }
    if (id === ctx.offscreenTarget) clearOffscreenBeacon();
    if (manual) {
      takeControl();
      ctx.actions.clearBeatReveals?.();
    }
    ctx.overviewMode = false;
    ctx.actions.select?.(id);
    fly(beat ? fitSubregion(item, beat) : fit([item]), true, onArrive);
  };

  const atZoom = (zoom, clientX, clientY) => {
    const box = dom.viewport.getBoundingClientRect();
    const dx = clientX - box.left - box.width / 2;
    const dy = clientY - box.top - box.height / 2;
    const next = clamp(zoom, minZoom, maxZoom);
    ctx.camera = {
      x: ctx.camera.x + dx / ctx.camera.zoom - dx / next,
      y: ctx.camera.y + dy / ctx.camera.zoom - dy / next,
      zoom: next,
    };
    redraw();
    ctx.actions.report?.();
  };

  const zoomBy = factor => {
    const box = dom.viewport.getBoundingClientRect();
    takeControl();
    atZoom(ctx.camera.zoom * factor, box.left + box.width / 2, box.top + box.height / 2);
    record();
  };

  const travelHistory = step => {
    if (!ctx.history[ctx.historyIndex + step]) return;
    takeControl();
    const target = ctx.history[ctx.historyIndex += step];
    ctx.actions.select?.(target.selection);
    updateHistory();
    fly(target, false);
  };

  Object.assign(ctx.actions, {
    effectiveHeight,
    updateLod,
    clearOffscreenBeacon,
    draw,
    redraw,
    stopAnimation,
    syncFollowButton,
    syncOrbitalRingsButton,
    updateHistory,
    record,
    takeControl,
    fly,
    fit,
    fitSubregion,
    overview,
    focus,
    atZoom,
    zoomBy,
    travelHistory,
  });
}
