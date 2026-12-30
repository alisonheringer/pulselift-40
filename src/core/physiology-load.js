// @ts-check
// PulseLift 40 - Readiness, Stagnation, Weekly Volume & sRPE Load Engine

/**
 * 6.9 Machine stagnation rule: >= 3 sessions AND >= 14 days without e1RM gain > 2%.
 * @param {Array<any>} hypertrophySessions @param {number} [minConsecutive=3] @param {number} [minDays=14] @param {number} [minGainRatio=0.02]
 */
function detectMachineStagnation(hypertrophySessions, minConsecutive = 3, minDays = 14, minGainRatio = 0.02) {
  if (!Array.isArray(hypertrophySessions) || hypertrophySessions.length < minConsecutive) return [];
  /** @type {Array<{ dateISO: string, day: number, sets: Array<any> }>} */
  const ordered = [];
  for (let i = 0; i < hypertrophySessions.length; i++) {
    const sess = hypertrophySessions[i];
    if (!sess || !sess.dateISO || !Array.isArray(sess.sets) || sess.sets.length === 0) continue;
    const iso = (typeof normalizeToISODate === 'function') ? normalizeToISODate(sess.dateISO) : String(sess.dateISO).trim().slice(0, 10);
    const day = parseISODateToUtcDays(iso);
    if (day !== null) ordered.push({ dateISO: iso, day, sets: sess.sets });
  }
  ordered.sort((a, b) => a.day - b.day);

  /** @type {Record<string, Array<{ displayName: string, dateISO: string, day: number, weight: number, reps: number, e1rm: number }>>} */
  const historyByMachine = {};
  ordered.forEach(sess => {
    /** @type {Record<string, { displayName: string, dateISO: string, day: number, weight: number, reps: number, e1rm: number }>} */
    const bestInSession = {};
    sess.sets.forEach(s => {
      const rawName = String((s && s.machine) || '').trim();
      if (!rawName) return;
      const key = rawName.toLowerCase();
      const w = Number(s.weight) || 0;
      const r = Number(s.reps) || 0;
      const rm = estimateExercise1RM(rawName, w, r, (s.rir !== undefined && s.rir !== null) ? Number(s.rir) : 0);
      if (rm <= 0) return;
      const cur = bestInSession[key];
      if (!cur || rm > cur.e1rm || (rm === cur.e1rm && w > cur.weight)) {
        bestInSession[key] = { displayName: rawName, dateISO: sess.dateISO, day: sess.day, weight: w, reps: r, e1rm: rm };
      }
    });
    Object.keys(bestInSession).forEach(key => {
      if (!historyByMachine[key]) historyByMachine[key] = [];
      historyByMachine[key].push(bestInSession[key]);
    });
  });

  /** @type {Array<{ machine: string, sessionsCount: number, spanDays: number, lastWeight: number, lastReps: number, lastE1RM: number, baselineE1RM: number, sinceDateISO: string, lastDateISO: string, actionHint: string }>} */
  const stagnated = [];
  Object.keys(historyByMachine).forEach(key => {
    const timeline = historyByMachine[key];
    if (timeline.length < minConsecutive) return;
    let plateauStartIdx = 0;
    let baselineE1RM = timeline[0].e1rm;
    for (let i = 1; i < timeline.length; i++) {
      if (timeline[i].e1rm > baselineE1RM * (1 + minGainRatio) + 1e-9) {
        plateauStartIdx = i;
        baselineE1RM = timeline[i].e1rm;
      }
    }
    const plateauSessions = timeline.length - plateauStartIdx;
    const first = timeline[plateauStartIdx];
    const last = timeline[timeline.length - 1];
    const spanDays = last.day - first.day;
    if (plateauSessions >= minConsecutive && spanDays >= minDays) {
      const nextStep = computeProgressionStep(last.weight, last.reps, { equipmentType: classifyMachineEquipmentType(last.displayName) });
      stagnated.push({
        machine: last.displayName, sessionsCount: plateauSessions, spanDays,
        lastWeight: last.weight, lastReps: last.reps,
        lastE1RM: Number(last.e1rm.toFixed(1)), baselineE1RM: Number(baselineE1RM.toFixed(1)),
        sinceDateISO: first.dateISO, lastDateISO: last.dateISO,
        actionHint: nextStep.badge === '+5 kg' ? `subir +5 kg (${nextStep.reps} reps)` : 'buscar +1 rep limpa ou variar estímulo'
      });
    }
  });
  return stagnated.sort((a, b) => (b.lastWeight - a.lastWeight) || a.machine.localeCompare(b.machine));
}

/** @param {Array<any>} currentSets @param {Array<any>} hypertrophySessions @param {Array<any>} fallbackLastSets */
function computeRelativeStrengthIndex(currentSets, hypertrophySessions, fallbackLastSets) {
  /** @type {Record<string, number>} */
  const bestHistoryByMachine = {};
  const registerSets = (/** @type {Array<any>} */ setsArr) => {
    (setsArr || []).forEach(s => {
      const rawName = String(s && s.machine || '').trim();
      const key = rawName.toLowerCase();
      if (!key) return;
      const rm = estimateExercise1RM(rawName, Number(s.weight) || 0, Number(s.reps) || 0, s.rir);
      if (rm > 0 && (!bestHistoryByMachine[key] || rm > bestHistoryByMachine[key])) bestHistoryByMachine[key] = rm;
    });
  };
  if (Array.isArray(hypertrophySessions) && hypertrophySessions.length > 0) {
    hypertrophySessions.forEach(sess => registerSets(sess && sess.sets));
  } else {
    registerSets(fallbackLastSets);
  }

  /** @type {Record<string, number>} */
  const currentBestByMachine = {};
  let peak1RM = 0;
  let peakMachine = '-';
  (currentSets || []).forEach(s => {
    const rawName = String(s && s.machine || '').trim();
    const key = rawName.toLowerCase();
    const rm = estimateExercise1RM(rawName, Number(s && s.weight) || 0, Number(s && s.reps) || 0, s && s.rir);
    if (rm > peak1RM) { peak1RM = rm; peakMachine = rawName || '-'; }
    if (key && rm > 0 && (!currentBestByMachine[key] || rm > currentBestByMachine[key])) currentBestByMachine[key] = rm;
  });

  let currentSum1RM = 0;
  let baselineSum1RM = 0;
  let prCount = 0;
  const machineKeys = Object.keys(currentBestByMachine);
  machineKeys.forEach(key => {
    const curRM = currentBestByMachine[key];
    currentSum1RM += curRM;
    baselineSum1RM += bestHistoryByMachine[key] || curRM;
    if (bestHistoryByMachine[key] && curRM > bestHistoryByMachine[key] + 0.05) prCount++;
  });

  const indexPct = baselineSum1RM > 0 ? (currentSum1RM / baselineSum1RM) * 100 : 0;
  return {
    indexPct: Number(indexPct.toFixed(1)),
    ratio: Number(clampNumber(indexPct / 100, 0, 1).toFixed(3)),
    currentSum1RM: Number(currentSum1RM.toFixed(1)),
    baselineSum1RM: Number(baselineSum1RM.toFixed(1)),
    machinesCount: machineKeys.length,
    peak1RM: Number(peak1RM.toFixed(1)),
    peakMachine,
    prCount
  };
}

