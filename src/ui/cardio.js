// @ts-check
/** @param {string} mode @param {boolean} [shouldSync] */
function switchCardioMode(mode, shouldSync = true) {
  appState.cardioMode = mode;
  const mod4x4 = document.getElementById('cardioModule-4x4');
  const modZ2 = document.getElementById('cardioModule-z2');
  const btn4x4 = document.getElementById('cardioBtn-4x4');
  const btnZ2 = document.getElementById('cardioBtn-z2');

  if (mod4x4 && modZ2 && btn4x4 && btnZ2) {
    if (mode === '4x4') {
      mod4x4.classList.remove('hidden');
      modZ2.classList.add('hidden');
      btn4x4.className = 'py-2.5 px-3 rounded-lg text-xs font-bold transition-ui active:scale-[0.97] bg-iosInput text-ringExercise border border-ringExercise/50 flex items-center justify-center gap-1.5';
      btnZ2.className = 'py-2.5 px-3 rounded-lg text-xs font-bold transition-ui active:scale-[0.97] text-zinc-400 hover:text-white flex items-center justify-center gap-1.5';
      btn4x4.setAttribute('aria-selected', 'true');
      btnZ2.setAttribute('aria-selected', 'false');
    } else {
      mod4x4.classList.add('hidden');
      modZ2.classList.remove('hidden');
      btnZ2.className = 'py-2.5 px-3 rounded-lg text-xs font-bold transition-ui active:scale-[0.97] bg-iosInput text-ringStand border border-ringStand/50 flex items-center justify-center gap-1.5';
      btn4x4.className = 'py-2.5 px-3 rounded-lg text-xs font-bold transition-ui active:scale-[0.97] text-zinc-400 hover:text-white flex items-center justify-center gap-1.5';
      btnZ2.setAttribute('aria-selected', 'true');
      btn4x4.setAttribute('aria-selected', 'false');
    }
  }
  if (typeof renderLiveHrPanel === 'function') renderLiveHrPanel();
  if (shouldSync) syncState();
}

