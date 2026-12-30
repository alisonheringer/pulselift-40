// @ts-check
// PulseLift 40 - Longevity 40+ Analytics (FFMI, Natural Recomposition Semaphore & Real Zone 2 Compliance)

/**
 * Longevity 40+ FFMI reference bands (Kouri 1995 / Schutz 2002, natural population).
 * @param {number | string} ffmiValue
 * @param {Partial<UserProfile> | null} [profileInput]
 */
function classifyFFMI(ffmiValue, profileInput) {
  const val = Number(ffmiValue);
  const profile = sanitizeUserProfile(profileInput || getUserProfile());
  const age = computeAgeFromBirthYear(profile.birthYear);
  const isFemale = profile.sex === 'F';
  const ageBand = age >= 40 ? '40+' : `${age}a`;
  const tLow = isFemale ? 14.5 : 18.0;
  const tStrong = isFemale ? 16.5 : 20.0;
  const tAdv = isFemale ? 18.5 : 22.0;

  if (!Number.isFinite(val) || val <= 0) {
    return {
      tier: 'unknown', tone: 'neutral', label: 'Sem dados', shortLabel: '—',
      rangeLabel: isFemale ? '14,5–18,5' : '18,0–22,0', targetAthlete: tStrong, ageBand,
      hint: 'Informe peso e % de gordura para calcular sua reserva de massa magra (FFMI).'
    };
  }
  if (val < tLow) {
    return {
      tier: 'low', tone: 'amber', label: `Reserva Baixa (${ageBand})`, shortLabel: 'Reserva Baixa',
      rangeLabel: `< ${tLow.toFixed(1).replace('.', ',')}`, targetAthlete: tStrong, ageBand,
      hint: 'Priorize sobrecarga progressiva e proteína diária (1,6–2,0 g/kg) para ampliar sua reserva muscular.'
    };
  }
  if (val < tStrong) {
    return {
      tier: 'average', tone: 'blue', label: `Saudável (${ageBand})`, shortLabel: 'Saudável',
      rangeLabel: `${tLow.toFixed(1).replace('.', ',')}–${(tStrong - 0.1).toFixed(1).replace('.', ',')}`, targetAthlete: tStrong, ageBand,
      hint: `Boa reserva magra para longevidade. Constância na força aproxima gradualmente da faixa atlética (${tStrong.toFixed(1).replace('.', ',')}+).`
    };
  }
  if (val < tAdv) {
    return {
      tier: 'strong', tone: 'emerald', label: `Atlético Natural (${ageBand})`, shortLabel: 'Atlético',
      rangeLabel: `${tStrong.toFixed(1).replace('.', ',')}–${(tAdv - 0.1).toFixed(1).replace('.', ',')}`, targetAthlete: tStrong, ageBand,
      hint: 'Excelente reserva muscular natural — forte proteção metabólica e funcional para longevidade.'
    };
  }
  return {
    tier: 'advanced', tone: 'emerald', label: `Avançado Natural (${ageBand})`, shortLabel: 'Avançado',
    rangeLabel: `≥ ${tAdv.toFixed(1).replace('.', ',')}`, targetAthlete: tStrong, ageBand,
    hint: 'Reserva muscular natural de elite para longevidade.'
  };
}

/**
 * Natural Recomposition Semaphore via robust Theil-Sen regression over 28d (auto-fallback to 56d when < 3 samples).
 * Evaluates weight, body fat %, muscle mass kg, and visceral trends without extreme bulking/cutting noise.
 * @param {Array<any>} bioHistory
 * @param {any} [currentBio]
 * @param {string | Date | null} [referenceDate]
 */
