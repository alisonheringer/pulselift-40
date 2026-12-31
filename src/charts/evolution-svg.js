// @ts-check
// PulseLift 40 - Clean "Evolução" SVG Charts & Dashboard Lens Renderers

/** @param {string} tone */
function evoBoxCls_(tone) {
  return tone === 'emerald' ? 'bg-iosEmerald/15 border-iosEmerald/40'
    : (tone === 'amber' ? 'bg-iosAmber/15 border-iosAmber/40' : (tone === 'red' ? 'bg-ringMove/15 border-ringMove/40' : 'bg-iosBlue/15 border-iosBlue/40'));
}

/** @param {string} tone */
function evoTextCls_(tone) {
  return tone === 'emerald' ? 'text-iosEmerald' : (tone === 'amber' ? 'text-iosAmber' : (tone === 'red' ? 'text-ringMoveText' : 'text-ringStand'));
}

/** @param {{ badge: string, tone: string, headline: string, detail?: string } | null | undefined} v */
function renderVerdictBannerHTML(v) {
  if (!v) return '';
  const box = evoBoxCls_(v.tone);
  const txt = evoTextCls_(v.tone);
  const det = v.detail ? `<p class="text-[11px] text-zinc-300 leading-snug mt-0.5">${escapeHtml(v.detail)}</p>` : '';
  return `<div class="rounded-xl border p-2.5 ${box}" data-evo-verdict="${escapeHtml(v.tone || 'blue')}"><div class="flex items-center gap-2 flex-wrap"><span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-mono font-bold uppercase tracking-wider shrink-0 ${box} ${txt}">${escapeHtml(v.badge)}</span><strong class="text-xs font-bold text-white leading-snug">${escapeHtml(v.headline)}</strong></div>${det}</div>`;
}

/** @param {Array<{ label: string, value: string, status: string, tone?: string }> | null | undefined} signals */
function renderThreeSignalsStripHTML(signals) {
  if (!Array.isArray(signals) || !signals.length) return '';
  const items = signals.slice(0, 3).map(s => `<div class="bg-black/45 rounded-xl px-2 py-2 border border-white/10 text-center min-w-0"><span class="text-[11px] uppercase tracking-wider text-zinc-400 block truncate">${escapeHtml(s.label)}</span><strong class="text-xs sm:text-sm font-mono font-extrabold text-white tabular-nums block truncate mt-0.5">${escapeHtml(s.value)}</strong><span class="text-[11px] font-mono font-bold ${evoTextCls_(s.tone || 'blue')} block truncate mt-0.5">${escapeHtml(s.status)}</span></div>`).join('');
  return `<div class="grid grid-cols-3 gap-1.5" data-evo-signals="3">${items}</div>`;
}

