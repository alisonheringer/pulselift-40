// @ts-check
// PulseLift 40 - Dashboard Cockpit & Dual Lenses Orchestrator (Onda 3)

/** @param {string} periodKey @param {boolean} [shouldSync] */
function setDashboardPeriod(periodKey, shouldSync = true) {
  appState.dashboardPeriod = periodKey;
  ['30d', '6m', '12m'].forEach(k => {
    const btn = document.getElementById(`dashPeriodBtn-${k}`);
    if (!btn) return;
    if (k === periodKey) {
      btn.className = 'py-2 px-2 rounded-lg text-center transition-ui active:scale-[0.97] bg-iosInput border border-ringMove/70 shadow-sm';
      btn.setAttribute('aria-selected', 'true');
    } else {
      btn.className = 'py-2 px-2 rounded-lg text-center transition-ui active:scale-[0.97] hover:bg-white/5 border border-transparent';
      btn.setAttribute('aria-selected', 'false');
    }
  });

  /** @type {Record<string, string>} */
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

function getDashboardRenderContext() {
  const periodKey = appState.dashboardPeriod || '30d';
  const windows = getPeriodWindows(periodKey);
  /** @param {string} id @param {string} txt */
  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  return { periodKey, ...windows, setTxt };
}

/** @param {string} lensKey */
function setDashboardCardioLens(lensKey) {
  appState.dashboardCardioLens = lensKey === 'z2' ? 'z2' : '4x4';
  const ctx = getDashboardRenderContext();
  const hiitCurr = filterByDateWindow(dashboardData.hiitSessions, 'dateISO', ctx.currStart, ctx.currEnd);
  const hiitPrev = filterByDateWindow(dashboardData.hiitSessions, 'dateISO', ctx.prevStart, ctx.prevEnd);
  const z2Curr = filterByDateWindow(dashboardData.z2Sessions, 'dateISO', ctx.currStart, ctx.currEnd);
  const z2Prev = filterByDateWindow(dashboardData.z2Sessions, 'dateISO', ctx.prevStart, ctx.prevEnd);
  renderDashboardCardioCard(ctx.periodKey, hiitCurr, hiitPrev, z2Curr, z2Prev, ctx.labelComp, ctx.setTxt);
  const cardioRoot = document.getElementById('dashChartCardio')?.closest('section') || document.getElementById('tab-dashboard');
  if (typeof safeCreateIcons === 'function') safeCreateIcons(cardioRoot);
}

/** @param {string} filterKey */
function setDashboardZ2SurfaceFilter(filterKey) {
  appState.dashboardZ2SurfaceFilter = filterKey === 'esteira' ? 'esteira' : 'all';
  const ctx = getDashboardRenderContext();
  const hiitCurr = filterByDateWindow(dashboardData.hiitSessions, 'dateISO', ctx.currStart, ctx.currEnd);
  const hiitPrev = filterByDateWindow(dashboardData.hiitSessions, 'dateISO', ctx.prevStart, ctx.prevEnd);
  const z2Curr = filterByDateWindow(dashboardData.z2Sessions, 'dateISO', ctx.currStart, ctx.currEnd);
  const z2Prev = filterByDateWindow(dashboardData.z2Sessions, 'dateISO', ctx.prevStart, ctx.prevEnd);
  renderDashboardCardioCard(ctx.periodKey, hiitCurr, hiitPrev, z2Curr, z2Prev, ctx.labelComp, ctx.setTxt);
  const cardioRoot = document.getElementById('dashChartCardio')?.closest('section') || document.getElementById('tab-dashboard');
  if (typeof safeCreateIcons === 'function') safeCreateIcons(cardioRoot);
}

/** @param {string} lensKey */
function setDashboardBioLens(lensKey) {
  appState.dashboardBioLens = lensKey === 'kg' ? 'kg' : 'pct';
  const ctx = getDashboardRenderContext();
  const bioCurr = filterByDateWindow(dashboardData.bioHistory, 'date', ctx.currStart, ctx.currEnd);
  const bioPrev = filterByDateWindow(dashboardData.bioHistory, 'date', ctx.prevStart, ctx.prevEnd);
  renderDashboardBioCard(ctx.periodKey, bioCurr, bioPrev, ctx.labelComp, ctx.setTxt);
  const bioRoot = document.getElementById('dashChartBio')?.closest('section') || document.getElementById('tab-dashboard');
  if (typeof safeCreateIcons === 'function') safeCreateIcons(bioRoot);
}

/** @param {string} machineName */
function setDashboardMachineFilter(machineName) {
  appState.dashboardSelectedMachine = String(machineName || '').trim();
  const ctx = getDashboardRenderContext();
  const hipCurr = filterByDateWindow(dashboardData.hypertrophySessions, 'dateISO', ctx.currStart, ctx.currEnd);
  const hipPrev = filterByDateWindow(dashboardData.hypertrophySessions, 'dateISO', ctx.prevStart, ctx.prevEnd);
  renderDashboardHypertrophyCard(ctx.periodKey, hipCurr, hipPrev, ctx.labelComp, ctx.setTxt);
  const hipRoot = document.getElementById('dashChartHip')?.closest('section') || document.getElementById('tab-dashboard');
  if (typeof safeCreateIcons === 'function') safeCreateIcons(hipRoot);
}

/** @param {string} machineName */
function openMachineInDashboard(machineName) {
  appState.dashboardSelectedMachine = String(machineName || '').trim();
  if (typeof switchTab === 'function') {
    switchTab('dashboard', false);
  } else {
    renderDashboard();
  }
}

function getReferenceAnchorDate() {
  /** @type {Array<string>} */
  const allDates = [];
  (dashboardData.hypertrophySessions || []).forEach(s => { if (s.dateISO) allDates.push(s.dateISO); });
  (dashboardData.hiitSessions || []).forEach(s => { if (s.dateISO) allDates.push(s.dateISO); });
  (dashboardData.z2Sessions || []).forEach(s => { if (s.dateISO) allDates.push(s.dateISO); });
  (dashboardData.bioHistory || []).forEach(s => { if (s.date) allDates.push(s.date); });
  const inputDate = getInputVal('workoutDate');
  if (inputDate) allDates.push(inputDate);
  allDates.sort();
  const maxISO = allDates.length > 0 ? allDates[allDates.length - 1] : getLocalISODate();
  return new Date(maxISO + 'T12:00:00');
}

/** @param {string} periodKey */
function getPeriodWindows(periodKey) {
  const anchor = getReferenceAnchorDate();
  const daysSpan = periodKey === '30d' ? 32 : (periodKey === '6m' ? 185 : 366);
  const msPerDay = 86400000;

  const currEnd = new Date(anchor.getTime());
  const currStart = new Date(anchor.getTime() - (daysSpan - 1) * msPerDay);
  const prevEnd = new Date(currStart.getTime() - msPerDay);
  const prevStart = new Date(prevEnd.getTime() - (daysSpan - 1) * msPerDay);

  const labelComp = periodKey === '30d' ? 'vs. 31–60d atrás' : (periodKey === '6m' ? 'vs. 7–12m atrás' : 'vs. 13–24m atrás');
  return { currStart, currEnd, prevStart, prevEnd, daysSpan, labelComp };
}

/**
 * @template {Record<string, any>} T
 * @param {Array<T> | null | undefined} items
 * @param {string} dateProp
 * @param {Date} startDt
 * @param {Date} endDt
 * @returns {Array<T>}
 */
function filterByDateWindow(items, dateProp, startDt, endDt) {
  return (items || []).filter(item => {
    const iso = normalizeToISODate(item[dateProp]);
    if (!iso) return false;
    const dt = new Date(iso + 'T12:00:00');
    return dt >= startDt && dt <= endDt;
  });
}

/**
 * @template {Record<string, any>} T
 * @param {Array<T> | null | undefined} items
 * @param {string} dateProp
 * @param {string} periodKey
 * @returns {Array<{ key: string, label: string, sortVal: number, records: Array<T> }>}
 */
function bucketizeRecords(items, dateProp, periodKey) {
  /** @type {Record<string, { key: string, label: string, sortVal: number, records: Array<T> }>} */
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

/** @param {Array<{ tone: string, icon?: string, title: string, text: string }> | null | undefined} alertsArray */
function renderAlertBoxesHTML(alertsArray) {
  return (alertsArray || []).slice(0, 2).map(a => {
    /** @type {Record<string, string>} */
    const toneMap = {
      emerald: 'bg-iosEmerald/15 border-iosEmerald/40 text-iosEmerald',
      amber: 'bg-iosAmber/15 border-iosAmber/40 text-iosAmber',
      red: 'bg-ringMove/15 border-ringMove/40 text-ringMoveText',
      blue: 'bg-iosBlue/15 border-iosBlue/40 text-blue-400'
    };
    const cls = toneMap[a.tone] || toneMap.blue;
    return `
      <div class="p-2.5 rounded-xl border ${cls} flex items-start gap-2">
        <i data-lucide="${escapeHtml(a.icon || 'info')}" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div class="text-xs leading-snug">
          <strong class="font-bold uppercase tracking-wider block text-[11px]">${escapeHtml(a.title)}</strong>
          <span class="text-zinc-200 font-normal">${escapeHtml(a.text)}</span>
        </div>
      </div>
    `;
  }).join('');
}

/** @param {Array<HypertrophySession> | null | undefined} sessions */
function collectDashboardMachines(sessions) {
  /** @type {Map<string, string>} */
  const map = new Map();
  (sessions || []).forEach(sess => {
    (sess && Array.isArray(sess.sets) ? sess.sets : []).forEach(s => {
      const name = String(s && s.machine || '').trim();
      const key = name.toLowerCase();
      if (name && !map.has(key)) map.set(key, name);
    });
  });
  return [...map.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** @param {Array<HypertrophySession> | null | undefined} hipCurr */
function renderDashboardBentoCockpit(hipCurr) {
  const scoreEl = document.getElementById('dashBentoScore');
  const heatmapEl = document.getElementById('dashBentoHeatmap');
  const radarEl = document.getElementById('dashBentoRadar');
  if (!scoreEl && !heatmapEl && !radarEl) return;

  const readiness = typeof getLatestMotorReadiness === 'function'
    ? getLatestMotorReadiness()
    : computeMotorReadinessScore({
      profile: getUserProfile(),
      bioHistory: dashboardData.bioHistory,
      hiitSessions: dashboardData.hiitSessions,
      z2Sessions: dashboardData.z2Sessions,
      hypertrophySessions: dashboardData.hypertrophySessions
    });

  if (scoreEl) {
    scoreEl.innerHTML = buildReadinessRingWidgetHTML(readiness);
  }
  if (heatmapEl) {
    const hmData = computeConsistencyHeatmapData(dashboardData, getReferenceAnchorDate());
    heatmapEl.innerHTML = buildConsistencyHeatmapHTML(hmData);
  }
  if (radarEl) {
    const radarSessions = (hipCurr && hipCurr.length > 0) ? hipCurr : (dashboardData.hypertrophySessions || []);
    const radarData = computeBiomechanicalRadarData(radarSessions);
    radarEl.innerHTML = buildBiomechanicalRadarSVG(radarData);
  }
  renderDashboardWeeklyRings();
}

function renderDashboardWeeklyRings() {
  const container = document.getElementById('dashWeeklyRingsSection');
  if (!container || typeof computeWeeklyRingsSummary !== 'function') return;
  const summary = computeWeeklyRingsSummary(dashboardData, getUserProfile(), getReferenceAnchorDate());
  const radii = [36, 27, 18];
  const ringsSvgParts = summary.rings.map((r, idx) => {
    const rad = radii[idx];
    const circ = 2 * Math.PI * rad;
    const offset = circ * (1 - Math.min(1, r.ratio));
    return `
      <circle cx="44" cy="44" r="${rad}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="6" />
      <circle cx="44" cy="44" r="${rad}" fill="none" stroke="${escapeHtml(r.color)}" stroke-width="6" stroke-linecap="round"
        stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 44 44)" />
    `;
  }).join('');

  const ariaSummary = `Anéis semanais dos últimos 7 dias: Força ${summary.forcaCount} de ${summary.forcaTarget}, 4x4 ${summary.hiitCount} de ${summary.hiitTarget}, Zona 2 ${summary.z2Minutes} de ${summary.z2MinTarget} minutos`;

  container.innerHTML = `
    <div class="bg-iosCard rounded-2xl p-3 border border-white/10 flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap">
      <div class="flex items-center gap-3 min-w-0">
        <svg viewBox="0 0 88 88" class="w-20 h-20 shrink-0" role="img" aria-label="${escapeHtml(ariaSummary)}">
          ${ringsSvgParts}
          <text x="44" y="47" text-anchor="middle" fill="#FFFFFF" font-size="13" font-weight="800" font-family="ui-monospace, monospace">${summary.closedCount}/3</text>
        </svg>
        <div class="min-w-0 space-y-1">
          <div class="text-[11px] font-bold uppercase tracking-wider text-ringExercise">Anéis Semanais (7d)</div>
          <div class="grid grid-cols-3 gap-2">
            ${summary.rings.map(r => `
              <div class="bg-black/50 rounded-xl px-2 py-1.5 border border-white/10">
                <div class="text-[11px] font-bold truncate" style="color:${escapeHtml(r.color)}">${escapeHtml(r.label)}</div>
                <div class="text-xs font-mono font-extrabold text-white tabular-nums">${r.value}/${r.target}${escapeHtml(r.unit)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
      <button type="button" data-act="openSheetsConfigModal" class="px-3 py-2 rounded-xl bg-iosInput hover:bg-zinc-700 text-[11px] font-bold text-zinc-200 shrink-0 transition-ui active:scale-[0.97]">Metas</button>
    </div>
  `;
}

function renderDashboardVolumeAndSrpe() {
  const volEl = document.getElementById('dashWeeklyMuscleVolume');
  const srpeEl = document.getElementById('dashSessionRpeLoad');
  if (!volEl && !srpeEl) return;
  const anchorDate = getReferenceAnchorDate();

  if (volEl && typeof computeWeeklyMuscleVolume === 'function') {
    const vol = computeWeeklyMuscleVolume(
      dashboardData.hypertrophySessions || [],
      anchorDate,
      appState.machineAxisOverrides || {}
    );
    const activeGroups = vol.groups
      .filter(g => g.totalSets > 0)
      .sort((a, b) => b.hardSets - a.hardSets);

    const rowsHtml = activeGroups.length > 0
      ? activeGroups.slice(0, 6).map(g => {
          const pct = Math.min(100, Math.round((g.hardSets / 20) * 100));
          const barColor = g.status === 'optimal'
            ? 'bg-iosEmerald'
            : (g.status === 'high' ? 'bg-ringMoveFill' : 'bg-iosAmber');
          const txtColor = g.status === 'optimal'
            ? 'text-iosEmerald'
            : (g.status === 'high' ? 'text-ringMoveText' : 'text-iosAmber');
          return `
            <div class="space-y-1">
              <div class="flex items-center justify-between text-[11px] font-mono">
                <span class="text-zinc-200 truncate">${escapeHtml(g.label)}</span>
                <span class="${txtColor} font-bold tabular-nums">${g.hardSets} / 10–20</span>
              </div>
              <div class="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div class="h-full ${barColor} rounded-full" style="width:${pct}%"></div>
              </div>
            </div>
          `;
        }).join('')
      : '<p class="text-xs text-zinc-400">Sem séries registradas nos últimos 7 dias.</p>';

    volEl.innerHTML = `
      <div class="bg-iosCard rounded-2xl p-3 border border-white/10 space-y-2.5 h-full">
        <div class="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
          <div>
            <span class="text-[11px] font-bold uppercase tracking-wider text-ringMoveText flex items-center gap-1">
              <i data-lucide="dumbbell" class="w-3.5 h-3.5"></i> Volume Semanal (7d)
            </span>
            <p class="text-[11px] text-zinc-400">Séries duras (RIR ≤ 3) • Faixa-alvo 10–20/sem</p>
          </div>
          <span class="text-xs font-mono font-extrabold text-white bg-white/5 px-2 py-1 rounded-lg border border-white/10 tabular-nums">${vol.totalHardSets} sér.</span>
        </div>
        <div class="space-y-2">${rowsHtml}</div>
      </div>
    `;
  }

  if (srpeEl && typeof computeSessionRpeLoad === 'function') {
    const load = computeSessionRpeLoad(dashboardData.sessions || [], anchorDate);
    const deltaTxt = load.deltaPctVs4w !== null
      ? `${load.deltaPctVs4w >= 0 ? '+' : ''}${load.deltaPctVs4w.toFixed(1).replace('.', ',')}% vs. 4 sem.`
      : 'Aguardando 4 sem.';
    const monoTxt = load.monotony !== null ? load.monotony.toFixed(2).replace('.', ',') : '—';
    const strainTxt = load.strain !== null ? `${load.strain.toLocaleString('pt-BR')} UA` : '—';

    srpeEl.innerHTML = `
      <div class="bg-iosCard rounded-2xl p-3 border border-white/10 space-y-2.5 h-full">
        <div class="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
          <div>
            <span class="text-[11px] font-bold uppercase tracking-wider text-ringStand flex items-center gap-1">
              <i data-lucide="gauge" class="w-3.5 h-3.5"></i> Carga sRPE &amp; Monotonia
            </span>
            <p class="text-[11px] text-zinc-400">Telemetria descritiva de carga (sRPE × min) e variação diária (Foster).</p>
          </div>
          <span class="text-[11px] font-mono font-bold text-zinc-300 bg-white/5 px-2 py-1 rounded-lg border border-white/10 shrink-0">${escapeHtml(deltaTxt)}</span>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div class="bg-black/40 rounded-xl p-2 border border-white/5">
            <span class="text-[11px] uppercase text-zinc-400 block">Semana Atual</span>
            <strong class="text-base font-mono font-extrabold text-white tabular-nums">${load.hasData ? `${load.weekLoad.toLocaleString('pt-BR')} UA` : '—'}</strong>
          </div>
          <div class="bg-black/40 rounded-xl p-2 border border-white/5">
            <span class="text-[11px] uppercase text-zinc-400 block">Média 4 Sem.</span>
            <strong class="text-base font-mono font-extrabold text-ringStand tabular-nums">${load.hasData ? `${load.fourWeekAvg.toLocaleString('pt-BR')} UA` : '—'}</strong>
          </div>
          <div class="bg-black/40 rounded-xl p-2 border border-white/5">
            <span class="text-[11px] uppercase text-zinc-400 block">Monotonia</span>
            <strong class="text-sm font-mono font-bold text-white tabular-nums">${monoTxt}</strong>
          </div>
          <div class="bg-black/40 rounded-xl p-2 border border-white/5">
            <span class="text-[11px] uppercase text-zinc-400 block">Strain (7d)</span>
            <strong class="text-sm font-mono font-bold text-zinc-200 tabular-nums">${strainTxt}</strong>
          </div>
        </div>
      </div>
    `;
  }
}

/**
 * @param {string} periodKey
 * @param {Array<HypertrophySession>} hipCurr
 * @param {Array<HypertrophySession>} hipPrev
 * @param {string} labelComp
 * @param {(id: string, txt: string) => void} setTxt
 */
function renderDashboardHypertrophyCard(periodKey, hipCurr, hipPrev, labelComp, setTxt) {
  const allMachines = collectDashboardMachines(dashboardData.hypertrophySessions || []);
  let selectedMachine = String(appState.dashboardSelectedMachine || '').trim();
  if (selectedMachine && !allMachines.some(m => m.toLowerCase() === selectedMachine.toLowerCase())) {
    selectedMachine = '';
    appState.dashboardSelectedMachine = '';
  }

  const pillsEl = document.getElementById('dashHipMachinePills');
  if (pillsEl) {
    if (!pillsEl.dataset.pl40Delegated) {
      pillsEl.dataset.pl40Delegated = '1';
      pillsEl.addEventListener('click', (evt) => {
        const target = /** @type {HTMLElement | null} */ (evt.target);
        const btn = target && target.closest ? target.closest('button[data-machine-pill]') : null;
        if (!btn) return;
        const rawVal = btn.getAttribute('data-machine-pill');
        setDashboardMachineFilter(rawVal === '__all__' ? '' : (rawVal || ''));
      });
    }
    /** @param {string} label @param {string} value @param {boolean} isActive */
    const pillBtn = (label, value, isActive) => {
      const cls = isActive
        ? 'px-3 py-2 rounded-full text-[11px] font-mono font-bold shrink-0 transition-ui bg-ringMoveFill text-white border border-ringMoveFill'
        : 'px-3 py-2 rounded-full text-[11px] font-mono font-semibold shrink-0 transition-ui bg-black/50 text-zinc-300 hover:text-white border border-white/10';
      return `<button type="button" role="tab" aria-selected="${isActive ? 'true' : 'false'}" data-machine-pill="${escapeHtml(value || '__all__')}" class="${cls}">${escapeHtml(label)}</button>`;
    };
    const pills = [pillBtn('Todas (Geral)', '', !selectedMachine)];
    allMachines.forEach(m => {
      const active = selectedMachine.toLowerCase() === m.toLowerCase();
      pills.push(pillBtn(m, m, active));
    });
    pillsEl.innerHTML = pills.join('');
  }

  const hipChartEl = document.getElementById('dashChartHipertrofia');
  const hipLegendEl = document.getElementById('dashHipLegend');
  const hipAlertsEl = document.getElementById('dashAlertsHipertrofia');

  // --- MODO DRILL-DOWN POR MÁQUINA ---
  if (selectedMachine) {
    const series = buildMachineDrilldownSeries(hipCurr.length > 0 ? hipCurr : dashboardData.hypertrophySessions, selectedMachine);
    setTxt('dashHipCardTitle', `Drill-Down • ${selectedMachine}`);

    if (series.length > 0) {
      const latest = series[series.length - 1];
      const prPoint = series.reduce((best, p) => (p.peak1RM > best.peak1RM ? p : best), series[0]);
      setTxt('dashHipMainVal', `${latest.weight} kg × ${latest.reps} reps`);
      setTxt('dashHipSubVal', `PR 1RM: ${prPoint.peak1RM.toFixed(1).replace('.', ',')} kg • ${series.length} sessão(ões)`);

      if (series.length >= 2) {
        const diffRM = latest.peak1RM - series[0].peak1RM;
        const sign = diffRM >= 0 ? '+' : '';
        setTxt('dashHipDeltaBadge', `${sign}${diffRM.toFixed(1).replace('.', ',')} kg 1RM`);
      } else {
        setTxt('dashHipDeltaBadge', `PR ${prPoint.peak1RM.toFixed(1).replace('.', ',')} kg`);
      }
    } else {
      setTxt('dashHipMainVal', 'Sem registros');
      setTxt('dashHipSubVal', selectedMachine);
      setTxt('dashHipDeltaBadge', 'Drill-Down');
    }

    if (hipLegendEl) {
      hipLegendEl.innerHTML = `
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringMove inline-block"></span>Coluna: Carga (kg)</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-0.5 bg-ringStand inline-block"></span>Spline: 1RM Est. (kg)</span>
        <span class="flex items-center gap-1 text-ringExercise"><span aria-hidden="true">◆</span>PR</span>
      `;
    }

    if (hipChartEl) {
      hipChartEl.innerHTML = buildDualComboChartSVG(
        series,
        'weight',
        'peak1RM',
        '#FA114F',
        '#00F5EA',
        `Nenhum registro de ${selectedMachine} neste período.`,
        'kg',
        { chartId: 'hip' }
      );
      const entries = series.map((pt, idx) => ({
        title: `${pt.label}${pt.isPR ? ' ★ PR' : ''}`,
        ratioX: (idx + 0.5) / Math.max(1, series.length),
        rows: [
          { label: 'Carga', value: `${pt.weight} kg × ${pt.reps}r`, color: '#FA114F' },
          { label: '1RM Est.', value: `${pt.peak1RM.toFixed(1).replace('.', ',')} kg`, color: '#00F5EA' },
          { label: 'Volume', value: `${pt.tonnage.toLocaleString('pt-BR')} kg`, color: '#A4FF00' }
        ]
      }));
      bindDashboardChartInteractions(hipChartEl, 'hip', entries, { readoutId: 'dashHipLiveReadout' });
    }

    const machineAlerts = [];
    if (series.length > 0) {
      const latest = series[series.length - 1];
      const nextStep = computeProgressionStep(latest.weight, latest.reps);
      const repTarget = getDoubleProgressionRepTarget(latest.weight);
      machineAlerts.push({
        tone: 'emerald',
        icon: 'trophy',
        title: `Próximo Alvo • ${selectedMachine}`,
        text: `Última marca: ${latest.weight} kg × ${latest.reps} reps (meta de consolidação: ${repTarget} reps). Sugestão próxima sessão: ${nextStep.weight} kg × ${nextStep.reps} reps (${nextStep.badge}).`
      });
    }
    const stagAll = typeof detectMachineStagnation === 'function'
      ? detectMachineStagnation(dashboardData.hypertrophySessions, 3)
      : [];
    const stagThis = stagAll.find(m => m.machine.toLowerCase() === selectedMachine.toLowerCase());
    if (stagThis) {
      machineAlerts.push({
        tone: 'amber',
        icon: 'alert-octagon',
        title: `Platô em ${selectedMachine} (3 Sessões)`,
        text: `Sem evolução desde ${stagThis.sinceDateISO.slice(8, 10)}/${stagThis.sinceDateISO.slice(5, 7)}. Próximo passo: ${stagThis.actionHint}.`
      });
    } else {
      const axKey = classifyMachineAxis(selectedMachine);
      const axObj = BIOMECHANICAL_AXES.find(a => a.key === axKey);
      machineAlerts.push({
        tone: 'blue',
        icon: 'target',
        title: 'Classificação Biomecânica',
        text: axObj
          ? `${selectedMachine} atua no eixo ${axObj.fullName}. Arraste no gráfico para auditar cada sessão.`
          : `${selectedMachine} monitorada individualmente em escala de placas 5 em 5 kg.`
      });
    }
    if (hipAlertsEl) hipAlertsEl.innerHTML = renderAlertBoxesHTML(machineAlerts);
    return;
  }

  // --- MODO GERAL (TODAS AS MÁQUINAS) ---
  setTxt('dashHipCardTitle', 'Hipertrofia • Evolução de Volume e Força');
  if (hipLegendEl) {
    hipLegendEl.innerHTML = `
      <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringMove inline-block"></span>Coluna: Tonelagem (kg)</span>
      <span class="flex items-center gap-1"><span class="w-2.5 h-0.5 bg-ringStand inline-block"></span>Spline: 1RM Pico (kg)</span>
    `;
  }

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
    bindDashboardChartInteractions(hipChartEl, 'hip', hipEntries, { readoutId: 'dashHipLiveReadout' });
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
      text: `${hipCurr.length} dia(s) de treino registrado(s) no período (${hipCurr.map(x => x.dateISO.slice(8, 10) + '/' + x.dateISO.slice(5, 7)).join(', ')}). O comparativo (${labelComp}) será ativado conforme o histórico acumular.`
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
      title: 'Progressão Contínua por e1RM (Placas de 5 kg)',
      text: 'O salto de +5 kg dispara automaticamente quando o e1RM atual sustenta 8 reps com RIR 2 na nova placa; caso contrário, busque +1 rep limpa.'
    });
  }

  if (hipAlertsEl) hipAlertsEl.innerHTML = renderAlertBoxesHTML(hipAlerts);
}

function renderDashboard() {
  const { periodKey, currStart, currEnd, prevStart, prevEnd, labelComp, setTxt } = getDashboardRenderContext();

  const count30 = filterByDateWindow(dashboardData.bioHistory, 'date', getPeriodWindows('30d').currStart, getPeriodWindows('30d').currEnd).length;
  const count6m = filterByDateWindow(dashboardData.bioHistory, 'date', getPeriodWindows('6m').currStart, getPeriodWindows('6m').currEnd).length;
  const count12m = filterByDateWindow(dashboardData.bioHistory, 'date', getPeriodWindows('12m').currStart, getPeriodWindows('12m').currEnd).length;
  setTxt('dashPeriodSub-30d', `Por dia (${count30} leit.)`);
  setTxt('dashPeriodSub-6m', `Por sem. (${count6m} leit.)`);
  setTxt('dashPeriodSub-12m', `Por mês (${count12m} leit.)`);

  const hipCurr = filterByDateWindow(dashboardData.hypertrophySessions, 'dateISO', currStart, currEnd);
  const hipPrev = filterByDateWindow(dashboardData.hypertrophySessions, 'dateISO', prevStart, prevEnd);
  const hiitCurr = filterByDateWindow(dashboardData.hiitSessions, 'dateISO', currStart, currEnd);
  const hiitPrev = filterByDateWindow(dashboardData.hiitSessions, 'dateISO', prevStart, prevEnd);
  const z2Curr = filterByDateWindow(dashboardData.z2Sessions, 'dateISO', currStart, currEnd);
  const z2Prev = filterByDateWindow(dashboardData.z2Sessions, 'dateISO', prevStart, prevEnd);
  const bioCurr = filterByDateWindow(dashboardData.bioHistory, 'date', currStart, currEnd);
  const bioPrev = filterByDateWindow(dashboardData.bioHistory, 'date', prevStart, prevEnd);

  renderDashboardBentoCockpit(hipCurr);
  renderDashboardVolumeAndSrpe();
  renderDashboardHypertrophyCard(periodKey, hipCurr, hipPrev, labelComp, setTxt);
  renderDashboardCardioCard(periodKey, hiitCurr, hiitPrev, z2Curr, z2Prev, labelComp, setTxt);
  renderDashboardBioCard(periodKey, bioCurr, bioPrev, labelComp, setTxt);

  safeCreateIcons(document.getElementById('tab-dashboard'));
}
