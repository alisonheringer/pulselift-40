// @ts-check
// PulseLift 40 - Synapse Physiology Engine (Motor Evolutivo 2.1 - Ciencia Correta)

/** @typedef {{ heightCm: number, birthYear: number, restingHr: number, maxHr: number, restingHrConfigured?: boolean, sex?: 'M' | 'F', weeklyForcaTarget?: number, weeklyHiitTarget?: number, weeklyZ2MinTarget?: number }} UserProfile */
/** @typedef {{ heightCm: number, birthYear: number, age: number, restingHr: number, restingHrConfigured: boolean, maxHr: number, hrr: number, z2Min: number, z2Max: number, z2Target: number, hiitMin: number, hiitMax: number, hiitCeiling90: number }} KarvonenZones */

const DEFAULT_USER_PROFILE = {
  heightCm: 177,
  birthYear: 1986,
  restingHr: 58,
  maxHr: 185,
  restingHrConfigured: false,
  sex: 'M',
  weeklyForcaTarget: 2,
  weeklyHiitTarget: 1,
  weeklyZ2MinTarget: 150
};
const HRR60_ACTIVE_ALERT_BPM = 12; // Cole et al., NEJM 1999 (active recovery <= 12 bpm)
const HRR60_PASSIVE_ALERT_BPM = 18;
const READINESS_HALF_LIFE_DAYS = 14;

/** @param {string} name @returns {string} */
function normalizeCatalogLookupKey_(name) {
  return String(name || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}

/**
 * 6.8 Explicit muscle/biomechanical axis classification (overrides -> EXPLICIT_MACHINE_AXIS_MAP).
 * @param {string} machineName
 * @param {Record<string, string>} [overridesInput]
 * @returns {string | null}
 */
function classifyMachineAxis(machineName, overridesInput) {
  const trimmedKey = String(machineName || '').trim().toLowerCase();
  if (!trimmedKey) return null;
  const overrides = overridesInput
    || (typeof appState !== 'undefined' && appState && appState.machineAxisOverrides ? appState.machineAxisOverrides : null);
  if (overrides) {
    const custom = overrides[trimmedKey];
    if (custom && CATALOG_AXIS_OPTIONS.some(a => a.key === custom)) return custom;
  }
  const normKey = normalizeCatalogLookupKey_(machineName);
  if (!normKey) return null;
  return Object.prototype.hasOwnProperty.call(EXPLICIT_MACHINE_AXIS_MAP, normKey)
    ? EXPLICIT_MACHINE_AXIS_MAP[normKey]
    : null;
}

/** @param {number} val @param {number} min @param {number} max @returns {number} */
function clampNumber(val, min, max) {
  const num = Number(val);
  if (Number.isNaN(num)) return min;
  return Math.max(min, Math.min(max, num));
}

/**
 * Parses YYYY-MM-DD (or Date) into integer UTC epoch days with strict calendar validation.
 * @param {string | Date | null | undefined} input
 * @returns {number | null}
 */
function parseISODateToUtcDays(input) {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return Math.floor(Date.UTC(input.getFullYear(), input.getMonth(), input.getDate()) / 86400000);
  }
  const m = String(input || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== (mo - 1) || dt.getUTCDate() !== d) return null;
  return Math.floor(dt.getTime() / 86400000);
}

/** @param {string | Date | null | undefined} fromDate @param {string | Date | null | undefined} toDate @returns {number | null} */
function computeDaysBetweenISO(fromDate, toDate) {
  const a = parseISODateToUtcDays(fromDate);
  const b = parseISODateToUtcDays(toDate);
  return (a === null || b === null) ? null : (b - a);
}

/** @param {Partial<UserProfile> | null | undefined} raw @returns {UserProfile} */
function sanitizeUserProfile(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const currentYear = new Date().getFullYear();
  const parsedHeight = parseFloat(String(src.heightCm ?? ''));
  const heightCm = Number.isFinite(parsedHeight) ? Math.round(clampNumber(parsedHeight, 120, 230)) : DEFAULT_USER_PROFILE.heightCm;
  const parsedBirthYear = parseInt(String(src.birthYear ?? ''), 10);
  const birthYear = Number.isFinite(parsedBirthYear) ? Math.round(clampNumber(parsedBirthYear, 1920, currentYear - 14)) : DEFAULT_USER_PROFILE.birthYear;

  const hasExplicitResting = src.restingHr !== undefined && src.restingHr !== null
    && String(src.restingHr).trim() !== '' && Number.isFinite(parseInt(String(src.restingHr), 10));
  const parsedResting = hasExplicitResting ? parseInt(String(src.restingHr), 10) : NaN;
  const restingHr = Number.isFinite(parsedResting) ? Math.round(clampNumber(parsedResting, 35, 110)) : DEFAULT_USER_PROFILE.restingHr;
  const restingHrConfigured = hasExplicitResting && src.restingHrConfigured !== false;

  const parsedMax = parseInt(String(src.maxHr ?? ''), 10);
  const minAllowedMax = restingHr + 40;
  const maxHr = Number.isFinite(parsedMax) ? Math.round(clampNumber(parsedMax, minAllowedMax, 220)) : Math.max(minAllowedMax, DEFAULT_USER_PROFILE.maxHr);

  const sex = String(src.sex || DEFAULT_USER_PROFILE.sex).trim().toUpperCase() === 'F' ? 'F' : 'M';
  const parsedForca = parseInt(String(src.weeklyForcaTarget ?? ''), 10);
  const weeklyForcaTarget = Number.isFinite(parsedForca) ? Math.round(clampNumber(parsedForca, 1, 7)) : DEFAULT_USER_PROFILE.weeklyForcaTarget;
  const parsedHiit = parseInt(String(src.weeklyHiitTarget ?? ''), 10);
  const weeklyHiitTarget = Number.isFinite(parsedHiit) ? Math.round(clampNumber(parsedHiit, 0, 7)) : DEFAULT_USER_PROFILE.weeklyHiitTarget;
  const parsedZ2Min = parseInt(String(src.weeklyZ2MinTarget ?? ''), 10);
  const weeklyZ2MinTarget = Number.isFinite(parsedZ2Min) ? Math.round(clampNumber(parsedZ2Min, 0, 600)) : DEFAULT_USER_PROFILE.weeklyZ2MinTarget;

  return { heightCm, birthYear, restingHr, maxHr, restingHrConfigured, sex, weeklyForcaTarget, weeklyHiitTarget, weeklyZ2MinTarget };
}

