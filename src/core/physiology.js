// @ts-check
// PulseLift 40 - Synapse Physiology Engine (Motor Evolutivo 2.1 - Ciencia Correta)

/** @typedef {{ heightCm: number, birthYear: number, age: number, restingHr: number, restingHrConfigured: boolean, maxHr: number, hrr: number, z2Min: number, z2Max: number, z2Target: number, hiitMin: number, hiitMax: number, hiitCeiling90: number }} KarvonenZones */

/** @type {UserProfile} */
const DEFAULT_USER_PROFILE = {
  heightCm: 177,
  birthYear: 1986,
  restingHr: 51,
  maxHr: 192,
  restingHrConfigured: true,
  sex: 'M',
  weeklyForcaTarget: 2,
  weeklyHiitTarget: 1,
  weeklyZ2MinTarget: 150
};
const HRR60_ACTIVE_ALERT_BPM = 12; // Cole et al., NEJM 1999 (active recovery <= 12 bpm)
const HRR60_PASSIVE_ALERT_BPM = 18;
const READINESS_HALF_LIFE_DAYS = 14;
const PROGRESSION_REP_FLOOR = 8;
const PROGRESSION_REP_IDEAL = 10;
const PROGRESSION_REP_CEILING = 12;

/** @param {string} name @returns {string} */
function normalizeCatalogLookupKey_(name) {
  return String(name || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}

/**
 * 6.8 Explicit muscle/biomechanical axis classification (overrides -> EXPLICIT_MACHINE_AXIS_MAP).
 * @param {string} machineName
 * @param {Record<string, string> | null} [overridesInput]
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

/**
 * Classifies exercise equipment type: 'machine' (default) | 'free' | 'bodyweight'.
 * @param {string} machineName
 * @param {Record<string, string> | null} [overridesInput]
 * @returns {'machine' | 'free' | 'bodyweight'}
 */
function classifyMachineEquipmentType(machineName, overridesInput) {
  const trimmedKey = String(machineName || '').trim().toLowerCase();
  if (!trimmedKey) return 'machine';
  let overrides = overridesInput || null;
  if (!overrides) {
    try {
      if (typeof appState !== 'undefined' && appState && appState.machineTypeOverrides) {
        overrides = appState.machineTypeOverrides;
      }
    } catch (e) {}
  }
  if (overrides) {
    const custom = overrides[trimmedKey];
    if (custom === 'machine' || custom === 'free' || custom === 'bodyweight') return custom;
  }
  const normKey = normalizeCatalogLookupKey_(machineName);
  if (!normKey) return 'machine';
  if (typeof EXPLICIT_MACHINE_EQUIPMENT_MAP !== 'undefined' && Object.prototype.hasOwnProperty.call(EXPLICIT_MACHINE_EQUIPMENT_MAP, normKey)) {
    const mapped = EXPLICIT_MACHINE_EQUIPMENT_MAP[normKey];
    if (mapped === 'free' || mapped === 'bodyweight') return mapped;
  }
  return 'machine';
}

/** @param {string} typeKey @returns {string} */
function getMachineEquipmentLabel(typeKey) {
  if (typeKey === 'free') return 'Peso Livre';
  if (typeKey === 'bodyweight') return 'Peso Corporal';
  return 'Máquina';
}

/**
 * Returns latest body weight (EWMA when >= 2 valid points, else latest bio weight) in kg.
 * @param {Array<any> | null} [bioHistoryInput]
 * @returns {number | null}
 */
function getLatestBodyWeightKg(bioHistoryInput) {
  /** @type {Array<any>} */
  let history = Array.isArray(bioHistoryInput) ? bioHistoryInput : [];
  if (!Array.isArray(bioHistoryInput)) {
    try {
      if (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.bioHistory)) {
        history = dashboardData.bioHistory;
      }
    } catch (e) {}
  }
  if (!Array.isArray(history) || history.length === 0) return null;

  /** @type {Array<{ dateISO: string, weight: number }>} */
  const valid = [];
  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    if (!item) continue;
    const w = Number(item.weight);
    if (!Number.isFinite(w) || w <= 25 || w > 250) continue;
    const iso = String(item.dateISO || item.date || '').trim();
    valid.push({ dateISO: iso, weight: w });
  }
  if (valid.length === 0) return null;
  if (valid.length === 1) return Number(valid[0].weight.toFixed(1));

  const dated = valid.filter(v => parseISODateToUtcDays(v.dateISO) !== null);
  if (dated.length >= 2) {
    dated.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
    const ewma = computeTimeAwareEWMA(dated.map(d => ({ dateISO: d.dateISO, value: d.weight })), 14);
    const lastPt = ewma.length > 0 ? ewma[ewma.length - 1] : null;
    if (lastPt && Number.isFinite(lastPt.ewma)) return Number(lastPt.ewma.toFixed(1));
  }
  return Number(valid[valid.length - 1].weight.toFixed(1));
}

