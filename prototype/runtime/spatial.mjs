
import { createBackdrop, interpolateCamera, planFlight } from './environment.mjs';

const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const controls = byId('canvas-controls');
const world = byId('world');
const empty = byId('empty');
const emptyTitle = byId('empty-title');
const emptyBody = byId('empty-body');
const story = byId('story');
const beatPrev = byId('beat-prev');
const beatNext = byId('beat-next');
const beatCurrent = byId('beat-current');
const beatIndexLabel = byId('beat-index');
const beatCaption = byId('beat-caption');
const activity = byId('activity');
const status = byId('status');
const activityAction = byId('activity-action');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const drawBackdrop = createBackdrop(byId('backdrop'));
const items = new Map();
const mounted = new Map();
const minZoom = 0.002;
const maxZoom = 64;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const endpoint = name => new URL(name, location.href);

let rendererId;
let generation = -1;
let revision = -1;
let selected = null;
let follow = true;
let epoch = 0;
let overviewMode = true;
let camera = { x: 0, y: 0, zoom: 1 };
let chromeInset = 0;
let storyInset = 0;
let beats = [];
let beatIndex = -1;
let beatDetached = false;
let history = [];
let historyIndex = -1;
let animation = 0;
let pendingDraw = 0;
let pendingReport = 0;
let wheelHistory = 0;
let activityTimeout;
let activityTarget = null;
let pendingInvitation = null;
let activityPinned = false;
let space = false;
let selectingText = false;
let pendingDrag;
let drag;
let pinch;
const touches = new Map();

function computeLod(effective, previous) {
  if (previous === 'far') return effective >= 0.28 ? (effective >= 0.58 ? 'near' : 'mid') : 'far';
  if (previous === 'near') return effective < 0.52 ? (effective < 0.24 ? 'far' : 'mid') : 'near';
  if (previous === 'mid') return effective < 0.24 ? 'far' : effective >= 0.58 ? 'near' : 'mid';
  return effective < 0.26 ? 'far' : effective < 0.55 ? 'mid' : 'near';
}

function updateLod(entry, item) {
  const lod = computeLod(item.scale * camera.zoom, entry.lod);
  if (lod !== entry.lod) {
    entry.lod = lod;
    entry.node.dataset.lod = lod;
  }
}

function scheduleActivityHide(duration) {
  clearTimeout(activityTimeout);
  if (!activityPinned) activityTimeout = setTimeout(() => showActivity('', 'idle'), duration);
}

function updateEmptyState(kind, detail) {
  const drafting = kind === 'busy' && status.textContent !== 'Connecting' && status.textContent !== 'Reconnecting';
  empty.dataset.state = drafting ? 'drafting' : 'idle';
  emptyTitle.textContent = drafting ? 'Drafting workspace…' : 'Your workspace is empty';
  emptyBody.textContent = drafting
    ? (detail || 'Sketching the first visual from this conversation.')
    : 'Ask Copilot to visualize something from this conversation, or import a workspace.';
}

function showActivity(text, kind = 'notice', targetId = null, detail = null) {
  clearTimeout(activityTimeout);
  activity.dataset.kind = kind;
  const message = kind === 'idle' ? '' : text;
  if (status.textContent !== message) status.textContent = message;
  updateEmptyState(kind, detail);
  const item = kind === 'notice' && targetId ? items.get(targetId) : null;
  activityTarget = item?.opacity > 0 ? item.id : null;
  if (activityTarget) {
    activityAction.textContent = 'View ' + item.title + ' →';
    activityAction.setAttribute('aria-label', 'Fly to ' + item.title);
    activityAction.hidden = false;
  } else {
    activityAction.hidden = true;
    activityAction.textContent = '';
  }
  if (kind === 'notice' || kind === 'error') {
    scheduleActivityHide(kind === 'error' ? 7500 : activityTarget ? 6000 : 3000);
  }
}

function stopAnimation() {
  if (!animation) return;
  cancelAnimationFrame(animation);
  animation = 0;
  redraw();
}

function draw() {
  pendingDraw = 0;
  const { width, height } = viewport.getBoundingClientRect();
  const x = width / 2 - camera.x * camera.zoom;
  const y = height / 2 - camera.y * camera.zoom;
  world.style.transform = `translate(${x}px,${y}px) scale(${camera.zoom})`;
  for (const [id, entry] of mounted) {
    const item = items.get(id);
    if (item) updateLod(entry, item);
  }
  drawBackdrop(camera, width, height, x, y, Boolean(animation), motion.matches);
}