/** @param {Array<{ label: string, shortTag: string, detail: string, tone: string, kind: string }> | null | undefined} events */
function renderEvolutionEventsStripHTML(events) {
  if (!Array.isArray(events) || !events.length) return '';
  const chips = events.slice(-3).map(ev => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-mono ${evoBoxCls_(ev.tone)} ${evoTextCls_(ev.tone)}" title="${escapeHtml(ev.detail)}" data-evo-event-chip="${escapeHtml(ev.kind)}">${escapeHtml(ev.shortTag)} <span class="text-zinc-300">(${escapeHtml(ev.label)})</span></span>`).join('');
  return `<div class="flex items-center gap-1.5 flex-wrap pt-0.5" data-evo-events-bar="true"><span class="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">Eventos:</span>${chips}</div>`;
}

/**
 * Clean 1-axis evolution SVG (discrete dots + EWMA spline + optional reference lines + context event markers + 1:1 scrubbing).
 * @param {Array<{ label: string, rawValue: number, ewmaValue: number, isPR?: boolean, isEstimated?: boolean }>} points
 * @param {{ chartId?: string, emptyText?: string, lineColor?: string, unit?: string, decimals?: number, refLines?: Array<{ value: number, label: string, color: string }>, events?: Array<{ index: number, kind: string, tone: string, shortTag: string }>, gradId?: string }} [config]
 */
function buildSingleLineEvolutionSVG(points, config) {
  const cfg = config || {};
  if (!Array.isArray(points) || !points.length) {
    return `<div class="text-xs text-zinc-400 font-mono text-center py-8 px-4">${escapeHtml(cfg.emptyText || 'Sem dados suficientes neste período.')}</div>`;
  }
  const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1024;
  const lay = computeChartLayoutConfig(points.length, vw, false);
  const evList = Array.isArray(cfg.events) ? cfg.events.slice(-4) : [];
  const hasEv = evList.length > 0;
  const w = lay.w, h = (lay.rotateXLabels ? 204 : 188) + (hasEv ? 10 : 0), padL = lay.isNarrow ? 34 : 42, padR = lay.isNarrow ? 16 : 24, padT = hasEv ? 30 : 22, padB = lay.rotateXLabels ? 42 : 28;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  const color = cfg.lineColor || '#A4FF00', unit = cfg.unit || '', dec = Number.isFinite(Number(cfg.decimals)) ? Number(cfg.decimals) : 1;
  const refs = Array.isArray(cfg.refLines) ? cfg.refLines : [];
  const gradId = cfg.gradId || `pl40EvoGrad_${cfg.chartId || 's'}`;

  /** @type {number[]} */
  const vals = [];
  points.forEach(p => { vals.push(Number(p.rawValue), Number(p.ewmaValue)); });
  const dMin = Math.min(...vals), dSpan = Math.max(1, Math.max(...vals) - dMin);
  refs.forEach(rf => { if (Number.isFinite(rf.value) && Math.abs(rf.value - dMin) <= Math.max(12, dSpan * 3)) vals.push(rf.value); });
  const rMin = Math.min(...vals), rMax = Math.max(...vals), pad = Math.max(dec === 0 ? 2 : 0.8, (rMax - rMin) * 0.18);
  const minY = rMin - pad, maxY = rMax + pad, spanY = Math.max(0.1, maxY - minY);
  const yFor = (/** @type {number} */ v) => padT + plotH - ((v - minY) / spanY) * plotH;
  const n = points.length, stepX = plotW / Math.max(1, n);
  const ewC = points.map((p, i) => ({ x: n === 1 ? padL + plotW / 2 : padL + (i + 0.5) * stepX, y: yFor(Number(p.ewmaValue)) }));
  const rawC = points.map((p, i) => ({ x: ewC[i].x, y: yFor(Number(p.rawValue)) }));

  let grid = '', refSvg = '', evSvg = '', dots = '', xLbl = '', hits = '';
  [minY, (minY + maxY) / 2, maxY].forEach(v => {
    const yy = yFor(v).toFixed(1);
    grid += `<line x1="${padL}" y1="${yy}" x2="${w - padR}" y2="${yy}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 3" stroke-width="1" /><text x="${padL - 5}" y="${(yFor(v) + 3).toFixed(1)}" fill="#A1A1AA" font-size="9.5" font-family="SF Mono, monospace" text-anchor="end">${v.toFixed(dec).replace('.', ',')}</text>`;
  });
  refs.forEach(rf => {
    if (!Number.isFinite(rf.value) || rf.value < minY || rf.value > maxY) return;
    const yy = yFor(rf.value);
    refSvg += `<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${w - padR}" y2="${yy.toFixed(1)}" stroke="${escapeHtml(rf.color)}" stroke-opacity="0.45" stroke-dasharray="4 3" stroke-width="1.2" data-evo-ref="${escapeHtml(rf.label)}" /><text x="${w - padR - 2}" y="${(yy - 3).toFixed(1)}" fill="${escapeHtml(rf.color)}" fill-opacity="0.88" font-size="9" font-weight="700" font-family="SF Mono, monospace" text-anchor="end">${escapeHtml(rf.label)}</text>`;
  });
  let lastEvLblX = -999;
  evList.forEach(ev => {
    const pt = rawC[ev.index];
    if (!pt) return;
    const evCol = ev.tone === 'emerald' ? '#30D158' : (ev.tone === 'amber' ? '#FFB340' : '#00F5EA');
    const cx = pt.x;
    evSvg += `<line x1="${cx.toFixed(1)}" y1="${(padT - 8).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${pt.y.toFixed(1)}" stroke="${evCol}" stroke-opacity="0.45" stroke-dasharray="2 2" stroke-width="1.2" data-evo-event="${escapeHtml(ev.kind)}" /><circle cx="${cx.toFixed(1)}" cy="${(padT - 8).toFixed(1)}" r="2.8" fill="${evCol}" />`;
    if (cx - lastEvLblX >= 56) {
      const anchor = cx > w - padR - 36 ? 'end' : (cx < padL + 36 ? 'start' : 'middle');
      evSvg += `<text x="${cx.toFixed(1)}" y="${(padT - 14).toFixed(1)}" fill="${evCol}" font-size="8.5" font-weight="700" font-family="SF Mono, monospace" text-anchor="${anchor}">${escapeHtml(ev.shortTag)}</text>`;
      lastEvLblX = cx;
    }
  });

  const spline = buildMonotonicSplinePath(ewC);
  const area = n >= 2 ? buildMonotonicAreaPath(ewC, padT + plotH) : '';
  let scrub = '';
  points.forEach((pt, i) => {
    const cx = rawC[i].x, cyR = rawC[i].y, cyE = ewC[i].y;
    const rY = Math.max(0, Math.min(1, cyE / Math.max(1, h))).toFixed(3);
    scrub += `<line class="chart-scrubber-line" data-idx="${i}" x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" stroke="#FFFFFF" stroke-dasharray="2 2" stroke-width="1.2" opacity="0" />`;
    dots += `<circle class="chart-active-dot" data-idx="${i}" data-ratio-y="${rY}" cx="${cx.toFixed(1)}" cy="${cyE.toFixed(1)}" r="8" fill="${color}" fill-opacity="0.25" opacity="0" />`;
    dots += `<circle cx="${cx.toFixed(1)}" cy="${cyR.toFixed(1)}" r="3.4" fill="${pt.isEstimated ? '#000' : color}" stroke="${color}" stroke-width="1.8" opacity="0.85" />`;
    if (pt.isPR) {
      const r = 5.2;
      dots += `<polygon points="${cx.toFixed(1)},${(cyR - r).toFixed(1)} ${(cx + r).toFixed(1)},${cyR.toFixed(1)} ${cx.toFixed(1)},${(cyR + r).toFixed(1)} ${(cx - r).toFixed(1)},${cyR.toFixed(1)}" fill="#A4FF00" stroke="#000" stroke-width="1.4" data-evo-pr="true" />`;
    }
    if (i === n - 1) {
      dots += `<circle cx="${cx.toFixed(1)}" cy="${cyE.toFixed(1)}" r="4.5" fill="#000" stroke="${color}" stroke-width="2.6" /><text x="${Math.min(w - padR, cx).toFixed(1)}" y="${Math.max(12, cyE - 9).toFixed(1)}" fill="${color}" font-size="10.5" font-weight="800" font-family="SF Mono, monospace" text-anchor="end">${escapeHtml(`${Number(pt.ewmaValue).toFixed(dec).replace('.', ',')}${unit}`)}</text>`;
    }
    if (i === 0 || i === n - 1 || i % lay.xStride === 0) {
      const ly = h - (lay.rotateXLabels ? 10 : 8);
      xLbl += lay.rotateXLabels
        ? `<text x="${cx.toFixed(1)}" y="${ly}" fill="#A1A1AA" font-size="${lay.xFontSize}" font-family="SF Mono, monospace" text-anchor="end" transform="rotate(-35 ${cx.toFixed(1)} ${ly})">${escapeHtml(pt.label)}</text>`
        : `<text x="${cx.toFixed(1)}" y="${ly}" fill="#A1A1AA" font-size="${lay.xFontSize}" font-family="SF Mono, monospace" text-anchor="middle">${escapeHtml(pt.label)}</text>`;
    }
    hits += `<rect class="chart-hit-target cursor-pointer" data-idx="${i}" x="${Math.max(padL, cx - stepX / 2).toFixed(1)}" y="${padT}" width="${Math.max(18, stepX).toFixed(1)}" height="${plotH}" fill="transparent" />`;
  });

  return `<div class="relative w-full h-full flex items-center justify-center" data-evo-chart="${escapeHtml(cfg.chartId || 's')}"><div data-chart-tooltip class="hidden pointer-events-none absolute top-2 left-2 z-20 bg-black/90 border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-zinc-200 shadow-lg max-w-[85%]"></div><svg viewBox="0 0 ${w} ${h}" class="w-full h-full overflow-visible" role="img" aria-label="Gráfico de evolução em linha única"><defs><linearGradient id="${escapeHtml(gradId)}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="${escapeHtml(color)}" stop-opacity="0.28" /><stop offset="100%" stop-color="${escapeHtml(color)}" stop-opacity="0.01" /></linearGradient></defs>${grid}${refSvg}${evSvg}${scrub}${area ? `<path d="${area}" fill="url(#${escapeHtml(gradId)})" />` : ''}${n >= 2 ? `<path d="${spline}" fill="none" stroke="${escapeHtml(color)}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />` : ''}${dots}${xLbl}${hits}</svg></div>`;
}

/**
 * Clean 2-line trend chart without bars for Body Recomposition (Muscle kg vs. Fat kg EWMA + context event markers).
 * @param {Array<{ label: string, ewmaMuscleKg: number, ewmaFatKg: number, muscleKg: number, fatKg: number }>} points
 * @param {{ chartId?: string, emptyText?: string, events?: Array<{ index: number, kind: string, tone: string, shortTag: string }> }} [config]
 */
function buildDualTrendLinesSVG(points, config) {
  const cfg = config || {};
  if (!Array.isArray(points) || !points.length) {
    return `<div class="text-xs text-zinc-400 font-mono text-center py-8 px-4">${escapeHtml(cfg.emptyText || 'Sem pesagens suficientes neste período.')}</div>`;
  }
  const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1024;
  const lay = computeChartLayoutConfig(points.length, vw, false);
  const evList = Array.isArray(cfg.events) ? cfg.events.slice(-4) : [];
  const hasEv = evList.length > 0;
  const w = lay.w, h = (lay.rotateXLabels ? 210 : 194) + (hasEv ? 10 : 0), padL = lay.isNarrow ? 34 : 42, padR = lay.isNarrow ? 18 : 26, padT = hasEv ? 30 : 22, padB = lay.rotateXLabels ? 42 : 28;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  const vals = points.flatMap(p => [Number(p.ewmaMuscleKg), Number(p.ewmaFatKg)]);
  const rMin = Math.min(...vals), rMax = Math.max(...vals), pad = Math.max(0.8, (rMax - rMin) * 0.22);
  const minY = Math.max(0, rMin - pad), maxY = rMax + pad, spanY = Math.max(0.5, maxY - minY);
  const yFor = (/** @type {number} */ v) => padT + plotH - ((v - minY) / spanY) * plotH;
  const n = points.length, stepX = plotW / Math.max(1, n);
  const mC = points.map((p, i) => ({ x: n === 1 ? padL + plotW / 2 : padL + (i + 0.5) * stepX, y: yFor(Number(p.ewmaMuscleKg)) }));
  const fC = points.map((p, i) => ({ x: mC[i].x, y: yFor(Number(p.ewmaFatKg)) }));

  let grid = '', evSvg = '', scrub = '', dots = '', xLbl = '', hits = '';
  [minY, (minY + maxY) / 2, maxY].forEach(v => {
    const yy = yFor(v).toFixed(1);
    grid += `<line x1="${padL}" y1="${yy}" x2="${w - padR}" y2="${yy}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 3" stroke-width="1" /><text x="${padL - 5}" y="${(yFor(v) + 3).toFixed(1)}" fill="#A1A1AA" font-size="9.5" font-family="SF Mono, monospace" text-anchor="end">${v.toFixed(1).replace('.', ',')}</text>`;
  });
  let lastEvLblX = -999;
  evList.forEach(ev => {
    const mp = mC[ev.index], fp = fC[ev.index];
    if (!mp || !fp) return;
    const evCol = ev.tone === 'emerald' ? '#30D158' : (ev.tone === 'amber' ? '#FFB340' : '#00F5EA');
    const cx = mp.x, topY = Math.min(mp.y, fp.y);
    evSvg += `<line x1="${cx.toFixed(1)}" y1="${(padT - 8).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${topY.toFixed(1)}" stroke="${evCol}" stroke-opacity="0.45" stroke-dasharray="2 2" stroke-width="1.2" data-evo-event="${escapeHtml(ev.kind)}" /><circle cx="${cx.toFixed(1)}" cy="${(padT - 8).toFixed(1)}" r="2.8" fill="${evCol}" />`;
    if (cx - lastEvLblX >= 56) {
      const anchor = cx > w - padR - 36 ? 'end' : (cx < padL + 36 ? 'start' : 'middle');
      evSvg += `<text x="${cx.toFixed(1)}" y="${(padT - 14).toFixed(1)}" fill="${evCol}" font-size="8.5" font-weight="700" font-family="SF Mono, monospace" text-anchor="${anchor}">${escapeHtml(ev.shortTag)}</text>`;
      lastEvLblX = cx;
    }
  });
  points.forEach((pt, i) => {
    const cx = mC[i].x, yM = mC[i].y, yF = fC[i].y;
    const rY = Math.max(0, Math.min(1, Math.min(yM, yF) / Math.max(1, h))).toFixed(3);
    scrub += `<line class="chart-scrubber-line" data-idx="${i}" x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" stroke="#FFFFFF" stroke-dasharray="2 2" stroke-width="1.2" opacity="0" />`;
    dots += `<circle class="chart-active-dot" data-idx="${i}" data-ratio-y="${rY}" cx="${cx.toFixed(1)}" cy="${yM.toFixed(1)}" r="7.5" fill="#30D158" fill-opacity="0.25" opacity="0" /><circle class="chart-active-dot" data-idx="${i}" data-ratio-y="${rY}" cx="${cx.toFixed(1)}" cy="${yF.toFixed(1)}" r="7.5" fill="#FF5C85" fill-opacity="0.25" opacity="0" />`;
    dots += `<circle cx="${cx.toFixed(1)}" cy="${yM.toFixed(1)}" r="3.2" fill="#30D158" stroke="#000" stroke-width="1.4" /><circle cx="${cx.toFixed(1)}" cy="${yF.toFixed(1)}" r="3.2" fill="#FF5C85" stroke="#000" stroke-width="1.4" />`;
    if (i === n - 1) {
      const mY = Math.max(11, Math.min(h - padB - 4, Math.abs(yM - yF) < 16 ? (yM <= yF ? yM - 10 : yM + 14) : yM - 8));
      const fY = Math.max(11, Math.min(h - padB - 4, Math.abs(yM - yF) < 16 ? (yF < yM ? yF - 10 : yF + 14) : yF - 8));
      dots += `<text x="${Math.min(w - padR, cx).toFixed(1)}" y="${mY.toFixed(1)}" fill="#30D158" font-size="10" font-weight="800" font-family="SF Mono, monospace" text-anchor="end">M ${pt.ewmaMuscleKg.toFixed(1).replace('.', ',')}kg</text><text x="${Math.min(w - padR, cx).toFixed(1)}" y="${fY.toFixed(1)}" fill="#FF5C85" font-size="10" font-weight="800" font-family="SF Mono, monospace" text-anchor="end">G ${pt.ewmaFatKg.toFixed(1).replace('.', ',')}kg</text>`;
    }
    if (i === 0 || i === n - 1 || i % lay.xStride === 0) {
      const ly = h - (lay.rotateXLabels ? 10 : 8);
      xLbl += lay.rotateXLabels
        ? `<text x="${cx.toFixed(1)}" y="${ly}" fill="#A1A1AA" font-size="${lay.xFontSize}" font-family="SF Mono, monospace" text-anchor="end" transform="rotate(-35 ${cx.toFixed(1)} ${ly})">${escapeHtml(pt.label)}</text>`
        : `<text x="${cx.toFixed(1)}" y="${ly}" fill="#A1A1AA" font-size="${lay.xFontSize}" font-family="SF Mono, monospace" text-anchor="middle">${escapeHtml(pt.label)}</text>`;
    }
    hits += `<rect class="chart-hit-target cursor-pointer" data-idx="${i}" x="${Math.max(padL, cx - stepX / 2).toFixed(1)}" y="${padT}" width="${Math.max(18, stepX).toFixed(1)}" height="${plotH}" fill="transparent" />`;
  });

  return `<div class="relative w-full h-full flex items-center justify-center" data-evo-chart="${escapeHtml(cfg.chartId || 'bio')}"><div data-chart-tooltip class="hidden pointer-events-none absolute top-2 left-2 z-20 bg-black/90 border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-zinc-200 shadow-lg max-w-[85%]"></div><svg viewBox="0 0 ${w} ${h}" class="w-full h-full overflow-visible" role="img" aria-label="Tendência de músculo e gordura em kg">${grid}${evSvg}${scrub}${n >= 2 ? `<path d="${buildMonotonicSplinePath(mC)}" fill="none" stroke="#30D158" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" /><path d="${buildMonotonicSplinePath(fC)}" fill="none" stroke="#FF5C85" stroke-width="2.4" stroke-dasharray="5 3" stroke-linecap="round" stroke-linejoin="round" />` : ''}${dots}${xLbl}${hits}</svg></div>`;
}

/**
 * Syncs top "Resumo em 1 Olhar" clickable traffic-light pills.
 * @param {string} periodKey @param {Array<HypertrophySession>} hipCurr @param {Array<HiitSession>} hiitCurr @param {Array<Z2Session>} z2Curr @param {Array<BioEntry>} bioCurr
 */
function renderDashboardExecutiveStrip(periodKey, hipCurr, hiitCurr, z2Curr, bioCurr) {
  const p = getUserProfile();
  const hSrc = hipCurr.length ? hipCurr : (dashboardData.hypertrophySessions || []);
  const hV = computeStrengthVerdict(buildStrengthEvolutionSeries(hSrc, '', periodKey), hSrc, dashboardData.hypertrophySessions || [], '');
  let cHiit = hiitCurr, cZ2 = z2Curr;
  let cSer = buildCardioVo2EvolutionSeries(cHiit, cZ2, periodKey, p);
  if (!cSer.points.length) {
    cHiit = dashboardData.hiitSessions || [];
    cZ2 = dashboardData.z2Sessions || [];
    cSer = buildCardioVo2EvolutionSeries(cHiit, cZ2, '12m', p);
  }
  const cV = computeCardioVerdict(cSer, cHiit, cZ2, p);
  const bSrc = bioCurr.length ? bioCurr : (dashboardData.bioHistory || []);
  const bV = computeBodyRecompVerdict(buildBodyRecompEvolutionSeries(bSrc, periodKey), bSrc, p);

  buildDashboardExecutiveVerdict(hV, cV, bV).forEach(it => {
    const el = document.getElementById(`dashExecPill-${it.key}`);
    if (!el) return;
    const cls = it.tone === 'emerald' ? 'border-iosEmerald/40 bg-iosEmerald/10' : (it.tone === 'amber' ? 'border-iosAmber/40 bg-iosAmber/10' : 'border-white/10 bg-black/45');
    el.className = `text-left p-2 rounded-xl hover:bg-iosInput border transition-ui active:scale-[0.97] min-w-0 ${cls}`;
    const bEl = el.querySelector('[data-exec-badge]'), sEl = el.querySelector('[data-exec-sub]');
    if (bEl) { bEl.className = `text-[11px] font-mono font-bold block truncate ${evoTextCls_(it.tone)}`; bEl.textContent = it.badge; }
    if (sEl) sEl.textContent = it.summary;
  });
}

/**
 * Renders Strength card in "Evolução" lens (General Base 100 or Single Machine).
 * @param {string} periodKey @param {Array<HypertrophySession>} hipCurr @param {string} selectedMachine @param {(id: string, txt: string) => void} setTxt
 */
function renderDashboardHipEvolutionLens(periodKey, hipCurr, selectedMachine, setTxt) {
  const src = hipCurr.length ? hipCurr : (dashboardData.hypertrophySessions || []);
  const ser = buildStrengthEvolutionSeries(src, selectedMachine, periodKey);
  const ver = computeStrengthVerdict(ser, src, dashboardData.hypertrophySessions || [], selectedMachine);
  const last = ser.points[ser.points.length - 1] || null;
  if (selectedMachine) {
    setTxt('dashHipCardTitle', `Força • ${selectedMachine}`);
    setTxt('dashHipMainVal', last?.weight != null ? `${last.weight} kg × ${last.reps} reps` : 'Sem registros');
    setTxt('dashHipSubVal', last ? `1RM: ${fmtBr_(last.rawValue)} kg • PR: ${fmtBr_(ser.peakValue || last.rawValue)} kg` : selectedMachine);
    setTxt('dashHipDeltaBadge', ser.deltaPct !== null ? `${fmtSgn_(ser.deltaPct)}% 1RM` : ver.badge);
  } else {
    setTxt('dashHipCardTitle', 'Força • Evolução Geral');
    setTxt('dashHipMainVal', ser.deltaPct !== null ? `${fmtSgn_(ser.deltaPct)}% Força` : (ser.sessionsCount ? `${ser.sessionsCount} treino(s)` : 'Sem registros'));
    setTxt('dashHipSubVal', ser.points.length ? `Base 100 → ${fmtBr_(ser.latestValue || 100)} • ${ser.totalPRs} PR(s) • ${ser.sessionsCount} dia(s)` : 'Aguardando sessões');
    setTxt('dashHipDeltaBadge', ver.badge);
  }
  setTxt('dashHipAxisLabel', ser.granularityLabel);
  const vEl = document.getElementById('dashHipVerdictArea');
  if (vEl) { vEl.classList.remove('hidden'); vEl.innerHTML = renderVerdictBannerHTML(ver) + renderThreeSignalsStripHTML(ver.signals) + renderEvolutionEventsStripHTML(ser.events); }
  const leg = document.getElementById('dashHipLegend');
  if (leg) leg.innerHTML = `<span class="flex items-center gap-1"><span class="w-3 h-0.5 bg-ringMoveText inline-block"></span>${selectedMachine ? 'Tendência 1RM (kg)' : 'Índice Força (Base 100)'}</span><span class="flex items-center gap-1 text-ringExercise"><span aria-hidden="true">◆</span>PR</span>`;
  const ch = document.getElementById('dashChartHipertrofia');
  if (ch) {
    const evByIdx = new Map((ser.events || []).map(ev => [ev.index, ev]));
    ch.innerHTML = buildSingleLineEvolutionSVG(ser.points, { chartId: 'hip', lineColor: '#FF5C85', unit: selectedMachine ? ' kg' : '', decimals: 1, emptyText: selectedMachine ? `Sem registros de ${selectedMachine}.` : 'Sem treinos de força no período.', refLines: selectedMachine ? [] : [{ value: 100, label: 'Base 100', color: '#A1A1AA' }], events: ser.events });
    bindDashboardChartInteractions(ch, 'hip', ser.points.map((pt, i) => {
      const ev = evByIdx.get(i);
      const rows = selectedMachine
        ? [{ label: 'Carga', value: pt.weight != null ? `${pt.weight}kg × ${pt.reps}r` : '—', color: '#FF5C85' }, { label: '1RM', value: `${fmtBr_(pt.rawValue)} kg`, color: '#00F5EA' }, { label: 'Tendência', value: `${fmtBr_(pt.ewmaValue)} kg`, color: '#A4FF00' }]
        : [{ label: 'Índice', value: fmtBr_(pt.rawValue), color: '#FF5C85' }, { label: 'Tendência', value: fmtBr_(pt.ewmaValue), color: '#A4FF00' }, { label: 'Máquinas', value: `${pt.machinesCount}${pt.prCount ? ` • ${pt.prCount} PR` : ''}`, color: '#00F5EA' }];
      if (ev) rows.push({ label: 'Evento', value: ev.shortTag, color: ev.tone === 'emerald' ? '#30D158' : '#FFB340' });
      return { title: `${pt.label}${pt.isPR ? ' ★ PR' : ''}`, ratioX: (i + 0.5) / Math.max(1, ser.points.length), rows };
    }), { readoutId: 'dashHipLiveReadout' });
  }
  const al = document.getElementById('dashAlertsHipertrofia');
  const stag = typeof detectMachineStagnation === 'function' ? detectMachineStagnation(dashboardData.hypertrophySessions, 3) : [];
  const list = [];
  if (selectedMachine) {
    const one = stag.find(m => m.machine.toLowerCase() === selectedMachine.toLowerCase());
    if (one) list.push({ tone: 'amber', icon: 'alert-octagon', title: `Estagnação em ${selectedMachine}`, text: `Próximo passo: ${one.actionHint}.` });
  } else if (stag.length) {
    list.push({ tone: stag.length >= 3 ? 'red' : 'amber', icon: 'alert-octagon', title: `Estagnação em ${stag.length} máquina(s)`, text: `${stag.slice(0, 3).map(m => m.machine).join(', ')}. ${stag[0].actionHint}.` });
  }
  if (al) al.innerHTML = renderAlertBoxesHTML(list);
}

/**
 * Renders Cardio card in "Evolução" lens (VO2max EWMA over FRIEND 2022 bands).
 * @param {string} periodKey @param {Array<HiitSession>} hiitCurr @param {Array<Z2Session>} z2Curr @param {KarvonenZones} zones @param {(id: string, txt: string) => void} setTxt
 */
function renderDashboardCardioEvolutionLens(periodKey, hiitCurr, z2Curr, zones, setTxt) {
  const p = getUserProfile();
  let cHiit = hiitCurr, cZ2 = z2Curr;
  let ser = buildCardioVo2EvolutionSeries(cHiit, cZ2, periodKey, p), usedFull = false;
  if (!ser.points.length) {
    cHiit = dashboardData.hiitSessions || [];
    cZ2 = dashboardData.z2Sessions || [];
    ser = buildCardioVo2EvolutionSeries(cHiit, cZ2, '12m', p);
    usedFull = ser.points.length > 0;
  }
  const ver = computeCardioVerdict(ser, cHiit, cZ2, p);
  const pre = ser.source === 'estimated' ? '~' : '', pct = ser.friend?.available ? ser.friend.percentile : null;
  setTxt('dashCardioCardTitle', 'Cardio • Evolução do Fôlego (VO2)');
  setTxt('dashCardioMainVal', ser.latestVo2 !== null ? `${pre}${fmtBr_(ser.latestVo2)} ml/kg` : 'Sem VO2');
  const sub = [];
  if (ser.peakVo2 !== null) sub.push(`Pico: ${fmtBr_(ser.peakVo2)}`);
  if (pct !== null) sub.push(pct >= 55 ? `Top ${Math.max(1, 100 - pct)}%` : `P${pct} FRIEND`);
  sub.push(`${cHiit.length}x 4x4 / ${cZ2.length}x Z2`);
  setTxt('dashCardioSubVal', sub.join(' • '));
  setTxt('dashCardioDeltaBadge', ser.deltaEwma !== null ? `${fmtSgn_(ser.deltaEwma)} ml/kg${usedFull ? ' (hist.)' : ' (EWMA)'}` : ver.badge);
  setTxt('dashCardioAxisLabel', ser.granularityLabel);
  const vEl = document.getElementById('dashCardioVerdictArea');
  if (vEl) { vEl.classList.remove('hidden'); vEl.innerHTML = renderVerdictBannerHTML(ver) + renderThreeSignalsStripHTML(ver.signals) + renderEvolutionEventsStripHTML(ser.events); }
  const leg = document.getElementById('dashCardioLegend');
  if (leg) leg.innerHTML = `<span class="flex items-center gap-1"><span class="w-3 h-0.5 bg-ringExercise inline-block"></span>Tendência VO2 (EWMA)</span><span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-ringExercise inline-block"></span>${ser.source === 'garmin' ? 'Garmin (4x4 + Z2)' : 'Estimativa 4x4'}</span>`;
  const ch = document.getElementById('dashChartCardio');
  if (ch) {
    const fb = ser.friendBands;
    const refs = fb?.available ? [{ value: fb.p50, label: `Média (${fmtBr_(fb.p50)})`, color: '#A1A1AA' }, { value: fb.p70, label: `Excelente (${fmtBr_(fb.p70)})`, color: '#00F5EA' }, { value: fb.p90, label: `Top 10% (${fmtBr_(fb.p90)})`, color: '#30D158' }] : [];
    const evByIdx = new Map((ser.events || []).map(ev => [ev.index, ev]));
    ch.innerHTML = buildSingleLineEvolutionSVG(ser.points, { chartId: 'cardio', lineColor: '#A4FF00', unit: ' ml/kg', decimals: 1, emptyText: 'Sem histórico de VO2 neste período.', refLines: refs, events: ser.events });
    bindDashboardChartInteractions(ch, 'cardio', ser.points.map((pt, i) => {
      const ev = evByIdx.get(i);
      const rows = [{ label: pt.isEstimated ? 'VO2 Est.' : 'VO2 Garmin', value: `${pt.isEstimated ? '~' : ''}${fmtBr_(pt.rawValue)} ml/kg`, color: '#A4FF00' }, { label: 'Tendência', value: `${fmtBr_(pt.ewmaValue)} ml/kg`, color: '#30D158' }, { label: 'Corridas', value: `${pt.count}x`, color: '#00F5EA' }];
      if (ev) rows.push({ label: 'Evento', value: ev.shortTag, color: ev.tone === 'emerald' ? '#30D158' : '#FFB340' });
      return { title: `${pt.label} • ${pt.typeTag}`, ratioX: (i + 0.5) / Math.max(1, ser.points.length), rows };
    }), { readoutId: 'dashCardioLiveReadout' });
  }
  const al = document.getElementById('dashAlertsCardio');
  const z2c = typeof summarizeZone2Compliance === 'function' ? summarizeZone2Compliance(cZ2, p) : null;
  if (al) al.innerHTML = renderAlertBoxesHTML(z2c?.validCount && z2c.thresholdCount > 0 ? [{ tone: 'amber', icon: 'wind', title: `${z2c.thresholdCount} corrida(s) passaram da Zona 2`, text: `Mantenha rodagens leves entre ${zones.z2Min} e ${zones.z2Max} bpm.` }] : []);
}

/**
 * Renders Bioimpedance card in "Evolução" lens (2 clean EWMA kg lines + Recomp semaphore).
 * @param {string} periodKey @param {Array<BioEntry>} bioCurr @param {UserProfile} profile @param {(id: string, txt: string) => void} setTxt
 */
function renderDashboardBioEvolutionLens(periodKey, bioCurr, profile, setTxt) {
  const src = bioCurr.length ? bioCurr : (dashboardData.bioHistory || []);
  const ser = buildBodyRecompEvolutionSeries(src, periodKey);
  const ver = computeBodyRecompVerdict(ser, src, profile);
  const lat = ser.latest;
  setTxt('dashBioCardTitle', 'Corpo • Evolução & Recomposição');
  setTxt('dashBioMainVal', lat ? `${fmtBr_(lat.ewmaMuscleKg)} kg Músculo` : 'Sem registros');
  setTxt('dashBioSubVal', lat ? `Gordura: ${fmtBr_(lat.ewmaFatKg)} kg • Peso: ${fmtBr_(lat.weight)} kg (${ser.count} leit.)` : 'Aguardando sincronização');
  setTxt('dashBioDeltaBadge', ver.badge);
  setTxt('dashBioAxisLabel', ser.granularityLabel);
  const vEl = document.getElementById('dashBioVerdictArea');
  if (vEl) { vEl.classList.remove('hidden'); vEl.innerHTML = renderVerdictBannerHTML(ver) + renderThreeSignalsStripHTML(ver.signals) + renderEvolutionEventsStripHTML(ser.events); }
  const leg = document.getElementById('dashBioLegend');
  if (leg) leg.innerHTML = `<span class="flex items-center gap-1"><span class="w-3 h-0.5 bg-iosEmerald inline-block"></span>Músculo (kg)</span><span class="flex items-center gap-1"><span class="w-3 h-0.5 bg-ringMoveText inline-block"></span>Gordura (kg)</span>`;
  const ch = document.getElementById('dashChartBio');
  if (ch) {
    const evByIdx = new Map((ser.events || []).map(ev => [ev.index, ev]));
    ch.innerHTML = buildDualTrendLinesSVG(ser.points, { chartId: 'bio', emptyText: 'Sem leituras de bioimpedância no período.', events: ser.events });
    bindDashboardChartInteractions(ch, 'bio', ser.points.map((pt, i) => {
      const ev = evByIdx.get(i);
      const rows = [{ label: 'Músculo', value: `${fmtBr_(pt.ewmaMuscleKg, 2)} kg`, color: '#30D158' }, { label: 'Gordura', value: `${fmtBr_(pt.ewmaFatKg, 2)} kg`, color: '#FF5C85' }, { label: 'Peso', value: `${fmtBr_(pt.weight)} kg`, color: '#00F5EA' }];
      if (ev) rows.push({ label: 'Evento', value: ev.shortTag, color: ev.tone === 'emerald' ? '#30D158' : '#FFB340' });
      return { title: pt.label, ratioX: (i + 0.5) / Math.max(1, ser.points.length), rows };
    }), { readoutId: 'dashBioLiveReadout' });
  }
  const al = document.getElementById('dashAlertsBio');
  if (al) al.innerHTML = renderAlertBoxesHTML(lat?.visceral != null && lat.visceral >= 10 ? [{ tone: 'amber', icon: 'shield-alert', title: `Visceral em Atenção (Nível ${Math.round(lat.visceral)})`, text: 'Meta < 10 com Zona 2 e controle de carboidratos noturnos.' }] : []);
}

/**
 * Renders humanized "Carga & Cansaço" card with collapsible technical Foster accordion.
 * @param {HTMLElement} srpeEl @param {Date} anchorDate
 */
function renderDashboardLoadHumanCard(srpeEl, anchorDate) {
  const fmtUa = (/** @type {number} */ v) => `${v.toLocaleString('pt-BR')} UA`;
  const load = computeSessionRpeLoad(dashboardData.sessions || [], anchorDate, {
    includeEstimated: true, hiitSessions: dashboardData.hiitSessions || [], z2Sessions: dashboardData.z2Sessions || [], profile: getUserProfile()
  });
  const deltaTxt = load.deltaPctVs4w !== null ? `${fmtSgn_(load.deltaPctVs4w)}% vs. 4 sem.` : 'Aguardando 4 sem.';
  const rh = Array.isArray(dashboardData.readinessHistory) ? dashboardData.readinessHistory : [];
  const mr = (typeof computeMorningReadinessStatus === 'function' && rh.length) ? computeMorningReadinessStatus(rh) : null;
  const lh = buildHumanCockpitSummaries({ load, morningReadiness: mr }).loadSummary;
  const barCls = lh.tone === 'emerald' ? 'bg-iosEmerald' : (lh.tone === 'amber' ? 'bg-iosAmber' : 'bg-ringStand');
  const barW = Math.min(100, Math.max(0, Math.round((lh.ratioPct / 150) * 100)));
  const tile = (/** @type {string} */ c, /** @type {string} */ l, /** @type {string} */ v) => `<div class="bg-black/45 rounded-xl p-2 ${c}"><span class="text-[11px] uppercase text-zinc-400 block">${l}</span><strong class="text-sm font-mono font-bold text-white tabular-nums">${v}</strong></div>`;
  const mrHtml = mr && mr.status !== 'sem_dados'
    ? `<div class="bg-black/45 rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono"><span class="${evoTextCls_(mr.tone)} font-bold">${escapeHtml(mr.label)}</span><span class="text-zinc-300 tabular-nums">RHR ${mr.todayRestingHr ?? '—'} bpm • Sono ${mr.sleepHours != null ? `${fmtBr_(mr.sleepHours)}h` : '—'}</span></div>`
    : '';
  srpeEl.innerHTML = `<div class="bg-iosCard rounded-2xl p-3 border border-white/10 space-y-2.5 h-full"><div class="flex items-start justify-between gap-2 border-b border-white/10 pb-2"><div class="min-w-0"><span class="text-[11px] font-bold uppercase tracking-wider text-ringStand flex items-center gap-1"><i data-lucide="gauge" class="w-3.5 h-3.5 shrink-0"></i> Carga &amp; Cansaço</span><p class="text-[11px] text-zinc-300 leading-snug mt-0.5">${escapeHtml(lh.headline)}</p></div><span class="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${evoBoxCls_(lh.tone)} ${evoTextCls_(lh.tone)}" data-load-badge>${escapeHtml(lh.badge)}</span></div><div class="space-y-2"><div class="bg-black/45 rounded-xl p-2.5 space-y-1.5"><div class="flex items-center justify-between text-[11px] font-mono gap-2"><span class="text-zinc-300">Esta semana vs. média 4 sem.</span><strong class="text-white tabular-nums">${load.hasData ? `${lh.ratioPct}%` : '—'}</strong></div><div class="w-full h-2 rounded-full bg-white/10 overflow-hidden"><div class="h-full ${barCls} rounded-full" style="width:${barW}%"></div></div><div class="flex items-center justify-between text-[11px] font-mono text-zinc-400"><span>Leve</span><span>Média</span><span>Alta</span></div></div><div class="bg-black/45 rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] font-mono"><span class="text-zinc-400">Variedade dos treinos</span><strong class="${evoTextCls_(lh.varietyTone)}">${escapeHtml(lh.varietyLabel)}</strong></div>${mrHtml}<details class="bg-black/45 rounded-xl border border-white/10" data-load-details><summary class="px-2.5 py-2 text-[11px] font-mono font-bold text-zinc-300 cursor-pointer flex items-center justify-between"><span>Detalhes técnicos (Carga sRPE / Foster)</span><span class="text-zinc-400">${escapeHtml(deltaTxt)}</span></summary><div class="grid grid-cols-2 gap-2 p-2 pt-0">${tile('', 'Semana Atual', load.hasData ? fmtUa(load.weekLoad) : '—')}${tile('', 'Média 4 Sem.', load.hasData ? fmtUa(load.fourWeekAvg) : '—')}${tile('', 'Monotonia', load.monotony !== null ? fmtBr_(load.monotony, 2) : '—')}${tile('', 'Strain (7d)', load.strain !== null ? fmtUa(load.strain) : '—')}${tile('col-span-2 flex justify-between items-center', 'Carga 28d', load.hasData ? fmtUa(load.total28d) : '—')}</div></details></div></div>`;
}

/**
 * Renders humanized Longevity 40+ card with plain-language traffic-light verdicts + technical details.
 * @param {HTMLElement} container
 * @param {ReturnType<typeof computeLongevityBenchmarks>} bm
 */
function renderDashboardLongevityHumanCard(container, bm) {
  const sum = buildHumanLongevitySummary(bm);
  const p = sum.pillars;
  const f = bm.foundation;

  const machVal = bm.strength.machinePeakIndexPct !== null
    ? `${bm.strength.machinePeakIndexPct}% pico`
    : (bm.strength.freeTrackedCount > 0 ? `${bm.strength.freeTrackedCount}/4 × BW` : '—');
  const machTech = bm.strength.topMachine
    ? `Topo: ${escapeHtml(bm.strength.topMachine.name)} (${fmtBr_(bm.strength.topMachine.peak1RM)} kg)`
    : `${bm.strength.freeTrackedCount}/4 livres • pico pessoal`;

  const vo2Val = bm.cardio.vo2Max !== null ? `${bm.cardio.vo2Source === 'estimated' ? '~' : ''}${fmtBr_(bm.cardio.vo2Max)} ml/kg` : '—';
  const pctBadge = bm.cardio.friend && bm.cardio.friend.available ? `P${bm.cardio.friend.percentile} FRIEND` : 'Alvo P75+';
  const z2Txt = bm.cardio.z2Compliance.realZ2Pct !== null ? `${bm.cardio.z2Compliance.realZ2Pct}% Z2 real` : 'Z2 sem dados';
  const cardioTech = `${pctBadge} • ${z2Txt}${bm.cardio.lastHrr60 !== null ? ` • HRR ${bm.cardio.lastHrr60}` : ''}`;

  const ffmiVal = bm.body.ffmi !== null ? `${fmtBr_(bm.body.ffmi)} kg/m²` : '—';
  const bodyTech = `FFMI alvo ≥${fmtBr_(bm.body.ffmiClass ? bm.body.ffmiClass.targetAthlete : 20)} • Visceral ${bm.body.visceral !== null ? bm.body.visceral : '—'} (<10)`;

  const foundVal = `${3 - f.missingPillars.length}/3 ativos`;
  const foundTech = `Pant. ${fmtBr_(f.calvesPerWeek)} • Core ${fmtBr_(f.corePerWeek)} • Post. ${fmtBr_(f.hipPerWeek)}/sem`;

  /** @param {{ key: string, title: string, badge: string, tone: string, humanLine: string }} pl @param {string} val @param {string} tech @param {string} titleCls */
  const renderTile = (pl, val, tech, titleCls) => `<div class="bg-black/45 rounded-xl p-2.5 border border-white/10 space-y-1"><div class="flex items-center justify-between gap-1.5"><span class="text-[11px] font-bold uppercase ${titleCls} truncate">${escapeHtml(pl.title)}</span><span class="px-1.5 py-0.5 rounded-full border text-[11px] font-mono font-bold shrink-0 ${evoBoxCls_(pl.tone)} ${evoTextCls_(pl.tone)}" data-longevity-pill="${escapeHtml(pl.key)}">${escapeHtml(pl.badge)}</span></div><div class="text-sm sm:text-base font-extrabold font-mono tabular-nums text-white">${escapeHtml(val)}</div><p class="text-[11px] text-zinc-200 leading-snug">${escapeHtml(pl.humanLine)}</p><div class="text-[11px] font-mono text-zinc-400 truncate">${tech}</div></div>`;

  const compChipsHtml = bm.strength.compoundList.map(c => {
    const isPull = c.key === 'pullup';
    const hasVal = isPull ? c.bestReps > 0 : c.ratioBW !== null;
    const valStr = isPull
      ? (c.bestReps > 0 ? `${c.bestReps}/${c.targetReps}r` : `meta ${c.targetReps}r`)
      : (c.ratioBW !== null ? `${fmtBr_(c.ratioBW, 2)}× / ${fmtBr_(c.targetRatio || 0, 2)}×` : `meta ${fmtBr_(c.targetRatio || 0, 2)}×`);
    const shortName = c.key === 'squat' ? 'Agach.' : (c.key === 'deadlift' ? 'Terra/RDL' : (c.key === 'bench' ? 'Supino' : 'Barra Fixa'));
    const cls = hasVal ? (c.met ? 'text-iosEmerald font-bold' : 'text-zinc-200 font-semibold') : 'text-zinc-400';
    return `<span class="text-[11px] font-mono ${cls} tabular-nums">${shortName}: ${valStr}</span>`;
  }).join('');

  const bwLabel = bm.bwKg !== null ? `Ref. ${fmtBr_(bm.bwKg)} kg` : 'Sem peso';
  container.innerHTML = `<article class="bg-iosCard rounded-2xl p-3 border border-white/10 space-y-2.5" aria-labelledby="dashLongevityTitle"><header class="flex items-center justify-between gap-2 flex-wrap"><div class="flex items-center gap-1.5 min-w-0"><i data-lucide="award" class="w-4 h-4 text-iosEmerald shrink-0"></i><h3 id="dashLongevityTitle" class="text-[11px] font-bold uppercase tracking-wider text-iosEmerald truncate">Benchmarks de Longevidade 40+</h3></div><div class="flex items-center gap-2 shrink-0"><span class="px-2 py-0.5 rounded-full border text-[11px] font-mono font-bold ${evoBoxCls_(sum.overall.tone)} ${evoTextCls_(sum.overall.tone)}" data-longevity-overall>${escapeHtml(sum.overall.badge)}</span><span class="text-[11px] font-mono text-zinc-400 tabular-nums">${escapeHtml(bwLabel)} • ${bm.age}a</span></div></header><p class="text-xs text-zinc-200 leading-snug" data-longevity-headline>${escapeHtml(sum.overall.headline)}</p><div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">${renderTile(p.strength, machVal, machTech, 'text-ringMoveText')}${renderTile(p.cardio, vo2Val, escapeHtml(cardioTech), 'text-ringExercise')}${renderTile(p.body, ffmiVal, escapeHtml(bodyTech), 'text-iosEmerald')}${renderTile(p.foundation, foundVal, escapeHtml(foundTech), 'text-ringStand')}</div><footer class="border-t border-white/10 pt-2 flex flex-wrap items-center justify-between gap-2"><div class="flex flex-wrap items-center gap-3">${compChipsHtml}</div><span class="text-[11px] font-mono text-zinc-400">× BW aplica apenas a Peso Livre/BW • Máquinas = pico pessoal</span></footer></article>`;
}
