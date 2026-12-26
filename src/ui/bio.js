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
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : { heightCm: 177 };
  const hM = (profile.heightCm || 177) / 100;
  const bmi = Math.round((w / (hM * hM)) * 10) / 10;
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

function collectCurrentPhysioInputs() {
  const w = parseFloat(document.getElementById('bioWeight')?.value);
  const fat = parseFloat(document.getElementById('bioFat')?.value);
  const muscle = parseFloat(document.getElementById('bioMuscle')?.value);
  const visceral = parseInt(document.getElementById('bioVisceral')?.value, 10);

  const speedTiro = parseFloat(document.getElementById('hiitSpeedTiro')?.value);
  const fcFinal = parseInt(document.getElementById('hiitFcFinal')?.value, 10);
  const hrr60 = parseInt(document.getElementById('hiitHrr60')?.value, 10);

  const z2Speed = parseFloat(document.getElementById('z2Speed')?.value);
  const z2Fc = parseInt(document.getElementById('z2Fc')?.value, 10);
  const rawZ2FcMax = document.getElementById('z2FcMax')?.value;
  const z2FcMax = rawZ2FcMax !== undefined && rawZ2FcMax !== '' ? parseInt(rawZ2FcMax, 10) : null;

  return {
    currentBio: Number.isFinite(w) ? {
      date: document.getElementById('bioDate')?.value || '',
      weight: w,
      fat: Number.isFinite(fat) ? fat : null,
      muscle: Number.isFinite(muscle) ? muscle : null,
      visceral: Number.isFinite(visceral) ? visceral : null
    } : null,
    currentHiit: (Number.isFinite(fcFinal) && Number.isFinite(hrr60)) ? {
      speedTiro: Number.isFinite(speedTiro) ? speedTiro : 0,
      fcFinal,
      hrr60,
      dropBpm: Math.max(0, fcFinal - hrr60)
    } : null,
    currentZ2: (Number.isFinite(z2Speed) && Number.isFinite(z2Fc)) ? {
      speed: z2Speed,
      fc: z2Fc,
      fcMax: Number.isFinite(z2FcMax) ? z2FcMax : null
    } : null
  };
}

function renderReadinessBottomSheetContent(readiness) {
  if (!readiness) return;
  const scoreEl = document.getElementById('readinessSheetScore');
  const tierEl = document.getElementById('readinessSheetTier');
  const recEl = document.getElementById('readinessSheetRec');
  const systemsEl = document.getElementById('readinessSheetSystems');
  const profileSummaryEl = document.getElementById('readinessSheetProfileSummary');

  const toneBadge = {
    emerald: 'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/40',
    amber: 'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-iosAmber/20 text-iosAmber border border-iosAmber/40',
    red: 'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-ringMove/20 text-ringMove border border-ringMove/40'
  }[readiness.tone] || '';

  const scoreTone = {
    emerald: 'text-iosEmerald',
    amber: 'text-iosAmber',
    red: 'text-ringMove'
  }[readiness.tone] || 'text-white';

  if (scoreEl) {
    scoreEl.textContent = String(readiness.score);
    scoreEl.className = `text-3xl font-black font-mono tabular-nums ${scoreTone}`;
  }
  if (tierEl) {
    tierEl.textContent = readiness.statusLabel;
    tierEl.className = toneBadge;
  }
  if (recEl) {
    recEl.textContent = readiness.recommendation;
  }
  if (profileSummaryEl && readiness.zones) {
    const z = readiness.zones;
    profileSummaryEl.textContent = `${z.heightCm} cm • ${z.age} anos • Z2 ${z.z2Min}–${z.z2Max} bpm • FCmáx ${z.maxHr}`;
  }

  if (systemsEl) {
    systemsEl.innerHTML = (readiness.systems || []).map(sys => {
      const pct = Math.max(0, Math.min(100, Math.round((sys.score / sys.max) * 100)));
      return `
        <div class="bg-black/55 rounded-xl p-2.5 border border-white/10 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <i data-lucide="${escapeHtml(sys.icon)}" class="w-3.5 h-3.5 shrink-0" style="color:${escapeHtml(sys.color)}"></i>
              <span class="text-xs font-bold text-white truncate">${escapeHtml(sys.name)}</span>
              <span class="text-[9px] font-mono text-zinc-400 shrink-0">${escapeHtml(sys.short)}</span>
            </div>
            <span class="text-xs font-mono font-extrabold text-white tabular-nums shrink-0">${sys.score}<span class="text-zinc-500">/${sys.max}</span></span>
          </div>
          <div class="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div class="h-full rounded-full" style="width:${pct}%; background-color:${escapeHtml(sys.color)};"></div>
          </div>
          <div class="text-[10px] font-mono text-zinc-400">${escapeHtml(sys.detail)}</div>
        </div>
      `;
    }).join('');
    safeCreateIcons();
  }
}

