// @ts-check
// PulseLift 40 - Pure Evolution "For Dummies" Engine (Zero DOM access)

/** @param {number} v @param {number} [d=1] */
const fmtBr_ = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toFixed(d).replace('.', ',') : '—';
/** @param {number} v @param {number} [d=1] */
const fmtSgn_ = (v, d = 1) => Number.isFinite(Number(v)) ? `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(d).replace('.', ',')}` : '—';

/**
 * Anti-collapse bucketizer: degrades 12m to daily/weekly if <=2 active months have >=4 records.
 * @template {Record<string, any>} T
 * @param {Array<T> | null | undefined} items
 * @param {string} dateProp
 * @param {string} periodKey
 * @param {string} [labelComp]
 */
function resolveSmartPeriodBuckets(items, dateProp, periodKey, labelComp) {
  const src = Array.isArray(items) ? items : [];
  const pKey = periodKey === '6m' ? '6m' : (periodKey === '12m' ? '12m' : '30d');
  const initial = bucketizeRecords(src, dateProp, pKey);
  const validCount = initial.reduce((a, b) => a + b.records.length, 0);

  if (pKey === '12m' && initial.length <= 2 && validCount >= 4) {
    const m = Math.max(1, initial.length);
    const targetKey = validCount <= 12 ? '30d' : '6m';
    return {
      buckets: bucketizeRecords(src, dateProp, targetKey),
      effectivePeriodKey: targetKey,
      degraded: true,
      validCount,
      granularityLabel: `Eixo X: ${targetKey === '30d' ? 'Por Dia' : 'Por Semana'} (${m} ${m === 1 ? 'mês ativo' : 'meses ativos'})`
    };
  }
  const suf = labelComp ? ` (${pKey} ${labelComp})` : ` (${pKey})`;
  const lbl = pKey === '30d' ? `Eixo X: Por Dia${suf}` : (pKey === '6m' ? `Eixo X: Por Semana${suf}` : `Eixo X: Por Mês${suf}`);
  return { buckets: initial, effectivePeriodKey: pKey, degraded: false, validCount, granularityLabel: lbl };
}

/** @param {Partial<UserProfile> | null | undefined} profileInput */
function getFriend2022ReferenceBands(profileInput) {
  const p = typeof sanitizeUserProfile === 'function' ? sanitizeUserProfile(profileInput || getUserProfile()) : { birthYear: 1986, sex: 'M' };
  const sex = String(p.sex || 'M').toUpperCase() === 'F' ? 'F' : 'M';
  const age = typeof computeAgeFromBirthYear === 'function' ? computeAgeFromBirthYear(p.birthYear ?? 1986) : 40;
  if (typeof FRIEND_2022_TREADMILL_TABLE === 'undefined' || !FRIEND_2022_TREADMILL_TABLE[sex]) {
    return { available: false, p50: 35.3, p70: 40.9, p90: 50.8, ageGroup: '40–49', sex };
  }
  const rows = FRIEND_2022_TREADMILL_TABLE[sex];
  const row = rows.find(r => age >= r.minAge && age <= r.maxAge) || (age >= rows[rows.length - 1].minAge ? rows[rows.length - 1] : rows[0]);
  return { available: true, p50: row.values[2], p70: row.values[3], p90: row.values[4], ageGroup: row.label, sex };
}

/** @param {Array<{ dateISO: string, value: number }>} samples @param {number} [tau=14] */
function evoEwma_(samples, tau = 14) {
  if (!samples.length) return [];
  if (typeof computeTimeAwareEWMA === 'function') {
    const out = computeTimeAwareEWMA(samples.map(s => ({ date: s.dateISO, value: s.value })), tau);
    if (out.length === samples.length) return out.map(o => Number(o.ewma.toFixed(2)));
  }
  return computeEWMA(samples.map(s => s.value), 0.35).map((v, i) => (v !== null ? v : samples[i].value));
}

/** @param {string} a @param {string} b */
function daysBetweenISO_(a, b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return 0;
  return Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);
}

