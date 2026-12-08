// Adaptive powers-of-4 drafting grid, concentric orbital rings, parallax dust, and scale-weighted camera flights.
export function planFlight(from, to) {
  const fromZoom = Math.max(1e-6, from.zoom);
  const toZoom = Math.max(1e-6, to.zoom);
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const scaleJump = Math.abs(Math.log(toZoom / fromZoom));
  const screenDist = distance * Math.min(fromZoom, toZoom);
  const duration = Math.round(1000 * Math.min(2.2, Math.max(0.52, 0.48 + scaleJump * 0.55 + Math.min(1.4, screenDist / 2600))));
  const arc = (screenDist > 380 || distance > 1400 || scaleJump > 0.35)
    ? Math.min(0.85, 0.18 + Math.min(0.45, screenDist / 4200) + Math.min(0.22, scaleJump * 0.14))
    : 0;
  return { duration, arc };
}

export function interpolateCamera(from, to, progress, arc, minZoom) {
  const t = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
  const arcDepth = typeof arc === 'number' ? arc : (arc ? 0.55 : 0);
  const logFrom = Math.log(Math.max(minZoom, from.zoom));
  const logTo = Math.log(Math.max(minZoom, to.zoom));
  const logZoom = logFrom + (logTo - logFrom) * t;
  const dip = arcDepth > 0 ? arcDepth * Math.sin(t * Math.PI) : 0;
  const zoom = Math.max(minZoom, Math.exp(logZoom - dip));

  const invFrom = 1 / Math.max(minZoom, from.zoom);
  const invTo = 1 / Math.max(minZoom, to.zoom);
  const invSpan = invTo - invFrom;
  let posT = t;
  const zoomDiff = Math.abs(logTo - logFrom);
  if (zoomDiff > 0.08 && Math.abs(invSpan) > 1e-6) {
    const invCur = 1 / Math.exp(logZoom);
    const weighted = (invCur - invFrom) / invSpan;
    const blend = Math.min(1, (zoomDiff - 0.08) / 0.5);
    posT = t + (weighted - t) * blend;
  }

  return {
    x: from.x + (to.x - from.x) * posT,
    y: from.y + (to.y - from.y) * posT,
    zoom,
  };
}

const wrap = (value, period) => ((value % period) + period) % period;

