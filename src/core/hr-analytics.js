// @ts-check
// PulseLift 40 - Pure HR Telemetry, Weekly Rings, FRIEND 2022 VO2max & Morning Readiness Engine (Onda 9)

/**
 * Primary Source for VO2peak reference percentiles (Treadmill CPET, RER >= 1.0, mL/kg/min):
 * Kaminsky LA, Arena R, Myers J, Peterman JE, Bonikowske AR, Harber MP, Medina Inojosa JR, Lavie CJ, Squires RW.
 * "Updated Reference Standards for Cardiorespiratory Fitness Measured With Cardiopulmonary Exercise Testing:
 * Data From the Fitness Registry and the Importance of Exercise National Database (FRIEND)."
 * Mayo Clinic Proceedings. 2022;97(2):285-293. DOI: 10.1016/j.mayocp.2021.08.020 (PMID: 34809986).
 *
 * Percentiles columns: [P10, P30, P50, P70, P90].
 */
const FRIEND_2022_PERCENTILE_MARKS = [10, 30, 50, 70, 90];

const FRIEND_2022_TREADMILL_TABLE = {
  M: [
    { minAge: 20, maxAge: 29, label: '20–29', values: [28.6, 40.0, 46.5, 51.9, 58.6] },
    { minAge: 30, maxAge: 39, label: '30–39', values: [24.9, 33.5, 39.7, 46.4, 55.5] },
    { minAge: 40, maxAge: 49, label: '40–49', values: [22.1, 29.7, 35.3, 40.9, 50.8] },
    { minAge: 50, maxAge: 59, label: '50–59', values: [18.6, 24.5, 29.2, 34.3, 43.4] },
    { minAge: 60, maxAge: 69, label: '60–69', values: [15.8, 20.7, 24.6, 28.7, 37.1] },
    { minAge: 70, maxAge: 79, label: '70–79', values: [13.6, 17.3, 20.6, 23.8, 29.4] }
  ],
  F: [
    { minAge: 20, maxAge: 29, label: '20–29', values: [22.5, 30.8, 36.6, 41.8, 49.0] },
    { minAge: 30, maxAge: 39, label: '30–39', values: [18.6, 24.2, 28.3, 33.6, 42.1] },
    { minAge: 40, maxAge: 49, label: '40–49', values: [17.2, 21.8, 25.7, 30.0, 37.8] },
    { minAge: 50, maxAge: 59, label: '50–59', values: [16.5, 20.1, 22.9, 26.3, 32.4] },
    { minAge: 60, maxAge: 69, label: '60–69', values: [13.4, 17.0, 19.6, 22.4, 27.3] },
    { minAge: 70, maxAge: 79, label: '70–79', values: [12.3, 15.2, 17.2, 19.6, 22.8] }
  ]
};

/**
 * 9.2 Normalizes and sorts HR samples [{ ts, bpm }].
 * @param {Array<{ ts: number, bpm: number }>} samples
 * @returns {Array<{ ts: number, bpm: number }>}
 */
function normalizeHrSamples_(samples) {
  if (!Array.isArray(samples)) return [];
  return samples
    .filter(s => s && Number.isFinite(Number(s.ts)) && Number.isFinite(Number(s.bpm)) && Number(s.bpm) > 25 && Number(s.bpm) < 245)
    .map(s => ({ ts: Number(s.ts), bpm: Number(s.bpm) }))
    .sort((a, b) => a.ts - b.ts);
}

/**
 * 9.2 Computes time in HR zones and aggregate HR metrics from raw BLE samples.
 * Caps individual sample gap integration at 5s to avoid inflating zone durations during dropouts.
 * @param {Array<{ ts: number, bpm: number }>} samplesInput
 * @param {{ z2Min: number, z2Max: number, hiitMin: number }} zonesInput
 */
