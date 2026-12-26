// PulseLift 40 - Dashboard Cockpit & Dual Lenses Orchestrator (Onda 3)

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

function setDashboardCardioLens(lensKey) {
  appState.dashboardCardioLens = lensKey === 'z2' ? 'z2' : '4x4';
  renderDashboard();
}

function setDashboardZ2SurfaceFilter(filterKey) {
  appState.dashboardZ2SurfaceFilter = filterKey === 'esteira' ? 'esteira' : 'all';
  renderDashboard();
}

function setDashboardBioLens(lensKey) {
  appState.dashboardBioLens = lensKey === 'kg' ? 'kg' : 'pct';
  renderDashboard();
}

function setDashboardMachineFilter(machineName) {
  appState.dashboardSelectedMachine = String(machineName || '').trim();
  renderDashboard();
}

function openMachineInDashboard(machineName) {
  appState.dashboardSelectedMachine = String(machineName || '').trim();
  if (typeof switchTab === 'function') {
    switchTab('dashboard', false);
  } else {
    renderDashboard();
  }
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

function collectDashboardMachines(sessions) {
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
      <button type="button" onclick="openSheetsConfigModal()" class="px-3 py-2 rounded-xl bg-iosInput hover:bg-zinc-700 text-[11px] font-bold text-zinc-200 shrink-0 transition-ui active:scale-[0.97]">Metas</button>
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
        const btn = evt.target && evt.target.closest ? evt.target.closest('button[data-machine-pill]') : null;
        if (!btn) return;
        const rawVal = btn.getAttribute('data-machine-pill');
        setDashboardMachineFilter(rawVal === '__all__' ? '' : (rawVal || ''));
      });
    }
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