/** @param {Array<string>} dates */
function sessionsPerWeek_(dates) {
  const uniq = Array.from(new Set(dates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort();
  if (uniq.length <= 1) return uniq.length;
  const spanW = Math.max(1, (new Date(uniq[uniq.length - 1] + 'T12:00:00').getTime() - new Date(uniq[0] + 'T12:00:00').getTime()) / (7 * 86400000));
  return Number((uniq.length / spanW).toFixed(1));
}

/**
 * Pure context-event detector for Evolution curves (pauses, pace shifts, vagal alerts, load spikes, bio hydration/visceral).
 * @param {Array<{ firstISO?: string, dateISO: string, label: string, gapFromPrevDays?: number, tonnage?: number, weight?: number | null, visceral?: number | null }>} points
 * @param {{ domain: 'strength' | 'cardio' | 'bio', hiitSessions?: Array<HiitSession>, pauseThresholdDays?: number }} opts
 */
function detectEvolutionContextEvents(points, opts) {
  const pts = Array.isArray(points) ? points : [];
  const cfg = opts || { domain: 'strength' };
  const defaultPause = cfg.domain === 'bio' ? 15 : 8;
  const pauseMin = Number(cfg.pauseThresholdDays) > 0 ? Number(cfg.pauseThresholdDays) : defaultPause;
  /** @type {Map<number, { index: number, dateISO: string, label: string, kind: 'pause' | 'pace' | 'vagal' | 'load_spike' | 'hydration' | 'visceral_up' | 'visceral_down', tone: 'emerald' | 'amber' | 'blue', shortTag: string, detail: string, prio: number }>} */
  const byIdx = new Map();
  const put = (/** @type {number} */ idx, /** @type {'pause' | 'pace' | 'vagal' | 'load_spike' | 'hydration' | 'visceral_up' | 'visceral_down'} */ kind, /** @type {'emerald' | 'amber' | 'blue'} */ tone, /** @type {string} */ shortTag, /** @type {string} */ detail, /** @type {number} */ prio) => {
    const pt = pts[idx];
    if (!pt) return;
    const prev = byIdx.get(idx);
    if (!prev || prio > prev.prio) byIdx.set(idx, { index: idx, dateISO: pt.dateISO, label: pt.label, kind, tone, shortTag, detail, prio });
  };

  pts.forEach((pt, i) => {
    if (i > 0 && Number(pt.gapFromPrevDays) >= pauseMin) {
      const d = Math.round(Number(pt.gapFromPrevDays));
      const msg = cfg.domain === 'bio' ? `Retorno após ${d} dias sem pesagem` : `Retorno após pausa de ${d} dias sem treino`;
      put(i, 'pause', 'amber', `Pausa ${d}d`, msg, cfg.domain === 'bio' ? 2 : 3);
    }
  });

  if (cfg.domain === 'strength') {
    let tonSum = 0, tonCnt = 0;
    pts.forEach((pt, i) => {
      const t = Number(pt.tonnage) || 0;
      if (i >= 2 && tonCnt >= 2 && t > 0) {
        const avg = tonSum / tonCnt;
        const pct = avg > 0 ? Math.round(((t - avg) / avg) * 100) : 0;
        if (pct >= 30) put(i, 'load_spike', 'amber', `Carga +${pct}%`, `Pico de volume (+${pct}% acima da média recente)`, 1);
      }
      if (t > 0) { tonSum += t; tonCnt++; }
    });
  } else if (cfg.domain === 'bio') {
    let prevVisc = /** @type {number | null} */ (null);
    pts.forEach((pt, i) => {
      if (i > 0) {
        const prev = pts[i - 1];
        const gap = Number(pt.gapFromPrevDays) || daysBetweenISO_(prev.dateISO, pt.dateISO);
        const w = Number(pt.weight), pw = Number(prev.weight);
        if (gap >= 0 && gap <= 2 && w > 0 && pw > 0) {
          const dw = Number((w - pw).toFixed(1));
          if (Math.abs(dw) >= 1.2) {
            put(i, 'hydration', 'amber', `H2O ${fmtSgn_(dw)}kg`, `Oscilação rápida de peso (${fmtSgn_(dw)} kg em ${Math.max(1, Math.round(gap))}d) — provável variação de água/sal.`, 4);
          }
        }
      }
      const v = pt.visceral !== null && pt.visceral !== undefined ? Number(pt.visceral) : NaN;
      if (Number.isFinite(v) && v > 0) {
        if (prevVisc !== null) {
          if (prevVisc < 10 && v >= 10) {
            put(i, 'visceral_up', 'amber', 'Visceral ≥10', `Gordura visceral cruzou para nível ${Math.round(v)} (meta < 10).`, 3);
          } else if (prevVisc >= 10 && v < 10) {
            put(i, 'visceral_down', 'emerald', 'Visceral <10', `Gordura visceral voltou para zona saudável (nível ${Math.round(v)}).`, 3);
          }
        }
        prevVisc = v;
      }
    });
  } else if (cfg.domain === 'cardio' && Array.isArray(cfg.hiitSessions) && cfg.hiitSessions.length) {
    const hiit = cfg.hiitSessions.filter(s => s && s.dateISO).slice().sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)));
    const matchPointIdx = (/** @type {string} */ iso) => {
      for (let idx = 0; idx < pts.length; idx++) {
        const p = pts[idx];
        const lo = p.firstISO || p.dateISO;
        if (iso >= lo && iso <= p.dateISO) return idx;
      }
      let bestIdx = -1, bestDist = 4;
      pts.forEach((p, idx) => {
        const dEnd = Math.abs(daysBetweenISO_(iso, p.dateISO));
        const dStart = p.firstISO ? Math.abs(daysBetweenISO_(iso, p.firstISO)) : dEnd;
        const dist = Math.min(dEnd, dStart);
        if (dist <= bestDist) { bestDist = dist; bestIdx = idx; }
      });
      return bestIdx;
    };
    let prevSpd = /** @type {number | null} */ (null);
    hiit.forEach(s => {
      const iso = String(s.dateISO).slice(0, 10);
      const idx = matchPointIdx(iso);
      const spd = Number(s.speedTiro);
      if (idx >= 0) {
        const hrr = typeof normalizeHrr60 === 'function' ? normalizeHrr60(s) : null;
        if (hrr && hrr.isAlert && hrr.dropBpm !== null) {
          put(idx, 'vagal', 'amber', `HRR ${Math.round(hrr.dropBpm)}`, `Coração cansado no 4x4 (queda ${Math.round(hrr.dropBpm)} bpm em 1 min)`, 4);
        }
        if (prevSpd !== null && Number.isFinite(spd) && spd > 0) {
          const ds = Number((spd - prevSpd).toFixed(1));
          if (Math.abs(ds) >= 0.5) {
            put(idx, 'pace', ds > 0 ? 'emerald' : 'amber', `${fmtSgn_(ds)} km/h`, `Ritmo 4x4 mudou para ${fmtBr_(spd)} km/h (${fmtSgn_(ds)})`, 2);
          }
        }
      }
      if (Number.isFinite(spd) && spd > 0) prevSpd = spd;
    });
  }

  return Array.from(byIdx.values()).sort((a, b) => a.index - b.index).map(({ prio, ...ev }) => { void prio; return ev; });
}

/**
 * Strength evolution: Relative Strength Index (Base 100) in general mode; e1RM in machine mode.
 * @param {Array<HypertrophySession> | null | undefined} hipCurr
 * @param {string} selectedMachine
 * @param {string} periodKey
 */