/**
 * Resolves effective load in kg for 1RM/tonnage (adds body weight for 'bodyweight' exercises).
 * @param {string} machineName
 * @param {number} rawWeight
 * @param {{ equipmentType?: string, equipmentOverrides?: Record<string, string> | null, bodyWeightKg?: number | null, bioHistory?: Array<any> | null }} [opts]
 * @returns {number}
 */
function resolveEffectiveExerciseLoad(machineName, rawWeight, opts) {
  const cfg = (opts && typeof opts === 'object') ? opts : {};
  const extra = Math.max(0, Number(rawWeight) || 0);
  const eqType = cfg.equipmentType || classifyMachineEquipmentType(machineName, cfg.equipmentOverrides || null);
  if (eqType === 'bodyweight') {
    const bw = (cfg.bodyWeightKg !== undefined && cfg.bodyWeightKg !== null && Number.isFinite(Number(cfg.bodyWeightKg)) && Number(cfg.bodyWeightKg) > 0)
      ? Number(cfg.bodyWeightKg)
      : getLatestBodyWeightKg(cfg.bioHistory || null);
    if (bw !== null && bw > 0) {
      return Number((bw + extra).toFixed(1));
    }
  }
  return extra;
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

/** @param {Record<string, any> | Partial<UserProfile> | null | undefined} raw @returns {UserProfile} */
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
 * @param {number} w @param {number} r @param {number | null} [rir=0] @returns {number}
 */
function estimate1RM(w, r, rir = 0) {
  const weight = Number(w);
  const reps = Number(r);
  const rirVal = Number.isFinite(Number(rir)) ? Math.max(0, Number(rir)) : 0;
  if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(reps) || reps <= 0) return 0;
  return weight * (1 + (reps + rirVal) / 30);
}

/**
 * Equipment-aware Epley 1RM helper (supports bodyweight exercises with w = 0 via Bio EWMA weight).
 * @param {string} machineName
 * @param {number} rawWeight
 * @param {number} r
 * @param {number | null} [rir=0]
 * @param {{ equipmentType?: string, equipmentOverrides?: Record<string, string> | null, bodyWeightKg?: number | null, bioHistory?: Array<any> | null }} [opts]
 * @returns {number}
 */
function estimateExercise1RM(machineName, rawWeight, r, rir = 0, opts) {
  const effW = resolveEffectiveExerciseLoad(machineName, rawWeight, opts);
  return estimate1RM(effW, r, rir);
}

/**
 * 6.2 Strict double progression capped at 12 reps (floor 8, ideal 10, ceiling 12; strict 5 kg steps).
 * @param {number} w @param {number} r @param {{ rir?: number | null, targetReps?: number, targetRir?: number, maxReps?: number, isBodyweight?: boolean, equipmentType?: string }} [opts]
 * @returns {{ weight: number, reps: number, badge: string }}
 */