/** @returns {UserProfile} */
function getUserProfile() {
  if (typeof appState !== 'undefined' && appState && appState.userProfile) {
    return sanitizeUserProfile(appState.userProfile);
  }
  return { ...DEFAULT_USER_PROFILE };
}

/** @param {number | string} birthYear @param {number} [refYear] @returns {number} */
function computeAgeFromBirthYear(birthYear, refYear = new Date().getFullYear()) {
  const y = parseInt(String(birthYear), 10);
  return Number.isFinite(y) ? Math.max(14, Math.min(105, refYear - y)) : Math.max(14, refYear - DEFAULT_USER_PROFILE.birthYear);
}

/** @param {number} age @returns {number} */
function computeTanakaMaxHr(age) {
  return Math.round(208 - 0.7 * clampNumber(age, 14, 100));
}

/** @param {Partial<UserProfile> | null} [profileInput] @returns {KarvonenZones} */
function computeKarvonenZones(profileInput) {
  const p = sanitizeUserProfile(profileInput || getUserProfile());
  const hrr = Math.max(40, p.maxHr - p.restingHr);
  const z2Min = Math.round(p.restingHr + 0.60 * hrr);
  const z2Max = Math.round(p.restingHr + 0.70 * hrr);
  return {
    heightCm: p.heightCm,
    birthYear: p.birthYear,
    age: computeAgeFromBirthYear(p.birthYear),
    restingHr: p.restingHr,
    restingHrConfigured: Boolean(p.restingHrConfigured),
    maxHr: p.maxHr,
    hrr,
    z2Min,
    z2Max,
    z2Target: Math.round((z2Min + z2Max) / 2),
    hiitMin: Math.round(p.maxHr * 0.85),
    hiitMax: Math.round(p.maxHr * 0.95),
    hiitCeiling90: Math.round(p.maxHr * 0.90)
  };
}

/**
 * 6.1 Single canonical Epley 1RM estimator with Reps In Reserve (RIR).
 * @param {number} w @param {number} r @param {number} [rir=0] @returns {number}
 */
function estimate1RM(w, r, rir = 0) {
  const weight = Number(w);
  const reps = Number(r);
  const rirVal = Number.isFinite(Number(rir)) ? Math.max(0, Number(rir)) : 0;
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps <= 0) return 0;
  return weight * (1 + (reps + rirVal) / 30);
}

/**
 * 6.2 Continuous progression by e1RM equivalence (strict 5 kg plate increments).
 * @param {number} w @param {number} r @param {{ rir?: number, targetReps?: number, targetRir?: number }} [opts]
 * @returns {{ weight: number, reps: number, badge: string }}
 */
function computeProgressionStep(w, r, opts) {
  const cfg = (opts && typeof opts === 'object') ? opts : {};
  const weight = Math.max(0, Math.round(Number(w) || 0));
  const reps = Math.max(0, Math.round(Number(r) || 0));
  const targetReps = (cfg.targetReps !== undefined && Number.isFinite(Number(cfg.targetReps))) ? Math.max(1, Math.round(Number(cfg.targetReps))) : 8;
  const targetRir = (cfg.targetRir !== undefined && Number.isFinite(Number(cfg.targetRir))) ? Math.max(0, Number(cfg.targetRir)) : 2;
  const rir = (cfg.rir !== undefined && Number.isFinite(Number(cfg.rir))) ? Math.max(0, Number(cfg.rir)) : 0;

  const nextWeight = weight + 5;
  if (weight > 0 && reps > 0 && estimate1RM(weight, reps, rir) >= estimate1RM(nextWeight, targetReps, targetRir) - 1e-9) {
    return { weight: nextWeight, reps: targetReps, badge: '+5 kg' };
  }
  return { weight, reps: reps + 1, badge: '+1 rep' };
}

/** @param {number} weightKg @param {{ rir?: number, targetReps?: number, targetRir?: number }} [opts] @returns {number} */
function getDoubleProgressionRepTarget(weightKg, opts) {
  const cfg = (opts && typeof opts === 'object') ? opts : {};
  const w = Math.max(5, Math.round(Number(weightKg) || 0));
  const targetReps = (cfg.targetReps !== undefined && Number.isFinite(Number(cfg.targetReps))) ? Math.max(1, Math.round(Number(cfg.targetReps))) : 8;
  const targetRir = (cfg.targetRir !== undefined && Number.isFinite(Number(cfg.targetRir))) ? Math.max(0, Number(cfg.targetRir)) : 2;
  const rir = (cfg.rir !== undefined && Number.isFinite(Number(cfg.rir))) ? Math.max(0, Number(cfg.rir)) : 0;
  const reqE1RM = estimate1RM(w + 5, targetReps, targetRir);
  return Math.max(targetReps, Math.ceil(30 * (reqE1RM / w - 1) - rir - 1e-9));
}