export function createBackdrop(canvas) {
  const context = canvas.getContext('2d');
  if (!context) return () => {};
  let seed = 2463534242;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const dust = Array.from({ length: 120 }, (_, idx) => ({
    x: random(),
    y: random(),
    depth: 0.2 + random() * 0.65,
    opacity: 0.14 + random() * 0.27,
    radius: 0.65 + random() * 1.15,
    warm: idx % 3 !== 2,
  }));
  let previous;
  let smoothVx = 0;
  let smoothVy = 0;

  function themeMode() {
    const theme = document.documentElement?.dataset?.theme || '';
    return {
      light: theme === 'light' || theme === 'high-contrast-light',
      hc: theme === 'high-contrast' || theme === 'high-contrast-light',
    };
  }

  function strokeCrosshairs(width, height, originX, originY, spacing, arm, opacity, ratio, light) {
    if (opacity <= 0.01 || spacing < 18) return;
    const align = coordinate => (Math.floor(coordinate * ratio) + 0.5) / ratio;
    const startX = wrap(originX, spacing);
    const startY = wrap(originY, spacing);
    const cols = Math.ceil((width - startX) / spacing) + 1;
    const rows = Math.ceil((height - startY) / spacing) + 1;
    if (cols * rows > 1600) return;

    context.strokeStyle = light
      ? `rgba(110, 102, 86, ${opacity * 0.52})`
      : `rgba(82, 104, 138, ${opacity})`;
    context.lineWidth = 1 / ratio;
    context.beginPath();
    for (let x = startX; x < width + arm; x += spacing) {
      const px = align(x);
      for (let y = startY; y < height + arm; y += spacing) {
        const py = align(y);
        context.moveTo(px - arm, py);
        context.lineTo(px + arm, py);
        context.moveTo(px, py - arm);
        context.lineTo(px, py + arm);
      }
    }
    context.stroke();
  }

  function strokeCoarseLines(width, height, originX, originY, spacing, opacity, ratio, light) {
    if (opacity <= 0.01 || spacing < 40) return;
    const align = coordinate => (Math.floor(coordinate * ratio) + 0.5) / ratio;
    context.strokeStyle = light
      ? `rgba(110, 102, 86, ${opacity * 0.24})`
      : `rgba(40, 51, 70, ${opacity * 0.52})`;
    context.lineWidth = 1 / ratio;
    context.beginPath();
    for (let x = wrap(originX, spacing); x < width; x += spacing) {
      const px = align(x);
      context.moveTo(px, 0);
      context.lineTo(px, height);
    }
    for (let y = wrap(originY, spacing); y < height; y += spacing) {
      const py = align(y);
      context.moveTo(0, py);
      context.lineTo(width, py);
    }
    context.stroke();
  }

  function strokeOrbitalRings(width, height, translateX, translateY, camera, ratio, light, anchor) {
    const cx = translateX + (anchor?.x ?? 0) * camera.zoom;
    const cy = translateY + (anchor?.y ?? 0) * camera.zoom;
    const maxR = Math.hypot(Math.max(Math.abs(cx), Math.abs(width - cx)), Math.max(Math.abs(cy), Math.abs(height - cy))) + 32;

    context.save();
    context.lineWidth = 1 / ratio;
    for (let k = 0; k <= 8; k++) {
      const r = (160 * (2 ** k)) * camera.zoom;
      if (r < 48 || r > maxR) continue;
      const inFade = Math.min(1, (r - 48) / 82);
      const outFade = Math.min(1, Math.max(0, (maxR - r) / Math.max(80, maxR * 0.22)));
      const alpha = (light ? 0.11 : 0.13) * inFade * outFade;
      if (alpha <= 0.008) continue;

      context.strokeStyle = light ? `rgba(110, 102, 86, ${alpha})` : `rgba(127, 176, 218, ${alpha})`;
      context.setLineDash([4, 8]);
      context.beginPath();
      context.arc(cx, cy, r, 0, Math.PI * 2);
      context.stroke();

      context.setLineDash([]);
      context.strokeStyle = light ? `rgba(110, 102, 86, ${alpha * 1.55})` : `rgba(240, 180, 76, ${alpha * 1.55})`;
      context.beginPath();
      for (let t = 0; t < 4; t++) {
        const angle = (Math.PI / 2) * t;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        context.moveTo(cx + (r - 3.5) * cos, cy + (r - 3.5) * sin);
        context.lineTo(cx + (r + 3.5) * cos, cy + (r + 3.5) * sin);
      }
      context.stroke();
    }
    context.restore();
  }

  return (camera, width, height, translateX, translateY, flying, reducedMotion, ambient = 0, options = null) => {
    if (!width || !height) return;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    const { light, hc } = themeMode();

    // Adaptive powers-of-4 drafting grid anchored in world space.
    const safeZoom = Math.max(1e-4, camera.zoom);
    const level = Math.log(140 / safeZoom) / Math.log(4);
    const baseLevel = Math.floor(level);
    const blend = level - baseLevel;
    const fine = (4 ** baseLevel) * safeZoom;
    const coarse = fine * 4;

    if (!hc) {
      strokeCoarseLines(width, height, translateX, translateY, coarse, 0.24 * (0.45 + 0.55 * blend), ratio, light);
      strokeCrosshairs(width, height, translateX, translateY, fine, 3.5, 0.55 * (1 - blend), ratio, light);
      strokeCrosshairs(width, height, translateX, translateY, coarse, 5, 0.62 * (0.35 + 0.65 * blend), ratio, light);
      if (options?.rings !== false) {
        strokeOrbitalRings(width, height, translateX, translateY, camera, ratio, light, options?.anchor);
      }
    }

    const rawVx = previous ? (camera.x - previous.x) * safeZoom : 0;
    const rawVy = previous ? (camera.y - previous.y) * safeZoom : 0;
    const rawSpeed = Math.hypot(rawVx, rawVy);
    const zoomDelta = previous ? Math.log(safeZoom / Math.max(1e-4, previous.zoom)) : 0;
    if (!flying && rawSpeed < 0.25 && Math.abs(zoomDelta) < 0.002) {
      smoothVx = 0;
      smoothVy = 0;
    } else {
      smoothVx = smoothVx * 0.65 + rawVx * 0.35;
      smoothVy = smoothVy * 0.65 + rawVy * 0.35;
    }
    const speed = Math.hypot(smoothVx, smoothVy);
    const streak = !reducedMotion && (speed > 2.2 || (flying && speed > 1.2));
    const streakScale = streak ? Math.min(34, speed * 0.42) / Math.max(speed, 1e-4) : 0;
    const drifting = ambient > 0 && !reducedMotion;
    const count = Math.min(dust.length, Math.round(28 + width * height / 14500));

    for (let i = 0; i < count; i++) {
      const { x, y, depth, radius, opacity, warm } = dust[i];
      const parallax = reducedMotion ? 0 : safeZoom * 0.08 * depth;
      const driftX = drifting ? ambient * 14 * depth : 0;
      const driftY = drifting ? -ambient * 22 * depth : 0;
      const px = wrap(x * width - camera.x * parallax + driftX, width);
      const py = wrap(y * height - camera.y * parallax + driftY, height);
      context.beginPath();
      if (streak) {
        const dx = smoothVx * streakScale * depth + (px - width / 2) * zoomDelta * 0.65 * depth;
        const dy = smoothVy * streakScale * depth + (py - height / 2) * zoomDelta * 0.65 * depth;
        context.strokeStyle = warm
          ? (light ? `rgba(184, 111, 18, ${opacity * 0.65})` : `rgba(240, 180, 76, ${opacity * 0.78})`)
          : (light ? `rgba(27, 94, 153, ${opacity * 0.52})` : `rgba(127, 176, 218, ${opacity * 0.62})`);
        context.lineWidth = radius;
        context.moveTo(px, py);
        context.lineTo(px + dx, py + dy);
        context.stroke();
      } else {
        const pulse = drifting ? 0.8 + 0.35 * Math.sin(ambient * 3.2 + i) : 1;
        context.fillStyle = drifting && i % 3 === 0
          ? (light ? `rgba(184, 111, 18, ${Math.min(0.65, opacity * 1.2 * pulse)})` : `rgba(240, 180, 76, ${Math.min(0.75, opacity * 1.45 * pulse)})`)
          : warm
            ? (light ? `rgba(82, 94, 112, ${opacity * 0.45 * pulse})` : `rgba(236, 229, 214, ${opacity * pulse})`)
            : (light ? `rgba(27, 94, 153, ${opacity * 0.36 * pulse})` : `rgba(127, 176, 218, ${opacity * 0.78 * pulse})`);
        context.arc(px, py, radius, 0, Math.PI * 2);
        context.fill();
      }
    }
    previous = { x: camera.x, y: camera.y, zoom: safeZoom };
  };
}
