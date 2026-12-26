// PulseLift 40 - Synapse Physiology Engine (Motor Evolutivo 2.0)

const DEFAULT_USER_PROFILE = {
  heightCm: 177,
  birthYear: 1986,
  restingHr: 58,
  maxHr: 185
};

function clampNumber(val, min, max) {
  const num = Number(val);
  if (Number.isNaN(num)) return min;
  return Math.max(min, Math.min(max, num));
}

function sanitizeUserProfile(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const currentYear = new Date().getFullYear();
  const parsedHeight = parseFloat(src.heightCm);
  const heightCm = Number.isFinite(parsedHeight)
    ? Math.round(clampNumber(parsedHeight, 120, 230))
    : DEFAULT_USER_PROFILE.heightCm;

  const parsedBirthYear = parseInt(src.birthYear, 10);
  const birthYear = Number.isFinite(parsedBirthYear)
    ? Math.round(clampNumber(parsedBirthYear, 1920, currentYear - 14))
    : DEFAULT_USER_PROFILE.birthYear;

  const parsedResting = parseInt(src.restingHr, 10);
  const restingHr = Number.isFinite(parsedResting)
    ? Math.round(clampNumber(parsedResting, 35, 110))
    : DEFAULT_USER_PROFILE.restingHr;

  const parsedMax = parseInt(src.maxHr, 10);
  const minAllowedMax = restingHr + 40;
  const maxHr = Number.isFinite(parsedMax)
    ? Math.round(clampNumber(parsedMax, minAllowedMax, 220))
    : Math.max(minAllowedMax, DEFAULT_USER_PROFILE.maxHr);

  return { heightCm, birthYear, restingHr, maxHr };
}

function getUserProfile() {
  if (typeof appState !== 'undefined' && appState && appState.userProfile) {
    return sanitizeUserProfile(appState.userProfile);
  }
  return { ...DEFAULT_USER_PROFILE };
}

function computeAgeFromBirthYear(birthYear, refYear = new Date().getFullYear()) {
  const y = parseInt(birthYear, 10);
  if (!Number.isFinite(y)) return Math.max(14, refYear - DEFAULT_USER_PROFILE.birthYear);
  return Math.max(14, Math.min(105, refYear - y));
}

function computeTanakaMaxHr(age) {
  const safeAge = clampNumber(age, 14, 100);
  return Math.round(208 - 0.7 * safeAge);
}

function computeKarvonenZones(profileInput) {
  const p = sanitizeUserProfile(profileInput || getUserProfile());
  const hrr = Math.max(40, p.maxHr - p.restingHr);
  const z2Min = Math.round(p.restingHr + 0.60 * hrr);
  const z2Max = Math.round(p.restingHr + 0.70 * hrr);
  const hiitMin = Math.round(p.maxHr * 0.85);
  const hiitMax = Math.round(p.maxHr * 0.95);
  return {
    heightCm: p.heightCm,
    birthYear: p.birthYear,
    age: computeAgeFromBirthYear(p.birthYear),
    restingHr: p.restingHr,
    maxHr: p.maxHr,
    hrr,
    z2Min,
    z2Max,
    hiitMin,
    hiitMax
  };
}

function getDoubleProgressionRepTarget(weightKg) {
  const w = parseFloat(weightKg) || 0;
  return w < 40 ? 14 : 12;
}

function computeEWMA(values, alpha = 0.25) {
  if (!Array.isArray(values) || values.length === 0) return [];
  const a = clampNumber(alpha, 0.05, 0.95);
  const out = [];
  let prev = null;
  for (let i = 0; i < values.length; i++) {
    const raw = values[i];
    const num = (raw === null || raw === undefined || raw === '') ? NaN : Number(raw);
    if (!Number.isFinite(num)) {
      out.push(prev !== null ? Number(prev.toFixed(2)) : null);
      continue;
    }
    if (prev === null) {
      prev = num;
    } else {
      prev = a * num + (1 - a) * prev;
    }
    out.push(Number(prev.toFixed(2)));
  }
  return out;
}