/** @param {Array<number | string | null | undefined>} values @param {number} [alpha=0.25] @returns {Array<number | null>} */
function computeEWMA(values, alpha = 0.25) {
  if (!Array.isArray(values) || values.length === 0) return [];
  const a = clampNumber(alpha, 0.05, 0.95);
  const out = [];
  /** @type {number | null} */
  let prev = null;
  for (let i = 0; i < values.length; i++) {
    const raw = values[i];
    const num = (raw === null || raw === undefined || raw === '') ? NaN : Number(raw);
    if (!Number.isFinite(num)) {
      out.push(prev !== null ? Number(prev.toFixed(2)) : null);
      continue;
    }
    prev = prev === null ? num : (a * num + (1 - a) * prev);
    out.push(Number(prev.toFixed(2)));
  }
  return out;
}

/**
 * 6.10 Time-aware EWMA for irregular sampling: alpha = 1 - exp(-deltaDays / tauDays).
 * @param {Array<{ date?: string, dateISO?: string, value: number | null | undefined }>} samples
 * @param {number} [tauDays=7]
 * @returns {Array<{ date: string, value: number, ewma: number }>}
 */
function computeTimeAwareEWMA(samples, tauDays = 7) {
  if (!Array.isArray(samples) || samples.length === 0) return [];
  const tau = Math.max(0.5, Number(tauDays) || 7);
  /** @type {Array<{ date: string, day: number, value: number }>} */
  const clean = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!s) continue;
    const dateStr = String(s.date || s.dateISO || '').trim();
    const day = parseISODateToUtcDays(dateStr);
    const val = (s.value === null || s.value === undefined) ? NaN : Number(s.value);
    if (day !== null && Number.isFinite(val)) clean.push({ date: dateStr.slice(0, 10), day, value: val });
  }
  if (clean.length === 0) return [];
  clean.sort((a, b) => a.day - b.day);

  const out = [];
  let prevEwma = clean[0].value;
  let prevDay = clean[0].day;
  out.push({ date: clean[0].date, value: clean[0].value, ewma: Number(prevEwma.toFixed(4)) });
  for (let i = 1; i < clean.length; i++) {
    const dt = Math.max(0, clean[i].day - prevDay);
    const alpha = dt > 0 ? (1 - Math.exp(-dt / tau)) : (1 - Math.exp(-0.5 / tau));
    prevEwma = alpha * clean[i].value + (1 - alpha) * prevEwma;
    if (dt > 0) prevDay = clean[i].day;
    out.push({ date: clean[i].date, value: clean[i].value, ewma: Number(prevEwma.toFixed(4)) });
  }
  return out;
}

/**
 * 6.10 Theil-Sen median slope in units/week over the trailing window (default 56 days = 8 weeks).
 * @param {Array<{ date?: string, dateISO?: string, value: number | null | undefined }>} samples
 * @param {number} [windowDays=56]
 * @param {string | Date | null} [referenceDate]
 */
function computeTheilSenSlope(samples, windowDays = 56, referenceDate = null) {
  const win = Math.max(7, Number(windowDays) || 56);
  if (!Array.isArray(samples) || samples.length < 2) {
    return { slopePerWeek: null, sampleCount: Array.isArray(samples) ? samples.length : 0, windowDays: win };
  }
  /** @type {Array<{ day: number, value: number }>} */
  const valid = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!s) continue;
    const day = parseISODateToUtcDays(s.date || s.dateISO);
    const val = (s.value === null || s.value === undefined) ? NaN : Number(s.value);
    if (day !== null && Number.isFinite(val)) valid.push({ day, value: val });
  }
  if (valid.length < 2) return { slopePerWeek: null, sampleCount: valid.length, windowDays: win };
  valid.sort((a, b) => a.day - b.day);

  const explicitRef = referenceDate ? parseISODateToUtcDays(referenceDate) : null;
  const refDay = explicitRef !== null ? explicitRef : valid[valid.length - 1].day;
  const windowed = valid.filter(p => p.day >= refDay - win && p.day <= refDay);
  if (windowed.length < 2) return { slopePerWeek: null, sampleCount: windowed.length, windowDays: win };

  /** @type {number[]} */
  const slopes = [];
  for (let i = 0; i < windowed.length; i++) {
    for (let j = i + 1; j < windowed.length; j++) {
      const dt = windowed[j].day - windowed[i].day;
      if (dt > 0) slopes.push(((windowed[j].value - windowed[i].value) / dt) * 7);
    }
  }
  if (slopes.length === 0) return { slopePerWeek: null, sampleCount: windowed.length, windowDays: win };
  slopes.sort((a, b) => a - b);
  const mid = Math.floor(slopes.length / 2);
  const median = (slopes.length % 2 === 1) ? slopes[mid] : (slopes[mid - 1] + slopes[mid]) / 2;
  return { slopePerWeek: Number(median.toFixed(3)), sampleCount: windowed.length, windowDays: win };
}

/** @param {number | string} weightKg @param {number | string} fatPct @param {number | string} [heightCm] */
function computeFFMI(weightKg, fatPct, heightCm) {
  const w = parseFloat(String(weightKg));
  const f = parseFloat(String(fatPct));
  const hCm = parseFloat(String(heightCm || '')) || DEFAULT_USER_PROFILE.heightCm;
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(f) || f < 0 || f >= 80 || hCm < 120) {
    return { leanMassKg: 0, ffmi: 0, normalizedFfmi: 0 };
  }
  const hM = hCm / 100;
  const leanMassKg = w * (1 - f / 100);
  const ffmi = leanMassKg / (hM * hM);
  return {
    leanMassKg: Number(leanMassKg.toFixed(2)),
    ffmi: Number(ffmi.toFixed(1)),
    normalizedFfmi: Number((ffmi + 6.1 * (1.8 - hM)).toFixed(1))
  };
}