function redraw() {
  if (!pendingDraw) pendingDraw = requestAnimationFrame(draw);
}

async function post(name, body) {
  const response = await fetch(endpoint(name), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'The workspace changed. Try again.');
  return result;
}

function report() {
  if (!rendererId || pendingReport) return;
  pendingReport = setTimeout(() => {
    pendingReport = 0;
    const { width, height } = viewport.getBoundingClientRect();
    post('presentation', { ...camera, width, height, selection: selected, epoch, follow }).catch(() => {});
  }, 70);
}

function syncFollowButton() {
  const button = byId('follow');
  button.setAttribute('aria-pressed', String(follow));
  const state = button.querySelector('.toggle-state');
  if (state) state.textContent = follow ? 'On' : 'Off';
}

function takeControl() {
  stopAnimation();
  overviewMode = false;
  follow = false;
  epoch++;
  if (beats.length && !beatDetached) {
    beatDetached = true;
    updateStory();
  }
  syncFollowButton();
  report();
}

function updateStory() {
  const visible = beats.length > 0;
  story.hidden = !visible;
  viewport.classList.toggle('has-story', visible);
  storyInset = visible ? Math.min((story.offsetHeight || 42) + 22, viewport.clientHeight / 3) : 0;
  if (!visible) return;
  const active = beatIndex >= 0 && beatIndex < beats.length ? beatIndex : 0;
  beatIndexLabel.textContent = beatIndex >= 0 ? (beatIndex + 1) + ' / ' + beats.length : 'Tour · ' + beats.length;
  beatCaption.textContent = beats[active].caption;
  story.dataset.detached = String(beatDetached || beatIndex < 0);
  beatPrev.disabled = beatIndex <= 0;
  beatNext.disabled = beatIndex >= beats.length - 1;
}

function setBeats(nextBeats, reset = false) {
  beats = Array.isArray(nextBeats) ? nextBeats : [];
  if (reset || beatIndex >= beats.length) {
    if (beats.length && beats[0].id === null && overviewMode) {
      beatIndex = 0;
      beatDetached = false;
    } else {
      beatIndex = -1;
      beatDetached = false;
    }
  }
  updateStory();
}

function goToBeat(index) {
  if (index < 0 || index >= beats.length) return;
  const beat = beats[index];
  beatIndex = index;
  if (beat.id === null) overview(true, true);
  else focus(beat.id, true);
  beatDetached = false;
  updateStory();
}

function record() {
  const previous = history[historyIndex];
  if (previous && previous.x === camera.x && previous.y === camera.y && previous.zoom === camera.zoom &&
      previous.selection === selected) return;
  history = [...history.slice(0, historyIndex + 1), { ...camera, selection: selected }].slice(-80);
  historyIndex = history.length - 1;
  updateHistory();
}

function updateHistory() {
  byId('back').disabled = historyIndex <= 0;
  byId('forward').disabled = historyIndex >= history.length - 1;
}

function fly(target, remember = true) {
  stopAnimation();
  const from = { ...camera };
  const started = performance.now();
  const { duration, arc } = planFlight(from, target);
  const changed = from.x !== target.x || from.y !== target.y || from.zoom !== target.zoom;
  const travel = frame => {
    const ratio = motion.matches || !changed ? 1 : clamp((frame - started) / duration, 0, 1);
    if (ratio < 1) {
      camera = interpolateCamera(from, target, ratio, arc, minZoom);
      animation = requestAnimationFrame(travel);
    } else {
      animation = 0;
      camera = { x: target.x, y: target.y, zoom: target.zoom };
      if (remember) record();
      report();
    }
    cancelAnimationFrame(pendingDraw);
    draw();
  };
  animation = requestAnimationFrame(travel);
}

