// @ts-check
// PulseLift 40 - Bento Cockpit OLED Widgets (Score Radial, Heatmap 12s, Radar Grupo Muscular)
// BIOMECHANICAL_AXES, CATALOG_AXIS_OPTIONS e classifyMachineAxis vivem em src/core/physiology.js (6.8)

/** @param {string} axisKey */
function getMachineAxisLabel(axisKey) {
  const found = CATALOG_AXIS_OPTIONS.find(a => a.key === axisKey);
  return found ? found.label : 'Auto';
}

/** @param {Record<string, any> | null | undefined} readiness */
function buildReadinessRingWidgetHTML(readiness) {
  const r = readiness || {
    score: null,
    confidence: 0,
    tier: 'sem_dados',
    label: 'Sem dados',
    systems: []
  };
  /** @type {Record<string, string>} */
  const strokeMap = {
    verde: '#30D158',
    amarelo: '#FF9F0A',
    protecao: '#FA114F',
    sem_dados: '#52525B'
  };
  /** @type {Record<string, string>} */
  const textColorMap = {
    verde: '#30D158',
    amarelo: '#FF9F0A',
    protecao: '#FF5C85',
    sem_dados: '#A1A1AA'
  };
  const hasScore = r.score !== null && r.score !== undefined && Number.isFinite(Number(r.score));
  const ringColor = strokeMap[r.tier] || '#52525B';
  const badgeTextColor = textColorMap[r.tier] || '#A1A1AA';
  const radius = 32;
  const circ = 2 * Math.PI * radius;
  const pct = hasScore ? Math.max(0, Math.min(100, Number(r.score))) : 0;
  const dashOffset = circ * (1 - pct / 100);
  const confPct = Number.isFinite(Number(r.confidence)) ? Math.max(0, Math.min(100, Math.round(Number(r.confidence)))) : 0;

  const miniSystems = (r.systems || []).slice(0, 4).map((/** @type {any} */ sys) => {
    const sysHasData = sys.score !== null && sys.score !== undefined && Number.isFinite(Number(sys.score));
    const wPct = sysHasData ? Math.round((Math.max(0, Number(sys.score)) / Math.max(1, sys.max || 25)) * 100) : 0;
    const valTxt = sysHasData ? `${sys.score}/${sys.max || 25}` : 'Sem dados';
    return `
      <div class="space-y-0.5">
        <div class="flex items-center justify-between text-[11px] font-mono">
          <span class="text-zinc-400 truncate">${escapeHtml(sys.short || sys.name)}</span>
          <strong class="${sysHasData ? 'text-white' : 'text-zinc-400'} tabular-nums">${valTxt}</strong>
        </div>
        <div class="w-full h-1 rounded-full bg-white/10 overflow-hidden">
          <div class="h-full rounded-full" style="width:${wPct}%;background:${escapeHtml(sys.color || ringColor)}"></div>
        </div>
      </div>
    `;
  }).join('');

  const ringAria = hasScore
    ? `Score Motor Evolutivo ${pct} de 100 (${r.label || 'Pronto'}), confiança ${confPct}%`
    : 'Score Motor Evolutivo sem dados suficientes';
  const scoreHumanLine = typeof buildHumanCockpitSummaries === 'function'
    ? buildHumanCockpitSummaries({ readiness: r }).scoreLine
    : (hasScore ? (r.tier === 'verde' ? 'Corpo pronto para treinar forte hoje.' : (r.tier === 'amarelo' ? 'Treino normal — monitore cansaço e sono.' : 'Priorize recuperação ou treino leve hoje.')) : 'Registre treinos para medir sua prontidão.');

  return `
    <button type="button" data-act="openReadinessBottomSheet" class="bento-card w-full text-left bg-iosCard hover:bg-iosCardElevated active:scale-[0.98] transition-ui rounded-2xl p-3 border border-white/10 flex flex-col justify-between gap-2.5 h-full">
      <div class="flex items-center justify-between gap-2 w-full">
        <span class="text-[11px] font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1">
          <i data-lucide="gauge" class="w-3.5 h-3.5 text-ringStand"></i> Score Motor
        </span>
        <span class="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-white/5 border border-white/10" style="color:${badgeTextColor}">${escapeHtml(r.label || 'Sem dados')}</span>
      </div>

      <div class="flex items-center gap-3 w-full">
        <div class="relative w-20 h-20 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 80 80" class="w-20 h-20" role="img" aria-label="${escapeHtml(ringAria)}">
            <circle cx="40" cy="40" r="${radius}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="7"></circle>
            <circle cx="40" cy="40" r="${radius}" fill="none" stroke="${ringColor}" stroke-width="7" stroke-linecap="round" class="ring-circle" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"></circle>
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <strong class="text-xl font-mono font-extrabold text-white leading-none tabular-nums">${hasScore ? pct : '—'}</strong>
            <span class="text-[11px] font-mono uppercase text-zinc-400 mt-0.5">${hasScore ? '/100' : 's/ dados'}</span>
          </div>
        </div>
        <div class="flex-1 min-w-0 space-y-1.5">
          ${miniSystems}
        </div>
      </div>

      <div class="border-t border-white/5 pt-1.5 w-full space-y-0.5">
        <p class="text-[11px] text-zinc-200 font-medium truncate" data-bento-human-line="score">${escapeHtml(scoreHumanLine)}</p>
        <div class="text-[11px] font-mono text-zinc-400 flex items-center justify-between w-full">
          <span class="truncate">Confiança: ${confPct}% • ver 4 sistemas</span>
          <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-zinc-400 shrink-0"></i>
        </div>
      </div>
    </button>
  `;
}

