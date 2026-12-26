function switchCardioMode(mode, shouldSync = true) {
  appState.cardioMode = mode;
  const mod4x4 = document.getElementById('cardioModule-4x4');
  const modZ2 = document.getElementById('cardioModule-z2');
  const btn4x4 = document.getElementById('cardioBtn-4x4');
  const btnZ2 = document.getElementById('cardioBtn-z2');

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
  if (typeof renderLiveHrPanel === 'function') renderLiveHrPanel();
  if (shouldSync) syncState();
}

function speedToPace(speedKmh) {
  const s = parseFloat(speedKmh);
  if (!Number.isFinite(s) || s <= 0) return '—';
  const totalSecPerKm = Math.round(3600 / s);
  const mins = Math.floor(totalSecPerKm / 60);
  const secs = totalSecPerKm % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs} min/km`;
}

function stepHiitField(fieldId, delta) {
  const el = document.getElementById(fieldId);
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
  const rawSpeedTiro = document.getElementById('hiitSpeedTiro')?.value;
  const rawSpeedDesc = document.getElementById('hiitSpeedDesc')?.value;
  const rawFcMedia = document.getElementById('hiitFcMedia')?.value;
  const rawFcFinal = document.getElementById('hiitFcFinal')?.value;
  const rawHrr60 = document.getElementById('hiitHrr60')?.value;

  const speedTiro = rawSpeedTiro !== undefined && String(rawSpeedTiro).trim() !== '' ? parseFloat(rawSpeedTiro) : NaN;
  const speedDesc = rawSpeedDesc !== undefined && String(rawSpeedDesc).trim() !== '' ? parseFloat(rawSpeedDesc) : NaN;
  const fcMedia = rawFcMedia !== undefined && String(rawFcMedia).trim() !== '' ? parseInt(rawFcMedia, 10) : NaN;
  const fcFinal = rawFcFinal !== undefined && String(rawFcFinal).trim() !== '' ? parseInt(rawFcFinal, 10) : NaN;
  const fcAfter60 = rawHrr60 !== undefined && String(rawHrr60).trim() !== '' ? parseInt(rawHrr60, 10) : NaN;

  const profile = typeof getUserProfile === 'function' ? getUserProfile() : null;
  const zones = typeof computeKarvonenZones === 'function'
    ? computeKarvonenZones(profile)
    : { hiitMin: 157, hiitMax: 176, hiitCeiling90: 167 };
  const evalHiit = typeof evaluateHiitSession === 'function'
    ? evaluateHiitSession({ speedTiro, fcMedia, fcFinal, hrr60: fcAfter60, fonte: 'manual', protocolo: 'ativo' }, profile)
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

  if (paceTiroEl) paceTiroEl.textContent = speedToPace(speedTiro);
  if (paceDescEl) paceDescEl.textContent = speedToPace(speedDesc);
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
        ? lookupFriend2022Vo2Percentile(vo2.vo2MaxEst, age, profile && profile.sex)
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

  const notesEl = document.getElementById('z2Notes');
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
  const rawDist = document.getElementById('z2Dist')?.value;
  const rawSpeed = document.getElementById('z2Speed')?.value;
  const rawFc = document.getElementById('z2Fc')?.value;
  const rawFc1 = document.getElementById('z2FcFirstHalf')?.value;
  const rawFc2 = document.getElementById('z2FcSecondHalf')?.value;
  const dist = rawDist !== undefined && String(rawDist).trim() !== '' ? parseFloat(rawDist) : NaN;
  const speed = rawSpeed !== undefined && String(rawSpeed).trim() !== '' ? parseFloat(rawSpeed) : NaN;
  const fcMedia = rawFc !== undefined && String(rawFc).trim() !== '' ? parseInt(rawFc, 10) : NaN;
  const fcFirstHalf = rawFc1 !== undefined && String(rawFc1).trim() !== '' ? parseInt(rawFc1, 10) : null;
  const fcSecondHalf = rawFc2 !== undefined && String(rawFc2).trim() !== '' ? parseInt(rawFc2, 10) : null;
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : null;
  const notesVal = document.getElementById('z2Notes')?.value || '';
  const detectedSurface = typeof detectZone2Surface === 'function' ? detectZone2Surface(notesVal) : (appState.z2Surface || 'esteira');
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

    const toneStyles = {
      emerald: {
        card: 'p-3 rounded-xl bg-iosEmerald/15 border border-iosEmerald/40 space-y-1',
        title: 'text-iosEmerald uppercase text-[11px] font-bold tracking-wider'
      },
      amber: {
        card: 'p-3 rounded-xl bg-iosAmber/15 border border-iosAmber/40 space-y-1',
        title: 'text-iosAmber uppercase text-[11px] font-bold tracking-wider'
      },
      blue: {
        card: 'p-3 rounded-xl bg-iosBlue/15 border border-iosBlue/40 space-y-1',
        title: 'text-iosBlue uppercase text-[11px] font-bold tracking-wider'
      },
      cyan: {
        card: 'p-3 rounded-xl bg-ringStand/15 border border-ringStand/40 space-y-1',
        title: 'text-ringStand uppercase text-[11px] font-bold tracking-wider'
      },
      neutral: {
        card: 'p-3 rounded-xl bg-white/5 border border-white/10 space-y-1',
        title: 'text-zinc-400 uppercase text-[11px] font-bold tracking-wider'
      }
    };
    const st = toneStyles[z2Eval.tone] || toneStyles.neutral;
    if (cardEl) cardEl.className = st.card;
    if (titleEl) {
      titleEl.className = st.title;
      titleEl.textContent = z2Eval.title;
    }
    if (textEl) textEl.textContent = z2Eval.recommendation;
  }

  if (typeof updateMotorReadinessUI === 'function') updateMotorReadinessUI();
}