function computeFFMI(weightKg, fatPct, heightCm) {
  const w = parseFloat(weightKg);
  const f = parseFloat(fatPct);
  const hCm = parseFloat(heightCm) || DEFAULT_USER_PROFILE.heightCm;
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(f) || f < 0 || f >= 80 || hCm < 120) {
    return { leanMassKg: 0, ffmi: 0, normalizedFfmi: 0 };
  }
  const hM = hCm / 100;
  const leanMassKg = w * (1 - f / 100);
  const ffmi = leanMassKg / (hM * hM);
  const normalizedFfmi = ffmi + 6.1 * (1.8 - hM);
  return {
    leanMassKg: Number(leanMassKg.toFixed(2)),
    ffmi: Number(ffmi.toFixed(1)),
    normalizedFfmi: Number(normalizedFfmi.toFixed(1))
  };
}

function computeMuscleToFatRatio(musclePct, fatPct) {
  const m = parseFloat(musclePct);
  const f = parseFloat(fatPct);
  if (!Number.isFinite(m) || !Number.isFinite(f) || m <= 0 || f <= 0) return null;
  return Number((m / f).toFixed(2));
}

function computeBioTelemetry(bioHistory, currentBio, profileInput) {
  const profile = sanitizeUserProfile(profileInput || getUserProfile());
  const list = Array.isArray(bioHistory) ? bioHistory.slice() : [];
  const validHist = list.filter(b => b && Number.isFinite(Number(b.weight)) && Number(b.weight) > 0);

  const curW = currentBio && Number.isFinite(Number(currentBio.weight)) ? Number(currentBio.weight) : null;
  const curFat = currentBio && Number.isFinite(Number(currentBio.fat)) ? Number(currentBio.fat) : null;
  const curMus = currentBio && Number.isFinite(Number(currentBio.muscle)) ? Number(currentBio.muscle) : null;
  const curVisc = currentBio && Number.isFinite(Number(currentBio.visceral)) ? Number(currentBio.visceral) : null;

  const series = validHist.map(b => ({
    date: b.date || '',
    weight: Number(b.weight),
    fat: Number.isFinite(Number(b.fat)) ? Number(b.fat) : null,
    muscle: Number.isFinite(Number(b.muscle)) ? Number(b.muscle) : null,
    visceral: Number.isFinite(Number(b.visceral)) ? Number(b.visceral) : null
  }));

  if (curW !== null && curW > 0) {
    const last = series[series.length - 1];
    const isSameAsLast = last
      && Math.abs(last.weight - curW) < 0.05
      && (curMus === null || last.muscle === null || Math.abs(last.muscle - curMus) < 0.05)
      && (curFat === null || last.fat === null || Math.abs(last.fat - curFat) < 0.05);
    if (!isSameAsLast) {
      series.push({
        date: (currentBio && currentBio.date) || '',
        weight: curW,
        fat: curFat,
        muscle: curMus,
        visceral: curVisc
      });
    }
  }

  const weights = series.map(s => s.weight);
  const muscleKgs = series.map(s => (s.muscle !== null ? Number((s.weight * (s.muscle / 100)).toFixed(2)) : null));
  const weightEwmaSeries = computeEWMA(weights, 0.25);
  const muscleKgEwmaSeries = computeEWMA(muscleKgs, 0.25);

  const latest = series.length > 0 ? series[series.length - 1] : null;
  const latestW = latest ? latest.weight : (curW || 0);
  const latestFat = latest && latest.fat !== null ? latest.fat : (curFat || 0);
  const latestMus = latest && latest.muscle !== null ? latest.muscle : (curMus || 0);
  const latestVisc = latest && latest.visceral !== null ? latest.visceral : curVisc;

  const currentMuscleKg = latestW > 0 && latestMus > 0 ? Number((latestW * (latestMus / 100)).toFixed(2)) : 0;
  const currentFatKg = latestW > 0 && latestFat > 0 ? Number((latestW * (latestFat / 100)).toFixed(2)) : 0;
  const ewmaWeightKg = weightEwmaSeries.length > 0 ? weightEwmaSeries[weightEwmaSeries.length - 1] : latestW;
  const ewmaMuscleKg = muscleKgEwmaSeries.length > 0 ? muscleKgEwmaSeries[muscleKgEwmaSeries.length - 1] : currentMuscleKg;

  const validEwmaMus = muscleKgEwmaSeries.filter(v => v !== null && Number.isFinite(v));
  let muscleKgTrendDelta = 0;
  if (validEwmaMus.length >= 2) {
    const compareIdx = Math.max(0, validEwmaMus.length - 5);
    muscleKgTrendDelta = Number((validEwmaMus[validEwmaMus.length - 1] - validEwmaMus[compareIdx]).toFixed(2));
  }

  const ffmiObj = computeFFMI(latestW, latestFat, profile.heightCm);
  const mfRatio = computeMuscleToFatRatio(latestMus, latestFat);

  return {
    sampleCount: series.length,
    weightKg: latestW,
    fatPct: latestFat,
    musclePct: latestMus,
    visceral: latestVisc,
    currentMuscleKg,
    currentFatKg,
    ewmaWeightKg: ewmaWeightKg || latestW,
    ewmaMuscleKg: ewmaMuscleKg || currentMuscleKg,
    muscleKgTrendDelta,
    ffmi: ffmiObj.ffmi,
    normalizedFfmi: ffmiObj.normalizedFfmi,
    leanMassKg: ffmiObj.leanMassKg,
    mfRatio,
    weightEwmaSeries,
    muscleKgEwmaSeries
  };
}