function computeHrZoneSummary(samplesInput, zonesInput) {
  const samples = normalizeHrSamples_(samplesInput);
  const zones = zonesInput || (typeof computeKarvonenZones === 'function'
    ? computeKarvonenZones(getUserProfile())
    : { z2Min: 134, z2Max: 147, hiitMin: 157 });

  if (samples.length === 0) {
    return {
      sampleCount: 0,
      durationSec: 0,
      avgHr: null,
      maxHr: null,
      minHr: null,
      timeBelowZ2Sec: 0,
      timeInZ2Sec: 0,
      timeTempoSec: 0,
      timeAbove85Sec: 0
    };
  }

  let sumBpm = 0;
  let maxHr = -Infinity;
  let minHr = Infinity;
  let belowZ2 = 0;
  let inZ2 = 0;
  let tempo = 0;
  let above85 = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumBpm += s.bpm;
    if (s.bpm > maxHr) maxHr = s.bpm;
    if (s.bpm < minHr) minHr = s.bpm;

    let dtSec = 1;
    if (i < samples.length - 1) {
      const rawDt = (samples[i + 1].ts - s.ts) / 1000;
      dtSec = rawDt > 0 ? Math.min(5, rawDt) : 0;
    } else if (samples.length > 1) {
      const prevDt = (s.ts - samples[i - 1].ts) / 1000;
      dtSec = prevDt > 0 ? Math.min(5, prevDt) : 0;
    }

    if (s.bpm >= zones.hiitMin) {
      above85 += dtSec;
    } else if (s.bpm > zones.z2Max) {
      tempo += dtSec;
    } else if (s.bpm >= zones.z2Min) {
      inZ2 += dtSec;
    } else {
      belowZ2 += dtSec;
    }
  }

  const spanSec = samples.length > 1
    ? Math.max(0, Math.round((samples[samples.length - 1].ts - samples[0].ts) / 1000))
    : 1;

  return {
    sampleCount: samples.length,
    durationSec: spanSec,
    avgHr: Math.round(sumBpm / samples.length),
    maxHr: Math.round(maxHr),
    minHr: Math.round(minHr),
    timeBelowZ2Sec: Math.round(belowZ2),
    timeInZ2Sec: Math.round(inZ2),
    timeTempoSec: Math.round(tempo),
    timeAbove85Sec: Math.round(above85)
  };
}

/**
 * 9.2 Computes 1st-half and 2nd-half average HR and cardiac drift (%).
 * @param {Array<{ ts: number, bpm: number }>} samplesInput
 */
function computeHalfSessionHr(samplesInput) {
  const samples = normalizeHrSamples_(samplesInput);
  if (samples.length < 2) {
    return { available: false, fcFirstHalf: null, fcSecondHalf: null, driftPct: null, driftLabel: 'Indisponível' };
  }
  const firstTs = samples[0].ts;
  const lastTs = samples[samples.length - 1].ts;
  /** @type {Array<{ ts: number, bpm: number }>} */
  let firstHalf = [];
  /** @type {Array<{ ts: number, bpm: number }>} */
  let secondHalf = [];

  if (lastTs > firstTs) {
    const midTs = firstTs + (lastTs - firstTs) / 2;
    firstHalf = samples.filter(s => s.ts <= midTs);
    secondHalf = samples.filter(s => s.ts > midTs);
  }
  if (firstHalf.length === 0 || secondHalf.length === 0) {
    const midIdx = Math.floor(samples.length / 2);
    firstHalf = samples.slice(0, midIdx);
    secondHalf = samples.slice(midIdx);
  }

  const fc1 = Math.round(firstHalf.reduce((acc, s) => acc + s.bpm, 0) / firstHalf.length);
  const fc2 = Math.round(secondHalf.reduce((acc, s) => acc + s.bpm, 0) / secondHalf.length);
  const drift = typeof computeCardiacDrift === 'function'
    ? computeCardiacDrift(fc1, fc2)
    : { available: fc1 > 0, driftPct: fc1 > 0 ? Number((((fc2 - fc1) / fc1) * 100).toFixed(2)) : null, label: '' };

  return {
    available: Boolean(drift.available),
    fcFirstHalf: fc1,
    fcSecondHalf: fc2,
    driftPct: drift.driftPct,
    driftLabel: drift.label || (drift.driftPct !== null ? `${drift.driftPct >= 0 ? '+' : ''}${drift.driftPct.toFixed(1).replace('.', ',')}%` : 'Indisponível')
  };
}