function fit(values) {
  values = values.filter(item => item.opacity > 0);
  if (!values.length) return { x: 0, y: 0, zoom: 1 };
  const left = Math.min(...values.map(item => item.x));
  const top = Math.min(...values.map(item => item.y));
  const right = Math.max(...values.map(item => item.x + item.width * item.scale));
  const bottom = Math.max(...values.map(item => item.y + item.height * item.scale));
  const margin = Math.min(100, viewport.clientWidth * 0.12);
  const availableHeight = viewport.clientHeight - chromeInset - storyInset;
  const zoom = clamp(Math.min((viewport.clientWidth - margin) / (right - left),
    (availableHeight - Math.min(margin, availableHeight * 0.2)) / (bottom - top)), minZoom, maxZoom);
  return {
    x: (left + right) / 2, y: (top + bottom) / 2 - (chromeInset - storyInset) / (2 * zoom), zoom,
  };
}

function select(id) {
  selected = id && items.get(id)?.opacity > 0 ? id : null;
  for (const [key, entry] of mounted) entry.node.setAttribute('aria-current', key === selected ? 'true' : 'false');
  byId('jump').value = selected ?? '';
  report();
}

function updateCompositionControls() {
  const jump = byId('jump');
  const options = [new Option('Focus…', '')];
  for (const item of items.values()) if (item.opacity > 0) options.push(new Option(item.title, item.id));
  jump.replaceChildren(...options);
  jump.value = selected ?? '';
  const hasContent = options.length > 1;
  jump.disabled = !hasContent;
  byId('select-text').disabled = !hasContent;
  const firstContent = !empty.hidden && hasContent;
  empty.hidden = hasContent;
  return firstContent;
}

function overview(manual = true, animate = true) {
  if (manual) takeControl();
  overviewMode = true;
  select(null);
  if (viewport.clientWidth < 32 || viewport.clientHeight < 32) return;
  const target = fit([...items.values()]);
  if (animate) fly(target);
  else {
    camera = target;
    redraw();
    record();
    report();
  }
}

function focus(id, manual) {
  const item = items.get(id);
  if (!item || item.opacity === 0) return;
  if (id === activityTarget) {
    activityPinned = false;
    showActivity('', 'idle');
  }
  if (manual) takeControl();
  overviewMode = false;
  select(id);
  fly(fit([item]));
}

function applyMount(item) {
  let entry = mounted.get(item.id);
  if (!entry) {
    const node = document.createElement('article');
    const root = document.createElement('div');
    node.className = 'composition';
    node.id = 'surface-' + item.id;
    root.className = 'composition-surface';
    node.append(root);
    world.append(node);
    entry = { node, root, source: null, lod: null, dispose: () => {} };
    mounted.set(item.id, entry);
  }
  const { node, root } = entry;
  node.style.left = item.x + 'px';
  node.style.top = item.y + 'px';
  node.style.width = item.width + 'px';
  node.style.height = item.height + 'px';
  node.style.transform = 'scale(' + item.scale + ')';
  updateLod(entry, item);
  node.style.opacity = item.opacity;
  node.style.pointerEvents = item.opacity ? '' : 'none';
  node.inert = item.opacity === 0;
  node.setAttribute('aria-label', item.title);
  if (entry.source?.html === item.html && entry.source.css === item.css && entry.source.js === item.js) return;

  entry.dispose();
  entry.source = item;
  node.replaceChildren(root);
  root.innerHTML = item.html;
  const controller = new AbortController();
  const cleanup = [];
  if (item.css) {
    const style = document.createElement('style');
    style.textContent = '@scope (#' + node.id + ') {\n' + item.css + '\n}';
    node.prepend(style);
  }
  entry.dispose = () => {
    controller.abort();
    for (const callback of cleanup.reverse()) {
      try { callback(); } catch (error) { console.warn('Composition cleanup failed', error); }
    }
  };
  if (item.js) {
    try {
      const unmount = new Function('root', 'lifecycle', '"use strict";\n' + item.js)(root, {
        signal: controller.signal,
        onCleanup: callback => { if (typeof callback === 'function') cleanup.push(callback); },
      });
      if (typeof unmount === 'function') cleanup.push(unmount);
    } catch (error) {
      entry.dispose();
      entry.dispose = () => {};
      const notice = document.createElement('span');
      notice.className = 'composition-error';
      notice.textContent = 'Composition script stopped';
      node.append(notice);
      console.warn('Composition script stopped', error);
    }
  }
}

function remove(id) {
  const entry = mounted.get(id);
  if (entry) {
    entry.dispose();
    entry.node.remove();
    mounted.delete(id);
  }
  items.delete(id);
}