function updateMotorReadinessUI() {
  if (typeof computeMotorReadinessScore !== 'function') return null;
  const liveInputs = collectCurrentPhysioInputs();
  const readiness = computeMotorReadinessScore({
    bioHistory: dashboardData.bioHistory,
    hiitSessions: dashboardData.hiitSessions,
    z2Sessions: dashboardData.z2Sessions,
    hypertrophySessions: dashboardData.hypertrophySessions,
    currentBio: liveInputs.currentBio,
    currentHiit: liveInputs.currentHiit,
    currentZ2: liveInputs.currentZ2,
    profile: getUserProfile()
  });

  const motorBadge = document.getElementById('motorStatusBadge');
  const statusEl = document.getElementById('bioCalcStatus');

  const pillStyles = {
    emerald: {
      btn: 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/40 shrink-0 transition-ui active:scale-[0.97]',
      dot: 'bg-iosEmerald',
      bio: 'text-xs sm:text-sm font-mono font-extrabold text-ringExercise'
    },
    amber: {
      btn: 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-iosAmber/20 text-iosAmber border border-iosAmber/40 shrink-0 transition-ui active:scale-[0.97]',
      dot: 'bg-iosAmber',
      bio: 'text-xs sm:text-sm font-mono font-extrabold text-iosAmber'
    },
    red: {
      btn: 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-ringMove/20 text-ringMove border border-ringMove/40 shrink-0 transition-ui active:scale-[0.97]',
      dot: 'bg-ringMove',
      bio: 'text-xs sm:text-sm font-mono font-extrabold text-ringMove'
    }
  }[readiness.tone] || {
    btn: 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/40 shrink-0 transition-ui active:scale-[0.97]',
    dot: 'bg-iosEmerald',
    bio: 'text-xs sm:text-sm font-mono font-extrabold text-ringExercise'
  };

  if (motorBadge) {
    motorBadge.className = pillStyles.btn;
    motorBadge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${pillStyles.dot} animate-pulse"></span>${escapeHtml(readiness.badgeText)}`;
  }
  if (statusEl) {
    statusEl.textContent = readiness.statusLabel;
    statusEl.className = pillStyles.bio;
  }

  renderReadinessBottomSheetContent(readiness);
  if (typeof updateDeloadBannerUI === 'function') updateDeloadBannerUI(readiness);
  return readiness;
}

function openReadinessBottomSheet() {
  const readiness = updateMotorReadinessUI();
  renderReadinessBottomSheetContent(readiness);
  const dialog = document.getElementById('readinessBottomSheet');
  if (!dialog) return;
  try {
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  } catch (e) {
    dialog.setAttribute('open', '');
  }
}

function closeReadinessBottomSheet() {
  const dialog = document.getElementById('readinessBottomSheet');
  if (!dialog) return;
  try {
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  } catch (e) {
    dialog.removeAttribute('open');
  }
}

function populateProfileModalInputs() {
  const p = typeof getUserProfile === 'function' ? getUserProfile() : { heightCm: 177, birthYear: 1986, restingHr: 58, maxHr: 185 };
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.value = String(v);
  };
  setVal('profileHeightInput', p.heightCm);
  setVal('profileBirthYearInput', p.birthYear);
  setVal('profileRestingHrInput', p.restingHr);
  setVal('profileMaxHrInput', p.maxHr);
  previewProfileZonesInModal();
}

function previewProfileZonesInModal() {
  const el = document.getElementById('profileZonesPreview');
  if (!el || typeof computeKarvonenZones !== 'function') return;
  const draft = sanitizeUserProfile({
    heightCm: document.getElementById('profileHeightInput')?.value,
    birthYear: document.getElementById('profileBirthYearInput')?.value,
    restingHr: document.getElementById('profileRestingHrInput')?.value,
    maxHr: document.getElementById('profileMaxHrInput')?.value
  });
  const z = computeKarvonenZones(draft);
  el.textContent = `Idade ${z.age}a • Z2 Karvonen: ${z.z2Min}–${z.z2Max} bpm • 4x4: ${z.hiitMin}–${z.hiitMax} bpm`;
}

function applyTanakaMaxHrInModal() {
  const byVal = document.getElementById('profileBirthYearInput')?.value;
  const age = computeAgeFromBirthYear(byVal);
  const tanaka = computeTanakaMaxHr(age);
  const maxEl = document.getElementById('profileMaxHrInput');
  if (maxEl) maxEl.value = String(tanaka);
  previewProfileZonesInModal();
}

function updateBioAnalysis() {
  const w = parseFloat(document.getElementById('bioWeight')?.value) || 77.4;
  const fat = parseFloat(document.getElementById('bioFat')?.value) || 32.0;
  const muscle = parseFloat(document.getElementById('bioMuscle')?.value) || 30.0;
  const visceral = parseInt(document.getElementById('bioVisceral')?.value, 10) || 5;
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : { heightCm: 177 };

  const heightBtn = document.getElementById('bioAutoHeightBtn');
  if (heightBtn) {
    heightBtn.textContent = `Auto (${(profile.heightCm / 100).toFixed(2).replace('.', ',')}m)`;
  }

  const muscleKg = w * (muscle / 100);
  const fatKg = w * (fat / 100);

  const musEl = document.getElementById('bioCalcMuscleKg');
  const fatEl = document.getElementById('bioCalcFatKg');
  const ewmaEl = document.getElementById('bioEwmaSummary');
  const ffmiEl = document.getElementById('bioFfmiVal');
  const mfEl = document.getElementById('bioMfRatioVal');

  if (musEl) musEl.textContent = `${muscleKg.toFixed(2).replace('.', ',')} kg`;
  if (fatEl) fatEl.textContent = `${fatKg.toFixed(2).replace('.', ',')} kg`;

  if (typeof computeBioTelemetry === 'function') {
    const bioTel = computeBioTelemetry(dashboardData.bioHistory, { weight: w, fat, muscle, visceral }, profile);
    if (ewmaEl) {
      const sign = bioTel.muscleKgTrendDelta >= 0 ? '+' : '';
      ewmaEl.textContent = `${bioTel.ewmaMuscleKg.toFixed(2).replace('.', ',')} kg (${sign}${bioTel.muscleKgTrendDelta.toFixed(2).replace('.', ',')})`;
    }
    if (ffmiEl) {
      ffmiEl.textContent = `${bioTel.ffmi.toFixed(1).replace('.', ',')}`;
    }
    if (mfEl) {
      mfEl.textContent = bioTel.mfRatio !== null ? bioTel.mfRatio.toFixed(2).replace('.', ',') : '-';
    }
  }

  updateMotorReadinessUI();
}
