const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

const safeJson = value => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

const fallbackPalette = [
  { color: '#f0b44c', shape: 'hexagon' },
  { color: '#7fb0da', shape: 'circle' },
  { color: '#5ccb8a', shape: 'rounded-rect' },
  { color: '#b486e6', shape: 'diamond' },
  { color: '#d27a45', shape: 'triangle' },
  { color: '#57c7c2', shape: 'octagon' },
  { color: '#e887a8', shape: 'circle' },
  { color: '#a9c964', shape: 'hexagon' },
];

const validShapes = new Set(['circle', 'hexagon', 'diamond', 'rounded-rect', 'triangle', 'octagon']);
const safeColor = value => (typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value.trim()) ? value.trim() : null);

function hashString(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function slugId(prefix, value) {
  const clean = String(value).replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+/, 't-').replace(/-+/g, '-');
  return (prefix + (clean || 'item')).slice(0, 72);
}

function shapePath(shape, cx, cy, r) {
  if (shape === 'diamond') {
    return `<polygon points="${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}"/>`;
  }
  if (shape === 'hexagon') {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
    return `<polygon points="${pts}"/>`;
  }
  if (shape === 'octagon') {
    const pts = Array.from({ length: 8 }, (_, i) => {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
    return `<polygon points="${pts}"/>`;
  }
  if (shape === 'triangle') {
    const h = r * 1.05;
    return `<polygon points="${cx},${(cy - h).toFixed(1)} ${(cx + r * 0.98).toFixed(1)},${(cy + h * 0.78).toFixed(1)} ${(cx - r * 0.98).toFixed(1)},${(cy + h * 0.78).toFixed(1)}"/>`;
  }
  if (shape === 'rounded-rect') {
    const w = r * 1.75;
    const h = r * 1.4;
    return `<rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4"/>`;
  }
  return `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
}

function legendIconSvg(shape, color) {
  return `<svg class="type-glyph" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" style="color:${color};fill:${color}22;stroke:${color};stroke-width:1.8">${shapePath(shape, 10, 10, 7)}</svg>`;
}

function normalizeNode(raw, index, typeSpec) {
  const id = String(raw?.id ?? raw?.key ?? raw?.name ?? 'node-' + index);
  const type = String(raw?.type ?? raw?.label ?? raw?.kind ?? raw?.category ?? 'Entity');
  const props = raw?.properties && typeof raw.properties === 'object' ? raw.properties : raw ?? {};
  const titleField = typeSpec?.titleField;
  const summaryField = typeSpec?.summaryField;
  const badgeField = typeSpec?.badgeField;
  const title = String(
    (titleField && props[titleField]) ?? raw?.title ?? raw?.name ?? raw?.label ?? id,
  ).slice(0, 120);
  const summary = String(
    (summaryField && props[summaryField]) ?? raw?.summary ?? raw?.description ?? '',
  ).replace(/\s+/g, ' ').trim().slice(0, 220);
  const badge = String(
    (badgeField && props[badgeField]) ?? raw?.source ?? raw?.provenance ?? raw?.status ?? raw?.group ?? '',
  ).trim().slice(0, 48);
  return { id, type, title, summary, badge, raw };
}

function normalizeEdge(raw, index) {
  const from = raw?.from ?? raw?.source ?? raw?.start ?? raw?.startNode;
  const to = raw?.to ?? raw?.target ?? raw?.end ?? raw?.endNode;
  if (from == null || to == null) return null;
  const type = String(raw?.type ?? raw?.relation ?? raw?.label ?? 'LINKED');
  const label = String(raw?.label ?? type).slice(0, 48);
  const key = String(raw?.id ?? `${from}->${to}:${type}:${index}`);
  return { key, from: String(from), to: String(to), type, label };
}

export function resolveOntology({ schema = null, ontology = null, nodes = [], edges = [] } = {}) {
  const nodeSpecs = new Map();
  const edgeSpecs = new Map();

  const registerNodeType = (typeName, cfg = {}) => {
    if (!typeName || typeof typeName !== 'string') return;
    const prev = nodeSpecs.get(typeName) ?? {};
    const fallback = fallbackPalette[hashString(typeName) % fallbackPalette.length];
    const color = safeColor(cfg?.color) ?? prev.color ?? fallback.color;
    const shape = validShapes.has(cfg?.shape) ? cfg.shape : (prev.shape ?? fallback.shape);
    nodeSpecs.set(typeName, {
      type: typeName,
      color,
      shape,
      panel: cfg?.panel !== undefined ? Boolean(cfg.panel) : (prev.panel ?? true),
      titleField: cfg?.titleField ?? prev.titleField ?? null,
      summaryField: cfg?.summaryField ?? prev.summaryField ?? null,
      badgeField: cfg?.badgeField ?? prev.badgeField ?? null,
      label: typeof cfg?.label === 'string' && cfg.label.trim() ? cfg.label.trim() : (prev.label ?? typeName),
    });
  };

  const registerEdgeType = (typeName, cfg = {}) => {
    if (!typeName || typeof typeName !== 'string') return;
    const prev = edgeSpecs.get(typeName) ?? {};
    const fallback = fallbackPalette[(hashString('edge:' + typeName) + 1) % fallbackPalette.length];
    edgeSpecs.set(typeName, {
      type: typeName,
      color: safeColor(cfg?.color) ?? prev.color ?? fallback.color,
      style: cfg?.style === 'dashed' || cfg?.style === 'solid' ? cfg.style : (prev.style ?? 'solid'),
      label: typeof cfg?.label === 'string' && cfg.label.trim() ? cfg.label.trim() : (prev.label ?? typeName),
    });
  };

  const schemaNodes = schema?.nodeTypes ?? schema?.entityTypes ?? schema?.types ?? [];
  if (Array.isArray(schemaNodes)) {
    for (const entry of schemaNodes) {
      if (typeof entry === 'string') registerNodeType(entry);
      else if (entry && typeof entry === 'object') registerNodeType(entry.name ?? entry.type ?? entry.id, entry);
    }
  } else if (schemaNodes && typeof schemaNodes === 'object') {
    for (const [k, v] of Object.entries(schemaNodes)) registerNodeType(k, v);
  }

  const schemaEdges = schema?.edgeTypes ?? schema?.relationTypes ?? schema?.relationships ?? [];
  if (Array.isArray(schemaEdges)) {
    for (const entry of schemaEdges) {
      if (typeof entry === 'string') registerEdgeType(entry);
      else if (entry && typeof entry === 'object') registerEdgeType(entry.name ?? entry.type ?? entry.id, entry);
    }
  } else if (schemaEdges && typeof schemaEdges === 'object') {
    for (const [k, v] of Object.entries(schemaEdges)) registerEdgeType(k, v);
  }

  if (ontology?.nodes && typeof ontology.nodes === 'object') {
    for (const [k, v] of Object.entries(ontology.nodes)) registerNodeType(k, v);
  }
  if (ontology?.edges && typeof ontology.edges === 'object') {
    for (const [k, v] of Object.entries(ontology.edges)) registerEdgeType(k, v);
  }

  for (const node of nodes) {
    const typeName = String(node?.type ?? node?.label ?? node?.kind ?? node?.category ?? 'Entity');
    if (!nodeSpecs.has(typeName)) registerNodeType(typeName);
  }
  for (const edge of edges) {
    const typeName = String(edge?.type ?? edge?.relation ?? edge?.label ?? 'LINKED');
    if (!edgeSpecs.has(typeName)) registerEdgeType(typeName);
  }

  return {
    nodes: Object.fromEntries(nodeSpecs),
    edges: Object.fromEntries(edgeSpecs),
  };
}

export function diffGraphData(current, previous = null) {
  const prevNodes = previous?.nodeFingerprints ?? null;
  const prevEdges = previous?.edgeSet ?? null;
  const nodeFingerprints = {};
  const addedNodes = [];
  const changedNodes = [];
  const removedNodes = [];
  for (const node of current.nodes) {
    const fp = JSON.stringify([node.type, node.title, node.summary, node.badge]);
    nodeFingerprints[node.id] = fp;
    if (prevNodes) {
      if (!Object.hasOwn(prevNodes, node.id)) addedNodes.push(node.id);
      else if (prevNodes[node.id] !== fp) changedNodes.push(node.id);
    }
  }
  if (prevNodes) {
    for (const id of Object.keys(prevNodes)) {
      if (!Object.hasOwn(nodeFingerprints, id)) removedNodes.push(id);
    }
  }
  const edgeSet = new Set(current.edges.map(e => `${e.from}->${e.to}:${e.type}`));
  const addedEdges = [];
  const removedEdges = [];
  if (prevEdges) {
    for (const key of edgeSet) if (!prevEdges.has(key)) addedEdges.push(key);
    for (const key of prevEdges) if (!edgeSet.has(key)) removedEdges.push(key);
  }
  return {
    hasDiff: Boolean(prevNodes) && (addedNodes.length + changedNodes.length + removedNodes.length + addedEdges.length + removedEdges.length > 0),
    addedNodes,
    changedNodes,
    removedNodes,
    addedEdges,
    removedEdges,
    nodeFingerprints,
    edgeSet,
  };
}

function layoutGraphNodes(nodes, edges, width, height) {
  const byType = new Map();
  for (const node of nodes) {
    const list = byType.get(node.type) ?? [];
    list.push(node);
    byType.set(node.type, list);
  }
  const types = [...byType.keys()];
  const cx = width / 2;
  const cy = height / 2;
  const positions = new Map();
  const sectorRadius = Math.min(width, height) * (types.length > 1 ? 0.28 : 0.05);

  types.forEach((type, tIdx) => {
    const group = byType.get(type);
    const sectorAngle = (Math.PI * 2 * tIdx) / Math.max(1, types.length) - Math.PI / 2;
    const gx = types.length === 1 ? cx : cx + Math.cos(sectorAngle) * sectorRadius;
    const gy = types.length === 1 ? cy : cy + Math.sin(sectorAngle) * sectorRadius;
    const localR = Math.min(120, Math.max(40, group.length * 14));
    group.forEach((node, nIdx) => {
      const a = (Math.PI * 2 * nIdx) / Math.max(1, group.length) + tIdx * 0.4;
      const r = group.length === 1 ? 0 : localR * (0.65 + 0.35 * ((nIdx % 3) / 2));
      positions.set(node.id, {
        x: Math.max(44, Math.min(width - 44, gx + Math.cos(a) * r)),
        y: Math.max(44, Math.min(height - 44, gy + Math.sin(a) * r)),
      });
    });
  });

  // Deterministic lightweight spring-repulsion pass so initial paint has clean separation.
  const ids = [...positions.keys()].slice(0, 120);
  const edgePairs = edges.filter(e => positions.has(e.from) && positions.has(e.to));
  for (let step = 0; step < 28; step++) {
    for (let i = 0; i < ids.length; i++) {
      const a = positions.get(ids[i]);
      for (let j = i + 1; j < ids.length; j++) {
        const b = positions.get(ids[j]);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.5;
        if (dist < 76) {
          const push = (76 - dist) * 0.14;
          const ox = (dx / dist) * push;
          const oy = (dy / dist) * push;
          a.x -= ox; a.y -= oy;
          b.x += ox; b.y += oy;
        }
      }
    }
    for (const edge of edgePairs) {
      const a = positions.get(edge.from);
      const b = positions.get(edge.to);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > 130) {
        const pull = (dist - 130) * 0.04;
        const ox = (dx / dist) * pull;
        const oy = (dy / dist) * pull;
        a.x += ox; a.y += oy;
        b.x -= ox; b.y -= oy;
      }
    }
    for (const id of ids) {
      const p = positions.get(id);
      p.x = Math.max(46, Math.min(width - 46, p.x));
      p.y = Math.max(42, Math.min(height - 42, p.y));
    }
  }
  return positions;
}

export function buildGraphCandidate(data, options = {}, previous = null) {
  const namespace = slugId('', options.namespace ?? 'graph') + '-';
  const title = String(options.title ?? data?.title ?? 'Knowledge Graph').slice(0, 120);
  const subtitle = String(options.subtitle ?? data?.subtitle ?? '').slice(0, 160);
  const rawNodes = Array.isArray(data?.nodes) ? data.nodes : Array.isArray(data?.entities) ? data.entities : [];
  const rawEdges = Array.isArray(data?.edges) ? data.edges : Array.isArray(data?.relationships) ? data.relationships : [];
  const resolved = resolveOntology({ schema: options.schema ?? data?.schema, ontology: options.ontology ?? data?.ontology, nodes: rawNodes, edges: rawEdges });

  const nodes = rawNodes.map((raw, i) => {
    const typeName = String(raw?.type ?? raw?.label ?? raw?.kind ?? raw?.category ?? 'Entity');
    return normalizeNode(raw, i, resolved.nodes[typeName]);
  });
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const edges = rawEdges
    .map((raw, i) => normalizeEdge(raw, i))
    .filter(e => e && nodeMap.has(e.from) && nodeMap.has(e.to));

  const diff = diffGraphData({ nodes, edges }, previous);
  const addedSet = new Set(diff.addedNodes);
  const changedSet = new Set(diff.changedNodes);

  const byType = new Map();
  for (const node of nodes) {
    const list = byType.get(node.type) ?? [];
    list.push(node);
    byType.set(node.type, list);
  }
  const typeEntries = [...byType.entries()].sort((a, b) => b[1].length - a[1].length);

  const heroId = namespace + 'hero';
  const svgW = 920;
  const svgH = 440;
  const heroNodes = nodes.slice(0, 120);
  const heroNodeIds = new Set(heroNodes.map(n => n.id));
  const heroEdges = edges.filter(e => heroNodeIds.has(e.from) && heroNodeIds.has(e.to)).slice(0, 260);
  const positions = layoutGraphNodes(heroNodes, heroEdges, svgW, svgH);

  const panelIdByType = new Map();
  const satelliteTypes = typeEntries.filter(([t]) => resolved.nodes[t]?.panel !== false).slice(0, 12);
  satelliteTypes.forEach(([type]) => {
    panelIdByType.set(type, slugId(namespace + 'type-', type));
  });

  const diffParts = [];
  if (diff.addedNodes.length) diffParts.push(`+${diff.addedNodes.length} entit${diff.addedNodes.length === 1 ? 'y' : 'ies'}`);
  if (diff.changedNodes.length) diffParts.push(`~${diff.changedNodes.length} updated`);
  if (diff.addedEdges.length) diffParts.push(`+${diff.addedEdges.length} link${diff.addedEdges.length === 1 ? '' : 's'}`);
  if (diff.removedNodes.length) diffParts.push(`-${diff.removedNodes.length} removed`);

  const diffBannerHtml = diffParts.length
    ? `<div class="diff-strip" data-diff-strip><span>Since last sync: <strong>${escapeHtml(diffParts.join(' · '))}</strong></span><button type="button" class="clear-diff" data-clear-diff>Clear highlights</button></div>`
    : '';

  const legendHtml = typeEntries.map(([type, list]) => {
    const spec = resolved.nodes[type];
    return `<button type="button" class="legend-chip" data-filter-type="${escapeHtml(type)}" aria-pressed="false">${legendIconSvg(spec.shape, spec.color)}<span>${escapeHtml(spec.label)}</span><small>${list.length}</small></button>`;
  }).join('');

  const graphState = {
    heroId,
    nodes: heroNodes.map(n => {
      const pos = positions.get(n.id) ?? { x: svgW / 2, y: svgH / 2 };
      const spec = resolved.nodes[n.type];
      return {
        id: n.id, type: n.type, title: n.title, summary: n.summary, badge: n.badge,
        x: Math.round(pos.x), y: Math.round(pos.y),
        color: spec.color, shape: spec.shape,
        panelId: panelIdByType.get(n.type) ?? null,
        recency: addedSet.has(n.id) ? 'new' : changedSet.has(n.id) ? 'updated' : null,
      };
    }),
    edges: heroEdges.map(e => {
      const spec = resolved.edges[e.type];
      return { from: e.from, to: e.to, type: e.type, label: spec?.label ?? e.label, color: spec?.color ?? '#7fb0da', style: spec?.style ?? 'solid' };
    }),
  };

  const heroJs = `
const data = ${safeJson(graphState)};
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
  if (shape === 'diamond') return el('polygon', { points: \`0,\${-r} \${r},0 0,\${r} \${-r},0\` });
  if (shape === 'hexagon') {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = Math.PI / 3 * i - Math.PI / 6;
      return \`\${(r * Math.cos(a)).toFixed(1)},\${(r * Math.sin(a)).toFixed(1)}\`;
    }).join(' ');
    return el('polygon', { points: pts });
  }
  if (shape === 'octagon') {
    const pts = Array.from({ length: 8 }, (_, i) => {
      const a = Math.PI / 4 * i + Math.PI / 8;
      return \`\${(r * Math.cos(a)).toFixed(1)},\${(r * Math.sin(a)).toFixed(1)}\`;
    }).join(' ');
    return el('polygon', { points: pts });
  }
  if (shape === 'triangle') return el('polygon', { points: \`0,\${-r} \${r},\${r * 0.8} \${-r},\${r * 0.8}\` });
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
  const g = el('g', { class: 'gnode', transform: \`translate(\${n.x},\${n.y})\`, tabindex: '0', role: 'button', 'aria-label': \`\${n.type}: \${n.title}\` });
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
  const scaleX = ${svgW} / Math.max(1, rect.width);
  const scaleY = ${svgH} / Math.max(1, rect.height);
  const dx = (ev.clientX - dragNode.startX) * scaleX;
  const dy = (ev.clientY - dragNode.startY) * scaleY;
  if (Math.hypot(dx, dy) > 3) dragNode.moved = true;
  dragNode.node.x = Math.max(24, Math.min(${svgW - 24}, dragNode.origX + dx));
  dragNode.node.y = Math.max(24, Math.min(${svgH - 24}, dragNode.origY + dy));
  dragNode.g.setAttribute('transform', \`translate(\${dragNode.node.x},\${dragNode.node.y})\`);
  syncEdges();
}, { signal: lifecycle.signal });

svg.addEventListener('pointerup', ev => {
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
`;

  const hero = {
    id: heroId,
    title,
    x: 0, y: 0, width: 980, height: 630, scale: 1, opacity: 1, z: 0, parent: null,
    html: `<section class="ct-panel graph-hero">` +
      `<header class="gh-top"><div><span class="ct-eyebrow">LIVE GRAPH · ${nodes.length} ENTITIES · ${edges.length} RELATIONSHIPS</span><h1>${escapeHtml(title)}</h1>${subtitle ? `<p class="gh-sub">${escapeHtml(subtitle)}</p>` : ''}</div><div class="legend">${legendHtml}</div></header>` +
      `${diffBannerHtml}` +
      `<div class="graph-stage" data-no-pan><svg data-graph-svg viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="${escapeHtml(title)} interactive graph"><g data-edge-layer></g><g data-node-layer></g></svg></div>` +
      `<footer class="gh-inspector" data-inspector></footer></section>`,
    css: `.graph-hero { padding: 20px 24px; display: flex; flex-direction: column; gap: 10px; } ` +
      `.gh-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; } ` +
      `h1 { font-size: 32px; margin: 4px 0 0; letter-spacing: -.03em; } ` +
      `.gh-sub { margin: 4px 0 0; font-size: 13px; color: var(--ct-fg-muted); } ` +
      `.legend { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; max-width: 520px; } ` +
      `.legend-chip { min-height: 26px; padding: 3px 9px; border-radius: 999px; display: inline-flex; align-items: center; gap: 6px; font: 500 11.5px/1 var(--ct-mono); background: var(--ct-bg); border: 1px solid var(--ct-border); color: var(--ct-fg); } ` +
      `.legend-chip[aria-pressed="true"] { border-color: var(--ct-accent); background: #f0b44c1c; } ` +
      `.legend-chip small { color: var(--ct-fg-muted); } ` +
      `.diff-strip { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 6px 11px; border-radius: 8px; background: #f0b44c16; border: 1px solid #f0b44c55; font: 400 12px/1.3 var(--ct-mono); color: var(--ct-accent); } ` +
      `.clear-diff { min-height: 24px; padding: 2px 9px; font-size: 11px; border-radius: 999px; border-color: #f0b44c66; color: var(--ct-fg); } ` +
      `.graph-stage { flex: 1; min-height: 0; border-radius: 12px; background: var(--ct-bg); border: 1px solid var(--ct-border); overflow: hidden; } ` +
      `.graph-stage svg { width: 100%; height: 100%; display: block; } ` +
      `.gnode { cursor: grab; transition: opacity 150ms ease; } .gnode:active { cursor: grabbing; } ` +
      `.gnode-ring { opacity: 0; transition: opacity 150ms ease; } ` +
      `.gnode[data-selected="true"] .gnode-ring, .gnode[data-recency] .gnode-ring { opacity: 1; } ` +
      `.gnode[data-recency] .gnode-ring { stroke-dasharray: 4 3; } ` +
      `.gnode-label { font: 500 11px/1 var(--ct-mono); fill: var(--ct-fg); paint-order: stroke; stroke: var(--ct-bg); stroke-width: 4px; pointer-events: none; } ` +
      `.gh-inspector { min-height: 30px; display: flex; align-items: center; justify-content: space-between; gap: 10px; font: 400 12px/1.3 var(--ct-mono); color: var(--ct-fg-muted); border-top: 1px solid var(--ct-border); padding-top: 8px; } ` +
      `.ins-title { color: var(--ct-fg); white-space: nowrap; } .ins-sum { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .jump-btn { flex: none; }`,
    js: heroJs,
  };

  const upsert = [hero];
  const links = [];
  const beats = [
    { id: null, caption: `${title} — ${nodes.length} entities across ${typeEntries.length} type${typeEntries.length === 1 ? '' : 's'}.` },
    { id: heroId, caption: `Interactive graph: drag nodes, click to brush across panels, or filter by ontology type.` },
  ];

  const degreeMap = new Map();
  for (const e of edges) {
    degreeMap.set(e.from, (degreeMap.get(e.from) ?? 0) + 1);
    degreeMap.set(e.to, (degreeMap.get(e.to) ?? 0) + 1);
  }

  const panelIds = [];
  satelliteTypes.forEach(([type, list], index) => {
    const spec = resolved.nodes[type];
    const panelId = panelIdByType.get(type);
    panelIds.push(panelId);
    const col = index % 3;
    const row = Math.floor(index / 3);
    const x = col < 2 ? col * 480 : 1030;
    const y = col < 2 ? 685 + row * 410 : row * 410;
    const newCount = list.filter(n => addedSet.has(n.id) || changedSet.has(n.id)).length;
    const cardsHtml = list.slice(0, 40).map(n => {
      const recency = addedSet.has(n.id) ? 'NEW' : changedSet.has(n.id) ? 'UPDATED' : '';
      const deg = degreeMap.get(n.id) ?? 0;
      return `<li class="ecard" data-entity-id="${escapeHtml(n.id)}" data-select="${escapeHtml(n.id)}"${recency ? ` data-recency="${recency.toLowerCase()}"` : ''} tabindex="0">` +
        `<div class="ecard-top"><strong>${escapeHtml(n.title)}</strong><div class="ecard-tags">` +
        (recency ? `<span class="rec-tag">${recency}</span>` : '') +
        (n.badge ? `<span class="src-tag">${escapeHtml(n.badge)}</span>` : '') +
        `<span class="deg-tag">${deg} rel</span></div></div>` +
        (n.summary ? `<p>${escapeHtml(n.summary)}</p>` : '') +
        `<button type="button" class="loc-btn" data-locate="${escapeHtml(n.id)}">Locate in graph ↗</button></li>`;
    }).join('');

    const panelJs = `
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
    lifecycle.focus(${safeJson(heroId)}, { select: btn.dataset.locate });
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
`;

    upsert.push({
      id: panelId,
      title: `${spec.label} (${list.length})`,
      x, y, width: 440, height: 370, scale: 1, opacity: 1, z: 0, parent: heroId,
      html: `<section class="ct-panel ct-lod-stack sat" style="--type-color:${spec.color}">` +
        `<div class="ct-lod-far sat-far">${legendIconSvg(spec.shape, spec.color)}<span class="ct-eyebrow">${escapeHtml(spec.label)}</span><strong>${list.length}</strong>${newCount ? `<span class="ct-pill">+${newCount} changed</span>` : ''}</div>` +
        `<div class="ct-lod-detail sat-detail"><header class="sat-head"><div><span class="ct-eyebrow">${legendIconSvg(spec.shape, spec.color)} ${escapeHtml(spec.label)}</span><h2>${list.length} ${list.length === 1 ? 'entity' : 'entities'}</h2></div><input type="search" data-panel-filter placeholder="Filter…" aria-label="Filter ${escapeHtml(spec.label)}"></header>` +
        `<ul class="elist" data-native-scroll>${cardsHtml}</ul></div></section>`,
      css: `.sat { padding: 0; border-top: 3px solid var(--type-color); overflow: hidden; } ` +
        `.sat-far strong { font: 700 68px/1 var(--ct-display); color: var(--ct-fg); } ` +
        `.sat-far .type-glyph { width: 34px; height: 34px; } ` +
        `.sat-detail { padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; } ` +
        `.sat-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 8px; } ` +
        `.sat-head .ct-eyebrow { display: inline-flex; align-items: center; gap: 6px; color: var(--type-color); } ` +
        `.sat-head h2 { margin: 4px 0 0; font-size: 22px; } ` +
        `.sat-head input { width: 136px; min-height: 28px; padding: 3px 8px; border-radius: 7px; border: 1px solid var(--ct-border); background: var(--ct-bg); color: var(--ct-fg); font: 400 12px var(--ct-mono); } ` +
        `.elist { list-style: none; padding: 0; margin: 0; overflow: auto; flex: 1; display: grid; gap: 8px; align-content: start; } ` +
        `.ecard { padding: 10px 12px; border-radius: 10px; background: var(--ct-bg); border: 1px solid var(--ct-border); transition: border-color 140ms ease, background 140ms ease; } ` +
        `.ecard[data-selected="true"] { border-color: var(--ct-accent); background: #f0b44c14; } ` +
        `.ecard[data-recency] { border-left: 3px solid var(--ct-accent); } ` +
        `.ecard-top { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; } ` +
        `.ecard-top strong { font-size: 13.5px; color: var(--ct-fg); } ` +
        `.ecard-tags { display: flex; gap: 4px; align-items: center; flex: none; font: 500 10px/1 var(--ct-mono); } ` +
        `.rec-tag { padding: 2px 5px; border-radius: 4px; background: #f0b44c26; color: var(--ct-accent); } ` +
        `.src-tag { padding: 2px 5px; border-radius: 4px; background: #7fb0da1e; color: var(--ct-info); } ` +
        `.deg-tag { color: var(--ct-fg-muted); } ` +
        `.ecard p { margin: 5px 0 6px; font-size: 12px; line-height: 1.35; color: var(--ct-fg-muted); } ` +
        `.loc-btn { min-height: 22px; padding: 2px 8px; font: 500 11px var(--ct-mono); border-radius: 999px; color: var(--ct-info); border-color: #7fb0da44; }`,
      js: panelJs,
    });
    links.push({ from: heroId, to: panelId, label: `${list.length} ${spec.label}` });
    if (index < 3) beats.push({ id: panelId, caption: `${spec.label}: ${list.length} ${list.length === 1 ? 'entity' : 'entities'}.` });
  });
  beats.push({ id: null, caption: `Overview — explore the graph or zoom into any type cluster.` });

  const removeIfPresent = previous?.panelIds ? previous.panelIds.filter(id => !panelIds.includes(id)) : [];
  const meta = {
    panelIds,
    nodeFingerprints: diff.nodeFingerprints,
    edgeSet: diff.edgeSet,
    fingerprint: JSON.stringify([title, Object.entries(diff.nodeFingerprints).sort(), [...diff.edgeSet].sort()]),
  };

  return {
    candidate: { upsert, remove: [], removeIfPresent, focusId: null, beats, links },
    meta,
    ontology: resolved,
    diff: { added: diff.addedNodes.length, changed: diff.changedNodes.length, removed: diff.removedNodes.length, addedEdges: diff.addedEdges.length },
  };
}

export function buildTableCandidate(data, options = {}, previous = null) {
  const namespace = slugId('', options.namespace ?? 'table') + '-';
  const title = String(options.title ?? data?.title ?? 'Live Table').slice(0, 120);
  const rows = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : Array.isArray(data?.items) ? data.items : [];
  const columns = Array.isArray(data?.columns) && data.columns.length
    ? data.columns
    : rows.length && typeof rows[0] === 'object' && rows[0] ? Object.keys(rows[0]).slice(0, 8) : [];
  const prevRowFps = previous?.rowFingerprints ?? null;
  const rowFingerprints = {};
  const addedKeys = new Set();
  const changedKeys = new Set();
  rows.forEach((row, idx) => {
    const key = String(row?.id ?? row?.name ?? row?.key ?? idx);
    const fp = JSON.stringify(row);
    rowFingerprints[key] = fp;
    if (prevRowFps) {
      if (!Object.hasOwn(prevRowFps, key)) addedKeys.add(key);
      else if (prevRowFps[key] !== fp) changedKeys.add(key);
    }
  });
  const headerHtml = columns.map(c => `<th>${escapeHtml(c)}</th>`).join('');
  const bodyHtml = rows.slice(0, 100).map((row, idx) => {
    const key = String(row?.id ?? row?.name ?? row?.key ?? idx);
    const rec = addedKeys.has(key) ? 'new' : changedKeys.has(key) ? 'updated' : '';
    const cells = columns.map(c => `<td>${escapeHtml(typeof row?.[c] === 'object' ? JSON.stringify(row[c]) : row?.[c] ?? '')}</td>`).join('');
    return `<tr data-select="${escapeHtml(key)}"${rec ? ` data-recency="${rec}"` : ''}>${cells}</tr>`;
  }).join('') || `<tr><td colspan="${Math.max(1, columns.length)}" class="empty">No rows reported.</td></tr>`;

  const cardId = namespace + 'table';
  const candidate = {
    upsert: [{
      id: cardId, title, x: 0, y: 0, width: 920, height: 540, scale: 1, opacity: 1, z: 0, parent: null,
      html: `<section class="ct-panel ct-lod-stack tbl"><div class="ct-lod-far"><span class="ct-eyebrow">LIVE TABLE</span><strong>${rows.length}</strong><span>${escapeHtml(title)}</span></div>` +
        `<div class="ct-lod-detail tbl-in"><header><span class="ct-eyebrow">LIVE TABLE · ${rows.length} ROWS</span><h1>${escapeHtml(title)}</h1></header>` +
        `<div class="tbl-wrap" data-native-scroll><table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div></div></section>`,
      css: `.tbl { padding: 0; overflow: hidden; } .tbl .ct-lod-far strong { font: 700 72px/1 var(--ct-display); } ` +
        `.tbl-in { padding: 20px 24px; display: flex; flex-direction: column; gap: 12px; } h1 { margin: 4px 0 0; font-size: 28px; } ` +
        `.tbl-wrap { flex: 1; overflow: auto; border: 1px solid var(--ct-border); border-radius: 10px; background: var(--ct-bg); } ` +
        `table { width: 100%; border-collapse: collapse; font: 400 12.5px/1.35 var(--ct-mono); } ` +
        `th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--ct-border); } ` +
        `th { position: sticky; top: 0; background: var(--ct-surface); color: var(--ct-accent); font-weight: 500; } ` +
        `tr[data-recency] td:first-child { border-left: 3px solid var(--ct-accent); } .empty { color: var(--ct-fg-muted); }`,
      js: '',
    }],
    remove: [], removeIfPresent: [], focusId: null,
    beats: [{ id: cardId, caption: `${title} — ${rows.length} row${rows.length === 1 ? '' : 's'}.` }],
    links: [],
  };
  return { candidate, meta: { rowFingerprints, fingerprint: JSON.stringify([title, columns, rowFingerprints]) } };
}

export function buildTimelineCandidate(data, options = {}, previous = null) {
  const namespace = slugId('', options.namespace ?? 'timeline') + '-';
  const title = String(options.title ?? data?.title ?? 'Live Timeline').slice(0, 120);
  const events = (Array.isArray(data) ? data : Array.isArray(data?.events) ? data.events : Array.isArray(data?.items) ? data.items : [])
    .slice(0, 80);
  const prevFps = previous?.eventFingerprints ?? null;
  const eventFingerprints = {};
  const addedKeys = new Set();
  events.forEach((ev, idx) => {
    const key = String(ev?.id ?? ev?.time ?? idx);
    eventFingerprints[key] = JSON.stringify(ev);
    if (prevFps && !Object.hasOwn(prevFps, key)) addedKeys.add(key);
  });
  const listHtml = events.map((ev, idx) => {
    const key = String(ev?.id ?? ev?.time ?? idx);
    const when = String(ev?.time ?? ev?.timestamp ?? ev?.at ?? '');
    const label = String(ev?.title ?? ev?.label ?? ev?.message ?? key);
    const detail = String(ev?.detail ?? ev?.summary ?? ev?.description ?? '');
    const isNew = addedKeys.has(key);
    return `<li data-select="${escapeHtml(key)}"${isNew ? ' data-recency="new"' : ''}><time>${escapeHtml(when)}</time><div><strong>${escapeHtml(label)}</strong>${isNew ? ' <span class="rec-tag">NEW</span>' : ''}${detail ? `<p>${escapeHtml(detail)}</p>` : ''}</div></li>`;
  }).join('') || '<li class="empty">No timeline events yet.</li>';

  const cardId = namespace + 'timeline';
  const candidate = {
    upsert: [{
      id: cardId, title, x: 0, y: 0, width: 860, height: 520, scale: 1, opacity: 1, z: 0, parent: null,
      html: `<section class="ct-panel ct-lod-stack tl"><div class="ct-lod-far"><span class="ct-eyebrow">LIVE TIMELINE</span><strong>${events.length}</strong><span>${escapeHtml(title)}</span></div>` +
        `<div class="ct-lod-detail tl-in"><header><span class="ct-eyebrow">TIMELINE · ${events.length} EVENTS</span><h1>${escapeHtml(title)}</h1></header>` +
        `<ol class="tl-list" data-native-scroll>${listHtml}</ol></div></section>`,
      css: `.tl { padding: 0; overflow: hidden; } .tl .ct-lod-far strong { font: 700 72px/1 var(--ct-display); } ` +
        `.tl-in { padding: 20px 24px; display: flex; flex-direction: column; gap: 12px; } h1 { margin: 4px 0 0; font-size: 28px; } ` +
        `.tl-list { list-style: none; padding: 0 0 0 14px; margin: 0; overflow: auto; flex: 1; display: grid; gap: 10px; border-left: 2px solid var(--ct-border); align-content: start; } ` +
        `.tl-list li { display: grid; grid-template-columns: 140px 1fr; gap: 10px; padding: 8px 10px; border-radius: 8px; background: var(--ct-bg); border: 1px solid var(--ct-border); } ` +
        `.tl-list li[data-recency="new"] { border-left: 3px solid var(--ct-accent); } ` +
        `time { font: 500 11.5px/1.3 var(--ct-mono); color: var(--ct-info); } strong { font-size: 13.5px; color: var(--ct-fg); } ` +
        `p { margin: 4px 0 0; font-size: 12.5px; color: var(--ct-fg-muted); } .rec-tag { font: 500 10px var(--ct-mono); padding: 2px 5px; border-radius: 4px; background: #f0b44c26; color: var(--ct-accent); }`,
      js: '',
    }],
    remove: [], removeIfPresent: [], focusId: null,
    beats: [{ id: cardId, caption: `${title} — ${events.length} event${events.length === 1 ? '' : 's'}.` }],
    links: [],
  };
  return { candidate, meta: { eventFingerprints, fingerprint: JSON.stringify([title, eventFingerprints]) } };
}