function renderDashboardCardioCard(periodKey, hiitCurr, hiitPrev, z2Curr, z2Prev, labelComp, setTxt) {
  const lens = appState.dashboardCardioLens === 'z2' ? 'z2' : '4x4';
  const zones = computeKarvonenZones(getUserProfile());

  const btn4x4 = document.getElementById('dashCardioLens-4x4');
  const btnZ2 = document.getElementById('dashCardioLens-z2');
  if (btn4x4 && btnZ2) {
    btn4x4.className = lens === '4x4'
      ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringExercise'
      : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnZ2.className = lens === 'z2'
      ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringStand'
      : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btn4x4.setAttribute('aria-selected', lens === '4x4' ? 'true' : 'false');
    btnZ2.setAttribute('aria-selected', lens === 'z2' ? 'true' : 'false');
  }

  const cardioChartEl = document.getElementById('dashChartCardio');
  const cardioLegendEl = document.getElementById('dashCardioLegend');
  const cardioAlertsEl = document.getElementById('dashAlertsCardio');
  const surfacePillsEl = document.getElementById('dashZ2SurfacePills');

  if (lens === 'z2') {
    setTxt('dashCardioCardTitle', `Zona 2 • Eficiência Mitocondrial (${zones.z2Min}–${zones.z2Max} bpm)`);
    const z2Raw = z2Curr.length > 0 ? z2Curr : (dashboardData.z2Sessions || []);
    const hasOutdoor = z2Raw.some(r => typeof detectZone2Surface === 'function' && detectZone2Surface(r.notes) === 'rua');
    const surfFilter = appState.dashboardZ2SurfaceFilter === 'esteira' ? 'esteira' : 'all';

    if (surfacePillsEl) {
      if (hasOutdoor) {
        surfacePillsEl.classList.remove('hidden');
        const allBtn = document.getElementById('dashZ2SurfBtn-all');
        const estBtn = document.getElementById('dashZ2SurfBtn-esteira');
        if (allBtn && estBtn) {
          allBtn.className = surfFilter === 'all'
            ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-white'
            : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
          estBtn.className = surfFilter === 'esteira'
            ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringStand'
            : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
          allBtn.setAttribute('aria-selected', surfFilter === 'all' ? 'true' : 'false');
          estBtn.setAttribute('aria-selected', surfFilter === 'esteira' ? 'true' : 'false');
        }
      } else {
        surfacePillsEl.classList.add('hidden');
      }
    }

    const z2Source = (surfFilter === 'esteira' && hasOutdoor)
      ? z2Raw.filter(r => typeof detectZone2Surface !== 'function' || detectZone2Surface(r.notes) !== 'rua')
      : z2Raw;

    const z2Buckets = bucketizeRecords(z2Source, 'dateISO', periodKey).map(b => {
      const avgSpd = b.records.reduce((a, r) => a + (Number(r.speed) || 0), 0) / b.records.length;
      const avgFc = b.records.reduce((a, r) => a + (Number(r.fc) || 0), 0) / b.records.length;
      const outdoorBucket = b.records.some(r => typeof detectZone2Surface === 'function' && detectZone2Surface(r.notes) === 'rua');
      const lastRec = b.records[b.records.length - 1] || {};
      const evalZ2 = computeZone2Efficiency(avgSpd, avgFc, {
        fcFirstHalf: lastRec.fcFirstHalf,
        fcSecondHalf: lastRec.fcSecondHalf,
        notes: lastRec.notes
      }, getUserProfile());
      return {
        label: b.label,
        speed: Number(avgSpd.toFixed(1)),
        fc: Math.round(avgFc),
        ef: evalZ2.vTarget !== null ? evalZ2.vTarget : 0,
        vTarget: evalZ2.vTarget,
        targetHr: evalZ2.targetHr,
        estimated: evalZ2.estimated,
        driftPct: evalZ2.driftPct,
        driftLabel: evalZ2.driftLabel,
        surfaceLabel: outdoorBucket ? 'Rua' : 'Esteira 1%'
      };
    });

    const latestZ2 = z2Buckets.length > 0 ? z2Buckets[z2Buckets.length - 1] : null;
    setTxt('dashCardioMainVal', latestZ2 && latestZ2.vTarget !== null
      ? `v@${latestZ2.targetHr}: ${latestZ2.vTarget.toFixed(2).replace('.', ',')} km/h${latestZ2.estimated ? ' (est.)' : ''}`
      : 'Sem registros Z2');
    setTxt('dashCardioSubVal', latestZ2 ? `${latestZ2.speed.toFixed(1).replace('.', ',')} km/h • FC ${latestZ2.fc} bpm • ${latestZ2.surfaceLabel}` : `Alvo Karvonen: ${zones.z2Min}–${zones.z2Max} bpm`);

    if (z2Buckets.length >= 2) {
      const diffV = z2Buckets[z2Buckets.length - 1].ef - z2Buckets[0].ef;
      const sign = diffV >= 0 ? '+' : '';
      setTxt('dashCardioDeltaBadge', `${sign}${diffV.toFixed(2).replace('.', ',')} km/h v@FC`);
    } else {
      setTxt('dashCardioDeltaBadge', `${z2Source.length}x Z2 no período`);
    }

    if (cardioLegendEl) {
      cardioLegendEl.innerHTML = `
        <span class="flex items-center gap-1"><span class="w-2.5 h-0.5 bg-ringExercise inline-block"></span>Spline: v@${zones.z2Target} (km/h)</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringStand/60 inline-block"></span>Coluna: FC Média (Faixa ${zones.z2Min}–${zones.z2Max})</span>
      `;
    }

    if (cardioChartEl) {
      cardioChartEl.innerHTML = buildZone2LensChartSVG(
        z2Buckets,
        zones,
        'Nenhuma corrida em Zona 2 registrada neste período.',
        { chartId: 'cardio' }
      );
      const entries = z2Buckets.map((pt, idx) => ({
        title: `${pt.label} • ${pt.surfaceLabel}`,
        ratioX: (idx + 0.5) / Math.max(1, z2Buckets.length),
        rows: [
          { label: `v@${pt.targetHr}`, value: pt.vTarget !== null ? `${pt.vTarget.toFixed(2).replace('.', ',')} km/h${pt.estimated ? ' (est.)' : ''}` : '—', color: '#A4FF00' },
          { label: 'FC Média', value: `${pt.fc} bpm`, color: '#00F5EA' },
          { label: 'Vel. / Drift', value: `${pt.speed.toFixed(1).replace('.', ',')} km/h • ${pt.driftLabel}`, color: '#FF9F0A' }
        ]
      }));
      bindDashboardChartInteractions(cardioChartEl, 'cardio', entries, { readoutId: 'dashCardioLiveReadout' });
    }

    const z2Alerts = [];
    if (latestZ2) {
      const decision = computeZone2Efficiency(latestZ2.speed, latestZ2.fc, {
        fcFirstHalf: latestZ2.fcFirstHalf,
        fcSecondHalf: latestZ2.fcSecondHalf
      }, getUserProfile());
      const toneMap = { emerald: 'emerald', cyan: 'emerald', amber: 'amber', blue: 'blue' };
      z2Alerts.push({
        tone: toneMap[decision.tone] || 'blue',
        icon: decision.inZone ? 'wind' : 'alert-triangle',
        title: decision.title,
        text: decision.recommendation
      });
    } else {
      z2Alerts.push({
        tone: 'amber',
        icon: 'wind',
        title: 'Janela de Base Aeróbica (Zona 2)',
        text: `Nenhuma sessão Zona 2 encontrada. Rode 5 km em ${zones.z2Min}–${zones.z2Max} bpm para construir eficiência mitocondrial.`
      });
    }

    z2Alerts.push({
      tone: z2Curr.length >= z2Prev.length && z2Curr.length > 0 ? 'emerald' : 'blue',
      icon: 'heart-handshake',
      title: 'Frequência Zona 2 no Período',
      text: `${z2Curr.length} sessão(ões) no período atual (${z2Prev.length} no período anterior ${labelComp}).`
    });
    if (cardioAlertsEl) cardioAlertsEl.innerHTML = renderAlertBoxesHTML(z2Alerts);
    return;
  }

  // --- LENTE PADRÃO: 4x4 NORUEGUÊS ---
  if (surfacePillsEl) surfacePillsEl.classList.add('hidden');
  setTxt('dashCardioCardTitle', '4x4 & Zona 2 • Condicionamento Cardíaco');
  if (cardioLegendEl) {
    cardioLegendEl.innerHTML = `
      <span class="flex items-center gap-1"><span class="w-2.5 h-0.5 bg-ringExercise inline-block"></span>Spline: Vel. 4x4 (km/h)</span>
      <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringStand/60 inline-block"></span>Coluna: Queda HRR60 (bpm)</span>
    `;
  }

  const hiitBuckets = bucketizeRecords(hiitCurr, 'dateISO', periodKey).map(b => {
    const avgSpd = b.records.reduce((a, r) => a + (r.speedTiro || 0), 0) / b.records.length;
    const avgDrop = b.records.reduce((a, r) => a + (r.dropBpm || 0), 0) / b.records.length;
    const avgFcFinal = b.records.reduce((a, r) => a + (r.fcFinal || 168), 0) / b.records.length;
    const vo2 = computeOperationalVO2(avgSpd, avgFcFinal, getUserProfile());
    return { label: b.label, dropBpm: Math.round(avgDrop), speedTiro: Number(avgSpd.toFixed(1)), vo2Max: vo2.vo2MaxEst };
  });

  const lastHiit = hiitCurr.length > 0 ? hiitCurr[hiitCurr.length - 1] : (dashboardData.hiitSessions[dashboardData.hiitSessions.length - 1] || null);
  const profileObj = getUserProfile();
  const lastVo2 = lastHiit ? computeOperationalVO2(lastHiit.speedTiro, lastHiit.fcFinal || 168, profileObj) : null;
  const lastFriend = (lastVo2 && lastVo2.vo2MaxEst > 0 && typeof lookupFriend2022Vo2Percentile === 'function')
    ? lookupFriend2022Vo2Percentile(lastVo2.vo2MaxEst, computeAgeFromBirthYear(profileObj.birthYear), profileObj.sex)
    : null;
  setTxt('dashCardioMainVal', lastHiit ? `${lastHiit.speedTiro.toFixed(1).replace('.', ',')} km/h` : 'Sem registros');
  setTxt('dashCardioSubVal', lastHiit
    ? `Queda HRR60: ${lastHiit.dropBpm} bpm${lastVo2 && lastVo2.vo2MaxEst ? ` • VO2 ~${lastVo2.vo2MaxEst.toFixed(1).replace('.', ',')}${lastFriend && lastFriend.available ? ` (P${lastFriend.percentile} FRIEND)` : ''}` : ''} • ${hiitCurr.length}x 4x4 / ${z2Curr.length}x Z2`
    : 'Aguardando sessões');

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
        { label: 'Queda HRR60', value: `${Math.round(Number(pt.dropBpm || 0))} bpm`, color: '#00F5EA' },
        { label: 'VO2 Op.', value: pt.vo2Max ? `${pt.vo2Max.toFixed(1).replace('.', ',')} ml/kg` : '—', color: '#30D158' }
      ]
    }));
    bindDashboardChartInteractions(cardioChartEl, 'cardio', cardioEntries, { readoutId: 'dashCardioLiveReadout' });
  }

  const cardioAlerts = [];
  const totalCardioCurr = hiitCurr.length + z2Curr.length;
  const totalCardioPrev = hiitPrev.length + z2Prev.length;

  const lastHiitEval = lastHiit && typeof evaluateHiitSession === 'function'
    ? evaluateHiitSession(lastHiit, getUserProfile())
    : null;

  if (lastHiitEval && lastHiitEval.vagalAlert) {
    cardioAlerts.push({
      tone: 'red',
      icon: 'shield-alert',
      title: `Alerta Vagal • HRR60 Baixo (${lastHiitEval.dropBpm} bpm <= ${lastHiitEval.hrr.alertThreshold})`,
      text: 'Reativação parassimpática reduzida (limiar Cole) indica fadiga simpática acumulada. Priorize sono, hidratação e não suba a velocidade do 4x4 nesta semana.'
    });
  } else if (totalCardioPrev > 0) {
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
  } else if (lastHiitEval && lastHiitEval.canProgress) {
    cardioAlerts.push({
      tone: 'emerald',
      icon: 'trending-up',
      title: 'Adaptação Vagal • Subir Velocidade',
      text: `${hiitCurr.length} sessões de 4x4 registradas (${hiitCurr.map(x => x.dateISO.slice(8, 10) + '/' + x.dateISO.slice(5, 7)).join(', ')}). FC final < ${lastHiitEval.fcFinalTargetBpm} bpm e HRR60 de ${lastHiitEval.dropBpm} bpm habilitam +0,3 km/h.`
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
      text: `Nenhuma corrida de 5 km em Zona 2 neste período. Encaixe 1 sessão a 10,4 km/h (${zones.z2Min}–${zones.z2Max} bpm) em dia livre de musculação.`
    });
  } else {
    cardioAlerts.push({
      tone: 'emerald',
      icon: 'heart-handshake',
      title: 'Equilíbrio 4x4 & Zona 2',
      text: 'Rodagem de Zona 2 ativa sem interferência na recuperação muscular.'
    });
  }

  if (cardioAlertsEl) cardioAlertsEl.innerHTML = renderAlertBoxesHTML(cardioAlerts);
}

