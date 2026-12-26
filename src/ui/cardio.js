function switchCardioMode(mode, shouldSync = true) {
  appState.cardioMode = mode;
  const mod4x4 = document.getElementById('cardioModule-4x4');
  const modZ2 = document.getElementById('cardioModule-z2');
  const btn4x4 = document.getElementById('cardioBtn-4x4');
  const btnZ2 = document.getElementById('cardioBtn-z2');

  if (mode === '4x4') {
    mod4x4.classList.remove('hidden');
    modZ2.classList.add('hidden');
    btn4x4.className = 'py-2 px-3 rounded-lg text-xs font-bold transition-ui active:scale-[0.97] bg-iosInput text-ringExercise border border-ringExercise/50 flex items-center justify-center gap-1.5';
    btnZ2.className = 'py-2 px-3 rounded-lg text-xs font-bold transition-ui active:scale-[0.97] text-zinc-400 hover:text-white flex items-center justify-center gap-1.5';
  } else {
    mod4x4.classList.add('hidden');
    modZ2.classList.remove('hidden');
    btnZ2.className = 'py-2 px-3 rounded-lg text-xs font-bold transition-ui active:scale-[0.97] bg-iosInput text-ringStand border border-ringStand/50 flex items-center justify-center gap-1.5';
    btn4x4.className = 'py-2 px-3 rounded-lg text-xs font-bold transition-ui active:scale-[0.97] text-zinc-400 hover:text-white flex items-center justify-center gap-1.5';
  }
  if (shouldSync) syncState();
}

