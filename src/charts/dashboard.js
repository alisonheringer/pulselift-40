function setDashboardPeriod(periodKey, shouldSync = true) {
  appState.dashboardPeriod = periodKey;
  ['30d', '6m', '12m'].forEach(k => {
    const btn = document.getElementById(`dashPeriodBtn-${k}`);
    if (!btn) return;
    if (k === periodKey) {
      btn.className = 'py-2 px-2 rounded-lg text-center transition-ui active:scale-[0.97] bg-iosInput border border-ringMove/70 shadow-sm';
    } else {
      btn.className = 'py-2 px-2 rounded-lg text-center transition-ui active:scale-[0.97] hover:bg-white/5 border border-transparent';
    }
  });

  const axisMap = {
    '30d': 'Eixo X: Por Dia (30d vs. 31–60d atrás)',
    '6m': 'Eixo X: Por Semana (6m vs. 7–12m atrás)',
    '12m': 'Eixo X: Por Mês (12m vs. 13–24m atrás)'
  };
  ['dashHipAxisLabel', 'dashCardioAxisLabel', 'dashBioAxisLabel'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = axisMap[periodKey] || '';
  });

  renderDashboard();
  if (shouldSync) syncState();
}

function getReferenceAnchorDate() {
  const allDates = [];
  (dashboardData.hypertrophySessions || []).forEach(s => { if (s.dateISO) allDates.push(s.dateISO); });
  (dashboardData.hiitSessions || []).forEach(s => { if (s.dateISO) allDates.push(s.dateISO); });
  (dashboardData.z2Sessions || []).forEach(s => { if (s.dateISO) allDates.push(s.dateISO); });
  (dashboardData.bioHistory || []).forEach(s => { if (s.date) allDates.push(s.date); });
  const inputDate = document.getElementById('workoutDate')?.value;
  if (inputDate) allDates.push(inputDate);
  allDates.sort();
  const maxISO = allDates.length > 0 ? allDates[allDates.length - 1] : getLocalISODate();
  return new Date(maxISO + 'T12:00:00');
}

function getPeriodWindows(periodKey) {
  const anchor = getReferenceAnchorDate();
  // Usamos 32 dias na janela de 30d para contemplar o mês fechado (ex: 11/10 a 11/11)
  const daysSpan = periodKey === '30d' ? 32 : (periodKey === '6m' ? 185 : 366);
  const msPerDay = 86400000;

  const currEnd = new Date(anchor.getTime());
  const currStart = new Date(anchor.getTime() - (daysSpan - 1) * msPerDay);
  const prevEnd = new Date(currStart.getTime() - msPerDay);
  const prevStart = new Date(prevEnd.getTime() - (daysSpan - 1) * msPerDay);

  const labelComp = periodKey === '30d' ? 'vs. 31–60d atrás' : (periodKey === '6m' ? 'vs. 7–12m atrás' : 'vs. 13–24m atrás');
  return { currStart, currEnd, prevStart, prevEnd, daysSpan, labelComp };
}

function filterByDateWindow(items, dateProp, startDt, endDt) {
  return (items || []).filter(item => {
    const iso = normalizeToISODate(item[dateProp]);
    if (!iso) return false;
    const dt = new Date(iso + 'T12:00:00');
    return dt >= startDt && dt <= endDt;
  });
}

function bucketizeRecords(items, dateProp, periodKey) {
  const buckets = {};
  const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  (items || []).forEach(item => {
    const iso = normalizeToISODate(item[dateProp]);
    if (!iso) return;
    const dt = new Date(iso + 'T12:00:00');
    let key = '';
    let label = '';
    let sortVal = dt.getTime();

    if (periodKey === '30d') {
      key = iso;
      const parts = iso.split('-');
      label = `${parts[2]}/${parts[1]}`;
    } else if (periodKey === '6m') {
      const dayOfWeek = dt.getDay();
      const diffToMonday = (dayOfWeek === 0 ? -6 : 1) - dayOfWeek;
      const monday = new Date(dt.getTime() + diffToMonday * 86400000);
      const mISO = getLocalISODate(monday);
      const p = mISO.split('-');
      key = `W_${mISO}`;
      label = `${p[2]}/${p[1]}`;
      sortVal = monday.getTime();
    } else {
      const yyyy = dt.getFullYear();
      const mm = dt.getMonth();
      key = `${yyyy}-${String(mm + 1).padStart(2, '0')}`;
      label = `${monthNames[mm]}/${String(yyyy).slice(2)}`;
      sortVal = new Date(yyyy, mm, 1).getTime();
    }

    if (!buckets[key]) {
      buckets[key] = { key, label, sortVal, records: [] };
    }
    buckets[key].records.push(item);
  });

  return Object.values(buckets).sort((a, b) => a.sortVal - b.sortVal);
}

function renderAlertBoxesHTML(alertsArray) {
  return (alertsArray || []).slice(0, 2).map(a => {
    const toneMap = {
      emerald: 'bg-iosEmerald/15 border-iosEmerald/40 text-iosEmerald',
      amber: 'bg-iosAmber/15 border-iosAmber/40 text-iosAmber',
      red: 'bg-ringMove/15 border-ringMove/40 text-ringMove',
      blue: 'bg-iosBlue/15 border-iosBlue/40 text-iosBlue'
    };
    const cls = toneMap[a.tone] || toneMap.blue;
    return `
      <div class="p-2.5 rounded-xl border ${cls} flex items-start gap-2">
        <i data-lucide="${escapeHtml(a.icon || 'info')}" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div class="text-xs leading-snug">
          <strong class="font-bold uppercase tracking-wider block text-[10px]">${escapeHtml(a.title)}</strong>
          <span class="text-zinc-200 font-normal">${escapeHtml(a.text)}</span>
        </div>
      </div>
    `;
  }).join('');
}