/**
 * 9.2 Computes peak HR for each marked interval segment.
 * `intervalMarks` is an ascending array of timestamps marking interval starts (or boundaries).
 * @param {Array<{ ts: number, bpm: number }>} samplesInput
 * @param {number[]} intervalMarks
 * @param {number | null} [endTs]
 * @returns {{ peaks: number[], serialized: string }}
 */
function computeIntervalPeaks(samplesInput, intervalMarks, endTs = null) {
  const samples = normalizeHrSamples_(samplesInput);
  const marks = Array.isArray(intervalMarks)
    ? intervalMarks.map(Number).filter(Number.isFinite).sort((a, b) => a - b)
    : [];
  if (samples.length === 0 || marks.length === 0) {
    return { peaks: [], serialized: '' };
  }

  const finalEnd = Number.isFinite(Number(endTs)) ? Number(endTs) : samples[samples.length - 1].ts;
  /** @type {number[]} */
  const peaks = [];
  for (let i = 0; i < marks.length; i++) {
    const segStart = marks[i];
    const segEnd = (i < marks.length - 1) ? marks[i + 1] : finalEnd;
    let peak = -Infinity;
    for (let j = 0; j < samples.length; j++) {
      const s = samples[j];
      if (s.ts >= segStart && s.ts <= segEnd && s.bpm > peak) {
        peak = s.bpm;
      }
    }
    if (peak > -Infinity) peaks.push(Math.round(peak));
  }
  return { peaks, serialized: peaks.join('|') };
}

/**
 * 9.2 Computes automatic HRR60 from BLE samples:
 * peak HR in the last 10s of effort [effortEndTs - 10000, effortEndTs]
 * minus HR at effortEndTs + 60000 (nearest sample within +/- 5000 ms).
 * @param {Array<{ ts: number, bpm: number }>} samplesInput
 * @param {number} effortEndTs
 */
function computeAutoHrr60(samplesInput, effortEndTs) {
  const samples = normalizeHrSamples_(samplesInput);
  const t0 = Number(effortEndTs);
  if (samples.length === 0 || !Number.isFinite(t0)) {
    return { available: false, peakEndBpm: null, hrAt60Bpm: null, dropBpm: null, fonte: 'ble', protocolo: 'ativo' };
  }

  const endWindowSamples = samples.filter(s => s.ts >= (t0 - 10000) && s.ts <= t0);
  if (endWindowSamples.length === 0) {
    return { available: false, peakEndBpm: null, hrAt60Bpm: null, dropBpm: null, fonte: 'ble', protocolo: 'ativo' };
  }
  const peakEndBpm = Math.round(Math.max(...endWindowSamples.map(s => s.bpm)));

  const targetTs = t0 + 60000;
  let nearest = null;
  let nearestDist = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const dist = Math.abs(samples[i].ts - targetTs);
    if (dist <= 5000 && dist < nearestDist) {
      nearest = samples[i];
      nearestDist = dist;
    }
  }
  if (!nearest) {
    return { available: false, peakEndBpm, hrAt60Bpm: null, dropBpm: null, fonte: 'ble', protocolo: 'ativo' };
  }

  const hrAt60Bpm = Math.round(nearest.bpm);
  const dropBpm = Math.max(0, peakEndBpm - hrAt60Bpm);
  return {
    available: true,
    peakEndBpm,
    hrAt60Bpm,
    dropBpm,
    fonte: 'ble',
    protocolo: 'ativo'
  };
}

/**
 * 9.2 Computes RMSSD (ms) and ln(RMSSD) from RR intervals (ms) with +/- 20% median artifact filter.
 * @param {number[]} rrMsList
 */