function buildStrengthEvolutionSeries(hipCurr, selectedMachine, periodKey) {
  const sessions = (Array.isArray(hipCurr) ? hipCurr : []).filter(s => s && s.dateISO).slice()
    .sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)));
  const machine = String(selectedMachine || '').trim();
  const est = (/** @type {string} */ m, /** @type {number} */ w, /** @type {number} */ r, /** @type {number | null | undefined} */ rir) =>
    r > 0 ? (typeof estimateExercise1RM === 'function' ? Number(estimateExercise1RM(m, w, r, rir)) || 0 : (w > 0 ? Number(estimate1RM(w, r, rir)) || 0 : 0)) : 0;

  if (machine) {
    const low = machine.toLowerCase();
    /** @type {Array<{ dateISO: string, label: string, weight: number, reps: number, tonnage: number, peak1RM: number, isPR: boolean }>} */
    const raw = [];
    let best = 0;
    sessions.forEach(sess => {
      const mSets = (Array.isArray(sess.sets) ? sess.sets : []).filter(st => String(st && st.machine || '').trim().toLowerCase() === low);
      if (!mSets.length) return;
      let bRM = 0, bW = 0, bR = 0, ton = 0;
      mSets.forEach(st => {
        const w = Number(st.weight) || 0, r = Number(st.reps) || 0;
        ton += w * r;
        const rm = est(machine, w, r, st.rir);
        if (rm > bRM || (rm === bRM && w > bW)) { bRM = rm; bW = w; bR = r; }
      });
      if (bRM <= 0) return;
      const isPR = raw.length > 0 && bRM > best + 0.05;
      if (bRM > best) best = bRM;
      const iso = String(sess.dateISO).slice(0, 10);
      raw.push({ dateISO: iso, label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, weight: bW, reps: bR, tonnage: Math.round(ton), peak1RM: Number(bRM.toFixed(1)), isPR });
    });
    const ew = evoEwma_(raw.map(p => ({ dateISO: p.dateISO, value: p.peak1RM })));
    const points = raw.map((p, i) => ({
      dateISO: p.dateISO, label: p.label, rawValue: p.peak1RM, ewmaValue: Number((ew[i] ?? p.peak1RM).toFixed(1)),
      weight: p.weight, reps: p.reps, tonnage: p.tonnage, isPR: p.isPR, prCount: p.isPR ? 1 : 0, machinesCount: 1, sessionsCount: 1, isEstimated: false,
      gapFromPrevDays: i > 0 ? daysBetweenISO_(raw[i - 1].dateISO, p.dateISO) : 0
    }));
    const events = detectEvolutionContextEvents(points, { domain: 'strength' });
    const f = points[0]?.ewmaValue ?? null, l = points[points.length - 1]?.ewmaValue ?? null;
    return {
      mode: 'machine', machine, points, events, granularityLabel: `Eixo X: Por Sessão (${points.length} reg.)`, degraded: false,
      firstValue: f, latestValue: l, peakValue: points.length ? Math.max(...points.map(p => p.rawValue)) : null,
      deltaKg: f !== null && l !== null ? Number((l - f).toFixed(1)) : null,
      deltaPct: f && l !== null ? Number((((l - f) / f) * 100).toFixed(1)) : null,
      totalPRs: points.filter(p => p.isPR).length, sessionsCount: points.length, sessionsPerWeek: sessionsPerWeek_(points.map(p => p.dateISO))
    };
  }

  const smart = resolveSmartPeriodBuckets(sessions, 'dateISO', periodKey);
  /** @type {Record<string, number>} */
  const baseByM = {};
  /** @type {Record<string, number>} */
  const bestByM = {};
  /** @type {Array<{ dateISO: string, firstISO: string, label: string, rawValue: number, prCount: number, machinesCount: number, tonnage: number, sessionsCount: number }>} */
  const rows = [];
  smart.buckets.forEach(b => {
    /** @type {Record<string, number>} */
    const bBest = {};
    let tonSum = 0, lastISO = '', firstISO = '';
    b.records.forEach(sess => {
      const iso = String(sess.dateISO || '').slice(0, 10);
      if (iso && (!firstISO || iso < firstISO)) firstISO = iso;
      if (iso > lastISO) lastISO = iso;
      tonSum += Number(sess.tonnage) || 0;
      (Array.isArray(sess.sets) ? sess.sets : []).forEach(st => {
        const m = String(st && st.machine || '').trim(), k = m.toLowerCase();
        if (!k) return;
        const rm = est(m, Number(st.weight) || 0, Number(st.reps) || 0, st.rir);
        if (rm > 0 && (!bBest[k] || rm > bBest[k])) bBest[k] = rm;
      });
    });
    const keys = Object.keys(bBest);
    if (!keys.length) return;
    let rSum = 0, prs = 0;
    keys.forEach(k => {
      const rm = bBest[k];
      if (!baseByM[k]) { baseByM[k] = bestByM[k] = rm; rSum += 100; }
      else {
        rSum += (rm / baseByM[k]) * 100;
        if (rm > bestByM[k] + 0.05) { prs++; bestByM[k] = rm; }
      }
    });
    rows.push({ dateISO: lastISO, firstISO: firstISO || lastISO, label: b.label, rawValue: Number((rSum / keys.length).toFixed(1)), prCount: prs, machinesCount: keys.length, tonnage: Math.round(tonSum / Math.max(1, b.records.length)), sessionsCount: b.records.length });
  });

  const ew = evoEwma_(rows.map(r => ({ dateISO: r.dateISO, value: r.rawValue })));
  const points = rows.map((p, i) => ({
    ...p, ewmaValue: Number((ew[i] ?? p.rawValue).toFixed(1)), weight: null, reps: null, isPR: p.prCount > 0, isEstimated: false,
    gapFromPrevDays: i > 0 ? daysBetweenISO_(rows[i - 1].dateISO, p.firstISO) : 0
  }));
  const events = detectEvolutionContextEvents(points, { domain: 'strength' });
  const f = points[0]?.ewmaValue ?? null, l = points[points.length - 1]?.ewmaValue ?? null;
  return {
    mode: 'general', machine: '', points, events, granularityLabel: smart.granularityLabel, degraded: smart.degraded,
    firstValue: f, latestValue: l, peakValue: points.length ? Math.max(...points.map(p => p.rawValue)) : null,
    deltaKg: null, deltaPct: f && l !== null ? Number((l - f).toFixed(1)) : null,
    totalPRs: points.reduce((a, p) => a + p.prCount, 0), sessionsCount: sessions.length,
    sessionsPerWeek: sessionsPerWeek_(sessions.map(s => String(s.dateISO || '').slice(0, 10)))
  };
}

/**
 * @param {ReturnType<typeof buildStrengthEvolutionSeries>} series
 * @param {Array<HypertrophySession> | null | undefined} hipCurr
 * @param {Array<HypertrophySession> | null | undefined} allHip
 * @param {string} selectedMachine
 */