function evaluateNaturalRecomposition(bioHistory, currentBio = null, referenceDate = null) {
  const validHist = (Array.isArray(bioHistory) ? bioHistory : [])
    .filter(b => b && Number.isFinite(Number(b.weight)) && Number(b.weight) > 0 && Boolean(b.date || b.dateISO));
  /** @type {Array<{ date: string, day: number, weight: number, fat: number | null, muscleKg: number | null, visceral: number | null }>} */
  const points = [];
  const toPoint = (/** @type {any} */ rec) => {
    const dt = String(rec.date || rec.dateISO || '').trim();
    const day = parseISODateToUtcDays(dt);
    if (day === null) return null;
    const w = Number(rec.weight);
    const f = (rec.fat !== null && rec.fat !== undefined && rec.fat !== '' && Number.isFinite(Number(rec.fat))) ? Number(rec.fat) : null;
    const mPct = (rec.muscle !== null && rec.muscle !== undefined && rec.muscle !== '' && Number.isFinite(Number(rec.muscle))) ? Number(rec.muscle) : null;
    const v = (rec.visceral !== null && rec.visceral !== undefined && rec.visceral !== '' && Number.isFinite(Number(rec.visceral))) ? Number(rec.visceral) : null;
    return { date: dt, day, weight: w, fat: f, muscleKg: mPct !== null ? Number((w * (mPct / 100)).toFixed(2)) : null, visceral: v };
  };
  validHist.forEach(b => { const pt = toPoint(b); if (pt) points.push(pt); });

  if (currentBio && Number.isFinite(Number(currentBio.weight)) && Number(currentBio.weight) > 0 && (currentBio.date || currentBio.dateISO)) {
    const pt = toPoint(currentBio);
    if (pt) {
      const idx = points.findIndex(p => p.day === pt.day);
      if (idx >= 0) points[idx] = pt; else points.push(pt);
    }
  }
  points.sort((a, b) => a.day - b.day);

  const explicitRef = referenceDate ? parseISODateToUtcDays(referenceDate) : null;
  const refDay = explicitRef !== null ? explicitRef : (points.length > 0 ? points[points.length - 1].day : null);
  const in28 = refDay !== null ? points.filter(p => p.day >= refDay - 28 && p.day <= refDay) : [];
  const span28 = in28.length >= 2 ? (in28[in28.length - 1].day - in28[0].day) : 0;
  const windowDaysUsed = (in28.length >= 3 && span28 >= 7) ? 28 : 56;
  const activePts = refDay !== null ? points.filter(p => p.day >= refDay - windowDaysUsed && p.day <= refDay) : [];
  const activeSpan = activePts.length >= 2 ? (activePts[activePts.length - 1].day - activePts[0].day) : 0;

  if (activePts.length < 2 || activeSpan < 7) {
    return {
      status: 'insufficient', tone: 'neutral', badge: 'Calibrando',
      title: 'Semáforo de Recomposição (Calibrando)',
      summary: 'Registre ao menos 2 pesagens em semanas distintas (janela 28–56d) para avaliar a tendência natural via Theil–Sen.',
      metricsTxt: '', guidance: '',
      windowDaysUsed, sampleCount: activePts.length,
      weightSlopePerWeek: null, fatPctSlopePerWeek: null, muscleKgSlopePerWeek: null, visceralSlopePerWeek: null
    };
  }

  const refDateArg = referenceDate || activePts[activePts.length - 1].date;
  const wS = computeTheilSenSlope(activePts.map(p => ({ date: p.date, value: p.weight })), windowDaysUsed, refDateArg).slopePerWeek;
  const fS = computeTheilSenSlope(activePts.filter(p => p.fat !== null).map(p => ({ date: p.date, value: p.fat })), windowDaysUsed, refDateArg).slopePerWeek;
  const mS = computeTheilSenSlope(activePts.filter(p => p.muscleKg !== null).map(p => ({ date: p.date, value: p.muscleKg })), windowDaysUsed, refDateArg).slopePerWeek;
  const vS = computeTheilSenSlope(activePts.filter(p => p.visceral !== null).map(p => ({ date: p.date, value: p.visceral })), windowDaysUsed, refDateArg).slopePerWeek;

  const fmtS = (/** @type {number | null} */ v, /** @type {string} */ unit) =>
    v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')} ${unit}`;
  const metricsTxt = `Peso ${fmtS(wS, 'kg/sem')} • Músc. ${fmtS(mS, 'kg/sem')} • Gord. ${fmtS(fS, 'p.p./sem')} (${windowDaysUsed}d)`;

  let status = 'stable';
  let tone = 'blue';
  let badge = 'Manutenção Estável';
  let title = 'Recomposição Natural • Manutenção Estável';
  let guidance = 'Composição estável no ritmo natural. Siga focado em progressão de cargas e constância semanal.';

  if (mS !== null && mS >= 0.02 && ((fS !== null && fS <= -0.05) || (wS !== null && Math.abs(wS) <= 0.15 && (fS === null || fS <= 0.05)))) {
    status = 'recomp'; tone = 'emerald'; badge = 'Recomposição Real';
    title = 'Semáforo Verde • Recomposição Corporal Real';
    guidance = 'Tendência ouro natural: massa muscular em alta sem acúmulo de gordura. Mantenha constância de treino e proteína.';
  } else if (wS !== null && wS <= -0.08 && wS >= -0.60 && (mS === null || mS >= -0.04) && (fS === null || fS <= -0.04)) {
    status = 'clean_cut'; tone = 'emerald'; badge = 'Secagem Limpa';
    title = 'Semáforo Verde • Redução de Gordura Limpa';
    guidance = 'Déficit sustentável preservando massa muscular (sem a perda de força típica de cortes extremos).';
  } else if (wS !== null && wS > 0.05 && wS <= 0.30 && mS !== null && mS >= 0.03 && (fS === null || fS <= 0.12)) {
    status = 'lean_gain'; tone = 'emerald'; badge = 'Ganho Magro';
    title = 'Semáforo Verde • Ganho Magro Controlado';
    guidance = 'Superávit leve natural favorecendo hipertrofia com mínimo acúmulo de gordura.';
  } else if ((wS !== null && wS < -0.60) || (mS !== null && mS <= -0.08)) {
    status = 'rapid_loss'; tone = 'amber'; badge = 'Atenção • Músculo';
    title = 'Semáforo Amarelo • Alerta de Massa Magra';
    guidance = 'Recuo acelerado de peso ou músculo. Evite déficit agressivo e garanta 1,6–2,0 g/kg de proteína diária.';
  } else if ((fS !== null && fS >= 0.18) || (wS !== null && wS > 0.35 && (mS === null || mS < 0.05))) {
    status = 'fat_gain'; tone = 'red'; badge = 'Excesso Calórico';
    title = 'Semáforo Vermelho • Alta de Gordura';
    guidance = 'Ritmo de ganho adiposo acima do ideal natural. Ajuste o balanço calórico semanal e garanta Zona 2 real.';
  }

  return {
    status, tone, badge, title, summary: `${metricsTxt}. ${guidance}`, metricsTxt, guidance,
    windowDaysUsed, sampleCount: activePts.length,
    weightSlopePerWeek: wS, fatPctSlopePerWeek: fS, muscleKgSlopePerWeek: mS, visceralSlopePerWeek: vS
  };
}