/**
 * @param {Partial<DashboardData> | null | undefined} data
 * @param {Date} [anchorDate]
 */
function computeConsistencyHeatmapData(data, anchorDate) {
  const src = data || {};
  const anchor = anchorDate instanceof Date && !isNaN(anchorDate.getTime())
    ? new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate(), 12, 0, 0)
    : new Date();
  const msPerDay = 86400000;

  const dow = anchor.getDay();
  const daysToSunday = dow === 0 ? 0 : (7 - dow);
  const endDate = new Date(anchor.getTime() + daysToSunday * msPerDay);
  const startDate = new Date(endDate.getTime() - 83 * msPerDay);

  /** @type {Record<string, { hip: number, hiit: number, z2: number, bio: number }>} */
  const dayMap = {};
  /** @param {any} isoRaw @param {'hip' | 'hiit' | 'z2' | 'bio'} type */
  const register = (isoRaw, type) => {
    const iso = normalizeToISODate(isoRaw);
    if (!iso) return;
    if (!dayMap[iso]) {
      dayMap[iso] = { hip: 0, hiit: 0, z2: 0, bio: 0 };
    }
    dayMap[iso][type] += 1;
  };

  (src.hypertrophySessions || []).forEach(s => register(s && s.dateISO, 'hip'));
  (src.hiitSessions || []).forEach(s => register(s && s.dateISO, 'hiit'));
  (src.z2Sessions || []).forEach(s => register(s && s.dateISO, 'z2'));
  (src.bioHistory || []).forEach(b => register(b && b.date, 'bio'));

  const days = [];
  let activeWorkoutDays = 0;
  let totalEvents = 0;
  const activeWeeks = new Array(12).fill(false);

  for (let i = 0; i < 84; i++) {
    const dt = new Date(startDate.getTime() + i * msPerDay);
    const iso = getLocalISODate(dt);
    const entry = dayMap[iso] || { hip: 0, hiit: 0, z2: 0, bio: 0 };
    const workouts = entry.hip + entry.hiit + entry.z2;
    const score = entry.hip * 2 + entry.hiit * 2 + entry.z2 * 1.5 + entry.bio * 0.5;
    let level = 0;
    if (score >= 3 || workouts >= 2) level = 3;
    else if (workouts >= 1) level = 2;
    else if (entry.bio > 0) level = 1;

    if (workouts > 0) {
      activeWorkoutDays++;
      activeWeeks[Math.floor(i / 7)] = true;
    }
    totalEvents += workouts + entry.bio;

    const parts = [];
    if (entry.hip > 0) parts.push('Hipertrofia');
    if (entry.hiit > 0) parts.push('4x4');
    if (entry.z2 > 0) parts.push('Zona 2');
    if (entry.bio > 0) parts.push('Bio');

    const dmy = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
    days.push({
      iso,
      label: dmy,
      weekIdx: Math.floor(i / 7),
      dayIdx: i % 7,
      level,
      workouts,
      counts: entry,
      summary: parts.length > 0 ? `${dmy} • ${parts.join(' + ')}` : `${dmy} • Sem registro`
    });
  }

  let weeklyStreak = 0;
  for (let w = 11; w >= 0; w--) {
    if (activeWeeks[w]) weeklyStreak++;
    else if (w === 11) continue;
    else break;
  }

  return {
    days,
    activeDays: activeWorkoutDays,
    totalEvents,
    weeklyStreak,
    startISO: days[0]?.iso || '',
    endISO: days[days.length - 1]?.iso || ''
  };
}