function reconcile(snapshot) {
  const changedGeneration = generation !== snapshot.generation;
  generation = snapshot.generation;
  revision = snapshot.revision;
  const incoming = new Set(snapshot.compositions.map(item => item.id));
  for (const id of items.keys()) if (!incoming.has(id)) remove(id);
  if (changedGeneration) {
    stopAnimation();
    for (const id of [...items.keys()]) remove(id);
    history = [];
    historyIndex = -1;
    pendingInvitation = null;
    activityTarget = null;
    activityPinned = false;
    activityAction.hidden = true;
  }
  for (const item of snapshot.compositions) {
    items.set(item.id, item);
    applyMount(item);
  }
  const firstContent = updateCompositionControls();
  select(changedGeneration ? null : selected);
  if (changedGeneration) overviewMode = true;
  setBeats(snapshot.beats, changedGeneration);
  if (changedGeneration || (firstContent && follow && overviewMode)) overview(false, false);
}

let stream;
function connect() {
  stream?.close();
  stream = new EventSource(endpoint('events'));
  stream.onmessage = event => {
    const update = JSON.parse(event.data);
    if (update.type === 'status') {
      const invite = update.kind === 'notice' ? pendingInvitation : null;
      pendingInvitation = null;
      showActivity(update.text, update.kind, invite, update.detail ?? null);
    }
    if (update.type === 'snapshot') {
      if (update.rendererId) rendererId = update.rendererId;
      if (update.demo != null) byId('demo').hidden = !update.demo;
      reconcile(update.snapshot);
      report();
    }
    if (update.type === 'delta') {
      if (update.generation === generation && update.revision <= revision) return;
      if (update.generation !== generation || update.baseRevision !== revision) return connect();
      for (const id of update.remove) remove(id);
      for (const item of update.upsert) {
        items.set(item.id, item);
        applyMount(item);
      }
      revision = update.revision;
      const firstContent = updateCompositionControls();
      select(selected);
      if (Array.isArray(update.beats)) setBeats(update.beats, false);
      let autoFollowed = false;
      if (follow && update.guidance?.rendererId === rendererId && update.guidance.epoch === epoch &&
          items.get(update.guidance.id)?.opacity > 0) {
        focus(update.guidance.id, false);
        autoFollowed = true;
      } else if (firstContent && follow && overviewMode) {
        overview(false, false);
        autoFollowed = true;
      }
      const suggestedId = (update.focusId && items.get(update.focusId)?.opacity > 0) ? update.focusId
        : update.upsert.find(item => item.opacity > 0)?.id ?? null;
      if (autoFollowed || !suggestedId) {
        pendingInvitation = null;
        if (activityTarget && !items.get(activityTarget)?.opacity) showActivity('', 'idle');
      } else if (activity.dataset.kind === 'busy') {
        pendingInvitation = suggestedId;
      } else {
        showActivity('Workspace updated', 'notice', suggestedId);
      }
    }
  };
  stream.onerror = () => showActivity('Reconnecting', 'busy');
}
connect();

function atZoom(zoom, clientX, clientY) {
  const box = viewport.getBoundingClientRect();
  const dx = clientX - box.left - box.width / 2;
  const dy = clientY - box.top - box.height / 2;
  const next = clamp(zoom, minZoom, maxZoom);
  camera = { x: camera.x + dx / camera.zoom - dx / next, y: camera.y + dy / camera.zoom - dy / next, zoom: next };
  redraw();
  report();
}

function zoomBy(factor) {
  const box = viewport.getBoundingClientRect();
  takeControl();
  atZoom(camera.zoom * factor, box.left + box.width / 2, box.top + box.height / 2);
  record();
}

function travelHistory(step) {
  if (!history[historyIndex + step]) return;
  takeControl();
  const target = history[historyIndex += step];
  select(target.selection);
  updateHistory();
  fly(target, false);
}

const interactive = 'button,input,select,textarea,label,a[href],summary,[contenteditable]:not([contenteditable="false"]),' +
  '[role="button"],[role="link"],[tabindex],[data-native-scroll],[data-no-pan]';