function computeStrengthVerdict(series, hipCurr, allHip, selectedMachine) {
  const stagAll = typeof detectMachineStagnation === 'function' ? detectMachineStagnation(allHip || hipCurr || [], 3) : [];
  const machine = String(selectedMachine || '').trim();
  const stagThis = machine ? stagAll.find(m => m.machine.toLowerCase() === machine.toLowerCase()) || null : null;

  if (!series || series.points.length < 2 || series.deltaPct === null) {
    const cnt = series ? series.sessionsCount : 0;
    return {
      status: 'collecting', tone: 'blue', badge: 'Coletando dados',
      headline: machine ? `Registre mais 1 treino de ${machine} para ver a tendência.` : 'Registre ao menos 2 treinos de força no período.',
      detail: cnt === 1 ? '1 sessão registrada — a próxima já libera sua curva.' : 'Nenhuma sessão de força neste período.',
      shortSummary: cnt > 0 ? `${cnt} treino` : 'Sem dados',
      signals: [
        { label: 'Força Geral', value: cnt > 0 ? 'Base inicial' : '—', status: 'Aguardando 2º treino', tone: 'blue' },
        { label: 'Recordes', value: '0 PRs', status: 'Início', tone: 'blue' },
        { label: 'Ritmo', value: `${cnt}x`, status: 'No período', tone: 'blue' }
      ]
    };
  }

  const d = series.deltaPct;
  const sysStag = !machine && stagAll.length >= 3;
  let status = 'stable', tone = 'blue', badge = 'Estável', headline = '', detail = '';
  if (sysStag) {
    status = 'attention'; tone = 'amber'; badge = 'Atenção';
    headline = `Platô em ${stagAll.length} máquinas — alivie o volume por 1 semana.`;
    detail = `Força em ${fmtSgn_(d)}%, com ${stagAll.length} exercícios travados há 3 sessões.`;
  } else if (stagThis) {
    status = 'attention'; tone = 'amber'; badge = 'Atenção';
    headline = `${machine} travou há 3 sessões — aplique o próximo ajuste.`;
    detail = `Sugestão: ${stagThis.actionHint}.`;
  } else if (d >= 2.0) {
    status = 'up'; tone = 'emerald'; badge = 'Evoluindo';
    headline = machine ? `Força em ${machine} subiu ${fmtSgn_(d)}% no período.` : `Força geral subiu ${fmtSgn_(d)}% (cada máquina vs. ela mesma).`;
    detail = series.totalPRs > 0 ? `${series.totalPRs} recorde(s) pessoal(is) no período.` : 'Progressão limpa sem ruído entre dias leves e pesados.';
  } else if (d <= -2.0) {
    status = 'attention'; tone = 'amber'; badge = 'Atenção';
    headline = `Força recuou ${fmtBr_(Math.abs(d))}% no período.`;
    detail = 'Confira sono, cansaço acumulado ou pausa recente.';
  } else {
    headline = machine ? `${machine} firme (${fmtSgn_(d)}%) — busque +1 rep limpa.` : `Força firme (${fmtSgn_(d)}%) — siga buscando +1 rep ou +5 kg.`;
    detail = series.totalPRs > 0 ? `${series.totalPRs} marca(s) nova(s) no período.` : 'Oscilação normal entre treinos (±2%).';
  }

  const last = series.points[series.points.length - 1];
  const dTone = d >= 2 ? 'emerald' : (d <= -2 ? 'amber' : 'blue');
  let signals;
  if (machine) {
    const eq = typeof classifyMachineEquipmentType === 'function' ? classifyMachineEquipmentType(machine) : 'machine';
    const next = (typeof computeProgressionStep === 'function' && last.weight !== null && last.reps !== null)
      ? computeProgressionStep(last.weight, last.reps, { equipmentType: eq }) : null;
    signals = [
      { label: 'Força (1RM)', value: `${fmtBr_(last.rawValue)} kg`, status: `${fmtSgn_(d)}%`, tone: dTone },
      { label: 'Última Série', value: last.weight !== null ? `${last.weight}kg × ${last.reps}` : '—', status: `PR ${fmtBr_(series.peakValue || last.rawValue)} kg`, tone: 'emerald' },
      { label: 'Próximo Alvo', value: next ? `${next.weight}kg × ${next.reps}` : 'Manter', status: stagThis ? 'Platô (3 sess.)' : (next ? next.badge : 'Firme'), tone: stagThis ? 'amber' : 'blue' }
    ];
  } else {
    signals = [
      { label: 'Força Geral', value: `${fmtSgn_(d)}%`, status: d >= 2 ? 'Subindo' : (d <= -2 ? 'Em queda' : 'Firme'), tone: dTone },
      { label: 'Recordes PR', value: `${series.totalPRs} PR${series.totalPRs === 1 ? '' : 's'}`, status: series.totalPRs > 0 ? 'Batendo marcas' : 'Em construção', tone: series.totalPRs > 0 ? 'emerald' : 'blue' },
      { label: 'Ritmo', value: `${fmtBr_(series.sessionsPerWeek)}/sem`, status: series.sessionsPerWeek >= 2.5 ? 'Consistente' : 'Pode subir', tone: series.sessionsPerWeek >= 2.5 ? 'emerald' : 'amber' }
    ];
  }
  return { status, tone, badge, headline, detail, shortSummary: `${fmtSgn_(d)}%`, signals };
}

/**
 * Homogeneous VO2max series across 4x4 + Zone 2 (Garmin-only when >=2 Garmin readings exist).
 * @param {Array<HiitSession> | null | undefined} hiitCurr
 * @param {Array<Z2Session> | null | undefined} z2Curr
 * @param {string} periodKey
 * @param {Partial<UserProfile> | null | undefined} profileInput
 */