/** @param {number | string} musclePct @param {number | string} fatPct @returns {number | null} */
function computeMuscleToFatRatio(musclePct, fatPct) {
  const m = parseFloat(String(musclePct));
  const f = parseFloat(String(fatPct));
  return (!Number.isFinite(m) || !Number.isFinite(f) || m <= 0 || f <= 0) ? null : Number((m / f).toFixed(2));
}

/** @param {Array<any>} bioHistory @param {any} currentBio @param {Partial<UserProfile> | null} [profileInput] */
function computeBioTelemetry(bioHistory, currentBio, profileInput) {
  const profile = sanitizeUserProfile(profileInput || getUserProfile());
  const validHist = (Array.isArray(bioHistory) ? bioHistory : []).filter(b => b && Number.isFinite(Number(b.weight)) && Number(b.weight) > 0);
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
    const isSameAsLast = last && Math.abs(last.weight - curW) < 0.05
      && (curMus === null || last.muscle === null || Math.abs(last.muscle - curMus) < 0.05)
      && (curFat === null || last.fat === null || Math.abs(last.fat - curFat) < 0.05);
    if (!isSameAsLast) {
      series.push({ date: (currentBio && currentBio.date) || '', weight: curW, fat: curFat, muscle: curMus, visceral: curVisc });
    }
  }

  const weights = series.map(s => s.weight);
  const muscleKgs = series.map(s => (s.muscle !== null ? Number((s.weight * (s.muscle / 100)).toFixed(2)) : null));
  const weightEwmaSeries = computeEWMA(weights, 0.25);
  const muscleKgEwmaSeries = computeEWMA(muscleKgs, 0.25);

  const datedWeight = series.filter(s => Boolean(s.date)).map(s => ({ date: s.date, value: s.weight }));
  const datedMuscle = series.filter(s => Boolean(s.date) && s.muscle !== null).map(s => ({ date: s.date, value: Number((s.weight * (s.muscle / 100)).toFixed(2)) }));
  const ewma7W = computeTimeAwareEWMA(datedWeight, 7);
  const ewma28W = computeTimeAwareEWMA(datedWeight, 28);
  const ewma7M = computeTimeAwareEWMA(datedMuscle, 7);
  const ewma28M = computeTimeAwareEWMA(datedMuscle, 28);
  const weightTS = computeTheilSenSlope(datedWeight, 56);
  const muscleTS = computeTheilSenSlope(datedMuscle, 56);

  const latest = series.length > 0 ? series[series.length - 1] : null;
  const latestW = latest ? latest.weight : (curW || 0);
  const latestFat = latest && latest.fat !== null ? latest.fat : (curFat || 0);
  const latestMus = latest && latest.muscle !== null ? latest.muscle : (curMus || 0);
  const latestVisc = latest && latest.visceral !== null ? latest.visceral : curVisc;

  const currentMuscleKg = latestW > 0 && latestMus > 0 ? Number((latestW * (latestMus / 100)).toFixed(2)) : 0;
  const currentFatKg = latestW > 0 && latestFat > 0 ? Number((latestW * (latestFat / 100)).toFixed(2)) : 0;
  const ewmaWeightKg = ewma7W.length > 0 ? Number(ewma7W[ewma7W.length - 1].ewma.toFixed(2)) : (weightEwmaSeries[weightEwmaSeries.length - 1] || latestW);
  const ewmaMuscleKg = ewma7M.length > 0 ? Number(ewma7M[ewma7M.length - 1].ewma.toFixed(2)) : (muscleKgEwmaSeries[muscleKgEwmaSeries.length - 1] || currentMuscleKg);
  const ewma28dMuscleKg = ewma28M.length > 0 ? Number(ewma28M[ewma28M.length - 1].ewma.toFixed(2)) : ewmaMuscleKg;

  let muscleKgTrendDelta = 0;
  if (ewma7M.length >= 2) {
    muscleKgTrendDelta = Number((ewmaMuscleKg - ewma28dMuscleKg).toFixed(2));
  } else {
    const validEwmaMus = muscleKgEwmaSeries.filter(v => v !== null && Number.isFinite(v));
    if (validEwmaMus.length >= 2) {
      const idx0 = Math.max(0, validEwmaMus.length - 5);
      muscleKgTrendDelta = Number(((/** @type {number} */ (validEwmaMus[validEwmaMus.length - 1])) - (/** @type {number} */ (validEwmaMus[idx0]))).toFixed(2));
    }
  }

  const ffmiObj = computeFFMI(latestW, latestFat, profile.heightCm);
  return {
    sampleCount: series.length,
    latestDate: latest ? latest.date : '',
    weightKg: latestW,
    fatPct: latestFat,
    musclePct: latestMus,
    visceral: latestVisc,
    currentMuscleKg,
    currentFatKg,
    ewmaWeightKg: ewmaWeightKg || latestW,
    ewmaWeight28dKg: ewma28W.length > 0 ? Number(ewma28W[ewma28W.length - 1].ewma.toFixed(2)) : (ewmaWeightKg || latestW),
    ewmaMuscleKg: ewmaMuscleKg || currentMuscleKg,
    ewmaMuscle28dKg: ewma28dMuscleKg || currentMuscleKg,
    muscleKgTrendDelta,
    weightSlopePerWeek: weightTS.slopePerWeek,
    muscleKgSlopePerWeek: muscleTS.slopePerWeek,
    ffmi: ffmiObj.ffmi,
    normalizedFfmi: ffmiObj.normalizedFfmi,
    leanMassKg: ffmiObj.leanMassKg,
    mfRatio: computeMuscleToFatRatio(latestMus, latestFat),
    weightEwmaSeries,
    muscleKgEwmaSeries
  };
}