/** 6.5 Recency weight: w = 0.5^(ageDays / 14). @param {number | null | undefined} ageDays @param {number} [halfLifeDays=14] @returns {number} */
function computeRecencyWeight(ageDays, halfLifeDays = READINESS_HALF_LIFE_DAYS) {
  if (ageDays === null || ageDays === undefined || !Number.isFinite(Number(ageDays))) return 1;
  return Math.pow(0.5, Math.max(0, Number(ageDays)) / Math.max(1, halfLifeDays));
}

/**
 * 6.5 Honest Readiness Score (null on missing systems, 14-day half-life recency, weighted confidence).
 * @param {any} input
 */
function computeMotorReadinessScore(input) {
  const data = input || {};
  const profile = sanitizeUserProfile(data.profile || getUserProfile());
  const zones = computeKarvonenZones(profile);

  let refDay = data.referenceDate ? parseISODateToUtcDays(data.referenceDate) : null;
  if (refDay === null) {
    /** @type {number[]} */
    const days = [];
    const pushDay = (/** @type {any} */ d) => { const p = parseISODateToUtcDays(d); if (p !== null) days.push(p); };
    const bA = Array.isArray(data.bioHistory) ? data.bioHistory : [];
    const hA = Array.isArray(data.hiitSessions) ? data.hiitSessions : [];
    const zA = Array.isArray(data.z2Sessions) ? data.z2Sessions : [];
    const hpA = Array.isArray(data.hypertrophySessions) ? data.hypertrophySessions : [];
    if (bA.length) pushDay(bA[bA.length - 1]?.date);
    if (hA.length) pushDay(hA[hA.length - 1]?.dateISO);
    if (zA.length) pushDay(zA[zA.length - 1]?.dateISO);
    if (hpA.length) pushDay(hpA[hpA.length - 1]?.dateISO);
    if (data.currentBio?.date) pushDay(data.currentBio.date);
    refDay = days.length > 0 ? Math.max(...days) : parseISODateToUtcDays(new Date());
  }
  const ageFromDate = (/** @type {any} */ dt) => {
    const d = parseISODateToUtcDays(dt);
    return (d === null || refDay === null) ? 0 : Math.max(0, refDay - d);
  };

  // 1. Reserva Estrutural (0-25)
  const bio = computeBioTelemetry(data.bioHistory, data.currentBio, profile);
  /** @type {number | null} */
  let structuralScore = null;
  let structuralDetail = 'Sem dados';
  /** @type {number | null} */
  let structuralAgeDays = null;
  let structuralWeight = 0;
  if (bio.sampleCount > 0 && bio.musclePct > 0) {
    let pts = 14;
    if (profile.sex === 'F') {
      if (bio.musclePct >= 29.5) pts += 5; else if (bio.musclePct >= 28.8) pts += 3; else if (bio.musclePct >= 28.0) pts += 1; else pts -= 3;
      if (bio.mfRatio !== null && bio.mfRatio >= 0.88) pts += 2; else if (bio.mfRatio !== null && bio.mfRatio >= 0.80) pts += 1;
      if (bio.visceral !== null && bio.visceral >= 12) pts -= 4; else if (bio.visceral !== null && bio.visceral <= 9) pts += 1;
    } else {
      // Male 40-49 tetrapolar SMM% (Omron reference: normal 33.1-39.1%, high >= 39.2%; visceral normal <= 9, high >= 10)
      if (bio.musclePct >= 38.0) pts += 5; else if (bio.musclePct >= 36.0) pts += 3; else if (bio.musclePct >= 33.5) pts += 1; else pts -= 3;
      if (bio.mfRatio !== null && bio.mfRatio >= 1.80) pts += 2; else if (bio.mfRatio !== null && bio.mfRatio >= 1.45) pts += 1;
      if (bio.visceral !== null && bio.visceral >= 10) pts -= 4; else if (bio.visceral !== null && bio.visceral <= 7) pts += 1;
    }
    if (bio.muscleKgTrendDelta >= 0.2) pts += 4; else if (bio.muscleKgTrendDelta >= -0.15) pts += 2; else if (bio.muscleKgTrendDelta <= -0.4) pts -= 4;
    structuralScore = Math.round(clampNumber(pts, 4, 25));
    structuralAgeDays = ageFromDate(bio.latestDate);
    structuralWeight = computeRecencyWeight(structuralAgeDays);
    const sgn = bio.muscleKgTrendDelta >= 0 ? '+' : '';
    structuralDetail = `EWMA ${bio.ewmaMuscleKg.toFixed(1).replace('.', ',')} kg (${sgn}${bio.muscleKgTrendDelta.toFixed(2).replace('.', ',')} kg) • FFMI ${bio.ffmi.toFixed(1).replace('.', ',')}`;
  }

  // 2. Tonus Vagal (0-25) via unambiguous HRR60 (6.11)
  const hiitList = Array.isArray(data.hiitSessions) ? data.hiitSessions : [];
  const lastHiit = hiitList.length > 0 ? hiitList[hiitList.length - 1] : data.currentHiit;
  /** @type {number | null} */
  let vagalScore = null;
  /** @type {number | null} */
  let vagalDropBpm = null;
  /** @type {number | null} */
  let vagalVo2Max = null;
  let vagalAlert = false;
  let vagalAlertThreshold = HRR60_ACTIVE_ALERT_BPM;
  let vagalDetail = 'Sem dados';
  /** @type {number | null} */
  let vagalAgeDays = null;
  let vagalWeight = 0;
  if (lastHiit) {
    const hrr = normalizeHrr60(lastHiit);
    if (hrr.dropBpm !== null) {
      vagalDropBpm = hrr.dropBpm;
      vagalAlert = hrr.isAlert;
      vagalAlertThreshold = hrr.alertThreshold;
      const garminVo2Tag = (typeof parseGarminVo2FromNotes === 'function')
        ? parseGarminVo2FromNotes(lastHiit.notes || '')
        : null;
      const explicitGarminVo2 = Number(lastHiit.garminVo2Max);
      if (Number.isFinite(explicitGarminVo2) && explicitGarminVo2 > 0) {
        vagalVo2Max = Number(explicitGarminVo2.toFixed(1));
      } else if (garminVo2Tag !== null) {
        vagalVo2Max = Number(garminVo2Tag.toFixed(1));
      } else {
        const vo2 = computeOperationalVO2(lastHiit.speedTiro || 0, Number(lastHiit.fcFinal) || Math.round(zones.maxHr * 0.9), profile);
        vagalVo2Max = vo2.vo2MaxEst || null;
      }
      if (vagalDropBpm >= 30) vagalScore = 25;
      else if (vagalDropBpm >= 25) vagalScore = 22 + Math.min(2, Math.floor((vagalDropBpm - 25) / 2));
      else if (vagalDropBpm >= 21) vagalScore = 19;
      else if (vagalDropBpm >= 18) vagalScore = 16;
      else if (vagalDropBpm > vagalAlertThreshold) vagalScore = 12;
      else vagalScore = 6;
      vagalAgeDays = ageFromDate(lastHiit.dateISO || lastHiit.date);
      vagalWeight = computeRecencyWeight(vagalAgeDays);
      vagalDetail = `Queda HRR60: ${vagalDropBpm} bpm (${hrr.protocolo})${vagalVo2Max ? ` • VO2 ~${vagalVo2Max.toFixed(1).replace('.', ',')}` : ''}`;
    }
  }

  // 3. Economia Mitocondrial (0-25) via Zona 2 v@FC-alvo & real drift
  const z2List = Array.isArray(data.z2Sessions) ? data.z2Sessions : [];
  const lastZ2 = z2List.length > 0 ? z2List[z2List.length - 1] : data.currentZ2;
  /** @type {number | null} */
  let mitoScore = null;
  /** @type {number | null} */
  let mitoVTarget = null;
  let mitoDetail = 'Sem dados';
  /** @type {number | null} */
  let mitoAgeDays = null;
  let mitoWeight = 0;
  if (lastZ2 && Number(lastZ2.speed) > 0 && Number(lastZ2.fc) > 0) {
    const z2Eval = computeZone2Efficiency(lastZ2.speed, lastZ2.fc, { fcFirstHalf: lastZ2.fcFirstHalf, fcSecondHalf: lastZ2.fcSecondHalf, notes: lastZ2.notes }, profile);
    mitoVTarget = z2Eval.vTarget;
    if (z2Eval.status === 'optimal') mitoScore = z2Eval.driftAvailable && z2Eval.driftGoodBase ? 25 : 23;
    else if (z2Eval.status === 'below') mitoScore = 20;
    else if (z2Eval.status === 'drift') mitoScore = 16;
    else if (z2Eval.isThresholdEffort) mitoScore = 11;
    else if (z2Eval.status === 'above') mitoScore = 13;
    else mitoScore = 18;
    mitoAgeDays = ageFromDate(lastZ2.dateISO || lastZ2.date);
    mitoWeight = computeRecencyWeight(mitoAgeDays);
    const vStr = z2Eval.vTarget !== null ? `${z2Eval.vTarget.toFixed(2).replace('.', ',')} km/h` : '—';
    mitoDetail = `v@${z2Eval.targetHr}: ${vStr}${z2Eval.estimated ? ' est.' : ''}${z2Eval.driftAvailable ? ` • Drift ${z2Eval.driftLabel}` : ''}`;
  }

  // 4. Tracao Neuromuscular (0-25) via Hipertrofia
  const hipList = Array.isArray(data.hypertrophySessions) ? data.hypertrophySessions : [];
  /** @type {number | null} */
  let neuroScore = null;
  let neuroDetail = 'Sem dados';
  let stagnatedCount = 0;
  /** @type {number | null} */
  let neuroAgeDays = null;
  let neuroWeight = 0;
  if (hipList.length > 0) {
    stagnatedCount = detectMachineStagnation(hipList, 3, 14).length;
    const latestHip = hipList[hipList.length - 1];
    let tonDeltaPct = 0;
    if (hipList.length >= 2) {
      const prevSlice = hipList.slice(Math.max(0, hipList.length - 4), hipList.length - 1);
      const prevAvg = prevSlice.reduce((/** @type {number} */ a, /** @type {any} */ s) => a + (Number(s.tonnage) || 0), 0) / prevSlice.length;
      if (prevAvg > 0) tonDeltaPct = ((Number(latestHip.tonnage) - prevAvg) / prevAvg) * 100;
    }
    let pts = 20 + (tonDeltaPct >= 2 ? 4 : tonDeltaPct >= -2 ? 2 : tonDeltaPct <= -10 ? -4 : 0) - Math.min(8, stagnatedCount * 2);
    neuroScore = Math.round(clampNumber(pts, 6, 25));
    neuroAgeDays = ageFromDate(latestHip && latestHip.dateISO);
    neuroWeight = computeRecencyWeight(neuroAgeDays);
    neuroDetail = `Vol. ${tonDeltaPct >= 0 ? '+' : ''}${tonDeltaPct.toFixed(1).replace('.', ',')}% • ${stagnatedCount > 0 ? `${stagnatedCount} platô(s)` : 'zero platôs'}`;
  }

  const systems = [
    { key: 'structural', name: 'Reserva Estrutural', short: 'Bio EWMA', icon: 'scale', score: structuralScore, max: 25, hasData: structuralScore !== null, ageDays: structuralAgeDays, recencyWeight: Number(structuralWeight.toFixed(3)), color: '#30D158', detail: structuralDetail },
    { key: 'vagal', name: 'Tônus Vagal', short: '4x4 HRR60', icon: 'heart-pulse', score: vagalScore, max: 25, hasData: vagalScore !== null, ageDays: vagalAgeDays, recencyWeight: Number(vagalWeight.toFixed(3)), color: '#00F5EA', detail: vagalDetail },
    { key: 'mitochondrial', name: 'Economia Mitocondrial', short: 'Zona 2 v@FC', icon: 'wind', score: mitoScore, max: 25, hasData: mitoScore !== null, ageDays: mitoAgeDays, recencyWeight: Number(mitoWeight.toFixed(3)), color: '#A4FF00', detail: mitoDetail },
    { key: 'neuromuscular', name: 'Tração Neuromuscular', short: 'Hipertrofia', icon: 'dumbbell', score: neuroScore, max: 25, hasData: neuroScore !== null, ageDays: neuroAgeDays, recencyWeight: Number(neuroWeight.toFixed(3)), color: '#FA114F', detail: neuroDetail }
  ];

  const activeSystems = systems.filter(s => s.hasData && s.score !== null);
  const totalWeight = activeSystems.reduce((acc, s) => acc + s.recencyWeight, 0);
  const confidence = Math.round(clampNumber((totalWeight / 4) * 100, 0, 100));

  if (activeSystems.length === 0 || totalWeight <= 0) {
    return {
      score: null, confidence: 0, tier: 'sem_dados', label: 'Sem dados', statusLabel: 'SEM DADOS', tone: 'neutral', badgeText: 'Sem dados',
      recommendation: 'Registre treinos de força, cardio ou bioimpedância para calcular a prontidão real.',
      bottleneck: null, systems, bio, zones, vagalDropBpm: null, vagalAlert: false, vagalAlertThreshold, vagalVo2Max: null, mitoEf: null, mitoVTarget: null, stagnatedCount: 0
    };
  }

  const weightedPct = activeSystems.reduce((acc, s) => acc + (((/** @type {number} */ (s.score)) / s.max) * 100 * s.recencyWeight), 0) / totalWeight;
  const totalScore = Math.round(clampNumber(weightedPct, 0, 100));
  let tier = totalScore < 55 ? 'protecao' : (totalScore < 75 ? 'amarelo' : 'verde');
  if ((vagalAlert || (structuralScore !== null && structuralScore <= 11)) && tier === 'verde') tier = 'amarelo';

  /** @type {Record<string, { label: string, statusLabel: string, tone: string }>} */
  const tierMetaMap = {
    verde: { label: 'Verde', statusLabel: 'NÍVEL VERDE', tone: 'emerald' },
    amarelo: { label: 'Amarelo', statusLabel: 'NÍVEL AMARELO', tone: 'amber' },
    protecao: { label: 'Proteção', statusLabel: 'PROTEÇÃO', tone: 'red' }
  };
  const tierMeta = tierMetaMap[tier] || tierMetaMap.amarelo;
  const bottleneck = activeSystems.slice().sort((a, b) => (/** @type {number} */ (a.score)) - (/** @type {number} */ (b.score)))[0];

  let recommendation = 'Sistemas ativos em zona verde: prossiga com a sobrecarga progressiva planejada.';
  if (vagalAlert) {
    recommendation = `Alerta vagal (HRR60 ${vagalDropBpm} bpm <= ${vagalAlertThreshold}): priorize sono, hidratação e mantenha cargas sem forçar falha hoje.`;
  } else if (tier !== 'verde' && bottleneck) {
    /** @type {Record<string, string>} */
    const recMap = {
      structural: 'Reserva estrutural em atenção: garanta proteína adequada e avalie tendência EWMA antes de cortar calorias.',
      vagal: 'Recuperação vagal moderada: mantenha velocidade do 4x4 e evite empilhar sessões de alta intensidade seguidas.',
      mitochondrial: `Ajuste a Zona 2 para a faixa ${zones.z2Min}–${zones.z2Max} bpm para consolidar base aeróbica sem fadigar a musculação.`,
      neuromuscular: 'Destrave máquinas em platô buscando +1 rep limpa ou consolidando técnica antes do salto de +5 kg.'
    };
    recommendation = recMap[bottleneck.key] || recommendation;
  }

  return {
    score: totalScore, confidence, tier, label: tierMeta.label, statusLabel: tierMeta.statusLabel, tone: tierMeta.tone,
    badgeText: `${tierMeta.label} • ${totalScore}`, recommendation, bottleneck: bottleneck ? bottleneck.key : null,
    systems, bio, zones, vagalDropBpm, vagalAlert, vagalAlertThreshold, vagalVo2Max, mitoEf: mitoVTarget, mitoVTarget, stagnatedCount
  };
}

