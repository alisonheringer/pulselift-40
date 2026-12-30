// @ts-check
/** @type {any} */
let lastMotorReadiness = null;

function getLatestMotorReadiness() {
  if (lastMotorReadiness) return lastMotorReadiness;
  return updateMotorReadinessUI();
}

/**
 * @param {string} fieldId
 * @param {number} delta
 * @param {number} [decimals]
 */
function stepBioField(fieldId, delta, decimals = 1) {
  const el = getInputEl(fieldId);
  if (!el) return;
  const rawStr = String(el.value || '').trim();
  const seedStr = rawStr !== '' ? rawStr : String((el.dataset && el.dataset.lastValue) || '');
  const current = parseFloat(seedStr) || 0;
  const next = Math.max(0, current + delta);
  el.value = decimals === 0 ? String(Math.round(next)) : next.toFixed(decimals);
  appState.bioDirty = true;
  const b = document.getElementById('bioAutoFillBadge');
  if (b) b.classList.add('hidden');
  if (fieldId === 'bioWeight') autoCalcBMI(false);
  updateBioAnalysis();
  syncState();
}

function autoCalcBMI(markDirty = false) {
  const rawW = getInputVal('bioWeight');
  const w = rawW !== '' ? parseFloat(rawW) : NaN;
  if (!Number.isFinite(w) || w <= 0) {
    updateBioAnalysis();
    return;
  }
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : { heightCm: 177 };
  const hM = (profile.heightCm || 177) / 100;
  const bmi = Math.round((w / (hM * hM)) * 10) / 10;
  const bmiEl = getInputEl('bioBmi');
  if (bmiEl) {
    bmiEl.value = bmi.toFixed(1);
    if (bmiEl.dataset) bmiEl.dataset.autoBmi = '1';
  }
  if (markDirty) {
    appState.bioDirty = true;
    const b = document.getElementById('bioAutoFillBadge');
    if (b) b.classList.add('hidden');
    syncState();
  }
  updateBioAnalysis();
}

function applyBioLastValues() {
  const fields = ['bioWeight', 'bioBmi', 'bioFat', 'bioMuscle', 'bioRm', 'bioAge', 'bioVisceral'];
  let filled = 0;
  fields.forEach(id => {
    const el = getInputEl(id);
    const val = el && el.dataset ? String(el.dataset.lastValue || '').trim() : '';
    if (el && val !== '') {
      el.value = val;
      filled += 1;
    }
  });
  if (filled > 0) {
    appState.bioDirty = true;
    const b = document.getElementById('bioAutoFillBadge');
    if (b) b.classList.add('hidden');
    updateBioAnalysis();
    syncState();
    if (typeof showToast === 'function') showToast('Última medição carregada para ajuste rápido.');
  }
}

function collectCurrentPhysioInputs() {
  const w = parseFloat(getInputVal('bioWeight'));
  const fat = parseFloat(getInputVal('bioFat'));
  const muscle = parseFloat(getInputVal('bioMuscle'));
  const visceral = parseInt(getInputVal('bioVisceral'), 10);

  const speedTiro = parseFloat(getInputVal('hiitSpeedTiro'));
  const fcFinal = parseInt(getInputVal('hiitFcFinal'), 10);
  const hrr60 = parseInt(getInputVal('hiitHrr60'), 10);

  const z2Speed = parseFloat(getInputVal('z2Speed'));
  const z2Fc = parseInt(getInputVal('z2Fc'), 10);
  const z2Notes = getInputVal('z2Notes');

  return {
    currentBio: Number.isFinite(w) && w > 0 ? {
      date: getInputVal('bioDate'),
      weight: w,
      fat: Number.isFinite(fat) ? fat : null,
      muscle: Number.isFinite(muscle) ? muscle : null,
      visceral: Number.isFinite(visceral) ? visceral : null
    } : null,
    currentHiit: (Number.isFinite(fcFinal) && fcFinal > 0 && Number.isFinite(hrr60) && hrr60 > 0) ? {
      speedTiro: Number.isFinite(speedTiro) ? speedTiro : 0,
      fcFinal,
      hrr60,
      fonte: 'manual',
      protocolo: 'ativo',
      dropBpm: Math.max(0, fcFinal - hrr60)
    } : null,
    currentZ2: (Number.isFinite(z2Speed) && z2Speed > 0 && Number.isFinite(z2Fc) && z2Fc > 0) ? {
      speed: z2Speed,
      fc: z2Fc,
      notes: z2Notes
    } : null
  };
}

