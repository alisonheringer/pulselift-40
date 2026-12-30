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