function buildCardioVo2EvolutionSeries(hiitCurr, z2Curr, periodKey, profileInput) {
  /** @type {Partial<UserProfile>} */
  const profile = typeof sanitizeUserProfile === 'function' ? sanitizeUserProfile(profileInput || getUserProfile()) : { birthYear: 1986, sex: 'M', restingHr: 51, maxHr: 192 };
  const hiit = Array.isArray(hiitCurr) ? hiitCurr : [];
  const z2 = Array.isArray(z2Curr) ? z2Curr : [];
  const readG = (/** @type {string | undefined} */ n) => typeof parseGarminVo2FromNotes === 'function' ? parseGarminVo2FromNotes(n || '') : null;

  /** @type {Array<{ dateISO: string, vo2: number, runType: string }>} */
  const gArr = [];
  /** @type {Array<{ dateISO: string, vo2: number, runType: string }>} */
  const aArr = [];
  hiit.forEach(s => {
    if (!s || !s.dateISO) return;
    const iso = String(s.dateISO).slice(0, 10), gv = readG(s.notes);
    if (gv !== null && gv > 15 && gv < 90) gArr.push({ dateISO: iso, vo2: Number(gv.toFixed(1)), runType: '4x4' });
    if (typeof computeOperationalVO2 === 'function' && Number(s.speedTiro) > 0) {
      const op = computeOperationalVO2(Number(s.speedTiro), Number(s.fcFinal) || 168, profile);
      if (op && op.vo2MaxEst > 15) aArr.push({ dateISO: iso, vo2: Number(op.vo2MaxEst.toFixed(1)), runType: '4x4' });
    }
  });
  z2.forEach(s => {
    if (!s || !s.dateISO) return;
    const gv = readG(s.notes);
    if (gv !== null && gv > 15 && gv < 90) gArr.push({ dateISO: String(s.dateISO).slice(0, 10), vo2: Number(gv.toFixed(1)), runType: 'Z2' });
  });
  gArr.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  aArr.sort((a, b) => a.dateISO.localeCompare(b.dateISO));

  /** @type {'garmin' | 'estimated' | 'none'} */
  let source = 'none';
  let chosen = /** @type {typeof gArr} */ ([]);
  if (gArr.length >= 2 || (gArr.length === 1 && !aArr.length)) { source = 'garmin'; chosen = gArr; }
  else if (aArr.length) { source = 'estimated'; chosen = aArr; }

  const smart = resolveSmartPeriodBuckets(chosen, 'dateISO', periodKey);
  const rows = smart.buckets.map(b => {
    const avg = b.records.reduce((a, r) => a + r.vo2, 0) / b.records.length;
    const has4 = b.records.some(r => r.runType === '4x4'), hasZ = b.records.some(r => r.runType === 'Z2');
    return {
      firstISO: b.records[0].dateISO, dateISO: b.records[b.records.length - 1].dateISO, label: b.label, rawValue: Number(avg.toFixed(1)),
      count: b.records.length, typeTag: has4 && hasZ ? '4x4 + Z2' : (has4 ? '4x4' : 'Zona 2'), isEstimated: source === 'estimated'
    };
  });
  const ew = evoEwma_(rows.map(r => ({ dateISO: r.dateISO, value: r.rawValue })));
  let best = 0;
  const points = rows.map((r, i) => {
    const isPR = i > 0 && r.rawValue > best + 0.05;
    if (r.rawValue > best) best = r.rawValue;
    return { ...r, ewmaValue: Number((ew[i] ?? r.rawValue).toFixed(1)), isPR, gapFromPrevDays: i > 0 ? daysBetweenISO_(rows[i - 1].dateISO, r.firstISO) : 0 };
  });
  const events = detectEvolutionContextEvents(points, { domain: 'cardio', hiitSessions: hiit });

  const firstVo2 = points[0]?.rawValue ?? null, latestVo2 = points[points.length - 1]?.rawValue ?? null;
  const firstEw = points[0]?.ewmaValue ?? null, latestEw = points[points.length - 1]?.ewmaValue ?? null;
  const age = typeof computeAgeFromBirthYear === 'function' ? computeAgeFromBirthYear(profile.birthYear ?? 1986) : 40;
  return {
    source, points, events, granularityLabel: smart.granularityLabel, degraded: smart.degraded,
    garminCount: gArr.length, acsmCount: aArr.length, hiitCount: hiit.length, z2Count: z2.length,
    firstVo2, latestVo2, peakVo2: points.length ? Math.max(...points.map(p => p.rawValue)) : null,
    firstEwma: firstEw, latestEwma: latestEw,
    deltaEwma: firstEw !== null && latestEw !== null ? Number((latestEw - firstEw).toFixed(1)) : null,
    deltaRaw: firstVo2 !== null && latestVo2 !== null ? Number((latestVo2 - firstVo2).toFixed(1)) : null,
    friend: latestVo2 !== null && typeof lookupFriend2022Vo2Percentile === 'function' ? lookupFriend2022Vo2Percentile(latestVo2, age, profile.sex) : null,
    friendBands: getFriend2022ReferenceBands(profile)
  };
}

/**
 * @param {ReturnType<typeof buildCardioVo2EvolutionSeries>} series
 * @param {Array<HiitSession> | null | undefined} hiitCurr
 * @param {Array<Z2Session> | null | undefined} z2Curr
 * @param {Partial<UserProfile> | null | undefined} profileInput
 */
function computeCardioVerdict(series, hiitCurr, z2Curr, profileInput) {
  void z2Curr; void profileInput;
  const hiit = (Array.isArray(hiitCurr) ? hiitCurr : []).filter(s => s && s.dateISO).slice()
    .sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)));
  const firstH = hiit[0] || null, lastH = hiit[hiit.length - 1] || null;
  const hrr = lastH && typeof normalizeHrr60 === 'function' ? normalizeHrr60(lastH) : null;
  const drop = hrr && hrr.dropBpm !== null ? Math.round(hrr.dropBpm) : (lastH && Number.isFinite(Number(lastH.dropBpm)) ? Math.round(Number(lastH.dropBpm)) : null);
  const vagal = Boolean(hrr && hrr.isAlert);
  const spdNow = lastH && Number.isFinite(Number(lastH.speedTiro)) ? Number(lastH.speedTiro) : null;
  const spdD = hiit.length >= 2 && firstH && lastH ? Number((Number(lastH.speedTiro) - Number(firstH.speedTiro)).toFixed(1)) : null;

  const pct = series?.friend?.available ? series.friend.percentile : null;
  const rank = pct !== null ? (pct >= 55 ? `Top ${Math.max(1, 100 - pct)}%` : `P${pct} FRIEND`) : (series?.source === 'estimated' ? 'Est. 4x4' : 'Garmin');
  const spdSig = { label: 'Ritmo 4x4', value: spdNow !== null ? `${fmtBr_(spdNow)} km/h` : 'Sem 4x4', status: spdD !== null ? `${fmtSgn_(spdD)} (1ª→últ.)` : `${hiit.length}x`, tone: spdD !== null ? (spdD >= 0 ? 'emerald' : 'amber') : 'blue' };
  const hrrSig = { label: 'Coração 1 min', value: drop !== null ? `${drop} bpm` : '—', status: drop === null ? 'Sem 4x4' : (vagal ? 'Cansado' : (drop >= 25 ? 'Ótima (≥25)' : 'Saudável')), tone: drop === null ? 'blue' : (vagal ? 'amber' : 'emerald') };

  if (!series || series.points.length < 2 || series.deltaEwma === null || series.latestVo2 === null) {
    const v = series?.latestVo2 !== null && series?.latestVo2 !== undefined ? `${series.source === 'estimated' ? '~' : ''}${fmtBr_(series.latestVo2)}` : '—';
    return {
      status: 'collecting', tone: 'blue', badge: 'Coletando dados',
      headline: 'Registre ao menos 2 corridas com VO2 para ver a tendência.',
      detail: series?.points.length === 1 ? `Último VO2: ${v} ml/kg (${rank}).` : 'Importe seu .fit do Garmin ou registre sessões 4x4.',
      shortSummary: series?.latestVo2 != null ? `VO2 ${v}` : 'Sem dados',
      signals: [{ label: 'Fôlego (VO2)', value: v, status: rank, tone: 'blue' }, spdSig, hrrSig]
    };
  }

  const d = series.deltaEwma, pre = series.source === 'estimated' ? '~' : '';
  let status = 'stable', tone = 'blue', badge = 'Estável', headline = '', detail = '';
  if (vagal) {
    status = 'attention'; tone = 'amber'; badge = 'Atenção';
    headline = `Coração cansado após o esforço (queda de ${drop} bpm em 1 min).`;
    detail = `VO2 em ${pre}${fmtBr_(series.latestVo2)} ml/kg (${fmtSgn_(d)}). Priorize sono e mantenha a velocidade.`;
  } else if (d >= 0.5) {
    status = 'up'; tone = 'emerald'; badge = 'Evoluindo';
    headline = `Fôlego subiu ${fmtSgn_(d)} ml/kg na tendência (${pre}${fmtBr_(series.latestVo2)} ml/kg).`;
    detail = `Série homogênea ${series.source === 'garmin' ? 'Garmin (4x4 + Z2)' : 'estimativa 4x4'} • ${rank}.`;
  } else if (d <= -0.5) {
    status = 'attention'; tone = 'amber'; badge = 'Atenção';
    headline = `Tendência de VO2 recuou ${fmtBr_(Math.abs(d))} ml/kg (${fmtBr_(series.firstVo2 || 0)} → ${fmtBr_(series.latestVo2)}).`;
    detail = 'Reforce corridas leves em Zona 2 real sem passar para limiar.';
  } else {
    headline = `Fôlego estável em ${pre}${fmtBr_(series.latestVo2)} ml/kg (${fmtSgn_(d)}).`;
    detail = `Oscilação dentro do ruído normal (±0,5 ml/kg) • ${rank}.`;
  }
  return {
    status, tone, badge, headline, detail, shortSummary: `${pre}${fmtBr_(series.latestVo2)} (${fmtSgn_(d)})`,
    signals: [{ label: 'Fôlego (VO2)', value: `${pre}${fmtBr_(series.latestVo2)}`, status: rank, tone: d >= 0.5 ? 'emerald' : (d <= -0.5 ? 'amber' : 'blue') }, spdSig, hrrSig]
  };
}

