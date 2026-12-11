export function createLinkRenderer(ctx) {
  const { dom, items, clamp, svgEl, worldLinks } = ctx;

  const renderLinks = () => {
    const effectiveHeight = item => ctx.actions.effectiveHeight(item);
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
    for (const link of ctx.links) {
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
      const active = ctx.selected && (link.from === ctx.selected || link.to === ctx.selected);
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
    if (nodes.length) dom.world.append(worldLinks);
    else worldLinks.remove();
  };

  const followWorldLink = (target, linkGroup) => {
    const endpoint = target.closest?.('[data-endpoint]')?.getAttribute('data-endpoint');
    const targetId = endpoint === 'from' ? linkGroup.dataset.to
      : endpoint === 'to' ? linkGroup.dataset.from
      : (ctx.selected === linkGroup.dataset.to ? linkGroup.dataset.from : linkGroup.dataset.to);
    if (targetId) ctx.actions.focus?.(targetId, true);
  };

  Object.assign(ctx.actions, { renderLinks, followWorldLink });
}
