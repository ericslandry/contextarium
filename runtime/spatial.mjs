
import { createBackdrop, interpolateCamera, planFlight } from './environment.mjs';

const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const controls = byId('canvas-controls');
const world = byId('world');
const empty = byId('empty');
const emptyTitle = byId('empty-title');
const emptyBody = byId('empty-body');
const emptyActions = byId('empty-actions');
const loadExampleBtn = byId('load-example');
const emptyImportBtn = byId('empty-import');
const exportNarrateNote = byId('export-narrate-note');
const beacon = byId('offscreen-beacon');
const beaconArrow = byId('beacon-arrow');
const beaconLabel = byId('beacon-label');
const storyChoices = byId('story-choices');
const story = byId('story');
const beatControls = byId('beat-controls');
const beatPlay = byId('beat-play');
const beatMute = byId('beat-mute');
const beatPrev = byId('beat-prev');
const beatNext = byId('beat-next');
const beatCurrent = byId('beat-current');
const beatIndexLabel = byId('beat-index');
const beatCaption = byId('beat-caption');
const activity = byId('activity');
const status = byId('status');
const statusDetail = byId('status-detail');
const statusElapsed = byId('status-elapsed');
const activityAction = byId('activity-action');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const drawBackdrop = createBackdrop(byId('backdrop'));
const items = new Map();
const mounted = new Map();
const pinnedIds = new Set();
const bus = new Map();
const boundSteppers = new WeakSet();
const scriptErrors = new Map();
const cssErrors = new Map();
const minZoom = 0.002;
const maxZoom = 64;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const standaloneDoc = window.__CONTEXTARIUM_STANDALONE__ ?? null;
const narrationConfig = window.__CONTEXTARIUM_NARRATION__ ?? null;
const endpoint = name => new URL(name, location.href);
const validThemes = new Set(['dark', 'light', 'high-contrast', 'high-contrast-light']);
const HOST_COPY = {
  generic: {
    emptyBody: 'Ask your AI assistant to visualize something from this session, load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Run <code>runtime/narrate.py</code> on the exported HTML (or <code>/cx-narrate</code> where supported) for studio-quality MP3 narration.',
    noBeatsSpeechHint: 'Add Story Beats first to enable browser voice narration.',
  },
  'copilot-app': {
    emptyBody: 'Ask Copilot or run /cx-brief in chat to visualize something, load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Run <code>/cx-narrate</code> in chat to export this canvas with studio-quality MP3 narration.',
    noBeatsSpeechHint: 'Add Story Beats first (e.g. /cx-brief) to enable browser voice narration.',
  },
  vscode: {
    emptyBody: 'Ask @contextarium in Copilot Chat (for example, @contextarium /brief), load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Export Silent HTML above, then run <code>python runtime/narrate.py</code> on the saved file.',
    noBeatsSpeechHint: 'Add Story Beats first (e.g. @contextarium /brief) to enable browser voice narration.',
  },
  antigravity: {
    emptyBody: 'Run /cx-brief in Antigravity chat, load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Run <code>/cx-narrate</code> in chat to export this canvas with studio-quality MP3 narration.',
    noBeatsSpeechHint: 'Add Story Beats first (e.g. /cx-brief) to enable browser voice narration.',
  },
  mcp: {
    emptyBody: 'Ask your AI assistant over MCP to visualize a topic, load an example, or import a workspace.',
    exportNarrateHtml: 'Want a natural neural voice instead? Export Silent HTML above, then run <code>python runtime/narrate.py</code> on the saved file.',
    noBeatsSpeechHint: 'Add Story Beats first to enable browser voice narration.',
  },
};
const queryHost = new URLSearchParams(location.search).get('host');
let activeHost = queryHost && Object.hasOwn(HOST_COPY, queryHost) ? queryHost : 'generic';
let hasExample = false;

function hostCopy() {
  return HOST_COPY[activeHost] ?? HOST_COPY.generic;
}

function applyHostCopy() {
  const copy = hostCopy();
  if (exportNarrateNote) exportNarrateNote.innerHTML = copy.exportNarrateHtml;
  if (empty.dataset.state !== 'drafting') emptyBody.textContent = copy.emptyBody;
}

function applyTheme(theme) {
  const next = validThemes.has(theme) ? theme : 'dark';
  if (next === 'dark') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
  if (typeof scheduleDraw === 'function') scheduleDraw();
}

{
  const initialTheme = new URLSearchParams(location.search).get('theme');
  if (initialTheme && validThemes.has(initialTheme) && initialTheme !== 'dark') {
    document.documentElement.dataset.theme = initialTheme;
  }
}

let rendererId;
let generation = -1;
let revision = -1;
let selected = null;
let activeSelection = null;
let lastReportedDiagCount = 0;
let follow = true;
let orbitalRings = true;
let epoch = 0;
let overviewMode = true;
let camera = { x: 0, y: 0, zoom: 1 };
let chromeInset = 0;
let storyInset = 0;
let beats = [];
let links = [];
let beatIndex = -1;
let beatDetached = false;
let playing = false;
let playTimer = 0;
let audioSyncFrame = 0;
let narrationMuted = false;
let speechToken = 0;
let activeUtterance = null;
let speechKeepAlive = 0;
let activeChoices = null;
let activePanelPlayback = null;
const hasAudioSlots = Boolean(
  (Array.isArray(narrationConfig?.beats) && narrationConfig.beats.length) ||
  (narrationConfig?.panels && Object.keys(narrationConfig.panels).length)
);
const narrationAudio = narrationConfig?.src && hasAudioSlots
  ? Object.assign(new Audio(narrationConfig.src), { preload: 'auto' })
  : null;
const speechNarration = !narrationAudio && narrationConfig?.mode === 'speech' &&
  typeof window.speechSynthesis === 'object' && typeof window.SpeechSynthesisUtterance === 'function';
if (narrationAudio) {
  beatMute.hidden = false;
  narrationAudio.addEventListener('ended', () => { if (playing) stopPlayback(); });
} else if (speechNarration) {
  beatMute.hidden = false;
}
let playAttractDismissed = false;
function dismissPlayAttract() {
  if (playAttractDismissed) return;
  playAttractDismissed = true;
  delete beatPlay.dataset.attract;
  delete story.dataset.attract;
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
    window.removeEventListener(type, dismissPlayAttract, true);
  }
}
if (standaloneDoc && (narrationAudio || speechNarration)) {
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
    window.addEventListener(type, dismissPlayAttract, { capture: true, passive: true, once: true });
  }
}
let history = [];
let historyIndex = -1;
let animation = 0;
let pendingDraw = 0;
let pendingReport = 0;
let wheelHistory = 0;
let activityTimeout;
let activityTarget = null;
let offscreenTarget = null;
let pendingInvitation = null;
let activityPinned = false;
let busyStarted = 0;
let busyTick = 0;
let busyFrame = 0;
let ambientPhase = 0;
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
    ? (detail || 'Sketching the first visual from this session.')
    : hostCopy().emptyBody;
  if (emptyActions) emptyActions.hidden = drafting || Boolean(standaloneDoc);
  if (loadExampleBtn) loadExampleBtn.hidden = drafting || !hasExample || Boolean(standaloneDoc);
}

function stopBusyAnimation() {
  clearInterval(busyTick);
  busyTick = 0;
  cancelAnimationFrame(busyFrame);
  busyFrame = 0;
  busyStarted = 0;
  ambientPhase = 0;
  viewport.classList.remove('is-busy');
  statusDetail.hidden = true;
  statusDetail.textContent = '';
  statusElapsed.hidden = true;
  statusElapsed.textContent = '';
}

function updateBusyElapsed() {
  if (!busyStarted) return;
  const seconds = Math.floor((Date.now() - busyStarted) / 1000);
  if (seconds >= 1) {
    statusElapsed.textContent = seconds + 's';
    statusElapsed.hidden = false;
  }
}

function startBusyAnimation(detail) {
  viewport.classList.add('is-busy');
  if (!busyStarted) {
    busyStarted = Date.now();
    statusElapsed.hidden = true;
    statusElapsed.textContent = '';
    clearInterval(busyTick);
    busyTick = setInterval(updateBusyElapsed, 1000);
  }
  if (detail) {
    statusDetail.textContent = '· ' + detail;
    statusDetail.hidden = false;
  } else if (!statusDetail.textContent) {
    statusDetail.hidden = true;
  }
  if (!busyFrame && !motion.matches) {
    let last = performance.now();
    const step = now => {
      if (!busyStarted || motion.matches) {
        busyFrame = 0;
        return;
      }
      ambientPhase += Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!animation) redraw();
      busyFrame = requestAnimationFrame(step);
    };
    busyFrame = requestAnimationFrame(step);
  }
}

function showActivity(text, kind = 'notice', targetId = null, detail = null) {
  clearTimeout(activityTimeout);
  activity.dataset.kind = kind;
  const message = kind === 'idle' ? '' : text;
  if (status.textContent !== message) status.textContent = message;
  updateEmptyState(kind, detail);
  const working = kind === 'busy' && message !== 'Connecting' && message !== 'Reconnecting';
  if (working) startBusyAnimation(detail);
  else if (busyStarted || viewport.classList.contains('is-busy')) {
    stopBusyAnimation();
    redraw();
  }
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
    scheduleActivityHide(kind === 'error' ? 7500 : activityTarget || message.length > 36 ? 6000 : 3000);
  }
}

function stopAnimation() {
  if (!animation) return;
  cancelAnimationFrame(animation);
  animation = 0;
  redraw();
}