function collectDeloadContext() {
  const hipList = (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.hypertrophySessions))
    ? dashboardData.hypertrophySessions
    : [];
  const stagnatedMachines = typeof detectMachineStagnation === 'function'
    ? detectMachineStagnation(hipList, 3, 14)
    : [];
  const morningHist = (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.readinessHistory))
    ? dashboardData.readinessHistory
    : [];
  const morningReadiness = (typeof computeMorningReadinessStatus === 'function' && morningHist.length > 0)
    ? computeMorningReadinessStatus(morningHist)
    : null;
  const sessList = (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.sessions))
    ? dashboardData.sessions
    : [];
  const srpeLoad = (typeof computeSessionRpeLoad === 'function' && sessList.length > 0)
    ? computeSessionRpeLoad(sessList, null, {
        includeEstimated: true,
        hiitSessions: (dashboardData && Array.isArray(dashboardData.hiitSessions)) ? dashboardData.hiitSessions : [],
        z2Sessions: (dashboardData && Array.isArray(dashboardData.z2Sessions)) ? dashboardData.z2Sessions : [],
        profile: typeof getUserProfile === 'function' ? getUserProfile() : null
      })
    : null;
  return { stagnatedMachines, morningReadiness, srpeLoad };
}

/** @param {Record<string, any> | null | undefined} readiness @param {Record<string, any> | null | undefined} [deloadRecInput] */
function renderReadinessBottomSheetContent(readiness, deloadRecInput = null) {
  if (!readiness) return;
  const scoreEl = document.getElementById('readinessSheetScore');
  const tierEl = document.getElementById('readinessSheetTier');
  const recEl = document.getElementById('readinessSheetRec');
  const systemsEl = document.getElementById('readinessSheetSystems');
  const profileSummaryEl = document.getElementById('readinessSheetProfileSummary');

  const hasScore = readiness.score !== null && readiness.score !== undefined && Number.isFinite(Number(readiness.score));
  const confPct = Number.isFinite(Number(readiness.confidence)) ? Math.round(Number(readiness.confidence)) : 0;

  /** @type {Record<string, string>} */
  const toneBadgeMap = {
    emerald: 'px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/40',
    amber: 'px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-iosAmber/20 text-iosAmber border border-iosAmber/40',
    red: 'px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-ringMove/20 text-ringMoveText border border-ringMove/40',
    neutral: 'px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white/10 text-zinc-300 border border-white/15'
  };
  const toneBadge = toneBadgeMap[readiness.tone] || 'px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white/10 text-zinc-300 border border-white/15';

  /** @type {Record<string, string>} */
  const scoreToneMap = {
    emerald: 'text-iosEmerald',
    amber: 'text-iosAmber',
    red: 'text-ringMoveText',
    neutral: 'text-zinc-400'
  };
  const scoreTone = scoreToneMap[readiness.tone] || 'text-white';

  if (scoreEl) {
    scoreEl.textContent = hasScore ? String(readiness.score) : '—';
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
    profileSummaryEl.textContent = `Confiança ${confPct}% • ${z.heightCm} cm • ${z.age} anos • Z2 ${z.z2Min}–${z.z2Max} bpm • FCmáx ${z.maxHr}`;
  }

  if (systemsEl) {
    systemsEl.innerHTML = (readiness.systems || []).map((/** @type {any} */ sys) => {
      const sysHasData = sys.score !== null && sys.score !== undefined && Number.isFinite(Number(sys.score));
      const pct = sysHasData ? Math.max(0, Math.min(100, Math.round((Number(sys.score) / sys.max) * 100))) : 0;
      const scoreRight = sysHasData
        ? `${sys.score}<span class="text-zinc-400">/${sys.max}</span>`
        : '<span class="text-zinc-400">Sem dados</span>';
      return `
        <div class="bg-black/55 rounded-xl p-2.5 border border-white/10 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <i data-lucide="${escapeHtml(sys.icon)}" class="w-3.5 h-3.5 shrink-0" style="color:${escapeHtml(sys.color)}"></i>
              <span class="text-xs font-bold text-white truncate">${escapeHtml(sys.name)}</span>
              <span class="text-[11px] font-mono text-zinc-400 shrink-0">${escapeHtml(sys.short)}</span>
            </div>
            <span class="text-xs font-mono font-extrabold text-white tabular-nums shrink-0">${scoreRight}</span>
          </div>
          <div class="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div class="h-full rounded-full" style="width:${pct}%; background-color:${escapeHtml(sys.color)};"></div>
          </div>
          <div class="text-[11px] font-mono text-zinc-400">${escapeHtml(sys.detail)}</div>
        </div>
      `;
    }).join('');
    safeCreateIcons(systemsEl);
  }

  const deloadBox = document.getElementById('readinessSheetDeloadBox');
  if (deloadBox && typeof computeDeloadRecommendation === 'function') {
    const rec = deloadRecInput || computeDeloadRecommendation(readiness, collectDeloadContext());
    if (!rec || !rec.active) {
      deloadBox.classList.add('hidden');
    } else {
      const isRed = rec.tone === 'red';
      deloadBox.className = isRed
        ? 'p-2.5 rounded-xl bg-ringMove/15 border border-ringMove/40 space-y-1.5'
        : 'p-2.5 rounded-xl bg-iosAmber/15 border border-iosAmber/40 space-y-1.5';
      const deloadTitle = document.getElementById('readinessSheetDeloadTitle');
      const deloadTriggers = document.getElementById('readinessSheetDeloadTriggers');
      const deloadText = document.getElementById('readinessSheetDeloadText');
      if (deloadTitle) {
        deloadTitle.className = isRed
          ? 'text-[11px] font-bold uppercase tracking-wider text-ringMoveText'
          : 'text-[11px] font-bold uppercase tracking-wider text-iosAmber';
        deloadTitle.textContent = rec.shortLabel || 'Deload Multi-Gatilho Ativo';
      }
      if (deloadTriggers) {
        const list = Array.isArray(rec.triggers) ? rec.triggers : [];
        deloadTriggers.innerHTML = list.map((/** @type {any} */ t) => {
          const pillCls = t.severity === 'red'
            ? 'px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-ringMove/20 text-ringMoveText border border-ringMove/40'
            : 'px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-iosAmber/20 text-iosAmber border border-iosAmber/40';
          return `<span class="${pillCls}">${escapeHtml(t.label)}</span>`;
        }).join('');
      }
      if (deloadText) deloadText.textContent = rec.reason;
    }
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
      btn: 'inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-bold uppercase tracking-wider bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/40 shrink-0 transition-ui active:scale-[0.97]',
      dot: 'bg-iosEmerald',
      bio: 'text-xs sm:text-sm font-mono font-extrabold text-ringExercise'
    },
    amber: {
      btn: 'inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-bold uppercase tracking-wider bg-iosAmber/20 text-iosAmber border border-iosAmber/40 shrink-0 transition-ui active:scale-[0.97]',
      dot: 'bg-iosAmber',
      bio: 'text-xs sm:text-sm font-mono font-extrabold text-iosAmber'
    },
    red: {
      btn: 'inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-bold uppercase tracking-wider bg-ringMove/20 text-ringMoveText border border-ringMove/40 shrink-0 transition-ui active:scale-[0.97]',
      dot: 'bg-ringMove',
      bio: 'text-xs sm:text-sm font-mono font-extrabold text-ringMoveText'
    },
    neutral: {
      btn: 'inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-bold uppercase tracking-wider bg-white/10 text-zinc-300 border border-white/15 shrink-0 transition-ui active:scale-[0.97]',
      dot: 'bg-zinc-400',
      bio: 'text-xs sm:text-sm font-mono font-extrabold text-zinc-400'
    }
  }[readiness.tone] || {
    btn: 'inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl text-[11px] font-bold uppercase tracking-wider bg-white/10 text-zinc-300 border border-white/15 shrink-0 transition-ui active:scale-[0.97]',
    dot: 'bg-zinc-400',
    bio: 'text-xs sm:text-sm font-mono font-extrabold text-zinc-400'
  };

  if (motorBadge) {
    motorBadge.className = pillStyles.btn;
    motorBadge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${pillStyles.dot}"></span>${escapeHtml(readiness.badgeText)}`;
  }
  if (statusEl) {
    statusEl.textContent = readiness.statusLabel;
    statusEl.className = pillStyles.bio;
  }

  lastMotorReadiness = readiness;
  const deloadCtx = collectDeloadContext();
  const deloadRec = typeof computeDeloadRecommendation === 'function'
    ? computeDeloadRecommendation(readiness, deloadCtx)
    : null;
  const sheetDlg = getDialogEl('readinessBottomSheet');
  if (sheetDlg && (sheetDlg.open || sheetDlg.hasAttribute('open'))) {
    renderReadinessBottomSheetContent(readiness, deloadRec);
  }
  if (typeof updateDeloadBannerUI === 'function') updateDeloadBannerUI(readiness, deloadCtx);
  return readiness;
}