function computeOperationalVO2(speedKmh, fcFinal, profileInput, inclineFrac = 0.01) {
  const speed = parseFloat(speedKmh);
  if (!Number.isFinite(speed) || speed <= 0) {
    return { vo2Interval: 0, vo2MaxEst: 0, hrrFraction: 0 };
  }
  const vMetersPerMin = speed * 16.667;
  const grade = clampNumber(inclineFrac, 0, 0.15);
  // ACSM running equation on treadmill at 1% incline
  const vo2Interval = 0.2 * vMetersPerMin + 0.9 * vMetersPerMin * grade + 3.5;

  const zones = computeKarvonenZones(profileInput || getUserProfile());
  const fc = parseFloat(fcFinal);
  let hrrFraction = 0.9;
  if (Number.isFinite(fc) && fc > zones.restingHr) {
    hrrFraction = clampNumber((fc - zones.restingHr) / zones.hrr, 0.55, 1.0);
  }
  const rawVo2Max = 3.5 + (vo2Interval - 3.5) / hrrFraction;
  const vo2MaxEst = clampNumber(rawVo2Max, 25, 80);

  return {
    vo2Interval: Number(vo2Interval.toFixed(1)),
    vo2MaxEst: Number(vo2MaxEst.toFixed(1)),
    hrrFraction: Number((hrrFraction * 100).toFixed(0))
  };
}

