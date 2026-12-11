const svg = root.querySelector('[data-graph-svg]');
const edgeLayer = root.querySelector('[data-edge-layer]');
const nodeLayer = root.querySelector('[data-node-layer]');
const inspector = root.querySelector('[data-inspector]');
const ns = 'http://www.w3.org/2000/svg';
const nodeMap = new Map(data.nodes.map(n => [n.id, n]));
const nodeEls = new Map();
const edgeEls = [];
let activeType = null;
let selectedId = lifecycle.selection?.key ?? null;
let dragNode = null;

const el = (tag, attrs = {}) => {
  const node = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

const shapeEl = (shape, r) => {
  if (shape === 'diamond') return el('polygon', { points: `0,${-r} ${r},0 0,${r} ${-r},0` });
  if (shape === 'hexagon') {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
    return el('polygon', { points: pts });
  }
  if (shape === 'octagon') {
    const pts = Array.from({ length: 8 }, (_, i) => {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
    return el('polygon', { points: pts });
  }
  if (shape === 'triangle') return el('polygon', { points: `0,${-r} ${r},${r * 0.8} ${-r},${r * 0.8}` });
  if (shape === 'rounded-rect') return el('rect', { x: -r * 1.1, y: -r * 0.8, width: r * 2.2, height: r * 1.6, rx: 4 });
  return el('circle', { r });
};

for (const edge of data.edges) {
  const a = nodeMap.get(edge.from);
  const b = nodeMap.get(edge.to);
  if (!a || !b) continue;
  const line = el('line', {
    x1: a.x, y1: a.y, x2: b.x, y2: b.y,
    stroke: edge.color, 'stroke-width': 1.5, 'stroke-opacity': 0.45,
    ...(edge.style === 'dashed' ? { 'stroke-dasharray': '5 4' } : {}),
  });
  edgeLayer.append(line);
  edgeEls.push({ edge, line });
}

const syncEdges = () => {
  for (const { edge, line } of edgeEls) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
    line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
  }
};

const renderInspector = id => {
  const n = nodeMap.get(id);
  inspector.replaceChildren();
  if (!n) {
    const hint = document.createElement('span');
    hint.textContent = 'Click any node to highlight across panels · Drag nodes to arrange · Double-click to inspect panel';
    inspector.append(hint);
    return;
  }
  const titleSpan = document.createElement('span');
  titleSpan.className = 'ins-title';
  const typeEl = document.createElement('strong');
  typeEl.style.color = n.color;
  typeEl.textContent = n.type;
  titleSpan.append(typeEl, document.createTextNode(' · ' + n.title));
  inspector.append(titleSpan);
  if (n.summary) {
    const sumEl = document.createElement('span');
    sumEl.className = 'ins-sum';
    sumEl.textContent = n.summary;
    inspector.append(sumEl);
  }
  if (n.panelId) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ct-pill jump-btn';
    btn.setAttribute('data-jump-panel', '');
    btn.textContent = 'Open ' + n.type + ' panel →';
    btn.addEventListener('click', () => lifecycle.focus(n.panelId, { select: n.id }), { signal: lifecycle.signal });
    inspector.append(btn);
  }
};

const applyHighlight = () => {
  const connected = new Set();
  if (selectedId) {
    connected.add(selectedId);
    for (const { edge } of edgeEls) {
      if (edge.from === selectedId) connected.add(edge.to);
      if (edge.to === selectedId) connected.add(edge.from);
    }
  }
  for (const [id, g] of nodeEls) {
    const n = nodeMap.get(id);
    const dimType = activeType && n.type !== activeType;
    const dimSel = selectedId && !connected.has(id);
    g.dataset.selected = String(id === selectedId);
    g.style.opacity = dimType || dimSel ? '0.2' : '1';
  }
  for (const { edge, line } of edgeEls) {
    const hot = selectedId && (edge.from === selectedId || edge.to === selectedId);
    const dim = (activeType && nodeMap.get(edge.from)?.type !== activeType && nodeMap.get(edge.to)?.type !== activeType) || (selectedId && !hot);
    line.setAttribute('stroke-opacity', hot ? '0.95' : dim ? '0.08' : '0.45');
    line.setAttribute('stroke-width', hot ? '2.4' : '1.5');
  }
  renderInspector(selectedId);
};

for (const n of data.nodes) {
  const g = el('g', { class: 'gnode', transform: `translate(${n.x},${n.y})`, tabindex: '0', role: 'button', 'aria-label': `${n.type}: ${n.title}` });
  if (n.recency) g.dataset.recency = n.recency;
  const ring = el('circle', { class: 'gnode-ring', r: 19, fill: 'none', stroke: n.color, 'stroke-width': 2 });
  const body = shapeEl(n.shape, 12);
  body.setAttribute('fill', '#101723');
  body.setAttribute('stroke', n.color);
  body.setAttribute('stroke-width', '2.2');
  const label = el('text', { y: 24, 'text-anchor': 'middle', class: 'gnode-label' });
  label.textContent = n.title.length > 20 ? n.title.slice(0, 19) + '…' : n.title;
  g.append(ring, body, label);
  nodeLayer.append(g);
  nodeEls.set(n.id, g);

  g.addEventListener('pointerdown', ev => {
    ev.stopPropagation();
    delete g.dataset.recency;
    dragNode = { node: n, g, moved: false, startX: ev.clientX, startY: ev.clientY, origX: n.x, origY: n.y };
    svg.setPointerCapture(ev.pointerId);
  }, { signal: lifecycle.signal });
  g.addEventListener('dblclick', ev => {
    ev.stopPropagation();
    if (n.panelId) lifecycle.focus(n.panelId, { select: n.id });
  }, { signal: lifecycle.signal });
  g.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      selectedId = selectedId === n.id ? null : n.id;
      lifecycle.select(selectedId, { type: n.type });
      applyHighlight();
    }
  }, { signal: lifecycle.signal });
}