function openReadinessBottomSheet() {
  const readiness = updateMotorReadinessUI();
  renderReadinessBottomSheetContent(readiness);
  const dialog = getDialogEl('readinessBottomSheet');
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
  const dialog = getDialogEl('readinessBottomSheet');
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
  const p = typeof getUserProfile === 'function'
    ? getUserProfile()
    : { heightCm: 177, birthYear: 1986, restingHr: 58, maxHr: 185, sex: 'M', weeklyForcaTarget: 2, weeklyHiitTarget: 1, weeklyZ2MinTarget: 150 };
  /** @param {string} id @param {string | number} v */
  const setVal = (id, v) => {
    const el = getInputEl(id);
    if (el) el.value = String(v);
  };
  setVal('profileHeightInput', p.heightCm);
  setVal('profileBirthYearInput', p.birthYear);
  setVal('profileRestingHrInput', p.restingHr);
  setVal('profileMaxHrInput', p.maxHr);
  setVal('profileSexInput', p.sex || 'M');
  setVal('profileForcaTargetInput', p.weeklyForcaTarget ?? 2);
  setVal('profileHiitTargetInput', p.weeklyHiitTarget ?? 1);
  setVal('profileZ2TargetInput', p.weeklyZ2MinTarget ?? 150);
  previewProfileZonesInModal();
}