function computeZone2Efficiency(speedKmh, fcMedia, fcMax, profileInput) {
  const zones = computeKarvonenZones(profileInput || getUserProfile());
  const speed = parseFloat(speedKmh) || 0;
  const fc = parseFloat(fcMedia) || 0;
  const fcPeak = parseFloat(fcMax);
  const hasFcPeak = Number.isFinite(fcPeak) && fcPeak > 0;
  const drift = (hasFcPeak && fc > 0) ? Math.max(0, Math.round(fcPeak - fc)) : null;
  const ef = (speed > 0 && fc > 0) ? Number(((speed * 16.667) / fc).toFixed(2)) : 0;

  let status = 'optimal';
  let tone = 'cyan';
  let title = 'Zona 2 Karvonen Consolidada';
  let recommendation = `Mantenha ${speed.toFixed(1).replace('.', ',')} km/h na janela ${zones.z2Min}-${zones.z2Max} bpm.`;
  let suggestedNextSpeed = speed;

  if (fc <= 0 || speed <= 0) {
    status = 'incomplete';
    tone = 'blue';
    title = 'Aguardando Dados de Zona 2';
    recommendation = `Informe velocidade e FC média (alvo ${zones.z2Min}-${zones.z2Max} bpm).`;
  } else if (fc > zones.z2Max) {
    status = 'above';
    tone = 'amber';
    suggestedNextSpeed = Math.max(5.0, Number((speed - 0.3).toFixed(1)));
    title = 'Acima da Zona 2 Karvonen';
    recommendation = `FC média (${Math.round(fc)} bpm) passou do teto (${zones.z2Max} bpm). Reduza para ${suggestedNextSpeed.toFixed(1).replace('.', ',')} km/h para preservar base mitocondrial.`;
  } else if (fc < zones.z2Min) {
    status = 'below';
    tone = 'blue';
    suggestedNextSpeed = Number((speed + 0.3).toFixed(1));
    title = 'Abaixo do Alvo Aeróbico';
    recommendation = `FC média (${Math.round(fc)} bpm) abaixo do piso (${zones.z2Min} bpm). Suba para ${suggestedNextSpeed.toFixed(1).replace('.', ',')} km/h na próxima rodagem.`;
  } else if (drift !== null && drift > 12) {
    status = 'drift';
    tone = 'amber';
    title = 'Deriva Cardíaca Elevada';
    recommendation = `FC dentro da Z2, mas deriva de +${drift} bpm (máx ${Math.round(fcPeak)} bpm). Consolide ${speed.toFixed(1).replace('.', ',')} km/h antes de acelerar.`;
  } else if (fc <= zones.z2Max - 4 && (drift === null || drift <= 10)) {
    status = 'progress';
    tone = 'emerald';
    suggestedNextSpeed = Number((speed + 0.2).toFixed(1));
    title = 'Eficiência Alta • Pronto para +0,2 km/h';
    recommendation = `EF ${ef.toFixed(2).replace('.', ',')} m/bpm limpa na Z2 (${zones.z2Min}-${zones.z2Max} bpm). Próxima sessão pode subir para ${suggestedNextSpeed.toFixed(1).replace('.', ',')} km/h.`;
  } else {
    status = 'optimal';
    tone = 'cyan';
    title = 'Zona 2 Mitocondrial Ideal';
    recommendation = `EF ${ef.toFixed(2).replace('.', ',')} m/bpm estável dentro de ${zones.z2Min}-${zones.z2Max} bpm. Zero interferência com a hipertrofia.`;
  }

  return {
    ef,
    drift,
    z2Min: zones.z2Min,
    z2Max: zones.z2Max,
    inZone: fc >= zones.z2Min && fc <= zones.z2Max,
    status,
    tone,
    title,
    recommendation,
    suggestedNextSpeed
  };
}