function computeRmssdFromRR(rrMsList) {
  if (!Array.isArray(rrMsList) || rrMsList.length === 0) {
    return { available: false, rmssd: null, lnRmssd: null, medianRrMs: null, validCount: 0, rejectedCount: 0 };
  }

  const physValid = rrMsList
    .map(Number)
    .filter(v => Number.isFinite(v) && v >= 300 && v <= 2000);
  const physRejected = rrMsList.length - physValid.length;

  if (physValid.length < 3) {
    return { available: false, rmssd: null, lnRmssd: null, medianRrMs: null, validCount: physValid.length, rejectedCount: physRejected };
  }

  const sorted = [...physValid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianRrMs = sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];

  const minAllowed = medianRrMs * 0.80;
  const maxAllowed = medianRrMs * 1.20;
  const clean = physValid.filter(v => v >= minAllowed && v <= maxAllowed);
  const rejectedCount = rrMsList.length - clean.length;

  if (clean.length < 3) {
    return { available: false, rmssd: null, lnRmssd: null, medianRrMs: Number(medianRrMs.toFixed(1)), validCount: clean.length, rejectedCount };
  }

  let sumSqDiff = 0;
  for (let i = 1; i < clean.length; i++) {
    const diff = clean[i] - clean[i - 1];
    sumSqDiff += diff * diff;
  }
  const rmssd = Math.sqrt(sumSqDiff / (clean.length - 1));
  const lnRmssd = rmssd > 0 ? Math.log(rmssd) : null;

  return {
    available: Number.isFinite(rmssd) && rmssd > 0,
    rmssd: Number(rmssd.toFixed(2)),
    lnRmssd: lnRmssd !== null ? Number(lnRmssd.toFixed(3)) : null,
    medianRrMs: Number(medianRrMs.toFixed(1)),
    validCount: clean.length,
    rejectedCount
  };
}

/**
 * 9.7 Looks up VO2peak percentile from FRIEND 2022 (Kaminsky et al., Mayo Clin Proc 2022).
 * @param {number} vo2Max
 * @param {number} age
 * @param {'M' | 'F' | string} [sexInput]
 */
function lookupFriend2022Vo2Percentile(vo2Max, age, sexInput) {
  const vo2 = Number(vo2Max);
  if (!Number.isFinite(vo2) || vo2 <= 0) {
    return { available: false, percentile: null, bandLabel: 'Sem dados', ageGroup: '', sex: 'M', medianRef: null, p90Ref: null, source: 'FRIEND 2022 (Kaminsky et al., Mayo Clin Proc 2022)' };
  }
  const sex = String(sexInput || 'M').trim().toUpperCase() === 'F' ? 'F' : 'M';
  const rows = FRIEND_2022_TREADMILL_TABLE[sex];
  const safeAge = Number.isFinite(Number(age)) ? Number(age) : 40;

  let row = rows[0];
  if (safeAge >= rows[rows.length - 1].minAge) {
    row = rows[rows.length - 1];
  } else {
    for (let i = 0; i < rows.length; i++) {
      if (safeAge >= rows[i].minAge && safeAge <= rows[i].maxAge) {
        row = rows[i];
        break;
      }
    }
  }

  const vals = row.values;
  const marks = FRIEND_2022_PERCENTILE_MARKS;
  let pct = 50;

  if (vo2 <= vals[0]) {
    const slope = (marks[1] - marks[0]) / Math.max(0.1, vals[1] - vals[0]);
    pct = marks[0] - (vals[0] - vo2) * slope;
  } else if (vo2 >= vals[vals.length - 1]) {
    const lastIdx = vals.length - 1;
    const slope = (marks[lastIdx] - marks[lastIdx - 1]) / Math.max(0.1, vals[lastIdx] - vals[lastIdx - 1]);
    pct = marks[lastIdx] + (vo2 - vals[lastIdx]) * slope;
  } else {
    for (let i = 0; i < vals.length - 1; i++) {
      if (vo2 >= vals[i] && vo2 <= vals[i + 1]) {
        const ratio = (vo2 - vals[i]) / Math.max(0.01, vals[i + 1] - vals[i]);
        pct = marks[i] + ratio * (marks[i + 1] - marks[i]);
        break;
      }
    }
  }

  const percentile = Math.max(1, Math.min(99, Math.round(pct)));
  let bandLabel = 'Abaixo da média';
  if (percentile >= 90) bandLabel = 'Superior (Top 10%)';
  else if (percentile >= 70) bandLabel = 'Excelente';
  else if (percentile >= 50) bandLabel = 'Acima da média';
  else if (percentile >= 30) bandLabel = 'Regular';

  return {
    available: true,
    percentile,
    bandLabel,
    ageGroup: row.label,
    sex,
    medianRef: vals[2],
    p90Ref: vals[4],
    source: 'FRIEND 2022 (Kaminsky et al., Mayo Clin Proc 2022)'
  };
}

