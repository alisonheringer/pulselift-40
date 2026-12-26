// PulseLift 40 - Bento Cockpit OLED Widgets (Score Radial, Heatmap 12s, Radar 6 Eixos)

const BIOMECHANICAL_AXES = [
  { key: 'push_h', label: 'Emp. Horiz.', fullName: 'Empurrar Horizontal', angleDeg: -90 },
  { key: 'push_v', label: 'Emp. Vert.', fullName: 'Empurrar Vertical', angleDeg: -30 },
  { key: 'pull_v', label: 'Pux. Vert.', fullName: 'Puxar Vertical', angleDeg: 30 },
  { key: 'pull_h', label: 'Pux. Horiz.', fullName: 'Puxar Horizontal', angleDeg: 90 },
  { key: 'quad', label: 'Joelho/Quad.', fullName: 'Dominância de Joelho / Quadríceps', angleDeg: 150 },
  { key: 'hip', label: 'Quadril/Post.', fullName: 'Dominância de Quadril / Posterior', angleDeg: 210 }
];

const CATALOG_AXIS_OPTIONS = [
  ...BIOMECHANICAL_AXES.map(a => ({ key: a.key, label: a.label, fullName: a.fullName })),
  { key: 'core', label: 'Core', fullName: 'Core / Estabilização' }
];

function getMachineAxisLabel(axisKey) {
  const found = CATALOG_AXIS_OPTIONS.find(a => a.key === axisKey);
  return found ? found.label : 'Auto';
}

function classifyMachineAxis(machineName) {
  const trimmedKey = String(machineName || '').trim().toLowerCase();
  if (!trimmedKey) return null;

  if (typeof appState !== 'undefined' && appState && appState.machineAxisOverrides) {
    const custom = appState.machineAxisOverrides[trimmedKey];
    if (custom && CATALOG_AXIS_OPTIONS.some(a => a.key === custom)) {
      return custom;
    }
  }

  const raw = trimmedKey
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!raw) return null;

  if (/(chest press|pectoral|supino|peito|crucifixo|peck deck|fly|flexao|paralela|mergulho|dip)/.test(raw)) {
    return 'push_h';
  }
  if (/(shoulder press|desenvolvimento|ombro|militar|arnold|elevacao lateral|elevacao frontal|overhead)/.test(raw)) {
    return 'push_v';
  }
  if (/(lat machine|puxada|pulldown|barra fixa|pull-up|pull up|chin-up|graviton|dorsal)/.test(raw)) {
    return 'pull_v';
  }
  if (/(low row|remada|row|serrote|face pull|arm curl|rosca|biceps|triceps|cabo)/.test(raw)) {
    return 'pull_h';
  }
  if (/(leg press|leg extension|extensora|hack squat|agachamento|squat|afundo|passada|bulgaro|sissy|panturrilha|calf)/.test(raw)) {
    return 'quad';
  }
  if (/(leg curl|flexora|romanian|rdl|stiff|terra|deadlift|hip thrust|elevacao pelvica|gluteo|posterior)/.test(raw)) {
    return 'hip';
  }
  if (/(abdominal|crunch|prancha|plank|core|lombar)/.test(raw)) {
    return 'core';
  }
  return null;
}