svg.addEventListener('pointermove', ev => {
  if (!dragNode) return;
  const rect = svg.getBoundingClientRect();
  const scaleX = svgW / Math.max(1, rect.width);
  const scaleY = svgH / Math.max(1, rect.height);
  const dx = (ev.clientX - dragNode.startX) * scaleX;
  const dy = (ev.clientY - dragNode.startY) * scaleY;
  if (Math.hypot(dx, dy) > 3) dragNode.moved = true;
  dragNode.node.x = Math.max(24, Math.min(svgW - 24, dragNode.origX + dx));
  dragNode.node.y = Math.max(24, Math.min(svgH - 24, dragNode.origY + dy));
  dragNode.g.setAttribute('transform', `translate(${dragNode.node.x},${dragNode.node.y})`);
  syncEdges();
}, { signal: lifecycle.signal });

svg.addEventListener('pointerup', () => {
  if (!dragNode) return;
  const finished = dragNode;
  dragNode = null;
  if (!finished.moved) {
    selectedId = selectedId === finished.node.id ? null : finished.node.id;
    lifecycle.select(selectedId, { type: finished.node.type });
    applyHighlight();
  }
}, { signal: lifecycle.signal });

for (const chip of root.querySelectorAll('[data-filter-type]')) {
  chip.addEventListener('click', () => {
    const t = chip.dataset.filterType;
    activeType = activeType === t ? null : t;
    for (const c of root.querySelectorAll('[data-filter-type]')) {
      c.setAttribute('aria-pressed', String(c.dataset.filterType === activeType));
    }
    applyHighlight();
  }, { signal: lifecycle.signal });
}

const clearBtn = root.querySelector('[data-clear-diff]');
if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    for (const g of nodeEls.values()) delete g.dataset.recency;
    root.querySelector('[data-diff-strip]')?.remove();
    lifecycle.emit('clear-recency', {});
  }, { signal: lifecycle.signal });
}

lifecycle.on('select', payload => {
  selectedId = payload?.key ?? null;
  applyHighlight();
});
lifecycle.on('clear-recency', () => {
  for (const g of nodeEls.values()) delete g.dataset.recency;
  root.querySelector('[data-diff-strip]')?.remove();
});
applyHighlight();