/**
 * Summarizes real Karvonen Zone 2 compliance across a set of Z2 sessions.
 * Separates true aerobic base runs from threshold/Zone 3-4 runs (> z2Max + 5 bpm).
 * @param {Array<any>} z2Sessions
 * @param {Partial<UserProfile> | null} [profileInput]
 */
function summarizeZone2Compliance(z2Sessions, profileInput) {
  const zones = computeKarvonenZones(profileInput || getUserProfile());
  const list = Array.isArray(z2Sessions) ? z2Sessions : [];
  let validCount = 0;
  let inZoneCount = 0;
  let borderlineCount = 0;
  let thresholdCount = 0;
  let belowCount = 0;

  list.forEach(rec => {
    if (!rec) return;
    const spd = Number(rec.speed);
    const fc = Number(rec.fc);
    if (!Number.isFinite(spd) || spd <= 0 || !Number.isFinite(fc) || fc <= 0) return;
    validCount += 1;
    const ev = computeZone2Efficiency(spd, fc, {
      fcFirstHalf: rec.fcFirstHalf, fcSecondHalf: rec.fcSecondHalf, notes: rec.notes
    }, profileInput);
    if (ev.isThresholdEffort) thresholdCount += 1;
    else if (ev.inZone) inZoneCount += 1;
    else if (ev.zoneClass === 'borderline') borderlineCount += 1;
    else if (ev.zoneClass === 'below') belowCount += 1;
  });

  const realZ2Pct = validCount > 0 ? Math.round((inZoneCount / validCount) * 100) : null;
  const thresholdPct = validCount > 0 ? Math.round((thresholdCount / validCount) * 100) : null;
  let status = 'empty';
  if (validCount > 0) {
    if (realZ2Pct !== null && realZ2Pct >= 70 && thresholdCount === 0) status = 'good';
    else if (thresholdPct !== null && thresholdPct >= 50) status = 'threshold_heavy';
    else status = 'mixed';
  }
  return {
    total: list.length, validCount, inZoneCount, borderlineCount, thresholdCount, belowCount,
    realZ2Pct, thresholdPct, z2Min: zones.z2Min, z2Max: zones.z2Max, status
  };
}