/**
 * Bell et al. (2023) volume-based deload target per exercise:
 * Preserves working plate load (5 kg increments untouched) and trims proximity to failure (RIR 3-4).
 * @param {number} weight
 * @param {number} reps
 * @param {{ rirTarget?: number }} [options]
 */
function computeDeloadSetTarget(weight, reps, options) {
  const w = Math.max(0, Math.round(Number(weight) || 0));
  const r = Math.max(1, Math.round(Number(reps) || 10));
  const rirTarget = (options && Number(options.rirTarget) === 4) ? 4 : 3;
  let nextR = r;
  if (r <= 6) {
    nextR = rirTarget >= 4 ? Math.max(5, r - 1) : r;
  } else {
    const repCut = rirTarget >= 4
      ? Math.max(2, Math.round(r * 0.30))
      : Math.max(2, Math.round(r * 0.25));
    nextR = Math.max(6, r - repCut);
  }
  return { weight: w, reps: nextR, rirTarget, mode: 'volume' };
}

/**
 * Bell et al. (2023) session-level volume deload plan:
 * Reduces total Sets by ~33-50% while maximizing unique machine coverage and keeping 5 kg plate loads intact.
 * @param {Array<any>} sets
 * @param {any} [readiness]
 */
function computeDeloadSessionPlan(sets, readiness) {
  const src = Array.isArray(sets) ? sets : [];
  const isProtection = Boolean(readiness && readiness.tier === 'protecao');
  const rirTarget = isProtection ? 4 : 3;
  const cutRatio = isProtection ? 0.45 : 0.38;

  if (src.length === 0) {
    return {
      sets: [],
      originalSetCount: 0,
      keptSetCount: 0,
      removedSetCount: 0,
      volumeReductionPct: 0,
      rirTarget,
      mode: 'volume'
    };
  }

  /** @type {Map<number, Array<any>>} */
  const groups = new Map();
  src.forEach((item, idx) => {
    const b = Math.max(1, Number(item && item.biset) || Math.ceil((idx + 1) / 2));
    const grp = groups.get(b) || [];
    grp.push(item);
    groups.set(b, grp);
  });

  const orderedBisets = Array.from(groups.keys()).sort((a, b) => a - b);
  const originalSetCount = orderedBisets.length;
  let selectedBisets = orderedBisets.slice();

  if (originalSetCount >= 3) {
    const setsToCut = Math.max(1, Math.round(originalSetCount * cutRatio));
    const keepCount = Math.max(2, originalSetCount - setsToCut);
    const coveredMachines = new Set();
    /** @type {Array<number>} */
    const picked = [];
    const remaining = new Set(orderedBisets);

    while (picked.length < keepCount && remaining.size > 0) {
      let bestBiset = -1;
      let bestScore = -1;
      for (const b of orderedBisets) {
        if (!remaining.has(b)) continue;
        const items = groups.get(b) || [];
        let novelCount = 0;
        items.forEach(st => {
          const key = String(st && st.machine || '').trim().toLowerCase();
          if (key && !coveredMachines.has(key)) novelCount++;
        });
        if (novelCount > bestScore) {
          bestScore = novelCount;
          bestBiset = b;
        }
      }
      if (bestBiset < 0) break;
      picked.push(bestBiset);
      remaining.delete(bestBiset);
      (groups.get(bestBiset) || []).forEach(st => {
        const key = String(st && st.machine || '').trim().toLowerCase();
        if (key) coveredMachines.add(key);
      });
    }
    selectedBisets = picked.sort((a, b) => a - b);
  }

  const originalTonnage = src.reduce((acc, s) => acc + ((Number(s && s.weight) || 0) * (Number(s && s.reps) || 0)), 0);
  /** @type {Array<any>} */
  const nextSets = [];
  let serieCounter = 1;
  selectedBisets.forEach((origBiset, newIdx) => {
    const items = groups.get(origBiset) || [];
    items.forEach(st => {
      const target = computeDeloadSetTarget(st.weight, st.reps, { rirTarget });
      nextSets.push({
        ...st,
        serie: serieCounter++,
        biset: newIdx + 1,
        weight: target.weight,
        reps: target.reps,
        rir: rirTarget,
        badge: 'Deload Vol.',
        completed: false
      });
    });
  });

  const nextTonnage = nextSets.reduce((acc, s) => acc + ((Number(s.weight) || 0) * (Number(s.reps) || 0)), 0);
  const volumeReductionPct = originalTonnage > 0
    ? Math.max(0, Math.round(((originalTonnage - nextTonnage) / originalTonnage) * 100))
    : 0;

  return {
    sets: nextSets,
    originalSetCount,
    keptSetCount: selectedBisets.length,
    removedSetCount: Math.max(0, originalSetCount - selectedBisets.length),
    volumeReductionPct,
    rirTarget,
    mode: 'volume'
  };
}

