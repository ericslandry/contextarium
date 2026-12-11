const cards = [...root.querySelectorAll('[data-entity-id]')];
const filterInput = root.querySelector('[data-panel-filter]');
const applySel = key => {
  for (const card of cards) {
    const hit = key != null && card.dataset.entityId === key;
    card.dataset.selected = String(hit);
    if (hit) {
      delete card.dataset.recency;
      card.querySelector('.rec-tag')?.remove();
      card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
};
for (const card of cards) {
  card.addEventListener('pointerenter', () => {
    delete card.dataset.recency;
    card.querySelector('.rec-tag')?.remove();
  }, { once: true, signal: lifecycle.signal });
}
for (const btn of root.querySelectorAll('[data-locate]')) {
  btn.addEventListener('click', ev => {
    ev.stopPropagation();
    lifecycle.focus(heroId, { select: btn.dataset.locate });
  }, { signal: lifecycle.signal });
}
if (filterInput) {
  filterInput.addEventListener('input', () => {
    const q = filterInput.value.trim().toLowerCase();
    for (const card of cards) card.hidden = Boolean(q && !card.textContent.toLowerCase().includes(q));
  }, { signal: lifecycle.signal });
}
lifecycle.on('select', payload => applySel(payload?.key ?? null));
lifecycle.on('clear-recency', () => {
  for (const card of cards) {
    delete card.dataset.recency;
    card.querySelector('.rec-tag')?.remove();
  }
});
if (lifecycle.selection?.key) applySel(lifecycle.selection.key);