function computeRelativeStrengthIndex(currentSets, hypertrophySessions, fallbackLastSets) {
  const bestHistoryByMachine = {};
  const registerSets = (setsArr) => {
    (setsArr || []).forEach(s => {
      const key = String(s && s.machine || '').trim().toLowerCase();
      if (!key) return;
      const w = Number(s.weight) || 0;
      const r = Number(s.reps) || 0;
      if (w <= 0 || r <= 0) return;
      const rm = w * (1 + r / 30);
      if (!bestHistoryByMachine[key] || rm > bestHistoryByMachine[key]) {
        bestHistoryByMachine[key] = rm;
      }
    });
  };

  if (Array.isArray(hypertrophySessions) && hypertrophySessions.length > 0) {
    hypertrophySessions.forEach(sess => registerSets(sess && sess.sets));
  } else {
    registerSets(fallbackLastSets);
  }

  const currentBestByMachine = {};
  let peak1RM = 0;
  let peakMachine = '-';

  (currentSets || []).forEach(s => {
    const rawName = String(s && s.machine || '').trim();
    const key = rawName.toLowerCase();
    const w = Number(s && s.weight) || 0;
    const r = Number(s && s.reps) || 0;
    const rm = w * (1 + r / 30);
    if (rm > peak1RM) {
      peak1RM = rm;
      peakMachine = rawName || '-';
    }
    if (key && rm > 0 && (!currentBestByMachine[key] || rm > currentBestByMachine[key])) {
      currentBestByMachine[key] = rm;
    }
  });

  let currentSum1RM = 0;
  let baselineSum1RM = 0;
  let prCount = 0;
  const machineKeys = Object.keys(currentBestByMachine);

  machineKeys.forEach(key => {
    const curRM = currentBestByMachine[key];
    const histRM = bestHistoryByMachine[key] || curRM;
    currentSum1RM += curRM;
    baselineSum1RM += histRM;
    if (bestHistoryByMachine[key] && curRM > bestHistoryByMachine[key] + 0.05) {
      prCount++;
    }
  });

  const indexPct = baselineSum1RM > 0 ? (currentSum1RM / baselineSum1RM) * 100 : 0;
  const ratio = clampNumber(indexPct / 100, 0, 1);

  return {
    indexPct: Number(indexPct.toFixed(1)),
    ratio: Number(ratio.toFixed(3)),
    currentSum1RM: Number(currentSum1RM.toFixed(1)),
    baselineSum1RM: Number(baselineSum1RM.toFixed(1)),
    machinesCount: machineKeys.length,
    peak1RM: Number(peak1RM.toFixed(1)),
    peakMachine,
    prCount
  };
}