function renderDashboardBioCard(periodKey, bioCurr, bioPrev, labelComp, setTxt) {
  const lens = appState.dashboardBioLens === 'kg' ? 'kg' : 'pct';
  const profile = getUserProfile();

  const btnPct = document.getElementById('dashBioLens-pct');
  const btnKg = document.getElementById('dashBioLens-kg');
  if (btnPct && btnKg) {
    btnPct.className = lens === 'pct'
      ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-iosEmerald'
      : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnKg.className = lens === 'kg'
      ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringStand'
      : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnPct.setAttribute('aria-selected', lens === 'pct' ? 'true' : 'false');
    btnKg.setAttribute('aria-selected', lens === 'kg' ? 'true' : 'false');
  }

  const bioBuckets = bucketizeRecords(bioCurr, 'date', periodKey).map(b => {
    const avgMus = b.records.reduce((a, r) => a + (r.muscle || 0), 0) / b.records.length;
    const avgFat = b.records.reduce((a, r) => a + (r.fat || 0), 0) / b.records.length;
    const avgW = b.records.reduce((a, r) => a + (r.weight || 0), 0) / b.records.length;
    const avgRm = b.records.reduce((a, r) => a + (Number(r.rm) || 0), 0) / b.records.length;
    const avgVisc = b.records.reduce((a, r) => a + (Number(r.visceral) || 0), 0) / b.records.length;
    return {
      label: b.label,
      muscle: Number(avgMus.toFixed(2)),
      fat: Number(avgFat.toFixed(2)),
      weight: Number(avgW.toFixed(2)),
      muscleKg: Number((avgW * (avgMus / 100)).toFixed(2)),
      fatKg: Number((avgW * (avgFat / 100)).toFixed(2)),
      rm: Math.round(avgRm),
      visceral: Number(avgVisc.toFixed(1))
    };
  });

  const ewmaMusArr = computeEWMA(bioBuckets.map(p => p.muscleKg), 0.25);
  bioBuckets.forEach((pt, idx) => {
    pt.ewmaMuscleKg = ewmaMusArr[idx] !== null && ewmaMusArr[idx] !== undefined ? ewmaMusArr[idx] : pt.muscleKg;
  });

  const latestBio = bioCurr.length > 0
    ? bioCurr[bioCurr.length - 1]
    : (dashboardData.bioHistory[dashboardData.bioHistory.length - 1] || null);
  const bioTel = computeBioTelemetry(dashboardData.bioHistory, latestBio, profile);

  setTxt('dashBioEwmaVal', bioTel.ewmaMuscleKg > 0 ? `${bioTel.ewmaMuscleKg.toFixed(2).replace('.', ',')} kg` : '—');
  setTxt('dashBioVisceralVal', latestBio && latestBio.visceral != null ? `Nível ${latestBio.visceral}` : '—');
  setTxt('dashBioRmVal', latestBio && latestBio.rm != null ? `${Math.round(Number(latestBio.rm))} kcal` : '—');
  setTxt('dashBioFfmiMfVal', bioTel.ffmi > 0 ? `${bioTel.ffmi.toFixed(1).replace('.', ',')} / ${bioTel.mfRatio != null ? bioTel.mfRatio.toFixed(2).replace('.', ',') : '—'}` : '—');

  const bioChartEl = document.getElementById('dashChartBio');
  const bioLegendEl = document.getElementById('dashBioLegend');
  const bioAlertsEl = document.getElementById('dashAlertsBio');

  if (lens === 'kg') {
    setTxt('dashBioCardTitle', 'Impedância • Massa Absoluta (kg) + Tendência EWMA');
    if (latestBio) {
      const mKg = (Number(latestBio.weight || 0) * (Number(latestBio.muscle || 0) / 100));
      const fKg = (Number(latestBio.weight || 0) * (Number(latestBio.fat || 0) / 100));
      setTxt('dashBioMainVal', `${mKg.toFixed(2).replace('.', ',')} kg Músculo`);
      setTxt('dashBioSubVal', `Gordura: ${fKg.toFixed(2).replace('.', ',')} kg • EWMA: ${bioTel.ewmaMuscleKg.toFixed(2).replace('.', ',')} kg`);
    } else {
      setTxt('dashBioMainVal', 'Sem registros');
      setTxt('dashBioSubVal', 'Aguardando sincronização');
    }

    const trendSign = bioTel.muscleKgTrendDelta >= 0 ? '+' : '';
    setTxt('dashBioDeltaBadge', `EWMA ${trendSign}${bioTel.muscleKgTrendDelta.toFixed(2).replace('.', ',')} kg`);

    if (bioLegendEl) {
      bioLegendEl.innerHTML = `
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-iosEmerald inline-block"></span>Coluna: Músculo (kg)</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringMove inline-block"></span>Coluna: Gordura (kg)</span>
        <span class="flex items-center gap-1"><span class="w-3 h-0.5 bg-ringStand inline-block"></span>Spline: EWMA (α=0,25)</span>
      `;
    }

    if (bioChartEl) {
      bioChartEl.innerHTML = buildBioKgEwmaChartSVG(
        bioBuckets,
        'Nenhuma leitura de bioimpedância registrada neste período.',
        { chartId: 'bio' }
      );
      const bioKgEntries = bioBuckets.map((pt, idx) => ({
        title: pt.label,
        ratioX: (idx + 0.5) / Math.max(1, bioBuckets.length),
        rows: [
          { label: 'Músculo', value: `${pt.muscleKg.toFixed(2).replace('.', ',')} kg`, color: '#30D158' },
          { label: 'Gordura', value: `${pt.fatKg.toFixed(2).replace('.', ',')} kg`, color: '#FA114F' },
          { label: 'EWMA Músc.', value: `${pt.ewmaMuscleKg.toFixed(2).replace('.', ',')} kg`, color: '#00F5EA' },
          { label: 'Visc. / RM', value: `Nv ${pt.visceral} • ${pt.rm} kcal`, color: '#FF9F0A' }
        ]
      }));
      bindDashboardChartInteractions(bioChartEl, 'bio', bioKgEntries, { readoutId: 'dashBioLiveReadout' });
    }

    const slopeTxt = bioTel.muscleKgSlopePerWeek !== null
      ? ` • Theil–Sen 8s: ${bioTel.muscleKgSlopePerWeek >= 0 ? '+' : ''}${bioTel.muscleKgSlopePerWeek.toFixed(2).replace('.', ',')} kg/sem`
      : '';
    const kgAlerts = [
      {
        tone: bioTel.muscleKgTrendDelta >= 0 ? 'emerald' : (bioTel.muscleKgTrendDelta >= -0.2 ? 'blue' : 'amber'),
        icon: bioTel.muscleKgTrendDelta >= 0 ? 'trending-up' : 'shield-alert',
        title: `Tendência Real EWMA (7d vs 28d): ${trendSign}${bioTel.muscleKgTrendDelta.toFixed(2).replace('.', ',')} kg`,
        text: `EWMA temporal marca ${bioTel.ewmaMuscleKg.toFixed(2).replace('.', ',')} kg de massa esquelética real (FFMI ${bioTel.ffmi.toFixed(1).replace('.', ',')})${slopeTxt}.`
      },
      {
        tone: (latestBio && Number(latestBio.visceral) >= 10) ? 'amber' : 'emerald',
        icon: 'award',
        title: 'Metabolismo Basal & Gordura Visceral',
        text: latestBio
          ? `Visceral em Nível ${latestBio.visceral != null ? latestBio.visceral : '—'}, Taxa Metabólica (RM) em ${latestBio.rm != null ? Math.round(Number(latestBio.rm)) : '—'} kcal e Razão M/F ${bioTel.mfRatio != null ? bioTel.mfRatio.toFixed(2).replace('.', ',') : '—'}.`
          : 'Aguardando leitura de bioimpedância para análise visceral e metabólica.'
      }
    ];
    if (bioAlertsEl) bioAlertsEl.innerHTML = renderAlertBoxesHTML(kgAlerts);
    return;
  }

  // --- LENTE PADRÃO: % COMPOSIÇÃO + PESO KG ---
  setTxt('dashBioCardTitle', 'Impedância • Recomposição Corporal');
  if (bioLegendEl) {
    bioLegendEl.innerHTML = `
      <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-iosEmerald inline-block"></span>Coluna: Músculo (%)</span>
      <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringMove inline-block"></span>Coluna: Gordura (%)</span>
      <span class="flex items-center gap-1"><span class="w-3 h-0.5 bg-ringStand inline-block"></span>Spline: Peso (kg)</span>
    `;
  }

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
    bindDashboardChartInteractions(bioChartEl, 'bio', bioEntries, { readoutId: 'dashBioLiveReadout' });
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
        text: `Gordura variou ${diffFat.toFixed(1).replace('.', ',')} p.p. e peso ${diffW >= 0 ? '+' : ''}${diffW.toFixed(1).replace('.', ',')} kg (${labelComp}). Composição sob controle.`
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

  if (bioAlertsEl) bioAlertsEl.innerHTML = renderAlertBoxesHTML(bioAlerts);
}

function renderDashboard() {
  const periodKey = appState.dashboardPeriod || '30d';
  const { currStart, currEnd, prevStart, prevEnd, labelComp } = getPeriodWindows(periodKey);
  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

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

  safeCreateIcons();
}