/**
 * 6.11 Unambiguous HRR60 contract: fonte (manual|ble), protocolo (ativo|passivo).
 * Alert <= 12 bpm in active recovery (Cole 1999); hrr60 is strictly absolute HR at 60 s.
 * @param {any} record
 * @returns {{ dropBpm: number | null, fonte: 'manual' | 'ble', protocolo: 'ativo' | 'passivo', alertThreshold: number, isAlert: boolean }}
 */
function normalizeHrr60(record) {
  const src = (record && typeof record === 'object') ? record : {};
  /** @type {'manual' | 'ble'} */
  const fonte = (src.fonte === 'ble' || src.hrrSource === 'ble') ? 'ble' : 'manual';
  /** @type {'ativo' | 'passivo'} */
  const protocolo = (src.protocolo === 'passivo' || src.hrrProtocol === 'passivo') ? 'passivo' : 'ativo';
  const alertThreshold = protocolo === 'passivo' ? HRR60_PASSIVE_ALERT_BPM : HRR60_ACTIVE_ALERT_BPM;

  /** @type {number | null} */
  let dropBpm = null;
  if (src.dropBpm !== undefined && src.dropBpm !== null && src.dropBpm !== '' && Number.isFinite(Number(src.dropBpm))) {
    dropBpm = Math.max(0, Math.round(Number(src.dropBpm)));
  } else {
    const fcFinal = Number(src.fcFinal);
    const hrr60 = Number(src.hrr60);
    if (Number.isFinite(fcFinal) && fcFinal > 0 && Number.isFinite(hrr60) && hrr60 > 0) {
      dropBpm = Math.max(0, Math.round(fcFinal - hrr60));
    }
  }
  return { dropBpm, fonte, protocolo, alertThreshold, isAlert: dropBpm !== null && dropBpm <= alertThreshold };
}

/** @param {number | string} speedKmh @param {number | string} fcFinal @param {Partial<UserProfile> | null} [profileInput] @param {number} [inclineFrac=0.01] */
function computeOperationalVO2(speedKmh, fcFinal, profileInput, inclineFrac = 0.01) {
  const speed = parseFloat(String(speedKmh));
  if (!Number.isFinite(speed) || speed <= 0) return { vo2Interval: 0, vo2MaxEst: 0, hrrFraction: 0 };
  const vMetersPerMin = speed * 16.667;
  const grade = clampNumber(inclineFrac, 0, 0.15);
  const vo2Interval = 0.2 * vMetersPerMin + 0.9 * vMetersPerMin * grade + 3.5;
  const zones = computeKarvonenZones(profileInput || getUserProfile());
  const fc = parseFloat(String(fcFinal));
  const hrrFraction = (Number.isFinite(fc) && fc > zones.restingHr) ? clampNumber((fc - zones.restingHr) / zones.hrr, 0.55, 1.0) : 0.9;
  const vo2MaxEst = clampNumber(3.5 + (vo2Interval - 3.5) / hrrFraction, 25, 80);
  return { vo2Interval: Number(vo2Interval.toFixed(1)), vo2MaxEst: Number(vo2MaxEst.toFixed(1)), hrrFraction: Number((hrrFraction * 100).toFixed(0)) };
}

/**
 * 6.3 Profile-coupled HIIT 4x4 evaluation (90% maxHr ceiling, zero fixed bpm threshold).
 * @param {any} session @param {Partial<UserProfile> | null} [profileInput]
 */
