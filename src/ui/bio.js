function stepBioField(fieldId, delta, decimals = 1) {
  const el = document.getElementById(fieldId);
  if (!el) return;
  const current = parseFloat(el.value) || 0;
  const next = Math.max(0, current + delta);
  el.value = decimals === 0 ? Math.round(next) : next.toFixed(decimals);
  appState.bioDirty = true;
  const b = document.getElementById('bioAutoFillBadge');
  if (b) b.classList.add('hidden');
  if (fieldId === 'bioWeight') autoCalcBMI(false);
  updateBioAnalysis();
  syncState();
}

function autoCalcBMI(markDirty = false) {
  const w = parseFloat(document.getElementById('bioWeight')?.value) || 77.4;
  const bmi = Math.round((w / (1.77 * 1.77)) * 10) / 10;
  const bmiEl = document.getElementById('bioBmi');
  if (bmiEl) bmiEl.value = bmi.toFixed(1);
  if (markDirty) {
    appState.bioDirty = true;
    const b = document.getElementById('bioAutoFillBadge');
    if (b) b.classList.add('hidden');
    syncState();
  }
  updateBioAnalysis();
}

function updateBioAnalysis() {
  const w = parseFloat(document.getElementById('bioWeight')?.value) || 77.4;
  const fat = parseFloat(document.getElementById('bioFat')?.value) || 32.0;
  const muscle = parseFloat(document.getElementById('bioMuscle')?.value) || 30.0;

  const muscleKg = w * (muscle / 100);
  const fatKg = w * (fat / 100);

  const musEl = document.getElementById('bioCalcMuscleKg');
  const fatEl = document.getElementById('bioCalcFatKg');
  const statusEl = document.getElementById('bioCalcStatus');
  const motorBadge = document.getElementById('motorStatusBadge');

  if (musEl) musEl.textContent = `${muscleKg.toFixed(2).replace('.', ',')} kg`;
  if (fatEl) fatEl.textContent = `${fatKg.toFixed(2).replace('.', ',')} kg`;

  if (muscle >= 29.5) {
    if (statusEl) {
      statusEl.textContent = 'NÍVEL VERDE';
      statusEl.className = 'text-xs sm:text-sm font-mono font-extrabold text-ringExercise';
    }
    if (motorBadge) {
      motorBadge.className = 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/40 shrink-0';
      motorBadge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-iosEmerald animate-pulse"></span>Verde';
    }
  } else if (muscle >= 28.5) {
    if (statusEl) {
      statusEl.textContent = 'NÍVEL AMARELO';
      statusEl.className = 'text-xs sm:text-sm font-mono font-extrabold text-iosAmber';
    }
    if (motorBadge) {
      motorBadge.className = 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-iosAmber/20 text-iosAmber border border-iosAmber/40 shrink-0';
      motorBadge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-iosAmber animate-pulse"></span>Amarelo';
    }
  } else {
    if (statusEl) {
      statusEl.textContent = 'PROTEÇÃO';
      statusEl.className = 'text-xs sm:text-sm font-mono font-extrabold text-ringMove';
    }
    if (motorBadge) {
      motorBadge.className = 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-ringMove/20 text-ringMove border border-ringMove/40 shrink-0';
      motorBadge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-ringMove animate-pulse"></span>Atenção';
    }
  }
}