function buildReadinessRingWidgetHTML(readiness) {
  const r = readiness || {
    score: 75,
    tier: 'verde',
    label: 'Verde',
    systems: []
  };
  const strokeMap = {
    verde: '#30D158',
    amarelo: '#FF9F0A',
    protecao: '#FA114F'
  };
  const ringColor = strokeMap[r.tier] || '#30D158';
  const radius = 32;
  const circ = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(100, Number(r.score) || 0));
  const dashOffset = circ * (1 - pct / 100);

  const miniSystems = (r.systems || []).slice(0, 4).map(sys => {
    const wPct = Math.round((Math.max(0, sys.score) / Math.max(1, sys.max || 25)) * 100);
    return `
      <div class="space-y-0.5">
        <div class="flex items-center justify-between text-[9px] font-mono">
          <span class="text-zinc-400 truncate">${escapeHtml(sys.short || sys.name)}</span>
          <strong class="text-white tabular-nums">${sys.score}/${sys.max || 25}</strong>
        </div>
        <div class="w-full h-1 rounded-full bg-white/10 overflow-hidden">
          <div class="h-full rounded-full" style="width:${wPct}%;background:${escapeHtml(sys.color || ringColor)}"></div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <button type="button" onclick="openReadinessBottomSheet()" class="bento-card w-full text-left bg-iosCard hover:bg-iosCardElevated active:scale-[0.98] transition-ui rounded-2xl p-3 border border-white/10 flex flex-col justify-between gap-2.5 h-full">
      <div class="flex items-center justify-between gap-2 w-full">
        <span class="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
          <i data-lucide="gauge" class="w-3.5 h-3.5 text-ringStand"></i> Score Motor 2.0
        </span>
        <span class="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-white/5 border border-white/10" style="color:${ringColor}">${escapeHtml(r.label || 'Verde')}</span>
      </div>

      <div class="flex items-center gap-3 w-full">
        <div class="relative w-20 h-20 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 80 80" class="w-20 h-20">
            <circle cx="40" cy="40" r="${radius}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="7"></circle>
            <circle cx="40" cy="40" r="${radius}" fill="none" stroke="${ringColor}" stroke-width="7" stroke-linecap="round" class="ring-circle" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"></circle>
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <strong class="text-xl font-mono font-extrabold text-white leading-none tabular-nums">${pct}</strong>
            <span class="text-[8px] font-mono uppercase text-zinc-400 mt-0.5">/ 100</span>
          </div>
        </div>
        <div class="flex-1 min-w-0 space-y-1.5">
          ${miniSystems}
        </div>
      </div>

      <div class="text-[10px] font-mono text-zinc-400 flex items-center justify-between border-t border-white/5 pt-1.5 w-full">
        <span class="truncate">Toque para abrir os 4 sistemas</span>
        <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-zinc-500 shrink-0"></i>
      </div>
    </button>
  `;
}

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

  const dayMap = {};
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

function buildConsistencyHeatmapHTML(heatmapData) {
  const hm = heatmapData || { days: [], activeDays: 0, weeklyStreak: 0 };
  const colorByLevel = {
    0: '#141416',
    1: 'rgba(0, 245, 234, 0.38)',
    2: '#30D158',
    3: '#A4FF00'
  };

  let colsHTML = '';
  for (let w = 0; w < 12; w++) {
    let colCells = '';
    for (let d = 0; d < 7; d++) {
      const cell = hm.days[w * 7 + d];
      if (!cell) continue;
      const bg = colorByLevel[cell.level] || colorByLevel[0];
      const glow = cell.level === 3 ? 'box-shadow:0 0 6px rgba(164,255,0,0.45);' : '';
      const border = cell.level === 0 ? 'border:1px solid rgba(255,255,255,0.05);' : '';
      colCells += `<button type="button" class="heatmap-cell w-full aspect-square rounded-[3px] transition-ui" data-heatmap-cell="1" data-date="${escapeHtml(cell.iso)}" data-level="${cell.level}" data-summary="${escapeHtml(cell.summary)}" aria-label="${escapeHtml(cell.summary)}" style="background:${bg};${border}${glow}" onclick="inspectHeatmapCell(this)" onmouseenter="inspectHeatmapCell(this)" onfocus="inspectHeatmapCell(this)"></button>`;
    }
    colsHTML += `<div class="grid grid-cols-1 gap-1">${colCells}</div>`;
  }

  const latestActive = [...(hm.days || [])].reverse().find(c => c.level > 0);
  const defaultReadout = latestActive ? latestActive.summary : 'Toque em um dia para inspecionar';

  return `
    <div class="bento-card bg-iosCard rounded-2xl p-3 border border-white/10 flex flex-col justify-between gap-2 h-full">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[10px] font-bold uppercase tracking-wider text-iosEmerald flex items-center gap-1">
          <i data-lucide="calendar" class="w-3.5 h-3.5"></i> Consistência • 12 Semanas
        </span>
        <span class="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-iosEmerald/15 text-iosEmerald border border-iosEmerald/30 tabular-nums">${hm.activeDays}d ativos • ${hm.weeklyStreak} sem.</span>
      </div>

      <div class="flex items-stretch gap-1.5">
        <div class="flex flex-col justify-between text-[8px] font-mono text-zinc-500 py-0.5 select-none">
          <span>S</span>
          <span>Q</span>
          <span>S</span>
          <span>D</span>
        </div>
        <div class="grid grid-cols-12 gap-1 flex-1" role="grid" aria-label="Matriz de consistência de 12 semanas">
          ${colsHTML}
        </div>
      </div>

      <div class="flex items-center justify-between gap-2 border-t border-white/5 pt-1.5 text-[9px] font-mono">
        <span id="dashHeatmapReadout" class="text-zinc-300 truncate">${escapeHtml(defaultReadout)}</span>
        <div class="flex items-center gap-1 shrink-0 text-zinc-500">
          <span>Menos</span>
          <span class="w-2 h-2 rounded-[2px] inline-block" style="background:#141416;border:1px solid rgba(255,255,255,0.08)"></span>
          <span class="w-2 h-2 rounded-[2px] inline-block" style="background:rgba(0,245,234,0.38)"></span>
          <span class="w-2 h-2 rounded-[2px] inline-block" style="background:#30D158"></span>
          <span class="w-2 h-2 rounded-[2px] inline-block" style="background:#A4FF00"></span>
          <span>Mais</span>
        </div>
      </div>
    </div>
  `;
}

function inspectHeatmapCell(el) {
  if (!el) return;
  const summary = el.getAttribute('data-summary') || '';
  const readout = document.getElementById('dashHeatmapReadout');
  if (readout && summary) readout.textContent = summary;
}

function computeBiomechanicalRadarData(sessions) {
  const counts = {
    push_h: 0,
    push_v: 0,
    pull_v: 0,
    pull_h: 0,
    quad: 0,
    hip: 0
  };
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

function buildBiomechanicalRadarSVG(radarData) {
  const rd = radarData || computeBiomechanicalRadarData([]);
  const cx = 130;
  const cy = 96;
  const maxR = 64;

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
  const dataPts = [];
  let dotsSVG = '';

  rd.axes.forEach(ax => {
    const outer = pointFor(ax.angleDeg, 1);
    spokesSVG += `<line x1="${cx}" y1="${cy}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}" stroke="rgba(255,255,255,0.09)" stroke-width="1" />`;

    const lblPt = pointFor(ax.angleDeg, 1.24);
    const anchor = Math.abs(lblPt.x - cx) < 8 ? 'middle' : (lblPt.x > cx ? 'start' : 'end');
    const dy = lblPt.y < cy - 35 ? '-2' : (lblPt.y > cy + 35 ? '6' : '3');
    labelsSVG += `<text x="${lblPt.x.toFixed(1)}" y="${(lblPt.y + Number(dy)).toFixed(1)}" fill="#D4D4D8" font-size="8.2" font-weight="600" font-family="SF Mono, monospace" text-anchor="${anchor}">${escapeHtml(ax.label)} (${ax.sets})</text>`;

    const valRatio = rd.totalSets > 0 ? Math.max(0.12, ax.normalized) : 0.12;
    const dp = pointFor(ax.angleDeg, valRatio);
    dataPts.push(`${dp.x.toFixed(1)},${dp.y.toFixed(1)}`);
    const isWeak = rd.weakest && rd.weakest.key === ax.key && rd.totalSets > 0 && ax.sets < rd.maxCount;
    const dotFill = isWeak ? '#FF9F0A' : '#00F5EA';
    dotsSVG += `<circle cx="${dp.x.toFixed(1)}" cy="${dp.y.toFixed(1)}" r="3.2" fill="#000" stroke="${dotFill}" stroke-width="2" />`;
  });

  const insightText = rd.totalSets > 0 && rd.weakest
    ? `Foco sugerido: ${rd.weakest.label} (${rd.weakest.sets} séries)`
    : 'Aguardando sessões de hipertrofia';

  return `
    <div class="bento-card bg-iosCard rounded-2xl p-3 border border-white/10 flex flex-col justify-between gap-1.5 h-full">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[10px] font-bold uppercase tracking-wider text-ringStand flex items-center gap-1">
          <i data-lucide="target" class="w-3.5 h-3.5"></i> Radar Biomecânico • 6 Eixos
        </span>
        <span class="text-[9px] font-mono text-zinc-400 tabular-nums">${rd.totalSets} séries</span>
      </div>

      <div class="w-full flex items-center justify-center">
        <svg viewBox="0 0 260 192" class="w-full max-w-[260px] h-40 overflow-visible" role="img" aria-label="Radar biomecânico de 6 eixos">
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

      <div class="text-[9px] font-mono text-zinc-400 border-t border-white/5 pt-1.5 flex items-center justify-between gap-2">
        <span class="truncate text-iosAmber">${escapeHtml(insightText)}</span>
        <span class="text-zinc-500 shrink-0">${rd.strongest ? escapeHtml(rd.strongest.label) : '—'}</span>
      </div>
    </div>
  `;
}