const DASHBOARD_CHART_STATE = {};

function computeChartLayoutConfig(pointCount, viewportWidth = 1024, keepAllXLabels = false) {
  const count = Math.max(0, Number(pointCount) || 0);
  const isNarrow = Number(viewportWidth || 1024) <= 390;
  const w = isNarrow ? 360 : 560;
  const padL = keepAllXLabels ? (isNarrow ? 14 : 26) : (isNarrow ? 18 : 38);
  const padR = keepAllXLabels ? (isNarrow ? 14 : 26) : (isNarrow ? 18 : 38);
  const rotateXLabels = keepAllXLabels
    ? (isNarrow ? count > 6 : count > 10)
    : (isNarrow && count > 6);
  const padT = 26;
  const padB = rotateXLabels ? 42 : 28;
  const maxXLabels = isNarrow ? 5 : 8;
  const xStride = keepAllXLabels ? 1 : Math.max(1, Math.ceil(count / maxXLabels));
  const xFontSize = isNarrow
    ? (count <= 6 ? '9.2' : (count <= 10 ? '8.0' : '7.2'))
    : (count <= 8 ? '9.5' : (count <= 13 ? '8.2' : '7.4'));
  return { isNarrow, w, padL, padR, padT, padB, rotateXLabels, xStride, xFontSize };
}

function showChartTooltip(chartId, idx, pin = false) {
  const state = DASHBOARD_CHART_STATE[chartId];
  if (!state || !state.container || !state.entries[idx]) return;

  if (pin && state.pinnedIdx === idx) {
    hideChartTooltip(chartId, true);
    return;
  }
  if (pin) state.pinnedIdx = idx;

  const entry = state.entries[idx];
  const container = state.container;
  const tooltipEl = container.querySelector('[data-chart-tooltip]');
  if (!tooltipEl) return;

  container.querySelectorAll('.chart-scrubber-line').forEach(line => {
    line.setAttribute('opacity', line.getAttribute('data-idx') === String(idx) ? '0.85' : '0');
  });

  const rowsHTML = (entry.rows || []).map(r => `
    <div class="flex items-center justify-between gap-2 text-[10px] font-mono leading-tight">
      <span class="flex items-center gap-1 text-zinc-300 truncate">
        <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${escapeHtml(r.color)}"></span>
        ${escapeHtml(r.label)}
      </span>
      <strong class="text-white font-bold tabular-nums shrink-0">${escapeHtml(r.value)}</strong>
    </div>
  `).join('');

  tooltipEl.innerHTML = `
    <div class="text-[9px] font-mono font-bold uppercase tracking-wider text-zinc-400 border-b border-white/10 pb-0.5 mb-1">${escapeHtml(entry.title)}</div>
    <div class="space-y-0.5">${rowsHTML}</div>
  `;
  tooltipEl.classList.remove('hidden');
  tooltipEl.style.opacity = '1';

  const contW = container.clientWidth || 320;
  const tipW = tooltipEl.offsetWidth || 148;
  const anchorX = Math.round(entry.ratioX * contW);
  const clampedLeft = Math.max(6, Math.min(contW - tipW - 6, anchorX - Math.round(tipW / 2)));
  tooltipEl.style.left = `${clampedLeft}px`;
}

function hideChartTooltip(chartId, force = false) {
  const state = DASHBOARD_CHART_STATE[chartId];
  if (!state || !state.container) return;
  if (!force && state.pinnedIdx !== null) return;
  if (force) state.pinnedIdx = null;

  const tooltipEl = state.container.querySelector('[data-chart-tooltip]');
  if (tooltipEl) {
    tooltipEl.classList.add('hidden');
    tooltipEl.style.opacity = '0';
  }
  state.container.querySelectorAll('.chart-scrubber-line').forEach(line => {
    line.setAttribute('opacity', '0');
  });
}

function bindDashboardChartInteractions(containerEl, chartId, entries) {
  if (!containerEl) return;
  DASHBOARD_CHART_STATE[chartId] = {
    container: containerEl,
    entries: entries || [],
    pinnedIdx: null
  };

  if (containerEl.dataset.chartBound === '1') return;
  containerEl.dataset.chartBound = '1';

  containerEl.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const hit = e.target.closest('.chart-hit-target');
    if (!hit) return;
    const idx = parseInt(hit.getAttribute('data-idx'), 10);
    if (!isNaN(idx)) showChartTooltip(chartId, idx, false);
  });

  containerEl.addEventListener('mouseleave', () => {
    hideChartTooltip(chartId, false);
  });

  containerEl.addEventListener('click', (e) => {
    const hit = e.target.closest('.chart-hit-target');
    if (!hit) {
      hideChartTooltip(chartId, true);
      return;
    }
    e.stopPropagation();
    const idx = parseInt(hit.getAttribute('data-idx'), 10);
    if (!isNaN(idx)) showChartTooltip(chartId, idx, true);
  });

  containerEl.addEventListener('focusin', (e) => {
    const hit = e.target.closest('.chart-hit-target');
    if (!hit) return;
    const idx = parseInt(hit.getAttribute('data-idx'), 10);
    if (!isNaN(idx)) showChartTooltip(chartId, idx, false);
  });

  containerEl.addEventListener('focusout', (e) => {
    if (!containerEl.contains(e.relatedTarget)) {
      hideChartTooltip(chartId, false);
    }
  });
}