/**
 * Multi-trigger Deload Recommendation (Bell 2023 volume-based, preserving 5 kg plate loads).
 * Evaluates: HRR60 alert, >= 3 stagnated machines, Morning readiness alert, Foster sRPE spike, and global Motor drop.
 * @param {any} readiness
 * @param {{ stagnatedMachines?: Array<any> | number | null, morningReadiness?: any, srpeLoad?: any } | null} [context]
 */
function computeDeloadRecommendation(readiness, context = null) {
  const hasRd = Boolean(readiness && typeof readiness === 'object' && readiness.score !== null && readiness.score !== undefined && readiness.tier !== 'sem_dados');
  const ctx = (context && typeof context === 'object') ? context : {};
  /** @type {Array<{ key: string, label: string, detail: string, severity: 'amber' | 'red' }>} */
  const triggers = [];

  const thr = (hasRd && Number.isFinite(Number(readiness.vagalAlertThreshold))) ? Number(readiness.vagalAlertThreshold) : HRR60_ACTIVE_ALERT_BPM;
  const lowVagal = hasRd && (Boolean(readiness.vagalAlert) || (readiness.vagalDropBpm != null && Number(readiness.vagalDropBpm) <= thr));
  if (lowVagal) triggers.push({ key: 'hrr60', label: 'HRR60 Alerta', detail: `HRR60 em alerta (${readiness.vagalDropBpm} bpm <= ${thr})`, severity: 'red' });

  const ctxStag = Array.isArray(ctx.stagnatedMachines) ? ctx.stagnatedMachines.length : (Number.isFinite(Number(ctx.stagnatedMachines)) ? Number(ctx.stagnatedMachines) : null);
  const stagCount = ctxStag !== null ? ctxStag : (hasRd && Number.isFinite(Number(readiness.stagnatedCount)) ? Number(readiness.stagnatedCount) : 0);
  if (stagCount >= 3) triggers.push({ key: 'stagnation', label: `${stagCount} Platôs`, detail: `${stagCount} máquinas estagnadas (>= 3 sessões / 14d)`, severity: stagCount >= 5 ? 'red' : 'amber' });

  const morning = ctx.morningReadiness && typeof ctx.morningReadiness === 'object' ? ctx.morningReadiness : null;
  if (morning && morning.status === 'atencao') triggers.push({ key: 'morning', label: 'Prontidão Matinal', detail: `Leitura matinal em atenção (${morning.summary || 'fadiga acumulada'})`, severity: 'red' });

  const srpe = ctx.srpeLoad && typeof ctx.srpeLoad === 'object' ? ctx.srpeLoad : null;
  if (srpe && srpe.hasData && Number(srpe.fourWeekAvg) > 0 && srpe.deltaPctVs4w != null) {
    const dPct = Number(srpe.deltaPctVs4w);
    const mono = (srpe.monotony != null && Number.isFinite(Number(srpe.monotony))) ? Number(srpe.monotony) : null;
    if (dPct >= 50) triggers.push({ key: 'srpe_spike', label: `sRPE +${Math.round(dPct)}%`, detail: `Carga sRPE +${dPct.toFixed(0)}% vs 4 sem. (${srpe.weekLoad}/${srpe.fourWeekAvg} UA)`, severity: dPct >= 75 ? 'red' : 'amber' });
    else if (mono !== null && mono >= 2.0 && dPct >= 25) triggers.push({ key: 'srpe_monotony', label: `Monotonia ${mono.toFixed(1).replace('.', ',')}`, detail: `Monotonia Foster (${mono.toFixed(2).replace('.', ',')}) + carga +${dPct.toFixed(0)}%`, severity: 'amber' });
  }

  const isMotorProt = hasRd && readiness.tier === 'protecao';
  if (isMotorProt || (hasRd && Number(readiness.score) < 68 && triggers.length === 0)) {
    triggers.push({ key: 'motor', label: `Motor ${readiness.score}/100`, detail: `Motor em ${readiness.label} (${readiness.score}/100)`, severity: isMotorProt ? 'red' : 'amber' });
  }

  if (triggers.length === 0) {
    return { active: false, severity: 'none', tone: hasRd ? 'emerald' : 'neutral', triggers: [], triggerCount: 0, reason: '', shortLabel: '', mode: 'volume', rirTarget: null, volumeReductionPct: 0 };
  }

  const isProt = isMotorProt || triggers.length >= 2;
  const tone = (isProt || triggers.some(t => t.severity === 'red')) ? 'red' : 'amber';
  const rirTarget = isProt ? 4 : 3;
  const volumeReductionPct = isProt ? 45 : 38;
  return {
    active: true, severity: isProt ? 'protecao' : 'deload', tone, triggers, triggerCount: triggers.length,
    reason: `${triggers.map(t => t.detail).join(' • ')}: deload por volume (Bell 2023) reduz ~${isProt ? '40–45' : '35'}% dos Sets preservando placas de 5 kg (RIR ${rirTarget}).`,
    shortLabel: triggers.length > 1 ? `Deload (${triggers.length} gatilhos • RIR ${rirTarget})` : `Deload Vol. (RIR ${rirTarget})`,
    mode: 'volume', rirTarget, volumeReductionPct
  };
}