function computeMotorReadinessScore(input) {
  const data = input || {};
  const profile = sanitizeUserProfile(data.profile || getUserProfile());
  const zones = computeKarvonenZones(profile);

  // 1. Reserva Estrutural (0-25 pts) via Bio EWMA
  const bio = computeBioTelemetry(data.bioHistory, data.currentBio, profile);
  let structuralScore = 18;
  let structuralDetail = 'Aguardando leitura de impedância';
  if (bio.sampleCount > 0 && bio.musclePct > 0) {
    let pts = 14;
    if (bio.musclePct >= 29.5) pts += 5;
    else if (bio.musclePct >= 28.8) pts += 3;
    else if (bio.musclePct >= 28.0) pts += 1;
    else pts -= 3;

    if (bio.muscleKgTrendDelta >= 0.2) pts += 4;
    else if (bio.muscleKgTrendDelta >= -0.15) pts += 2;
    else if (bio.muscleKgTrendDelta <= -0.4) pts -= 4;

    if (bio.mfRatio !== null && bio.mfRatio >= 0.88) pts += 2;
    else if (bio.mfRatio !== null && bio.mfRatio >= 0.80) pts += 1;

    if (bio.visceral !== null && bio.visceral >= 12) pts -= 4;
    else if (bio.visceral !== null && bio.visceral <= 9) pts += 1;

    structuralScore = Math.round(clampNumber(pts, 4, 25));
    const trendSign = bio.muscleKgTrendDelta >= 0 ? '+' : '';
    structuralDetail = `EWMA ${bio.ewmaMuscleKg.toFixed(1).replace('.', ',')} kg (${trendSign}${bio.muscleKgTrendDelta.toFixed(2).replace('.', ',')} kg) • FFMI ${bio.ffmi.toFixed(1).replace('.', ',')}`;
  }

  // 2. Tonus Vagal (0-25 pts) via 4x4 HRR60
  const hiitList = Array.isArray(data.hiitSessions) ? data.hiitSessions : [];
  const lastHiit = hiitList.length > 0 ? hiitList[hiitList.length - 1] : data.currentHiit;
  let vagalScore = 18;
  let vagalDropBpm = null;
  let vagalVo2Max = null;
  let vagalDetail = 'Sem sessão 4x4 registrada';
  if (lastHiit && (Number.isFinite(Number(lastHiit.dropBpm)) || (Number.isFinite(Number(lastHiit.fcFinal)) && Number.isFinite(Number(lastHiit.hrr60))))) {
    const fcFinal = Number(lastHiit.fcFinal) || 0;
    const hrr60 = Number(lastHiit.hrr60) || 0;
    const drop = Number.isFinite(Number(lastHiit.dropBpm))
      ? Number(lastHiit.dropBpm)
      : (hrr60 < 60 ? hrr60 : Math.max(0, fcFinal - hrr60));
    vagalDropBpm = Math.round(drop);

    const vo2 = computeOperationalVO2(lastHiit.speedTiro || 0, fcFinal || 168, profile);
    vagalVo2Max = vo2.vo2MaxEst || null;

    if (vagalDropBpm >= 30) vagalScore = 25;
    else if (vagalDropBpm >= 25) vagalScore = 22 + Math.min(2, Math.floor((vagalDropBpm - 25) / 2));
    else if (vagalDropBpm >= 21) vagalScore = 19;
    else if (vagalDropBpm >= 18) vagalScore = 16;
    else if (vagalDropBpm >= 14) vagalScore = 11;
    else vagalScore = 7;

    const vo2Tag = vagalVo2Max ? ` • VO2 ~${vagalVo2Max.toFixed(1).replace('.', ',')}` : '';
    vagalDetail = `Queda HRR60: ${vagalDropBpm} bpm${vo2Tag}`;
  }

  // 3. Economia Mitocondrial (0-25 pts) via Zona 2 EF
  const z2List = Array.isArray(data.z2Sessions) ? data.z2Sessions : [];
  const lastZ2 = z2List.length > 0 ? z2List[z2List.length - 1] : data.currentZ2;
  let mitoScore = 18;
  let mitoEf = null;
  let mitoDetail = `Alvo Karvonen ${zones.z2Min}-${zones.z2Max} bpm`;
  if (lastZ2 && Number(lastZ2.speed) > 0 && Number(lastZ2.fc) > 0) {
    const z2Eval = computeZone2Efficiency(lastZ2.speed, lastZ2.fc, lastZ2.fcMax, profile);
    mitoEf = z2Eval.ef;
    if (z2Eval.status === 'progress') mitoScore = 25;
    else if (z2Eval.status === 'optimal') mitoScore = 23;
    else if (z2Eval.status === 'below') mitoScore = 20;
    else if (z2Eval.status === 'drift') mitoScore = 17;
    else if (z2Eval.status === 'above') mitoScore = 13;
    else mitoScore = 18;

    // Bonus/penalty if previous Z2 session exists
    if (z2List.length >= 2) {
      const prevZ2 = z2List[z2List.length - 2];
      if (prevZ2 && Number(prevZ2.speed) > 0 && Number(prevZ2.fc) > 0) {
        const prevEf = computeZone2Efficiency(prevZ2.speed, prevZ2.fc, prevZ2.fcMax, profile).ef;
        if (mitoEf > prevEf + 0.03) mitoScore = Math.min(25, mitoScore + 1);
        else if (mitoEf < prevEf - 0.06) mitoScore = Math.max(8, mitoScore - 2);
      }
    }

    const driftTag = z2Eval.drift !== null ? ` • Drift +${z2Eval.drift}` : '';
    mitoDetail = `EF ${z2Eval.ef.toFixed(2).replace('.', ',')} m/bpm${driftTag} (Z2 ${zones.z2Min}-${zones.z2Max})`;
  }

  // 4. Tracao Neuromuscular (0-25 pts) via Hipertrofia
  const hipList = Array.isArray(data.hypertrophySessions) ? data.hypertrophySessions : [];
  let neuroScore = 19;
  let neuroDetail = 'Aguardando sessões de hipertrofia';
  let stagnatedCount = 0;
  if (hipList.length > 0) {
    const stagnated = typeof detectMachineStagnation === 'function'
      ? detectMachineStagnation(hipList, 3)
      : [];
    stagnatedCount = stagnated.length;
    const latestHip = hipList[hipList.length - 1];
    let tonDeltaPct = 0;
    if (hipList.length >= 2) {
      const prevSlice = hipList.slice(Math.max(0, hipList.length - 4), hipList.length - 1);
      const prevAvg = prevSlice.reduce((a, s) => a + (Number(s.tonnage) || 0), 0) / prevSlice.length;
      if (prevAvg > 0) {
        tonDeltaPct = ((Number(latestHip.tonnage) - prevAvg) / prevAvg) * 100;
      }
    }
    let pts = 20;
    if (tonDeltaPct >= 2) pts += 4;
    else if (tonDeltaPct >= -2) pts += 2;
    else if (tonDeltaPct <= -10) pts -= 4;

    pts -= Math.min(8, stagnatedCount * 2);
    neuroScore = Math.round(clampNumber(pts, 6, 25));

    const stagText = stagnatedCount > 0 ? `${stagnatedCount} platô(s)` : 'zero platôs';
    const deltaSign = tonDeltaPct >= 0 ? '+' : '';
    neuroDetail = `Vol. ${deltaSign}${tonDeltaPct.toFixed(1).replace('.', ',')}% • ${stagText}`;
  }

  const totalScore = Math.round(clampNumber(structuralScore + vagalScore + mitoScore + neuroScore, 0, 100));

  let tier = 'verde';
  if (totalScore < 55) tier = 'protecao';
  else if (totalScore < 75) tier = 'amarelo';

  // Physiological safety override for acute sympathetic fatigue or structural drop
  if ((vagalDropBpm !== null && vagalDropBpm < 18) || structuralScore <= 11) {
    if (tier === 'verde') tier = 'amarelo';
  }

  const tierMeta = {
    verde: { label: 'Verde', statusLabel: 'NÍVEL VERDE', tone: 'emerald' },
    amarelo: { label: 'Amarelo', statusLabel: 'NÍVEL AMARELO', tone: 'amber' },
    protecao: { label: 'Proteção', statusLabel: 'PROTEÇÃO', tone: 'red' }
  }[tier];

  const systems = [
    { key: 'structural', name: 'Reserva Estrutural', short: 'Bio EWMA', icon: 'scale', score: structuralScore, max: 25, color: '#30D158', detail: structuralDetail },
    { key: 'vagal', name: 'Tônus Vagal', short: '4x4 HRR60', icon: 'heart-pulse', score: vagalScore, max: 25, color: '#00F5EA', detail: vagalDetail },
    { key: 'mitochondrial', name: 'Economia Mitocondrial', short: 'Zona 2 EF', icon: 'wind', score: mitoScore, max: 25, color: '#A4FF00', detail: mitoDetail },
    { key: 'neuromuscular', name: 'Tração Neuromuscular', short: 'Hipertrofia', icon: 'dumbbell', score: neuroScore, max: 25, color: '#FA114F', detail: neuroDetail }
  ];

  const bottleneck = systems.slice().sort((a, b) => a.score - b.score)[0];
  let recommendation = 'Todos os 4 sistemas em zona verde: prossiga com a sobrecarga progressiva planejada.';
  if (vagalDropBpm !== null && vagalDropBpm < 18) {
    recommendation = `Alerta vagal (HRR60 ${vagalDropBpm} bpm < 18): priorize sono, hidratação e mantenha cargas sem forçar falha hoje.`;
  } else if (tier !== 'verde') {
    const recMap = {
      structural: 'Reserva estrutural em atenção: garanta proteína adequada e avalie tendência EWMA antes de cortar calorias.',
      vagal: 'Recuperação vagal moderada: mantenha velocidade do 4x4 e evite empilhar sessões de alta intensidade seguidas.',
      mitochondrial: `Ajuste a Zona 2 para a faixa ${zones.z2Min}-${zones.z2Max} bpm para elevar eficiência sem fadigar a musculação.`,
      neuromuscular: 'Destrave máquinas em platô buscando +1 rep limpa ou consolidando técnica antes do salto de +5 kg.'
    };
    recommendation = recMap[bottleneck.key] || recommendation;
  }

  return {
    score: totalScore,
    tier,
    label: tierMeta.label,
    statusLabel: tierMeta.statusLabel,
    tone: tierMeta.tone,
    badgeText: `${tierMeta.label} • ${totalScore}`,
    recommendation,
    bottleneck: bottleneck.key,
    systems,
    bio,
    zones,
    vagalDropBpm,
    vagalVo2Max,
    mitoEf,
    stagnatedCount
  };
}