/** @param {Array<BioEntry> | null | undefined} bioCurr @param {string} periodKey */
function buildBodyRecompEvolutionSeries(bioCurr, periodKey) {
  const valid = (Array.isArray(bioCurr) ? bioCurr : []).filter(b => b && b.date && Number(b.weight) > 0 && Number(b.muscle) > 0 && Number(b.fat) > 0)
    .slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const smart = resolveSmartPeriodBuckets(valid, 'date', periodKey);
  const rows = smart.buckets.map(b => {
    const avg = (/** @type {(r: BioEntry) => number} */ fn) => b.records.reduce((a, r) => a + fn(r), 0) / b.records.length;
    const w = avg(r => Number(r.weight)), m = avg(r => Number(r.muscle)), f = avg(r => Number(r.fat)), v = avg(r => Number(r.visceral) || 0);
    return {
      firstISO: String(b.records[0].date).slice(0, 10),
      dateISO: String(b.records[b.records.length - 1].date).slice(0, 10), label: b.label,
      weight: Number(w.toFixed(1)), musclePct: Number(m.toFixed(1)), fatPct: Number(f.toFixed(1)),
      muscleKg: Number((w * m / 100).toFixed(2)), fatKg: Number((w * f / 100).toFixed(2)), visceral: v > 0 ? Number(v.toFixed(1)) : null
    };
  });
  const ewM = evoEwma_(rows.map(r => ({ dateISO: r.dateISO, value: r.muscleKg })));
  const ewF = evoEwma_(rows.map(r => ({ dateISO: r.dateISO, value: r.fatKg })));
  const points = rows.map((r, i) => ({
    ...r,
    ewmaMuscleKg: Number((ewM[i] ?? r.muscleKg).toFixed(2)),
    ewmaFatKg: Number((ewF[i] ?? r.fatKg).toFixed(2)),
    gapFromPrevDays: i > 0 ? daysBetweenISO_(rows[i - 1].dateISO, r.firstISO) : 0
  }));
  const events = detectEvolutionContextEvents(points, { domain: 'bio', pauseThresholdDays: 15 });
  const first = points[0] || null, latest = points[points.length - 1] || null;
  return {
    points, events, granularityLabel: smart.granularityLabel, degraded: smart.degraded, first, latest, count: valid.length,
    deltaMuscleKg: first && latest ? Number((latest.ewmaMuscleKg - first.ewmaMuscleKg).toFixed(2)) : null,
    deltaFatKg: first && latest ? Number((latest.ewmaFatKg - first.ewmaFatKg).toFixed(2)) : null
  };
}

/**
 * @param {ReturnType<typeof buildBodyRecompEvolutionSeries>} series
 * @param {Array<BioEntry> | null | undefined} bioCurr
 * @param {Partial<UserProfile> | null | undefined} profileInput
 */
function computeBodyRecompVerdict(series, bioCurr, profileInput) {
  void bioCurr; void profileInput;
  const lat = series?.latest || null;
  const visc = lat?.visceral != null ? Math.round(lat.visceral) : null;
  const vSig = { label: 'Visceral', value: visc !== null ? `Nível ${visc}` : '—', status: visc === null ? 'Sem leitura' : (visc < 10 ? 'Saudável (<10)' : 'Atenção (≥10)'), tone: visc === null ? 'blue' : (visc < 10 ? 'emerald' : 'amber') };

  if (!series || series.points.length < 2 || series.deltaMuscleKg === null || series.deltaFatKg === null || !lat) {
    return {
      status: 'collecting', tone: 'blue', badge: 'Coletando dados',
      headline: 'Registre ao menos 2 pesagens para ver sua recomposição.',
      detail: lat ? `Última: ${fmtBr_(lat.muscleKg)} kg músculo e ${fmtBr_(lat.fatKg)} kg gordura.` : 'Sem pesagens completas no período.',
      shortSummary: lat ? `${fmtBr_(lat.weight)} kg` : 'Sem dados',
      signals: [
        { label: 'Músculo', value: lat ? `${fmtBr_(lat.muscleKg)} kg` : '—', status: 'Base', tone: 'blue' },
        { label: 'Gordura', value: lat ? `${fmtBr_(lat.fatKg)} kg` : '—', status: 'Base', tone: 'blue' },
        vSig
      ]
    };
  }
  const dM = series.deltaMuscleKg, dF = series.deltaFatKg;
  let status = 'stable', tone = 'blue', badge = 'Estável', headline = 'Corpo estável — oscilações normais de água.', detail = `Tendência: ${fmtSgn_(dM, 2)} kg músculo e ${fmtSgn_(dF, 2)} kg gordura.`;
  if (dM >= 0.25 && dF <= -0.25) {
    status = 'recomp'; tone = 'emerald'; badge = 'Recomposição'; headline = 'Ganhando músculo e perdendo gordura ao mesmo tempo!';
  } else if (dM >= 0.25 && dF < 0.35) {
    status = 'lean_gain'; tone = 'emerald'; badge = 'Massa Limpa'; headline = `Músculo subindo (${fmtSgn_(dM, 2)} kg) com gordura controlada.`;
  } else if (dF <= -0.25 && dM > -0.30) {
    status = 'cutting'; tone = 'emerald'; badge = 'Secando Bem'; headline = `Gordura caindo (${fmtSgn_(dF, 2)} kg) preservando o músculo.`;
  } else if (dF >= 0.35 || dM <= -0.30) {
    status = 'attention'; tone = 'amber'; badge = 'Atenção';
    headline = dF >= 0.35 ? `Gordura subiu ${fmtSgn_(dF, 2)} kg na tendência.` : `Músculo recuou ${fmtBr_(Math.abs(dM), 2)} kg na tendência.`;
    detail = dM <= -0.30 ? 'Reforce proteína pós-treino e constância na força.' : 'Ajuste alimentação noturna e mantenha a Zona 2.';
  }
  return {
    status, tone, badge, headline, detail, shortSummary: `M ${fmtSgn_(dM)} / G ${fmtSgn_(dF)}`,
    signals: [
      { label: 'Músculo', value: `${fmtBr_(lat.ewmaMuscleKg)} kg`, status: `${fmtSgn_(dM, 2)} kg`, tone: dM >= 0.25 ? 'emerald' : (dM <= -0.30 ? 'amber' : 'blue') },
      { label: 'Gordura', value: `${fmtBr_(lat.ewmaFatKg)} kg`, status: `${fmtSgn_(dF, 2)} kg`, tone: dF <= -0.25 ? 'emerald' : (dF >= 0.35 ? 'amber' : 'blue') },
      vSig
    ]
  };
}