/**
 * Extracts Garmin VO2max tag `[GVO2:44.6]` from session notes (standalone fallback).
 * @param {string | null | undefined} notes
 * @returns {number | null}
 */
function extractVo2TagForLongevity_(notes) {
  if (typeof parseGarminVo2FromNotes === 'function') {
    const parsed = parseGarminVo2FromNotes(notes || '');
    if (parsed !== null) return parsed;
  }
  const m = String(notes || '').match(/\[GVO2:(\d+(?:[.,]\d+)?)\]/i);
  if (!m) return null;
  const val = parseFloat(m[1].replace(',', '.'));
  return (Number.isFinite(val) && val >= 15 && val <= 90) ? Number(val.toFixed(1)) : null;
}

/**
 * Normalizes accent-free lowercase string for canonical compound matching.
 * @param {string | null | undefined} text
 * @returns {string}
 */
function normalizeLongevityExerciseKey_(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Longevity 40+ Benchmarks Engine (Onda 3):
 * 1) Functional Strength: strict separation between free/bodyweight (x BW & pull-up reps) vs machines (personal peak % — NEVER x BW)
 * 2) Cardiorespiratory Capacity: VO2max FRIEND 2022 percentile + real Karvonen Zone 2 % + HRR60
 * 3) Muscle & Metabolic Reserve: FFMI 40+ tier + Visceral fat + Natural Recomposition semaphore
 * 4) Neglected Base (28d): Calves, Core & Posterior Chain weekly hard sets
 * @param {{
 *   hypertrophySessions?: Array<any>,
 *   hiitSessions?: Array<any>,
 *   z2Sessions?: Array<any>,
 *   bioHistory?: Array<any>,
 *   profile?: Partial<UserProfile> | null,
 *   machineTypeOverrides?: Record<string, string> | null,
 *   machineAxisOverrides?: Record<string, string> | null,
 *   anchorDate?: string | Date | null
 * } | null} [input]
 */
