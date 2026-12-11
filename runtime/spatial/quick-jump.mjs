export function createQuickJump(ctx) {
  const { dom, items } = ctx;
  let quickJumpEntries = [];
  let quickJumpActive = 0;

  const isEditableTarget = target => {
    if (!(target instanceof Element)) return false;
    if (target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return true;
    return target instanceof HTMLElement && Boolean(target.isContentEditable);
  };

  const buildQuickJumpEntries = query => {
    const q = String(query ?? '').trim().toLowerCase();
    const entries = [];
    if (!q || 'overview'.includes(q) || 'all panels'.includes(q)) {
      entries.push({ kind: 'Overview', label: 'Overview (fit all panels)', search: 'overview all panels', run: () => ctx.actions.overview?.() });
    }
    for (const item of items.values()) {
      if (item.opacity <= 0) continue;
      const hay = `${item.title} ${item.id}`.toLowerCase();
      if (q && !hay.includes(q)) continue;
      entries.push({
        kind: 'Panel',
        label: item.title || item.id,
        id: item.id,
        run: () => ctx.actions.focus?.(item.id, true),
      });
    }
    ctx.beats.forEach((beat, idx) => {
      const targetTitle = beat.id ? (items.get(beat.id)?.title ?? beat.id) : 'Overview';
      const label = `Beat ${idx + 1}: ${beat.caption || targetTitle}`;
      const hay = `${label} ${targetTitle} ${beat.id ?? ''}`.toLowerCase();
      if (q && !hay.includes(q)) return;
      entries.push({
        kind: 'Beat',
        label,
        beatIndex: idx,
        run: () => ctx.actions.goToBeat?.(idx),
      });
    });
    return entries;
  };

  const syncQuickJumpSelection = () => {
    if (!dom.quickJumpList || !dom.quickJumpInput) return;
    const rows = dom.quickJumpList.querySelectorAll('.qj-item');
    rows.forEach((row, idx) => {
      const active = idx === quickJumpActive;
      row.setAttribute('aria-selected', String(active));
      if (active) {
        dom.quickJumpInput.setAttribute('aria-activedescendant', row.id);
        row.scrollIntoView({ block: 'nearest' });
      }
    });
  };

  const renderQuickJump = () => {
    if (!dom.quickJumpList || !dom.quickJumpInput) return;
    quickJumpEntries = buildQuickJumpEntries(dom.quickJumpInput.value);
    quickJumpActive = Math.min(quickJumpActive, Math.max(0, quickJumpEntries.length - 1));
    dom.quickJumpList.replaceChildren();
    if (!quickJumpEntries.length) {
      const emptyRow = document.createElement('li');
      emptyRow.className = 'qj-empty';
      emptyRow.textContent = 'No matching panels or Story Beats.';
      dom.quickJumpList.append(emptyRow);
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
      dom.quickJumpList.append(li);
    });
    syncQuickJumpSelection();
  };

  const openQuickJump = () => {
    if (!dom.quickJump || !dom.quickJumpInput) return;
    ctx.closeMenu();
    dom.quickJump.hidden = false;
    dom.quickJumpInput.value = '';
    quickJumpActive = 0;
    renderQuickJump();
    dom.quickJumpInput.focus();
  };

  const closeQuickJump = ({ restoreFocus = true } = {}) => {
    if (!dom.quickJump || dom.quickJump.hidden) return;
    dom.quickJump.hidden = true;
    if (restoreFocus) dom.viewport.focus({ preventScroll: true });
  };

  const bindQuickJump = () => {
    if (dom.quickJump && dom.quickJumpInput) {
      dom.quickJump.addEventListener('pointerdown', event => {
        if (event.target === dom.quickJump) closeQuickJump();
      });
      dom.quickJumpInput.addEventListener('input', () => {
        quickJumpActive = 0;
        renderQuickJump();
      });
      dom.quickJumpInput.addEventListener('keydown', event => {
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
  };

  Object.assign(ctx.actions, { isEditableTarget, openQuickJump, closeQuickJump, bindQuickJump });
}
