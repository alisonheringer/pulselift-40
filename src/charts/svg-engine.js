// @ts-check
// PulseLift 40 - Motor SVG 2.0 (Splines Fritsch-Carlson, Touch Scrubbing 1:1, Lentes Duplas)

/** @type {Record<string, any>} */
const DASHBOARD_CHART_STATE = {};

// =========================================================================
// SPLINES CÚBICAS MONOTÔNICAS (FRITSCH-CARLSON) — ZERO OVERSHOOT
// =========================================================================
/** @param {Array<{ x: number, y: number }>} coords */
function computeMonotonicTangents(coords) {
  const n = Array.isArray(coords) ? coords.length : 0;
  if (n === 0) return [];
  if (n === 1) return [0];

  const h = [];
  const d = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = coords[i + 1].x - coords[i].x;
    const safeDx = Math.abs(dx) < 1e-6 ? 1e-6 : dx;
    h.push(safeDx);
    d.push((coords[i + 1].y - coords[i].y) / safeDx);
  }

  if (n === 2) return [d[0], d[0]];

  const m = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }

  // Enforce Fritsch-Carlson circle condition alpha^2 + beta^2 <= 9
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = m[i] / d[i];
      const beta = m[i + 1] / d[i];
      const magSq = alpha * alpha + beta * beta;
      if (magSq > 9) {
        const tau = 3 / Math.sqrt(magSq);
        m[i] = tau * alpha * d[i];
        m[i + 1] = tau * beta * d[i];
      }
    }
  }

  return m;
}

/** @param {Array<{ x: number, y: number }>} coords */
function buildMonotonicSplinePath(coords) {
  if (!Array.isArray(coords) || coords.length === 0) return '';
  if (coords.length === 1) {
    return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  }

  const m = computeMonotonicTangents(coords);
  let path = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;

  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const dx = p1.x - p0.x;
    const cp1x = p0.x + dx / 3;
    const cp1y = p0.y + (dx / 3) * m[i];
    const cp2x = p1.x - dx / 3;
    const cp2y = p1.y - (dx / 3) * m[i + 1];
    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }

  return path;
}

