export function createSpatialState({ createBackdrop }) {
  const byId = id => /** @type {any} */ (document.getElementById(id));
  const svgNs = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs = {}) => {
    const el = document.createElementNS(svgNs, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const endpoint = name => new URL(name, location.href);

  const dom = {
    byId,
    viewport: byId('viewport'),
    controls: byId('canvas-controls'),
    world: byId('world'),
    empty: byId('empty'),
    emptyTitle: byId('empty-title'),
    emptyBody: byId('empty-body'),
    emptyActions: byId('empty-actions'),
    loadExampleBtn: byId('load-example'),
    emptyImportBtn: byId('empty-import'),
    exportNarrateNote: byId('export-narrate-note'),
    beacon: byId('offscreen-beacon'),
    beaconArrow: byId('beacon-arrow'),
    beaconLabel: byId('beacon-label'),
    storyChoices: byId('story-choices'),
    story: byId('story'),
    beatControls: byId('beat-controls'),
    beatPlay: byId('beat-play'),
    beatMute: byId('beat-mute'),
    beatPrev: byId('beat-prev'),
    beatNext: byId('beat-next'),
    beatCurrent: byId('beat-current'),
    beatIndexLabel: byId('beat-index'),
    beatCaption: byId('beat-caption'),
    activity: byId('activity'),
    status: byId('status'),
    statusDetail: byId('status-detail'),
    statusElapsed: byId('status-elapsed'),
    activityAction: byId('activity-action'),
    menu: byId('menu'),
    quickJump: byId('quick-jump'),
    quickJumpInput: byId('quick-jump-input'),
    quickJumpList: byId('quick-jump-list'),
    exportDialog: byId('export-dialog'),
    exportModeSpeech: byId('export-mode-speech'),
    exportSpeechHint: byId('export-speech-hint'),
    exportCancel: byId('export-cancel'),
    exportSubmit: byId('export-submit'),
  };

  const standaloneDoc = window.__CONTEXTARIUM_STANDALONE__ ?? null;
  const narrationConfig = window.__CONTEXTARIUM_NARRATION__ ?? null;
  const hasAudioSlots = Boolean(
    (Array.isArray(narrationConfig?.beats) && narrationConfig.beats.length) ||
    (narrationConfig?.panels && Object.keys(narrationConfig.panels).length),
  );
  const narrationAudio = narrationConfig?.src && hasAudioSlots
    ? Object.assign(new Audio(narrationConfig.src), { preload: 'auto' })
    : null;
  const speechNarration = !narrationAudio && narrationConfig?.mode === 'speech' &&
    typeof window.speechSynthesis === 'object' && typeof window.SpeechSynthesisUtterance === 'function';

  return {
    dom,
    motion: matchMedia('(prefers-reduced-motion: reduce)'),
    drawBackdrop: createBackdrop(byId('backdrop')),
    worldLinks: svgEl('svg', { id: 'world-links', 'aria-hidden': 'true' }),
    svgEl,
    clamp,
    endpoint,
    minZoom: 0.002,
    maxZoom: 64,
    items: new Map(),
    mounted: new Map(),
    pinnedIds: new Set(),
    bus: new Map(),
    boundSteppers: new WeakSet(),
    scriptErrors: new Map(),
    cssErrors: new Map(),
    touches: new Map(),
    standaloneDoc,
    narrationConfig,
    narrationAudio,
    speechNarration,
    queryHost: new URLSearchParams(location.search).get('host'),
    activeHost: 'generic',
    hasExample: false,
    rendererId: undefined,
    generation: -1,
    revision: -1,
    selected: null,
    activeSelection: null,
    lastReportedDiagCount: 0,
    follow: true,
    orbitalRings: true,
    epoch: 0,
    overviewMode: true,
    camera: { x: 0, y: 0, zoom: 1 },
    chromeInset: 0,
    storyInset: 0,
    beats: [],
    links: [],
    beatIndex: -1,
    beatDetached: false,
    playing: false,
    playTimer: 0,
    audioSyncFrame: 0,
    narrationMuted: false,
    speechToken: 0,
    activeUtterance: null,
    speechKeepAlive: 0,
    activeChoices: null,
    activePanelPlayback: null,
    playAttractDismissed: false,
    subStepTimers: [],
    history: [],
    historyIndex: -1,
    animation: 0,
    pendingDraw: 0,
    pendingReport: 0,
    wheelHistory: 0,
    activityTimeout: undefined,
    activityTarget: null,
    offscreenTarget: null,
    pendingInvitation: null,
    activityPinned: false,
    busyStarted: 0,
    busyTick: 0,
    busyFrame: 0,
    ambientPhase: 0,
    space: false,
    selectingText: false,
    pendingDrag: undefined,
    drag: undefined,
    pinch: undefined,
    stream: undefined,
    closeMenu: () => { dom.menu.open = false; },
    actions: /** @type {Record<string, any>} */ ({}),
  };
}