const isInteractive = target => {
  const element = target instanceof Element ? target.closest(interactive) : null;
  return element && element !== viewport;
};
const scrollable = target => target.closest('input,select,textarea,[data-native-scroll]');
viewport.addEventListener('wheel', event => {
  if (!event.ctrlKey && scrollable(event.target)) return;
  event.preventDefault();
  takeControl();
  const distance = event.deltaY * [1, 16, viewport.clientHeight][event.deltaMode];
  atZoom(camera.zoom * Math.exp(clamp(-distance * 0.0018, -1, 1)), event.clientX, event.clientY);
  clearTimeout(wheelHistory);
  wheelHistory = setTimeout(record, 160);
}, { passive: false });

function beginDrag(event) {
  takeControl();
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, viewX: camera.x, viewY: camera.y };
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.add('panning');
}

viewport.addEventListener('pointerdown', event => {
  const onBackground = !event.target.closest('.composition');
  if (event.pointerType === 'touch') {
    if (isInteractive(event.target) || (selectingText && !onBackground)) return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size === 1) beginDrag(event);
    if (touches.size === 2) {
      viewport.setPointerCapture(event.pointerId);
      drag = undefined;
      const [a, b] = [...touches.values()];
      pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    return;
  }
  if (drag || pendingDrag) return;
  if (event.button === 1) {
    event.preventDefault();
    beginDrag(event);
  } else if (event.button === 0 && (space || (!isInteractive(event.target) && (!selectingText || onBackground)))) {
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    pendingDrag = event;
  }
});

window.addEventListener('pointermove', event => {
  if (pendingDrag?.pointerId === event.pointerId &&
      Math.hypot(event.clientX - pendingDrag.clientX, event.clientY - pendingDrag.clientY) >= 4) {
    beginDrag(pendingDrag);
    pendingDrag = undefined;
  }
  if (touches.has(event.pointerId)) touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pinch && touches.size === 2) {
    const [a, b] = [...touches.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    camera.x -= (x - pinch.x) / camera.zoom;
    camera.y -= (y - pinch.y) / camera.zoom;
    atZoom(camera.zoom * distance / Math.max(pinch.distance, 1), x, y);
    pinch = { distance, x, y };
  } else if (drag?.id === event.pointerId) {
    camera = { ...camera, x: drag.viewX - (event.clientX - drag.x) / camera.zoom,
      y: drag.viewY - (event.clientY - drag.y) / camera.zoom };
    redraw();
    report();
  }
});

function endGesture(event) {
  if (pendingDrag?.pointerId === event.pointerId) pendingDrag = undefined;
  const wasTouch = touches.delete(event.pointerId);
  if (drag?.id === event.pointerId || (pinch && wasTouch)) {
    drag = undefined;
    pinch = undefined;
    viewport.classList.remove('panning');
    record();
    report();
  }
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) window.addEventListener(type, endGesture);

viewport.addEventListener('click', event => {
  if (isInteractive(event.target) || getSelection()?.type === 'Range') return;
  const node = event.target.closest('.composition');
  if (node && node.id.slice(8) !== selected) {
    select(node.id.slice(8));
    record();
  }
});

viewport.addEventListener('dblclick', event => {
  if (selectingText || isInteractive(event.target)) return;
  const node = event.target.closest('.composition');
  if (node) focus(node.id.slice(8), true);
});

window.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isInteractive(event.target)) return;
  if (event.code === 'Space') { space = true; event.preventDefault(); }
  if (event.target !== viewport) return;
  const movement = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (movement) {
    takeControl();
    camera.x += movement[0] * 55 / camera.zoom;
    camera.y += movement[1] * 55 / camera.zoom;
    redraw();
    record();
    event.preventDefault();
  }
  if (event.key === '+' || event.key === '=') zoomBy(1.3);
  if (event.key === '-') zoomBy(1 / 1.3);
  if (event.key === 'Home') overview();
  if (event.key === '[' && beats.length && beatIndex > 0) { goToBeat(beatIndex - 1); event.preventDefault(); }
  if (event.key === ']' && beats.length && beatIndex < beats.length - 1) { goToBeat(beatIndex < 0 ? 0 : beatIndex + 1); event.preventDefault(); }
});
window.addEventListener('keyup', event => { if (event.code === 'Space') space = false; });
window.addEventListener('blur', () => { space = false; pendingDrag = undefined; });
const resize = new ResizeObserver(() => {
  chromeInset = Math.min(controls.offsetTop + controls.offsetHeight + 8, viewport.clientHeight / 2);
  storyInset = story.hidden ? 0 : Math.min((story.offsetHeight || 42) + 22, viewport.clientHeight / 3);
  viewport.style.setProperty('--chrome-inset', chromeInset + 'px');
  if (overviewMode && items.size && !animation && viewport.clientWidth >= 32 && viewport.clientHeight >= 32) {
    camera = fit([...items.values()]);
    if (historyIndex < 0) record();
    else if (history[historyIndex].selection === null) history[historyIndex] = { ...camera, selection: null };
  }
  redraw();
  report();
});
resize.observe(viewport);
resize.observe(controls);
resize.observe(story);
motion.addEventListener('change', redraw);
window.addEventListener('pagehide', () => {
  stream?.close();
  for (const entry of mounted.values()) entry.dispose();
});