function computeLongevityBenchmarks(input) {
  const cfg = (input && typeof input === 'object') ? input : {};
  const profile = sanitizeUserProfile(cfg.profile || getUserProfile());
  const age = computeAgeFromBirthYear(profile.birthYear);
  const hipSessions = Array.isArray(cfg.hypertrophySessions) ? cfg.hypertrophySessions : [];
  const hiitSessions = Array.isArray(cfg.hiitSessions) ? cfg.hiitSessions : [];
  const z2Sessions = Array.isArray(cfg.z2Sessions) ? cfg.z2Sessions : [];
  const bioHistory = Array.isArray(cfg.bioHistory) ? cfg.bioHistory : [];
  const typeOverrides = cfg.machineTypeOverrides || null;
  const axisOverrides = cfg.machineAxisOverrides || null;
  const bwKg = getLatestBodyWeightKg(bioHistory);

  // 1. STRENGTH: strict free/bodyweight vs machine split
  /** @type {Record<string, { key: string, label: string, targetRatio: number | null, targetReps: number | null, best1RM: number, bestReps: number, bestWeight: number, ratioBW: number | null, pctOfTarget: number | null, exerciseName: string, met: boolean }>} */
  const compounds = {
    squat: { key: 'squat', label: 'Agachamento Livre', targetRatio: 1.5, targetReps: null, best1RM: 0, bestReps: 0, bestWeight: 0, ratioBW: null, pctOfTarget: null, exerciseName: '', met: false },
    deadlift: { key: 'deadlift', label: 'Terra / RDL Livre', targetRatio: 2.0, targetReps: null, best1RM: 0, bestReps: 0, bestWeight: 0, ratioBW: null, pctOfTarget: null, exerciseName: '', met: false },
    bench: { key: 'bench', label: 'Supino Livre', targetRatio: 1.25, targetReps: null, best1RM: 0, bestReps: 0, bestWeight: 0, ratioBW: null, pctOfTarget: null, exerciseName: '', met: false },
    pullup: { key: 'pullup', label: 'Barra Fixa', targetRatio: null, targetReps: 15, best1RM: 0, bestReps: 0, bestWeight: 0, ratioBW: null, pctOfTarget: null, exerciseName: '', met: false }
  };

  /** @type {Record<string, { name: string, peak1RM: number, latest1RM: number }>} */
  const machinePeaks = {};
  let freeOrBwSetsCount = 0;
  let machineSetsCount = 0;

  hipSessions.forEach(sess => {
    const sets = (sess && Array.isArray(sess.sets)) ? sess.sets : [];
    sets.forEach((/** @type {any} */ st) => {
      const rawName = String((st && st.machine) || '').trim();
      if (!rawName) return;
      const w = Number(st.weight) || 0;
      const r = Number(st.reps) || 0;
      if (r <= 0) return;
      const eqType = classifyMachineEquipmentType(rawName, typeOverrides);
      const rm = estimateExercise1RM(rawName, w, r, st.rir, {
        equipmentType: eqType, equipmentOverrides: typeOverrides, bodyWeightKg: bwKg, bioHistory
      });

      if (eqType === 'machine') {
        machineSetsCount += 1;
        const mKey = rawName.toLowerCase();
        if (!machinePeaks[mKey]) machinePeaks[mKey] = { name: rawName, peak1RM: rm, latest1RM: rm };
        else {
          if (rm > machinePeaks[mKey].peak1RM) machinePeaks[mKey].peak1RM = rm;
          machinePeaks[mKey].latest1RM = rm;
        }
        return;
      }

      freeOrBwSetsCount += 1;
      const norm = normalizeLongevityExerciseKey_(rawName);
      if (eqType === 'bodyweight' && /(barra fixa|pull.?up|chin.?up)/.test(norm)) {
        if (r > compounds.pullup.bestReps || (r === compounds.pullup.bestReps && w > compounds.pullup.bestWeight)) {
          compounds.pullup.bestReps = r;
          compounds.pullup.bestWeight = w;
          compounds.pullup.best1RM = rm;
          compounds.pullup.exerciseName = rawName;
        }
      } else if (eqType === 'free') {
        if (/(agachamento|squat)/.test(norm) && rm > compounds.squat.best1RM) {
          compounds.squat.best1RM = rm; compounds.squat.bestWeight = w; compounds.squat.bestReps = r; compounds.squat.exerciseName = rawName;
        } else if (/(\bterra\b|deadlift|\brdl\b|stiff)/.test(norm) && rm > compounds.deadlift.best1RM) {
          compounds.deadlift.best1RM = rm; compounds.deadlift.bestWeight = w; compounds.deadlift.bestReps = r; compounds.deadlift.exerciseName = rawName;
        } else if (/(\bsupino\b|bench)/.test(norm) && rm > compounds.bench.best1RM) {
          compounds.bench.best1RM = rm; compounds.bench.bestWeight = w; compounds.bench.bestReps = r; compounds.bench.exerciseName = rawName;
        }
      }
    });
  });

  ['squat', 'deadlift', 'bench'].forEach(k => {
    const c = compounds[k];
    if (c.best1RM > 0 && bwKg !== null && bwKg > 0 && c.targetRatio) {
      c.ratioBW = Number((c.best1RM / bwKg).toFixed(2));
      c.pctOfTarget = Math.round((c.ratioBW / c.targetRatio) * 100);
      c.met = c.ratioBW >= c.targetRatio;
    }
  });
  if (compounds.pullup.bestReps > 0 && compounds.pullup.targetReps) {
    compounds.pullup.pctOfTarget = Math.round((compounds.pullup.bestReps / compounds.pullup.targetReps) * 100);
    compounds.pullup.met = compounds.pullup.bestReps >= compounds.pullup.targetReps;
  }

  const compoundList = [compounds.squat, compounds.deadlift, compounds.bench, compounds.pullup];
  const freeTrackedCount = compoundList.filter(c => c.best1RM > 0 || c.bestReps > 0).length;

  const machineList = Object.values(machinePeaks);
  let machinePeakIndexPct = null;
  let topMachine = null;
  if (machineList.length > 0) {
    const ratios = machineList.filter(m => m.peak1RM > 0).map(m => (m.latest1RM / m.peak1RM) * 100);
    if (ratios.length > 0) {
      machinePeakIndexPct = Math.round(ratios.reduce((a, b) => a + b, 0) / ratios.length);
    }
    machineList.sort((a, b) => b.peak1RM - a.peak1RM);
    topMachine = { name: machineList[0].name, peak1RM: Number(machineList[0].peak1RM.toFixed(1)) };
  }

  // 2. CARDIO: VO2max FRIEND 2022 + Real Zone 2 % + HRR60
  let vo2Max = null;
  let vo2Source = 'none';
  /** @type {Array<{ dateISO: string, notes: string }>} */
  const cardioNotesPool = [];
  hiitSessions.forEach(s => { if (s && s.notes) cardioNotesPool.push({ dateISO: String(s.dateISO || s.date || ''), notes: String(s.notes) }); });
  z2Sessions.forEach(s => { if (s && s.notes) cardioNotesPool.push({ dateISO: String(s.dateISO || s.date || ''), notes: String(s.notes) }); });
  cardioNotesPool.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  for (let i = cardioNotesPool.length - 1; i >= 0; i--) {
    const gVo2 = extractVo2TagForLongevity_(cardioNotesPool[i].notes);
    if (gVo2 !== null) { vo2Max = gVo2; vo2Source = 'garmin'; break; }
  }
  const lastHiit = hiitSessions.length > 0 ? hiitSessions[hiitSessions.length - 1] : null;
  if (vo2Max === null && lastHiit && Number(lastHiit.speedTiro) > 0) {
    const est = computeOperationalVO2(Number(lastHiit.speedTiro), Number(lastHiit.fcFinal) || 168, profile);
    if (est && Number.isFinite(est.vo2MaxEst) && est.vo2MaxEst > 0) {
      vo2Max = est.vo2MaxEst;
      vo2Source = 'estimated';
    }
  }
  const friend = (vo2Max !== null && typeof lookupFriend2022Vo2Percentile === 'function')
    ? lookupFriend2022Vo2Percentile(vo2Max, age, profile.sex)
    : { available: false, percentile: null, bandLabel: 'Sem dados', ageGroup: '', sex: profile.sex, medianRef: null, p90Ref: null, source: '' };
  const z2Compliance = summarizeZone2Compliance(z2Sessions, profile);
  let lastHrr60 = null;
  for (let h = hiitSessions.length - 1; h >= 0; h--) {
    const normH = normalizeHrr60(hiitSessions[h]);
    if (normH && normH.dropBpm !== null) { lastHrr60 = Math.round(normH.dropBpm); break; }
  }

  // 3. BODY: FFMI 40+ + Visceral + Natural Recomposition
  const validBio = bioHistory.filter(b => b && Number.isFinite(Number(b.weight)) && Number(b.weight) > 0);
  const lastBio = validBio.length > 0 ? validBio[validBio.length - 1] : null;
  const bioTel = lastBio ? computeBioTelemetry(bioHistory, lastBio, profile) : null;
  const ffmi = bioTel && Number.isFinite(bioTel.ffmi) && bioTel.ffmi > 0 ? bioTel.ffmi : null;
  const ffmiClass = bioTel && bioTel.ffmiClass ? bioTel.ffmiClass : classifyFFMI(ffmi || 0, profile);
  const visceral = (lastBio && lastBio.visceral !== null && lastBio.visceral !== undefined && Number.isFinite(Number(lastBio.visceral)) && Number(lastBio.visceral) > 0)
    ? Number(lastBio.visceral)
    : null;
  const recomposition = (bioTel && bioTel.recomposition) ? bioTel.recomposition : evaluateNaturalRecomposition(bioHistory);

  // 4. FOUNDATION (28d): Calves + Core + Hip/Posterior
  const vol28 = typeof computeWeeklyMuscleVolume === 'function'
    ? computeWeeklyMuscleVolume(hipSessions, cfg.anchorDate || null, axisOverrides, 28)
    : null;
  const pickAxisSets = (/** @type {string} */ k) => {
    const grp = vol28 && Array.isArray(vol28.groups) ? vol28.groups.find(g => g.key === k) : null;
    return grp ? Number(grp.hardSets) : 0;
  };
  const calvesPerWeek = pickAxisSets('calves');
  const corePerWeek = pickAxisSets('core');
  const hipPerWeek = pickAxisSets('hip');
  /** @type {Array<string>} */
  const missingPillars = [];
  if (calvesPerWeek <= 0) missingPillars.push('Panturrilha');
  if (corePerWeek <= 0) missingPillars.push('Core');
  if (hipPerWeek <= 0) missingPillars.push('Posterior');
  const foundationStatus = missingPillars.length === 0
    ? ((calvesPerWeek >= 2 && corePerWeek >= 2) ? 'complete' : 'partial')
    : 'blindspot';

  return {
    bwKg,
    age,
    strength: {
      compounds,
      compoundList,
      freeTrackedCount,
      freeOrBwSetsCount,
      machineSetsCount,
      machineCount: machineList.length,
      machinePeakIndexPct,
      topMachine,
      machinePolicyLabel: 'Pico Pessoal (Máquinas não usam × BW)'
    },
    cardio: {
      vo2Max,
      vo2Source,
      friend,
      z2Compliance,
      lastHrr60,
      targetPercentile: 75,
      targetRealZ2Pct: 70
    },
    body: {
      ffmi,
      ffmiClass,
      visceral,
      visceralOptimal: visceral !== null ? visceral <= 7 : null,
      visceralHealthy: visceral !== null ? visceral <= 9 : null,
      recomposition
    },
    foundation: {
      calvesPerWeek,
      corePerWeek,
      hipPerWeek,
      missingPillars,
      status: foundationStatus,
      windowDays: 28
    }
  };
}