/** @param {number | string} speedKmh */
function speedToPace(speedKmh) {
  const s = parseFloat(String(speedKmh));
  if (!Number.isFinite(s) || s <= 0) return '—';
  const totalSecPerKm = Math.round(3600 / s);
  const mins = Math.floor(totalSecPerKm / 60);
  const secs = totalSecPerKm % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs} min/km`;
}

/** @param {string} fieldId @param {number} delta */
function stepHiitField(fieldId, delta) {
  const el = getInputEl(fieldId);
  if (!el) return;
  const rawStr = String(el.value || '').trim();
  const seedStr = rawStr !== '' ? rawStr : String((el.dataset && el.dataset.lastValue) || '');
  const current = parseFloat(seedStr) || 0;
  const isInt = Number.isInteger(delta);
  const next = Math.max(0, current + delta);
  el.value = isInt ? String(Math.round(next)) : next.toFixed(1);
  if (HIIT_EDIT_FIELDS.includes(fieldId)) {
    appState.hiitDirty = true;
    if (fieldId === 'hiitSpeedTiro') {
      const b = document.getElementById('hiitAutoSuggestBadge');
      if (b) b.classList.add('hidden');
    }
  }
  updateHiitAnalysis();
  updateZ2Analysis();
  syncState();
}

function updateHiitAnalysis() {
  const rawSpeedTiro = getInputVal('hiitSpeedTiro');
  const rawSpeedDesc = getInputVal('hiitSpeedDesc');
  const rawFcMedia = getInputVal('hiitFcMedia');
  const rawFcFinal = getInputVal('hiitFcFinal');
  const rawHrr60 = getInputVal('hiitHrr60');

  const speedTiro = rawSpeedTiro !== '' ? parseFloat(rawSpeedTiro) : NaN;
  const speedDesc = rawSpeedDesc !== '' ? parseFloat(rawSpeedDesc) : NaN;
  const fcMedia = rawFcMedia !== '' ? parseInt(rawFcMedia, 10) : NaN;
  const fcFinal = rawFcFinal !== '' ? parseInt(rawFcFinal, 10) : NaN;
  const fcAfter60 = rawHrr60 !== '' ? parseInt(rawHrr60, 10) : NaN;

  const profile = typeof getUserProfile === 'function' ? getUserProfile() : null;
  const zones = typeof computeKarvonenZones === 'function'
    ? computeKarvonenZones(profile)
    : { hiitMin: 157, hiitMax: 176, hiitCeiling90: 167 };
  const activeHrrProto = (typeof getLiveHrrProtocol === 'function') ? getLiveHrrProtocol() : 'ativo';
  const evalHiit = typeof evaluateHiitSession === 'function'
    ? evaluateHiitSession({ speedTiro, fcMedia, fcFinal, hrr60: fcAfter60, fonte: 'manual', protocolo: activeHrrProto }, profile)
    : null;
  const vo2 = (Number.isFinite(speedTiro) && speedTiro > 0 && Number.isFinite(fcFinal) && fcFinal > 0 && typeof computeOperationalVO2 === 'function')
    ? computeOperationalVO2(speedTiro, fcFinal, profile)
    : { vo2Interval: 0, vo2MaxEst: 0 };

  const paceTiroEl = document.getElementById('hiitCalcPaceTiro');
  const paceDescEl = document.getElementById('hiitCalcPaceDesc');
  const dropBadgeEl = document.getElementById('hiitCalcDropBadge');
  const targetHrEl = document.getElementById('hiitTargetHrRange');
  const fcFinalTargetEl = document.getElementById('hiitFcFinalTarget');
  const vo2BadgeEl = document.getElementById('hiitVo2Badge');

  if (paceTiroEl) {
    const pt = speedToPace(speedTiro);
    paceTiroEl.textContent = pt;
    paceTiroEl.className = pt === '—'
      ? 'text-[11px] font-mono text-zinc-400 shrink-0'
      : 'text-[11px] font-mono font-bold text-ringExercise bg-ringExercise/10 px-1.5 py-0.5 rounded shrink-0';
  }
  if (paceDescEl) {
    const pd = speedToPace(speedDesc);
    paceDescEl.textContent = pd;
    paceDescEl.className = pd === '—'
      ? 'text-[11px] font-mono text-zinc-400 shrink-0'
      : 'text-[11px] font-mono font-bold text-ringStand bg-ringStand/10 px-1.5 py-0.5 rounded shrink-0';
  }
  if (dropBadgeEl) {
    dropBadgeEl.textContent = (evalHiit && evalHiit.dropBpm !== null)
      ? `Queda: ${evalHiit.dropBpm} bpm`
      : 'Queda: —';
  }
  if (targetHrEl) targetHrEl.textContent = `Alvo: ${zones.hiitMin}–${zones.hiitMax}`;
  if (fcFinalTargetEl) fcFinalTargetEl.textContent = `Meta < ${zones.hiitCeiling90}`;
  if (vo2BadgeEl) {
    if (vo2.vo2Interval > 0) {
      const age = profile && typeof computeAgeFromBirthYear === 'function' ? computeAgeFromBirthYear(profile.birthYear) : 40;
      const friend = typeof lookupFriend2022Vo2Percentile === 'function'
        ? lookupFriend2022Vo2Percentile(vo2.vo2MaxEst, age, (profile && profile.sex) || undefined)
        : null;
      const pctSuffix = friend && friend.available ? ` • P${friend.percentile} FRIEND` : '';
      vo2BadgeEl.textContent = `VO2máx est.: ${vo2.vo2MaxEst.toFixed(1).replace('.', ',')} ml/kg/min${pctSuffix}`;
    } else {
      vo2BadgeEl.textContent = 'VO2: aguardando dados';
    }
  }

  const card = document.getElementById('hiitDecisionCard');
  const title = document.getElementById('hiitDecisionTitle');
  const text = document.getElementById('hiitDecisionText');

  if (card && title && text && evalHiit) {
    /** @type {Record<string, { card: string, title: string }>} */
    const toneStyles = {
      emerald: {
        card: 'p-3 rounded-xl bg-iosEmerald/15 border border-iosEmerald/40 flex items-start gap-2.5',
        title: 'text-[11px] font-bold uppercase tracking-wider text-iosEmerald'
      },
      red: {
        card: 'p-3 rounded-xl bg-ringMove/15 border border-ringMove/40 flex items-start gap-2.5',
        title: 'text-[11px] font-bold uppercase tracking-wider text-ringMoveText'
      },
      blue: {
        card: 'p-3 rounded-xl bg-iosBlue/15 border border-iosBlue/40 flex items-start gap-2.5',
        title: 'text-[11px] font-bold uppercase tracking-wider text-iosBlue'
      },
      amber: {
        card: 'p-3 rounded-xl bg-iosAmber/15 border border-iosAmber/40 flex items-start gap-2.5',
        title: 'text-[11px] font-bold uppercase tracking-wider text-iosAmber'
      },
      neutral: {
        card: 'p-3 rounded-xl bg-white/5 border border-white/10 flex items-start gap-2.5',
        title: 'text-[11px] font-bold uppercase tracking-wider text-zinc-400'
      }
    };
    const st = toneStyles[evalHiit.tone] || toneStyles.neutral;
    card.className = st.card;
    title.className = st.title;
    title.textContent = evalHiit.title;
    text.textContent = evalHiit.recommendation;
  }
  if (typeof updateMotorReadinessUI === 'function') updateMotorReadinessUI();
}

function applyHiitSuggestionValue() {
  const el = getInputEl('hiitSpeedTiro');
  const val = el && el.dataset ? String(el.dataset.lastValue || '').trim() : '';
  if (!el || !val) return;
  el.value = val;
  appState.hiitDirty = true;
  const b = document.getElementById('hiitAutoSuggestBadge');
  if (b) b.classList.add('hidden');
  updateHiitAnalysis();
  syncState();
  if (typeof showToast === 'function') showToast(`Velocidade sugerida (${val.replace('.', ',')} km/h) aplicada.`);
}

/** @param {string} surface @param {boolean} [shouldSync] */
function setZone2Surface(surface, shouldSync = true) {
  const clean = surface === 'rua' ? 'rua' : 'esteira';
  appState.z2Surface = clean;

  const btnEst = document.getElementById('z2SurfaceBtn-esteira');
  const btnRua = document.getElementById('z2SurfaceBtn-rua');
  if (btnEst && btnRua) {
    btnEst.className = clean === 'esteira'
      ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringStand'
      : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnRua.className = clean === 'rua'
      ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-iosAmber'
      : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnEst.setAttribute('aria-selected', clean === 'esteira' ? 'true' : 'false');
    btnRua.setAttribute('aria-selected', clean === 'rua' ? 'true' : 'false');
  }

  const notesEl = getInputEl('z2Notes');
  if (notesEl && typeof formatZone2NotesWithSurface === 'function') {
    notesEl.value = formatZone2NotesWithSurface(notesEl.value, clean);
  }
  const subEl = document.getElementById('z2SurfaceSubLabel');
  if (subEl) {
    subEl.textContent = clean === 'rua' ? 'Corrida na Rua' : 'Esteira 1%';
  }

  updateZ2Analysis();
  if (typeof renderLiveHrPanel === 'function') renderLiveHrPanel();
  if (shouldSync) syncState();
}

function updateZ2Analysis() {
  const rawDist = getInputVal('z2Dist');
  const rawSpeed = getInputVal('z2Speed');
  const rawFc = getInputVal('z2Fc');
  const rawFc1 = getInputVal('z2FcFirstHalf');
  const rawFc2 = getInputVal('z2FcSecondHalf');
  const dist = rawDist !== '' ? parseFloat(rawDist) : NaN;
  const speed = rawSpeed !== '' ? parseFloat(rawSpeed) : NaN;
  const fcMedia = rawFc !== '' ? parseInt(rawFc, 10) : NaN;
  const fcFirstHalf = rawFc1 !== '' ? parseInt(rawFc1, 10) : null;
  const fcSecondHalf = rawFc2 !== '' ? parseInt(rawFc2, 10) : null;
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : null;
  const notesVal = getInputVal('z2Notes');
  const hasExplicitRuaNote = /\b(rua|outdoor|asfalto|parque|externa|estrada|trilha)\b/i.test(String(notesVal || ''));
  const hasExplicitEsteiraNote = /\b(esteira|treadmill|1%)\b/i.test(String(notesVal || ''));
  const detectedSurface = hasExplicitRuaNote
    ? 'rua'
    : (hasExplicitEsteiraNote ? 'esteira' : (appState.z2Surface === 'rua' ? 'rua' : 'esteira'));
  appState.z2Surface = detectedSurface;

  const btnEst = document.getElementById('z2SurfaceBtn-esteira');
  const btnRua = document.getElementById('z2SurfaceBtn-rua');
  if (btnEst && btnRua) {
    btnEst.className = detectedSurface === 'esteira'
      ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-ringStand'
      : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnRua.className = detectedSurface === 'rua'
      ? 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui bg-iosInput text-iosAmber'
      : 'px-3 py-2 rounded-md text-[11px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnEst.setAttribute('aria-selected', detectedSurface === 'esteira' ? 'true' : 'false');
    btnRua.setAttribute('aria-selected', detectedSurface === 'rua' ? 'true' : 'false');
  }
  const subEl = document.getElementById('z2SurfaceSubLabel');
  if (subEl) {
    subEl.textContent = detectedSurface === 'rua' ? 'Corrida na Rua' : 'Esteira 1%';
  }

  const paceEl = document.getElementById('z2CalcPace');
  const timeEl = document.getElementById('z2TotalTime');
  const rangeTxtEl = document.getElementById('z2KarvonenRangeText');
  const rangeBadgeEl = document.getElementById('z2KarvonenInputBadge');
  const efBadgeEl = document.getElementById('z2EfBadge');
  const cardEl = document.getElementById('z2DecisionCard');
  const titleEl = document.getElementById('z2DecisionTitle');
  const textEl = document.getElementById('z2DecisionText');

  const hasDistSpeed = Number.isFinite(dist) && dist > 0 && Number.isFinite(speed) && speed > 0;
  if (paceEl) paceEl.textContent = Number.isFinite(speed) && speed > 0 ? speedToPace(speed) : '—';
  if (timeEl) {
    timeEl.textContent = hasDistSpeed ? computeZone2Metrics(dist, speed).timeLabel : '—';
  }

  if (typeof computeZone2Efficiency === 'function') {
    const z2Eval = computeZone2Efficiency(speed, fcMedia, { fcFirstHalf, fcSecondHalf, notes: notesVal }, profile);
    if (rangeTxtEl) rangeTxtEl.textContent = `${z2Eval.z2Min} a ${z2Eval.z2Max} bpm`;
    if (rangeBadgeEl) rangeBadgeEl.textContent = `${z2Eval.z2Min}–${z2Eval.z2Max}`;
    if (efBadgeEl) {
      if (z2Eval.vTarget !== null) {
        const estTag = z2Eval.estimated ? ' (est.)' : '';
        const driftStr = z2Eval.driftAvailable ? ` • Drift ${z2Eval.driftLabel}` : ' • Drift indisponível';
        efBadgeEl.textContent = `v@${z2Eval.targetHr}: ${z2Eval.vTarget.toFixed(2).replace('.', ',')} km/h${estTag}${driftStr}`;
      } else {
        efBadgeEl.textContent = `v@${z2Eval.targetHr}: aguardando dados`;
      }
    }

    /** @type {Record<string, { card: string, title: string, badge: string }>} */
    const toneStyles = {
      emerald: {
        card: 'p-3 rounded-xl bg-iosEmerald/15 border border-iosEmerald/40 space-y-1',
        title: 'text-iosEmerald uppercase text-[11px] font-bold tracking-wider',
        badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/40 shrink-0'
      },
      amber: {
        card: 'p-3 rounded-xl bg-iosAmber/15 border border-iosAmber/40 space-y-1',
        title: 'text-iosAmber uppercase text-[11px] font-bold tracking-wider',
        badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-iosAmber/20 text-iosAmber border border-iosAmber/40 shrink-0'
      },
      red: {
        card: 'p-3 rounded-xl bg-ringMove/15 border border-ringMove/40 space-y-1',
        title: 'text-ringMoveText uppercase text-[11px] font-bold tracking-wider',
        badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-ringMove/20 text-ringMoveText border border-ringMove/40 shrink-0'
      },
      blue: {
        card: 'p-3 rounded-xl bg-iosBlue/15 border border-iosBlue/40 space-y-1',
        title: 'text-iosBlue uppercase text-[11px] font-bold tracking-wider',
        badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-iosBlue/20 text-iosBlue border border-iosBlue/40 shrink-0'
      },
      cyan: {
        card: 'p-3 rounded-xl bg-ringStand/15 border border-ringStand/40 space-y-1',
        title: 'text-ringStand uppercase text-[11px] font-bold tracking-wider',
        badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-ringStand/20 text-ringStand border border-ringStand/40 shrink-0'
      },
      neutral: {
        card: 'p-3 rounded-xl bg-white/5 border border-white/10 space-y-1',
        title: 'text-zinc-400 uppercase text-[11px] font-bold tracking-wider',
        badge: 'hidden'
      }
    };
    const st = toneStyles[z2Eval.tone] || toneStyles.neutral;
    if (cardEl) cardEl.className = st.card;
    if (titleEl) {
      titleEl.className = st.title;
      titleEl.textContent = z2Eval.title;
    }
    const statusBadgeEl = document.getElementById('z2ZoneStatusBadge');
    if (statusBadgeEl) {
      if (z2Eval.status === 'incomplete' || !z2Eval.zoneBadge) {
        statusBadgeEl.className = 'hidden';
        statusBadgeEl.textContent = '';
      } else {
        statusBadgeEl.className = st.badge;
        statusBadgeEl.textContent = z2Eval.zoneBadge;
      }
    }
    if (textEl) textEl.textContent = z2Eval.recommendation;
  }

  if (typeof updateZ2PreRunBanner === 'function') updateZ2PreRunBanner(detectedSurface, profile);
  if (typeof updateMotorReadinessUI === 'function') updateMotorReadinessUI();
}

/**
 * Renders pre-run actionable speed/pace target in Zone 2 tab.
 * @param {'esteira' | 'rua'} surface
 * @param {Partial<UserProfile> | null} profile
 */
function updateZ2PreRunBanner(surface, profile) {
  const card = document.getElementById('z2PreRunCard');
  const headEl = document.getElementById('z2PreRunHeadline');
  const detailEl = document.getElementById('z2PreRunDetail');
  const btn = document.getElementById('btnApplyZ2PreRun');
  if (!card || !headEl || !detailEl || typeof computeZone2PreRunTarget !== 'function') return;

  const z2List = (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.z2Sessions))
    ? dashboardData.z2Sessions
    : [];
  const target = computeZone2PreRunTarget(z2List, surface, profile);
  const headTone = target.tone === 'amber'
    ? 'text-iosAmber'
    : (target.tone === 'emerald' ? 'text-iosEmerald' : (target.tone === 'blue' ? 'text-iosBlue' : 'text-ringStand'));
  const cardBg = target.tone === 'amber'
    ? 'p-2.5 rounded-xl bg-iosAmber/15 flex items-center justify-between gap-2.5 flex-wrap'
    : (target.tone === 'emerald'
      ? 'p-2.5 rounded-xl bg-iosEmerald/15 flex items-center justify-between gap-2.5 flex-wrap'
      : 'p-2.5 rounded-xl bg-black/45 flex items-center justify-between gap-2.5 flex-wrap');

  card.className = cardBg;
  headEl.className = `text-[11px] font-bold uppercase tracking-wider ${headTone}`;
  headEl.textContent = target.headline;
  detailEl.textContent = target.detail;
  if (btn) {
    btn.dataset.targetSpeed = String(target.suggestedSpeedKmh);
    const labelVal = surface === 'rua'
      ? target.suggestedPace.replace(' min/km', '/km')
      : `${target.suggestedSpeedKmh.toFixed(1).replace('.', ',')} km/h`;
    btn.textContent = `Usar ${labelVal}`;
  }
}

function applyZ2PreRunTarget() {
  const btn = document.getElementById('btnApplyZ2PreRun');
  const spdVal = btn && btn.dataset ? String(btn.dataset.targetSpeed || '').trim() : '';
  const speedEl = getInputEl('z2Speed');
  const distEl = getInputEl('z2Dist');
  if (!speedEl || !spdVal) return;
  speedEl.value = spdVal;
  if (distEl && !distEl.value) distEl.value = '5';
  updateZ2Analysis();
  syncState();
  if (typeof showToast === 'function') {
    showToast(`Velocidade-alvo de Zona 2 (${spdVal.replace('.', ',')} km/h) aplicada.`);
  }
}
