import { loadTemplate } from './templates/load.mjs';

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

  const heroJs = `const data = ${safeJson(graphState)};\nconst svgW = ${svgW};\nconst svgH = ${svgH};\n` + loadTemplate('graph-hero.js');

  const hero = {
    id: heroId,
    title,
    x: 0, y: 0, width: 980, height: 630, scale: 1, opacity: 1, z: 0, parent: null,
    html: `<section class="ct-panel graph-hero">` +
      `<header class="gh-top"><div><span class="ct-eyebrow">LIVE GRAPH · ${nodes.length} ENTITIES · ${edges.length} RELATIONSHIPS</span><h1>${escapeHtml(title)}</h1>${subtitle ? `<p class="gh-sub">${escapeHtml(subtitle)}</p>` : ''}</div><div class="legend">${legendHtml}</div></header>` +
      `${diffBannerHtml}` +
      `<div class="graph-stage" data-no-pan><svg data-graph-svg viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="${escapeHtml(title)} interactive graph"><g data-edge-layer></g><g data-node-layer></g></svg></div>` +
      `<footer class="gh-inspector" data-inspector></footer></section>`,
    css: loadTemplate('graph-hero.css'),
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

    const panelJs = `const heroId = ${safeJson(heroId)};\n` + loadTemplate('graph-group.js');

    upsert.push({
      id: panelId,
      title: `${spec.label} (${list.length})`,
      x, y, width: 440, height: 370, scale: 1, opacity: 1, z: 0, parent: heroId,
      html: `<section class="ct-panel ct-lod-stack sat" style="--type-color:${spec.color}">` +
        `<div class="ct-lod-far sat-far">${legendIconSvg(spec.shape, spec.color)}<span class="ct-eyebrow">${escapeHtml(spec.label)}</span><strong>${list.length}</strong>${newCount ? `<span class="ct-pill">+${newCount} changed</span>` : ''}</div>` +
        `<div class="ct-lod-detail sat-detail"><header class="sat-head"><div><span class="ct-eyebrow">${legendIconSvg(spec.shape, spec.color)} ${escapeHtml(spec.label)}</span><h2>${list.length} ${list.length === 1 ? 'entity' : 'entities'}</h2></div><input type="search" data-panel-filter placeholder="Filter…" aria-label="Filter ${escapeHtml(spec.label)}"></header>` +
        `<ul class="elist" data-native-scroll>${cardsHtml}</ul></div></section>`,
      css: loadTemplate('graph-group.css'),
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
      css: loadTemplate('table.css'),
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
      css: loadTemplate('timeline.css'),
      js: '',
    }],
    remove: [], removeIfPresent: [], focusId: null,
    beats: [{ id: cardId, caption: `${title} — ${events.length} event${events.length === 1 ? '' : 's'}.` }],
    links: [],
  };
  return { candidate, meta: { eventFingerprints, fingerprint: JSON.stringify([title, eventFingerprints]) } };
}