function clearOffscreenBeacon() {
  offscreenTarget = null;
  beacon.hidden = true;
}

function updateOffscreenBeacon(width, height) {
  if (!offscreenTarget || width < 64 || height < 64) {
    if (!beacon.hidden) beacon.hidden = true;
    return;
  }
  const item = items.get(offscreenTarget);
  if (!item || item.opacity === 0) return clearOffscreenBeacon();
  const left = width / 2 + (item.x - camera.x) * camera.zoom;
  const top = height / 2 + (item.y - camera.y) * camera.zoom;
  const right = left + item.width * item.scale * camera.zoom;
  const bottom = top + effectiveHeight(item) * item.scale * camera.zoom;
  if (right > 24 && left < width - 24 && bottom > chromeInset + 16 && top < height - storyInset - 16) {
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
  const minY = Math.min(chromeInset + 26, height * 0.4);
  const maxY = Math.max(minY, height - storyInset - 26);
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (maxX - cx) / dx);
  else if (dx < 0) t = Math.min(t, (minX - cx) / dx);
  if (dy > 0) t = Math.min(t, (maxY - cy) / dy);
  else if (dy < 0) t = Math.min(t, (minY - cy) / dy);
  const px = Number.isFinite(t) ? clamp(cx + dx * t, minX, maxX) : cx;
  const py = Number.isFinite(t) ? clamp(cy + dy * t, minY, maxY) : minY;
  beacon.style.left = Math.round(px) + 'px';
  beacon.style.top = Math.round(py) + 'px';
  beaconArrow.style.transform = `rotate(${Math.round(Math.atan2(dy, dx) * 180 / Math.PI)}deg)`;
  if (beaconLabel.textContent !== item.title) {
    beaconLabel.textContent = item.title;
    beacon.setAttribute('aria-label', 'Fly to off-screen update: ' + item.title);
  }
  beacon.hidden = false;
}

function sceneAnchor() {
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
  updateOffscreenBeacon(width, height);
  drawBackdrop(camera, width, height, x, y, Boolean(animation), motion.matches, ambientPhase, {
    rings: orbitalRings,
    anchor: sceneAnchor(),
  });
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

function emitBus(eventName, payload, sourceId = null) {
  if (typeof eventName !== 'string' || !eventName) return;
  if (eventName === 'select') {
    activeSelection = payload?.key == null ? null : { ...payload, sourceId: payload.sourceId ?? sourceId };
  }
  const listeners = bus.get(eventName);
  if (!listeners?.size) return;
  for (const listener of [...listeners]) {
    try { listener(payload, { event: eventName, sourceId }); }
    catch (error) { console.warn('Composition event handler failed', error); }
  }
}

function onBus(eventName, handler, signal) {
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
}

function collectDiagnostics() {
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
}

function report() {
  if (standaloneDoc || !rendererId || pendingReport) return;
  pendingReport = setTimeout(() => {
    pendingReport = 0;
    const { width, height } = viewport.getBoundingClientRect();
    const diagnostics = collectDiagnostics();
    lastReportedDiagCount = diagnostics.length;
    post('presentation', {
      ...camera,
      width,
      height,
      selection: selected,
      epoch,
      follow,
      diagnostics,
      pinnedIds: [...pinnedIds],
    }).catch(() => {});
  }, 70);
}

function syncFollowButton() {
  const button = byId('follow');
  button.setAttribute('aria-pressed', String(follow));
  const state = button.querySelector('.toggle-state');
  if (state) state.textContent = follow ? 'On' : 'Off';
}

function syncOrbitalRingsButton() {
  const button = byId('orbital-rings');
  if (!button) return;
  button.setAttribute('aria-pressed', String(orbitalRings));
  const state = button.querySelector('.toggle-state');
  if (state) state.textContent = orbitalRings ? 'On' : 'Off';
}

function panelNarrationSlot(panelId) {
  if (!panelId || !narrationConfig) return null;
  const direct = narrationConfig.panels?.[panelId];
  if (direct && Number.isFinite(direct.start) && Number.isFinite(direct.end) && direct.end > direct.start) return direct;
  const beatIdx = beats.findIndex(b => b.id === panelId);
  if (beatIdx >= 0) {
    const slot = narrationConfig.beats?.[beatIdx];
    if (slot && Number.isFinite(slot.start) && Number.isFinite(slot.end) && slot.end > slot.start) return slot;
  }
  return null;
}

function panelNarrationText(panelId) {
  if (!panelId) return '';
  const item = items.get(panelId);
  if (item?.narration) return item.narration.trim();
  const beat = beats.find(b => b.id === panelId);
  return (beat?.narration || beat?.caption || '').trim();
}

function panelHasNarration(panelId) {
  if (!panelId) return false;
  if (narrationAudio && panelNarrationSlot(panelId)) return true;
  if (speechNarration && panelNarrationText(panelId)) return true;
  return false;
}

function explicitChoicesFor(index, panelId) {
  const beatChoices = index >= 0 && beats[index]?.choices?.length ? beats[index].choices : null;
  const targetId = panelId ?? (index >= 0 ? beats[index]?.id ?? null : null);
  const panelChoices = targetId && items.get(targetId)?.choices?.length ? items.get(targetId).choices : null;
  const raw = beatChoices || panelChoices;
  if (!raw || !raw.length) return null;
  const valid = raw.filter(choice => choice && (choice.id === null || items.has(choice.id)));
  return valid.length ? valid : null;
}

function clearChoiceHighlights() {
  for (const entry of mounted.values()) {
    delete entry.node.dataset.choiceTarget;
    for (const el of entry.root.querySelectorAll('[data-choice-option]')) {
      delete el.dataset.choiceOption;
    }
  }
  for (const group of worldLinks.querySelectorAll('.world-link[data-choice-link]')) {
    delete group.dataset.choiceLink;
  }
}

function clearChoices() {
  activeChoices = null;
  clearChoiceHighlights();
  if (storyChoices) {
    storyChoices.hidden = true;
    storyChoices.replaceChildren();
  }
}

function applyChoiceHighlights() {
  clearChoiceHighlights();
  if (!activeChoices) return;
  const { sourceId, choices } = activeChoices;
  const targetIds = new Set(choices.map(c => c.id).filter(Boolean));
  const includesOverview = choices.some(c => c.id === null);
  for (const id of targetIds) {
    const entry = mounted.get(id);
    if (entry) entry.node.dataset.choiceTarget = 'true';
  }
  const sourceEntries = sourceId && mounted.has(sourceId) ? [mounted.get(sourceId)] : [...mounted.values()];
  for (const entry of sourceEntries) {
    for (const el of entry.root.querySelectorAll('[data-focus]')) {
      const target = el.getAttribute('data-focus');
      if ((target && targetIds.has(target)) || (!target && includesOverview)) {
        el.dataset.choiceOption = 'true';
      }
    }
  }
  for (const group of worldLinks.querySelectorAll('.world-link')) {
    const fromMatch = !sourceId || group.dataset.from === sourceId;
    if (fromMatch && targetIds.has(group.dataset.to)) {
      group.dataset.choiceLink = 'true';
    }
  }
}

function presentChoices(choices, sourceId = null) {
  if (!choices || !choices.length) return;
  dismissPlayAttract();
  activeChoices = { sourceId, choices };
  if (storyChoices) {
    storyChoices.replaceChildren();
    const heading = document.createElement('span');
    heading.className = 'story-choices-label';
    heading.textContent = 'Choose next';
    storyChoices.append(heading);
    choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'story-choice-btn';
      btn.dataset.choiceId = choice.id ?? '';
      const key = document.createElement('span');
      key.className = 'story-choice-key';
      key.textContent = String(idx + 1);
      const label = document.createElement('span');
      label.textContent = choice.label || (choice.id ? items.get(choice.id)?.title ?? choice.id : 'Overview');
      btn.append(key, label);
      btn.addEventListener('click', () => chooseBranch(choice.id));
      storyChoices.append(btn);
    });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'story-choices-close';
    closeBtn.setAttribute('aria-label', 'Dismiss choices');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => clearChoices());
    storyChoices.append(closeBtn);
    storyChoices.hidden = false;
  }
  applyChoiceHighlights();
}

function syncPanelNarratingBadge() {
  const narratingId = playing
    ? (activePanelPlayback?.panelId ?? (beatIndex >= 0 ? beats[beatIndex]?.id ?? null : null))
    : null;
  for (const [id, entry] of mounted) {
    const active = Boolean(narratingId && id === narratingId);
    if (active) entry.node.dataset.narrating = 'true';
    else delete entry.node.dataset.narrating;
    if (entry.narrationBtn) {
      entry.narrationBtn.textContent = active ? '❚❚ Stop' : '▶ Listen';
      entry.narrationBtn.setAttribute('aria-pressed', String(active));
    }
  }
}

function chooseBranch(targetId) {
  clearChoices();
  dismissPlayAttract();
  const findBeat = () => {
    for (let i = Math.max(0, beatIndex + 1); i < beats.length; i++) {
      if (beats[i].id === targetId) return i;
    }
    for (let i = 0; i <= Math.min(beatIndex, beats.length - 1); i++) {
      if (beats[i].id === targetId) return i;
    }
    return -1;
  };
  const matchIdx = findBeat();
  if (matchIdx >= 0) {
    goToBeat(matchIdx, { keepPlaying: true });
    return;
  }
  if (targetId && items.has(targetId)) {
    playPanel(targetId);
    return;
  }
  if (targetId === null) overview(true, true);
}