function evaluateHiitSession(session, profileInput) {
  const src = (session && typeof session === 'object') ? session : {};
  const zones = computeKarvonenZones(profileInput || getUserProfile());
  const speedTiro = Number(src.speedTiro);
  const fcMedia = (src.fcMedia !== undefined && src.fcMedia !== null && src.fcMedia !== '') ? Number(src.fcMedia) : NaN;
  const fcFinal = Number(src.fcFinal);
  const hrr = normalizeHrr60(src);
  const fcFinalThreshold = 0.90 * zones.maxHr;
  const fcFinalTargetBpm = Math.round(fcFinalThreshold);
  const base = { dropBpm: hrr.dropBpm, hrr, fcFinalTargetBpm, hiitMin: zones.hiitMin, hiitMax: zones.hiitMax };

  if (!Number.isFinite(speedTiro) || speedTiro <= 0 || !Number.isFinite(fcFinal) || fcFinal <= 0) {
    return {
      ...base, status: 'incomplete', tone: 'neutral', canProgress: false, tooEasy: false, vagalAlert: false,
      suggestedNextSpeed: Number.isFinite(speedTiro) && speedTiro > 0 ? speedTiro : null,
      title: 'Aguardando Dados do 4x4 Norueguês',
      recommendation: `Informe velocidade dos tiros, FC final (meta < ${fcFinalTargetBpm} bpm) e FC após 60s.`
    };
  }

  const tooEasy = Number.isFinite(fcMedia) && fcMedia > 0 && fcMedia < zones.hiitMin;
  const canProgress = !hrr.isAlert && fcFinal < fcFinalThreshold && hrr.dropBpm !== null && hrr.dropBpm >= 25;
  const nextUp = Number((speedTiro + 0.3).toFixed(1));

  if (hrr.isAlert) {
    return {
      ...base, status: 'vagal_alert', tone: 'red', canProgress: false, tooEasy, vagalAlert: true, suggestedNextSpeed: speedTiro,
      title: `Alerta Vagal • HRR60 <= ${hrr.alertThreshold} bpm (${hrr.protocolo})`,
      recommendation: `Queda de apenas ${hrr.dropBpm} bpm em 60s (limiar Cole: <= ${hrr.alertThreshold} bpm). Priorize recuperação e mantenha ${speedTiro.toFixed(1).replace('.', ',')} km/h.`
    };
  }
  if (tooEasy) {
    return {
      ...base, status: 'too_easy', tone: 'blue', canProgress, tooEasy: true, vagalAlert: false, suggestedNextSpeed: nextUp,
      title: 'Fácil demais • Abaixo de 85% FCmáx',
      recommendation: `FC média (${Math.round(fcMedia)} bpm) ficou abaixo do piso de 4x4 (${zones.hiitMin} bpm). Suba para ${nextUp.toFixed(1).replace('.', ',')} km/h na próxima sessão.`
    };
  }
  if (canProgress) {
    return {
      ...base, status: 'progress', tone: 'emerald', canProgress: true, tooEasy: false, vagalAlert: false, suggestedNextSpeed: nextUp,
      title: 'Nível Verde • Gatilho de Progressão Ativado',
      recommendation: `FC final (${Math.round(fcFinal)} < ${fcFinalTargetBpm} bpm) e queda HRR60 (${hrr.dropBpm} bpm >= 25) ótimas. Suba +0,3 km/h (${nextUp.toFixed(1).replace('.', ',')} km/h).`
    };
  }
  const dropTxt = hrr.dropBpm !== null ? `queda de ${hrr.dropBpm} bpm` : 'HRR60 pendente';
  return {
    ...base, status: 'maintain', tone: 'amber', canProgress: false, tooEasy: false, vagalAlert: false, suggestedNextSpeed: speedTiro,
    title: 'Nível Amarelo • Manutenção',
    recommendation: `FC final (${Math.round(fcFinal)} bpm; meta < ${fcFinalTargetBpm}) e ${dropTxt}. Mantenha ${speedTiro.toFixed(1).replace('.', ',')} km/h na próxima sessão.`
  };
}

/**
 * 6.7 Real cardiac drift: ((fc2 - fc1) / fc1) * 100. Missing halves -> null ("indisponivel").
 * @param {number | string | null | undefined} fcFirstHalf @param {number | string | null | undefined} fcSecondHalf
 */
function computeCardiacDrift(fcFirstHalf, fcSecondHalf) {
  const f1 = (fcFirstHalf === null || fcFirstHalf === undefined || fcFirstHalf === '') ? NaN : Number(fcFirstHalf);
  const f2 = (fcSecondHalf === null || fcSecondHalf === undefined || fcSecondHalf === '') ? NaN : Number(fcSecondHalf);
  if (!Number.isFinite(f1) || !Number.isFinite(f2) || f1 <= 0 || f2 <= 0) {
    return { driftPct: null, available: false, goodBase: null, label: 'indisponível' };
  }
  const driftPct = Number((((f2 - f1) / f1) * 100).toFixed(2));
  return { driftPct, available: true, goodBase: driftPct < 5, label: `${driftPct >= 0 ? '+' : ''}${driftPct.toFixed(1).replace('.', ',')}%` };
}

/** @param {string} notes @returns {{ fcFirstHalf: number | null, fcSecondHalf: number | null }} */
function parseZone2HalfHrFromNotes(notes) {
  const m = String(notes || '').match(/\[D:(\d{2,3})\/(\d{2,3})\]/i);
  return m ? { fcFirstHalf: parseInt(m[1], 10), fcSecondHalf: parseInt(m[2], 10) } : { fcFirstHalf: null, fcSecondHalf: null };
}

/**
 * 6.6 Zone 2 Efficiency by v@FC-alvo + 6.7 Real Cardiac Drift (zero +0.2 km/h feedback loop).
 * @param {number | string} speedKmh @param {number | string} fcMedia @param {any} [driftOrOpts] @param {Partial<UserProfile> | null} [profileInput]
 */