/** @param {Array<{ x: number, y: number }>} coords @param {number} baselineY */
function buildMonotonicAreaPath(coords, baselineY) {
  if (!Array.isArray(coords) || coords.length < 2) return '';
  const spline = buildMonotonicSplinePath(coords);
  const first = coords[0];
  const last = coords[coords.length - 1];
  return `${spline} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

// =========================================================================
// LAYOUT ADAPTATIVO + 1:1 POINTER CAPTURE SCRUBBING + LIVE READOUT HEADER
// =========================================================================
/** @param {number} pointCount @param {number} [viewportWidth] @param {boolean} [keepAllXLabels] */
function computeChartLayoutConfig(pointCount, viewportWidth = 1024, keepAllXLabels = false) {
  const count = Math.max(0, Number(pointCount) || 0);
  const isNarrow = Number(viewportWidth || 1024) <= 390;
  const w = isNarrow ? 360 : 560;
  const padL = keepAllXLabels ? (isNarrow ? 26 : 36) : (isNarrow ? 30 : 42);
  const padR = keepAllXLabels ? (isNarrow ? 28 : 38) : (isNarrow ? 30 : 42);
  const rotateXLabels = keepAllXLabels
    ? (isNarrow ? count > 6 : count > 10)
    : (isNarrow && count > 6);
  const padT = 28;
  const padB = rotateXLabels ? 42 : 28;
  const maxXLabels = isNarrow ? 5 : 8;
  const xStride = keepAllXLabels ? 1 : Math.max(1, Math.ceil(count / maxXLabels));
  const xFontSize = isNarrow
    ? (count <= 6 ? '10.5' : (count <= 10 ? '9.5' : '9.0'))
    : (count <= 8 ? '10.5' : (count <= 13 ? '9.5' : '9.0'));
  return { isNarrow, w, padL, padR, padT, padB, rotateXLabels, xStride, xFontSize };
}

/** @param {number | string} val @param {string} [unit] @param {number} [decimals] */
function formatYAxisTick(val, unit = '', decimals = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1000) {
    return `${(n / 1000).toFixed(1).replace('.', ',')}k`;
  }
  const numStr = decimals > 0 ? n.toFixed(decimals).replace('.', ',') : String(Math.round(n));
  return `${numStr}${unit}`;
}

/** @param {{ padL: number, padR: number, w: number, padT: number, baselineY: number, leftMaxLabel: string, leftMinLabel: string, rightMaxLabel: string, rightMinLabel: string, rightColor?: string, isNarrow?: boolean }} cfg */
function buildYAxisScaleSVG({ padL, padR, w, padT, baselineY, leftMaxLabel, leftMinLabel, rightMaxLabel, rightMinLabel, rightColor = '#A1A1AA', isNarrow = false }) {
  const fs = isNarrow ? '9.5' : '9.5';
  const lx = (padL - 4).toFixed(1);
  const rx = (w - padR + 4).toFixed(1);
  const topY = (padT + 3).toFixed(1);
  const botY = (baselineY + 3).toFixed(1);
  return `<g class="chart-y-axis" data-axis="y" data-left-min="${escapeHtml(leftMinLabel)}" data-left-max="${escapeHtml(leftMaxLabel)}" data-right-min="${escapeHtml(rightMinLabel)}" data-right-max="${escapeHtml(rightMaxLabel)}" aria-hidden="true">
    <text x="${lx}" y="${topY}" fill="#A1A1AA" font-size="${fs}" font-family="SF Mono, monospace" text-anchor="end">${escapeHtml(leftMaxLabel)}</text>
    <text x="${lx}" y="${botY}" fill="#A1A1AA" font-size="${fs}" font-family="SF Mono, monospace" text-anchor="end">${escapeHtml(leftMinLabel)}</text>
    <text x="${rx}" y="${topY}" fill="${rightColor}" font-size="${fs}" font-family="SF Mono, monospace" text-anchor="start">${escapeHtml(rightMaxLabel)}</text>
    <text x="${rx}" y="${botY}" fill="${rightColor}" font-size="${fs}" font-family="SF Mono, monospace" text-anchor="start">${escapeHtml(rightMinLabel)}</text>
  </g>`;
}

/** @param {number} contW @param {number} contH @param {number} tipW @param {number} tipH @param {number} ratioX @param {number} ratioY */
function computeSafeTooltipPlacement(contW, contH, tipW, tipH, ratioX, ratioY) {
  const safeW = Math.max(120, Number(contW) || 320);
  const safeH = Math.max(96, Number(contH) || 176);
  const safeTipW = Math.max(80, Number(tipW) || 148);
  const safeTipH = Math.max(40, Number(tipH) || 68);
  const rx = Math.max(0, Math.min(1, Number.isFinite(Number(ratioX)) ? Number(ratioX) : 0.5));
  const ry = Math.max(0, Math.min(1, Number.isFinite(Number(ratioY)) ? Number(ratioY) : 0.25));

  const anchorX = Math.round(rx * safeW);
  const preferredLeft = rx < 0.5 ? (anchorX + 12) : (anchorX - safeTipW - 12);
  const left = Math.max(6, Math.min(safeW - safeTipW - 6, preferredLeft));
  const placement = ry < 0.58 ? 'bottom' : 'top';
  const top = placement === 'bottom' ? Math.max(6, safeH - safeTipH - 8) : 6;
  return { left, top, placement };
}

/** @param {string} chartId @param {number | null | undefined} idx */
function updateChartLiveReadout(chartId, idx) {
  const state = DASHBOARD_CHART_STATE[chartId];
  if (!state || !state.readoutId) return;
  const readoutEl = document.getElementById(state.readoutId);
  if (!readoutEl) return;

  if (idx === null || idx === undefined || !state.entries[idx]) {
    readoutEl.textContent = state.defaultReadout || 'Arraste no gráfico para inspecionar';
    readoutEl.classList.remove('text-white');
    readoutEl.classList.add('text-zinc-400');
    return;
  }

  const entry = state.entries[idx];
  const metrics = (entry.rows || []).map((/** @type {any} */ r) => `${r.label}: ${r.value}`).join(' • ');
  readoutEl.textContent = `${entry.title} — ${metrics}`;
  readoutEl.classList.remove('text-zinc-400');
  readoutEl.classList.add('text-white');
}

/** @param {string} chartId @param {number} idx @param {boolean} [pin] */
function showChartTooltip(chartId, idx, pin = false) {
  const state = DASHBOARD_CHART_STATE[chartId];
  if (!state || !state.container || !state.entries[idx]) return;

  if (pin && state.pinnedIdx === idx) {
    hideChartTooltip(chartId, true);
    return;
  }
  if (pin) state.pinnedIdx = idx;
  state.activeIdx = idx;

  const entry = state.entries[idx];
  const container = state.container;
  const tooltipEl = container.querySelector('[data-chart-tooltip]');
  if (!tooltipEl) return;

  container.querySelectorAll('.chart-scrubber-line').forEach((/** @type {Element} */ line) => {
    line.setAttribute('opacity', line.getAttribute('data-idx') === String(idx) ? '0.9' : '0');
  });
  container.querySelectorAll('.chart-active-dot').forEach((/** @type {Element} */ dot) => {
    dot.setAttribute('opacity', dot.getAttribute('data-idx') === String(idx) ? '1' : '0');
  });

  const rowsHTML = (entry.rows || []).map((/** @type {any} */ r) => `
    <div class="flex items-center justify-between gap-2 text-[11px] font-mono leading-tight">
      <span class="flex items-center gap-1 text-zinc-300 truncate">
        <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${escapeHtml(r.color)}"></span>
        ${escapeHtml(r.label)}
      </span>
      <strong class="text-white font-bold tabular-nums shrink-0">${escapeHtml(r.value)}</strong>
    </div>
  `).join('');

  tooltipEl.innerHTML = `
    <div class="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400 border-b border-white/10 pb-0.5 mb-1">${escapeHtml(entry.title)}</div>
    <div class="space-y-0.5">${rowsHTML}</div>
  `;
  tooltipEl.classList.remove('hidden');

  const activeDot = container.querySelector(`.chart-active-dot[data-idx="${idx}"]`);
  const dotRatioY = activeDot ? Number(activeDot.getAttribute('data-ratio-y')) : 0.25;
  const contW = container.clientWidth || 320;
  const contH = container.clientHeight || 176;
  const tipW = tooltipEl.offsetWidth || 148;
  const tipH = tooltipEl.offsetHeight || 68;
  const pos = computeSafeTooltipPlacement(contW, contH, tipW, tipH, entry.ratioX, dotRatioY);

  tooltipEl.setAttribute('data-placement', pos.placement);
  tooltipEl.style.left = `${pos.left}px`;
  if (pos.placement === 'bottom') {
    tooltipEl.style.top = 'auto';
    tooltipEl.style.bottom = '8px';
  } else {
    tooltipEl.style.bottom = 'auto';
    tooltipEl.style.top = '6px';
  }
  tooltipEl.style.opacity = '1';

  updateChartLiveReadout(chartId, idx);
}

/** @param {string} chartId @param {boolean} [force] */
function hideChartTooltip(chartId, force = false) {
  const state = DASHBOARD_CHART_STATE[chartId];
  if (!state || !state.container) return;
  if (!force && state.pinnedIdx !== null) return;
  if (force) state.pinnedIdx = null;
  state.activeIdx = null;

  const tooltipEl = state.container.querySelector('[data-chart-tooltip]');
  if (tooltipEl) {
    tooltipEl.classList.add('hidden');
    tooltipEl.style.opacity = '0';
  }
  state.container.querySelectorAll('.chart-scrubber-line').forEach((/** @type {Element} */ line) => {
    line.setAttribute('opacity', '0');
  });
  state.container.querySelectorAll('.chart-active-dot').forEach((/** @type {Element} */ dot) => {
    dot.setAttribute('opacity', '0');
  });
  updateChartLiveReadout(chartId, null);
}

/** @param {HTMLElement | null} containerEl @param {Array<any>} entries @param {number} clientX */
function resolveScrubIndexFromClientX(containerEl, entries, clientX) {
  if (!containerEl || !entries || entries.length === 0) return 0;
  const rect = containerEl.getBoundingClientRect();
  if (!rect || rect.width <= 0) return 0;
  const ratio = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
  return Math.max(0, Math.min(entries.length - 1, Math.floor(ratio * entries.length)));
}

/**
 * @param {HTMLElement | null} containerEl
 * @param {string} chartId
 * @param {Array<{ title: string, ratioX: number, rows: Array<{ label: string, value: string, color: string }> }>} entries
 * @param {{ defaultReadout?: string, readoutId?: string }} [opts]
 */
function bindDashboardChartInteractions(containerEl, chartId, entries, opts = {}) {
  if (!containerEl) return;
  const defaultReadout = opts.defaultReadout || (entries && entries.length > 0
    ? `${entries[entries.length - 1].title} — ${(entries[entries.length - 1].rows || []).map(r => `${r.label}: ${r.value}`).join(' • ')}`
    : 'Arraste no gráfico para inspecionar');

  DASHBOARD_CHART_STATE[chartId] = {
    container: containerEl,
    entries: entries || [],
    pinnedIdx: null,
    activeIdx: null,
    readoutId: opts.readoutId || '',
    defaultReadout,
    isScrubbing: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    movedDuringPointer: false,
    justScrubbedAt: 0
  };
  updateChartLiveReadout(chartId, null);

  if (containerEl.dataset.chartBound === '1') return;
  containerEl.dataset.chartBound = '1';

  containerEl.addEventListener('pointerdown', (e) => {
    const st = DASHBOARD_CHART_STATE[chartId];
    if (!st || !st.entries || st.entries.length === 0) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    st.pointerId = e.pointerId;
    st.startX = e.clientX;
    st.startY = e.clientY;
    st.movedDuringPointer = false;
    st.isScrubbing = true;
    try {
      if (typeof containerEl.setPointerCapture === 'function') {
        containerEl.setPointerCapture(e.pointerId);
      }
    } catch (err) {}

    const idx = resolveScrubIndexFromClientX(containerEl, st.entries, e.clientX);
    st.pinnedIdx = idx;
    showChartTooltip(chartId, idx, false);
  });

  containerEl.addEventListener('pointermove', (e) => {
    const st = DASHBOARD_CHART_STATE[chartId];
    if (!st || !st.entries || st.entries.length === 0) return;
    if (!st.isScrubbing) return;
    if (st.pointerId !== null && e.pointerId !== st.pointerId) return;

    const dx = Math.abs(e.clientX - st.startX);
    const dy = Math.abs(e.clientY - st.startY);
    if (dx >= 4) {
      st.movedDuringPointer = true;
      st.justScrubbedAt = Date.now();
    } else if (dy > 14 && e.pointerType === 'touch') {
      // Allow vertical scroll gesture on touch if user drags vertically first
      st.isScrubbing = false;
      try {
        if (typeof containerEl.releasePointerCapture === 'function' && containerEl.hasPointerCapture(e.pointerId)) {
          containerEl.releasePointerCapture(e.pointerId);
        }
      } catch (err) {}
      return;
    }

    const idx = resolveScrubIndexFromClientX(containerEl, st.entries, e.clientX);
    st.pinnedIdx = idx;
    showChartTooltip(chartId, idx, false);
  });

  /** @param {PointerEvent} e */
  const endScrub = (e) => {
    void e;
    const st = DASHBOARD_CHART_STATE[chartId];
    if (!st) return;
    if (st.movedDuringPointer) st.justScrubbedAt = Date.now();
    st.isScrubbing = false;
    if (st.pointerId !== null && typeof containerEl.releasePointerCapture === 'function') {
      try {
        if (containerEl.hasPointerCapture && containerEl.hasPointerCapture(st.pointerId)) {
          containerEl.releasePointerCapture(st.pointerId);
        }
      } catch (err) {}
    }
    st.pointerId = null;
  };

  containerEl.addEventListener('pointerup', endScrub);
  containerEl.addEventListener('pointercancel', endScrub);
  containerEl.addEventListener('lostpointercapture', endScrub);

  containerEl.addEventListener('pointerover', (e) => {
    const st = DASHBOARD_CHART_STATE[chartId];
    if (e.pointerType === 'touch' || (st && st.isScrubbing)) return;
    const target = /** @type {Element | null} */ (e.target);
    const hit = target && target.closest ? target.closest('.chart-hit-target') : null;
    if (!hit) return;
    const idx = parseInt(hit.getAttribute('data-idx') || '', 10);
    if (!isNaN(idx)) showChartTooltip(chartId, idx, false);
  });

  containerEl.addEventListener('mouseleave', () => {
    const st = DASHBOARD_CHART_STATE[chartId];
    if (st && st.isScrubbing) return;
    hideChartTooltip(chartId, false);
  });

  containerEl.addEventListener('click', (e) => {
    const st = DASHBOARD_CHART_STATE[chartId];
    if (st && Date.now() - st.justScrubbedAt < 250) {
      return;
    }
    const target = /** @type {Element | null} */ (e.target);
    const hit = target && target.closest ? target.closest('.chart-hit-target') : null;
    if (!hit) {
      hideChartTooltip(chartId, true);
      return;
    }
    e.stopPropagation();
    const idx = parseInt(hit.getAttribute('data-idx') || '', 10);
    if (!isNaN(idx)) showChartTooltip(chartId, idx, true);
  });

  containerEl.addEventListener('focusin', (e) => {
    const target = /** @type {Element | null} */ (e.target);
    const hit = target && target.closest ? target.closest('.chart-hit-target') : null;
    if (!hit) return;
    const idx = parseInt(hit.getAttribute('data-idx') || '', 10);
    if (!isNaN(idx)) showChartTooltip(chartId, idx, false);
  });

  containerEl.addEventListener('keydown', (e) => {
    const st = DASHBOARD_CHART_STATE[chartId];
    if (!st || !st.entries || st.entries.length === 0) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const cur = st.activeIdx !== null ? st.activeIdx : (st.entries.length - 1);
    const next = e.key === 'ArrowLeft'
      ? Math.max(0, cur - 1)
      : Math.min(st.entries.length - 1, cur + 1);
    st.pinnedIdx = next;
    showChartTooltip(chartId, next, false);
  });

  containerEl.addEventListener('focusout', (e) => {
    if (!containerEl.contains(/** @type {Node | null} */ (e.relatedTarget))) {
      hideChartTooltip(chartId, false);
    }
  });
}

// =========================================================================
// MOTOR SVG 2.0: COMBO (BARRAS + SPLINE MONOTÔNICA + GRADIENTE OLED)
// =========================================================================
/**
 * @param {Array<Record<string, any>>} points
 * @param {string} barKey
 * @param {string} lineKey
 * @param {string} barColor
 * @param {string} lineColor
 * @param {string} emptyMsg
 * @param {string} [barUnit]
 * @param {{ viewportWidth?: number, chartId?: string, lineDecimals?: number, lineUnit?: string, ariaLabel?: string }} [opts]
 */
function buildDualComboChartSVG(points, barKey, lineKey, barColor, lineColor, emptyMsg, barUnit = '', opts = {}) {
  if (!points || points.length === 0) {
    return `<div class="text-xs font-mono text-zinc-400 text-center">${escapeHtml(emptyMsg)}</div>`;
  }

  const vw = opts.viewportWidth || (typeof window !== 'undefined' ? window.innerWidth : 1024);
  const cfg = computeChartLayoutConfig(points.length, vw, false);
  const w = cfg.w;
  const h = cfg.rotateXLabels ? 180 : 168;
  const { padL, padR, padT, padB } = cfg;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const baselineY = padT + plotH;
  const chartId = opts.chartId || 'dual';
  const gradId = `pl40Grad_${chartId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const barVals = points.map(p => Number(p[barKey]) || 0);
  const lineVals = points.map(p => Number(p[lineKey]) || 0);

  const maxBar = Math.max(...barVals, 1) * 1.15;
  const minLine = Math.max(0, Math.min(...lineVals) * 0.92);
  const maxLine = Math.max(...lineVals, minLine + 2) * 1.05;

  const stepX = plotW / Math.max(1, points.length);
  const barW = Math.min(44, Math.max(10, stepX * 0.44));

  let gridLines = '';
  for (let i = 0; i <= 2; i++) {
    const y = padT + (plotH / 2) * i;
    gridLines += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#2C2C2E" stroke-dasharray="3 3" stroke-width="1" />`;
  }

  let barsSVG = '';
  let labelsSVG = '';
  let scrubberSVG = '';
  let hitTargetsSVG = '';
  /** @type {Array<{ x: number, y: number, val: number, bVal: number, isPR: boolean }>} */
  const lineCoords = [];

  points.forEach((pt, idx) => {
    const cx = padL + stepX * idx + stepX / 2;
    const bVal = Number(pt[barKey]) || 0;
    const bHeight = Math.max(6, (bVal / maxBar) * plotH);
    const by = baselineY - bHeight;

    barsSVG += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bHeight.toFixed(1)}" rx="5" fill="${barColor}" fill-opacity="0.74" />`;

    const showBarText = cfg.isNarrow ? points.length <= 5 : points.length <= 8;
    if (showBarText) {
      const bLabel = bVal >= 1000 ? `${(bVal / 1000).toFixed(2).replace('.', ',')}k` : `${bVal}${barUnit}`;
      barsSVG += `<text x="${cx.toFixed(1)}" y="${Math.min(baselineY - 4, by + 13).toFixed(1)}" fill="#FFFFFF" font-size="8.5" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${bLabel}</text>`;
    }

    const lVal = Number(pt[lineKey]) || 0;
    const ly = baselineY - ((lVal - minLine) / Math.max(0.5, maxLine - minLine)) * plotH;
    lineCoords.push({ x: cx, y: ly, val: lVal, bVal, isPR: Boolean(pt.isPR) });

    const showLabel = idx === 0 || idx === points.length - 1 || idx % cfg.xStride === 0;
    if (showLabel) {
      const safeLbl = escapeHtml(pt.label);
      if (cfg.rotateXLabels) {
        const lx = cx.toFixed(1);
        const lyTxt = (baselineY + 14).toFixed(1);
        labelsSVG += `<text x="${lx}" y="${lyTxt}" fill="#A1A1AA" font-size="${cfg.xFontSize}" font-family="SF Mono, monospace" text-anchor="end" transform="rotate(-35 ${lx} ${lyTxt})">${safeLbl}</text>`;
      } else {
        labelsSVG += `<text x="${cx.toFixed(1)}" y="${h - 7}" fill="#A1A1AA" font-size="${cfg.xFontSize}" font-family="SF Mono, monospace" text-anchor="middle">${safeLbl}</text>`;
      }
    }

    scrubberSVG += `<line class="chart-scrubber-line" data-idx="${idx}" x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${baselineY}" stroke="#FFFFFF" stroke-dasharray="2 2" stroke-width="1.2" opacity="0" />`;
    const hitW = Math.max(24, stepX);
    const hitX = Math.max(0, cx - hitW / 2);
    const ariaText = escapeHtml(`${pt.label}: ${bVal}${barUnit} / ${lVal.toFixed(1)}`);
    hitTargetsSVG += `<rect class="chart-hit-target" data-chart-id="${escapeHtml(chartId)}" data-idx="${idx}" x="${hitX.toFixed(1)}" y="${padT - 8}" width="${hitW.toFixed(1)}" height="${plotH + padB + 4}" fill="transparent" tabindex="0" role="graphics-symbol" aria-label="${ariaText}" />`;
  });

  const splinePath = buildMonotonicSplinePath(lineCoords);
  const areaPath = buildMonotonicAreaPath(lineCoords, baselineY);

  let dotsSVG = '';
  const showAllLineLabels = cfg.isNarrow ? points.length <= 5 : points.length <= 8;
  lineCoords.forEach((c, idx) => {
    const strokeCol = c.isPR ? '#A4FF00' : lineColor;
    const ratioY = Math.max(0, Math.min(1, c.y / Math.max(1, h))).toFixed(3);
    dotsSVG += `<circle class="chart-active-dot" data-idx="${idx}" data-ratio-y="${ratioY}" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="8" fill="${strokeCol}" fill-opacity="0.24" opacity="0" />`;
    if (c.isPR) {
      const r = 5.4;
      const pts = `${c.x.toFixed(1)},${(c.y - r).toFixed(1)} ${(c.x + r).toFixed(1)},${c.y.toFixed(1)} ${c.x.toFixed(1)},${(c.y + r).toFixed(1)} ${(c.x - r).toFixed(1)},${c.y.toFixed(1)}`;
      dotsSVG += `<polygon points="${pts}" fill="#000" stroke="#A4FF00" stroke-width="2.2" data-pr-marker="diamond" />`;
    } else {
      dotsSVG += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.8" fill="#000" stroke="${strokeCol}" stroke-width="2.4" />`;
    }
    if (showAllLineLabels || idx === points.length - 1 || idx === 0 || c.isPR) {
      const valStr = opts.lineDecimals === 2
        ? String(c.val.toFixed(2)).replace('.', ',')
        : String(c.val.toFixed(1)).replace('.', ',');
      dotsSVG += `<text x="${c.x.toFixed(1)}" y="${Math.max(13, c.y - 8).toFixed(1)}" fill="${strokeCol}" font-size="8.8" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${valStr}</text>`;
    }
  });

  const yAxisSVG = buildYAxisScaleSVG({
    padL, padR, w, padT, baselineY,
    leftMaxLabel: formatYAxisTick(maxBar, barUnit.trim() === 'bpm' ? '' : '', 0),
    leftMinLabel: '0',
    rightMaxLabel: formatYAxisTick(maxLine, '', opts.lineDecimals === 2 ? 2 : (maxLine < 30 ? 1 : 0)),
    rightMinLabel: formatYAxisTick(minLine, '', opts.lineDecimals === 2 ? 2 : (maxLine < 30 ? 1 : 0)),
    rightColor: lineColor,
    isNarrow: cfg.isNarrow
  });

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const chartAriaLabel = opts.ariaLabel || `Gráfico ${chartId} com ${points.length} pontos (${firstPt.label} a ${lastPt.label}): último ${Number(lastPt[barKey]) || 0}${barUnit} e ${(Number(lastPt[lineKey]) || 0).toFixed(1)}`;

  return `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-full overflow-visible" role="img" aria-label="${escapeHtml(chartAriaLabel)}">
      <title>${escapeHtml(chartAriaLabel)}</title>
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${lineColor}" stop-opacity="0.24" />
          <stop offset="100%" stop-color="${lineColor}" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${yAxisSVG}
      ${areaPath ? `<path d="${areaPath}" fill="url(#${gradId})" />` : ''}
      ${barsSVG}
      ${scrubberSVG}
      ${lineCoords.length > 1 ? `<path d="${splinePath}" fill="none" stroke="${lineColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${dotsSVG}
      ${labelsSVG}
      ${hitTargetsSVG}
    </svg>
    <div class="chart-tooltip hidden dynamic-island-glass px-2.5 py-1.5 rounded-xl border border-white/15" data-chart-tooltip="${escapeHtml(chartId)}"></div>
  `;
}

// =========================================================================
// LENTE ZONA 2 (EF m/bpm + FC MÉDIA + FAIXA KARVONEN)
// =========================================================================
/**
 * @param {Array<Record<string, any>>} points
 * @param {Partial<KarvonenZones> | null | undefined} zones
 * @param {string} emptyMsg
 * @param {{ viewportWidth?: number, chartId?: string, ariaLabel?: string }} [opts]
 */
function buildZone2LensChartSVG(points, zones, emptyMsg, opts = {}) {
  if (!points || points.length === 0) {
    return `<div class="text-xs font-mono text-zinc-400 text-center">${escapeHtml(emptyMsg)}</div>`;
  }
  const zMin = (zones && zones.z2Min) || 134;
  const zMax = (zones && zones.z2Max) || 147;

  const vw = opts.viewportWidth || (typeof window !== 'undefined' ? window.innerWidth : 1024);
  const cfg = computeChartLayoutConfig(points.length, vw, false);
  const w = cfg.w;
  const h = cfg.rotateXLabels ? 180 : 168;
  const { padL, padR, padT, padB } = cfg;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const baselineY = padT + plotH;
  const chartId = opts.chartId || 'cardio-z2';

  const efVals = points.map(p => Number(p.ef) || 0);
  const fcVals = points.map(p => Number(p.fc) || 0);

  const minEf = Math.max(0.4, Math.min(...efVals) * 0.9);
  const maxEf = Math.max(...efVals, minEf + 0.25) * 1.08;
  const maxFc = Math.max(...fcVals, zMax + 10, 160) * 1.06;

  const stepX = plotW / Math.max(1, points.length);
  const barW = Math.min(38, Math.max(10, stepX * 0.42));

  let gridLines = '';
  for (let i = 0; i <= 2; i++) {
    const y = padT + (plotH / 2) * i;
    gridLines += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#2C2C2E" stroke-dasharray="3 3" stroke-width="1" />`;
  }

  // Karvonen target zone horizontal guide band (mapped on FC scale)
  const bandTopY = baselineY - (Math.min(maxFc, zMax) / maxFc) * plotH;
  const bandBotY = baselineY - (Math.min(maxFc, zMin) / maxFc) * plotH;
  const bandH = Math.max(6, bandBotY - bandTopY);
  const karvonenBandSVG = `
    <rect x="${padL}" y="${bandTopY.toFixed(1)}" width="${plotW.toFixed(1)}" height="${bandH.toFixed(1)}" fill="#00F5EA" fill-opacity="0.08" stroke="#00F5EA" stroke-opacity="0.22" stroke-dasharray="3 3" stroke-width="0.8" />
    <text x="${(w - padR - 2).toFixed(1)}" y="${(bandTopY + 8.5).toFixed(1)}" fill="#00F5EA" fill-opacity="0.85" font-size="7.2" font-family="SF Mono, monospace" text-anchor="end">Z2 ${zMin}-${zMax}</text>
  `;

  let barsSVG = '';
  let labelsSVG = '';
  let scrubberSVG = '';
  let hitTargetsSVG = '';
  /** @type {Array<{ x: number, y: number, val: number, inZone: boolean }>} */
  const efCoords = [];

  points.forEach((pt, idx) => {
    const cx = padL + stepX * idx + stepX / 2;
    const fc = Number(pt.fc) || 0;
    const inZone = fc >= zMin && fc <= zMax;
    const isAbove = fc > zMax;
    const zoneState = inZone ? 'in' : (isAbove ? 'above' : 'below');
    const barFill = inZone ? '#00F5EA' : (isAbove ? 'url(#pl40HatchZ2High)' : '#0A84FF');
    const barStroke = inZone ? '' : (isAbove ? ' stroke="#FF9F0A" stroke-dasharray="3 2" stroke-width="1.1"' : ' stroke="#60A5FA" stroke-dasharray="2 2" stroke-width="1.1"');
    const bH = Math.max(6, (fc / maxFc) * plotH);
    const by = baselineY - bH;

    barsSVG += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bH.toFixed(1)}" rx="5" fill="${barFill}" fill-opacity="${isAbove ? '0.92' : '0.58'}"${barStroke} data-zone-state="${zoneState}" />`;

    const showBarText = cfg.isNarrow ? points.length <= 5 : points.length <= 8;
    if (showBarText) {
      const zoneGlyph = inZone ? '' : (isAbove ? '↑' : '↓');
      barsSVG += `<text x="${cx.toFixed(1)}" y="${Math.min(baselineY - 4, by + 13).toFixed(1)}" fill="#FFFFFF" font-size="8.2" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${Math.round(fc)}${zoneGlyph}</text>`;
    }

    const ef = Number(pt.ef) || 0;
    const ly = baselineY - ((ef - minEf) / Math.max(0.1, maxEf - minEf)) * plotH;
    efCoords.push({ x: cx, y: ly, val: ef, inZone });

    const showLabel = idx === 0 || idx === points.length - 1 || idx % cfg.xStride === 0;
    if (showLabel) {
      const safeLbl = escapeHtml(pt.label);
      if (cfg.rotateXLabels) {
        const lx = cx.toFixed(1);
        const lyTxt = (baselineY + 14).toFixed(1);
        labelsSVG += `<text x="${lx}" y="${lyTxt}" fill="#A1A1AA" font-size="${cfg.xFontSize}" font-family="SF Mono, monospace" text-anchor="end" transform="rotate(-35 ${lx} ${lyTxt})">${safeLbl}</text>`;
      } else {
        labelsSVG += `<text x="${cx.toFixed(1)}" y="${h - 7}" fill="#A1A1AA" font-size="${cfg.xFontSize}" font-family="SF Mono, monospace" text-anchor="middle">${safeLbl}</text>`;
      }
    }

    scrubberSVG += `<line class="chart-scrubber-line" data-idx="${idx}" x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${baselineY}" stroke="#FFFFFF" stroke-dasharray="2 2" stroke-width="1.2" opacity="0" />`;
    const hitW = Math.max(24, stepX);
    const hitX = Math.max(0, cx - hitW / 2);
    const ariaText = escapeHtml(`${pt.label}: v@FC-alvo ${ef.toFixed(2)} km/h, FC ${Math.round(fc)} bpm`);
    hitTargetsSVG += `<rect class="chart-hit-target" data-chart-id="${escapeHtml(chartId)}" data-idx="${idx}" x="${hitX.toFixed(1)}" y="${padT - 8}" width="${hitW.toFixed(1)}" height="${plotH + padB + 4}" fill="transparent" tabindex="0" role="graphics-symbol" aria-label="${ariaText}" />`;
  });

  const splinePath = buildMonotonicSplinePath(efCoords);
  const areaPath = buildMonotonicAreaPath(efCoords, baselineY);

  let dotsSVG = '';
  const showAllLabels = cfg.isNarrow ? points.length <= 5 : points.length <= 8;
  efCoords.forEach((c, idx) => {
    const ratioY = Math.max(0, Math.min(1, c.y / Math.max(1, h))).toFixed(3);
    dotsSVG += `<circle class="chart-active-dot" data-idx="${idx}" data-ratio-y="${ratioY}" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="8" fill="#A4FF00" fill-opacity="0.24" opacity="0" />`;
    dotsSVG += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.8" fill="#000" stroke="#A4FF00" stroke-width="2.4" />`;
    if (showAllLabels || idx === 0 || idx === points.length - 1) {
      dotsSVG += `<text x="${c.x.toFixed(1)}" y="${Math.max(13, c.y - 8).toFixed(1)}" fill="#A4FF00" font-size="8.6" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${c.val.toFixed(2).replace('.', ',')}</text>`;
    }
  });

  const yAxisSVG = buildYAxisScaleSVG({
    padL, padR, w, padT, baselineY,
    leftMaxLabel: formatYAxisTick(maxFc, '', 0),
    leftMinLabel: '0',
    rightMaxLabel: formatYAxisTick(maxEf, '', 1),
    rightMinLabel: formatYAxisTick(minEf, '', 1),
    rightColor: '#A4FF00',
    isNarrow: cfg.isNarrow
  });

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const chartAriaLabel = opts.ariaLabel || `Gráfico Zona 2 com ${points.length} pontos (${firstPt.label} a ${lastPt.label}): último v@FC-alvo ${(Number(lastPt.ef) || 0).toFixed(2)} km/h e FC ${Math.round(Number(lastPt.fc) || 0)} bpm`;

  return `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-full overflow-visible" role="img" aria-label="${escapeHtml(chartAriaLabel)}">
      <title>${escapeHtml(chartAriaLabel)}</title>
      <defs>
        <linearGradient id="pl40GradZ2Ef" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#A4FF00" stop-opacity="0.26" />
          <stop offset="100%" stop-color="#A4FF00" stop-opacity="0.01" />
        </linearGradient>
        <pattern id="pl40HatchZ2High" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#FF9F0A" fill-opacity="0.58" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#FFFFFF" stroke-opacity="0.38" stroke-width="1.5" />
        </pattern>
      </defs>
      ${gridLines}
      ${yAxisSVG}
      ${karvonenBandSVG}
      ${areaPath ? `<path d="${areaPath}" fill="url(#pl40GradZ2Ef)" />` : ''}
      ${barsSVG}
      ${scrubberSVG}
      ${efCoords.length > 1 ? `<path d="${splinePath}" fill="none" stroke="#A4FF00" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${dotsSVG}
      ${labelsSVG}
      ${hitTargetsSVG}
    </svg>
    <div class="chart-tooltip hidden dynamic-island-glass px-2.5 py-1.5 rounded-xl border border-white/15" data-chart-tooltip="${escapeHtml(chartId)}"></div>
  `;
}

// =========================================================================
// BIOIMPEDÂNCIA LENTE 1 (% MÚSCULO / % GORDURA + SPLINE PESO KG)
// =========================================================================
/**
 * @param {Array<Record<string, any>>} points
 * @param {string} emptyMsg
 * @param {{ viewportWidth?: number, chartId?: string, ariaLabel?: string }} [opts]
 */
function buildBioColumnsAndWeightLineSVG(points, emptyMsg, opts = {}) {
  if (!points || points.length === 0) {
    return `<div class="text-xs font-mono text-zinc-400 text-center">${escapeHtml(emptyMsg)}</div>`;
  }

  const vw = opts.viewportWidth || (typeof window !== 'undefined' ? window.innerWidth : 1024);
  const cfg = computeChartLayoutConfig(points.length, vw, true);
  const w = cfg.w;
  const h = cfg.rotateXLabels ? 194 : 182;
  const { padL, padR, padT, padB } = cfg;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const baselineY = padT + plotH;
  const chartId = opts.chartId || 'bio';

  const musVals = points.map(p => Number(p.muscle) || 0);
  const fatVals = points.map(p => Number(p.fat) || 0);
  const weightVals = points.map(p => Number(p.weight) || 0);

  const minPct = Math.max(0, Math.floor(Math.min(...musVals, ...fatVals) - 4));
  const maxPct = Math.ceil(Math.max(...musVals, ...fatVals) + 2);

  const minW = Math.min(...weightVals) - 1.2;
  const maxW = Math.max(...weightVals) + 0.8;

  let gridLines = '';
  for (let i = 0; i <= 2; i++) {
    const y = padT + (plotH / 2) * i;
    gridLines += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#2C2C2E" stroke-dasharray="3 3" stroke-width="1" />`;
  }

  const stepX = plotW / Math.max(1, points.length);
  const colPairW = Math.min(44, Math.max(9, stepX * 0.64));
  const singleColW = Math.max(4, (colPairW - 2) / 2);

  const colFontSize = cfg.isNarrow ? '8.5' : (points.length <= 8 ? '9.2' : '8.5');
  const weightFontSize = cfg.isNarrow ? '9.2' : (points.length <= 8 ? '10.0' : '9.2');

  let colsSVG = '';
  let labelsSVG = '';
  let scrubberSVG = '';
  let hitTargetsSVG = '';
  /** @type {Array<{ x: number, y: number, val: number }>} */
  const weightCoords = [];

  points.forEach((pt, idx) => {
    const cx = padL + stepX * idx + stepX / 2;

    const mRatio = Math.max(0.08, (pt.muscle - minPct) / Math.max(1, maxPct - minPct));
    const mH = mRatio * plotH;
    const mY = baselineY - mH;
    const mX = cx - singleColW - 1;

    const fRatio = Math.max(0.08, (pt.fat - minPct) / Math.max(1, maxPct - minPct));
    const fH = fRatio * plotH;
    const fY = baselineY - fH;
    const fX = cx + 1;

    colsSVG += `<rect x="${mX.toFixed(1)}" y="${mY.toFixed(1)}" width="${singleColW.toFixed(1)}" height="${mH.toFixed(1)}" rx="3" fill="#30D158" fill-opacity="0.85" data-series="muscle" />`;
    colsSVG += `<rect x="${fX.toFixed(1)}" y="${fY.toFixed(1)}" width="${singleColW.toFixed(1)}" height="${fH.toFixed(1)}" rx="3" fill="url(#pl40HatchFatPct)" stroke="#FA114F" stroke-width="0.9" data-series="fat" />`;

    const wRatio = (pt.weight - minW) / Math.max(0.5, maxW - minW);
    const wY = baselineY - wRatio * plotH;
    weightCoords.push({ x: cx, y: wY, val: pt.weight });

    const showColVals = cfg.isNarrow
      ? (points.length <= 4 || idx === 0 || idx === points.length - 1)
      : (points.length <= 8 || idx === 0 || idx === points.length - 1);
    const mLblY = Math.min(baselineY - 4, mY + 12);
    const fLblY = Math.min(baselineY - 4, fY + 12);
    if (showColVals) {
      if (Math.abs(mLblY - wY) > 18) {
        colsSVG += `<text x="${(mX + singleColW / 2).toFixed(1)}" y="${mLblY.toFixed(1)}" fill="#052E16" font-size="${colFontSize}" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${pt.muscle.toFixed(1).replace('.', ',')}</text>`;
      }
      if (Math.abs(fLblY - wY) > 18) {
        colsSVG += `<text x="${(fX + singleColW / 2).toFixed(1)}" y="${fLblY.toFixed(1)}" fill="#F5F5F7" font-size="${colFontSize}" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${pt.fat.toFixed(1).replace('.', ',')}</text>`;
      }
    }

    const safeLbl = escapeHtml(pt.label);
    if (cfg.rotateXLabels) {
      const lx = cx.toFixed(1);
      const lyTxt = (baselineY + 14).toFixed(1);
      labelsSVG += `<text x="${lx}" y="${lyTxt}" fill="#D4D4D8" font-size="${cfg.xFontSize}" font-weight="600" font-family="SF Mono, monospace" text-anchor="end" transform="rotate(-35 ${lx} ${lyTxt})">${safeLbl}</text>`;
    } else {
      labelsSVG += `<text x="${cx.toFixed(1)}" y="${h - 7}" fill="#D4D4D8" font-size="${cfg.xFontSize}" font-weight="600" font-family="SF Mono, monospace" text-anchor="middle">${safeLbl}</text>`;
    }

    scrubberSVG += `<line class="chart-scrubber-line" data-idx="${idx}" x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${baselineY}" stroke="#FFFFFF" stroke-dasharray="2 2" stroke-width="1.2" opacity="0" />`;
    const hitW = Math.max(20, stepX);
    const hitX = Math.max(0, cx - hitW / 2);
    const ariaText = escapeHtml(`${pt.label}: Músculo ${pt.muscle.toFixed(1)}%, Gordura ${pt.fat.toFixed(1)}%, Peso ${pt.weight.toFixed(1)} kg`);
    hitTargetsSVG += `<rect class="chart-hit-target" data-chart-id="${escapeHtml(chartId)}" data-idx="${idx}" x="${hitX.toFixed(1)}" y="${padT - 8}" width="${hitW.toFixed(1)}" height="${plotH + padB + 4}" fill="transparent" tabindex="0" role="graphics-symbol" aria-label="${ariaText}" />`;
  });

  const weightPath = buildMonotonicSplinePath(weightCoords);
  const weightArea = buildMonotonicAreaPath(weightCoords, baselineY);

  let weightDotsSVG = '';
  const showAllWeightLabels = cfg.isNarrow ? points.length <= 5 : points.length <= 12;
  weightCoords.forEach((c, idx) => {
    const ratioY = Math.max(0, Math.min(1, c.y / Math.max(1, h))).toFixed(3);
    weightDotsSVG += `<circle class="chart-active-dot" data-idx="${idx}" data-ratio-y="${ratioY}" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="7.5" fill="#00F5EA" fill-opacity="0.24" opacity="0" />`;
    weightDotsSVG += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="#000000" stroke="#00F5EA" stroke-width="2.3" />`;
    if (showAllWeightLabels || idx === 0 || idx === points.length - 1 || (!cfg.isNarrow && idx % 2 === 0)) {
      weightDotsSVG += `<text x="${c.x.toFixed(1)}" y="${Math.max(13, c.y - 7).toFixed(1)}" fill="#00F5EA" font-size="${weightFontSize}" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${c.val.toFixed(1).replace('.', ',')}kg</text>`;
    }
  });

  const yAxisSVG = buildYAxisScaleSVG({
    padL, padR, w, padT, baselineY,
    leftMaxLabel: formatYAxisTick(maxPct, '%', 0),
    leftMinLabel: formatYAxisTick(minPct, '%', 0),
    rightMaxLabel: formatYAxisTick(maxW, '', 1),
    rightMinLabel: formatYAxisTick(minW, '', 1),
    rightColor: '#00F5EA',
    isNarrow: cfg.isNarrow
  });

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const chartAriaLabel = opts.ariaLabel || `Gráfico de composição corporal com ${points.length} pontos (${firstPt.label} a ${lastPt.label}): último ${(Number(lastPt.muscle) || 0).toFixed(1)}% músculo, ${(Number(lastPt.fat) || 0).toFixed(1)}% gordura e ${(Number(lastPt.weight) || 0).toFixed(1)} kg`;

  return `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-full overflow-visible" role="img" aria-label="${escapeHtml(chartAriaLabel)}">
      <title>${escapeHtml(chartAriaLabel)}</title>
      <defs>
        <linearGradient id="pl40GradBioPct" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#00F5EA" stop-opacity="0.18" />
          <stop offset="100%" stop-color="#00F5EA" stop-opacity="0.01" />
        </linearGradient>
        <pattern id="pl40HatchFatPct" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#FA114F" fill-opacity="0.80" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#FFFFFF" stroke-opacity="0.34" stroke-width="1.6" />
        </pattern>
      </defs>
      ${gridLines}
      ${yAxisSVG}
      ${weightArea ? `<path d="${weightArea}" fill="url(#pl40GradBioPct)" />` : ''}
      ${colsSVG}
      ${scrubberSVG}
      ${weightCoords.length > 1 ? `<path d="${weightPath}" fill="none" stroke="#00F5EA" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${weightDotsSVG}
      ${labelsSVG}
      ${hitTargetsSVG}
    </svg>
    <div class="chart-tooltip hidden dynamic-island-glass px-2.5 py-1.5 rounded-xl border border-white/15" data-chart-tooltip="${escapeHtml(chartId)}"></div>
  `;
}

// =========================================================================
// BIOIMPEDÂNCIA LENTE 2 (MASSA MUSCULAR KG / GORDA KG + EWMA + VISCERAL/RM)
// =========================================================================
/**
 * @param {Array<Record<string, any>>} points
 * @param {string} emptyMsg
 * @param {{ viewportWidth?: number, chartId?: string, ariaLabel?: string }} [opts]
 */
function buildBioKgEwmaChartSVG(points, emptyMsg, opts = {}) {
  if (!points || points.length === 0) {
    return `<div class="text-xs font-mono text-zinc-400 text-center">${escapeHtml(emptyMsg)}</div>`;
  }

  const vw = opts.viewportWidth || (typeof window !== 'undefined' ? window.innerWidth : 1024);
  const cfg = computeChartLayoutConfig(points.length, vw, true);
  const w = cfg.w;
  const h = cfg.rotateXLabels ? 194 : 182;
  const { padL, padR, padT, padB } = cfg;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const baselineY = padT + plotH;
  const chartId = opts.chartId || 'bio-kg';

  const musKgVals = points.map(p => Number(p.muscleKg) || 0);
  const fatKgVals = points.map(p => Number(p.fatKg) || 0);
  const ewmaVals = points.map(p => Number(p.ewmaMuscleKg) || Number(p.muscleKg) || 0);

  const minKgCol = Math.max(0, Math.floor(Math.min(...musKgVals, ...fatKgVals) - 3));
  const maxKgCol = Math.ceil(Math.max(...musKgVals, ...fatKgVals) + 2);
  const minEwma = Math.min(...ewmaVals) - 0.6;
  const maxEwma = Math.max(...ewmaVals) + 0.5;

  let gridLines = '';
  for (let i = 0; i <= 2; i++) {
    const y = padT + (plotH / 2) * i;
    gridLines += `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#2C2C2E" stroke-dasharray="3 3" stroke-width="1" />`;
  }

  const stepX = plotW / Math.max(1, points.length);
  const colPairW = Math.min(44, Math.max(9, stepX * 0.64));
  const singleColW = Math.max(4, (colPairW - 2) / 2);
  const colFontSize = cfg.isNarrow ? '6.2' : (points.length <= 8 ? '7.4' : '6.4');

  let colsSVG = '';
  let labelsSVG = '';
  let scrubberSVG = '';
  let hitTargetsSVG = '';
  /** @type {Array<{ x: number, y: number, val: number }>} */
  const ewmaCoords = [];

  points.forEach((pt, idx) => {
    const cx = padL + stepX * idx + stepX / 2;
    const mKg = Number(pt.muscleKg) || 0;
    const fKg = Number(pt.fatKg) || 0;
    const eKg = Number(pt.ewmaMuscleKg) || mKg;

    const mRatio = Math.max(0.08, (mKg - minKgCol) / Math.max(1, maxKgCol - minKgCol));
    const mH = mRatio * plotH;
    const mY = baselineY - mH;
    const mX = cx - singleColW - 1;

    const fRatio = Math.max(0.08, (fKg - minKgCol) / Math.max(1, maxKgCol - minKgCol));
    const fH = fRatio * plotH;
    const fY = baselineY - fH;
    const fX = cx + 1;

    colsSVG += `<rect x="${mX.toFixed(1)}" y="${mY.toFixed(1)}" width="${singleColW.toFixed(1)}" height="${mH.toFixed(1)}" rx="3" fill="#30D158" fill-opacity="0.72" data-series="muscle" />`;
    colsSVG += `<rect x="${fX.toFixed(1)}" y="${fY.toFixed(1)}" width="${singleColW.toFixed(1)}" height="${fH.toFixed(1)}" rx="3" fill="url(#pl40HatchFatKg)" stroke="#FA114F" stroke-width="0.9" data-series="fat" />`;

    const showColVals = cfg.isNarrow
      ? (points.length <= 5 || idx === 0 || idx === points.length - 1)
      : (points.length <= 10 || idx === 0 || idx === points.length - 1);
    if (showColVals) {
      colsSVG += `<text x="${(mX + singleColW / 2).toFixed(1)}" y="${Math.min(baselineY - 4, mY + 11).toFixed(1)}" fill="#052E16" font-size="${colFontSize}" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${mKg.toFixed(1).replace('.', ',')}</text>`;
      colsSVG += `<text x="${(fX + singleColW / 2).toFixed(1)}" y="${Math.min(baselineY - 4, fY + 11).toFixed(1)}" fill="#FFFFFF" font-size="${colFontSize}" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${fKg.toFixed(1).replace('.', ',')}</text>`;
    }

    const eRatio = (eKg - minEwma) / Math.max(0.3, maxEwma - minEwma);
    const eY = baselineY - eRatio * plotH;
    ewmaCoords.push({ x: cx, y: eY, val: eKg });

    const safeLbl = escapeHtml(pt.label);
    if (cfg.rotateXLabels) {
      const lx = cx.toFixed(1);
      const lyTxt = (baselineY + 14).toFixed(1);
      labelsSVG += `<text x="${lx}" y="${lyTxt}" fill="#D4D4D8" font-size="${cfg.xFontSize}" font-weight="600" font-family="SF Mono, monospace" text-anchor="end" transform="rotate(-35 ${lx} ${lyTxt})">${safeLbl}</text>`;
    } else {
      labelsSVG += `<text x="${cx.toFixed(1)}" y="${h - 7}" fill="#D4D4D8" font-size="${cfg.xFontSize}" font-weight="600" font-family="SF Mono, monospace" text-anchor="middle">${safeLbl}</text>`;
    }

    scrubberSVG += `<line class="chart-scrubber-line" data-idx="${idx}" x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${baselineY}" stroke="#FFFFFF" stroke-dasharray="2 2" stroke-width="1.2" opacity="0" />`;
    const hitW = Math.max(20, stepX);
    const hitX = Math.max(0, cx - hitW / 2);
    const ariaText = escapeHtml(`${pt.label}: Músculo ${mKg.toFixed(2)} kg, Gordura ${fKg.toFixed(2)} kg, EWMA ${eKg.toFixed(2)} kg`);
    hitTargetsSVG += `<rect class="chart-hit-target" data-chart-id="${escapeHtml(chartId)}" data-idx="${idx}" x="${hitX.toFixed(1)}" y="${padT - 8}" width="${hitW.toFixed(1)}" height="${plotH + padB + 4}" fill="transparent" tabindex="0" role="graphics-symbol" aria-label="${ariaText}" />`;
  });

  const ewmaPath = buildMonotonicSplinePath(ewmaCoords);
  const ewmaArea = buildMonotonicAreaPath(ewmaCoords, baselineY);

  let dotsSVG = '';
  const showAllLabels = cfg.isNarrow ? points.length <= 5 : points.length <= 10;
  ewmaCoords.forEach((c, idx) => {
    const ratioY = Math.max(0, Math.min(1, c.y / Math.max(1, h))).toFixed(3);
    dotsSVG += `<circle class="chart-active-dot" data-idx="${idx}" data-ratio-y="${ratioY}" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="7.5" fill="#00F5EA" fill-opacity="0.24" opacity="0" />`;
    dotsSVG += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.6" fill="#000" stroke="#00F5EA" stroke-width="2.4" />`;
    if (showAllLabels || idx === 0 || idx === points.length - 1) {
      dotsSVG += `<text x="${c.x.toFixed(1)}" y="${Math.max(13, c.y - 7).toFixed(1)}" fill="#00F5EA" font-size="7.8" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${c.val.toFixed(1).replace('.', ',')}kg</text>`;
    }
  });

  const yAxisSVG = buildYAxisScaleSVG({
    padL, padR, w, padT, baselineY,
    leftMaxLabel: formatYAxisTick(maxKgCol, '', 0),
    leftMinLabel: formatYAxisTick(minKgCol, '', 0),
    rightMaxLabel: formatYAxisTick(maxEwma, '', 1),
    rightMinLabel: formatYAxisTick(minEwma, '', 1),
    rightColor: '#00F5EA',
    isNarrow: cfg.isNarrow
  });

  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const chartAriaLabel = opts.ariaLabel || `Gráfico de massa magra e EWMA com ${points.length} pontos (${firstPt.label} a ${lastPt.label}): último ${(Number(lastPt.muscleKg) || 0).toFixed(1)} kg músculo, ${(Number(lastPt.fatKg) || 0).toFixed(1)} kg gordura e EWMA ${(Number(lastPt.ewmaMuscleKg) || 0).toFixed(1)} kg`;

  return `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-full overflow-visible" role="img" aria-label="${escapeHtml(chartAriaLabel)}">
      <title>${escapeHtml(chartAriaLabel)}</title>
      <defs>
        <linearGradient id="pl40GradBioEwma" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#00F5EA" stop-opacity="0.24" />
          <stop offset="100%" stop-color="#00F5EA" stop-opacity="0.01" />
        </linearGradient>
        <pattern id="pl40HatchFatKg" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#FA114F" fill-opacity="0.74" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#FFFFFF" stroke-opacity="0.34" stroke-width="1.6" />
        </pattern>
      </defs>
      ${gridLines}
      ${yAxisSVG}
      ${ewmaArea ? `<path d="${ewmaArea}" fill="url(#pl40GradBioEwma)" />` : ''}
      ${colsSVG}
      ${scrubberSVG}
      ${ewmaCoords.length > 1 ? `<path d="${ewmaPath}" fill="none" stroke="#00F5EA" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${dotsSVG}
      ${labelsSVG}
      ${hitTargetsSVG}
    </svg>
    <div class="chart-tooltip hidden dynamic-island-glass px-2.5 py-1.5 rounded-xl border border-white/15" data-chart-tooltip="${escapeHtml(chartId)}"></div>
  `;
}

// =========================================================================
// HIPERTROFIA: INSPECTOR DRILL-DOWN POR MÁQUINA
// =========================================================================
/** @param {Array<HypertrophySession> | null | undefined} sessions @param {string} machineName */
function buildMachineDrilldownSeries(sessions, machineName) {
  const targetKey = String(machineName || '').trim().toLowerCase();
  if (!targetKey || !Array.isArray(sessions)) return [];

  /** @type {Array<{ dateISO: string, label: string, weight: number, reps: number, peak1RM: number, tonnage: number, setsCount: number, isPR: boolean }>} */
  const rows = [];
  let best1RM = 0;

  sessions.forEach(sess => {
    if (!sess || !sess.dateISO || !Array.isArray(sess.sets)) return;
    const matching = sess.sets.filter(s => String(s && s.machine || '').trim().toLowerCase() === targetKey);
    if (matching.length === 0) return;

    let maxW = 0;
    let bestRepsAtMaxW = 0;
    let maxRM = 0;
    let totalTon = 0;

    matching.forEach(s => {
      const w = Math.max(0, Number(s.weight) || 0);
      const r = Number(s.reps) || 0;
      const effW = typeof resolveEffectiveExerciseLoad === 'function' ? resolveEffectiveExerciseLoad(machineName, w) : w;
      const rm = typeof estimateExercise1RM === 'function' ? estimateExercise1RM(machineName, w, r, s.rir) : estimate1RM(w, r, s.rir);
      totalTon += effW * r;
      if (w > maxW || (w === maxW && r > bestRepsAtMaxW)) {
        maxW = w;
        bestRepsAtMaxW = r;
      }
      if (rm > maxRM) maxRM = rm;
    });

    if (maxRM > best1RM) best1RM = maxRM;
    const parts = sess.dateISO.split('-');
    rows.push({
      dateISO: sess.dateISO,
      label: parts.length === 3 ? `${parts[2]}/${parts[1]}` : sess.dateISO,
      weight: maxW,
      reps: bestRepsAtMaxW,
      peak1RM: Number(maxRM.toFixed(1)),
      tonnage: Math.round(totalTon),
      setsCount: matching.length,
      isPR: false
    });
  });

  rows.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  if (best1RM > 0) {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (Math.abs(rows[i].peak1RM - Number(best1RM.toFixed(1))) < 0.05) {
        rows[i].isPR = true;
        break;
      }
    }
  }
  return rows;
}