function stopSpeech() {
  speechToken++;
  clearInterval(speechKeepAlive);
  speechKeepAlive = 0;
  activeUtterance = null;
  if (speechNarration) window.speechSynthesis.cancel();
}

let subStepTimers = [];
function clearSubSteps() {
  for (const timer of subStepTimers) clearTimeout(timer);
  subStepTimers = [];
}

function stopPlayback({ keepChoices = false } = {}) {
  clearTimeout(playTimer);
  playTimer = 0;
  clearSubSteps();
  cancelAnimationFrame(audioSyncFrame);
  audioSyncFrame = 0;
  stopSpeech();
  if (narrationAudio && !narrationAudio.paused) narrationAudio.pause();
  playing = false;
  activePanelPlayback = null;
  if (!keepChoices) clearChoices();
  story.classList.remove('playing', 'audio-clock');
  story.style.removeProperty('--beat-dwell');
  story.style.removeProperty('--beat-progress');
  beatPlay.setAttribute('aria-pressed', 'false');
  beatPlay.setAttribute('aria-label', 'Play walkthrough');
  beatPlay.textContent = '▶';
  syncPanelNarratingBadge();
}

function finishSegmentOrAdvance(nextChoices, sourceId, canAdvanceLinear) {
  if (nextChoices && nextChoices.length) {
    stopPlayback({ keepChoices: true });
    presentChoices(nextChoices, sourceId);
    return;
  }
  if (canAdvanceLinear && beatIndex < beats.length - 1) {
    goToBeat(beatIndex + 1, { keepPlaying: true });
  } else {
    stopPlayback();
  }
}

function beatDurationMs(index, beat) {
  const timed = narrationConfig?.beats?.[index];
  if (timed && Number.isFinite(timed.start) && Number.isFinite(timed.end) && timed.end > timed.start) {
    return Math.max(800, Math.round((timed.end - timed.start) * 1000));
  }
  return motion.matches ? 2800 : Math.min(6000, Math.max(3600, 2400 + beat.caption.length * 32));
}

function applyBeatStep(beat) {
  if (!beat?.id || beat.step == null) return;
  const entry = mounted.get(beat.id);
  if (!entry) return;
  const targetStep = String(beat.step);
  const steppers = entry.steppers ?? [];
  const matched = steppers.find(s => s.steps.includes(targetStep)) ?? steppers[0];
  if (matched) {
    matched.set(targetStep, { broadcast: true });
    return;
  }
  const btn = [...entry.root.querySelectorAll('[data-step-btn]')].find(el => el.getAttribute('data-step-btn') === targetStep);
  if (btn) btn.click();
}

function autoSubStepsForBeat(index, beat) {
  if (!beat?.id || beat.step != null) return null;
  if (beats.some(other => other?.id === beat.id && other?.step != null)) return null;
  const entry = mounted.get(beat.id);
  const stepper = (entry?.steppers ?? []).find(s => s.steps.length >= 2);
  if (!stepper) return null;
  return { stepper, steps: stepper.steps.slice(0, 8) };
}

function scheduleBeatAdvance(beat) {
  if (!playing) return;
  clearSubSteps();
  const scheduledBeatIndex = beatIndex;
  const baseDwell = beatDurationMs(beatIndex, beat);
  const sub = autoSubStepsForBeat(beatIndex, beat);
  let dwell = baseDwell;
  if (sub) {
    sub.stepper.set(sub.steps[0], { broadcast: true });
    const perStepMin = motion.matches ? 1200 : 1900;
    dwell = Math.max(baseDwell, sub.steps.length * perStepMin);
    const interval = Math.round(dwell / sub.steps.length);
    for (let i = 1; i < sub.steps.length; i++) {
      const nextStep = sub.steps[i];
      subStepTimers.push(setTimeout(() => {
        if (!playing || beatIndex !== scheduledBeatIndex) return;
        sub.stepper.set(nextStep, { broadcast: true });
      }, interval * i));
    }
  }
  story.classList.remove('audio-clock');
  story.style.setProperty('--beat-dwell', dwell + 'ms');
  story.classList.remove('playing');
  void story.offsetWidth;
  story.classList.add('playing');
  clearTimeout(playTimer);
  playTimer = setTimeout(() => {
    playTimer = 0;
    clearSubSteps();
    if (!playing) return;
    const choices = explicitChoicesFor(beatIndex, beat?.id ?? null);
    finishSegmentOrAdvance(choices, beat?.id ?? null, true);
  }, dwell);
}

function syncAudioClock() {
  if (!playing || !narrationAudio || narrationAudio.paused) {
    audioSyncFrame = 0;
    return;
  }
  const t = narrationAudio.currentTime;
  if (activePanelPlayback) {
    const { panelId, slot } = activePanelPlayback;
    if (slot && slot.end > slot.start) {
      story.style.setProperty('--beat-progress', String(clamp((t - slot.start) / (slot.end - slot.start), 0, 1)));
      if (t >= slot.end - 0.04) {
        const choices = explicitChoicesFor(-1, panelId);
        finishSegmentOrAdvance(choices, panelId, false);
        return;
      }
    }
    audioSyncFrame = requestAnimationFrame(syncAudioClock);
    return;
  }
  const timedBeats = narrationConfig.beats || [];
  const currentSlot = timedBeats[beatIndex];
  const currentBeat = beats[beatIndex];
  const currentChoices = explicitChoicesFor(beatIndex, currentBeat?.id ?? null);
  if (currentSlot && currentChoices && t >= currentSlot.end - 0.04) {
    finishSegmentOrAdvance(currentChoices, currentBeat?.id ?? null, false);
    return;
  }
  let active = 0;
  for (let i = 0; i < timedBeats.length && i < beats.length; i++) {
    if (t >= timedBeats[i].start - 0.05) active = i;
  }
  if (active !== beatIndex) {
    const targetBeat = beats[active];
    beatIndex = active;
    if (targetBeat.id === null) overview(false, true);
    else focus(targetBeat.id, false, null, targetBeat);
    applyBeatReveal(targetBeat);
    applyBeatStep(targetBeat);
    beatDetached = false;
    updateStory();
    syncPanelNarratingBadge();
  }
  const slot = timedBeats[active];
  if (slot && slot.end > slot.start) {
    story.style.setProperty('--beat-progress', String(clamp((t - slot.start) / (slot.end - slot.start), 0, 1)));
    if (active === beats.length - 1 && t >= slot.end - 0.04) {
      const endChoices = explicitChoicesFor(active, beats[active]?.id ?? null);
      finishSegmentOrAdvance(endChoices, beats[active]?.id ?? null, false);
      return;
    }
  }
  audioSyncFrame = requestAnimationFrame(syncAudioClock);
}

function playPanel(panelId) {
  if (!panelId || !items.has(panelId)) return;
  dismissPlayAttract();
  clearChoices();
  stopPlayback();
  focus(panelId, true);
  const slot = narrationAudio && !narrationMuted ? panelNarrationSlot(panelId) : null;
  if (slot) {
    activePanelPlayback = { panelId, slot };
    playing = true;
    beatPlay.setAttribute('aria-pressed', 'true');
    beatPlay.setAttribute('aria-label', 'Pause narration');
    beatPlay.textContent = '❚❚';
    story.classList.add('playing', 'audio-clock');
    story.style.setProperty('--beat-progress', '0');
    syncPanelNarratingBadge();
    narrationAudio.muted = false;
    narrationAudio.currentTime = Math.max(0, slot.start);
    const promise = narrationAudio.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => {
        if (!playing) return;
        const choices = explicitChoicesFor(-1, panelId);
        finishSegmentOrAdvance(choices, panelId, false);
      });
    }
    cancelAnimationFrame(audioSyncFrame);
    audioSyncFrame = requestAnimationFrame(syncAudioClock);
    return;
  }
  const spoken = panelNarrationText(panelId);
  if (speechNarration && !narrationMuted && spoken) {
    activePanelPlayback = { panelId, slot: null };
    const token = ++speechToken;
    playing = true;
    beatPlay.setAttribute('aria-pressed', 'true');
    beatPlay.setAttribute('aria-label', 'Pause narration');
    beatPlay.textContent = '❚❚';
    syncPanelNarratingBadge();
    const utterance = new SpeechSynthesisUtterance(spoken);
    activeUtterance = utterance;
    let finished = false;
    const finish = () => {
      if (finished || token !== speechToken || !playing) return;
      finished = true;
      if (activeUtterance === utterance) activeUtterance = null;
      const choices = explicitChoicesFor(-1, panelId);
      finishSegmentOrAdvance(choices, panelId, false);
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
    return;
  }
  const choices = explicitChoicesFor(-1, panelId);
  if (choices) presentChoices(choices, panelId);
}

function startNarratedPlayback(startIndex) {
  if (!narrationAudio || narrationMuted) return false;
  const slot = narrationConfig.beats?.[startIndex];
  const targetBeat = beats[startIndex];
  if (!slot || !targetBeat) return false;
  clearChoices();
  activePanelPlayback = null;
  beatIndex = startIndex;
  if (targetBeat.id === null) overview(true, true);
  else focus(targetBeat.id, true, null, targetBeat);
  applyBeatReveal(targetBeat);
  applyBeatStep(targetBeat);
  beatDetached = false;
  playing = true;
  beatPlay.setAttribute('aria-pressed', 'true');
  beatPlay.setAttribute('aria-label', 'Pause walkthrough');
  beatPlay.textContent = '❚❚';
  story.classList.add('playing', 'audio-clock');
  story.style.setProperty('--beat-progress', '0');
  updateStory();
  syncPanelNarratingBadge();
  narrationAudio.muted = false;
  narrationAudio.currentTime = Math.max(0, slot.start);
  const promise = narrationAudio.play();
  if (promise && typeof promise.catch === 'function') {
    promise.catch(() => {
      if (!playing) return;
      story.classList.remove('audio-clock');
      scheduleBeatAdvance(targetBeat);
    });
  }
  cancelAnimationFrame(audioSyncFrame);
  audioSyncFrame = requestAnimationFrame(syncAudioClock);
  return true;
}