function computeDeloadSetTarget(weight, reps) {
  const w = Math.max(0, Math.round(Number(weight) || 0));
  const r = Math.max(1, Math.round(Number(reps) || 10));
  let nextW = w;
  if (w >= 15) {
    nextW = Math.max(5, Math.floor((w * 0.9) / 5) * 5);
    if (nextW === w) nextW = Math.max(5, w - 5);
  }
  const nextR = nextW < w ? Math.max(8, Math.min(r, 10)) : Math.max(6, r - 2);
  return { weight: nextW, reps: nextR };
}

function computeDeloadRecommendation(readiness) {
  if (!readiness || typeof readiness !== 'object') {
    return { active: false, tone: 'emerald', reason: '', shortLabel: '' };
  }
  const lowVagal = readiness.vagalDropBpm !== null && readiness.vagalDropBpm !== undefined && Number(readiness.vagalDropBpm) < 18;
  const active = Boolean(readiness.tier === 'protecao' || lowVagal || Number(readiness.score) < 68);
  if (!active) {
    return { active: false, tone: 'emerald', reason: '', shortLabel: '' };
  }
  const tone = readiness.tier === 'protecao' ? 'red' : 'amber';
  const reason = lowVagal
    ? `HRR60 em alerta (${readiness.vagalDropBpm} bpm < 18): deload -10% em placas de 5 kg preserva o SNC.`
    : `Motor em ${readiness.label} (${readiness.score}/100): deload opcional -10% em placas de 5 kg.`;
  return {
    active: true,
    tone,
    reason,
    shortLabel: 'Deload -10% (5 kg)'
  };
}

function detectZone2Surface(notes) {
  const s = String(notes || '').toLowerCase();
  if (/\b(rua|outdoor|asfalto|parque|estrada|externa|ar livre)\b/i.test(s)) {
    return 'rua';
  }
  return 'esteira';
}

function formatZone2NotesWithSurface(notes, surface) {
  const cleaned = String(notes || '')
    .replace(/^\s*\[(rua|esteira\s*1%)\]\s*/i, '')
    .trim();
  if (surface === 'rua') {
    if (!cleaned || /^zona 2 karvonen limpa/i.test(cleaned)) {
      return '[Rua] Corrida na rua';
    }
    return detectZone2Surface(cleaned) === 'rua' ? cleaned : `[Rua] ${cleaned}`;
  }
  if (!cleaned || /^corrida na rua$/i.test(cleaned)) {
    return 'Zona 2 Karvonen limpa';
  }
  return cleaned.replace(/\b(corrida na rua|na rua)\b/gi, 'Esteira 1%').trim();
}
