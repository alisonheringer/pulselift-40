// @ts-check
// PulseLift 40 - Dashboard Cardio & Bioimpedance Lens Cards

/** @param {string} id @param {boolean} active @param {string} activeCls */
function applyCardLensTab_(id, active, activeCls) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = active
    ? activeCls
    : 'px-2.5 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white border border-transparent';
  el.setAttribute('aria-selected', active ? 'true' : 'false');
}

/**
 * @param {string} periodKey
 * @param {Array<HiitSession>} hiitCurr
 * @param {Array<HiitSession>} hiitPrev
 * @param {Array<Z2Session>} z2Curr
 * @param {Array<Z2Session>} z2Prev
 * @param {string} labelComp
 * @param {(id: string, txt: string) => void} setTxt
 */
function renderDashboardCardioCard(periodKey, hiitCurr, hiitPrev, z2Curr, z2Prev, labelComp, setTxt) {
  const lens = appState.dashboardCardioLens === 'z2' ? 'z2' : (appState.dashboardCardioLens === '4x4' ? '4x4' : 'vo2');
  const zones = computeKarvonenZones(getUserProfile());

  applyCardLensTab_('dashCardioLens-4x4', lens === '4x4', 'px-2.5 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringExercise border border-white/15');
  applyCardLensTab_('dashCardioLens-z2', lens === 'z2', 'px-2.5 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringStand border border-white/15');
  applyCardLensTab_('dashCardioLens-vo2', lens === 'vo2', 'px-2.5 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-iosEmerald border border-white/15');

  const cardioChartEl = document.getElementById('dashChartCardio');
  const cardioLegendEl = document.getElementById('dashCardioLegend');
  const cardioAlertsEl = document.getElementById('dashAlertsCardio');
  const cardioVerdictEl = document.getElementById('dashCardioVerdictArea');
  const surfacePillsEl = document.getElementById('dashZ2SurfacePills');

  if (lens === 'vo2' && typeof renderDashboardCardioEvolutionLens === 'function') {
    if (surfacePillsEl) surfacePillsEl.classList.add('hidden');
    renderDashboardCardioEvolutionLens(periodKey, hiitCurr, z2Curr, zones, setTxt);
    return;
  }

  if (cardioVerdictEl) {
    cardioVerdictEl.innerHTML = '';
    cardioVerdictEl.classList.add('hidden');
  }

  if (lens === 'vo2' && typeof buildCardioVo2Z2Series === 'function') {
    if (surfacePillsEl) surfacePillsEl.classList.add('hidden');
    setTxt('dashCardioCardTitle', 'VO2máx & Base Zona 2 • Tendência');
    const profileObj = getUserProfile();
    const win = typeof getPeriodWindows === 'function' ? getPeriodWindows(periodKey) : null;
    const sessAll = Array.isArray(dashboardData.sessions) ? dashboardData.sessions : [];
    const sessCurr = win && typeof filterByDateWindow === 'function'
      ? filterByDateWindow(sessAll, 'dateISO', win.currStart, win.currEnd) : sessAll;
    let series = buildCardioVo2Z2Series(hiitCurr, z2Curr, sessCurr, profileObj, periodKey, bucketizeRecords);
    let usedFull = false;
    if (series.buckets.length === 0) {
      series = buildCardioVo2Z2Series(dashboardData.hiitSessions || [], dashboardData.z2Sessions || [], sessAll, profileObj, 'all', bucketizeRecords);
      usedFull = series.buckets.length > 0;
    }
    const fmt1 = (/** @type {number} */ v) => v.toFixed(1).replace('.', ',');
    const friend = (series.latestVo2 !== null && typeof lookupFriend2022Vo2Percentile === 'function')
      ? lookupFriend2022Vo2Percentile(series.latestVo2, computeAgeFromBirthYear(profileObj.birthYear), profileObj.sex) : null;
    setTxt('dashCardioMainVal', series.latestVo2 !== null ? `${series.latestSource === 'op' ? '~' : ''}${fmt1(series.latestVo2)} ml/kg` : 'Sem VO2');
    /** @type {Array<string>} */
    const subParts = [];
    if (series.peakVo2 !== null) subParts.push(`Pico: ${fmt1(series.peakVo2)}`);
    if (friend && friend.available) subParts.push(`P${friend.percentile} FRIEND`);
    if (series.overallRealZ2Pct !== null) subParts.push(`Z2 real: ${series.overallRealZ2Pct}%`);
    if (series.latestHrr60 !== null) subParts.push(`HRR60: ${series.latestHrr60} bpm`);
    setTxt('dashCardioSubVal', subParts.length > 0 ? subParts.join(' • ') : `Alvo Z2: ${zones.z2Min}–${zones.z2Max} bpm`);
    setTxt('dashCardioDeltaBadge', series.deltaVo2 !== null
      ? `${series.deltaVo2 >= 0 ? '+' : ''}${fmt1(series.deltaVo2)} ml/kg${usedFull ? ' (hist.)' : ''}`
      : (series.garminCount > 0 ? `${series.garminCount}x Garmin VO2` : 'Base VO2'));
    if (cardioLegendEl) {
      cardioLegendEl.innerHTML = `<span class="flex items-center gap-1"><span class="w-2.5 h-0.5 bg-iosEmerald inline-block"></span>Spline: VO2máx (ml/kg)</span><span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringStand/60 inline-block"></span>Coluna: Z2 Real (%)</span>`;
    }
    if (cardioChartEl) {
      cardioChartEl.innerHTML = buildDualComboChartSVG(series.buckets, 'realZ2Pct', 'vo2Max', '#00F5EA', '#30D158', 'Sem histórico de VO2máx Garmin ou 4x4 neste período.', '%', { chartId: 'cardio', lineUnit: '' });
      const entries = series.buckets.map((pt, idx) => ({
        title: pt.label,
        ratioX: (idx + 0.5) / Math.max(1, series.buckets.length),
        rows: [
          { label: pt.vo2Source === 'garmin' ? 'VO2 Garmin' : (pt.vo2Source === 'op' ? 'VO2 Op.' : 'VO2 (ref.)'), value: pt.vo2Max ? `${fmt1(pt.vo2Max)} ml/kg` : '—', color: '#30D158' },
          { label: 'Z2 Real', value: pt.z2Valid > 0 ? `${pt.realZ2Pct}% (${pt.z2InZone}/${pt.z2Valid})` : 'Sem Z2', color: '#00F5EA' },
          { label: 'HRR60', value: pt.hrr60 !== null ? `${pt.hrr60} bpm` : '—', color: '#A4FF00' }
        ]
      }));
      bindDashboardChartInteractions(cardioChartEl, 'cardio', entries, { readoutId: 'dashCardioLiveReadout' });
    }
    const vo2Alerts = [];
    const z2PctTxt = series.overallRealZ2Pct !== null ? `${series.overallRealZ2Pct}%` : '—';
    if (series.deltaVo2 !== null && series.deltaVo2 <= -1.0 && series.firstVo2 !== null && series.latestVo2 !== null) {
      vo2Alerts.push({
        tone: 'amber', icon: 'alert-triangle',
        title: `VO2máx caiu ${fmt1(Math.abs(series.deltaVo2))} ml/kg (${fmt1(series.firstVo2)} → ${fmt1(series.latestVo2)})`,
        text: `Z2 real em ${z2PctTxt}. Acumular corridas em ${zones.z2Min}–${zones.z2Max} bpm sem derivar para limiar sustenta a recuperação aeróbica.`
      });
    } else if (series.deltaVo2 !== null && series.deltaVo2 >= 0.5 && series.firstVo2 !== null && series.latestVo2 !== null) {
      vo2Alerts.push({
        tone: 'emerald', icon: 'trending-up',
        title: `VO2máx evoluiu +${fmt1(series.deltaVo2)} ml/kg (${fmt1(series.firstVo2)} → ${fmt1(series.latestVo2)})`,
        text: `Base Z2 real em ${z2PctTxt}${series.latestHrr60 !== null ? ` e HRR60 em ${series.latestHrr60} bpm` : ''}. Mantenha a polarização 80/20.`
      });
    } else if (series.latestVo2 !== null) {
      vo2Alerts.push({
        tone: 'blue', icon: 'activity',
        title: `VO2máx estável em ${fmt1(series.latestVo2)} ml/kg${friend && friend.available ? ` (P${friend.percentile} FRIEND)` : ''}`,
        text: `Aderência Zona 2 real: ${series.overallRealZ2Pct !== null ? `${z2PctTxt} (${series.totalZ2InZone}/${series.totalZ2Valid})` : 'sem corridas Z2'}. Alvo: ${zones.z2Min}–${zones.z2Max} bpm.`
      });
    }
    if (cardioAlertsEl) cardioAlertsEl.innerHTML = renderAlertBoxesHTML(vo2Alerts);
    return;
  }

  if (lens === 'z2') {
    setTxt('dashCardioCardTitle', `Zona 2 • Eficiência Mitocondrial (${zones.z2Min}–${zones.z2Max} bpm)`);
    const z2Raw = z2Curr.length > 0 ? z2Curr : (dashboardData.z2Sessions || []);
    const hasOutdoor = z2Raw.some(r => typeof detectZone2Surface === 'function' && detectZone2Surface(r.notes || '') === 'rua');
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
      ? z2Raw.filter(r => typeof detectZone2Surface !== 'function' || detectZone2Surface(r.notes || '') !== 'rua')
      : z2Raw;

    const z2Smart = typeof resolveSmartPeriodBuckets === 'function'
      ? resolveSmartPeriodBuckets(z2Source, 'dateISO', periodKey, labelComp)
      : { buckets: bucketizeRecords(z2Source, 'dateISO', periodKey), granularityLabel: '' };
    if (z2Smart.granularityLabel) setTxt('dashCardioAxisLabel', z2Smart.granularityLabel);
    const z2Buckets = z2Smart.buckets.map(b => {
      const avgSpd = b.records.reduce((a, r) => a + (Number(r.speed) || 0), 0) / b.records.length;
      const avgFc = b.records.reduce((a, r) => a + (Number(r.fc) || 0), 0) / b.records.length;
      const outdoorBucket = b.records.some(r => typeof detectZone2Surface === 'function' && detectZone2Surface(r.notes || '') === 'rua');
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
        fcFirstHalf: lastRec.fcFirstHalf ?? null,
        fcSecondHalf: lastRec.fcSecondHalf ?? null,
        surfaceLabel: outdoorBucket ? 'Rua' : 'Esteira 1%',
        countsForZ2Base: evalZ2.countsForZ2Base !== false
      };
    });

    const latestZ2 = z2Buckets.length > 0 ? z2Buckets[z2Buckets.length - 1] : null;
    const z2Compliance = typeof summarizeZone2Compliance === 'function'
      ? summarizeZone2Compliance(z2Source, getUserProfile())
      : null;
    const complianceSnippet = (z2Compliance && z2Compliance.validCount > 0 && z2Compliance.realZ2Pct !== null)
      ? ` • Z2 real: ${z2Compliance.realZ2Pct}%`
      : '';
    setTxt('dashCardioMainVal', latestZ2 && latestZ2.vTarget !== null
      ? `v@${latestZ2.targetHr}: ${latestZ2.vTarget.toFixed(2).replace('.', ',')} km/h${latestZ2.estimated ? ' (est.)' : ''}`
      : 'Sem registros Z2');
    setTxt('dashCardioSubVal', latestZ2 ? `${latestZ2.speed.toFixed(1).replace('.', ',')} km/h • FC ${latestZ2.fc} bpm • ${latestZ2.surfaceLabel}${complianceSnippet}` : `Alvo Karvonen: ${zones.z2Min}–${zones.z2Max} bpm`);

    const cleanZ2Buckets = z2Buckets.filter(b => b.countsForZ2Base);
    const deltaPool = cleanZ2Buckets.length >= 2 ? cleanZ2Buckets : z2Buckets;
    if (deltaPool.length >= 2) {
      const diffV = deltaPool[deltaPool.length - 1].ef - deltaPool[0].ef;
      const sign = diffV >= 0 ? '+' : '';
      setTxt('dashCardioDeltaBadge', `${sign}${diffV.toFixed(2).replace('.', ',')} km/h v@FC`);
    } else {
      setTxt('dashCardioDeltaBadge', `${z2Source.length}x Z2 no período`);
    }

    if (cardioLegendEl) {
      cardioLegendEl.innerHTML = `
        <span class="flex items-center gap-1"><span class="w-2.5 h-0.5 bg-ringExercise inline-block"></span>Spline: v@${zones.z2Target} (km/h)</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringStand/60 inline-block"></span>Coluna: FC Média (${zones.z2Min}–${zones.z2Max} | ↑ hachura | ↓ pontilh.)</span>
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
      /** @type {Record<string, string>} */
      const toneMap = { emerald: 'emerald', cyan: 'emerald', amber: 'amber', red: 'red', blue: 'blue' };
      z2Alerts.push({
        tone: toneMap[decision.tone] || 'blue',
        icon: decision.isThresholdEffort ? 'shield-alert' : (decision.inZone ? 'wind' : 'alert-triangle'),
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

    if (z2Compliance && z2Compliance.validCount > 0) {
      const compTone = z2Compliance.status === 'good'
        ? 'emerald'
        : (z2Compliance.status === 'threshold_heavy' ? 'red' : 'amber');
      const compTitle = z2Compliance.thresholdCount > 0
        ? `Aderência Zona 2 Real: ${z2Compliance.realZ2Pct}% • ${z2Compliance.thresholdCount} em Limiar`
        : `Aderência Zona 2 Real: ${z2Compliance.realZ2Pct}% (${z2Compliance.inZoneCount}/${z2Compliance.validCount})`;
      const compText = z2Compliance.thresholdCount > 0
        ? `${z2Compliance.thresholdCount} de ${z2Compliance.validCount} corrida(s) ficaram acima de ${zones.z2Max + 5} bpm (Limiar). Desacelerar para ${zones.z2Min}–${zones.z2Max} bpm melhora a base aeróbica e sustenta ganhos de VO2máx.`
        : `${z2Curr.length} sessão(ões) no período atual (${z2Prev.length} no período anterior ${labelComp}), todas dentro do alvo aeróbico real.`;
      z2Alerts.push({
        tone: compTone,
        icon: z2Compliance.thresholdCount > 0 ? 'alert-triangle' : 'heart-handshake',
        title: compTitle,
        text: compText
      });
    } else {
      z2Alerts.push({
        tone: z2Curr.length >= z2Prev.length && z2Curr.length > 0 ? 'emerald' : 'blue',
        icon: 'heart-handshake',
        title: 'Frequência Zona 2 no Período',
        text: `${z2Curr.length} sessão(ões) no período atual (${z2Prev.length} no período anterior ${labelComp}).`
      });
    }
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

  const hiitSmart = typeof resolveSmartPeriodBuckets === 'function'
    ? resolveSmartPeriodBuckets(hiitCurr, 'dateISO', periodKey, labelComp)
    : { buckets: bucketizeRecords(hiitCurr, 'dateISO', periodKey), granularityLabel: '' };
  if (hiitSmart.granularityLabel) setTxt('dashCardioAxisLabel', hiitSmart.granularityLabel);
  const hiitBuckets = hiitSmart.buckets.map(b => {
    const avgSpd = b.records.reduce((a, r) => a + (Number(r.speedTiro) || 0), 0) / b.records.length;
    const avgDrop = b.records.reduce((a, r) => {
      const h = typeof normalizeHrr60 === 'function' ? normalizeHrr60(r) : null;
      const d = (h && h.dropBpm !== null) ? h.dropBpm : (Number(r.dropBpm) || Number(r.hrr60) || 0);
      return a + d;
    }, 0) / b.records.length;
    const avgFcFinal = b.records.reduce((a, r) => a + (Number(r.fcFinal) || 168), 0) / b.records.length;
    /** @type {number[]} */
    const garminVals = [];
    b.records.forEach(r => {
      const v = typeof parseGarminVo2FromNotes === 'function' ? parseGarminVo2FromNotes(r.notes || '') : null;
      if (v !== null && Number.isFinite(v)) garminVals.push(v);
    });
    const avgGarminVo2 = garminVals.length > 0
      ? Number((garminVals.reduce((acc, v) => acc + v, 0) / garminVals.length).toFixed(1))
      : null;
    const vo2 = computeOperationalVO2(avgSpd, avgFcFinal, getUserProfile());
    return {
      label: b.label,
      dropBpm: Math.round(avgDrop),
      speedTiro: Number(avgSpd.toFixed(1)),
      vo2Max: avgGarminVo2 !== null ? avgGarminVo2 : vo2.vo2MaxEst,
      vo2IsGarmin: avgGarminVo2 !== null
    };
  });

  const lastHiit = hiitCurr.length > 0 ? hiitCurr[hiitCurr.length - 1] : (dashboardData.hiitSessions[dashboardData.hiitSessions.length - 1] || null);
  const lastHrrNorm = lastHiit && typeof normalizeHrr60 === 'function' ? normalizeHrr60(lastHiit) : null;
  const lastDropVal = (lastHrrNorm && lastHrrNorm.dropBpm !== null)
    ? lastHrrNorm.dropBpm
    : (lastHiit && Number.isFinite(Number(lastHiit.dropBpm)) ? Number(lastHiit.dropBpm) : null);
  const profileObj = getUserProfile();
  const garminVo2Last = (lastHiit && typeof parseGarminVo2FromNotes === 'function')
    ? parseGarminVo2FromNotes(lastHiit.notes || '')
    : null;
  const lastVo2 = lastHiit ? computeOperationalVO2(lastHiit.speedTiro, lastHiit.fcFinal || 168, profileObj) : null;
  const effectiveVo2 = garminVo2Last !== null ? garminVo2Last : (lastVo2 && lastVo2.vo2MaxEst ? lastVo2.vo2MaxEst : 0);
  const lastFriend = (effectiveVo2 > 0 && typeof lookupFriend2022Vo2Percentile === 'function')
    ? lookupFriend2022Vo2Percentile(effectiveVo2, computeAgeFromBirthYear(profileObj.birthYear), profileObj.sex)
    : null;
  const lastHiitQual = (lastHiit && typeof analyzeHiitSessionQuality === 'function')
    ? analyzeHiitSessionQuality(lastHiit, profileObj)
    : null;
  const hiitQualSuffix = lastHiitQual && lastHiitQual.hasData
    ? `${lastHiitQual.timeAbove85Min !== null ? ` • ≥85%: ${lastHiitQual.timeAbove85Min.toFixed(1).replace('.', ',')}m` : ''}${lastHiitQual.peaksLabel ? ` • Tiros: ${lastHiitQual.peaksLabel}` : ''}`
    : '';
  setTxt('dashCardioMainVal', lastHiit ? `${lastHiit.speedTiro.toFixed(1).replace('.', ',')} km/h` : 'Sem registros');
  setTxt('dashCardioSubVal', lastHiit
    ? `${lastDropVal !== null ? `Queda HRR60: ${Math.round(lastDropVal)} bpm` : 'HRR60: —'}${effectiveVo2 > 0 ? ` • VO2 ${garminVo2Last !== null ? '' : '~'}${effectiveVo2.toFixed(1).replace('.', ',')}${lastFriend && lastFriend.available ? ` (P${lastFriend.percentile} FRIEND)` : ''}` : ''}${hiitQualSuffix} • ${hiitCurr.length}x 4x4 / ${z2Curr.length}x Z2`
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
    setTxt('dashCardioDeltaBadge', `${sign}${diffSpd.toFixed(1).replace('.', ',')} km/h (1ª→últ.)`);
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
      { chartId: 'cardio', lineUnit: ' km/h' }
    );
    const cardioEntries = hiitBuckets.map((pt, idx) => ({
      title: pt.label,
      ratioX: (idx + 0.5) / Math.max(1, hiitBuckets.length),
      rows: [
        { label: 'Vel. 4x4', value: `${Number(pt.speedTiro || 0).toFixed(1).replace('.', ',')} km/h`, color: '#A4FF00' },
        { label: 'Queda HRR60', value: `${Math.round(Number(pt.dropBpm || 0))} bpm`, color: '#00F5EA' },
        { label: pt.vo2IsGarmin ? 'VO2 Garmin' : 'VO2 Op.', value: pt.vo2Max ? `${pt.vo2IsGarmin ? '' : '~'}${pt.vo2Max.toFixed(1).replace('.', ',')} ml/kg` : '—', color: '#30D158' }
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
      text: `Nenhuma corrida de 5 km em Zona 2 neste período. Encaixe 1 sessão em ${zones.z2Min}–${zones.z2Max} bpm em dia livre de musculação.`
    });
  } else {
    const z2CurrComp = typeof summarizeZone2Compliance === 'function'
      ? summarizeZone2Compliance(z2Curr, profileObj)
      : null;
    if (z2CurrComp && z2CurrComp.thresholdCount > 0 && z2CurrComp.inZoneCount === 0) {
      cardioAlerts.push({
        tone: 'red',
        icon: 'alert-triangle',
        title: `Acima da Zona 2 (Limiar) • ${z2CurrComp.thresholdCount}/${z2CurrComp.validCount} corridas`,
        text: `Suas rodagens passaram de ${zones.z2Max + 5} bpm (esforço de Zona 3–4). Reduza o ritmo para ${zones.z2Min}–${zones.z2Max} bpm para treinar base mitocondrial e impulsionar o VO2máx.`
      });
    } else if (z2CurrComp && z2CurrComp.thresholdCount > 0) {
      cardioAlerts.push({
        tone: 'amber',
        icon: 'wind',
        title: `Zona 2 Real: ${z2CurrComp.realZ2Pct}% (${z2CurrComp.thresholdCount} em Limiar)`,
        text: `${z2CurrComp.inZoneCount} de ${z2CurrComp.validCount} sessão(ões) ficaram dentro de ${zones.z2Min}–${zones.z2Max} bpm. Evite transformar dias leves em esforço de limiar.`
      });
    } else {
      const pctSuffix = z2CurrComp && z2CurrComp.realZ2Pct !== null ? ` (${z2CurrComp.realZ2Pct}% na faixa ${zones.z2Min}–${zones.z2Max} bpm)` : '';
      cardioAlerts.push({
        tone: 'emerald',
        icon: 'heart-handshake',
        title: 'Equilíbrio 4x4 & Zona 2 Real',
        text: `Rodagem de Zona 2 ativa sem interferência na recuperação muscular${pctSuffix}.`
      });
    }
  }

  if (cardioAlertsEl) cardioAlertsEl.innerHTML = renderAlertBoxesHTML(cardioAlerts);
}

/**
 * @param {string} periodKey
 * @param {Array<BioEntry>} bioCurr
 * @param {Array<BioEntry>} bioPrev
 * @param {string} labelComp
 * @param {(id: string, txt: string) => void} setTxt
 */
function renderDashboardBioCard(periodKey, bioCurr, bioPrev, labelComp, setTxt) {
  const lens = appState.dashboardBioLens === 'pct' ? 'pct' : (appState.dashboardBioLens === 'kg' ? 'kg' : 'evo');
  const profile = getUserProfile();

  applyCardLensTab_('dashBioLens-evo', lens === 'evo', 'px-2.5 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-iosEmerald border border-white/15');
  applyCardLensTab_('dashBioLens-pct', lens === 'pct', 'px-2.5 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-iosEmerald border border-white/15');
  applyCardLensTab_('dashBioLens-kg', lens === 'kg', 'px-2.5 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringStand border border-white/15');

  const bioChartEl = document.getElementById('dashChartBio');
  const bioLegendEl = document.getElementById('dashBioLegend');
  const bioAlertsEl = document.getElementById('dashAlertsBio');
  const bioVerdictEl = document.getElementById('dashBioVerdictArea');
  const bioStripEl = document.getElementById('dashBioTelemetryStrip');

  if (lens === 'evo' && typeof renderDashboardBioEvolutionLens === 'function') {
    if (bioStripEl) bioStripEl.classList.add('hidden');
    renderDashboardBioEvolutionLens(periodKey, bioCurr, profile, setTxt);
    return;
  }

  if (bioStripEl) bioStripEl.classList.remove('hidden');
  if (bioVerdictEl) {
    bioVerdictEl.innerHTML = '';
    bioVerdictEl.classList.add('hidden');
  }

  const bioSmart = typeof resolveSmartPeriodBuckets === 'function'
    ? resolveSmartPeriodBuckets(bioCurr, 'date', periodKey, labelComp)
    : { buckets: bucketizeRecords(bioCurr, 'date', periodKey), granularityLabel: '' };
  if (bioSmart.granularityLabel) setTxt('dashBioAxisLabel', bioSmart.granularityLabel);
  const bioBuckets = bioSmart.buckets.map(b => {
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
      visceral: Number(avgVisc.toFixed(1)),
      ewmaMuscleKg: 0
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
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-iosEmerald inline-block"></span>Músculo (kg · sólido)</span>
        <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringMove inline-block chart-swatch-hatch"></span>Gordura (kg · hachura)</span>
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

    const recomp = bioTel.recomposition;
    const ffmiMeta = bioTel.ffmiClass;
    const ffmiBadgeTxt = bioTel.ffmi > 0 && ffmiMeta
      ? `FFMI ${bioTel.ffmi.toFixed(1).replace('.', ',')} (${ffmiMeta.label})`
      : `FFMI ${bioTel.ffmi.toFixed(1).replace('.', ',')}`;
    const kgAlerts = [
      recomp && recomp.status !== 'insufficient'
        ? {
          tone: recomp.tone === 'neutral' ? 'blue' : recomp.tone,
          icon: recomp.tone === 'emerald' ? 'trending-up' : (recomp.tone === 'red' ? 'alert-octagon' : 'shield-alert'),
          title: `${recomp.title} (${recomp.windowDaysUsed}d)`,
          text: `${recomp.summary} EWMA 7d: ${bioTel.ewmaMuscleKg.toFixed(2).replace('.', ',')} kg (${trendSign}${bioTel.muscleKgTrendDelta.toFixed(2).replace('.', ',')} kg).`
        }
        : {
          tone: bioTel.muscleKgTrendDelta >= 0 ? 'emerald' : (bioTel.muscleKgTrendDelta >= -0.2 ? 'blue' : 'amber'),
          icon: bioTel.muscleKgTrendDelta >= 0 ? 'trending-up' : 'shield-alert',
          title: `Tendência Real EWMA (7d vs 28d): ${trendSign}${bioTel.muscleKgTrendDelta.toFixed(2).replace('.', ',')} kg`,
          text: `EWMA temporal marca ${bioTel.ewmaMuscleKg.toFixed(2).replace('.', ',')} kg de massa esquelética real (${ffmiBadgeTxt}).`
        },
      {
        tone: (latestBio && Number(latestBio.visceral) >= 10) ? 'amber' : (ffmiMeta && ffmiMeta.tone === 'amber' ? 'amber' : 'emerald'),
        icon: 'award',
        title: `Reserva Muscular (${ffmiBadgeTxt}) & Visceral`,
        text: latestBio
          ? `Visceral em Nível ${latestBio.visceral != null ? latestBio.visceral : '—'}, RM ${latestBio.rm != null ? Math.round(Number(latestBio.rm)) : '—'} kcal e Razão M/F ${bioTel.mfRatio != null ? bioTel.mfRatio.toFixed(2).replace('.', ',') : '—'}.${ffmiMeta ? ` ${ffmiMeta.hint}` : ''}`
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
      <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-iosEmerald inline-block"></span>Músculo (% · sólido)</span>
      <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-ringMove inline-block chart-swatch-hatch"></span>Gordura (% · hachura)</span>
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
    const currW = bioCurr.reduce((a, r) => a + (Number(r.weight) || 0), 0) / bioCurr.length;
    const prevW = bioPrev.reduce((a, r) => a + (Number(r.weight) || 0), 0) / bioPrev.length;
    const currFat = bioCurr.reduce((a, r) => a + (Number(r.fat) || 0), 0) / bioCurr.length;
    const prevFat = bioPrev.reduce((a, r) => a + (Number(r.fat) || 0), 0) / bioPrev.length;
    const currMus = bioCurr.reduce((a, r) => a + (Number(r.muscle) || 0), 0) / bioCurr.length;
    const prevMus = bioPrev.reduce((a, r) => a + (Number(r.muscle) || 0), 0) / bioPrev.length;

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
        text: `Média muscular avançou +${diffMus.toFixed(1).replace('.', ',')} p.p. (${labelComp}), atingindo pico de ${latestBio && latestBio.muscle != null ? latestBio.muscle.toFixed(1).replace('.', ',') : '30,0'}%.`
      });
    }
    if (bioTel.recomposition && bioTel.recomposition.status !== 'insufficient') {
      const rcp = bioTel.recomposition;
      bioAlerts[0] = {
        tone: rcp.tone === 'neutral' ? 'blue' : rcp.tone,
        icon: rcp.tone === 'emerald' ? 'trending-up' : (rcp.tone === 'red' ? 'alert-octagon' : 'shield-alert'),
        title: `${rcp.title} (${rcp.windowDaysUsed}d)`,
        text: `${rcp.summary}${bioTel.ffmi > 0 && bioTel.ffmiClass ? ` FFMI ${bioTel.ffmi.toFixed(1).replace('.', ',')} (${bioTel.ffmiClass.label}).` : ''}`
      };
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
    if (bioTel.recomposition && bioTel.recomposition.status !== 'insufficient') {
      const rcp = bioTel.recomposition;
      bioAlerts.push({
        tone: rcp.tone === 'neutral' ? 'blue' : rcp.tone,
        icon: rcp.tone === 'emerald' ? 'trending-up' : (rcp.tone === 'red' ? 'alert-octagon' : 'shield-alert'),
        title: `${rcp.title} (${rcp.windowDaysUsed}d)`,
        text: rcp.summary
      });
    } else {
      bioAlerts.push({
        tone: 'blue',
        icon: 'info',
        title: `Histórico Completo Carregado (${totalBioCount} Pesagens)`,
        text: `Exibindo ${bioCurr.length} leitura(s) nesta janela. Toque em "Últimos 6 meses" ou "Últimos 12 meses" acima para visualizar todas as ${totalBioCount} pesagens desde ${sinceLabel}.`
      });
    }
    if (latestBio && latestBio.weight != null && latestBio.muscle != null && latestBio.fat != null) {
      const ffmiNote = bioTel.ffmi > 0 && bioTel.ffmiClass
        ? ` • FFMI ${bioTel.ffmi.toFixed(1).replace('.', ',')} (${bioTel.ffmiClass.label})`
        : '';
      bioAlerts.push({
        tone: 'emerald',
        icon: 'award',
        title: 'Status Atual da Bioimpedância',
        text: `Última leitura em ${Number(latestBio.weight).toFixed(1).replace('.', ',')} kg com ${Number(latestBio.muscle).toFixed(1).replace('.', ',')}% de músculo e ${Number(latestBio.fat).toFixed(1).replace('.', ',')}% de gordura${ffmiNote}.`
      });
    }
  }

  if (bioAlertsEl) bioAlertsEl.innerHTML = renderAlertBoxesHTML(bioAlerts);
}

function renderDashboardLongevityCard() {
  const container = document.getElementById('dashLongevityBenchmarks');
  if (!container || typeof computeLongevityBenchmarks !== 'function') return;

  const bm = computeLongevityBenchmarks({
    hypertrophySessions: dashboardData.hypertrophySessions || [],
    hiitSessions: dashboardData.hiitSessions || [],
    z2Sessions: dashboardData.z2Sessions || [],
    bioHistory: dashboardData.bioHistory || [],
    profile: getUserProfile(),
    machineTypeOverrides: appState.machineTypeOverrides || {},
    machineAxisOverrides: appState.machineAxisOverrides || {},
    anchorDate: getReferenceAnchorDate()
  });

  const fmt1 = (/** @type {number} */ v) => Number(v).toFixed(1).replace('.', ',');
  const fmt2 = (/** @type {number} */ v) => Number(v).toFixed(2).replace('.', ',');
  const toneCls = (/** @type {string} */ t) => t === 'emerald' ? 'text-iosEmerald' : (t === 'red' ? 'text-ringMoveText' : (t === 'amber' ? 'text-iosAmber' : 'text-ringStand'));

  // 1. Strength tile
  const machVal = bm.strength.machinePeakIndexPct !== null
    ? `${bm.strength.machinePeakIndexPct}% pico`
    : (bm.strength.freeTrackedCount > 0 ? `${bm.strength.freeTrackedCount}/4 × BW` : '—');
  const machTone = bm.strength.machinePeakIndexPct !== null && bm.strength.machinePeakIndexPct >= 95 ? 'text-iosEmerald' : 'text-white';
  const machSub = bm.strength.topMachine
    ? `Máq. (${bm.strength.machineCount}): topo ${escapeHtml(bm.strength.topMachine.name)} ${fmt1(bm.strength.topMachine.peak1RM)} kg`
    : 'Máquinas usam pico pessoal (sem × BW)';

  // 2. Cardio tile
  const vo2Val = bm.cardio.vo2Max !== null
    ? `${bm.cardio.vo2Source === 'estimated' ? '~' : ''}${fmt1(bm.cardio.vo2Max)}`
    : '—';
  const pctBadge = bm.cardio.friend && bm.cardio.friend.available ? `P${bm.cardio.friend.percentile} FRIEND` : 'Alvo P75+';
  const z2PctTxt = bm.cardio.z2Compliance.realZ2Pct !== null ? `${bm.cardio.z2Compliance.realZ2Pct}% Z2 real` : 'Z2 sem dados';
  const cardioTone = bm.cardio.friend && bm.cardio.friend.available && bm.cardio.friend.percentile !== null && bm.cardio.friend.percentile >= 75
    && (bm.cardio.z2Compliance.realZ2Pct === null || bm.cardio.z2Compliance.realZ2Pct >= 70)
    ? 'text-iosEmerald' : 'text-ringExercise';

  // 3. Body reserve tile
  const ffmiVal = bm.body.ffmi !== null ? fmt1(bm.body.ffmi) : '—';
  const ffmiTone = toneCls(bm.body.ffmiClass ? bm.body.ffmiClass.tone : 'neutral');
  const viscTxt = bm.body.visceral !== null ? `Visceral ${bm.body.visceral} (≤9)` : 'Visceral —';
  const bodySub = `${escapeHtml(bm.body.ffmiClass ? bm.body.ffmiClass.shortLabel : '—')} • ${viscTxt}`;

  // 4. Foundation 28d tile
  const f = bm.foundation;
  const foundVal = f.missingPillars.length === 0 ? '3/3 ativos' : `${3 - f.missingPillars.length}/3 ativos`;
  const foundTone = f.status === 'complete' ? 'text-iosEmerald' : (f.status === 'partial' ? 'text-ringStand' : 'text-iosAmber');
  const foundSub = `Pant. ${fmt1(f.calvesPerWeek)} • Core ${fmt1(f.corePerWeek)} • Post. ${fmt1(f.hipPerWeek)}/sem`;

  const compChipsHtml = bm.strength.compoundList.map(c => {
    const isPull = c.key === 'pullup';
    const hasVal = isPull ? c.bestReps > 0 : c.ratioBW !== null;
    const valStr = isPull
      ? (c.bestReps > 0 ? `${c.bestReps}/${c.targetReps}r` : `meta ${c.targetReps}r`)
      : (c.ratioBW !== null ? `${fmt2(c.ratioBW)}× / ${fmt2(c.targetRatio || 0)}×` : `meta ${fmt2(c.targetRatio || 0)}×`);
    const shortName = c.key === 'squat' ? 'Agach.' : (c.key === 'deadlift' ? 'Terra/RDL' : (c.key === 'bench' ? 'Supino' : 'Barra Fixa'));
    const cls = hasVal ? (c.met ? 'text-iosEmerald font-bold' : 'text-zinc-200 font-semibold') : 'text-zinc-400';
    return `<span class="text-[11px] font-mono ${cls} tabular-nums">${shortName}: ${valStr}</span>`;
  }).join('');

  const bwLabel = bm.bwKg !== null ? `Ref. ${fmt1(bm.bwKg)} kg` : 'Sem peso';

  container.innerHTML = `
    <article class="bg-iosCard rounded-2xl p-3 border border-white/10 space-y-2.5" aria-labelledby="dashLongevityTitle">
      <header class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-1.5 min-w-0">
          <i data-lucide="award" class="w-4 h-4 text-iosEmerald shrink-0"></i>
          <h3 id="dashLongevityTitle" class="text-[11px] font-bold uppercase tracking-wider text-iosEmerald truncate">Benchmarks de Longevidade 40+</h3>
        </div>
        <span class="text-[11px] font-mono text-zinc-400 tabular-nums shrink-0">${escapeHtml(bwLabel)} • ${bm.age}a</span>
      </header>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <div class="bg-black/45 rounded-xl p-2.5 space-y-0.5">
          <div class="flex items-center justify-between gap-1">
            <span class="text-[11px] font-bold uppercase text-ringMoveText">Força Funcional</span>
            <span class="text-[11px] font-mono text-zinc-400">${bm.strength.freeTrackedCount}/4 BW</span>
          </div>
          <div class="text-base font-extrabold font-mono tabular-nums ${machTone}">${escapeHtml(machVal)}</div>
          <div class="text-[11px] text-zinc-400 truncate">${machSub}</div>
        </div>

        <div class="bg-black/45 rounded-xl p-2.5 space-y-0.5">
          <div class="flex items-center justify-between gap-1">
            <span class="text-[11px] font-bold uppercase text-ringExercise">VO2max &amp; Z2</span>
            <span class="text-[11px] font-mono text-zinc-300 tabular-nums">${escapeHtml(pctBadge)}</span>
          </div>
          <div class="text-base font-extrabold font-mono tabular-nums ${cardioTone}">${escapeHtml(vo2Val)} <span class="text-[11px] font-normal text-zinc-400">ml/kg</span></div>
          <div class="text-[11px] text-zinc-400 truncate">${escapeHtml(z2PctTxt)}${bm.cardio.lastHrr60 !== null ? ` • HRR60 ${bm.cardio.lastHrr60}` : ''}</div>
        </div>

        <div class="bg-black/45 rounded-xl p-2.5 space-y-0.5">
          <div class="flex items-center justify-between gap-1">
            <span class="text-[11px] font-bold uppercase text-iosEmerald">Reserva FFMI</span>
            <span class="text-[11px] font-mono text-zinc-400 tabular-nums">alvo ≥${fmt1(bm.body.ffmiClass ? bm.body.ffmiClass.targetAthlete : 20)}</span>
          </div>
          <div class="text-base font-extrabold font-mono tabular-nums ${ffmiTone}">${escapeHtml(ffmiVal)} <span class="text-[11px] font-normal text-zinc-400">kg/m²</span></div>
          <div class="text-[11px] text-zinc-400 truncate">${bodySub}</div>
        </div>

        <div class="bg-black/45 rounded-xl p-2.5 space-y-0.5">
          <div class="flex items-center justify-between gap-1">
            <span class="text-[11px] font-bold uppercase text-ringStand">Base 28d</span>
            <span class="text-[11px] font-mono ${foundTone} font-bold">${f.missingPillars.length > 0 ? `Falta: ${escapeHtml(f.missingPillars.join(', '))}` : 'Coberta'}</span>
          </div>
          <div class="text-base font-extrabold font-mono tabular-nums ${foundTone}">${escapeHtml(foundVal)}</div>
          <div class="text-[11px] text-zinc-400 truncate">${escapeHtml(foundSub)}</div>
        </div>
      </div>

      <footer class="border-t border-white/10 pt-2 flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-3">${compChipsHtml}</div>
        <span class="text-[11px] font-mono text-zinc-400">× BW aplica apenas a Peso Livre/BW • Máquinas = pico pessoal</span>
      </footer>
    </article>
  `;
}
