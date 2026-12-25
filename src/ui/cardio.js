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

  const paceTiroEl = document.getElementById('hiitCalcPaceTiro');
  const paceDescEl = document.getElementById('hiitCalcPaceDesc');
  const dropBadgeEl = document.getElementById('hiitCalcDropBadge');
  if (paceTiroEl) paceTiroEl.textContent = speedToPace(speedTiro);
  if (paceDescEl) paceDescEl.textContent = speedToPace(speedDesc);
  if (dropBadgeEl) dropBadgeEl.textContent = `Queda: ${dropBpm} bpm`;

  const card = document.getElementById('hiitDecisionCard');
  const title = document.getElementById('hiitDecisionTitle');
  const text = document.getElementById('hiitDecisionText');

  if (card && title && text) {
    if (fcFinal <= 166 && dropBpm >= 25) {
      card.className = 'p-3 rounded-xl bg-iosEmerald/15 border border-iosEmerald/40 flex items-start gap-2.5';
      title.className = 'text-[11px] font-bold uppercase tracking-wider text-iosEmerald';
      title.textContent = 'Nível Verde • Gatilho de Progressão Ativado';
      text.textContent = `FC Final (${fcFinal} bpm) e FC após 60s (${fcAfter60} bpm • queda de ${dropBpm} bpm) ótimos. Suba +0,3 km/h na próxima sessão (${(speedTiro + 0.3).toFixed(1)} km/h).`;
    } else {
      card.className = 'p-3 rounded-xl bg-iosAmber/15 border border-iosAmber/40 flex items-start gap-2.5';
      title.className = 'text-[11px] font-bold uppercase tracking-wider text-iosAmber';
      title.textContent = 'Nível Amarelo • Manutenção';
      text.textContent = `FC Final (${fcFinal} bpm) e FC após 60s (${fcAfter60} bpm • queda de ${dropBpm} bpm). Mantenha a velocidade atual na próxima sessão.`;
    }
  }
}

function updateZ2Analysis() {
  const dist = parseFloat(document.getElementById('z2Dist')?.value) || 5.0;
  const speed = parseFloat(document.getElementById('z2Speed')?.value) || 10.4;
  const paceEl = document.getElementById('z2CalcPace');
  const timeEl = document.getElementById('z2TotalTime');
  const metrics = computeZone2Metrics(dist, speed);

  if (paceEl) paceEl.textContent = metrics.paceStr;
  if (timeEl && speed > 0) {
    timeEl.textContent = metrics.timeLabel;
  }
}