function computeZone2Efficiency(speedKmh, fcMedia, driftOrOpts, profileInput) {
  const zones = computeKarvonenZones(profileInput || getUserProfile());
  const speed = parseFloat(String(speedKmh ?? ''));
  const fc = parseFloat(String(fcMedia ?? ''));
  const opts = (driftOrOpts && typeof driftOrOpts === 'object') ? driftOrOpts : {};
  const fromNotes = opts.notes ? parseZone2HalfHrFromNotes(opts.notes) : { fcFirstHalf: null, fcSecondHalf: null };
  const driftObj = computeCardiacDrift(
    opts.fcFirstHalf != null ? opts.fcFirstHalf : fromNotes.fcFirstHalf,
    opts.fcSecondHalf != null ? opts.fcSecondHalf : fromNotes.fcSecondHalf
  );
  const targetHr = Number.isFinite(Number(opts.targetHr)) && Number(opts.targetHr) > zones.restingHr ? Math.round(Number(opts.targetHr)) : zones.z2Target;
  const estimated = !zones.restingHrConfigured;
  const vTarget = (Number.isFinite(speed) && speed > 0 && Number.isFinite(fc) && fc > zones.restingHr)
    ? Number((speed * ((targetHr - zones.restingHr) / (fc - zones.restingHr))).toFixed(2))
    : null;

  const vStr = vTarget !== null ? `${vTarget.toFixed(2).replace('.', ',')} km/h` : '—';
  const estSuffix = estimated ? ' (estimada)' : '';
  const driftSummary = driftObj.available ? ` • Drift ${driftObj.label}` : ' • Drift indisponível';

  let status = 'optimal';
  let tone = 'emerald';
  let title = driftObj.available ? 'Base Aeróbica Boa (Drift < 5%)' : 'Zona 2 Mitocondrial Ideal';
  let recommendation = `v@${targetHr} bpm: ${vStr}${estSuffix}${driftSummary}. Ritmo limpo dentro de ${zones.z2Min}–${zones.z2Max} bpm.`;
  let suggestedNextSpeed = Number.isFinite(speed) && speed > 0 ? speed : null;

  if (!Number.isFinite(fc) || fc <= 0 || !Number.isFinite(speed) || speed <= 0) {
    status = 'incomplete'; tone = 'neutral'; title = 'Aguardando Dados de Zona 2';
    recommendation = `Informe velocidade e FC média (alvo ${zones.z2Min}–${zones.z2Max} bpm).`;
  } else if (fc > zones.z2Max) {
    status = 'above'; tone = 'amber'; suggestedNextSpeed = Math.max(5.0, Number((speed - 0.3).toFixed(1)));
    title = 'Acima da Zona 2 Karvonen';
    recommendation = `FC média (${Math.round(fc)} bpm) passou do teto (${zones.z2Max} bpm). v@${targetHr}: ${vStr}${estSuffix}. Reduza para ${suggestedNextSpeed.toFixed(1).replace('.', ',')} km/h.`;
  } else if (fc < zones.z2Min) {
    status = 'below'; tone = 'blue'; suggestedNextSpeed = Number((speed + 0.3).toFixed(1));
    title = 'Abaixo do Alvo Aeróbico';
    recommendation = `FC média (${Math.round(fc)} bpm) abaixo do piso (${zones.z2Min} bpm). v@${targetHr}: ${vStr}${estSuffix}. Suba para ${suggestedNextSpeed.toFixed(1).replace('.', ',')} km/h na próxima rodagem.`;
  } else if (driftObj.available && driftObj.driftPct !== null && driftObj.driftPct >= 5) {
    status = 'drift'; tone = 'amber'; title = 'Deriva Cardíaca Elevada (>= 5%)';
    recommendation = `Drift de ${driftObj.label} entre 1ª e 2ª metade (alvo < 5%). Consolide ${speed.toFixed(1).replace('.', ',')} km/h antes de elevar o ritmo.`;
  }

  return {
    vTarget, targetHr, estimated, ef: vTarget !== null ? vTarget : 0,
    drift: driftObj.driftPct, driftPct: driftObj.driftPct, driftAvailable: driftObj.available, driftGoodBase: driftObj.goodBase, driftLabel: driftObj.label,
    z2Min: zones.z2Min, z2Max: zones.z2Max, inZone: Number.isFinite(fc) && fc >= zones.z2Min && fc <= zones.z2Max,
    status, tone, title, recommendation, suggestedNextSpeed
  };
}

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
      const rm = estimate1RM(w, r, (s.rir !== undefined && s.rir !== null) ? Number(s.rir) : 0);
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
      const nextStep = computeProgressionStep(last.weight, last.reps);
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
      const key = String(s && s.machine || '').trim().toLowerCase();
      if (!key) return;
      const rm = estimate1RM(Number(s.weight) || 0, Number(s.reps) || 0, s.rir);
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
    const rm = estimate1RM(Number(s && s.weight) || 0, Number(s && s.reps) || 0, s && s.rir);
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
    if (bio.musclePct >= 29.5) pts += 5; else if (bio.musclePct >= 28.8) pts += 3; else if (bio.musclePct >= 28.0) pts += 1; else pts -= 3;
    if (bio.muscleKgTrendDelta >= 0.2) pts += 4; else if (bio.muscleKgTrendDelta >= -0.15) pts += 2; else if (bio.muscleKgTrendDelta <= -0.4) pts -= 4;
    if (bio.mfRatio !== null && bio.mfRatio >= 0.88) pts += 2; else if (bio.mfRatio !== null && bio.mfRatio >= 0.80) pts += 1;
    if (bio.visceral !== null && bio.visceral >= 12) pts -= 4; else if (bio.visceral !== null && bio.visceral <= 9) pts += 1;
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
      const vo2 = computeOperationalVO2(lastHiit.speedTiro || 0, Number(lastHiit.fcFinal) || Math.round(zones.maxHr * 0.9), profile);
      vagalVo2Max = vo2.vo2MaxEst || null;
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
      const prevAvg = prevSlice.reduce((a, s) => a + (Number(s.tonnage) || 0), 0) / prevSlice.length;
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

/** @param {number} weight @param {number} reps */
function computeDeloadSetTarget(weight, reps) {
  const w = Math.max(0, Math.round(Number(weight) || 0));
  const r = Math.max(1, Math.round(Number(reps) || 10));
  let nextW = w;
  if (w >= 15) {
    nextW = Math.max(5, Math.floor((w * 0.9) / 5) * 5);
    if (nextW === w) nextW = Math.max(5, w - 5);
  }
  return { weight: nextW, reps: nextW < w ? Math.max(8, Math.min(r, 10)) : Math.max(6, r - 2) };
}