function takeControl() {
  stopPlayback({ keepChoices: Boolean(activeChoices) });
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
  beatControls.hidden = !visible;
  viewport.classList.toggle('has-story', visible);
  storyInset = visible ? Math.min((story.offsetHeight || 42) + 22, viewport.clientHeight / 3) : 0;
  if (!visible) {
    stopPlayback();
    return;
  }
  const active = beatIndex >= 0 && beatIndex < beats.length ? beatIndex : 0;
  beatIndexLabel.textContent = beatIndex >= 0 ? (beatIndex + 1) + ' / ' + beats.length : 'Tour · ' + beats.length;
  beatCaption.textContent = beats[active].caption;
  story.dataset.detached = String(beatDetached || beatIndex < 0);
  beatPlay.disabled = beats.length < 2 && !autoSubStepsForBeat(0, beats[0]);
  const attract = Boolean(standaloneDoc && (narrationAudio || speechNarration) && !playAttractDismissed && !playing && beats.length >= 2);
  if (attract) {
    beatPlay.dataset.attract = 'true';
    story.dataset.attract = 'true';
  } else {
    delete beatPlay.dataset.attract;
    delete story.dataset.attract;
  }
  beatPrev.disabled = beatIndex <= 0;
  beatNext.disabled = beatIndex >= beats.length - 1;
}

function setBeats(nextBeats, reset = false) {
  beats = Array.isArray(nextBeats) ? nextBeats : [];
  if (reset || beatIndex >= beats.length) {
    stopPlayback();
    if (beats.length && beats[0].id === null && overviewMode) {
      beatIndex = 0;
      beatDetached = false;
    } else {
      beatIndex = -1;
      beatDetached = false;
    }
  }
  updateStory();
  updateCompositionControls();
  for (const [id, entry] of mounted) {
    if (entry.narrationBtn) entry.narrationBtn.hidden = !panelHasNarration(id);
  }
}

function startSpeechBeat(index) {
  if (!speechNarration || narrationMuted) return false;
  const beat = beats[index];
  const panelText = beat?.id ? items.get(beat.id)?.narration : '';
  const spoken = (beat?.narration || panelText || beat?.caption || '').trim();
  if (!beat || !spoken) return false;
  clearChoices();
  activePanelPlayback = null;
  const wasSpeaking = Boolean(activeUtterance || window.speechSynthesis.speaking || window.speechSynthesis.pending);
  beatIndex = index;
  if (beat.id === null) overview(true, true);
  else focus(beat.id, true, null, beat);
  applyBeatReveal(beat);
  applyBeatStep(beat);
  clearTimeout(playTimer);
  playTimer = 0;
  stopSpeech();
  const token = speechToken;
  beatDetached = false;
  playing = true;
  beatPlay.setAttribute('aria-pressed', 'true');
  beatPlay.setAttribute('aria-label', 'Pause walkthrough');
  beatPlay.textContent = '❚❚';
  const estMs = Math.max(2500, Math.round(spoken.length * 65));
  story.classList.remove('audio-clock', 'playing');
  story.style.setProperty('--beat-dwell', estMs + 'ms');
  void story.offsetWidth;
  story.classList.add('playing');
  updateStory();
  syncPanelNarratingBadge();
  const utterance = new SpeechSynthesisUtterance(spoken);
  activeUtterance = utterance;
  let started = false;
  let finished = false;
  const finish = () => {
    if (finished || token !== speechToken || !playing) return;
    finished = true;
    clearTimeout(playTimer);
    playTimer = 0;
    clearInterval(speechKeepAlive);
    speechKeepAlive = 0;
    if (activeUtterance === utterance) activeUtterance = null;
    const choices = explicitChoicesFor(beatIndex, beat?.id ?? null);
    if (choices) {
      finishSegmentOrAdvance(choices, beat?.id ?? null, false);
      return;
    }
    if (beatIndex < beats.length - 1) {
      playTimer = setTimeout(() => {
        playTimer = 0;
        if (token === speechToken && playing) goToBeat(beatIndex + 1, { keepPlaying: true });
      }, 550);
    } else {
      stopPlayback();
    }
  };
  utterance.onstart = () => {
    if (token !== speechToken || !playing) return;
    started = true;
    clearTimeout(playTimer);
    playTimer = 0;
    clearInterval(speechKeepAlive);
    speechKeepAlive = setInterval(() => {
      if (token !== speechToken || !playing) {
        clearInterval(speechKeepAlive);
        speechKeepAlive = 0;
        return;
      }
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    }, 5000);
  };
  utterance.onend = finish;
  utterance.onerror = finish;
  const speakNow = () => {
    if (token === speechToken && playing) window.speechSynthesis.speak(utterance);
  };
  if (wasSpeaking) setTimeout(speakNow, 40);
  else speakNow();
  // If browser speech never starts (e.g. no voices or blocked), fall back to timed advance.
  playTimer = setTimeout(() => {
    playTimer = 0;
    if (!started && !finished && token === speechToken && playing && !window.speechSynthesis.speaking) {
      finish();
    }
  }, Math.max(3000, estMs));
  return true;
}

function goToBeat(index, { keepPlaying = false } = {}) {
  if (index < 0 || index >= beats.length) return;
  clearChoices();
  activePanelPlayback = null;
  if (keepPlaying && narrationAudio && !narrationMuted) {
    if (startNarratedPlayback(index)) return;
  }
  if (keepPlaying && speechNarration && !narrationMuted) {
    if (startSpeechBeat(index)) return;
  }
  stopSpeech();
  const beat = beats[index];
  beatIndex = index;
  if (narrationAudio && narrationConfig?.beats?.[index]) {
    narrationAudio.currentTime = Math.max(0, narrationConfig.beats[index].start);
  }
  takeControl();
  if (keepPlaying) {
    playing = true;
    beatPlay.setAttribute('aria-pressed', 'true');
    beatPlay.setAttribute('aria-label', 'Pause walkthrough');
    beatPlay.textContent = '❚❚';
  }
  const onArrive = keepPlaying ? () => { if (playing) scheduleBeatAdvance(beat); } : null;
  if (beat.id === null) overview(false, true, onArrive);
  else focus(beat.id, false, onArrive, beat);
  applyBeatReveal(beat);
  applyBeatStep(beat);
  beatDetached = false;
  updateStory();
  syncPanelNarratingBadge();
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

function fly(target, remember = true, onArrive = null) {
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
      onArrive?.();
    }
    cancelAnimationFrame(pendingDraw);
    draw();
  };
  animation = requestAnimationFrame(travel);
}

function effectiveHeight(item) {
  return mounted.get(item.id)?.fittedHeight ?? item.height;
}

function fit(values) {
  values = values.filter(item => item.opacity > 0);
  if (!values.length) return { x: 0, y: 0, zoom: 1 };
  const left = Math.min(...values.map(item => item.x));
  const top = Math.min(...values.map(item => item.y));
  const right = Math.max(...values.map(item => item.x + item.width * item.scale));
  const bottom = Math.max(...values.map(item => item.y + effectiveHeight(item) * item.scale));
  const margin = Math.min(100, viewport.clientWidth * 0.12);
  const availableHeight = viewport.clientHeight - chromeInset - storyInset;
  const zoom = clamp(Math.min((viewport.clientWidth - margin) / (right - left),
    (availableHeight - Math.min(margin, availableHeight * 0.2)) / (bottom - top)), minZoom, maxZoom);
  return {
    x: (left + right) / 2, y: (top + bottom) / 2 - (chromeInset - storyInset) / (2 * zoom), zoom,
  };
}

const svgNs = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(svgNs, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}
const worldLinks = svgEl('svg', { id: 'world-links', 'aria-hidden': 'true' });