function computeProgressionStep(w, r, opts) {
  const cfg = (opts && typeof opts === 'object') ? opts : {};
  const weight = Math.max(0, Math.round(Number(w) || 0));
  const reps = Math.max(0, Math.round(Number(r) || 0));
  const targetReps = (cfg.targetReps !== undefined && Number.isFinite(Number(cfg.targetReps)))
    ? Math.max(1, Math.round(Number(cfg.targetReps)))
    : 8;
  const maxReps = (cfg.maxReps !== undefined && Number.isFinite(Number(cfg.maxReps)))
    ? Math.max(targetReps, Math.round(Number(cfg.maxReps)))
    : 12;
  const allowZeroWeightJump = Boolean(cfg.isBodyweight || cfg.equipmentType === 'bodyweight');

  if ((weight > 0 || allowZeroWeightJump) && reps >= maxReps) {
    return { weight: weight + 5, reps: targetReps, badge: '+5 kg' };
  }
  const nextReps = Math.min(maxReps, reps + 1);
  return { weight, reps: nextReps, badge: '+1 rep' };
}

/** @param {number} weightKg @param {{ rir?: number | null, targetReps?: number, targetRir?: number, maxReps?: number }} [opts] @returns {number} */
function getDoubleProgressionRepTarget(weightKg, opts) {
  const cfg = (opts && typeof opts === 'object') ? opts : {};
  const targetReps = (cfg.targetReps !== undefined && Number.isFinite(Number(cfg.targetReps)))
    ? Math.max(1, Math.round(Number(cfg.targetReps)))
    : 8;
  const maxReps = (cfg.maxReps !== undefined && Number.isFinite(Number(cfg.maxReps)))
    ? Math.max(targetReps, Math.round(Number(cfg.maxReps)))
    : 12;
  void weightKg;
  return maxReps;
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

/**
 * Biophysical Omron tetrapolar Female-slot -> Male-slot historical calibration.
 * Eliminates unknown daily 50 kHz impedance H^2/Z_t algebraically, anchored on measured Male reference.
 * @param {{ weight: number | string, bmi?: number | string | null, fat: number | string, muscle: number | string, rm?: number | string | null, age?: number | string | null, visceral?: number | string | null }} entry
 * @param {BioConversionAnchor | null} [anchorInput]
 */
function convertBioEntryFemaleToMale(entry, anchorInput = null) {
  const cfg = (anchorInput && typeof anchorInput === 'object') ? anchorInput : {};
  const refW = Number(cfg.refWeightKg) > 0 ? Number(cfg.refWeightKg) : 76.7;
  const fFatRef = Number(cfg.femaleFatPctRef) > 0 ? Number(cfg.femaleFatPctRef) : 33.36;
  const fMusRef = Number(cfg.femaleMusclePctRef) > 0 ? Number(cfg.femaleMusclePctRef) : 29.17;
  const mFatAnchor = Number(cfg.maleFatPctAnchor) > 0 ? Number(cfg.maleFatPctAnchor) : 23.4;
  const mMusAnchor = Number(cfg.maleMusclePctAnchor) > 0 ? Number(cfg.maleMusclePctAnchor) : 36.2;
  const mRmAnchor = Number(cfg.maleRmAnchor) > 0 ? Number(cfg.maleRmAnchor) : 1690;
  const mAgeAnchor = Number(cfg.maleBodyAgeAnchor) > 0 ? Number(cfg.maleBodyAgeAnchor) : 45;
  const mViscAnchor = Number(cfg.maleVisceralAnchor) > 0 ? Number(cfg.maleVisceralAnchor) : 8;

  const w = parseFloat(String(entry && entry.weight));
  const bfF = parseFloat(String(entry && entry.fat));
  const musF = parseFloat(String(entry && entry.muscle));
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(bfF) || !Number.isFinite(musF)) return null;

  const bmiRaw = entry && entry.bmi !== undefined && entry.bmi !== null ? parseFloat(String(entry.bmi)) : NaN;
  const bmi = Number.isFinite(bmiRaw) && bmiRaw > 0 ? bmiRaw : Number((w / (1.77 * 1.77)).toFixed(1));
  const baRaw = entry && entry.age !== undefined && entry.age !== null ? parseFloat(String(entry.age)) : NaN;

  const ffmMAnchor = refW * (1 - mFatAnchor / 100);
  const fmMAnchor = refW - ffmMAnchor;
  const kFfm = ffmMAnchor / (refW * (1 - fFatRef / 100));
  const kSmm = (refW * (mMusAnchor / 100)) / (refW * (fMusRef / 100));

  const ffmF = w * (1 - bfF / 100);
  const smmF = w * (musF / 100);
  const ffmM = Math.min(w * 0.94, ffmF * kFfm);
  const fmM = Math.max(w * 0.06, w - ffmM);
  const smmM = Math.min(ffmM * 0.75, smmF * kSmm);

  const fatM = Number(((fmM / w) * 100).toFixed(1));
  const muscleM = Number(((smmM / w) * 100).toFixed(1));
  const rmM = Math.round(mRmAnchor + 20.5 * (ffmM - ffmMAnchor) + 8.75 * (fmM - fmMAnchor));
  const visceralM = Math.max(1, Math.round(mViscAnchor + 0.9 * (bmi - 24.5) + 0.35 * (fatM - mFatAnchor)));
  const ageDeltaF = Number.isFinite(baRaw) ? (baRaw - 35.6) : 0;
  const ageM = Math.max(18, Math.round(mAgeAnchor + ageDeltaF + 0.4 * (fatM - mFatAnchor)));

  return {
    weight: Number(w.toFixed(1)),
    bmi: Number(bmi.toFixed(1)),
    fat: fatM,
    muscle: muscleM,
    rm: rmM,
    age: ageM,
    visceral: visceralM,
    ffmKg: Number(ffmM.toFixed(2)),
    smmKg: Number(smmM.toFixed(2))
  };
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
  const datedMuscle = series.filter(s => Boolean(s.date) && s.muscle !== null).map(s => ({ date: s.date, value: Number((s.weight * (Number(s.muscle) / 100)).toFixed(2)) }));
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
  const ffmiClass = typeof classifyFFMI === 'function' ? classifyFFMI(ffmiObj.ffmi, profile) : null;
  const recomposition = typeof evaluateNaturalRecomposition === 'function' ? evaluateNaturalRecomposition(bioHistory, currentBio, latest ? latest.date : null) : null;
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
    ffmiClass,
    recomposition,
    mfRatio: computeMuscleToFatRatio(latestMus, latestFat),
    weightEwmaSeries,
    muscleKgEwmaSeries
  };
}