/** @param {ReturnType<typeof computeConsistencyHeatmapData> | null | undefined} heatmapData */
function buildConsistencyHeatmapHTML(heatmapData) {
  const hm = heatmapData || { days: [], activeDays: 0, weeklyStreak: 0 };
  /** @type {Record<number, string>} */
  const colorByLevel = {
    0: '#141416',
    1: 'rgba(0, 245, 234, 0.38)',
    2: '#30D158',
    3: '#A4FF00'
  };

  let colsHTML = '';
  /** @type {Record<number, string>} */
  const glyphByLevel = {
    0: '',
    1: '<span aria-hidden="true" class="text-white/85">·</span>',
    2: '<span aria-hidden="true" class="text-black/80">▪</span>',
    3: '<span aria-hidden="true" class="text-black">◆</span>'
  };
  for (let w = 0; w < 12; w++) {
    let colCells = '';
    for (let d = 0; d < 7; d++) {
      const cell = hm.days[w * 7 + d];
      if (!cell) continue;
      const bg = colorByLevel[cell.level] || colorByLevel[0];
      const glow = cell.level === 3 ? 'border:1px solid #F5F5F7;' : '';
      const border = cell.level === 0 ? 'border:1px solid #38383A;' : (cell.level === 2 ? 'border:1px solid rgba(48,209,88,0.8);' : '');
      const glyph = glyphByLevel[cell.level] || '';
      colCells += `<div role="gridcell" tabindex="0" class="heatmap-cell w-full aspect-square rounded-[3px] transition-ui cursor-pointer" data-heatmap-cell="1" data-act="inspectHeatmapCell" data-date="${escapeHtml(cell.iso)}" data-level="${cell.level}" data-summary="${escapeHtml(cell.summary)}" aria-label="${escapeHtml(cell.summary)}" style="background-color:${bg};${border}${glow}">${glyph}</div>`;
    }
    colsHTML += `<div class="grid grid-cols-1 gap-1" role="row">${colCells}</div>`;
  }

  const latestActive = [...(hm.days || [])].reverse().find(c => c.level > 0);
  const defaultReadout = latestActive ? latestActive.summary : 'Toque em um dia para inspecionar';
  const hmHumanLine = typeof buildHumanCockpitSummaries === 'function'
    ? buildHumanCockpitSummaries({ heatmap: hm }).heatmapLine
    : `${hm.activeDays} dias ativos nas últimas 12 semanas`;

  return `
    <div class="bento-card bg-iosCard rounded-2xl p-3 border border-white/10 flex flex-col justify-between gap-2 h-full">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold uppercase tracking-wider text-iosEmerald flex items-center gap-1">
          <i data-lucide="calendar" class="w-3.5 h-3.5"></i> Consistência • 12 Sem.
        </span>
        <span class="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-iosEmerald/15 text-iosEmerald border border-iosEmerald/30 tabular-nums shrink-0">${hm.activeDays}d • ${hm.weeklyStreak} sem.</span>
      </div>

      <div class="flex items-stretch gap-1.5">
        <div class="flex flex-col justify-between text-[11px] font-mono text-zinc-400 py-0.5 select-none leading-none">
          <span>Seg</span>
          <span>Qua</span>
          <span>Sex</span>
          <span>Dom</span>
        </div>
        <div class="grid grid-cols-12 gap-1 flex-1" role="grid" aria-label="Matriz de consistência de 12 semanas">
          ${colsHTML}
        </div>
      </div>

      <div class="border-t border-white/10 pt-1.5 space-y-0.5">
        <p class="text-[11px] text-zinc-200 font-medium truncate" data-bento-human-line="heatmap">${escapeHtml(hmHumanLine)}</p>
        <div class="flex items-center justify-between gap-2 text-[11px] font-mono">
          <span id="dashHeatmapReadout" aria-live="polite" class="text-zinc-400 truncate">${escapeHtml(defaultReadout)}</span>
          <div class="flex items-center gap-1 shrink-0 text-zinc-400">
            <span>-</span>
            <span class="inline-block w-3 h-3 rounded-[2px]" data-level="0" style="background-color:#141416;border:1px solid #38383A" aria-hidden="true"></span>
            <span class="inline-block w-3 h-3 rounded-[2px]" data-level="1" style="background-color:rgba(0,245,234,0.45)" aria-hidden="true"></span>
            <span class="inline-block w-3 h-3 rounded-[2px]" data-level="2" style="background-color:#30D158" aria-hidden="true"></span>
            <span class="inline-block w-3 h-3 rounded-[2px]" data-level="3" style="background-color:#A4FF00;border:1px solid #F5F5F7" aria-hidden="true"></span>
            <span>+</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

/** @param {Element | null} el */
function inspectHeatmapCell(el) {
  if (!el) return;
  const summary = el.getAttribute('data-summary') || '';
  const readout = document.getElementById('dashHeatmapReadout');
  if (readout && summary) readout.textContent = summary;
}

/** @param {Array<HypertrophySession> | null | undefined} sessions */
function computeBiomechanicalRadarData(sessions) {
  /** @type {Record<string, number>} */
  const counts = {};
  BIOMECHANICAL_AXES.forEach(ax => { counts[ax.key] = 0; });
  let totalSets = 0;
  let coreSets = 0;

  (sessions || []).forEach(sess => {
    const sets = (sess && Array.isArray(sess.sets)) ? sess.sets : [];
    sets.forEach(st => {
      const axis = classifyMachineAxis(st && st.machine);
      if (axis && Object.prototype.hasOwnProperty.call(counts, axis)) {
        counts[axis] += 1;
        totalSets += 1;
      } else if (axis === 'core') {
        coreSets += 1;
      }
    });
  });

  const maxCount = Math.max(1, ...Object.values(counts));
  const axes = BIOMECHANICAL_AXES.map(ax => {
    const sets = counts[ax.key] || 0;
    const normalized = totalSets > 0 ? Number((sets / maxCount).toFixed(3)) : 0;
    return {
      key: ax.key,
      label: ax.label,
      fullName: ax.fullName,
      angleDeg: ax.angleDeg,
      sets,
      normalized
    };
  });

  const sorted = axes.slice().sort((a, b) => b.sets - a.sets);
  const strongest = totalSets > 0 ? sorted[0] : null;
  const weakest = totalSets > 0 ? sorted[sorted.length - 1] : null;

  return {
    axes,
    totalSets,
    coreSets,
    maxCount,
    strongest,
    weakest
  };
}

/** @param {ReturnType<typeof computeBiomechanicalRadarData> | null | undefined} radarData */
function buildBiomechanicalRadarSVG(radarData) {
  const rd = radarData || computeBiomechanicalRadarData([]);
  const cx = 160;
  const cy = 112;
  const maxR = 66;

  /** @param {number} angleDeg @param {number} ratio */
  const pointFor = (angleDeg, ratio) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + Math.cos(rad) * maxR * ratio,
      y: cy + Math.sin(rad) * maxR * ratio
    };
  };

  let ringsSVG = '';
  [0.33, 0.66, 1.0].forEach(level => {
    const pts = rd.axes
      .map(ax => {
        const p = pointFor(ax.angleDeg, level);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');
    ringsSVG += `<polygon points="${pts}" fill="none" stroke="rgba(255,255,255,0.1)" stroke-dasharray="${level < 1 ? '2 2' : 'none'}" stroke-width="1" />`;
  });

  let spokesSVG = '';
  let labelsSVG = '';
  /** @type {Array<string>} */
  const dataPts = [];
  let dotsSVG = '';

  rd.axes.forEach(ax => {
    const outer = pointFor(ax.angleDeg, 1);
    spokesSVG += `<line x1="${cx}" y1="${cy}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}" stroke="rgba(255,255,255,0.09)" stroke-width="1" />`;

    const lblPt = pointFor(ax.angleDeg, 1.24);
    const anchor = Math.abs(lblPt.x - cx) < 10 ? 'middle' : (lblPt.x > cx ? 'start' : 'end');
    const dy = lblPt.y < cy - 42 ? '-4' : (lblPt.y > cy + 42 ? '11' : '4');
    labelsSVG += `<text x="${lblPt.x.toFixed(1)}" y="${(lblPt.y + Number(dy)).toFixed(1)}" fill="#D4D4D8" font-size="11" font-weight="600" font-family="SF Mono, monospace" text-anchor="${anchor}">${escapeHtml(ax.label)} (${ax.sets})</text>`;

    const valRatio = rd.totalSets > 0 ? Math.max(0.12, ax.normalized) : 0.12;
    const dp = pointFor(ax.angleDeg, valRatio);
    dataPts.push(`${dp.x.toFixed(1)},${dp.y.toFixed(1)}`);
    const isWeak = rd.weakest && rd.weakest.key === ax.key && rd.totalSets > 0 && ax.sets < rd.maxCount;
    if (isWeak) {
      const r = 4.6;
      const dPts = `${dp.x.toFixed(1)},${(dp.y - r).toFixed(1)} ${(dp.x + r).toFixed(1)},${dp.y.toFixed(1)} ${dp.x.toFixed(1)},${(dp.y + r).toFixed(1)} ${(dp.x - r).toFixed(1)},${dp.y.toFixed(1)}`;
      dotsSVG += `<polygon points="${dPts}" fill="#000" stroke="#FF9F0A" stroke-width="2" data-radar-weak="true" />`;
    } else {
      dotsSVG += `<circle cx="${dp.x.toFixed(1)}" cy="${dp.y.toFixed(1)}" r="3.2" fill="#000" stroke="#00F5EA" stroke-width="2" />`;
    }
  });

  const coreNote = rd.coreSets > 0 ? ` + ${rd.coreSets} Core` : '';
  const calvesAxis = rd.axes.find(ax => ax.key === 'calves');
  const calvesSets = calvesAxis ? calvesAxis.sets : 0;
  const insightText = typeof buildHumanCockpitSummaries === 'function'
    ? buildHumanCockpitSummaries({ radar: rd }).radarLine
    : (rd.totalSets > 0 && rd.weakest
      ? `Faltou atenção em: ${rd.weakest.label}`
      : 'Aguardando sessões de força');

  const radarAria = rd.totalSets > 0 && rd.weakest && rd.strongest
    ? `Radar muscular de ${rd.axes.length} grupos: ${rd.totalSets} séries totais, maior foco em ${rd.strongest.label} (${rd.strongest.sets}) e menor em ${rd.weakest.label} (${rd.weakest.sets}), Core ${rd.coreSets} séries, Panturrilha ${calvesSets} séries`
    : `Radar muscular de ${rd.axes.length} grupos sem sessões registradas`;

  const coreChipCls = rd.coreSets > 0 ? 'text-iosEmerald' : 'text-iosAmber';
  const calvesChipCls = calvesSets > 0 ? 'text-iosEmerald' : 'text-iosAmber';

  return `
    <div class="bento-card bg-iosCard rounded-2xl p-3 border border-white/10 flex flex-col justify-between gap-1.5 h-full">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold uppercase tracking-wider text-ringStand flex items-center gap-1">
          <i data-lucide="target" class="w-3.5 h-3.5"></i> Radar Muscular • ${rd.axes.length} Grupos
        </span>
        <span class="text-[11px] font-mono text-zinc-400 tabular-nums">${rd.totalSets} sér.${coreNote}</span>
      </div>

      <div class="w-full flex items-center justify-center">
        <svg viewBox="0 0 320 224" class="w-full max-w-[300px] h-44 overflow-visible" role="img" aria-label="${escapeHtml(radarAria)}">
          <title>${escapeHtml(radarAria)}</title>
          <defs>
            <linearGradient id="pl40RadarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#00F5EA" stop-opacity="0.38" />
              <stop offset="100%" stop-color="#30D158" stop-opacity="0.18" />
            </linearGradient>
          </defs>
          ${ringsSVG}
          ${spokesSVG}
          <polygon points="${dataPts.join(' ')}" fill="url(#pl40RadarGrad)" stroke="#00F5EA" stroke-width="2" stroke-linejoin="round" />
          ${dotsSVG}
          ${labelsSVG}
        </svg>
      </div>

      <div class="text-[11px] font-mono text-zinc-400 border-t border-white/5 pt-1.5 space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="truncate text-iosAmber">${escapeHtml(insightText)}</span>
          <span class="text-zinc-400 shrink-0">${rd.strongest ? escapeHtml(rd.strongest.label) : '—'}</span>
        </div>
        <div class="flex items-center justify-between gap-2 text-[11px]">
          <span data-radar-core-chip class="${coreChipCls} font-bold tabular-nums">Core: ${rd.coreSets} sér.</span>
          <span data-radar-calves-chip class="${calvesChipCls} font-bold tabular-nums">Panturrilha: ${calvesSets} sér.</span>
        </div>
      </div>
    </div>
  `;
}