function previewProfileZonesInModal() {
  const el = document.getElementById('profileZonesPreview');
  if (!el || typeof computeKarvonenZones !== 'function') return;
  const draft = sanitizeUserProfile({
    heightCm: getInputVal('profileHeightInput'),
    birthYear: getInputVal('profileBirthYearInput'),
    restingHr: getInputVal('profileRestingHrInput'),
    maxHr: getInputVal('profileMaxHrInput')
  });
  const z = computeKarvonenZones(draft);
  el.innerHTML = `Idade ${Number(z.age)}a • Z2 Karvonen: <span class="whitespace-nowrap">${Number(z.z2Min)}–${Number(z.z2Max)} bpm</span> • 4x4: <span class="whitespace-nowrap">${Number(z.hiitMin)}–${Number(z.hiitMax)} bpm</span>`;
}

function applyTanakaMaxHrInModal() {
  const byVal = getInputVal('profileBirthYearInput');
  const age = computeAgeFromBirthYear(byVal);
  const tanaka = computeTanakaMaxHr(age);
  const maxEl = getInputEl('profileMaxHrInput');
  if (maxEl) maxEl.value = String(tanaka);
  previewProfileZonesInModal();
}

function updateBioAnalysis() {
  const rawW = getInputVal('bioWeight');
  const rawFat = getInputVal('bioFat');
  const rawMus = getInputVal('bioMuscle');
  const rawVisc = getInputVal('bioVisceral');

  const w = rawW !== '' ? parseFloat(rawW) : NaN;
  const fat = rawFat !== '' ? parseFloat(rawFat) : NaN;
  const muscle = rawMus !== '' ? parseFloat(rawMus) : NaN;
  const visceral = rawVisc !== '' ? parseInt(rawVisc, 10) : NaN;
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : { heightCm: 177 };

  const bmiEl = getInputEl('bioBmi');
  if (Number.isFinite(w) && w > 0 && bmiEl && (!bmiEl.value || bmiEl.dataset?.autoBmi === '1')) {
    const hM = (profile.heightCm || 177) / 100;
    bmiEl.value = (Math.round((w / (hM * hM)) * 10) / 10).toFixed(1);
    if (bmiEl.dataset) bmiEl.dataset.autoBmi = '1';
  }

  const heightBtn = document.getElementById('bioAutoHeightBtn');
  if (heightBtn) {
    heightBtn.textContent = `Auto (${(profile.heightCm / 100).toFixed(2).replace('.', ',')}m)`;
  }

  const musEl = document.getElementById('bioCalcMuscleKg');
  const fatEl = document.getElementById('bioCalcFatKg');
  const ewmaEl = document.getElementById('bioEwmaSummary');
  const ffmiEl = document.getElementById('bioFfmiVal');
  const mfEl = document.getElementById('bioMfRatioVal');

  const hasW = Number.isFinite(w) && w > 0;
  const hasFat = Number.isFinite(fat) && fat > 0;
  const hasMus = Number.isFinite(muscle) && muscle > 0;
  const bioHist = (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.bioHistory))
    ? dashboardData.bioHistory
    : [];
  const lastHist = bioHist.length > 0 ? bioHist[bioHist.length - 1] : null;
  const refW = lastHist && Number(lastHist.weight) > 0 ? Number(lastHist.weight) : NaN;
  const refMus = lastHist && Number(lastHist.muscle) > 0 ? Number(lastHist.muscle) : NaN;
  const refFat = lastHist && Number(lastHist.fat) > 0 ? Number(lastHist.fat) : NaN;

  if (musEl) {
    musEl.textContent = (hasW && hasMus)
      ? `${(w * (muscle / 100)).toFixed(2).replace('.', ',')} kg`
      : ((Number.isFinite(refW) && Number.isFinite(refMus)) ? `${(refW * (refMus / 100)).toFixed(2).replace('.', ',')} kg (últ.)` : '—');
  }
  if (fatEl) {
    fatEl.textContent = (hasW && hasFat)
      ? `${(w * (fat / 100)).toFixed(2).replace('.', ',')} kg`
      : ((Number.isFinite(refW) && Number.isFinite(refFat)) ? `${(refW * (refFat / 100)).toFixed(2).replace('.', ',')} kg (últ.)` : '—');
  }

  if (typeof computeBioTelemetry === 'function') {
    const curBio = hasW ? {
      date: getInputVal('bioDate'),
      weight: w,
      fat: hasFat ? fat : null,
      muscle: hasMus ? muscle : null,
      visceral: Number.isFinite(visceral) ? visceral : null
    } : null;
    const bioTel = computeBioTelemetry(dashboardData.bioHistory, curBio, profile);
    if (ewmaEl) {
      if (bioTel.sampleCount > 0 && bioTel.ewmaMuscleKg > 0) {
        const sign = bioTel.muscleKgTrendDelta >= 0 ? '+' : '';
        ewmaEl.textContent = `${bioTel.ewmaMuscleKg.toFixed(2).replace('.', ',')} kg (${sign}${bioTel.muscleKgTrendDelta.toFixed(2).replace('.', ',')})`;
      } else {
        ewmaEl.textContent = '—';
      }
    }
    if (ffmiEl) {
      ffmiEl.textContent = bioTel.ffmi > 0 ? `${bioTel.ffmi.toFixed(1).replace('.', ',')}` : '—';
    }
    if (mfEl) {
      mfEl.textContent = bioTel.mfRatio !== null ? bioTel.mfRatio.toFixed(2).replace('.', ',') : '—';
    }

    const recompCard = document.getElementById('bioRecompCard');
    const recompTitle = document.getElementById('bioRecompTitle');
    const recompBadge = document.getElementById('bioRecompBadge');
    const recompText = document.getElementById('bioRecompText');
    const recomp = bioTel.recomposition;
    if (recompCard && recomp) {
      /** @type {Record<string, { card: string, title: string, badge: string }>} */
      const recompTone = {
        emerald: {
          card: 'border-t border-iosEmerald/30 pt-2 space-y-1',
          title: 'text-[11px] font-bold uppercase tracking-wider text-iosEmerald',
          badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/40 shrink-0'
        },
        blue: {
          card: 'border-t border-iosBlue/30 pt-2 space-y-1',
          title: 'text-[11px] font-bold uppercase tracking-wider text-iosBlue',
          badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-iosBlue/20 text-iosBlue border border-iosBlue/40 shrink-0'
        },
        amber: {
          card: 'border-t border-iosAmber/30 pt-2 space-y-1',
          title: 'text-[11px] font-bold uppercase tracking-wider text-iosAmber',
          badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-iosAmber/20 text-iosAmber border border-iosAmber/40 shrink-0'
        },
        red: {
          card: 'border-t border-ringMove/35 pt-2 space-y-1',
          title: 'text-[11px] font-bold uppercase tracking-wider text-ringMoveText',
          badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-ringMove/20 text-ringMoveText border border-ringMove/40 shrink-0'
        },
        neutral: {
          card: 'border-t border-white/10 pt-2 space-y-1',
          title: 'text-[11px] font-bold uppercase tracking-wider text-zinc-300',
          badge: 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 border border-white/15 shrink-0'
        }
      };
      const rt = recompTone[recomp.tone] || recompTone.neutral;
      recompCard.className = rt.card;
      if (recompTitle) {
        recompTitle.className = rt.title;
        recompTitle.textContent = recomp.title;
      }
      if (recompBadge) {
        recompBadge.className = rt.badge;
        recompBadge.textContent = `${recomp.badge}${recomp.status !== 'insufficient' ? ` • ${recomp.windowDaysUsed}d` : ''}`;
      }
      if (recompText) {
        const ffmiSnippet = bioTel.ffmi > 0 && bioTel.ffmiClass
          ? ` FFMI ${bioTel.ffmi.toFixed(1).replace('.', ',')} (${bioTel.ffmiClass.label}).`
          : '';
        recompText.textContent = `${recomp.summary}${ffmiSnippet}`;
      }
    }
  }

  updateMotorReadinessUI();
}