/**
 * 9.6 Computes Weekly Activity Rings progress over trailing 7 days:
 * Default targets: 2x strength, 1x HIIT 4x4, >= 150 min Zone 2 (configurable via profile).
 * @param {{ hypertrophySessions?: any[], hiitSessions?: any[], z2Sessions?: any[] }} data
 * @param {any} [profileInput]
 * @param {string | Date} [anchorDateInput]
 */
function computeWeeklyRingsSummary(data, profileInput, anchorDateInput) {
  const profile = typeof sanitizeUserProfile === 'function'
    ? sanitizeUserProfile(profileInput || getUserProfile())
    : { weeklyForcaTarget: 2, weeklyHiitTarget: 1, weeklyZ2MinTarget: 150 };

  const forcaTarget = Math.max(1, Number(profile.weeklyForcaTarget) || 2);
  const hiitTarget = Math.max(0, Number(profile.weeklyHiitTarget ?? 1));
  const z2MinTarget = Math.max(0, Number(profile.weeklyZ2MinTarget ?? 150));

  const anchorDays = typeof parseISODateToUtcDays === 'function'
    ? (parseISODateToUtcDays(anchorDateInput || new Date()) || parseISODateToUtcDays(new Date()))
    : Math.floor(Date.now() / 86400000);

  const inTrailing7Days = (/** @type {string | Date | null | undefined} */ dateStr) => {
    const d = typeof parseISODateToUtcDays === 'function' ? parseISODateToUtcDays(dateStr) : null;
    if (d === null || anchorDays === null) return false;
    const diff = anchorDays - d;
    return diff >= 0 && diff <= 6;
  };

  const hipDates = new Set();
  (data && Array.isArray(data.hypertrophySessions) ? data.hypertrophySessions : []).forEach(s => {
    if (s && s.dateISO && inTrailing7Days(s.dateISO) && Array.isArray(s.sets) && s.sets.length > 0) {
      hipDates.add(s.dateISO);
    }
  });

  const hiitDates = new Set();
  (data && Array.isArray(data.hiitSessions) ? data.hiitSessions : []).forEach(s => {
    if (s && s.dateISO && inTrailing7Days(s.dateISO)) {
      hiitDates.add(s.dateISO);
    }
  });

  const zones = typeof computeKarvonenZones === 'function'
    ? computeKarvonenZones(profile)
    : { z2Min: 136, z2Max: 150, restingHr: 51, maxHr: 192 };

  let z2Minutes = 0;
  let z2RawMinutes = 0;
  let z2ThresholdMinutes = 0;
  let z2ThresholdCount = 0;
  let z2SessionsCount = 0;
  (data && Array.isArray(data.z2Sessions) ? data.z2Sessions : []).forEach(s => {
    if (!s || !s.dateISO || !inTrailing7Days(s.dateISO)) return;
    z2SessionsCount += 1;
    let rawMin = 0;
    const explicitMin = Number(s.timeMin);
    if (Number.isFinite(explicitMin) && explicitMin > 0) {
      rawMin = explicitMin;
    } else if (Number(s.dist) > 0 && Number(s.speed) > 0) {
      rawMin = (Number(s.dist) / Number(s.speed)) * 60;
    }
    z2RawMinutes += rawMin;
    const inZoneSec = (s.timeInZoneSec !== null && s.timeInZoneSec !== undefined && s.timeInZoneSec !== '')
      ? Number(s.timeInZoneSec)
      : NaN;
    const fcAvg = (s.fc !== null && s.fc !== undefined && s.fc !== '') ? Number(s.fc) : NaN;
    const isThresholdRun = Number.isFinite(fcAvg) && fcAvg > (zones.z2Max + 5);

    if (Number.isFinite(inZoneSec) && inZoneSec >= 0) {
      const effMin = inZoneSec / 60;
      z2Minutes += effMin;
      if (isThresholdRun) {
        z2ThresholdCount += 1;
        z2ThresholdMinutes += Math.max(0, rawMin - effMin);
      }
    } else if (isThresholdRun) {
      z2ThresholdCount += 1;
      z2ThresholdMinutes += rawMin;
    } else {
      z2Minutes += rawMin;
    }
  });

  const forcaCount = hipDates.size;
  const hiitCount = hiitDates.size;
  const z2MinRounded = Math.round(z2Minutes);
  const z2RawMinRounded = Math.round(z2RawMinutes);
  const z2ThresholdMinRounded = Math.round(z2ThresholdMinutes);

  const ratioFor = (/** @type {number} */ val, /** @type {number} */ target) => target <= 0 ? 1 : Math.min(1.5, val / target);
  const pctFor = (/** @type {number} */ val, /** @type {number} */ target) => target <= 0 ? 100 : Math.min(100, Math.round((val / target) * 100));

  const rings = [
    {
      key: 'forca',
      label: 'Força',
      value: forcaCount,
      target: forcaTarget,
      unit: 'x',
      pct: pctFor(forcaCount, forcaTarget),
      ratio: ratioFor(forcaCount, forcaTarget),
      completed: forcaCount >= forcaTarget,
      color: '#FA114F'
    },
    {
      key: 'hiit',
      label: '4x4 HIIT',
      value: hiitCount,
      target: hiitTarget,
      unit: 'x',
      pct: pctFor(hiitCount, hiitTarget),
      ratio: ratioFor(hiitCount, hiitTarget),
      completed: hiitCount >= hiitTarget,
      color: '#A4FF00'
    },
    {
      key: 'z2',
      label: 'Zona 2',
      value: z2MinRounded,
      target: z2MinTarget,
      unit: 'min',
      pct: pctFor(z2MinRounded, z2MinTarget),
      ratio: ratioFor(z2MinRounded, z2MinTarget),
      completed: z2MinRounded >= z2MinTarget,
      color: '#00F5EA'
    }
  ];

  const closedCount = rings.filter(r => r.completed).length;
  return {
    forcaCount,
    forcaTarget,
    hiitCount,
    hiitTarget,
    z2Minutes: z2MinRounded,
    z2RawMinutes: z2RawMinRounded,
    z2ThresholdMinutes: z2ThresholdMinRounded,
    z2ThresholdCount,
    z2SessionsCount,
    z2MinTarget,
    closedCount,
    rings
  };
}