function speedToPace(speedKmh) {
  const s = parseFloat(speedKmh);
  if (!s || s <= 0) return '0:00 min/km';
  const totalSecPerKm = Math.round(3600 / s);
  const mins = Math.floor(totalSecPerKm / 60);
  const secs = totalSecPerKm % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs} min/km`;
}

function stepHiitField(fieldId, delta) {
  const el = document.getElementById(fieldId);
  if (!el) return;
  const current = parseFloat(el.value) || 0;
  const isInt = Number.isInteger(delta);
  const next = Math.max(0, current + delta);
  el.value = isInt ? Math.round(next) : next.toFixed(1);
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
  const speedTiro = parseFloat(document.getElementById('hiitSpeedTiro')?.value) || 11.7;
  const speedDesc = parseFloat(document.getElementById('hiitSpeedDesc')?.value) || 8.5;
  const fcFinal = parseInt(document.getElementById('hiitFcFinal')?.value, 10) || 164;
  const fcAfter60 = parseInt(document.getElementById('hiitHrr60')?.value, 10) || 134;
  const dropBpm = Math.max(0, fcFinal - fcAfter60);
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : null;
  const zones = typeof computeKarvonenZones === 'function' ? computeKarvonenZones(profile) : { hiitMin: 157, hiitMax: 176 };
  const vo2 = typeof computeOperationalVO2 === 'function'
    ? computeOperationalVO2(speedTiro, fcFinal, profile)
    : { vo2Interval: 0, vo2MaxEst: 0 };

  const paceTiroEl = document.getElementById('hiitCalcPaceTiro');
  const paceDescEl = document.getElementById('hiitCalcPaceDesc');
  const dropBadgeEl = document.getElementById('hiitCalcDropBadge');
  const targetHrEl = document.getElementById('hiitTargetHrRange');
  const vo2BadgeEl = document.getElementById('hiitVo2Badge');

  if (paceTiroEl) paceTiroEl.textContent = speedToPace(speedTiro);
  if (paceDescEl) paceDescEl.textContent = speedToPace(speedDesc);
  if (dropBadgeEl) dropBadgeEl.textContent = `Queda: ${dropBpm} bpm`;
  if (targetHrEl) targetHrEl.textContent = `Alvo: ${zones.hiitMin}–${zones.hiitMax}`;
  if (vo2BadgeEl && vo2.vo2Interval > 0) {
    vo2BadgeEl.textContent = `VO2 tiro: ${vo2.vo2Interval.toFixed(1).replace('.', ',')} • VO2máx est.: ${vo2.vo2MaxEst.toFixed(1).replace('.', ',')} ml/kg/min`;
  }

  const card = document.getElementById('hiitDecisionCard');
  const title = document.getElementById('hiitDecisionTitle');
  const text = document.getElementById('hiitDecisionText');

  if (card && title && text) {
    if (fcFinal <= 166 && dropBpm >= 25) {
      card.className = 'p-3 rounded-xl bg-iosEmerald/15 border border-iosEmerald/40 flex items-start gap-2.5';
      title.className = 'text-[11px] font-bold uppercase tracking-wider text-iosEmerald';
      title.textContent = 'Nível Verde • Gatilho de Progressão Ativado';
      text.textContent = `FC Final (${fcFinal} bpm) e FC após 60s (${fcAfter60} bpm • queda de ${dropBpm} bpm) ótimos. Suba +0,3 km/h na próxima sessão (${(speedTiro + 0.3).toFixed(1)} km/h).`;
    } else if (dropBpm < 18) {
      card.className = 'p-3 rounded-xl bg-ringMove/15 border border-ringMove/40 flex items-start gap-2.5';
      title.className = 'text-[11px] font-bold uppercase tracking-wider text-ringMove';
      title.textContent = 'Alerta Vagal • Fadiga Simpática (HRR60 < 18)';
      text.textContent = `Queda de apenas ${dropBpm} bpm em 60s (${fcFinal} -> ${fcAfter60} bpm). Priorize recuperação e mantenha a velocidade atual sem forçar progressão.`;
    } else {
      card.className = 'p-3 rounded-xl bg-iosAmber/15 border border-iosAmber/40 flex items-start gap-2.5';
      title.className = 'text-[11px] font-bold uppercase tracking-wider text-iosAmber';
      title.textContent = 'Nível Amarelo • Manutenção';
      text.textContent = `FC Final (${fcFinal} bpm) e FC após 60s (${fcAfter60} bpm • queda de ${dropBpm} bpm). Mantenha a velocidade atual na próxima sessão.`;
    }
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
      ? 'px-2.5 py-1 rounded-md text-[10px] font-mono font-bold transition-ui bg-iosInput text-ringStand'
      : 'px-2.5 py-1 rounded-md text-[10px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnRua.className = clean === 'rua'
      ? 'px-2.5 py-1 rounded-md text-[10px] font-mono font-bold transition-ui bg-iosInput text-iosAmber'
      : 'px-2.5 py-1 rounded-md text-[10px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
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
  if (shouldSync) syncState();
}

function updateZ2Analysis() {
  const dist = parseFloat(document.getElementById('z2Dist')?.value) || 5.0;
  const speed = parseFloat(document.getElementById('z2Speed')?.value) || 10.4;
  const fcMedia = parseInt(document.getElementById('z2Fc')?.value, 10) || 138;
  const rawFcMax = document.getElementById('z2FcMax')?.value;
  const fcMax = rawFcMax !== undefined && rawFcMax !== '' ? parseInt(rawFcMax, 10) : null;
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : null;
  const notesVal = document.getElementById('z2Notes')?.value || '';
  const detectedSurface = typeof detectZone2Surface === 'function' ? detectZone2Surface(notesVal) : (appState.z2Surface || 'esteira');
  appState.z2Surface = detectedSurface;

  const btnEst = document.getElementById('z2SurfaceBtn-esteira');
  const btnRua = document.getElementById('z2SurfaceBtn-rua');
  if (btnEst && btnRua) {
    btnEst.className = detectedSurface === 'esteira'
      ? 'px-2.5 py-1 rounded-md text-[10px] font-mono font-bold transition-ui bg-iosInput text-ringStand'
      : 'px-2.5 py-1 rounded-md text-[10px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
    btnRua.className = detectedSurface === 'rua'
      ? 'px-2.5 py-1 rounded-md text-[10px] font-mono font-bold transition-ui bg-iosInput text-iosAmber'
      : 'px-2.5 py-1 rounded-md text-[10px] font-mono font-bold transition-ui text-zinc-400 hover:text-white';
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

  const metrics = computeZone2Metrics(dist, speed);
  if (paceEl) paceEl.textContent = metrics.paceStr;
  if (timeEl && speed > 0) {
    timeEl.textContent = metrics.timeLabel;
  }

  if (typeof computeZone2Efficiency === 'function') {
    const z2Eval = computeZone2Efficiency(speed, fcMedia, fcMax, profile);
    if (rangeTxtEl) rangeTxtEl.textContent = `${z2Eval.z2Min} a ${z2Eval.z2Max} bpm`;
    if (rangeBadgeEl) rangeBadgeEl.textContent = `${z2Eval.z2Min}–${z2Eval.z2Max}`;
    if (efBadgeEl) {
      const driftStr = z2Eval.drift !== null ? ` • Drift +${z2Eval.drift} bpm` : '';
      efBadgeEl.textContent = `EF: ${z2Eval.ef.toFixed(2).replace('.', ',')} m/bpm${driftStr}`;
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
      }
    };
    const st = toneStyles[z2Eval.tone] || toneStyles.cyan;
    if (cardEl) cardEl.className = st.card;
    if (titleEl) {
      titleEl.className = st.title;
      titleEl.textContent = z2Eval.title;
    }
    if (textEl) textEl.textContent = z2Eval.recommendation;
  }

  if (typeof updateMotorReadinessUI === 'function') updateMotorReadinessUI();
}