/**
 * 6.11 Unambiguous HRR60 contract: fonte (manual|ble|garmin), protocolo (ativo|passivo).
 * Alert <= 12 bpm in active recovery (Cole 1999); hrr60 is strictly absolute HR at 60 s.
 * @param {any} record
 * @returns {{ dropBpm: number | null, fonte: 'manual' | 'ble' | 'garmin', protocolo: 'ativo' | 'passivo', alertThreshold: number, isAlert: boolean }}
 */
function normalizeHrr60(record) {
  const src = (record && typeof record === 'object') ? record : {};
  const rawFonte = String(src.fonte || src.hrrSource || '').toLowerCase();
  /** @type {'manual' | 'ble' | 'garmin'} */
  const fonte = rawFonte === 'ble' ? 'ble' : (rawFonte === 'garmin' ? 'garmin' : 'manual');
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
  let zoneClass = 'in_zone';
  let zoneBadge = 'Zona 2 Real';
  let title = driftObj.available ? 'Base Aeróbica Boa (Drift < 5%)' : 'Zona 2 Mitocondrial Ideal';
  let recommendation = `v@${targetHr} bpm: ${vStr}${estSuffix}${driftSummary}. Ritmo limpo dentro de ${zones.z2Min}–${zones.z2Max} bpm.`;
  let slowdownHint = '';
  let suggestedNextSpeed = Number.isFinite(speed) && speed > 0 ? speed : null;
  const isThresholdEffort = Number.isFinite(fc) && fc > (zones.z2Max + 5);
  const countsForZ2Base = Number.isFinite(fc) && fc > 0 && !isThresholdEffort;

  if (!Number.isFinite(fc) || fc <= 0 || !Number.isFinite(speed) || speed <= 0) {
    status = 'incomplete'; tone = 'neutral'; zoneClass = 'incomplete'; zoneBadge = 'Sem Dados';
    title = 'Aguardando Dados de Zona 2';
    recommendation = `Informe velocidade e FC média (alvo ${zones.z2Min}–${zones.z2Max} bpm).`;
  } else if (isThresholdEffort) {
    status = 'above'; tone = 'red'; zoneClass = 'threshold'; zoneBadge = 'Acima da Zona 2 (Limiar)';
    suggestedNextSpeed = vTarget !== null ? Math.max(5.0, Number(vTarget.toFixed(1))) : Math.max(5.0, Number((speed - 0.8).toFixed(1)));
    title = 'Acima da Zona 2 (Limiar / Z3–Z4)';
    slowdownHint = `Desacelerar para ~${suggestedNextSpeed.toFixed(1).replace('.', ',')} km/h (${zones.z2Min}–${zones.z2Max} bpm) maximiza volume sistólico e biogênese mitocondrial para destravar o VO2máx.`;
    recommendation = `FC média (${Math.round(fc)} bpm) excedeu o teto da Zona 2 (${zones.z2Max} bpm) em +${Math.round(fc - zones.z2Max)} bpm. ${slowdownHint}`;
  } else if (fc > zones.z2Max) {
    status = 'above'; tone = 'amber'; zoneClass = 'borderline'; zoneBadge = 'Zona 2 Alta (Atenção)';
    suggestedNextSpeed = Math.max(5.0, Number((speed - 0.3).toFixed(1)));
    title = 'Zona 2 Alta • Limite Superior Karvonen';
    recommendation = `FC média (${Math.round(fc)} bpm) passou do teto (${zones.z2Max} bpm). v@${targetHr}: ${vStr}${estSuffix}. Reduza para ${suggestedNextSpeed.toFixed(1).replace('.', ',')} km/h.`;
  } else if (fc < zones.z2Min) {
    status = 'below'; tone = 'blue'; zoneClass = 'below'; zoneBadge = 'Abaixo da Zona 2';
    suggestedNextSpeed = Number((speed + 0.3).toFixed(1));
    title = 'Abaixo do Alvo Aeróbico';
    recommendation = `FC média (${Math.round(fc)} bpm) abaixo do piso (${zones.z2Min} bpm). v@${targetHr}: ${vStr}${estSuffix}. Suba para ${suggestedNextSpeed.toFixed(1).replace('.', ',')} km/h na próxima rodagem.`;
  } else if (driftObj.available && driftObj.driftPct !== null && driftObj.driftPct >= 5) {
    status = 'drift'; tone = 'amber'; zoneClass = 'drift'; zoneBadge = 'Deriva >= 5%';
    title = 'Deriva Cardíaca Elevada (>= 5%)';
    recommendation = `Drift de ${driftObj.label} entre 1ª e 2ª metade (alvo < 5%). Consolide ${speed.toFixed(1).replace('.', ',')} km/h antes de elevar o ritmo.`;
  }

  return {
    vTarget, targetHr, estimated, ef: vTarget !== null ? vTarget : 0,
    drift: driftObj.driftPct, driftPct: driftObj.driftPct, driftAvailable: driftObj.available, driftGoodBase: driftObj.goodBase, driftLabel: driftObj.label,
    z2Min: zones.z2Min, z2Max: zones.z2Max, inZone: Number.isFinite(fc) && fc >= zones.z2Min && fc <= zones.z2Max,
    isThresholdEffort, countsForZ2Base,
    zoneClass, zoneBadge, slowdownHint,
    status, tone, title, recommendation, suggestedNextSpeed
  };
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
