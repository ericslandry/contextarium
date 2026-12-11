export function createLiveTransport(ctx) {
  const { dom, items, pinnedIds, motion, clamp, endpoint } = ctx;

  const scheduleActivityHide = duration => {
    clearTimeout(ctx.activityTimeout);
    if (!ctx.activityPinned) ctx.activityTimeout = setTimeout(() => showActivity('', 'idle'), duration);
  };

  const updateEmptyState = (kind, detail) => {
    const drafting = kind === 'busy' && dom.status.textContent !== 'Connecting' && dom.status.textContent !== 'Reconnecting';
    dom.empty.dataset.state = drafting ? 'drafting' : 'idle';
    dom.emptyTitle.textContent = drafting ? 'Drafting workspace…' : 'Your workspace is empty';
    dom.emptyBody.textContent = drafting
      ? (detail || 'Sketching the first visual from this session.')
      : ctx.actions.hostCopy().emptyBody;
    if (dom.emptyActions) dom.emptyActions.hidden = drafting || Boolean(ctx.standaloneDoc);
    if (dom.loadExampleBtn) dom.loadExampleBtn.hidden = drafting || !ctx.hasExample || Boolean(ctx.standaloneDoc);
  };

  const stopBusyAnimation = () => {
    clearInterval(ctx.busyTick);
    ctx.busyTick = 0;
    cancelAnimationFrame(ctx.busyFrame);
    ctx.busyFrame = 0;
    ctx.busyStarted = 0;
    ctx.ambientPhase = 0;
    dom.viewport.classList.remove('is-busy');
    dom.statusDetail.hidden = true;
    dom.statusDetail.textContent = '';
    dom.statusElapsed.hidden = true;
    dom.statusElapsed.textContent = '';
  };

  const updateBusyElapsed = () => {
    if (!ctx.busyStarted) return;
    const seconds = Math.floor((Date.now() - ctx.busyStarted) / 1000);
    if (seconds >= 1) {
      dom.statusElapsed.textContent = seconds + 's';
      dom.statusElapsed.hidden = false;
    }
  };

  const startBusyAnimation = detail => {
    dom.viewport.classList.add('is-busy');
    if (!ctx.busyStarted) {
      ctx.busyStarted = Date.now();
      dom.statusElapsed.hidden = true;
      dom.statusElapsed.textContent = '';
      clearInterval(ctx.busyTick);
      ctx.busyTick = setInterval(updateBusyElapsed, 1000);
    }
    if (detail) {
      dom.statusDetail.textContent = '· ' + detail;
      dom.statusDetail.hidden = false;
    } else if (!dom.statusDetail.textContent) {
      dom.statusDetail.hidden = true;
    }
    if (!ctx.busyFrame && !motion.matches) {
      let last = performance.now();
      const step = now => {
        if (!ctx.busyStarted || motion.matches) {
          ctx.busyFrame = 0;
          return;
        }
        ctx.ambientPhase += Math.min(0.1, (now - last) / 1000);
        last = now;
        if (!ctx.animation) ctx.actions.redraw();
        ctx.busyFrame = requestAnimationFrame(step);
      };
      ctx.busyFrame = requestAnimationFrame(step);
    }
  };

  const showActivity = (text, kind = 'notice', targetId = null, detail = null) => {
    clearTimeout(ctx.activityTimeout);
    dom.activity.dataset.kind = kind;
    const message = kind === 'idle' ? '' : text;
    if (dom.status.textContent !== message) dom.status.textContent = message;
    updateEmptyState(kind, detail);
    const working = kind === 'busy' && message !== 'Connecting' && message !== 'Reconnecting';
    if (working) startBusyAnimation(detail);
    else if (ctx.busyStarted || dom.viewport.classList.contains('is-busy')) {
      stopBusyAnimation();
      ctx.actions.redraw();
    }
    const item = kind === 'notice' && targetId ? items.get(targetId) : null;
    ctx.activityTarget = item?.opacity > 0 ? item.id : null;
    if (ctx.activityTarget) {
      dom.activityAction.textContent = 'View ' + item.title + ' →';
      dom.activityAction.setAttribute('aria-label', 'Fly to ' + item.title);
      dom.activityAction.hidden = false;
    } else {
      dom.activityAction.hidden = true;
      dom.activityAction.textContent = '';
    }
    if (kind === 'notice' || kind === 'error') {
      scheduleActivityHide(kind === 'error' ? 7500 : ctx.activityTarget || message.length > 36 ? 6000 : 3000);
    }
  };

  const post = async (name, body) => {
    const response = await fetch(endpoint(name), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'The workspace changed. Try again.');
    return result;
  };

  const report = () => {
    if (ctx.standaloneDoc || !ctx.rendererId || ctx.pendingReport) return;
    ctx.pendingReport = setTimeout(() => {
      ctx.pendingReport = 0;
      const { width, height } = dom.viewport.getBoundingClientRect();
      const diagnostics = ctx.actions.collectDiagnostics();
      ctx.lastReportedDiagCount = diagnostics.length;
      post('presentation', {
        ...ctx.camera,
        width,
        height,
        selection: ctx.selected,
        epoch: ctx.epoch,
        follow: ctx.follow,
        diagnostics,
        pinnedIds: [...pinnedIds],
      }).catch(() => {});
    }, 70);
  };

  const connect = () => {
    ctx.stream?.close();
    ctx.stream = new EventSource(endpoint('events'));
    ctx.stream.onmessage = event => {
      const update = JSON.parse(event.data);
      if (update.type === 'status') {
        const invite = update.kind === 'notice' ? ctx.pendingInvitation : null;
        ctx.pendingInvitation = null;
        showActivity(update.text, update.kind, invite, update.detail ?? null);
      }
      if (update.type === 'control') {
        if (update.action === 'focus') {
          if (update.id === null) ctx.actions.overview(false, true);
          else if (items.get(update.id)?.opacity > 0) ctx.actions.focus(update.id, false);
        } else if (update.action === 'play' && ctx.beats.length) {
          const index = Number.isInteger(update.beatIndex)
            ? clamp(update.beatIndex, 0, ctx.beats.length - 1)
            : ctx.actions.nextPlayBeatIndex();
          ctx.actions.goToBeat(index, { keepPlaying: true });
        } else if (update.action === 'pause') {
          ctx.actions.stopPlayback();
        } else if (update.action === 'step' && Number.isInteger(update.beatIndex) &&
            update.beatIndex >= 0 && update.beatIndex < ctx.beats.length) {
          ctx.actions.goToBeat(update.beatIndex);
        } else if (update.action === 'theme') {
          ctx.actions.applyTheme(update.theme);
        }
      }
      if (update.type === 'snapshot') {
        if (update.rendererId) ctx.rendererId = update.rendererId;
        if (update.demo != null) dom.byId('demo').hidden = !update.demo;
        if (!ctx.queryHost && typeof update.host === 'string' && update.host) {
          ctx.activeHost = update.host;
        }
        if (update.hasExample != null) ctx.hasExample = Boolean(update.hasExample);
        ctx.actions.applyHostCopy();
        if (dom.loadExampleBtn) dom.loadExampleBtn.hidden = !ctx.hasExample || Boolean(ctx.standaloneDoc);
        ctx.actions.reconcile(update.snapshot);
        report();
      }
      if (update.type === 'delta') {
        if (update.generation === ctx.generation && update.revision <= ctx.revision) return;
        if (update.generation !== ctx.generation || update.baseRevision !== ctx.revision) return connect();
        for (const id of update.remove) ctx.actions.remove(id, { animate: true });
        for (const item of update.upsert) {
          items.set(item.id, item);
          ctx.actions.applyMount(item, { animate: true });
        }
        ctx.actions.fitOverflowHeights();
        ctx.revision = update.revision;
        const firstContent = ctx.actions.updateCompositionControls();
        if (Array.isArray(update.links)) ctx.links = update.links;
        ctx.actions.select(ctx.selected);
        ctx.actions.renderLinks();
        if (Array.isArray(update.beats)) ctx.actions.setBeats(update.beats, false);
        let autoFollowed = false;
        if (ctx.follow && update.guidance?.rendererId === ctx.rendererId && update.guidance.epoch === ctx.epoch &&
            items.get(update.guidance.id)?.opacity > 0) {
          ctx.actions.focus(update.guidance.id, false);
          autoFollowed = true;
        } else if (firstContent && ctx.follow && ctx.overviewMode) {
          ctx.actions.overview(false, false);
          autoFollowed = true;
        }
        const suggestedId = (update.focusId && items.get(update.focusId)?.opacity > 0) ? update.focusId
          : update.upsert.find(item => item.opacity > 0)?.id ?? null;
        if (autoFollowed || !suggestedId) {
          ctx.pendingInvitation = null;
          if (ctx.activityTarget && !items.get(ctx.activityTarget)?.opacity) showActivity('', 'idle');
          if (autoFollowed) ctx.actions.clearOffscreenBeacon();
        } else {
          ctx.offscreenTarget = suggestedId;
          ctx.actions.redraw();
          if (dom.activity.dataset.kind === 'busy') ctx.pendingInvitation = suggestedId;
          else showActivity('Workspace updated', 'notice', suggestedId);
        }
        requestAnimationFrame(() => {
          if (ctx.actions.fitOverflowHeights()) ctx.actions.renderLinks();
          if (ctx.actions.collectDiagnostics().length > 0 || ctx.lastReportedDiagCount > 0) report();
        });
      }
    };
    ctx.stream.onerror = () => showActivity('Reconnecting', 'busy');
  };

  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const download = document.createElement('a');
    download.href = url;
    download.download = filename;
    download.style.display = 'none';
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const saveExport = async ({ filename, description, mimeType, extension, loadBlob, notify = true }) => {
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
  };

  const bindUiActions = () => {
    dom.exportCancel.onclick = () => dom.exportDialog.close('cancel');
    dom.byId('export-html').onclick = () => {
      ctx.closeMenu();
      const hasBeats = ctx.beats.length > 0;
      dom.exportModeSpeech.disabled = !hasBeats;
      dom.exportSpeechHint.textContent = hasBeats
        ? "Instant, 0 tokens. Speaks Story Beats using the viewer's built-in browser voice (sounds robotic)."
        : ctx.actions.hostCopy().noBeatsSpeechHint;
      /** @type {HTMLInputElement} */ (dom.exportDialog.querySelector('input[name="narration-mode"][value="silent"]')).checked = true;
      dom.exportDialog.showModal();
    };
    dom.exportSubmit.onclick = async event => {
      event.preventDefault();
      const mode = /** @type {HTMLInputElement | null} */ (dom.exportDialog.querySelector('input[name="narration-mode"]:checked'))?.value ?? 'silent';
      dom.exportDialog.close('export');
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
    dom.byId('export').onclick = async () => {
      ctx.closeMenu();
      try {
        await saveExport({
          filename: 'contextarium-workspace.json',
          description: 'Contextarium workspace JSON',
          mimeType: 'application/json',
          extension: '.json',
          loadBlob: async () => {
            if (ctx.standaloneDoc) {
              const payload = {
                format: 'contextarium-workspace', version: 1,
                compositions: [...items.values()],
                ...(ctx.beats.length ? { beats: ctx.beats } : {}),
                ...(ctx.links.length ? { links: ctx.links } : {}),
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
    dom.byId('import').onclick = () => { ctx.closeMenu(); dom.byId('file').click(); };
    if (dom.emptyImportBtn) dom.emptyImportBtn.onclick = () => dom.byId('file').click();
    if (dom.loadExampleBtn) {
      dom.loadExampleBtn.onclick = async () => {
        dom.loadExampleBtn.disabled = true;
        try {
          const base = { generation: ctx.generation, revision: ctx.revision };
          await post('load-example', { base });
        } catch (error) {
          showActivity(error.message, 'error');
        } finally {
          dom.loadExampleBtn.disabled = false;
        }
      };
    }
    if (dom.byId('clear-canvas') && dom.byId('clear-dialog')) {
      dom.byId('clear-canvas').onclick = () => {
        ctx.closeMenu();
        const dialog = dom.byId('clear-dialog');
        dialog.returnValue = 'cancel';
        dialog.addEventListener('close', async () => {
          if (dialog.returnValue !== 'clear') return;
          try {
            const base = { generation: ctx.generation, revision: ctx.revision };
            await post('import', { document: { format: 'contextarium-workspace', version: 1, compositions: [] }, base });
            showActivity('Canvas cleared', 'notice');
          } catch (error) { showActivity(error.message, 'error'); }
        }, { once: true });
        dialog.showModal();
      };
    }
    dom.byId('file').onchange = () => {
      const file = dom.byId('file').files[0];
      dom.byId('file').value = '';
      if (!file) return;
      const dialog = dom.byId('trust');
      dialog.returnValue = 'cancel';
      dialog.addEventListener('close', async () => {
        if (dialog.returnValue !== 'open') return;
        try {
          if (file.size > 8_000_000) throw new Error('Workspace file is too large');
          const base = { generation: ctx.generation, revision: ctx.revision };
          await post('import', { document: JSON.parse(await file.text()), base });
        } catch (error) { showActivity(error.message, 'error'); }
      }, { once: true });
      dialog.showModal();
    };
    dom.activityAction.onclick = () => {
      if (!ctx.activityTarget) return;
      const id = ctx.activityTarget;
      ctx.activityPinned = false;
      showActivity('', 'idle');
      ctx.actions.focus(id, true);
    };
    const pinActivity = () => {
      ctx.activityPinned = true;
      clearTimeout(ctx.activityTimeout);
    };
    const unpinActivity = () => {
      if (dom.activity.matches(':hover') || dom.activity.contains(document.activeElement)) return;
      ctx.activityPinned = false;
      if (dom.activity.dataset.kind === 'notice' || dom.activity.dataset.kind === 'error') scheduleActivityHide(2500);
    };
    dom.activity.addEventListener('mouseenter', pinActivity);
    dom.activity.addEventListener('focusin', pinActivity);
    dom.activity.addEventListener('mouseleave', unpinActivity);
    dom.activity.addEventListener('focusout', unpinActivity);
    dom.byId('scene').onchange = () => {
      ctx.closeMenu();
      post('demo', { action: dom.byId('scene').value }).catch(error => showActivity(error.message, 'error'));
    };
    dom.byId('demo-update').onclick = () => {
      ctx.closeMenu();
      post('demo', { action: 'update' }).catch(error => showActivity(error.message, 'error'));
    };
  };

  Object.assign(ctx.actions, {
    stopBusyAnimation,
    showActivity,
    post,
    report,
    connect,
    bindUiActions,
  });
}