/** @param {any} h @param {any} c @param {any} b */
function buildDashboardExecutiveVerdict(h, c, b) {
  const s = (/** @type {any} */ v) => v || { badge: 'Sem dados', tone: 'blue', shortSummary: '—' };
  const hh = s(h), cc = s(c), bb = s(b);
  return [
    { key: 'hip', targetId: 'dashCardHipSection', title: 'Força', badge: hh.badge, tone: hh.tone, summary: hh.shortSummary || '—' },
    { key: 'cardio', targetId: 'dashCardCardioSection', title: 'Fôlego', badge: cc.badge, tone: cc.tone, summary: cc.shortSummary || '—' },
    { key: 'bio', targetId: 'dashCardBioSection', title: 'Corpo', badge: bb.badge, tone: bb.tone, summary: bb.shortSummary || '—' }
  ];
}

/** @param {any} ctx */
function buildHumanCockpitSummaries(ctx) {
  const c = ctx || {};
  const rd = c.readiness;
  const scoreLine = rd?.score == null ? 'Registre treinos para medir sua prontidão.'
    : (rd.tier === 'verde' ? 'Corpo pronto para treinar forte hoje.' : (rd.tier === 'amarelo' ? 'Treino normal — monitore cansaço e sono.' : 'Priorize recuperação ou treino leve hoje.'));

  let heatmapLine = 'Comece sua primeira semana ativa.';
  if (Array.isArray(c.heatmap?.days) && c.heatmap.days.length) {
    let aw = 0;
    for (let w = 0; w < 12; w++) if (c.heatmap.days.slice(w * 7, w * 7 + 7).some((/** @type {any} */ d) => d?.workouts > 0)) aw++;
    heatmapLine = aw > 0 ? `${aw} de 12 semanas ativas • ${aw >= 9 ? 'ritmo forte' : (aw >= 5 ? 'ritmo moderado' : 'retomando ritmo')}` : 'Nenhum treino nas últimas 12 semanas';
  }

  const r = c.radar;
  const radarLine = r?.totalSets > 0 && r.weakest
    ? ((r.maxCount > 0 && r.weakest.sets / r.maxCount >= 0.55) ? 'Equilibrado entre os grupos musculares.' : `Faltou atenção em: ${r.weakest.label}.`)
    : 'Aguardando sessões de força.';

  let ringsLine = 'Configure suas metas semanais.';
  if (c.weeklyRings) {
    const wr = c.weeklyRings, miss = [];
    const rf = Math.max(0, (Number(wr.forcaTarget) || 0) - (Number(wr.forcaCount) || 0));
    const rh = Math.max(0, (Number(wr.hiitTarget) || 0) - (Number(wr.hiitCount) || 0));
    const rz = Math.max(0, (Number(wr.z2MinTarget) || 0) - (Number(wr.z2Minutes) || 0));
    if (rf > 0) miss.push(`${rf} treino${rf > 1 ? 's' : ''} de Força`);
    if (rh > 0) miss.push(`${rh}x 4x4`);
    if (rz > 0) miss.push(`${rz} min de Zona 2`);
    ringsLine = !miss.length ? 'Semana fechada! Todas as metas batidas.' : `Falta para fechar a semana: ${miss.length > 1 ? `${miss.slice(0, -1).join(', ')} e ${miss[miss.length - 1]}` : miss[0]}.`;
  }

  let loadSummary = { badge: 'Sem dados', tone: 'blue', headline: 'Registre duração/esforço para acompanhar cansaço.', ratioPct: 0, varietyLabel: 'Aguardando', varietyTone: 'blue' };
  const ld = c.load, mr = c.morningReadiness;
  if (ld?.hasData) {
    const ratioPct = ld.fourWeekAvg > 0 ? Math.min(160, Math.round((ld.weekLoad / ld.fourWeekAvg) * 100)) : (ld.weekLoad > 0 ? 100 : 0);
    const dP = ld.deltaPctVs4w != null ? Number(ld.deltaPctVs4w) : null;
    const mono = ld.monotony != null ? Number(ld.monotony) : null;
    const varietyLabel = mono !== null && mono >= 2.0 ? 'Muito repetitiva (alerta)' : (mono !== null && mono >= 1.5 ? 'Um pouco repetitiva' : 'Boa variedade');
    const varietyTone = mono !== null && mono >= 2.0 ? 'amber' : (mono !== null && mono >= 1.5 ? 'blue' : 'emerald');
    let badge = 'Equilibrada', tone = 'emerald', headline = 'Semana no ponto certo — bem equilibrada.';
    if (mr?.tone === 'red') { badge = 'Atenção'; tone = 'amber'; headline = 'Sinais de cansaço matinal — alivie a carga.'; }
    else if ((dP !== null && dP >= 30) || (mono !== null && mono >= 2.0)) {
      badge = 'Subindo rápido'; tone = 'amber';
      headline = dP !== null && dP >= 30 ? `Semana ${Math.round(dP)}% acima da sua média — cuide da recuperação.` : 'Treinos muito repetitivos — alterne dias fortes e leves.';
    } else if (dP !== null && dP <= -30) { badge = 'Semana leve'; tone = 'blue'; headline = `Semana ${Math.round(Math.abs(dP))}% mais leve (boa para recuperar).`; }
    else if (dP === null) { badge = 'Em construção'; tone = 'blue'; headline = 'Calibrando sua média das últimas 4 semanas.'; }
    loadSummary = { badge, tone, headline, ratioPct, varietyLabel, varietyTone };
  }
  return { scoreLine, heatmapLine, radarLine, ringsLine, loadSummary };
}

