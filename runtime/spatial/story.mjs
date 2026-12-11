export function createStoryController(ctx) {
  const { dom, items, mounted, motion, clamp, worldLinks, narrationConfig, narrationAudio, speechNarration } = ctx;

  const dismissPlayAttract = () => {
    if (ctx.playAttractDismissed) return;
    ctx.playAttractDismissed = true;
    delete dom.beatPlay.dataset.attract;
    delete dom.story.dataset.attract;
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
      window.removeEventListener(type, dismissPlayAttract, true);
    }
  };

  if (ctx.standaloneDoc && (narrationAudio || speechNarration)) {
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
      window.addEventListener(type, dismissPlayAttract, { capture: true, passive: true, once: true });
    }
  }

  const panelNarrationSlot = panelId => {
    if (!panelId || !narrationConfig) return null;
    const direct = narrationConfig.panels?.[panelId];
    if (direct && Number.isFinite(direct.start) && Number.isFinite(direct.end) && direct.end > direct.start) return direct;
    const beatIdx = ctx.beats.findIndex(b => b.id === panelId);
    if (beatIdx >= 0) {
      const slot = narrationConfig.beats?.[beatIdx];
      if (slot && Number.isFinite(slot.start) && Number.isFinite(slot.end) && slot.end > slot.start) return slot;
    }
    return null;
  };

  const panelNarrationText = panelId => {
    if (!panelId) return '';
    const item = items.get(panelId);
    if (item?.narration) return item.narration.trim();
    const beat = ctx.beats.find(b => b.id === panelId);
    return (beat?.narration || beat?.caption || '').trim();
  };

  const panelHasNarration = panelId => {
    if (!panelId) return false;
    if (narrationAudio && panelNarrationSlot(panelId)) return true;
    if (speechNarration && panelNarrationText(panelId)) return true;
    return false;
  };

  const explicitChoicesFor = (index, panelId) => {
    const beatChoices = index >= 0 && ctx.beats[index]?.choices?.length ? ctx.beats[index].choices : null;
    const targetId = panelId ?? (index >= 0 ? ctx.beats[index]?.id ?? null : null);
    const panelChoices = targetId && items.get(targetId)?.choices?.length ? items.get(targetId).choices : null;
    const raw = beatChoices || panelChoices;
    if (!raw?.length) return null;
    const valid = raw.filter(choice => choice && (choice.id === null || items.has(choice.id)));
    return valid.length ? valid : null;
  };

  const clearChoiceHighlights = () => {
    for (const entry of mounted.values()) {
      delete entry.node.dataset.choiceTarget;
      for (const el of entry.root.querySelectorAll('[data-choice-option]')) {
        delete el.dataset.choiceOption;
      }
    }
    for (const group of worldLinks.querySelectorAll('.world-link[data-choice-link]')) {
      delete group.dataset.choiceLink;
    }
  };

  const clearChoices = () => {
    ctx.activeChoices = null;
    clearChoiceHighlights();
    if (dom.storyChoices) {
      dom.storyChoices.hidden = true;
      dom.storyChoices.replaceChildren();
    }
  };

  const applyChoiceHighlights = () => {
    clearChoiceHighlights();
    if (!ctx.activeChoices) return;
    const { sourceId, choices } = ctx.activeChoices;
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
  };

  const presentChoices = (choices, sourceId = null) => {
    if (!choices?.length) return;
    dismissPlayAttract();
    ctx.activeChoices = { sourceId, choices };
    if (dom.storyChoices) {
      dom.storyChoices.replaceChildren();
      const heading = document.createElement('span');
      heading.className = 'story-choices-label';
      heading.textContent = 'Choose next';
      dom.storyChoices.append(heading);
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
        dom.storyChoices.append(btn);
      });
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'story-choices-close';
      closeBtn.setAttribute('aria-label', 'Dismiss choices');
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', () => clearChoices());
      dom.storyChoices.append(closeBtn);
      dom.storyChoices.hidden = false;
    }
    applyChoiceHighlights();
  };

  const syncPanelNarratingBadge = () => {
    const narratingId = ctx.playing
      ? (ctx.activePanelPlayback?.panelId ?? (ctx.beatIndex >= 0 ? ctx.beats[ctx.beatIndex]?.id ?? null : null))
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
  };

  const stopSpeech = () => {
    ctx.speechToken++;
    clearInterval(ctx.speechKeepAlive);
    ctx.speechKeepAlive = 0;
    ctx.activeUtterance = null;
    if (speechNarration) window.speechSynthesis.cancel();
  };

  const clearSubSteps = () => {
    for (const timer of ctx.subStepTimers) clearTimeout(timer);
    ctx.subStepTimers = [];
  };

  const stopPlayback = ({ keepChoices = false } = {}) => {
    clearTimeout(ctx.playTimer);
    ctx.playTimer = 0;
    clearSubSteps();
    cancelAnimationFrame(ctx.audioSyncFrame);
    ctx.audioSyncFrame = 0;
    stopSpeech();
    if (narrationAudio && !narrationAudio.paused) narrationAudio.pause();
    ctx.playing = false;
    ctx.activePanelPlayback = null;
    if (!keepChoices) clearChoices();
    dom.story.classList.remove('playing', 'audio-clock');
    dom.story.style.removeProperty('--beat-dwell');
    dom.story.style.removeProperty('--beat-progress');
    dom.beatPlay.setAttribute('aria-pressed', 'false');
    dom.beatPlay.setAttribute('aria-label', 'Play walkthrough');
    dom.beatPlay.textContent = '▶';
    syncPanelNarratingBadge();
  };

  const finishSegmentOrAdvance = (nextChoices, sourceId, canAdvanceLinear) => {
    if (nextChoices?.length) {
      stopPlayback({ keepChoices: true });
      presentChoices(nextChoices, sourceId);
      return;
    }
    if (canAdvanceLinear && ctx.beatIndex < ctx.beats.length - 1) {
      goToBeat(ctx.beatIndex + 1, { keepPlaying: true });
    } else {
      stopPlayback();
    }
  };

  const beatDurationMs = (index, beat) => {
    const timed = narrationConfig?.beats?.[index];
    if (timed && Number.isFinite(timed.start) && Number.isFinite(timed.end) && timed.end > timed.start) {
      return Math.max(800, Math.round((timed.end - timed.start) * 1000));
    }
    return motion.matches ? 2800 : Math.min(6000, Math.max(3600, 2400 + beat.caption.length * 32));
  };

  const applyBeatStep = beat => {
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
  };

  const autoSubStepsForBeat = (_index, beat) => {
    if (!beat?.id || beat.step != null) return null;
    if (ctx.beats.some(other => other?.id === beat.id && other?.step != null)) return null;
    const entry = mounted.get(beat.id);
    const stepper = (entry?.steppers ?? []).find(s => s.steps.length >= 2);
    if (!stepper) return null;
    return { stepper, steps: stepper.steps.slice(0, 8) };
  };

  const scheduleBeatAdvance = beat => {
    if (!ctx.playing) return;
    clearSubSteps();
    const scheduledBeatIndex = ctx.beatIndex;
    const baseDwell = beatDurationMs(ctx.beatIndex, beat);
    const sub = autoSubStepsForBeat(ctx.beatIndex, beat);
    let dwell = baseDwell;
    if (sub) {
      sub.stepper.set(sub.steps[0], { broadcast: true });
      const perStepMin = motion.matches ? 1200 : 1900;
      dwell = Math.max(baseDwell, sub.steps.length * perStepMin);
      const interval = Math.round(dwell / sub.steps.length);
      for (let i = 1; i < sub.steps.length; i++) {
        const nextStep = sub.steps[i];
        ctx.subStepTimers.push(setTimeout(() => {
          if (!ctx.playing || ctx.beatIndex !== scheduledBeatIndex) return;
          sub.stepper.set(nextStep, { broadcast: true });
        }, interval * i));
      }
    }
    dom.story.classList.remove('audio-clock');
    dom.story.style.setProperty('--beat-dwell', dwell + 'ms');
    dom.story.classList.remove('playing');
    void dom.story.offsetWidth;
    dom.story.classList.add('playing');
    clearTimeout(ctx.playTimer);
    ctx.playTimer = setTimeout(() => {
      ctx.playTimer = 0;
      clearSubSteps();
      if (!ctx.playing) return;
      const choices = explicitChoicesFor(ctx.beatIndex, beat?.id ?? null);
      finishSegmentOrAdvance(choices, beat?.id ?? null, true);
    }, dwell);
  };

  const updateStory = () => {
    const visible = ctx.beats.length > 0;
    dom.story.hidden = !visible;
    dom.beatControls.hidden = !visible;
    dom.viewport.classList.toggle('has-story', visible);
    ctx.storyInset = visible ? Math.min((dom.story.offsetHeight || 42) + 22, dom.viewport.clientHeight / 3) : 0;
    if (!visible) {
      stopPlayback();
      return;
    }
    const active = ctx.beatIndex >= 0 && ctx.beatIndex < ctx.beats.length ? ctx.beatIndex : 0;
    dom.beatIndexLabel.textContent = ctx.beatIndex >= 0 ? (ctx.beatIndex + 1) + ' / ' + ctx.beats.length : 'Tour · ' + ctx.beats.length;
    dom.beatCaption.textContent = ctx.beats[active].caption;
    dom.story.dataset.detached = String(ctx.beatDetached || ctx.beatIndex < 0);
    dom.beatPlay.disabled = ctx.beats.length < 2 && !autoSubStepsForBeat(0, ctx.beats[0]);
    const attract = Boolean(ctx.standaloneDoc && (narrationAudio || speechNarration) && !ctx.playAttractDismissed && !ctx.playing && ctx.beats.length >= 2);
    if (attract) {
      dom.beatPlay.dataset.attract = 'true';
      dom.story.dataset.attract = 'true';
    } else {
      delete dom.beatPlay.dataset.attract;
      delete dom.story.dataset.attract;
    }
    dom.beatPrev.disabled = ctx.beatIndex <= 0;
    dom.beatNext.disabled = ctx.beatIndex >= ctx.beats.length - 1;
  };

  const syncAudioClock = () => {
    if (!ctx.playing || !narrationAudio || narrationAudio.paused) {
      ctx.audioSyncFrame = 0;
      return;
    }
    const t = narrationAudio.currentTime;
    if (ctx.activePanelPlayback) {
      const { panelId, slot } = ctx.activePanelPlayback;
      if (slot && slot.end > slot.start) {
        dom.story.style.setProperty('--beat-progress', String(clamp((t - slot.start) / (slot.end - slot.start), 0, 1)));
        if (t >= slot.end - 0.04) {
          const choices = explicitChoicesFor(-1, panelId);
          finishSegmentOrAdvance(choices, panelId, false);
          return;
        }
      }
      ctx.audioSyncFrame = requestAnimationFrame(syncAudioClock);
      return;
    }
    const timedBeats = narrationConfig.beats || [];
    const currentSlot = timedBeats[ctx.beatIndex];
    const currentBeat = ctx.beats[ctx.beatIndex];
    const currentChoices = explicitChoicesFor(ctx.beatIndex, currentBeat?.id ?? null);
    if (currentSlot && currentChoices && t >= currentSlot.end - 0.04) {
      finishSegmentOrAdvance(currentChoices, currentBeat?.id ?? null, false);
      return;
    }
    let active = 0;
    for (let i = 0; i < timedBeats.length && i < ctx.beats.length; i++) {
      if (t >= timedBeats[i].start - 0.05) active = i;
    }
    if (active !== ctx.beatIndex) {
      const targetBeat = ctx.beats[active];
      ctx.beatIndex = active;
      if (targetBeat.id === null) ctx.actions.overview?.(false, true);
      else ctx.actions.focus?.(targetBeat.id, false, null, targetBeat);
      ctx.actions.applyBeatReveal?.(targetBeat);
      applyBeatStep(targetBeat);
      ctx.beatDetached = false;
      updateStory();
      syncPanelNarratingBadge();
    }
    const slot = timedBeats[active];
    if (slot && slot.end > slot.start) {
      dom.story.style.setProperty('--beat-progress', String(clamp((t - slot.start) / (slot.end - slot.start), 0, 1)));
      if (active === ctx.beats.length - 1 && t >= slot.end - 0.04) {
        const endChoices = explicitChoicesFor(active, ctx.beats[active]?.id ?? null);
        finishSegmentOrAdvance(endChoices, ctx.beats[active]?.id ?? null, false);
        return;
      }
    }
    ctx.audioSyncFrame = requestAnimationFrame(syncAudioClock);
  };

  const playPanel = panelId => {
    if (!panelId || !items.has(panelId)) return;
    dismissPlayAttract();
    clearChoices();
    stopPlayback();
    ctx.actions.focus?.(panelId, true);
    const slot = narrationAudio && !ctx.narrationMuted ? panelNarrationSlot(panelId) : null;
    if (slot) {
      ctx.activePanelPlayback = { panelId, slot };
      ctx.playing = true;
      dom.beatPlay.setAttribute('aria-pressed', 'true');
      dom.beatPlay.setAttribute('aria-label', 'Pause narration');
      dom.beatPlay.textContent = '❚❚';
      dom.story.classList.add('playing', 'audio-clock');
      dom.story.style.setProperty('--beat-progress', '0');
      syncPanelNarratingBadge();
      narrationAudio.muted = false;
      narrationAudio.currentTime = Math.max(0, slot.start);
      const promise = narrationAudio.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          if (!ctx.playing) return;
          const choices = explicitChoicesFor(-1, panelId);
          finishSegmentOrAdvance(choices, panelId, false);
        });
      }
      cancelAnimationFrame(ctx.audioSyncFrame);
      ctx.audioSyncFrame = requestAnimationFrame(syncAudioClock);
      return;
    }
    const spoken = panelNarrationText(panelId);
    if (speechNarration && !ctx.narrationMuted && spoken) {
      ctx.activePanelPlayback = { panelId, slot: null };
      const token = ++ctx.speechToken;
      ctx.playing = true;
      dom.beatPlay.setAttribute('aria-pressed', 'true');
      dom.beatPlay.setAttribute('aria-label', 'Pause narration');
      dom.beatPlay.textContent = '❚❚';
      syncPanelNarratingBadge();
      const utterance = new SpeechSynthesisUtterance(spoken);
      ctx.activeUtterance = utterance;
      let finished = false;
      const finish = () => {
        if (finished || token !== ctx.speechToken || !ctx.playing) return;
        finished = true;
        if (ctx.activeUtterance === utterance) ctx.activeUtterance = null;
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
  };

  const startNarratedPlayback = startIndex => {
    if (!narrationAudio || ctx.narrationMuted) return false;
    const slot = narrationConfig.beats?.[startIndex];
    const targetBeat = ctx.beats[startIndex];
    if (!slot || !targetBeat) return false;
    clearChoices();
    ctx.activePanelPlayback = null;
    ctx.beatIndex = startIndex;
    if (targetBeat.id === null) ctx.actions.overview?.(true, true);
    else ctx.actions.focus?.(targetBeat.id, true, null, targetBeat);
    ctx.actions.applyBeatReveal?.(targetBeat);
    applyBeatStep(targetBeat);
    ctx.beatDetached = false;
    ctx.playing = true;
    dom.beatPlay.setAttribute('aria-pressed', 'true');
    dom.beatPlay.setAttribute('aria-label', 'Pause walkthrough');
    dom.beatPlay.textContent = '❚❚';
    dom.story.classList.add('playing', 'audio-clock');
    dom.story.style.setProperty('--beat-progress', '0');
    updateStory();
    syncPanelNarratingBadge();
    narrationAudio.muted = false;
    narrationAudio.currentTime = Math.max(0, slot.start);
    const promise = narrationAudio.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(() => {
        if (!ctx.playing) return;
        dom.story.classList.remove('audio-clock');
        scheduleBeatAdvance(targetBeat);
      });
    }
    cancelAnimationFrame(ctx.audioSyncFrame);
    ctx.audioSyncFrame = requestAnimationFrame(syncAudioClock);
    return true;
  };

  const startSpeechBeat = index => {
    if (!speechNarration || ctx.narrationMuted) return false;
    const beat = ctx.beats[index];
    const panelText = beat?.id ? items.get(beat.id)?.narration : '';
    const spoken = (beat?.narration || panelText || beat?.caption || '').trim();
    if (!beat || !spoken) return false;
    clearChoices();
    ctx.activePanelPlayback = null;
    const wasSpeaking = Boolean(ctx.activeUtterance || window.speechSynthesis.speaking || window.speechSynthesis.pending);
    ctx.beatIndex = index;
    if (beat.id === null) ctx.actions.overview?.(true, true);
    else ctx.actions.focus?.(beat.id, true, null, beat);
    ctx.actions.applyBeatReveal?.(beat);
    applyBeatStep(beat);
    clearTimeout(ctx.playTimer);
    ctx.playTimer = 0;
    stopSpeech();
    const token = ctx.speechToken;
    ctx.beatDetached = false;
    ctx.playing = true;
    dom.beatPlay.setAttribute('aria-pressed', 'true');
    dom.beatPlay.setAttribute('aria-label', 'Pause walkthrough');
    dom.beatPlay.textContent = '❚❚';
    const estMs = Math.max(2500, Math.round(spoken.length * 65));
    dom.story.classList.remove('audio-clock', 'playing');
    dom.story.style.setProperty('--beat-dwell', estMs + 'ms');
    void dom.story.offsetWidth;
    dom.story.classList.add('playing');
    updateStory();
    syncPanelNarratingBadge();
    const utterance = new SpeechSynthesisUtterance(spoken);
    ctx.activeUtterance = utterance;
    let started = false;
    let finished = false;
    const finish = () => {
      if (finished || token !== ctx.speechToken || !ctx.playing) return;
      finished = true;
      clearTimeout(ctx.playTimer);
      ctx.playTimer = 0;
      clearInterval(ctx.speechKeepAlive);
      ctx.speechKeepAlive = 0;
      if (ctx.activeUtterance === utterance) ctx.activeUtterance = null;
      const choices = explicitChoicesFor(ctx.beatIndex, beat?.id ?? null);
      if (choices) {
        finishSegmentOrAdvance(choices, beat?.id ?? null, false);
        return;
      }
      if (ctx.beatIndex < ctx.beats.length - 1) {
        ctx.playTimer = setTimeout(() => {
          ctx.playTimer = 0;
          if (token === ctx.speechToken && ctx.playing) goToBeat(ctx.beatIndex + 1, { keepPlaying: true });
        }, 550);
      } else {
        stopPlayback();
      }
    };
    utterance.onstart = () => {
      if (token !== ctx.speechToken || !ctx.playing) return;
      started = true;
      clearTimeout(ctx.playTimer);
      ctx.playTimer = 0;
      clearInterval(ctx.speechKeepAlive);
      ctx.speechKeepAlive = setInterval(() => {
        if (token !== ctx.speechToken || !ctx.playing) {
          clearInterval(ctx.speechKeepAlive);
          ctx.speechKeepAlive = 0;
          return;
        }
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      }, 5000);
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    const speakNow = () => {
      if (token === ctx.speechToken && ctx.playing) window.speechSynthesis.speak(utterance);
    };
    if (wasSpeaking) setTimeout(speakNow, 40);
    else speakNow();
    ctx.playTimer = setTimeout(() => {
      ctx.playTimer = 0;
      if (!started && !finished && token === ctx.speechToken && ctx.playing && !window.speechSynthesis.speaking) {
        finish();
      }
    }, Math.max(3000, estMs));
    return true;
  };

  function goToBeat(index, { keepPlaying = false } = {}) {
    if (index < 0 || index >= ctx.beats.length) return;
    clearChoices();
    ctx.activePanelPlayback = null;
    if (keepPlaying && narrationAudio && !ctx.narrationMuted) {
      if (startNarratedPlayback(index)) return;
    }
    if (keepPlaying && speechNarration && !ctx.narrationMuted) {
      if (startSpeechBeat(index)) return;
    }
    stopSpeech();
    const beat = ctx.beats[index];
    ctx.beatIndex = index;
    if (narrationAudio && narrationConfig?.beats?.[index]) {
      narrationAudio.currentTime = Math.max(0, narrationConfig.beats[index].start);
    }
    ctx.actions.takeControl?.();
    if (keepPlaying) {
      ctx.playing = true;
      dom.beatPlay.setAttribute('aria-pressed', 'true');
      dom.beatPlay.setAttribute('aria-label', 'Pause walkthrough');
      dom.beatPlay.textContent = '❚❚';
    }
    const onArrive = keepPlaying ? () => { if (ctx.playing) scheduleBeatAdvance(beat); } : null;
    if (beat.id === null) ctx.actions.overview?.(false, true, onArrive);
    else ctx.actions.focus?.(beat.id, false, onArrive, beat);
    ctx.actions.applyBeatReveal?.(beat);
    applyBeatStep(beat);
    ctx.beatDetached = false;
    updateStory();
    syncPanelNarratingBadge();
  }

  function chooseBranch(targetId) {
    clearChoices();
    dismissPlayAttract();
    const findBeat = () => {
      for (let i = Math.max(0, ctx.beatIndex + 1); i < ctx.beats.length; i++) {
        if (ctx.beats[i].id === targetId) return i;
      }
      for (let i = 0; i <= Math.min(ctx.beatIndex, ctx.beats.length - 1); i++) {
        if (ctx.beats[i].id === targetId) return i;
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
    if (targetId === null) ctx.actions.overview?.(true, true);
  }

  const setBeats = (nextBeats, reset = false) => {
    ctx.beats = Array.isArray(nextBeats) ? nextBeats : [];
    if (reset || ctx.beatIndex >= ctx.beats.length) {
      stopPlayback();
      if (ctx.beats.length && ctx.beats[0].id === null && ctx.overviewMode) {
        ctx.beatIndex = 0;
        ctx.beatDetached = false;
      } else {
        ctx.beatIndex = -1;
        ctx.beatDetached = false;
      }
    }
    updateStory();
    ctx.actions.updateCompositionControls?.();
    for (const [id, entry] of mounted) {
      if (entry.narrationBtn) entry.narrationBtn.hidden = !panelHasNarration(id);
    }
  };

  const nextPlayBeatIndex = () => {
    if (ctx.beatIndex <= 0 || ctx.beatIndex >= ctx.beats.length - 1) return 0;
    return ctx.beatDetached ? ctx.beatIndex : ctx.beatIndex + 1;
  };

  const bindStoryControls = () => {
    if (narrationAudio) {
      dom.beatMute.hidden = false;
      narrationAudio.addEventListener('ended', () => { if (ctx.playing) stopPlayback(); });
    } else if (speechNarration) {
      dom.beatMute.hidden = false;
    }

    dom.beatPlay.onclick = () => {
      dismissPlayAttract();
      if (ctx.playing) return stopPlayback();
      if (!ctx.beats.length) return;
      goToBeat(nextPlayBeatIndex(), { keepPlaying: true });
    };

    dom.beatMute.onclick = () => {
      if (!narrationAudio && !speechNarration) return;
      ctx.narrationMuted = !ctx.narrationMuted;
      if (narrationAudio) narrationAudio.muted = ctx.narrationMuted;
      dom.beatMute.setAttribute('aria-pressed', String(ctx.narrationMuted));
      dom.beatMute.setAttribute('aria-label', ctx.narrationMuted ? 'Unmute narration' : 'Mute narration');
      dom.beatMute.textContent = ctx.narrationMuted ? '🔇' : '🔊';
      if (narrationAudio) {
        if (ctx.playing && ctx.narrationMuted && !narrationAudio.paused) {
          narrationAudio.pause();
          cancelAnimationFrame(ctx.audioSyncFrame);
          ctx.audioSyncFrame = 0;
          dom.story.classList.remove('audio-clock');
          if (ctx.beats[ctx.beatIndex]) scheduleBeatAdvance(ctx.beats[ctx.beatIndex]);
        } else if (ctx.playing && !ctx.narrationMuted && narrationAudio.paused) {
          clearTimeout(ctx.playTimer);
          ctx.playTimer = 0;
          startNarratedPlayback(Math.max(0, ctx.beatIndex));
        }
      } else if (speechNarration) {
        if (ctx.playing && ctx.narrationMuted) {
          stopSpeech();
          if (ctx.beats[ctx.beatIndex]) scheduleBeatAdvance(ctx.beats[ctx.beatIndex]);
        } else if (ctx.playing && !ctx.narrationMuted) {
          clearTimeout(ctx.playTimer);
          ctx.playTimer = 0;
          startSpeechBeat(Math.max(0, ctx.beatIndex));
        }
      }
    };

    dom.beatPrev.onclick = () => goToBeat(ctx.beatIndex - 1, { keepPlaying: ctx.playing });
    dom.beatNext.onclick = () => goToBeat(ctx.beatIndex < 0 ? 0 : ctx.beatIndex + 1, { keepPlaying: ctx.playing });
    dom.beatCurrent.onclick = () => goToBeat(ctx.beatIndex >= 0 ? ctx.beatIndex : 0, { keepPlaying: ctx.playing });
  };

  Object.assign(ctx.actions, {
    dismissPlayAttract,
    panelHasNarration,
    clearChoices,
    presentChoices,
    chooseBranch,
    stopSpeech,
    clearSubSteps,
    stopPlayback,
    applyBeatStep,
    updateStory,
    playPanel,
    goToBeat,
    setBeats,
    nextPlayBeatIndex,
    bindStoryControls,
  });
}