function renderLinks() {
  const nodes = [];
  const panelBoxes = [];
  for (const item of items.values()) {
    if (item.opacity <= 0) continue;
    const s = item.scale || 1;
    panelBoxes.push({
      id: item.id,
      left: item.x - 10,
      top: item.y - 10,
      right: item.x + item.width * s + 10,
      bottom: item.y + effectiveHeight(item) * s + 10,
    });
  }
  const boxesClear = (cx, cy, w, h) => {
    const l = cx - w / 2;
    const r = cx + w / 2;
    const t = cy - h / 2;
    const b = cy + h / 2;
    for (const box of panelBoxes) {
      if (r > box.left && l < box.right && b > box.top && t < box.bottom) return false;
    }
    return true;
  };
  for (const link of links) {
    const a = items.get(link.from);
    const b = items.get(link.to);
    if (!a || !b || a.opacity === 0 || b.opacity === 0) continue;
    const aw = a.width * a.scale;
    const ah = effectiveHeight(a) * a.scale;
    const bw = b.width * b.scale;
    const bh = effectiveHeight(b) * b.scale;
    const acx = a.x + aw / 2;
    const acy = a.y + ah / 2;
    const bcx = b.x + bw / 2;
    const bcy = b.y + bh / 2;
    const dx = bcx - acx;
    const dy = bcy - acy;
    let x1, y1, x2, y2, cx1, cy1, cx2, cy2, dx1 = 0, dy1 = 0, dx2 = 0, dy2 = 0;
    if (Math.abs(dx) * (ah + bh) >= Math.abs(dy) * (aw + bw)) {
      const dir = dx >= 0 ? 1 : -1;
      x1 = dir > 0 ? a.x + aw : a.x;
      y1 = clamp(bcy, a.y + ah * 0.2, a.y + ah * 0.8);
      x2 = dir > 0 ? b.x : b.x + bw;
      y2 = clamp(acy, b.y + bh * 0.2, b.y + bh * 0.8);
      dx1 = dir * 5; dx2 = -dir * 5;
      const bend = Math.max(36, Math.abs(x2 - x1) * 0.45);
      cx1 = x1 + dir * bend; cy1 = y1;
      cx2 = x2 - dir * bend; cy2 = y2;
    } else {
      const dir = dy >= 0 ? 1 : -1;
      x1 = clamp(bcx, a.x + aw * 0.14, a.x + aw * 0.86);
      y1 = dir > 0 ? a.y + ah : a.y;
      x2 = clamp(acx, b.x + bw * 0.14, b.x + bw * 0.86);
      y2 = dir > 0 ? b.y : b.y + bh;
      dy1 = dir * 5; dy2 = -dir * 5;
      const bend = Math.max(36, Math.abs(y2 - y1) * 0.45);
      cx1 = x1; cy1 = y1 + dir * bend;
      cx2 = x2; cy2 = y2 - dir * bend;
    }
    const active = selected && (link.from === selected || link.to === selected);
    const d = `M${x1} ${y1} C${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
    const group = svgEl('g', {
      class: 'world-link',
      'data-from': link.from,
      'data-to': link.to,
      'data-active': String(Boolean(active)),
      opacity: Math.min(a.opacity, b.opacity),
    });
    const fromDot = svgEl('circle', {
      class: 'world-link-dot', cx: x1 + dx1, cy: y1 + dy1, r: 4,
      'data-endpoint': 'from', role: 'button', tabindex: '0',
      'aria-label': 'Follow link to ' + b.title,
    });
    const toDot = svgEl('circle', {
      class: 'world-link-dot', cx: x2 + dx2, cy: y2 + dy2, r: 4.5,
      'data-endpoint': 'to', role: 'button', tabindex: '0',
      'aria-label': 'Follow link to ' + a.title,
    });
    const titleFrom = svgEl('title'); titleFrom.textContent = 'Go to ' + b.title; fromDot.append(titleFrom);
    const titleTo = svgEl('title'); titleTo.textContent = 'Go to ' + a.title; toDot.append(titleTo);
    group.append(
      svgEl('path', { class: 'world-link-hit', d }),
      svgEl('path', { class: 'world-link-path', d }),
      fromDot,
      toDot,
    );
    if (link.label) {
      const bezierPt = t => {
        const u = 1 - t;
        return {
          x: u * u * u * x1 + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * x2,
          y: u * u * u * y1 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * y2,
          tx: 3 * u * u * (cx1 - x1) + 6 * u * t * (cx2 - cx1) + 3 * t * t * (x2 - cx2),
          ty: 3 * u * u * (cy1 - y1) + 6 * u * t * (cy2 - cy1) + 3 * t * t * (y2 - cy2),
        };
      };
      const wrapLinkLabel = (text, maxChars) => {
        const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
        if (!clean) return [];
        const limit = Math.max(10, maxChars);
        if (clean.length <= limit) return [clean];
        const words = clean.split(' ');
        const wrapped = [];
        let current = '';
        for (const word of words) {
          if (!current) current = word;
          else if (current.length + 1 + word.length <= limit) current += ' ' + word;
          else {
            wrapped.push(current);
            current = word;
          }
        }
        if (current) wrapped.push(current);
        return wrapped;
      };
      const horizontalSpan = Math.abs(x2 - x1);
      const verticalSpan = Math.abs(y2 - y1);
      const baseMaxChars = horizontalSpan >= verticalSpan
        ? Math.max(10, Math.min(22, Math.floor((horizontalSpan - 36) / 8)))
        : 22;
      const lineHeight = 16;
      const measureLines = lines => ({
        lines,
        pillW: Math.max(48, Math.max(...lines.map(line => line.length)) * 8 + 20),
        pillH: lines.length === 1 ? 24 : lines.length * lineHeight + 10,
      });
      let { lines, pillW, pillH } = measureLines(wrapLinkLabel(link.label, baseMaxChars));
      const mid = bezierPt(0.5);
      let lx = mid.x;
      let ly = mid.y;
      const placePill = (w, h) => {
        if (boxesClear(mid.x, mid.y, w, h)) return { x: mid.x, y: mid.y, clear: true };
        for (const t of [0.5, 0.36, 0.64, 0.25, 0.75]) {
          const p = bezierPt(t);
          const len = Math.max(1, Math.hypot(p.tx, p.ty));
          const nx = -p.ty / len;
          const ny = p.tx / len;
          for (const offset of [0, 24, -24, 48, -48, 76, -76, 110, -110]) {
            const cx = p.x + nx * offset;
            const cy = p.y + ny * offset;
            if (boxesClear(cx, cy, w, h)) return { x: cx, y: cy, clear: true };
          }
        }
        return { x: mid.x, y: mid.y, clear: false };
      };
      let placed = placePill(pillW, pillH);
      if (!placed.clear && baseMaxChars > 12) {
        const tighter = measureLines(wrapLinkLabel(link.label, Math.max(10, baseMaxChars - 6)));
        const retry = placePill(tighter.pillW, tighter.pillH);
        if (retry.clear || tighter.pillW < pillW) {
          ({ lines, pillW, pillH } = tighter);
          placed = retry;
        }
      }
      lx = placed.x;
      ly = placed.y;
      panelBoxes.push({
        id: null,
        left: lx - pillW / 2 - 6,
        top: ly - pillH / 2 - 6,
        right: lx + pillW / 2 + 6,
        bottom: ly + pillH / 2 + 6,
      });
      const pill = svgEl('rect', {
        class: 'world-link-pill',
        x: lx - pillW / 2, y: ly - pillH / 2,
        width: pillW, height: pillH, rx: lines.length > 1 ? 12 : 11,
      });
      const label = svgEl('text', {
        x: lx, y: ly, class: 'world-link-label', role: 'button', tabindex: '0',
        'aria-label': `Follow link "${link.label}" between ${a.title} and ${b.title}`,
      });
      if (lines.length <= 1) {
        label.textContent = lines[0] ?? link.label;
      } else {
        const startY = ly - ((lines.length - 1) * lineHeight) / 2;
        for (let idx = 0; idx < lines.length; idx++) {
          const span = svgEl('tspan', { x: lx, y: startY + idx * lineHeight });
          span.textContent = lines[idx];
          label.append(span);
        }
      }
      group.append(pill, label);
    }
    nodes.push(group);
  }
  worldLinks.replaceChildren(...nodes);
  if (nodes.length) world.append(worldLinks);
  else worldLinks.remove();
}

function select(id) {
  selected = id && items.get(id)?.opacity > 0 ? id : null;
  for (const [key, entry] of mounted) entry.node.setAttribute('aria-current', key === selected ? 'true' : 'false');
  for (const group of worldLinks.children) {
    const active = Boolean(selected && (group.dataset.from === selected || group.dataset.to === selected));
    group.dataset.active = String(active);
  }
  byId('jump').value = selected ?? '';
  report();
}

function updateCompositionControls() {
  const jump = byId('jump');
  const visibleItems = [...items.values()].filter(item => item.opacity > 0);
  const hasContent = visibleItems.length > 0;
  const nodes = [new Option(hasContent ? 'Overview' : 'Focus…', '')];
  if (hasContent) {
    const panelGroup = document.createElement('optgroup');
    panelGroup.label = 'Panels';
    for (const item of visibleItems) panelGroup.append(new Option(item.title, item.id));
    nodes.push(panelGroup);
  }
  if (beats.length > 0) {
    const beatGroup = document.createElement('optgroup');
    beatGroup.label = 'Story Beats';
    beats.forEach((beat, idx) => {
      const fallbackTitle = beat.id ? (items.get(beat.id)?.title ?? beat.id) : 'Overview';
      const rawLabel = (beat.caption || fallbackTitle).trim();
      const shortLabel = rawLabel.length > 52 ? rawLabel.slice(0, 51) + '…' : rawLabel;
      beatGroup.append(new Option(`${idx + 1}. ${shortLabel}`, `beat:${idx}`));
    });
    nodes.push(beatGroup);
  }
  jump.replaceChildren(...nodes);
  jump.value = selected ?? '';
  jump.disabled = !hasContent && !beats.length;
  byId('select-text').disabled = !hasContent;
  const firstContent = !empty.hidden && hasContent;
  empty.hidden = hasContent;
  return firstContent;
}

function clearBeatReveals() {
  for (const entry of mounted.values()) {
    delete entry.node.dataset.revealActive;
    for (const el of entry.root.querySelectorAll('[data-reveal]')) {
      delete el.dataset.revealed;
    }
  }
}

function applyBeatReveal(beat) {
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
}

function fitSubregion(item, beat) {
  const fullTarget = fit([item]);
  const capTarget = subTarget => {
    const cappedZoom = Math.min(subTarget.zoom, Math.max(fullTarget.zoom * 2.8, 2.5));
    if (cappedZoom >= subTarget.zoom) return subTarget;
    const centerY = subTarget.y + (chromeInset - storyInset) / (2 * subTarget.zoom);
    return { x: subTarget.x, y: centerY - (chromeInset - storyInset) / (2 * cappedZoom), zoom: cappedZoom };
  };
  const entry = mounted.get(item.id);
  if (beat?.focusSelector && entry) {
    try {
      const el = entry.root.querySelector(beat.focusSelector);
      if (el) {
        const totalScale = Math.max(0.001, (item.scale || 1) * camera.zoom);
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
}

function overview(manual = true, animate = true, onArrive = null) {
  if (manual) {
    takeControl();
    clearBeatReveals();
  }
  overviewMode = true;
  select(null);
  if (viewport.clientWidth < 32 || viewport.clientHeight < 32) return;
  const target = fit([...items.values()]);
  if (animate) fly(target, true, onArrive);
  else {
    camera = target;
    redraw();
    record();
    report();
    onArrive?.();
  }
}

function focus(id, manual, onArrive = null, beat = null) {
  const item = items.get(id);
  if (!item || item.opacity === 0) return;
  if (id === activityTarget) {
    activityPinned = false;
    showActivity('', 'idle');
  }
  if (id === offscreenTarget) clearOffscreenBeacon();
  if (manual) {
    takeControl();
    clearBeatReveals();
  }
  overviewMode = false;
  select(id);
  fly(beat ? fitSubregion(item, beat) : fit([item]), true, onArrive);
}

function hasBalancedCssBraces(css) {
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
}

function unwrapRedundantScope(css, scopeId, itemId) {
  let text = String(css ?? '');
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
}

function fitOverflowHeights() {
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
        const scale = Math.max(0.001, (item.scale || 1) * camera.zoom);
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
}

function syncCurationState(id, entry) {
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
}

function buildCurationBar(id) {
  if (standaloneDoc) return null;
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
    showActivity((nowPinned ? 'Pinned ' : 'Unpinned ') + title, 'notice');
    report();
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
      await post('remove', { id, base: { generation, revision } });
      showActivity('Removed ' + title, 'notice');
    } catch (error) {
      dismissBtn.disabled = pinnedIds.has(id);
      showActivity(error.message, 'error');
    }
  });
  bar.append(pinBtn, dismissBtn);
  return { bar, pinBtn, dismissBtn };
}

function applyMount(item, { animate = false } = {}) {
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
    if (standaloneDoc && (narrationAudio || speechNarration)) {
      narrationBtn = document.createElement('button');
      narrationBtn.type = 'button';
      narrationBtn.className = 'composition-narration-btn';
      narrationBtn.setAttribute('data-no-pan', '');
      narrationBtn.setAttribute('aria-pressed', 'false');
      narrationBtn.textContent = '▶ Listen';
      narrationBtn.hidden = true;
      narrationBtn.addEventListener('click', event => {
        event.stopPropagation();
        if (playing && (activePanelPlayback?.panelId === item.id || (beatIndex >= 0 && beats[beatIndex]?.id === item.id))) {
          stopPlayback();
        } else {
          playPanel(item.id);
        }
      });
      node.append(narrationBtn);
    }
    world.append(node);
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
  if (entry.narrationBtn) entry.narrationBtn.hidden = !panelHasNarration(item.id);
  const sourceChanged = !(entry.source?.html === item.html && entry.source.css === item.css && entry.source.js === item.js);
  const heightChanged = entry.source?.height !== item.height || entry.source?.width !== item.width;
  if (created || sourceChanged || heightChanged) entry.fittedHeight = item.height;
  node.style.left = item.x + 'px';
  node.style.top = item.y + 'px';
  node.style.width = item.width + 'px';
  node.style.height = entry.fittedHeight + 'px';
  node.style.transform = 'scale(' + item.scale + ')';
  node.style.zIndex = String(item.z ?? 0);
  updateLod(entry, item);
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
          const outer = style.sheet?.cssRules?.[0];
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
      if (id) focus(id, true);
      else overview(true, true);
      if (options && options.select !== undefined) {
        emitBus('select', { key: options.select, targetId: id || null, sourceId: item.id, detail: options.detail ?? null }, item.id);
      }
    },
    emit: (eventName, payload) => emitBus(eventName, payload, item.id),
    on: (eventName, handler) => onBus(eventName, handler, controller.signal),
    select: (key, detail = null) => emitBus('select', { key, targetId: null, sourceId: item.id, detail }, item.id),
    get selection() { return activeSelection; },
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
        clearSubSteps();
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
      report();
    }
  }
  for (const el of root.querySelectorAll('[data-ct-stepper]')) {
    if (!boundSteppers.has(el)) createPanelStepper({ container: el });
  }
  prepareStrokeDraws();
}

function remove(id, { animate = false } = {}) {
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
}

function reconcile(snapshot) {
  const changedGeneration = generation !== snapshot.generation;
  if (changedGeneration) {
    pinnedIds.clear();
  }
  generation = snapshot.generation;
  revision = snapshot.revision;
  world.classList.remove('animated');
  for (const ghost of world.querySelectorAll('.leaving')) ghost.remove();
  const incoming = new Set(snapshot.compositions.map(item => item.id));
  for (const id of items.keys()) if (!incoming.has(id)) remove(id);
  if (changedGeneration) {
    stopAnimation();
    clearBeatReveals();
    for (const id of [...items.keys()]) remove(id);
    activeSelection = null;
    bus.clear();
    scriptErrors.clear();
    cssErrors.clear();
    history = [];
    historyIndex = -1;
    pendingInvitation = null;
    activityTarget = null;
    activityPinned = false;
    activityAction.hidden = true;
    clearOffscreenBeacon();
  }
  for (const item of snapshot.compositions) {
    items.set(item.id, item);
    applyMount(item);
  }
  fitOverflowHeights();
  const firstContent = updateCompositionControls();
  links = Array.isArray(snapshot.links) ? snapshot.links : [];
  select(changedGeneration ? null : selected);
  renderLinks();
  if (changedGeneration) overviewMode = true;
  setBeats(snapshot.beats, changedGeneration);
  if (changedGeneration || (firstContent && follow && overviewMode)) overview(false, false);
  requestAnimationFrame(() => world.classList.add('animated'));
  document.fonts?.ready.then(() => {
    if (fitOverflowHeights()) renderLinks();
  }).catch(() => {});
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
    if (update.type === 'control') {
      if (update.action === 'focus') {
        if (update.id === null) overview(false, true);
        else if (items.get(update.id)?.opacity > 0) focus(update.id, false);
      } else if (update.action === 'play' && beats.length) {
        const index = Number.isInteger(update.beatIndex)
          ? clamp(update.beatIndex, 0, beats.length - 1)
          : nextPlayBeatIndex();
        goToBeat(index, { keepPlaying: true });
      } else if (update.action === 'pause') {
        stopPlayback();
      } else if (update.action === 'step' && Number.isInteger(update.beatIndex) &&
          update.beatIndex >= 0 && update.beatIndex < beats.length) {
        goToBeat(update.beatIndex);
      } else if (update.action === 'theme') {
        applyTheme(update.theme);
      }
    }
    if (update.type === 'snapshot') {
      if (update.rendererId) rendererId = update.rendererId;
      if (update.demo != null) byId('demo').hidden = !update.demo;
      if (!queryHost && typeof update.host === 'string' && Object.hasOwn(HOST_COPY, update.host)) {
        activeHost = update.host;
      }
      if (update.hasExample != null) hasExample = Boolean(update.hasExample);
      applyHostCopy();
      if (loadExampleBtn) loadExampleBtn.hidden = !hasExample || Boolean(standaloneDoc);
      reconcile(update.snapshot);
      report();
    }
    if (update.type === 'delta') {
      if (update.generation === generation && update.revision <= revision) return;
      if (update.generation !== generation || update.baseRevision !== revision) return connect();
      for (const id of update.remove) remove(id, { animate: true });
      for (const item of update.upsert) {
        items.set(item.id, item);
        applyMount(item, { animate: true });
      }
      fitOverflowHeights();
      revision = update.revision;
      const firstContent = updateCompositionControls();
      if (Array.isArray(update.links)) links = update.links;
      select(selected);
      renderLinks();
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
        if (autoFollowed) clearOffscreenBeacon();
      } else {
        offscreenTarget = suggestedId;
        redraw();
        if (activity.dataset.kind === 'busy') pendingInvitation = suggestedId;
        else showActivity('Workspace updated', 'notice', suggestedId);
      }
      requestAnimationFrame(() => {
        if (fitOverflowHeights()) renderLinks();
        if (collectDiagnostics().length > 0 || lastReportedDiagCount > 0) report();
      });
    }
  };
  stream.onerror = () => showActivity('Reconnecting', 'busy');
}
if (standaloneDoc) {
  byId('follow').hidden = true;
  byId('menu-follow-sep').hidden = true;
  byId('import').hidden = true;
  byId('export-html').hidden = true;
  if (byId('menu-clear-sep')) byId('menu-clear-sep').hidden = true;
  if (byId('clear-canvas')) byId('clear-canvas').hidden = true;
  if (emptyActions) emptyActions.hidden = true;
  if (loadExampleBtn) loadExampleBtn.hidden = true;
  if (emptyImportBtn) emptyImportBtn.hidden = true;
  byId('demo').hidden = true;
  showActivity('', 'idle');
  reconcile({ generation: 0, revision: 0, ...standaloneDoc });
} else {
  applyHostCopy();
  connect();
}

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
  '[role="button"],[role="link"],[tabindex],[data-focus],[data-select],.world-link-dot,.world-link-hit,.world-link-pill,.world-link-label,[data-native-scroll],[data-no-pan]';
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
  if (playing && !story.contains(event.target)) stopPlayback();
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
    redraw();
    record();
    report();
  }
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) window.addEventListener(type, endGesture);

function followWorldLink(target, linkGroup) {
  const endpoint = target.closest?.('[data-endpoint]')?.getAttribute('data-endpoint');
  const targetId = endpoint === 'from' ? linkGroup.dataset.to
    : endpoint === 'to' ? linkGroup.dataset.from
    : (selected === linkGroup.dataset.to ? linkGroup.dataset.from : linkGroup.dataset.to);
  if (targetId) focus(targetId, true);
}

viewport.addEventListener('click', event => {
  if (getSelection()?.type === 'Range') return;
  const linkGroup = event.target instanceof Element ? event.target.closest('.world-link') : null;
  if (linkGroup && worldLinks.contains(linkGroup)) {
    if (activeChoices && linkGroup.dataset.choiceLink === 'true' && linkGroup.dataset.to) {
      chooseBranch(linkGroup.dataset.to);
      return;
    }
    followWorldLink(event.target, linkGroup);
    return;
  }
  const focusTrigger = event.target instanceof Element ? event.target.closest('[data-focus]') : null;
  if (focusTrigger && viewport.contains(focusTrigger)) {
    const targetId = focusTrigger.getAttribute('data-focus');
    const normalizedTarget = targetId || null;
    if (activeChoices && activeChoices.choices.some(c => c.id === normalizedTarget)) {
      chooseBranch(normalizedTarget);
      return;
    }
    if (targetId) focus(targetId, true);
    else overview(true, true);
    const selectKey = focusTrigger.getAttribute('data-select');
    if (selectKey !== null) {
      const sourceNode = focusTrigger.closest('.composition');
      const sourceId = sourceNode ? sourceNode.id.slice(8) : null;
      emitBus('select', { key: selectKey || null, targetId: targetId || null, sourceId }, sourceId);
    }
    return;
  }
  const selectTrigger = event.target instanceof Element ? event.target.closest('[data-select]') : null;
  if (selectTrigger && viewport.contains(selectTrigger)) {
    const selectKey = selectTrigger.getAttribute('data-select');
    const sourceNode = selectTrigger.closest('.composition');
    const sourceId = sourceNode ? sourceNode.id.slice(8) : null;
    emitBus('select', { key: selectKey || null, targetId: null, sourceId }, sourceId);
    return;
  }
  if (isInteractive(event.target)) return;
  const node = event.target.closest('.composition');
  if (node && activeChoices && node.dataset.choiceTarget === 'true') {
    chooseBranch(node.id.slice(8));
    return;
  }
  if (node && node.id.slice(8) !== selected) {
    select(node.id.slice(8));
    record();
  }
});

viewport.addEventListener('dblclick', event => {
  if (selectingText || isInteractive(event.target)) return;
  const node = event.target.closest('.composition');
  if (node) focus(node.id.slice(8), true);
  else if (items.size) overview();
});

const textInputSelector = 'input,textarea,select,[contenteditable]:not([contenteditable="false"])';
const isTextInput = target => target instanceof Element && Boolean(target.closest(textInputSelector));

window.addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element) {
    const linkGroup = event.target.closest('.world-link');
    if (linkGroup && worldLinks.contains(linkGroup)) {
      event.preventDefault();
      followWorldLink(event.target, linkGroup);
      return;
    }
    if (event.target.hasAttribute('data-focus') && event.target.tagName !== 'BUTTON' && event.target.tagName !== 'A') {
      event.preventDefault();
      const targetId = event.target.getAttribute('data-focus');
      if (targetId) focus(targetId, true);
      else overview(true, true);
      const selectKey = event.target.getAttribute('data-select');
      if (selectKey !== null) {
        const sourceNode = event.target.closest('.composition');
        const sourceId = sourceNode ? sourceNode.id.slice(8) : null;
        emitBus('select', { key: selectKey || null, targetId: targetId || null, sourceId }, sourceId);
      }
      return;
    }
    if (event.target.hasAttribute('data-select') && event.target.tagName !== 'BUTTON' && event.target.tagName !== 'A') {
      event.preventDefault();
      const selectKey = event.target.getAttribute('data-select');
      const sourceNode = event.target.closest('.composition');
      const sourceId = sourceNode ? sourceNode.id.slice(8) : null;
      emitBus('select', { key: selectKey || null, targetId: null, sourceId }, sourceId);
      return;
    }
  }
  if (event.key === 'Escape' && activeChoices) {
    clearChoices();
    event.preventDefault();
    return;
  }
  if (activeChoices && !event.ctrlKey && !event.metaKey && !event.altKey && !isInteractive(event.target) && /^[1-8]$/.test(event.key)) {
    const choice = activeChoices.choices[Number(event.key) - 1];
    if (choice) {
      event.preventDefault();
      chooseBranch(choice.id);
      return;
    }
  }
  if (!event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && !isTextInput(event.target)) {
    if (event.key === '[' && beats.length && beatIndex > 0) {
      goToBeat(beatIndex - 1, { keepPlaying: playing });
      event.preventDefault();
      return;
    }
    if (event.key === ']' && beats.length && beatIndex < beats.length - 1) {
      goToBeat(beatIndex < 0 ? 0 : beatIndex + 1, { keepPlaying: playing });
      event.preventDefault();
      return;
    }
  }
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isInteractive(event.target)) return;
  if (event.code === 'Space') { space = true; event.preventDefault(); }
  if (event.target !== viewport && event.target !== document.body && event.target !== document.documentElement) return;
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
  stopBusyAnimation();
  stopSpeech();
  stream?.close();
  for (const entry of mounted.values()) entry.dispose();
});

byId('overview').onclick = () => overview();
byId('jump').onchange = event => {
  const value = event.target.value;
  if (value.startsWith('beat:')) {
    const idx = Number(value.slice(5));
    if (Number.isInteger(idx)) goToBeat(idx);
  } else if (value) {
    focus(value, true);
  } else {
    overview();
  }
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
if (byId('orbital-rings')) {
  byId('orbital-rings').onclick = () => {
    orbitalRings = !orbitalRings;
    syncOrbitalRingsButton();
    redraw();
  };
  syncOrbitalRingsButton();
}
const menu = byId('menu');
const closeMenu = () => { menu.open = false; };
const quickJump = byId('quick-jump');
const quickJumpInput = byId('quick-jump-input');
const quickJumpList = byId('quick-jump-list');
let quickJumpEntries = [];
let quickJumpActive = 0;

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return true;
  return Boolean(target.isContentEditable);
}

function buildQuickJumpEntries(query) {
  const q = String(query ?? '').trim().toLowerCase();
  const entries = [];
  if (!q || 'overview'.includes(q) || 'all panels'.includes(q)) {
    entries.push({ kind: 'Overview', label: 'Overview (fit all panels)', search: 'overview all panels', run: () => overview() });
  }
  for (const item of items.values()) {
    if (item.opacity <= 0) continue;
    const hay = `${item.title} ${item.id}`.toLowerCase();
    if (q && !hay.includes(q)) continue;
    entries.push({
      kind: 'Panel',
      label: item.title || item.id,
      id: item.id,
      run: () => focus(item.id, true),
    });
  }
  beats.forEach((beat, idx) => {
    const targetTitle = beat.id ? (items.get(beat.id)?.title ?? beat.id) : 'Overview';
    const label = `Beat ${idx + 1}: ${beat.caption || targetTitle}`;
    const hay = `${label} ${targetTitle} ${beat.id ?? ''}`.toLowerCase();
    if (q && !hay.includes(q)) return;
    entries.push({
      kind: 'Beat',
      label,
      beatIndex: idx,
      run: () => goToBeat(idx),
    });
  });
  return entries;
}

function renderQuickJump() {
  if (!quickJumpList || !quickJumpInput) return;
  quickJumpEntries = buildQuickJumpEntries(quickJumpInput.value);
  quickJumpActive = Math.min(quickJumpActive, Math.max(0, quickJumpEntries.length - 1));
  quickJumpList.replaceChildren();
  if (!quickJumpEntries.length) {
    const emptyRow = document.createElement('li');
    emptyRow.className = 'qj-empty';
    emptyRow.textContent = 'No matching panels or Story Beats.';
    quickJumpList.append(emptyRow);
    return;
  }
  quickJumpEntries.forEach((entry, idx) => {
    const li = document.createElement('li');
    li.className = 'qj-item';
    li.role = 'option';
    li.id = `qj-opt-${idx}`;
    li.setAttribute('aria-selected', String(idx === quickJumpActive));
    const titleSpan = document.createElement('span');
    titleSpan.className = 'qj-title';
    titleSpan.textContent = entry.label;
    const kindSpan = document.createElement('span');
    kindSpan.className = 'qj-kind';
    kindSpan.textContent = entry.kind;
    li.append(titleSpan, kindSpan);
    li.addEventListener('pointerenter', () => {
      if (quickJumpActive === idx) return;
      quickJumpActive = idx;
      syncQuickJumpSelection();
    });
    li.addEventListener('click', () => {
      closeQuickJump({ restoreFocus: false });
      entry.run();
    });
    quickJumpList.append(li);
  });
  syncQuickJumpSelection();
}

function syncQuickJumpSelection() {
  if (!quickJumpList || !quickJumpInput) return;
  const rows = quickJumpList.querySelectorAll('.qj-item');
  rows.forEach((row, idx) => {
    const active = idx === quickJumpActive;
    row.setAttribute('aria-selected', String(active));
    if (active) {
      quickJumpInput.setAttribute('aria-activedescendant', row.id);
      row.scrollIntoView({ block: 'nearest' });
    }
  });
}

function openQuickJump() {
  if (!quickJump || !quickJumpInput) return;
  closeMenu();
  quickJump.hidden = false;
  quickJumpInput.value = '';
  quickJumpActive = 0;
  renderQuickJump();
  quickJumpInput.focus();
}

function closeQuickJump({ restoreFocus = true } = {}) {
  if (!quickJump || quickJump.hidden) return;
  quickJump.hidden = true;
  if (restoreFocus) viewport.focus({ preventScroll: true });
}

if (quickJump && quickJumpInput) {
  quickJump.addEventListener('pointerdown', event => {
    if (event.target === quickJump) closeQuickJump();
  });
  quickJumpInput.addEventListener('input', () => {
    quickJumpActive = 0;
    renderQuickJump();
  });
  quickJumpInput.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (quickJumpEntries.length) {
        quickJumpActive = (quickJumpActive + 1) % quickJumpEntries.length;
        syncQuickJumpSelection();
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (quickJumpEntries.length) {
        quickJumpActive = (quickJumpActive - 1 + quickJumpEntries.length) % quickJumpEntries.length;
        syncQuickJumpSelection();
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const targetEntry = quickJumpEntries[quickJumpActive];
      if (targetEntry) {
        closeQuickJump({ restoreFocus: false });
        targetEntry.run();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeQuickJump();
    }
  });
}

window.addEventListener('pointerdown', event => { if (menu.open && !menu.contains(event.target)) closeMenu(); });

window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (quickJump && !quickJump.hidden) closeQuickJump();
    else openQuickJump();
    return;
  }
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditableTarget(event.target)) {
    event.preventDefault();
    openQuickJump();
    return;
  }
  if (event.key !== 'Escape') return;
  if (quickJump && !quickJump.hidden) {
    closeQuickJump();
    return;
  }
  if (menu.open) {
    closeMenu();
    menu.querySelector('summary')?.focus();
    return;
  }
  if (selectingText) { byId('select-text').click(); return; }
  if (!overviewMode && items.size && (event.target === viewport || event.target === document.body || event.target === document.documentElement)) overview();
});
beacon.onclick = () => {
  if (!offscreenTarget) return;
  const id = offscreenTarget;
  clearOffscreenBeacon();
  focus(id, true);
};
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const download = document.createElement('a');
  download.href = url;
  download.download = filename;
  download.style.display = 'none';
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
async function saveExport({ filename, description, mimeType, extension, loadBlob, notify = true }) {
  let handle = null;
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description, accept: { [mimeType]: [extension] } }],
      });
    } catch (error) {
      if (error?.name === 'AbortError') return { saved: false };
    }
  }
  if (handle) {
    let writable;
    try {
      const blob = await loadBlob();
      writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      const savedName = handle.name || filename;
      if (notify) showActivity('Saved ' + savedName, 'notice');
      return { saved: true, method: 'picker', filename: savedName };
    } catch (error) {
      await writable?.abort?.().catch(() => {});
      throw error;
    }
  }
  const blob = await loadBlob();
  downloadBlob(blob, filename);
  if (notify) showActivity('Downloaded ' + filename, 'notice');
  return { saved: true, method: 'download', filename };
}
const exportDialog = byId('export-dialog');
const exportModeSpeech = byId('export-mode-speech');
const exportSpeechHint = byId('export-speech-hint');
const exportCancel = byId('export-cancel');
const exportSubmit = byId('export-submit');

exportCancel.onclick = () => exportDialog.close('cancel');

byId('export-html').onclick = () => {
  closeMenu();
  const hasBeats = beats.length > 0;
  exportModeSpeech.disabled = !hasBeats;
  exportSpeechHint.textContent = hasBeats
    ? 'Instant, 0 tokens. Speaks Story Beats using the viewer\'s built-in browser voice (sounds robotic).'
    : hostCopy().noBeatsSpeechHint;
  exportDialog.querySelector('input[name="narration-mode"][value="silent"]').checked = true;
  exportDialog.showModal();
};

exportSubmit.onclick = async event => {
  event.preventDefault();
  const mode = exportDialog.querySelector('input[name="narration-mode"]:checked')?.value ?? 'silent';
  exportDialog.close('export');
  try {
    const route = mode === 'speech' ? 'export.html?narration=speech' : 'export.html';
    await saveExport({
      filename: 'contextarium-explainer.html',
      description: 'Contextarium playable HTML',
      mimeType: 'text/html',
      extension: '.html',
      loadBlob: async () => {
        const response = await fetch(endpoint(route));
        if (!response.ok) throw new Error('HTML export unavailable');
        return response.blob();
      },
    });
  } catch (error) { showActivity(error.message, 'error'); }
};
byId('export').onclick = async () => {
  closeMenu();
  try {
    await saveExport({
      filename: 'contextarium-workspace.json',
      description: 'Contextarium workspace JSON',
      mimeType: 'application/json',
      extension: '.json',
      loadBlob: async () => {
        if (standaloneDoc) {
          const payload = {
            format: 'contextarium-workspace', version: 1,
            compositions: [...items.values()],
            ...(beats.length ? { beats } : {}),
            ...(links.length ? { links } : {}),
          };
          return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        }
        const response = await fetch(endpoint('export'));
        if (!response.ok) throw new Error('Export unavailable');
        return response.blob();
      },
    });
  } catch (error) { showActivity(error.message, 'error'); }
};
byId('import').onclick = () => { closeMenu(); byId('file').click(); };
if (emptyImportBtn) emptyImportBtn.onclick = () => byId('file').click();
if (loadExampleBtn) {
  loadExampleBtn.onclick = async () => {
    loadExampleBtn.disabled = true;
    try {
      const base = { generation, revision };
      await post('load-example', { base });
    } catch (error) {
      showActivity(error.message, 'error');
    } finally {
      loadExampleBtn.disabled = false;
    }
  };
}
if (byId('clear-canvas') && byId('clear-dialog')) {
  byId('clear-canvas').onclick = () => {
    closeMenu();
    const dialog = byId('clear-dialog');
    dialog.returnValue = 'cancel';
    dialog.addEventListener('close', async () => {
      if (dialog.returnValue !== 'clear') return;
      try {
        const base = { generation, revision };
        await post('import', { document: { format: 'contextarium-workspace', version: 1, compositions: [] }, base });
        showActivity('Canvas cleared', 'notice');
      } catch (error) { showActivity(error.message, 'error'); }
    }, { once: true });
    dialog.showModal();
  };
}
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
function nextPlayBeatIndex() {
  if (beatIndex <= 0 || beatIndex >= beats.length - 1) return 0;
  return beatDetached ? beatIndex : beatIndex + 1;
}
beatPlay.onclick = () => {
  dismissPlayAttract();
  if (playing) return stopPlayback();
  if (!beats.length) return;
  goToBeat(nextPlayBeatIndex(), { keepPlaying: true });
};
beatMute.onclick = () => {
  if (!narrationAudio && !speechNarration) return;
  narrationMuted = !narrationMuted;
  if (narrationAudio) narrationAudio.muted = narrationMuted;
  beatMute.setAttribute('aria-pressed', String(narrationMuted));
  beatMute.setAttribute('aria-label', narrationMuted ? 'Unmute narration' : 'Mute narration');
  beatMute.textContent = narrationMuted ? '🔇' : '🔊';
  if (narrationAudio) {
    if (playing && narrationMuted && !narrationAudio.paused) {
      narrationAudio.pause();
      cancelAnimationFrame(audioSyncFrame);
      audioSyncFrame = 0;
      story.classList.remove('audio-clock');
      if (beats[beatIndex]) scheduleBeatAdvance(beats[beatIndex]);
    } else if (playing && !narrationMuted && narrationAudio.paused) {
      clearTimeout(playTimer);
      playTimer = 0;
      startNarratedPlayback(Math.max(0, beatIndex));
    }
  } else if (speechNarration) {
    if (playing && narrationMuted) {
      stopSpeech();
      if (beats[beatIndex]) scheduleBeatAdvance(beats[beatIndex]);
    } else if (playing && !narrationMuted) {
      clearTimeout(playTimer);
      playTimer = 0;
      startSpeechBeat(Math.max(0, beatIndex));
    }
  }
};
beatPrev.onclick = () => goToBeat(beatIndex - 1, { keepPlaying: playing });
beatNext.onclick = () => goToBeat(beatIndex < 0 ? 0 : beatIndex + 1, { keepPlaying: playing });
beatCurrent.onclick = () => goToBeat(beatIndex >= 0 ? beatIndex : 0, { keepPlaying: playing });
byId('scene').onchange = () => { closeMenu(); post('demo', { action: byId('scene').value }).catch(error => showActivity(error.message, 'error')); };
byId('demo-update').onclick = () => { closeMenu(); post('demo', { action: 'update' }).catch(error => showActivity(error.message, 'error')); };
updateHistory();