/**
 * Translates Longevity 40+ benchmarks into plain-language traffic-light pills + overall verdict.
 * @param {ReturnType<typeof computeLongevityBenchmarks>} bm
 */
function buildHumanLongevitySummary(bm) {
  const s = bm.strength, c = bm.cardio, b = bm.body, f = bm.foundation;

  let strPill = { key: 'strength', title: 'Força', badge: 'Sem dados', tone: 'blue', humanLine: 'Registre treinos de força para medir.' };
  if (s.machinePeakIndexPct !== null) {
    if (s.machinePeakIndexPct >= 95) strPill = { key: 'strength', title: 'Força', badge: 'No auge', tone: 'emerald', humanLine: 'Perto do seu melhor pico histórico nas máquinas.' };
    else if (s.machinePeakIndexPct >= 85) strPill = { key: 'strength', title: 'Força', badge: 'Firme', tone: 'blue', humanLine: 'Bom nível — mantendo sua força funcional.' };
    else strPill = { key: 'strength', title: 'Força', badge: 'Abaixo', tone: 'amber', humanLine: 'Abaixo do seu melhor pico — retome a progressão.' };
  } else if (s.freeTrackedCount > 0) {
    strPill = { key: 'strength', title: 'Força', badge: 'Ativa', tone: 'blue', humanLine: 'Progresso acompanhado nos exercícios livres.' };
  }

  let carPill = { key: 'cardio', title: 'Fôlego', badge: 'Sem dados', tone: 'blue', humanLine: 'Registre corridas com VO2 para medir.' };
  const pct = c.friend && c.friend.available ? c.friend.percentile : null;
  const z2Pct = c.z2Compliance ? c.z2Compliance.realZ2Pct : null;
  if (c.vo2Max !== null) {
    if (pct !== null && pct >= 75 && (z2Pct === null || z2Pct >= 70)) {
      carPill = { key: 'cardio', title: 'Fôlego', badge: 'Excelente', tone: 'emerald', humanLine: `Top ${Math.max(1, 100 - pct)}% da idade com boa base aeróbica.` };
    } else if (pct !== null && pct >= 50) {
      carPill = { key: 'cardio', title: 'Fôlego', badge: z2Pct !== null && z2Pct < 70 ? 'Ajustar Z2' : 'Bom', tone: z2Pct !== null && z2Pct < 70 ? 'amber' : 'blue', humanLine: z2Pct !== null && z2Pct < 70 ? 'Bom VO2 — mantenha as rodagens mais leves na Z2.' : 'Acima da média da idade — siga firme.' };
    } else {
      carPill = { key: 'cardio', title: 'Fôlego', badge: 'Atenção', tone: 'amber', humanLine: 'Fôlego abaixo da meta — priorize 4x4 e Zona 2.' };
    }
  }

  let bodPill = { key: 'body', title: 'Reserva Muscular', badge: 'Sem dados', tone: 'blue', humanLine: 'Registre uma pesagem completa para avaliar.' };
  if (b.ffmi !== null) {
    const tgtAth = b.ffmiClass ? b.ffmiClass.targetAthlete : 20;
    const tier = b.ffmiClass ? b.ffmiClass.tier : '';
    if (b.visceral !== null && b.visceral >= 10) {
      bodPill = { key: 'body', title: 'Reserva Muscular', badge: 'Visceral alta', tone: 'amber', humanLine: `Gordura visceral em ${b.visceral} (meta < 10).` };
    } else if (tier === 'strong' || tier === 'advanced' || b.ffmi >= tgtAth) {
      bodPill = { key: 'body', title: 'Reserva Muscular', badge: 'Forte', tone: 'emerald', humanLine: 'Ótima reserva de músculo para longevidade 40+.' };
    } else if (tier === 'average' || b.ffmi >= tgtAth - 2) {
      bodPill = { key: 'body', title: 'Reserva Muscular', badge: 'Boa', tone: 'blue', humanLine: 'Reserva saudável — siga construindo massa magra.' };
    } else {
      bodPill = { key: 'body', title: 'Reserva Muscular', badge: 'Abaixo', tone: 'amber', humanLine: 'Reserva muscular baixa — foque em força e proteína.' };
    }
  }

  const missTxt = f.missingPillars.length ? f.missingPillars.join(', ') : '';
  const fndPill = f.status === 'complete'
    ? { key: 'foundation', title: 'Base 28d', badge: 'Completa', tone: 'emerald', humanLine: 'Panturrilha, core e posterior protegidos.' }
    : (f.status === 'partial'
      ? { key: 'foundation', title: 'Base 28d', badge: 'Parcial', tone: 'blue', humanLine: `Falta reforçar: ${missTxt}.` }
      : { key: 'foundation', title: 'Base 28d', badge: 'Atenção', tone: 'amber', humanLine: `Sem estímulo recente em: ${missTxt}.` });

  const pillars = [strPill, carPill, bodPill, fndPill];
  const active = pillars.filter(p => p.badge !== 'Sem dados');
  const strong = active.filter(p => p.tone === 'emerald');
  const warns = active.filter(p => p.tone === 'amber');
  let overall = { badge: 'Coletando', tone: 'blue', headline: 'Registre força, cardio e corpo para ver sua longevidade 40+.' };
  if (active.length) {
    if (!warns.length && strong.length >= 3) overall = { badge: 'Longevidade Forte', tone: 'emerald', headline: `${strong.length} de 4 pilares no nível alvo para sua idade.` };
    else if (warns.length >= 2) overall = { badge: 'Atenção', tone: 'amber', headline: `${warns.length} pilares pedem foco nos próximos treinos (${warns.map(w => w.title).join(' e ')}).` };
    else if (warns.length === 1) overall = { badge: '1 Ponto de Foco', tone: 'amber', headline: `Foco principal agora: ${warns[0].title} — ${warns[0].humanLine}` };
    else overall = { badge: 'No Caminho', tone: 'blue', headline: `${strong.length} pilar(es) no alvo e nenhum ponto crítico.` };
  }
  return { overall, pillars: { strength: strPill, cardio: carPill, body: bodPill, foundation: fndPill } };
}