/**
 * 8.6 Weekly hard sets volume per muscle group (RIR <= 3, or all sets when RIR is empty).
 * Target band: 10-20 hard sets/week per muscle group.
 * @param {Array<any>} hypertrophySessions
 * @param {string | Date | null} [anchorDateInput=null]
 * @param {Record<string, string> | null} [axisOverrides=null]
 */
function computeWeeklyMuscleVolume(hypertrophySessions, anchorDateInput = null, axisOverrides = null, windowDaysInput = 7) {
  const windowDays = (Number.isFinite(Number(windowDaysInput)) && Number(windowDaysInput) >= 7) ? Math.round(Number(windowDaysInput)) : 7;
  const weeks = windowDays / 7;
  const sessions = Array.isArray(hypertrophySessions) ? hypertrophySessions : [];
  const allDates = sessions
    .map(s => String((s && (s.dateISO || s.date)) || '').trim())
    .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();

  const resolveAnchorISO = () => {
    if (anchorDateInput instanceof Date && !isNaN(anchorDateInput.getTime())) {
      const y = anchorDateInput.getFullYear();
      const m = String(anchorDateInput.getMonth() + 1).padStart(2, '0');
      const d = String(anchorDateInput.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    if (typeof anchorDateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(anchorDateInput.trim())) {
      return anchorDateInput.trim();
    }
    if (allDates.length > 0) return allDates[allDates.length - 1];
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };

  const anchorISO = resolveAnchorISO();
  const anchorMs = new Date(`${anchorISO}T12:00:00`).getTime();
  const startMs = anchorMs - (windowDays - 1) * 86400000;
  const startDate = new Date(startMs);
  const windowStartISO = `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`;

  const axisDefs = (typeof CATALOG_AXIS_OPTIONS !== 'undefined' && Array.isArray(CATALOG_AXIS_OPTIONS))
    ? CATALOG_AXIS_OPTIONS
    : [
      { key: 'push_h', label: 'Emp. Horiz.', fullName: 'Empurrar Horizontal' },
      { key: 'push_v', label: 'Emp. Vert.', fullName: 'Empurrar Vertical' },
      { key: 'pull_v', label: 'Pux. Vert.', fullName: 'Puxar Vertical' },
      { key: 'pull_h', label: 'Pux. Horiz.', fullName: 'Puxar Horizontal' },
      { key: 'arms', label: 'Braços', fullName: 'Braços (Bíceps / Tríceps)' },
      { key: 'quad', label: 'Joelho/Quad.', fullName: 'Dominância de Joelho / Quadríceps' },
      { key: 'hip', label: 'Quadril/Post.', fullName: 'Dominância de Quadril / Posterior' },
      { key: 'calves', label: 'Panturrilha', fullName: 'Panturrilha / Tornozelo' },
      { key: 'core', label: 'Core', fullName: 'Core / Estabilização' }
    ];

  /** @type {Record<string, { key: string, label: string, fullName: string, hardSets: number, totalSets: number, status: string }>} */
  const bucketMap = {};
  axisDefs.forEach(a => {
    bucketMap[a.key] = { key: a.key, label: a.label, fullName: a.fullName, hardSets: 0, totalSets: 0, status: 'empty' };
  });

  let sessionsCount = 0;
  let totalHardSets = 0;
  let totalSets = 0;

  sessions.forEach(sess => {
    const iso = String((sess && (sess.dateISO || sess.date)) || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    const ms = new Date(`${iso}T12:00:00`).getTime();
    if (!Number.isFinite(ms) || ms < startMs || ms > anchorMs) return;
    const setsList = Array.isArray(sess.sets) ? sess.sets : [];
    if (setsList.length === 0) return;
    sessionsCount += 1;

    setsList.forEach((/** @type {any} */ s) => {
      if (!s || !s.machine) return;
      const axisKey = typeof classifyMachineAxis === 'function'
        ? classifyMachineAxis(s.machine, axisOverrides)
        : 'core';
      const targetKey = (axisKey && bucketMap[axisKey]) ? axisKey : 'core';
      const hasRir = s.rir !== null && s.rir !== undefined && s.rir !== '' && Number.isFinite(Number(s.rir));
      const isHard = !hasRir || Number(s.rir) <= 3;

      bucketMap[targetKey].totalSets += 1;
      totalSets += 1;
      if (isHard) {
        bucketMap[targetKey].hardSets += 1;
        totalHardSets += 1;
      }
    });
  });

  const groups = Object.values(bucketMap).map(g => {
    const weeklyHardSets = weeks > 1 ? Number((g.hardSets / weeks).toFixed(1)) : g.hardSets;
    let status = 'empty';
    if (weeklyHardSets > 20) status = 'high';
    else if (weeklyHardSets >= 10) status = 'optimal';
    else if (weeklyHardSets > 0) status = 'low';
    return { ...g, hardSets: weeklyHardSets, rawHardSets: g.hardSets, status };
  });

  const avgTotalHardSets = weeks > 1 ? Number((totalHardSets / weeks).toFixed(1)) : totalHardSets;

  return {
    windowDays,
    windowStartISO,
    windowEndISO: anchorISO,
    sessionsCount,
    totalHardSets: avgTotalHardSets,
    rawTotalHardSets: totalHardSets,
    totalSets,
    targetMin: 10,
    targetMax: 20,
    groups
  };
}

/**
 * 8.7 Session-RPE weekly workload, 4-week rolling mean, and Foster Monotony / Strain.
 * Descriptive telemetry of load and day-to-day variation only.
 * @param {Array<any>} sessions
 * @param {string | Date | null} [anchorDateInput=null]
 */
/**
 * @param {Array<any>} sessions
 * @param {string | Date | null} [anchorDateInput]
 * @param {{ includeEstimated?: boolean, hiitSessions?: Array<any>, z2Sessions?: Array<any>, profile?: Partial<UserProfile> | null } | null} [options]
 */
function computeSessionRpeLoad(sessions, anchorDateInput = null, options = null) {
  const list = Array.isArray(sessions) ? sessions : [];
  const opts = (options && typeof options === 'object') ? options : null;
  const includeEstimated = Boolean(opts && opts.includeEstimated);
  /** @type {Record<string, any>} */
  const hiitByDate = {};
  /** @type {Record<string, any>} */
  const z2ByDate = {};
  if (includeEstimated && opts) {
    (Array.isArray(opts.hiitSessions) ? opts.hiitSessions : []).forEach(r => { if (r && r.dateISO) hiitByDate[r.dateISO] = r; });
    (Array.isArray(opts.z2Sessions) ? opts.z2Sessions : []).forEach(r => { if (r && r.dateISO) z2ByDate[r.dateISO] = r; });
  }
  /** @type {Array<{ dateISO: string, load: number, srpe: number | null, durationMin: number | null, estimated: boolean }>} */
  const validItems = [];

  list.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const iso = String(item.dateISO || item.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    const dur = (item.durationMin !== null && item.durationMin !== undefined && item.durationMin !== '') ? Number(item.durationMin) : NaN;
    const srpe = (item.srpe !== null && item.srpe !== undefined && item.srpe !== '') ? Number(item.srpe) : NaN;
    const explicitLoad = (item.load !== null && item.load !== undefined && item.load !== '') ? Number(item.load) : NaN;
    let load = NaN;
    let isEst = false;
    if (Number.isFinite(explicitLoad) && explicitLoad > 0) {
      load = Math.round(explicitLoad);
    } else if (Number.isFinite(dur) && dur > 0 && Number.isFinite(srpe) && srpe >= 0 && srpe <= 10) {
      load = Math.round(dur * srpe);
    } else if (includeEstimated && typeof estimateSessionInternalLoad === 'function') {
      const est = estimateSessionInternalLoad(item, { hiitByDate, z2ByDate }, opts ? opts.profile : null);
      if (est && est.load !== null && est.load > 0) {
        load = est.load;
        isEst = est.source !== 'srpe';
      }
    }
    if (Number.isFinite(load) && load >= 0 && (Number.isFinite(srpe) || Number.isFinite(explicitLoad) || isEst)) {
      validItems.push({ dateISO: iso, load, srpe: Number.isFinite(srpe) ? srpe : null, durationMin: Number.isFinite(dur) ? dur : null, estimated: isEst });
    }
  });

  const sortedDates = validItems.map(v => v.dateISO).sort();
  const resolveAnchorISO = () => {
    if (anchorDateInput instanceof Date && !isNaN(anchorDateInput.getTime())) {
      return `${anchorDateInput.getFullYear()}-${String(anchorDateInput.getMonth() + 1).padStart(2, '0')}-${String(anchorDateInput.getDate()).padStart(2, '0')}`;
    }
    if (typeof anchorDateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(anchorDateInput.trim())) {
      return anchorDateInput.trim();
    }
    if (sortedDates.length > 0) return sortedDates[sortedDates.length - 1];
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };

  const anchorISO = resolveAnchorISO();
  const anchorMs = new Date(`${anchorISO}T12:00:00`).getTime();
  const start28Ms = anchorMs - 27 * 86400000;
  const start28Date = new Date(start28Ms);
  const windowStartISO = `${start28Date.getFullYear()}-${String(start28Date.getMonth() + 1).padStart(2, '0')}-${String(start28Date.getDate()).padStart(2, '0')}`;

  const dailyLoads = new Array(28).fill(0);
  let sessionsInWeek = 0;
  let sessionsIn28d = 0;
  let estimatedIn28d = 0;

  validItems.forEach(item => {
    const ms = new Date(`${item.dateISO}T12:00:00`).getTime();
    const offset = Math.round((ms - start28Ms) / 86400000);
    if (offset >= 0 && offset < 28) {
      dailyLoads[offset] += item.load;
      sessionsIn28d += 1;
      if (item.estimated) estimatedIn28d += 1;
      if (offset >= 21) sessionsInWeek += 1;
    }
  });

  const weeklyTotals = [0, 1, 2, 3].map(w => {
    const slice = dailyLoads.slice(w * 7, (w + 1) * 7);
    return slice.reduce((a, b) => a + b, 0);
  });

  const currentWeekDaily = dailyLoads.slice(21, 28);
  const weekLoad = weeklyTotals[3];
  const total28d = weeklyTotals[0] + weeklyTotals[1] + weeklyTotals[2] + weeklyTotals[3];
  const fourWeekAvg = Math.round(total28d / 4);
  const deltaPctVs4w = fourWeekAvg > 0
    ? Number((((weekLoad - fourWeekAvg) / fourWeekAvg) * 100).toFixed(1))
    : null;

  const dailyMean = Number((weekLoad / 7).toFixed(2));
  const variance = currentWeekDaily.reduce((acc, v) => acc + Math.pow(v - (weekLoad / 7), 2), 0) / 7;
  const dailyStdev = Number(Math.sqrt(variance).toFixed(2));
  const monotony = (weekLoad > 0 && dailyStdev > 0)
    ? Number(((weekLoad / 7) / Math.sqrt(variance)).toFixed(2))
    : null;
  const strain = (weekLoad > 0 && monotony !== null)
    ? Math.round(weekLoad * monotony)
    : null;

  return {
    hasData: sessionsIn28d > 0,
    windowStartISO,
    windowEndISO: anchorISO,
    weekLoad,
    total28d,
    fourWeekAvg,
    deltaPctVs4w,
    weeklyTotals,
    dailyLoads: currentWeekDaily,
    dailyMean,
    dailyStdev,
    monotony,
    strain,
    sessionsInWeek,
    sessionsIn28d,
    estimatedIn28d,
    srpeIn28d: sessionsIn28d - estimatedIn28d
  };
}

/**
 * Pairs PulseLift 40 hypertrophy sessions with Garmin non-running ('Outros') session telemetry.
 * Computes Mechanical Density (kg/min), Cardiac Work Efficiency (kg/net beat), Late-Night Circadian Alerts (>= 20:30),
 * and detects Garmin strength workouts that have not yet had their exercise sets logged in the app.
 * @param {Array<any>} hypertrophySessions
 * @param {Array<any>} sessionLogs
 * @param {Partial<UserProfile> | null} [profileInput]
 */
function pairStrengthSessionsWithGarmin(hypertrophySessions, sessionLogs, profileInput = null) {
  const prof = sanitizeUserProfile(profileInput || getUserProfile());
  const hipList = Array.isArray(hypertrophySessions) ? hypertrophySessions : [];
  const sessList = Array.isArray(sessionLogs) ? sessionLogs : [];
  const toIso = (/** @type {any} */ d) => (typeof normalizeToISODate === 'function')
    ? normalizeToISODate(d || '')
    : String(d || '').trim().slice(0, 10);
  const emptyTag = { hasGarminTag: false, timeHHMM: null, lateNightAlert: false, avgHr: null, maxHr: null, garminLoad: null };
  const readTag = (/** @type {any} */ log) => (log && typeof parseGarminStrengthNoteTag === 'function')
    ? parseGarminStrengthNoteTag(log.notes || '')
    : emptyTag;

  /** @type {Record<string, Array<any>>} */
  const byDate = {};
  sessList.forEach(s => {
    if (!s || String(s.type || '').toLowerCase() !== 'forca') return;
    const iso = toIso(s.dateISO || s.date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) (byDate[iso] || (byDate[iso] = [])).push(s);
  });

  const seen = new Set();
  /** @type {Array<{ dateISO: string, sessionId: string, tonnage: number, setsCount: number, durationMin: number | null, avgHr: number | null, maxHr: number | null, garminLoad: number | null, timeHHMM: string | null, lateNightAlert: boolean, mechanicalDensityKgMin: number | null, cardiacEfficiencyKgPerNetBeat: number | null, pairedWithGarmin: boolean }>} */
  const paired = [];

  hipList.forEach(hip => {
    if (!hip) return;
    const iso = toIso(hip.dateISO || hip.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    seen.add(iso);
    const cands = byDate[iso] || [];
    const log = cands.find(c => hip.sessionId && c.id === hip.sessionId) || cands[0] || null;
    const dRaw = log && log.durationMin != null ? Number(log.durationMin) : NaN;
    const dur = Number.isFinite(dRaw) && dRaw > 0 ? dRaw : null;
    const gt = readTag(log);
    const ton = Number(hip.tonnage) || 0;
    const setsCount = Number(hip.setsCount) || (Array.isArray(hip.sets) ? hip.sets.length : 0);
    const dens = (ton > 0 && dur !== null) ? Number((ton / dur).toFixed(1)) : null;
    const netHr = (gt.avgHr !== null && gt.avgHr > 0) ? Math.max(10, gt.avgHr - prof.restingHr) : null;
    const eff = (ton > 0 && dur !== null && netHr !== null) ? Number((ton / (dur * netHr)).toFixed(2)) : null;
    paired.push({
      dateISO: iso, sessionId: String(hip.sessionId || (log && log.id) || ''),
      tonnage: ton, setsCount, durationMin: dur, avgHr: gt.avgHr, maxHr: gt.maxHr,
      garminLoad: gt.garminLoad, timeHHMM: gt.timeHHMM, lateNightAlert: Boolean(gt.lateNightAlert),
      mechanicalDensityKgMin: dens, cardiacEfficiencyKgPerNetBeat: eff,
      pairedWithGarmin: Boolean(gt.hasGarminTag || dur !== null)
    });
  });
  paired.sort((a, b) => a.dateISO.localeCompare(b.dateISO));

  /** @type {Array<{ dateISO: string, sessionId: string, durationMin: number | null, avgHr: number | null, maxHr: number | null, garminLoad: number | null, timeHHMM: string | null, lateNightAlert: boolean }>} */
  const unpairedGarminSessions = [];
  Object.keys(byDate).sort().forEach(iso => {
    if (seen.has(iso)) return;
    byDate[iso].forEach(log => {
      const gt = readTag(log);
      const dur = Number(log.durationMin);
      if (gt.hasGarminTag || (Number.isFinite(dur) && dur > 0)) {
        unpairedGarminSessions.push({
          dateISO: iso, sessionId: String(log.id || ''),
          durationMin: Number.isFinite(dur) && dur > 0 ? dur : null,
          avgHr: gt.avgHr, maxHr: gt.maxHr, garminLoad: gt.garminLoad,
          timeHHMM: gt.timeHHMM, lateNightAlert: Boolean(gt.lateNightAlert)
        });
      }
    });
  });

  const withDens = paired.filter(p => p.mechanicalDensityKgMin !== null);
  const avgDensityKgMin = withDens.length > 0
    ? Number((withDens.reduce((a, p) => a + (/** @type {number} */ (p.mechanicalDensityKgMin)), 0) / withDens.length).toFixed(1))
    : null;
  const last = paired.length > 0 ? paired[paired.length - 1] : null;
  const lateNightCount = paired.filter(p => p.lateNightAlert).length + unpairedGarminSessions.filter(u => u.lateNightAlert).length;

  return {
    paired, unpairedGarminSessions,
    pairedCount: paired.filter(p => p.pairedWithGarmin).length,
    unpairedCount: unpairedGarminSessions.length,
    avgDensityKgMin,
    latestDensityKgMin: last ? last.mechanicalDensityKgMin : null,
    latestCardiacEfficiency: last ? last.cardiacEfficiencyKgPerNetBeat : null,
    lateNightCount
  };
}