function buildDualComboChartSVG(points, barKey, lineKey, barColor, lineColor, emptyMsg, barUnit = '', opts = {}) {
  if (!points || points.length === 0) {
    return `<div class="text-xs font-mono text-zinc-500 text-center">${emptyMsg}</div>`;
  }

  const vw = opts.viewportWidth || (typeof window !== 'undefined' ? window.innerWidth : 1024);
  const cfg = computeChartLayoutConfig(points.length, vw, false);
  const w = cfg.w;
  const h = cfg.rotateXLabels ? 180 : 166;
  const { padL, padR, padT, padB } = cfg;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const chartId = opts.chartId || 'dual';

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
  const lineCoords = [];

  points.forEach((pt, idx) => {
    const cx = padL + stepX * idx + stepX / 2;
    const bVal = Number(pt[barKey]) || 0;
    const bHeight = Math.max(6, (bVal / maxBar) * plotH);
    const by = padT + plotH - bHeight;

    barsSVG += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bHeight.toFixed(1)}" rx="5" fill="${barColor}" fill-opacity="0.78" />`;

    const showBarText = cfg.isNarrow ? points.length <= 5 : points.length <= 8;
    if (showBarText) {
      const bLabel = bVal >= 1000 ? `${(bVal / 1000).toFixed(2).replace('.', ',')}k` : `${bVal}${barUnit}`;
      barsSVG += `<text x="${cx.toFixed(1)}" y="${Math.min(padT + plotH - 4, by + 13).toFixed(1)}" fill="#FFFFFF" font-size="8.5" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${bLabel}</text>`;
    }

    const lVal = Number(pt[lineKey]) || 0;
    const ly = padT + plotH - ((lVal - minLine) / Math.max(0.5, maxLine - minLine)) * plotH;
    lineCoords.push({ x: cx, y: ly, val: lVal, bVal });

    const showLabel = idx === 0 || idx === points.length - 1 || idx % cfg.xStride === 0;
    if (showLabel) {
      const safeLbl = escapeHtml(pt.label);
      if (cfg.rotateXLabels) {
        const lx = cx.toFixed(1);
        const lyTxt = (padT + plotH + 14).toFixed(1);
        labelsSVG += `<text x="${lx}" y="${lyTxt}" fill="#A1A1AA" font-size="${cfg.xFontSize}" font-family="SF Mono, monospace" text-anchor="end" transform="rotate(-35 ${lx} ${lyTxt})">${safeLbl}</text>`;
      } else {
        labelsSVG += `<text x="${cx.toFixed(1)}" y="${h - 7}" fill="#A1A1AA" font-size="${cfg.xFontSize}" font-family="SF Mono, monospace" text-anchor="middle">${safeLbl}</text>`;
      }
    }

    scrubberSVG += `<line class="chart-scrubber-line" data-idx="${idx}" x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${padT + plotH}" stroke="#FFFFFF" stroke-dasharray="2 2" stroke-width="1.2" opacity="0" />`;
    const hitW = Math.max(24, stepX);
    const hitX = Math.max(0, cx - hitW / 2);
    const ariaText = escapeHtml(`${pt.label}: ${bVal}${barUnit} / ${lVal.toFixed(1)}`);
    hitTargetsSVG += `<rect class="chart-hit-target" data-chart-id="${escapeHtml(chartId)}" data-idx="${idx}" x="${hitX.toFixed(1)}" y="${padT - 8}" width="${hitW.toFixed(1)}" height="${plotH + padB + 4}" fill="transparent" tabindex="0" role="button" aria-label="${ariaText}" />`;
  });

  let pathD = '';
  lineCoords.forEach((c, i) => {
    pathD += (i === 0 ? `M ${c.x.toFixed(1)} ${c.y.toFixed(1)}` : ` L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`);
  });

  let dotsSVG = '';
  const showAllLineLabels = cfg.isNarrow ? points.length <= 5 : points.length <= 8;
  lineCoords.forEach((c, idx) => {
    dotsSVG += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.8" fill="#000" stroke="${lineColor}" stroke-width="2.4" />`;
    if (showAllLineLabels || idx === points.length - 1 || idx === 0) {
      dotsSVG += `<text x="${c.x.toFixed(1)}" y="${Math.max(12, c.y - 7).toFixed(1)}" fill="${lineColor}" font-size="8.8" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${String(c.val.toFixed(1)).replace('.', ',')}</text>`;
    }
  });

  return `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-full overflow-visible">
      ${gridLines}
      ${barsSVG}
      ${scrubberSVG}
      ${lineCoords.length > 1 ? `<path d="${pathD}" fill="none" stroke="${lineColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${dotsSVG}
      ${labelsSVG}
      ${hitTargetsSVG}
    </svg>
    <div class="chart-tooltip hidden dynamic-island-glass px-2.5 py-1.5 rounded-xl border border-white/15" data-chart-tooltip="${escapeHtml(chartId)}"></div>
  `;
}

// GRÁFICO DE RECOMPOSIÇÃO CORPORAL: 2 COLUNAS (% Músculo e % Gordura) + 1 LINHA (Peso kg)
function buildBioColumnsAndWeightLineSVG(points, emptyMsg, opts = {}) {
  if (!points || points.length === 0) {
    return `<div class="text-xs font-mono text-zinc-500 text-center">${emptyMsg}</div>`;
  }

  const vw = opts.viewportWidth || (typeof window !== 'undefined' ? window.innerWidth : 1024);
  // keepAllXLabels = true: preserva 100% das datas no eixo X (incluindo 10/11 e 11/11), rotacionando quando estreito
  const cfg = computeChartLayoutConfig(points.length, vw, true);
  const w = cfg.w;
  const h = cfg.rotateXLabels ? 194 : 182;
  const { padL, padR, padT, padB } = cfg;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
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

  const colFontSize = cfg.isNarrow ? '6.4' : (points.length <= 8 ? '7.5' : '6.5');
  const weightFontSize = cfg.isNarrow ? '7.4' : (points.length <= 8 ? '8.8' : (points.length <= 13 ? '7.6' : '6.8'));

  let colsSVG = '';
  let labelsSVG = '';
  let scrubberSVG = '';
  let hitTargetsSVG = '';
  const weightCoords = [];

  points.forEach((pt, idx) => {
    const cx = padL + stepX * idx + stepX / 2;

    // Coluna 1: Músculo (%) - Verde Esmeralda (#30D158)
    const mRatio = Math.max(0.08, (pt.muscle - minPct) / Math.max(1, maxPct - minPct));
    const mH = mRatio * plotH;
    const mY = padT + plotH - mH;
    const mX = cx - singleColW - 1;

    // Coluna 2: Gordura (%) - Rosa/Vermelho (#FA114F)
    const fRatio = Math.max(0.08, (pt.fat - minPct) / Math.max(1, maxPct - minPct));
    const fH = fRatio * plotH;
    const fY = padT + plotH - fH;
    const fX = cx + 1;

    colsSVG += `<rect x="${mX.toFixed(1)}" y="${mY.toFixed(1)}" width="${singleColW.toFixed(1)}" height="${mH.toFixed(1)}" rx="3" fill="#30D158" fill-opacity="0.85" />`;
    colsSVG += `<rect x="${fX.toFixed(1)}" y="${fY.toFixed(1)}" width="${singleColW.toFixed(1)}" height="${fH.toFixed(1)}" rx="3" fill="#FA114F" fill-opacity="0.82" />`;

    const showColVals = cfg.isNarrow
      ? (points.length <= 5 || idx === 0 || idx === points.length - 1)
      : (points.length <= 12 || idx === 0 || idx === points.length - 1 || idx % 2 === 0);
    if (showColVals) {
      colsSVG += `<text x="${(mX + singleColW / 2).toFixed(1)}" y="${Math.min(padT + plotH - 4, mY + 11).toFixed(1)}" fill="#052E16" font-size="${colFontSize}" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${pt.muscle.toFixed(1).replace('.', ',')}</text>`;
      colsSVG += `<text x="${(fX + singleColW / 2).toFixed(1)}" y="${Math.min(padT + plotH - 4, fY + 11).toFixed(1)}" fill="#FFFFFF" font-size="${colFontSize}" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${pt.fat.toFixed(1).replace('.', ',')}</text>`;
    }

    // Coordenada da Linha de Peso (kg)
    const wRatio = (pt.weight - minW) / Math.max(0.5, maxW - minW);
    const wY = padT + plotH - wRatio * plotH;
    weightCoords.push({ x: cx, y: wY, val: pt.weight });

    // Exibe todos os dias/períodos no eixo X sem ocultar datas
    const safeLbl = escapeHtml(pt.label);
    if (cfg.rotateXLabels) {
      const lx = cx.toFixed(1);
      const lyTxt = (padT + plotH + 14).toFixed(1);
      labelsSVG += `<text x="${lx}" y="${lyTxt}" fill="#D4D4D8" font-size="${cfg.xFontSize}" font-weight="600" font-family="SF Mono, monospace" text-anchor="end" transform="rotate(-35 ${lx} ${lyTxt})">${safeLbl}</text>`;
    } else {
      labelsSVG += `<text x="${cx.toFixed(1)}" y="${h - 7}" fill="#D4D4D8" font-size="${cfg.xFontSize}" font-weight="600" font-family="SF Mono, monospace" text-anchor="middle">${safeLbl}</text>`;
    }

    scrubberSVG += `<line class="chart-scrubber-line" data-idx="${idx}" x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${padT + plotH}" stroke="#FFFFFF" stroke-dasharray="2 2" stroke-width="1.2" opacity="0" />`;
    const hitW = Math.max(20, stepX);
    const hitX = Math.max(0, cx - hitW / 2);
    const ariaText = escapeHtml(`${pt.label}: Músculo ${pt.muscle.toFixed(1)}%, Gordura ${pt.fat.toFixed(1)}%, Peso ${pt.weight.toFixed(1)} kg`);
    hitTargetsSVG += `<rect class="chart-hit-target" data-chart-id="${escapeHtml(chartId)}" data-idx="${idx}" x="${hitX.toFixed(1)}" y="${padT - 8}" width="${hitW.toFixed(1)}" height="${plotH + padB + 4}" fill="transparent" tabindex="0" role="button" aria-label="${ariaText}" />`;
  });

  let weightPath = '';
  weightCoords.forEach((c, i) => {
    weightPath += (i === 0 ? `M ${c.x.toFixed(1)} ${c.y.toFixed(1)}` : ` L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`);
  });

  let weightDotsSVG = '';
  const showAllWeightLabels = cfg.isNarrow ? points.length <= 5 : points.length <= 12;
  weightCoords.forEach((c, idx) => {
    weightDotsSVG += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="#000000" stroke="#00F5EA" stroke-width="2.3" />`;
    if (showAllWeightLabels || idx === 0 || idx === points.length - 1 || (!cfg.isNarrow && idx % 2 === 0)) {
      weightDotsSVG += `<text x="${c.x.toFixed(1)}" y="${Math.max(11, c.y - 7).toFixed(1)}" fill="#00F5EA" font-size="${weightFontSize}" font-weight="bold" font-family="SF Mono, monospace" text-anchor="middle">${c.val.toFixed(1).replace('.', ',')}kg</text>`;
    }
  });

  return `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-full overflow-visible">
      ${gridLines}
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

function renderDashboard() {
  const periodKey = appState.dashboardPeriod || '30d';
  const { currStart, currEnd, prevStart, prevEnd, labelComp } = getPeriodWindows(periodKey);
  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  // Atualiza subtítulos dos botões de período mostrando a quantidade de leituras de bioimpedância/treinos
  const count30 = filterByDateWindow(dashboardData.bioHistory, 'date', getPeriodWindows('30d').currStart, getPeriodWindows('30d').currEnd).length;
  const count6m = filterByDateWindow(dashboardData.bioHistory, 'date', getPeriodWindows('6m').currStart, getPeriodWindows('6m').currEnd).length;
  const count12m = filterByDateWindow(dashboardData.bioHistory, 'date', getPeriodWindows('12m').currStart, getPeriodWindows('12m').currEnd).length;
  setTxt('dashPeriodSub-30d', `Por dia (${count30} leit.)`);
  setTxt('dashPeriodSub-6m', `Por sem. (${count6m} leit.)`);
  setTxt('dashPeriodSub-12m', `Por mês (${count12m} leit.)`);

  // =========================================================================
  // 1. HIPERTROFIA
  // =========================================================================
  const hipCurr = filterByDateWindow(dashboardData.hypertrophySessions, 'dateISO', currStart, currEnd);
  const hipPrev = filterByDateWindow(dashboardData.hypertrophySessions, 'dateISO', prevStart, prevEnd);

  const hipBuckets = bucketizeRecords(hipCurr, 'dateISO', periodKey).map(b => {
    const avgTon = b.records.reduce((acc, r) => acc + (r.tonnage || 0), 0) / b.records.length;
    const maxRM = Math.max(...b.records.map(r => r.peak1RM || 0));
    return { label: b.label, tonnage: Math.round(avgTon), peak1RM: Number(maxRM.toFixed(1)) };
  });

  const currAvgTon = hipCurr.length > 0
    ? Math.round(hipCurr.reduce((a, b) => a + b.tonnage, 0) / hipCurr.length)
    : 0;
  const prevAvgTon = hipPrev.length > 0
    ? Math.round(hipPrev.reduce((a, b) => a + b.tonnage, 0) / hipPrev.length)
    : 0;
  const currPeakRM = hipCurr.length > 0
    ? Math.max(...hipCurr.map(s => s.peak1RM || 0))
    : 0;

  setTxt('dashHipMainVal', currAvgTon > 0 ? `${currAvgTon.toLocaleString('pt-BR')} kg/treino` : 'Sem registros');
  setTxt('dashHipSubVal', currPeakRM > 0 ? `1RM Pico: ${currPeakRM.toFixed(1).replace('.', ',')} kg • ${hipCurr.length} dia(s)` : 'Aguardando sessões');

  if (hipPrev.length > 0 && prevAvgTon > 0) {
    const pct = ((currAvgTon - prevAvgTon) / prevAvgTon) * 100;
    const sign = pct >= 0 ? '+' : '';
    setTxt('dashHipDeltaBadge', `${sign}${pct.toFixed(1).replace('.', ',')}% ${labelComp}`);
  } else if (hipCurr.length >= 2) {
    const firstTon = hipCurr[0].tonnage;
    const lastTon = hipCurr[hipCurr.length - 1].tonnage;
    const pct = ((lastTon - firstTon) / firstTon) * 100;
    const sign = pct >= 0 ? '+' : '';
    setTxt('dashHipDeltaBadge', `${sign}${pct.toFixed(1).replace('.', ',')}% no período`);
  } else {
    setTxt('dashHipDeltaBadge', `Base inicial (${labelComp})`);
  }

  const hipChartEl = document.getElementById('dashChartHipertrofia');
  if (hipChartEl) {
    hipChartEl.innerHTML = buildDualComboChartSVG(
      hipBuckets,
      'tonnage',
      'peak1RM',
      '#FA114F',
      '#00F5EA',
      'Nenhum treino de hipertrofia registrado neste período.',
      '',
      { chartId: 'hip' }
    );
    const hipEntries = hipBuckets.map((pt, idx) => ({
      title: pt.label,
      ratioX: (idx + 0.5) / Math.max(1, hipBuckets.length),
      rows: [
        { label: 'Tonelagem', value: `${Number(pt.tonnage || 0).toLocaleString('pt-BR')} kg`, color: '#FA114F' },
        { label: '1RM Pico', value: `${Number(pt.peak1RM || 0).toFixed(1).replace('.', ',')} kg`, color: '#00F5EA' }
      ]
    }));
    bindDashboardChartInteractions(hipChartEl, 'hip', hipEntries);
  }

  const hipAlerts = [];
  if (hipPrev.length > 0) {
    if (hipCurr.length < hipPrev.length) {
      hipAlerts.push({
        tone: 'amber',
        icon: 'alert-triangle',
        title: 'Alerta de Frequência vs. Período Anterior',
        text: `Frequência reduziu de ${hipPrev.length} para ${hipCurr.length} sessões (${labelComp}). Priorize manter 3 treinos semanais para preservar a sinalização hipertrófica.`
      });
    } else {
      hipAlerts.push({
        tone: 'emerald',
        icon: 'check-circle-2',
        title: 'Consistência de Frequência Mantida',
        text: `Você realizou ${hipCurr.length} sessões contra ${hipPrev.length} no período anterior (${labelComp}), sustentando o volume semanal.`
      });
    }
  } else {
    hipAlerts.push({
      tone: 'blue',
      icon: 'calendar-clock',
      title: 'Frequência no Período Atual',
      text: `${hipCurr.length} dia(s) de treino registrado(s) no período (${hipCurr.map(x => x.dateISO.slice(8,10) + '/' + x.dateISO.slice(5,7)).join(', ')}). O comparativo (${labelComp}) será ativado conforme o histórico acumular.`
    });
  }

  const stagnatedMachines = typeof detectMachineStagnation === 'function'
    ? detectMachineStagnation(dashboardData.hypertrophySessions, 3)
    : [];

  if (stagnatedMachines.length > 0) {
    const previewList = stagnatedMachines
      .slice(0, 3)
      .map(m => `${m.machine} (${m.lastWeight}kg×${m.lastReps})`)
      .join(', ');
    const extraCount = stagnatedMachines.length > 3 ? ` +${stagnatedMachines.length - 3}` : '';
    const firstHint = stagnatedMachines[0].actionHint;
    hipAlerts.push({
      tone: 'amber',
      icon: 'alert-octagon',
      title: `Estagnação Detectada (${stagnatedMachines.length} ${stagnatedMachines.length === 1 ? 'Máquina' : 'Máquinas'} • 3 Sessões)`,
      text: `Sem ganho de carga ou reps há 3 sessões em: ${previewList}${extraCount}. Próximo passo: ${firstHint}.`
    });
  } else if (hipCurr.length >= 2) {
    const firstS = hipCurr[0];
    const lastS = hipCurr[hipCurr.length - 1];
    const diffTon = lastS.tonnage - firstS.tonnage;
    hipAlerts.push({
      tone: diffTon >= 0 ? 'emerald' : 'amber',
      icon: diffTon >= 0 ? 'trending-up' : 'arrow-down-right',
      title: 'Progressão Entre Sessões Recentes',
      text: `Volume evoluiu de ${firstS.tonnage.toLocaleString('pt-BR')} kg para ${lastS.tonnage.toLocaleString('pt-BR')} kg (${diffTon >= 0 ? '+' : ''}${diffTon.toLocaleString('pt-BR')} kg) e 1RM Pico chegou a ${lastS.peak1RM.toFixed(1).replace('.', ',')} kg.`
    });
  } else {
    hipAlerts.push({
      tone: 'emerald',
      icon: 'zap',
      title: 'Destaque de Progressão (Escala 5 em 5 kg)',
      text: `Suba +5 kg nas máquinas que bateram 12 repetições e +1 a +2 repetições nos exercícios de tronco.`
    });
  }

  const hipAlertsEl = document.getElementById('dashAlertsHipertrofia');
  if (hipAlertsEl) hipAlertsEl.innerHTML = renderAlertBoxesHTML(hipAlerts);

  // =========================================================================
  // 2. 4x4 NORUEGUÊS & ZONA 2
  // =========================================================================
  const hiitCurr = filterByDateWindow(dashboardData.hiitSessions, 'dateISO', currStart, currEnd);
  const hiitPrev = filterByDateWindow(dashboardData.hiitSessions, 'dateISO', prevStart, prevEnd);
  const z2Curr = filterByDateWindow(dashboardData.z2Sessions, 'dateISO', currStart, currEnd);
  const z2Prev = filterByDateWindow(dashboardData.z2Sessions, 'dateISO', prevStart, prevEnd);

  const hiitBuckets = bucketizeRecords(hiitCurr, 'dateISO', periodKey).map(b => {
    const avgSpd = b.records.reduce((a, r) => a + (r.speedTiro || 0), 0) / b.records.length;
    const avgDrop = b.records.reduce((a, r) => a + (r.dropBpm || 0), 0) / b.records.length;
    return { label: b.label, dropBpm: Math.round(avgDrop), speedTiro: Number(avgSpd.toFixed(1)) };
  });

  const lastHiit = hiitCurr.length > 0 ? hiitCurr[hiitCurr.length - 1] : (dashboardData.hiitSessions[dashboardData.hiitSessions.length - 1] || null);
  setTxt('dashCardioMainVal', lastHiit ? `${lastHiit.speedTiro.toFixed(1).replace('.', ',')} km/h` : 'Sem registros');
  setTxt('dashCardioSubVal', lastHiit ? `Queda HRR60: ${lastHiit.dropBpm} bpm • ${hiitCurr.length}x 4x4 / ${z2Curr.length}x Z2` : 'Aguardando sessões');

  if (hiitPrev.length > 0 && hiitCurr.length > 0) {
    const currSpd = hiitCurr.reduce((a, r) => a + r.speedTiro, 0) / hiitCurr.length;
    const prevSpd = hiitPrev.reduce((a, r) => a + r.speedTiro, 0) / hiitPrev.length;
    const diffSpd = currSpd - prevSpd;
    const sign = diffSpd >= 0 ? '+' : '';
    setTxt('dashCardioDeltaBadge', `${sign}${diffSpd.toFixed(1).replace('.', ',')} km/h ${labelComp}`);
  } else if (hiitCurr.length >= 2) {
    const diffSpd = hiitCurr[hiitCurr.length - 1].speedTiro - hiitCurr[0].speedTiro;
    const sign = diffSpd >= 0 ? '+' : '';
    setTxt('dashCardioDeltaBadge', `${sign}${diffSpd.toFixed(1).replace('.', ',')} km/h no período`);
  } else {
    setTxt('dashCardioDeltaBadge', `Base inicial (${labelComp})`);
  }

  const cardioChartEl = document.getElementById('dashChartCardio');
  if (cardioChartEl) {
    cardioChartEl.innerHTML = buildDualComboChartSVG(
      hiitBuckets,
      'dropBpm',
      'speedTiro',
      '#00F5EA',
      '#A4FF00',
      'Nenhuma sessão de 4x4 Norueguês registrada neste período.',
      ' bpm',
      { chartId: 'cardio' }
    );
    const cardioEntries = hiitBuckets.map((pt, idx) => ({
      title: pt.label,
      ratioX: (idx + 0.5) / Math.max(1, hiitBuckets.length),
      rows: [
        { label: 'Vel. 4x4', value: `${Number(pt.speedTiro || 0).toFixed(1).replace('.', ',')} km/h`, color: '#A4FF00' },
        { label: 'Queda HRR60', value: `${Math.round(Number(pt.dropBpm || 0))} bpm`, color: '#00F5EA' }
      ]
    }));
    bindDashboardChartInteractions(cardioChartEl, 'cardio', cardioEntries);
  }

  const cardioAlerts = [];
  const totalCardioCurr = hiitCurr.length + z2Curr.length;
  const totalCardioPrev = hiitPrev.length + z2Prev.length;

  if (totalCardioPrev > 0) {
    if (totalCardioCurr < totalCardioPrev) {
      cardioAlerts.push({
        tone: 'amber',
        icon: 'alert-triangle',
        title: 'Redução de Frequência Cardiorrespiratória',
        text: `Sessões aeróbicas caíram de ${totalCardioPrev} para ${totalCardioCurr} (${labelComp}). Mantenha 1x 4x4 e 1x Zona 2 por semana.`
      });
    } else {
      cardioAlerts.push({
        tone: 'emerald',
        icon: 'check-circle-2',
        title: 'Frequência Aeróbica Consistente',
        text: `${totalCardioCurr} sessões realizadas contra ${totalCardioPrev} no período anterior (${labelComp}).`
      });
    }
  } else if (lastHiit && lastHiit.fcFinal <= 166 && lastHiit.dropBpm >= 25) {
    cardioAlerts.push({
      tone: 'emerald',
      icon: 'trending-up',
      title: 'Adaptação Vagal • Subir Velocidade',
      text: `${hiitCurr.length} sessões de 4x4 registradas (${hiitCurr.map(x => x.dateISO.slice(8,10) + '/' + x.dateISO.slice(5,7)).join(', ')}). Queda de ${lastHiit.dropBpm} bpm no HRR60 habilita +0,3 km/h.`
    });
  } else {
    cardioAlerts.push({
      tone: 'blue',
      icon: 'activity',
      title: 'Monitoramento de Base Cardíaca',
      text: `${hiitCurr.length}x 4x4 e ${z2Curr.length}x Zona 2 no período atual.`
    });
  }

  if (z2Curr.length === 0) {
    cardioAlerts.push({
      tone: 'amber',
      icon: 'wind',
      title: 'Janela de Base Aeróbica (Zona 2)',
      text: `Nenhuma corrida de 5 km em Zona 2 neste período. Encaixe 1 sessão a 10,4 km/h (134–147 bpm) em dia livre de musculação.`
    });
  } else {
    cardioAlerts.push({
      tone: 'emerald',
      icon: 'heart-handshake',
      title: 'Equilíbrio 4x4 & Zona 2',
      text: `Rodagem de Zona 2 ativa sem interferência na recuperação muscular.`
    });
  }

  const cardioAlertsEl = document.getElementById('dashAlertsCardio');
  if (cardioAlertsEl) cardioAlertsEl.innerHTML = renderAlertBoxesHTML(cardioAlerts);

  // =========================================================================
  // 3. IMPEDÂNCIA (2 COLUNAS % MÚSCULO E GORDURA + 1 LINHA PESO KG)
  // =========================================================================
  const bioCurr = filterByDateWindow(dashboardData.bioHistory, 'date', currStart, currEnd);
  const bioPrev = filterByDateWindow(dashboardData.bioHistory, 'date', prevStart, prevEnd);

  const bioBuckets = bucketizeRecords(bioCurr, 'date', periodKey).map(b => {
    const avgMus = b.records.reduce((a, r) => a + (r.muscle || 0), 0) / b.records.length;
    const avgFat = b.records.reduce((a, r) => a + (r.fat || 0), 0) / b.records.length;
    const avgW = b.records.reduce((a, r) => a + (r.weight || 0), 0) / b.records.length;
    return {
      label: b.label,
      muscle: Number(avgMus.toFixed(2)),
      fat: Number(avgFat.toFixed(2)),
      weight: Number(avgW.toFixed(2))
    };
  });

  const latestBio = bioCurr.length > 0
    ? bioCurr[bioCurr.length - 1]
    : (dashboardData.bioHistory[dashboardData.bioHistory.length - 1] || null);

  if (latestBio) {
    const musTxt = latestBio.muscle != null ? `${Number(latestBio.muscle).toFixed(1).replace('.', ',')}% Músculo` : 'Sem % Músculo';
    const fatTxt = latestBio.fat != null ? `${Number(latestBio.fat).toFixed(1).replace('.', ',')}%` : '—';
    const wTxt = latestBio.weight != null ? `${Number(latestBio.weight).toFixed(1).replace('.', ',')} kg` : '—';
    setTxt('dashBioMainVal', musTxt);
    setTxt('dashBioSubVal', `Gordura: ${fatTxt} • Peso: ${wTxt} (${bioCurr.length} leit.)`);
  } else {
    setTxt('dashBioMainVal', 'Sem registros');
    setTxt('dashBioSubVal', 'Aguardando sincronização');
  }

  const bioChartEl = document.getElementById('dashChartBio');
  if (bioChartEl) {
    bioChartEl.innerHTML = buildBioColumnsAndWeightLineSVG(
      bioBuckets,
      'Nenhuma leitura de bioimpedância registrada neste período.',
      { chartId: 'bio' }
    );
    const bioEntries = bioBuckets.map((pt, idx) => ({
      title: pt.label,
      ratioX: (idx + 0.5) / Math.max(1, bioBuckets.length),
      rows: [
        { label: 'Músculo', value: `${Number(pt.muscle || 0).toFixed(1).replace('.', ',')}%`, color: '#30D158' },
        { label: 'Gordura', value: `${Number(pt.fat || 0).toFixed(1).replace('.', ',')}%`, color: '#FA114F' },
        { label: 'Peso', value: `${Number(pt.weight || 0).toFixed(1).replace('.', ',')} kg`, color: '#00F5EA' }
      ]
    }));
    bindDashboardChartInteractions(bioChartEl, 'bio', bioEntries);
  }

  const bioAlerts = [];
  if (bioCurr.length > 0 && bioPrev.length > 0) {
    const currW = bioCurr.reduce((a, r) => a + r.weight, 0) / bioCurr.length;
    const prevW = bioPrev.reduce((a, r) => a + r.weight, 0) / bioPrev.length;
    const currFat = bioCurr.reduce((a, r) => a + r.fat, 0) / bioCurr.length;
    const prevFat = bioPrev.reduce((a, r) => a + r.fat, 0) / bioPrev.length;
    const currMus = bioCurr.reduce((a, r) => a + r.muscle, 0) / bioCurr.length;
    const prevMus = bioPrev.reduce((a, r) => a + r.muscle, 0) / bioPrev.length;

    const diffW = currW - prevW;
    const diffFat = currFat - prevFat;
    const diffMus = currMus - prevMus;

    const signMus = diffMus >= 0 ? '+' : '';
    setTxt('dashBioDeltaBadge', `${signMus}${diffMus.toFixed(1).replace('.', ',')} p.p. Músculo ${labelComp}`);

    if (diffFat > 0.3 || (diffW > 0.5 && diffFat > 0)) {
      bioAlerts.push({
        tone: 'red',
        icon: 'alert-octagon',
        title: 'Alerta de Subida de Gordura / Peso',
        text: `Média de gordura variou +${diffFat.toFixed(1).replace('.', ',')} p.p. e peso ${diffW >= 0 ? '+' : ''}${diffW.toFixed(1).replace('.', ',')} kg (${labelComp}). Ajuste carboidratos noturnos e garanta a corrida em Zona 2.`
      });
    } else if (diffW > 0 && diffFat <= 0) {
      bioAlerts.push({
        tone: 'emerald',
        icon: 'trending-up',
        title: 'Ganho de Peso Limpo (Recomposição)',
        text: `Peso médio subiu +${diffW.toFixed(1).replace('.', ',')} kg com redução de ${diffFat.toFixed(1).replace('.', ',')} p.p. na gordura (${labelComp}), confirmando expansão de massa magra.`
      });
    } else {
      bioAlerts.push({
        tone: 'emerald',
        icon: 'check-circle-2',
        title: 'Controle de Gordura Corporal',
        text: `Gordura variou ${diffFat.toFixed(1).replace('.', ',')} p.p. e peso ${diffW.toFixed(1).replace('.', ',')} kg (${labelComp}). Composição sob controle.`
      });
    }

    if (diffMus < -0.2) {
      bioAlerts.push({
        tone: 'amber',
        icon: 'shield-alert',
        title: 'Atenção à Massa Muscular (Cláusula Proteção)',
        text: `Músculo esquelético recuou ${diffMus.toFixed(1).replace('.', ',')} p.p. (${labelComp}). Reforce 40–50g de proteína no almoço pós-treino e evite excesso de cardio.`
      });
    } else {
      bioAlerts.push({
        tone: 'emerald',
        icon: 'award',
        title: 'Evolução de Músculo Esquelético',
        text: `Média muscular avançou +${diffMus.toFixed(1).replace('.', ',')} p.p. (${labelComp}), atingindo pico de ${latestBio ? latestBio.muscle.toFixed(1).replace('.', ',') : '30,0'}%.`
      });
    }
  } else {
    const totalBioCount = dashboardData.bioHistory.length;
    const firstBioIso = dashboardData.bioHistory[0]?.date || '';
    const monthLabels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    let sinceLabel = 'o início do histórico';
    if (firstBioIso && firstBioIso.includes('-')) {
      const fp = firstBioIso.split('-');
      const mIdx = Math.max(0, Math.min(11, parseInt(fp[1], 10) - 1));
      sinceLabel = `${monthLabels[mIdx]}/${fp[0]}`;
    }
    setTxt('dashBioDeltaBadge', `${bioCurr.length} leituras (${labelComp})`);
    bioAlerts.push({
      tone: 'blue',
      icon: 'info',
      title: `Histórico Completo Carregado (${totalBioCount} Pesagens)`,
      text: `Exibindo ${bioCurr.length} leitura(s) nesta janela. Toque em "Últimos 6 meses" ou "Últimos 12 meses" acima para visualizar todas as ${totalBioCount} pesagens desde ${sinceLabel}.`
    });
    if (latestBio && latestBio.weight != null && latestBio.muscle != null && latestBio.fat != null) {
      bioAlerts.push({
        tone: 'emerald',
        icon: 'award',
        title: 'Status Atual da Bioimpedância',
        text: `Última leitura em ${Number(latestBio.weight).toFixed(1).replace('.', ',')} kg com ${Number(latestBio.muscle).toFixed(1).replace('.', ',')}% de músculo e ${Number(latestBio.fat).toFixed(1).replace('.', ',')}% de gordura.`
      });
    }
  }

  const bioAlertsEl = document.getElementById('dashAlertsBio');
  if (bioAlertsEl) bioAlertsEl.innerHTML = renderAlertBoxesHTML(bioAlerts);

  safeCreateIcons();
}