/** @param {any} readiness */
function computeDeloadRecommendation(readiness) {
  if (!readiness || typeof readiness !== 'object' || readiness.score === null || readiness.score === undefined || readiness.tier === 'sem_dados') {
    return { active: false, tone: 'neutral', reason: '', shortLabel: '' };
  }
  const alertThreshold = Number.isFinite(Number(readiness.vagalAlertThreshold)) ? Number(readiness.vagalAlertThreshold) : HRR60_ACTIVE_ALERT_BPM;
  const lowVagal = Boolean(readiness.vagalAlert) || (readiness.vagalDropBpm !== null && readiness.vagalDropBpm !== undefined && Number(readiness.vagalDropBpm) <= alertThreshold);
  if (!(readiness.tier === 'protecao' || lowVagal || Number(readiness.score) < 68)) {
    return { active: false, tone: 'emerald', reason: '', shortLabel: '' };
  }
  const tone = readiness.tier === 'protecao' ? 'red' : 'amber';
  const reason = lowVagal
    ? `HRR60 em alerta (${readiness.vagalDropBpm} bpm <= ${alertThreshold}): deload -10% em placas de 5 kg preserva o SNC.`
    : `Motor em ${readiness.label} (${readiness.score}/100): deload opcional -10% em placas de 5 kg.`;
  return { active: true, tone, reason, shortLabel: 'Deload -10% (5 kg)' };
}

/** @param {string} notes @returns {'rua' | 'esteira'} */
function detectZone2Surface(notes) {
  return /\b(rua|outdoor|asfalto|parque|estrada|externa|ar livre)\b/i.test(String(notes || '').toLowerCase()) ? 'rua' : 'esteira';
}

/** @param {string} notes @param {string} surface @returns {string} */
function formatZone2NotesWithSurface(notes, surface) {
  const cleaned = String(notes || '').replace(/^\s*\[(rua|esteira\s*1%)\]\s*/i, '').trim();
  if (surface === 'rua') {
    if (!cleaned || /^zona 2 karvonen limpa/i.test(cleaned)) return '[Rua] Corrida na rua';
    return detectZone2Surface(cleaned) === 'rua' ? cleaned : `[Rua] ${cleaned}`;
  }
  if (!cleaned || /^corrida na rua$/i.test(cleaned)) return 'Zona 2 Karvonen limpa';
  return cleaned.replace(/\b(corrida na rua|na rua)\b/gi, 'Esteira 1%').trim();
}

/**
 * 8.6 Weekly hard sets volume per muscle group (RIR <= 3, or all sets when RIR is empty).
 * Target band: 10-20 hard sets/week per muscle group.
 * @param {Array<any>} hypertrophySessions
 * @param {string | Date | null} [anchorDateInput=null]
 * @param {Record<string, string> | null} [axisOverrides=null]
 */
function computeWeeklyMuscleVolume(hypertrophySessions, anchorDateInput = null, axisOverrides = null) {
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
  const startMs = anchorMs - 6 * 86400000;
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

    setsList.forEach(s => {
      if (!s || !s.machine) return;
      const axisKey = typeof classifyMachineAxis === 'function'
        ? classifyMachineAxis(s.machine, axisOverrides)
        : 'core';
      const targetKey = bucketMap[axisKey] ? axisKey : 'core';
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
    let status = 'empty';
    if (g.hardSets > 20) status = 'high';
    else if (g.hardSets >= 10) status = 'optimal';
    else if (g.hardSets > 0) status = 'low';
    return { ...g, status };
  });

  return {
    windowStartISO,
    windowEndISO: anchorISO,
    sessionsCount,
    totalHardSets,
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
function computeSessionRpeLoad(sessions, anchorDateInput = null) {
  const list = Array.isArray(sessions) ? sessions : [];
  const validItems = [];

  list.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const iso = String(item.dateISO || item.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    const dur = (item.durationMin !== null && item.durationMin !== undefined && item.durationMin !== '') ? Number(item.durationMin) : NaN;
    const srpe = (item.srpe !== null && item.srpe !== undefined && item.srpe !== '') ? Number(item.srpe) : NaN;
    const explicitLoad = (item.load !== null && item.load !== undefined && item.load !== '') ? Number(item.load) : NaN;
    let load = NaN;
    if (Number.isFinite(explicitLoad) && explicitLoad > 0) {
      load = Math.round(explicitLoad);
    } else if (Number.isFinite(dur) && dur > 0 && Number.isFinite(srpe) && srpe >= 0 && srpe <= 10) {
      load = Math.round(dur * srpe);
    }
    if (Number.isFinite(load) && load >= 0 && (Number.isFinite(srpe) || Number.isFinite(explicitLoad))) {
      validItems.push({ dateISO: iso, load, srpe: Number.isFinite(srpe) ? srpe : null, durationMin: Number.isFinite(dur) ? dur : null });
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

  validItems.forEach(item => {
    const ms = new Date(`${item.dateISO}T12:00:00`).getTime();
    const offset = Math.round((ms - start28Ms) / 86400000);
    if (offset >= 0 && offset < 28) {
      dailyLoads[offset] += item.load;
      sessionsIn28d += 1;
      if (offset >= 21) sessionsInWeek += 1;
    }
  });

  const weeklyTotals = [0, 1, 2, 3].map(w => {
    const slice = dailyLoads.slice(w * 7, (w + 1) * 7);
    return slice.reduce((a, b) => a + b, 0);
  });

  const currentWeekDaily = dailyLoads.slice(21, 28);
  const weekLoad = weeklyTotals[3];
  const fourWeekAvg = Math.round((weeklyTotals[0] + weeklyTotals[1] + weeklyTotals[2] + weeklyTotals[3]) / 4);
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
    fourWeekAvg,
    deltaPctVs4w,
    weeklyTotals,
    dailyLoads: currentWeekDaily,
    dailyMean,
    dailyStdev,
    monotony,
    strain,
    sessionsInWeek,
    sessionsIn28d
  };
}