/**
 * 9.8 Optional Morning Readiness (Prontidao):
 * Compares today's ln(RMSSD) against 7-day rolling baseline (mean +/- 0.5 SD)
 * combined with subjective sleep, soreness and energy markers.
 * Purely informative status (no injury prediction claims).
 * @param {Array<{ dateISO?: string, rmssd?: number | null, restingHr?: number | null, sleepHours?: number | null, sleepQuality?: number | null, soreness?: number | null, energy?: number | null }>} readinessHistory
 * @param {{ dateISO?: string, rmssd?: number | null, restingHr?: number | null, sleepHours?: number | null, sleepQuality?: number | null, soreness?: number | null, energy?: number | null } | null} [todayReading]
 * @param {string | Date | null} [anchorDateInput]
 */
function computeMorningReadinessStatus(readinessHistory, todayReading = null, anchorDateInput = null) {
  const hist = Array.isArray(readinessHistory) ? readinessHistory : [];
  const today = todayReading && typeof todayReading === 'object' ? todayReading : null;
  const anchorStr = (today && today.dateISO) || (typeof anchorDateInput === 'string' ? anchorDateInput : null);
  const anchorDays = typeof parseISODateToUtcDays === 'function'
    ? (parseISODateToUtcDays(anchorStr || new Date()) || parseISODateToUtcDays(new Date()))
    : Math.floor(Date.now() / 86400000);

  const baselineLnValues = [];
  const rhrBaselineValues = [];
  for (let i = 0; i < hist.length; i++) {
    const rec = hist[i];
    if (!rec) continue;
    if (today && today.dateISO && rec.dateISO === today.dateISO) continue;
    const d = typeof parseISODateToUtcDays === 'function' ? parseISODateToUtcDays(rec.dateISO) : null;
    const diff = (d !== null && anchorDays !== null) ? (anchorDays - d) : null;

    const rmssd = Number(rec.rmssd);
    if (Number.isFinite(rmssd) && rmssd > 0 && diff !== null && diff >= 1 && diff <= 7) {
      baselineLnValues.push(Math.log(rmssd));
    }
    const rhr = Number(rec.restingHr);
    if (Number.isFinite(rhr) && rhr >= 30 && rhr <= 120 && (diff === null || (diff >= 1 && diff <= 60))) {
      rhrBaselineValues.push(rhr);
    }
  }

  /** @type {number | null} */
  let baselineMean = null;
  /** @type {number | null} */
  let baselineSd = null;
  /** @type {number | null} */
  let swcLow = null;
  /** @type {number | null} */
  let swcHigh = null;
  if (baselineLnValues.length >= 3) {
    const meanVal = baselineLnValues.reduce((a, b) => a + b, 0) / baselineLnValues.length;
    baselineMean = meanVal;
    const variance = baselineLnValues.reduce((a, v) => a + Math.pow(v - meanVal, 2), 0) / baselineLnValues.length;
    baselineSd = Math.sqrt(variance);
    const halfSd = Math.max(0.05, 0.5 * baselineSd);
    swcLow = meanVal - halfSd;
    swcHigh = meanVal + halfSd;
  }

  const rhrBaselineMean = rhrBaselineValues.length >= 2
    ? Number((rhrBaselineValues.reduce((a, b) => a + b, 0) / rhrBaselineValues.length).toFixed(1))
    : null;

  const latest = today || (hist.length > 0 ? hist[hist.length - 1] : null);
  if (!latest) {
    return {
      status: 'sem_dados',
      label: 'Sem leitura matinal',
      tone: 'neutral',
      todayLnRmssd: null,
      baselineMean: null,
      baselineSd: null,
      swcLow: null,
      swcHigh: null,
      baselineCount: baselineLnValues.length,
      todayRestingHr: null,
      rhrBaselineMean,
      rhrDeltaBpm: null,
      rhrBaselineCount: rhrBaselineValues.length,
      sleepHours: null,
      summary: 'Opcional: registre 1 min de RMSSD ou sono/FC repouso para acompanhar sua prontidão matinal.'
    };
  }

  const rmssdToday = Number(latest.rmssd);
  const todayLnRmssd = (Number.isFinite(rmssdToday) && rmssdToday > 0) ? Math.log(rmssdToday) : null;
  const rhrTodayRaw = Number(latest.restingHr);
  const todayRestingHr = (Number.isFinite(rhrTodayRaw) && rhrTodayRaw >= 30 && rhrTodayRaw <= 120) ? Math.round(rhrTodayRaw) : null;
  const rhrDeltaBpm = (todayRestingHr !== null && rhrBaselineMean !== null)
    ? Number((todayRestingHr - rhrBaselineMean).toFixed(1))
    : null;
  const sleepHours = Number(latest.sleepHours);
  const hasSleep = Number.isFinite(sleepHours) && sleepHours > 0;
  const sleepQuality = Number(latest.sleepQuality);
  const soreness = Number(latest.soreness);
  const energy = Number(latest.energy);
  const hasEnergy = Number.isFinite(energy) && energy > 0;

  let flags = 0;
  const notes = [];

  if (todayLnRmssd !== null && swcLow !== null && swcHigh !== null && baselineMean !== null) {
    if (todayLnRmssd < swcLow) {
      flags += 2;
      notes.push(`ln(RMSSD) ${todayLnRmssd.toFixed(2)} abaixo da faixa 7d (${swcLow.toFixed(2)}–${swcHigh.toFixed(2)})`);
    } else if (todayLnRmssd >= swcLow && todayLnRmssd <= swcHigh) {
      notes.push(`ln(RMSSD) ${todayLnRmssd.toFixed(2)} estável na baseline 7d`);
    } else {
      notes.push(`ln(RMSSD) ${todayLnRmssd.toFixed(2)} acima da baseline 7d`);
    }
  } else if (todayLnRmssd !== null) {
    notes.push(`ln(RMSSD) ${todayLnRmssd.toFixed(2)} (calibrando baseline 7d: ${baselineLnValues.length}/3 dias)`);
  }

  if (todayRestingHr !== null) {
    if (rhrDeltaBpm !== null && rhrDeltaBpm >= 5) {
      flags += 2;
      notes.push(`FC repouso elevada (${todayRestingHr} bpm; +${rhrDeltaBpm.toFixed(1).replace('.', ',')} vs. média)`);
    } else if (rhrDeltaBpm !== null && rhrDeltaBpm >= 3) {
      flags += 1;
      notes.push(`FC repouso +${rhrDeltaBpm.toFixed(1).replace('.', ',')} bpm acima da média (${todayRestingHr} bpm)`);
    } else if (rhrBaselineMean !== null) {
      notes.push(`FC repouso ${todayRestingHr} bpm (média ${rhrBaselineMean.toFixed(0)})`);
    } else {
      notes.push(`FC repouso ${todayRestingHr} bpm`);
    }
  }

  if (hasSleep && sleepHours < 6.5) {
    flags += 1;
    notes.push(`sono curto (${sleepHours.toFixed(1).replace('.', ',')}h)`);
  }
  if (Number.isFinite(sleepQuality) && sleepQuality > 0 && sleepQuality <= 2) {
    flags += 1;
    notes.push(`qualidade de sono baixa (${sleepQuality}/5)`);
  }
  if (Number.isFinite(soreness) && soreness >= 4) {
    flags += 1;
    notes.push(`dor muscular elevada (${soreness}/5)`);
  }
  if (hasEnergy && energy <= 2) {
    flags += 1;
    notes.push(`energia reduzida (${energy}/5)`);
  }

  let status = 'verde';
  let label = 'Prontidão Verde';
  let tone = 'emerald';
  if (todayLnRmssd === null && todayRestingHr === null && !hasSleep && !hasEnergy) {
    status = 'sem_dados';
    label = 'Sem leitura matinal';
    tone = 'neutral';
  } else if (flags >= 3) {
    status = 'atencao';
    label = 'Atenção • Moderar Dia';
    tone = 'red';
  } else if (flags >= 1) {
    status = 'amarelo';
    label = 'Prontidão Moderada';
    tone = 'amber';
  }

  return {
    status,
    label,
    tone,
    todayLnRmssd: todayLnRmssd !== null ? Number(todayLnRmssd.toFixed(3)) : null,
    baselineMean: baselineMean !== null ? Number(baselineMean.toFixed(3)) : null,
    baselineSd: baselineSd !== null ? Number(baselineSd.toFixed(3)) : null,
    swcLow: swcLow !== null ? Number(swcLow.toFixed(3)) : null,
    swcHigh: swcHigh !== null ? Number(swcHigh.toFixed(3)) : null,
    baselineCount: baselineLnValues.length,
    todayRestingHr,
    rhrBaselineMean,
    rhrDeltaBpm,
    rhrBaselineCount: rhrBaselineValues.length,
    sleepHours: hasSleep ? Number(sleepHours.toFixed(1)) : null,
    summary: notes.length > 0 ? notes.join(' • ') : 'Sinais matinais dentro do padrão habitual.'
  };
}