byId('overview').onclick = () => overview();
byId('jump').onchange = event => {
  if (event.target.value) focus(event.target.value, true);
  else overview();
};
byId('back').onclick = () => travelHistory(-1);
byId('forward').onclick = () => travelHistory(1);
byId('select-text').onclick = event => {
  selectingText = !selectingText;
  viewport.classList.toggle('selecting', selectingText);
  event.currentTarget.setAttribute('aria-pressed', String(selectingText));
  const selection = getSelection();
  if (!selectingText && viewport.contains(selection?.anchorNode)) selection.removeAllRanges();
};
byId('follow').onclick = () => {
  follow = !follow;
  epoch++;
  if (!follow) stopAnimation();
  syncFollowButton();
  report();
};
const menu = byId('menu');
const closeMenu = () => { menu.open = false; };
window.addEventListener('pointerdown', event => { if (menu.open && !menu.contains(event.target)) closeMenu(); });
window.addEventListener('keydown', event => { if (event.key === 'Escape' && menu.open) closeMenu(); });
byId('export').onclick = async () => {
  closeMenu();
  try {
    const response = await fetch(endpoint('export'));
    if (!response.ok) throw new Error('Export unavailable');
    const url = URL.createObjectURL(await response.blob());
    const download = document.createElement('a');
    download.href = url;
    download.download = 'contextarium-workspace.json';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { showActivity(error.message, 'error'); }
};
byId('import').onclick = () => { closeMenu(); byId('file').click(); };
byId('file').onchange = () => {
  const file = byId('file').files[0];
  byId('file').value = '';
  if (!file) return;
  const dialog = byId('trust');
  dialog.returnValue = 'cancel';
  dialog.addEventListener('close', async () => {
    if (dialog.returnValue !== 'open') return;
    try {
      if (file.size > 8_000_000) throw new Error('Workspace file is too large');
      const base = { generation, revision };
      await post('import', { document: JSON.parse(await file.text()), base });
    } catch (error) { showActivity(error.message, 'error'); }
  }, { once: true });
  dialog.showModal();
};
activityAction.onclick = () => {
  if (!activityTarget) return;
  const id = activityTarget;
  activityPinned = false;
  showActivity('', 'idle');
  focus(id, true);
};
const pinActivity = () => {
  activityPinned = true;
  clearTimeout(activityTimeout);
};
const unpinActivity = () => {
  if (activity.matches(':hover') || activity.contains(document.activeElement)) return;
  activityPinned = false;
  if (activity.dataset.kind === 'notice' || activity.dataset.kind === 'error') scheduleActivityHide(2500);
};
activity.addEventListener('mouseenter', pinActivity);
activity.addEventListener('focusin', pinActivity);
activity.addEventListener('mouseleave', unpinActivity);
activity.addEventListener('focusout', unpinActivity);
beatPrev.onclick = () => goToBeat(beatIndex - 1);
beatNext.onclick = () => goToBeat(beatIndex < 0 ? 0 : beatIndex + 1);
beatCurrent.onclick = () => goToBeat(beatIndex >= 0 ? beatIndex : 0);
byId('scene').onchange = () => { closeMenu(); post('demo', { action: byId('scene').value }).catch(error => showActivity(error.message, 'error')); };
byId('demo-update').onclick = () => { closeMenu(); post('demo', { action: 'update' }).catch(error => showActivity(error.message, 'error')); };
updateHistory();
