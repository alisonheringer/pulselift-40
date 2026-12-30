// @ts-check
/** @param {string} machineName */
function getMachineHistoricalPeak1RM(machineName) {
  const targetKey = String(machineName || '').trim().toLowerCase();
  if (!targetKey) return 0;

  let peak = 0;
  /** @param {Record<string, any> | null | undefined} st */
  const check = (st) => {
    if (!st) return;
    if (String(st.machine || '').trim().toLowerCase() !== targetKey) return;
    const w = Math.max(0, Number(st.weight) || 0);
    const r = Number(st.reps) || 0;
    if (r <= 0) return;
    const e1rm = typeof estimateExercise1RM === 'function'
      ? estimateExercise1RM(machineName, w, r, st.rir)
      : estimate1RM(w, r, st.rir);
    if (e1rm > peak) peak = e1rm;
  };

  const sessions = (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.hypertrophySessions))
    ? dashboardData.hypertrophySessions
    : [];
  sessions.forEach(sess => {
    (sess && Array.isArray(sess.sets) ? sess.sets : []).forEach(check);
  });

  const hasRealLastWorkout = Boolean(
    (typeof LAST_WORKOUT_DATE_FULL !== 'undefined' && LAST_WORKOUT_DATE_FULL) ||
    (typeof LAST_WORKOUT_DATE_SHORT !== 'undefined' && LAST_WORKOUT_DATE_SHORT) ||
    sessions.length > 0
  );
  if (peak === 0 && hasRealLastWorkout && typeof LAST_WORKOUT_SETS !== 'undefined' && Array.isArray(LAST_WORKOUT_SETS)) {
    LAST_WORKOUT_SETS.forEach(check);
  }
  return Number(peak.toFixed(2));
}

/** @param {Record<string, any> | null | undefined} setItem */
function isSetHistoricalPR(setItem) {
  if (!setItem) return false;
  const w = Math.max(0, Number(setItem.weight) || 0);
  const r = Number(setItem.reps) || 0;
  if (r <= 0) return false;
  const current1RM = typeof estimateExercise1RM === 'function'
    ? estimateExercise1RM(setItem.machine, w, r, setItem.rir)
    : estimate1RM(w, r, setItem.rir);
  if (current1RM <= 0) return false;
  const histPeak = getMachineHistoricalPeak1RM(setItem.machine);
  if (histPeak <= 0) return false;
  return current1RM > (histPeak + 0.05);
}

function triggerPRHaptic() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  } catch (e) {}
}

function triggerSetCompleteHaptic() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(15);
    }
  } catch (e) {}
}

/** @param {number} idx @param {boolean} [shouldCelebrate] */
function refreshSetPRUI(idx, shouldCelebrate) {
  const s = appState.sets[idx];
  if (!s) return;
  const isPR = isSetHistoricalPR(s);
  const rowEl = document.getElementById(`setRow-${idx}`);
  const badgeEl = document.getElementById(`setPrBadge-${idx}`);

  if (badgeEl) {
    badgeEl.classList.toggle('hidden', !isPR);
  }
  if (rowEl) {
    rowEl.classList.toggle('pr-record-row', isPR);
    rowEl.setAttribute('data-pr-active', isPR ? 'true' : 'false');
    if (shouldCelebrate && isPR) {
      rowEl.classList.remove('pr-glow-pulse');
      void rowEl.offsetWidth;
      rowEl.classList.add('pr-glow-pulse');
    } else if (!isPR) {
      rowEl.classList.remove('pr-glow-pulse');
    }
  }
  if (shouldCelebrate && isPR) {
    triggerPRHaptic();
    const eqType = typeof classifyMachineEquipmentType === 'function' ? classifyMachineEquipmentType(s.machine) : 'machine';
    const loadTxt = eqType === 'bodyweight' ? (s.weight > 0 ? `BW+${s.weight}kg` : 'BW') : `${s.weight}kg`;
    showToast(`Novo PR em ${s.machine}: ${loadTxt}×${s.reps}!`);
  }
}

function updatePresetHeaderCards() {
  const baseTon = computeTotalTonnage(appState.customBaseSets);
  const lastTon = computeTotalTonnage(LAST_WORKOUT_SETS);
  const suggTon = computeTotalTonnage(SUGGESTED_WORKOUT_SETS);
  const pctDiff = lastTon > 0 ? ((suggTon - lastTon) / lastTon) * 100 : 0;
  const sign = pctDiff >= 0 ? '+' : '';

  /** @param {string} id @param {string} txt */
  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  const hasPlateJump = Array.isArray(SUGGESTED_WORKOUT_SETS) && SUGGESTED_WORKOUT_SETS.some(s => String(s && s.badge || '').includes('+5'));
  setTxt('presetSub-base', `${baseTon.toLocaleString('pt-BR')} kg`);
  setTxt('presetBadge-last', LAST_WORKOUT_DATE_SHORT || 'Último');
  setTxt('presetSub-last', `${lastTon.toLocaleString('pt-BR')} kg`);
  setTxt('presetBadge-suggested', (pctDiff < 0 && hasPlateJump) ? '+5 kg' : `${sign}${pctDiff.toFixed(1).replace('.', ',')}%`);
  setTxt('presetSub-suggested', `${suggTon.toLocaleString('pt-BR')} kg`);
}


function hasOngoingWorkoutProgress() {
  return appState.sets.some(s => s.completed);
}

/** @param {string} presetKey @param {boolean} [notify] */
function loadSessionPreset(presetKey, notify = true) {
  if (hasOngoingWorkoutProgress() && presetKey !== appState.activePreset) {
    const { doneSetsCount } = getCompletedSetsCount();
    openSessionProtectModal(
      'Substituir Treino em Andamento?',
      `Você já concluiu ${doneSetsCount} Set(s) nesta sessão. Carregar a sessão "${presetKey === 'base' ? 'Base' : presetKey === 'last' ? 'Último' : 'Sugestão'}" irá zerar as marcações atuais.`,
      () => applySessionPresetData(presetKey, notify)
    );
    return;
  }
  applySessionPresetData(presetKey, notify);
}

function openResetConfirmModal() {
  openSessionProtectModal(
    'Reiniciar Sessão Atual?',
    'Isso desmarcará os Sets concluídos e restaurará os pesos originais da sessão selecionada.',
    () => {
      applySessionPresetData(appState.activePreset, false);
      showToast('Sessão reiniciada com sucesso.');
    }
  );
}

/**
 * @param {string} title
 * @param {string} desc
 * @param {() => void} onConfirm
 * @param {{ cancelLabel?: string, confirmLabel?: string, confirmClass?: string }} [options]
 */
function openSessionProtectModal(title, desc, onConfirm, options = {}) {
  const modal = getDialogEl('sessionProtectModal');
  const titleEl = document.getElementById('protectModalTitle');
  const descEl = document.getElementById('protectModalDesc');
  const cancelBtn = document.getElementById('cancelProtectActionBtn');
  const btn = document.getElementById('confirmProtectActionBtn');
  if (!modal || !btn) return;
  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = desc;
  if (cancelBtn) cancelBtn.textContent = options.cancelLabel || 'Manter Treino Atual';
  btn.textContent = options.confirmLabel || 'Sim, Substituir';
  btn.className = options.confirmClass || 'px-4 py-2.5 rounded-xl bg-ringMoveFill text-white text-xs font-bold';
  btn.onclick = () => {
    closeSessionProtectModal();
    onConfirm();
  };
  try {
    if (typeof modal.showModal === 'function') {
      if (!modal.open) modal.showModal();
    } else {
      modal.setAttribute('open', '');
    }
  } catch (e) {
    modal.setAttribute('open', '');
  }
}

function closeSessionProtectModal() {
  const modal = getDialogEl('sessionProtectModal');
  if (!modal) return;
  try {
    if (typeof modal.close === 'function' && modal.open) {
      modal.close();
    } else {
      modal.removeAttribute('open');
    }
  } catch (e) {
    modal.removeAttribute('open');
  }
}

/** @param {string} presetKey @param {boolean} [notify] */
function applySessionPresetData(presetKey, notify = true) {
  appState.activePreset = presetKey;
  appState.collapsedBisets = {};
  let sourceList = SUGGESTED_WORKOUT_SETS;
  if (presetKey === 'base') {
    sourceList = appState.customBaseSets;
  } else if (presetKey === 'last') {
    sourceList = LAST_WORKOUT_SETS;
  }

  /** @type {Record<string, number>} */
  const machineOccurrenceCounter = {};
  appState.sets = sourceList.map((item, idx) => {
    const mKey = String(item.machine || '').toLowerCase();
    const occ = machineOccurrenceCounter[mKey] || 0;
    machineOccurrenceCounter[mKey] = occ + 1;
    const histRef = getMachineHistoricalRef(item.machine, occ);

    return {
      serie: item.serie || (idx + 1),
      biset: item.biset || Math.ceil((idx + 1) / 2),
      axis: item.axis || (idx % 2 === 0 ? 'Superior' : 'Inferior'),
      machine: item.machine,
      weight: parseInt(String(item.weight), 10) || 0,
      reps: parseInt(String(item.reps), 10) || 0,
      lastW: histRef.lastW,
      lastR: histRef.lastR,
      rir: null,
      badge: item.badge || '',
      completed: false
    };
  });

  normalizeSetsOrder();
  updatePresetButtonsUI(presetKey);
  updatePresetHeaderCards();
  renderBisets();
  updateSummaryMetrics();
  syncState();

  if (notify) {
    const lastTon = computeTotalTonnage(LAST_WORKOUT_SETS).toLocaleString('pt-BR');
    const suggTon = computeTotalTonnage(SUGGESTED_WORKOUT_SETS).toLocaleString('pt-BR');
    /** @type {Record<string, string>} */
    const msgMap = {
      base: 'Sessão Base carregada.',
      last: `Último Treino (${LAST_WORKOUT_DATE_SHORT} • ${lastTon} kg) carregado.`,
      suggested: `Sugestão de Evolução (+5 kg / +reps • ${suggTon} kg) carregada.`
    };
    showToast(msgMap[presetKey] || '');
  }
}

/** @param {string} presetKey */
function updatePresetButtonsUI(presetKey) {
  ['base', 'last', 'suggested'].forEach(k => {
    const btn = document.getElementById(`presetBtn-${k}`);
    if (!btn) return;
    if (k === presetKey) {
      btn.className = 'preset-btn py-2 px-2 rounded-lg text-left transition-ui active:scale-[0.97] bg-iosInput border border-ringMove/70 shadow-sm';
      btn.setAttribute('aria-selected', 'true');
    } else {
      btn.className = 'preset-btn py-2 px-2 rounded-lg text-left transition-ui active:scale-[0.97] hover:bg-white/5 border border-transparent';
      btn.setAttribute('aria-selected', 'false');
    }
  });
}

/** @param {Record<string, any> | null | undefined} readiness @param {Record<string, any> | null | undefined} [context] */
function updateDeloadBannerUI(readiness, context = null) {
  const banner = document.getElementById('hypertrophyDeloadBanner');
  const reasonEl = document.getElementById('hypertrophyDeloadReason');
  if (!banner || typeof computeDeloadRecommendation !== 'function') return;
  const ctx = context || (typeof collectDeloadContext === 'function' ? collectDeloadContext() : null);
  const rec = computeDeloadRecommendation(readiness, ctx);
  if (!rec.active) {
    banner.classList.add('hidden');
    return;
  }
  banner.className = rec.tone === 'red'
    ? 'bg-ringMove/15 border border-ringMove/40 rounded-2xl px-3 py-2 flex items-center justify-between gap-2'
    : 'bg-iosAmber/15 border border-iosAmber/40 rounded-2xl px-3 py-2 flex items-center justify-between gap-2';
  const trigTags = Array.isArray(rec.triggers) && rec.triggers.length > 0
    ? `[${rec.triggers.map((/** @type {any} */ t) => t.label).join(' + ')}] `
    : '';
  if (reasonEl) reasonEl.textContent = `${trigTags}${rec.reason}`;
}

function executeSmartDeload() {
  if (typeof computeDeloadSessionPlan !== 'function' && typeof computeDeloadSetTarget !== 'function') return;
  const prevSets = JSON.parse(JSON.stringify(appState.sets));
  const prevCollapsed = { ...(appState.collapsedBisets || {}) };
  const rawReadiness = (typeof lastMotorReadiness !== 'undefined' && lastMotorReadiness) ? lastMotorReadiness : null;
  const deloadCtx = typeof collectDeloadContext === 'function' ? collectDeloadContext() : null;
  const deloadRec = typeof computeDeloadRecommendation === 'function'
    ? computeDeloadRecommendation(rawReadiness, deloadCtx)
    : null;
  const readiness = (deloadRec && deloadRec.severity === 'protecao')
    ? { ...(rawReadiness || {}), tier: 'protecao' }
    : rawReadiness;

  let summaryMsg = 'Deload por volume aplicado (placas de 5 kg preservadas).';
  if (typeof computeDeloadSessionPlan === 'function') {
    const plan = computeDeloadSessionPlan(appState.sets, readiness);
    appState.sets = plan.sets;
    appState.collapsedBisets = {};
    summaryMsg = plan.removedSetCount > 0
      ? `Deload por volume: ${plan.originalSetCount}→${plan.keptSetCount} Sets (-${plan.volumeReductionPct}% vol., RIR ${plan.rirTarget}, placas 5 kg intactas).`
      : `Deload por volume aplicado (RIR ${plan.rirTarget}, placas de 5 kg intactas).`;
  } else {
    appState.sets.forEach(s => {
      const next = computeDeloadSetTarget(s.weight, s.reps);
      s.weight = next.weight;
      s.reps = next.reps;
      s.rir = next.rirTarget || 3;
      s.badge = 'Deload Vol.';
    });
  }

  normalizeSetsOrder();
  renderBisets();
  updateSummaryMetrics();
  syncState();
  showToast(summaryMsg, {
    actionLabel: 'Desfazer',
    durationMs: 6000,
    onAction: () => {
      appState.sets = prevSets;
      appState.collapsedBisets = prevCollapsed;
      normalizeSetsOrder();
      renderBisets();
      updateSummaryMetrics();
      syncState();
      showToast('Sessão restaurada antes do Deload.');
    }
  });
}

function applySmartDeloadSession() {
  if (hasOngoingWorkoutProgress()) {
    openSessionProtectModal(
      'Aplicar Deload por Volume?',
      'Reduz ~35–45% do volume de Sets e ajusta reps para RIR 3–4 (Bell 2023), preservando as cargas em placas de 5 kg.',
      () => executeSmartDeload(),
      { confirmLabel: 'Aplicar Deload', confirmClass: 'px-4 py-2 rounded-xl bg-iosAmber text-black text-xs font-extrabold' }
    );
    return;
  }
  executeSmartDeload();
}

function addCustomBiset() {
  const currentSetNums = getUniqueSetNumbers();
  const nextSetNum = currentSetNums.length > 0 ? Math.max(...currentSetNums) + 1 : 1;

  const defaultM1 = MACHINE_CATALOG[0] || 'Arm curl';
  const defaultM2 = MACHINE_CATALOG[1] || 'Leg extension';

  const occ1 = appState.sets.filter(s => s.machine === defaultM1).length;
  const occ2 = appState.sets.filter(s => s.machine === defaultM2).length;
  const ref1 = getMachineHistoricalRef(defaultM1, occ1);
  const ref2 = getMachineHistoricalRef(defaultM2, occ2);

  appState.sets.push(
    {
      serie: appState.sets.length + 1,
      biset: nextSetNum,
      axis: 'Superior',
      machine: defaultM1,
      weight: appState.activePreset === 'suggested' ? ref1.suggW : ref1.lastW,
      reps: appState.activePreset === 'suggested' ? ref1.suggR : ref1.lastR,
      lastW: ref1.lastW,
      lastR: ref1.lastR,
      badge: appState.activePreset === 'suggested' ? (ref1.badge || 'Novo') : 'Novo',
      completed: false
    },
    {
      serie: appState.sets.length + 2,
      biset: nextSetNum,
      axis: 'Inferior',
      machine: defaultM2,
      weight: appState.activePreset === 'suggested' ? ref2.suggW : ref2.lastW,
      reps: appState.activePreset === 'suggested' ? ref2.suggR : ref2.lastR,
      lastW: ref2.lastW,
      lastR: ref2.lastR,
      badge: appState.activePreset === 'suggested' ? (ref2.badge || 'Novo') : 'Novo',
      completed: false
    }
  );

  normalizeSetsOrder();
  renderBisets();
  updateSummaryMetrics();
  syncState();
  showToast(`Set ${nextSetNum} adicionado (iniciado com 2 exercícios).`);
}

function addCoreCalvesComplement() {
  const prevLen = appState.sets.length;
  const currentSetNums = getUniqueSetNumbers();
  const nextSetNum = currentSetNums.length > 0 ? Math.max(...currentSetNums) + 1 : 1;

  const calfName = 'Calf raise';
  const coreName = 'Abdominal crunch';
  if (!MACHINE_CATALOG.some(m => m.toLowerCase() === calfName.toLowerCase())) MACHINE_CATALOG.push(calfName);
  if (!MACHINE_CATALOG.some(m => m.toLowerCase() === coreName.toLowerCase())) MACHINE_CATALOG.push(coreName);

  const occCalf = appState.sets.filter(s => String(s.machine || '').toLowerCase() === calfName.toLowerCase()).length;
  const occCore = appState.sets.filter(s => String(s.machine || '').toLowerCase() === coreName.toLowerCase()).length;
  const refCalf = getMachineHistoricalRef(calfName, occCalf);
  const refCore = getMachineHistoricalRef(coreName, occCore);

  const snap5 = (/** @type {number} */ v, /** @type {number} */ fb) => Math.max(5, Math.round((Number(v) > 0 ? Number(v) : fb) / 5) * 5);
  const clampR = (/** @type {number} */ r) => Math.max(8, Math.min(12, Math.round(Number(r) || 10)));
  const useSugg = appState.activePreset === 'suggested';

  const calfW = snap5(useSugg ? refCalf.suggW : refCalf.lastW, 50);
  const calfR = clampR(useSugg ? refCalf.suggR : refCalf.lastR);
  const coreW = snap5(useSugg ? refCore.suggW : refCore.lastW, 25);
  const coreR = clampR(useSugg ? refCore.suggR : refCore.lastR);

  appState.sets.push(
    {
      serie: appState.sets.length + 1, biset: nextSetNum, axis: 'Inferior', machine: calfName,
      weight: calfW, reps: calfR, lastW: refCalf.lastW || calfW, lastR: refCalf.lastR || calfR,
      badge: 'Base 40+', completed: false
    },
    {
      serie: appState.sets.length + 2, biset: nextSetNum, axis: 'Core', machine: coreName,
      weight: coreW, reps: coreR, lastW: refCore.lastW || coreW, lastR: refCore.lastR || coreR,
      badge: 'Base 40+', completed: false
    }
  );

  normalizeSetsOrder();
  renderBisets();
  updateSummaryMetrics();
  syncState();
  if (typeof showToast === 'function') {
    showToast(`Set ${nextSetNum} (+ Core & Panturrilha) adicionado.`, {
      actionLabel: 'Desfazer',
      durationMs: 6000,
      onAction: () => {
        appState.sets.splice(prevLen);
        normalizeSetsOrder();
        renderBisets();
        updateSummaryMetrics();
        syncState();
      }
    });
  }
}

/** @param {number | string} setNum */
function addExerciseToSet(setNum) {
  const targetSetNum = Number(setNum);
  /** @type {Array<number>} */
  const groupIndices = [];
  appState.sets.forEach((s, idx) => {
    if (s.biset === targetSetNum) groupIndices.push(idx);
  });

  if (groupIndices.length >= 3) {
    showToast(`O Set ${targetSetNum} já atingiu o limite máximo de 3 exercícios.`);
    return;
  }

  const usedInSet = groupIndices.map(i => appState.sets[i].machine);
  const candidateMachine = MACHINE_CATALOG.find(m => !usedInSet.includes(m)) || MACHINE_CATALOG[0] || 'Abdominal crunch';

  const occ = appState.sets.filter(s => s.machine === candidateMachine).length;
  const ref = getMachineHistoricalRef(candidateMachine, occ);

  const lastIdxInSet = groupIndices.length > 0 ? groupIndices[groupIndices.length - 1] : appState.sets.length - 1;

  groupIndices.forEach(i => {
    appState.sets[i].completed = false;
  });
  appState.collapsedBisets[targetSetNum] = false;

  const newEx = {
    serie: lastIdxInSet + 2,
    biset: targetSetNum,
    axis: groupIndices.length % 2 === 0 ? 'Superior' : 'Inferior',
    machine: candidateMachine,
    weight: appState.activePreset === 'suggested' ? ref.suggW : ref.lastW,
    reps: appState.activePreset === 'suggested' ? ref.suggR : ref.lastR,
    lastW: ref.lastW,
    lastR: ref.lastR,
    badge: appState.activePreset === 'suggested' ? (ref.badge || 'Novo') : 'Novo',
    completed: false
  };

  appState.sets.splice(lastIdxInSet + 1, 0, newEx);
  normalizeSetsOrder();
  renderBisets();
  updateSummaryMetrics();
  syncState();
  showToast(`Exercício adicionado ao Set ${targetSetNum} (${groupIndices.length + 1}/3).`);
}

/** @param {number} setIdx */
function removeExerciseFromSet(setIdx) {
  if (appState.sets.length <= 1) {
    showToast('Mantenha pelo menos 1 exercício na sessão.');
    return;
  }
  const target = appState.sets[setIdx];
  if (!target) return;
  const setNum = target.biset;
  const removedMachine = target.machine;
  const prevSets = appState.sets.map(s => ({ ...s }));
  const prevCollapsed = { ...(appState.collapsedBisets || {}) };

  appState.sets.splice(setIdx, 1);
  normalizeSetsOrder();
  renderBisets();
  updateSummaryMetrics();
  syncState();
  showToast(`"${removedMachine}" removido do Set ${setNum}.`, {
    actionLabel: 'Desfazer',
    durationMs: 6000,
    onAction: () => {
      appState.sets = prevSets;
      appState.collapsedBisets = prevCollapsed;
      normalizeSetsOrder();
      renderBisets();
      updateSummaryMetrics();
      syncState();
      showToast(`"${removedMachine}" restaurado no Set ${setNum}.`);
    }
  });
}

/** @param {number | string} bisetNum */
function removeBiset(bisetNum) {
  const remaining = appState.sets.filter(s => s.biset !== Number(bisetNum));
  if (remaining.length === 0) {
    showToast('Mantenha pelo menos 1 Set ativo no treino.');
    return;
  }
  const prevSets = appState.sets.map(s => ({ ...s }));
  const prevCollapsed = { ...(appState.collapsedBisets || {}) };

  appState.sets = remaining;
  normalizeSetsOrder();
  renderBisets();
  updateSummaryMetrics();
  syncState();
  showToast(`Set ${bisetNum} removido.`, {
    actionLabel: 'Desfazer',
    durationMs: 6000,
    onAction: () => {
      appState.sets = prevSets;
      appState.collapsedBisets = prevCollapsed;
      normalizeSetsOrder();
      renderBisets();
      updateSummaryMetrics();
      syncState();
      showToast(`Set ${bisetNum} restaurado.`);
    }
  });
}

/** @param {number} bisetNum @param {Array<WorkoutSet & { index: number }>} group */
function buildBisetCardElement(bisetNum, group) {
  const isBisetCompleted = group.every(s => s.completed);
  const isCollapsed = Boolean(appState.collapsedBisets[bisetNum]);

  const card = document.createElement('div');
  card.setAttribute('data-biset-card', String(bisetNum));
  const compactSetSummary = group.map(g => `${escapeHtml(g.machine)} (${Number(g.weight) || 0}kg×${Number(g.reps) || 0})`).join(' + ');

  if (isBisetCompleted && isCollapsed) {
    card.className = 'rounded-2xl px-2.5 py-1.5 transition-colors bg-iosCard/60 border border-iosEmerald/50 shadow-sm';
    card.innerHTML = `
      <div class="flex items-center justify-between gap-1.5">
        <button type="button" data-act="toggleBisetCollapse" data-arg="${bisetNum}" class="flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-1.5 text-left py-1 px-1 rounded-xl focus:outline-none" title="Expandir Set ${bisetNum}" aria-label="Expandir Set ${bisetNum} concluído">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="text-xs font-extrabold uppercase tracking-wider text-iosEmerald shrink-0">Set ${bisetNum}</span>
            <span class="text-zinc-400 shrink-0">•</span>
            <span class="text-xs font-medium text-zinc-200 truncate">${compactSetSummary}</span>
          </div>
          <span class="px-2 py-0.5 rounded-full bg-iosEmerald/15 text-iosEmerald border border-iosEmerald/30 text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-0.5 shrink-0">
            <span>OK</span>
            <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
          </span>
        </button>
        <button type="button" data-act="toggleBisetCompleted" data-arg="${bisetNum}" class="w-11 h-11 rounded-xl bg-iosEmerald text-black flex items-center justify-center shadow-sm active:scale-95 transition-transform shrink-0" title="Reabrir Set ${bisetNum}" aria-label="Reabrir Set ${bisetNum}">
          <i data-lucide="check" class="w-5 h-5 stroke-[3]"></i>
        </button>
      </div>
    `;
    return card;
  }

  card.className = `rounded-2xl p-2.5 transition-colors border ${isBisetCompleted ? 'bg-iosCard/75 border-iosEmerald/50' : 'bg-iosCard border-white/10'}`;

  const addExBtnHTML = group.length < 3
    ? `<button type="button" data-act="addExerciseToSet" data-arg="${bisetNum}" class="px-2.5 h-11 rounded-xl bg-ringExercise/15 hover:bg-ringExercise/25 active:scale-[0.97] text-ringExercise border border-ringExercise/30 text-[11px] font-bold flex items-center gap-1 transition-ui" title="Adicionar exercício a este Set (${group.length}/3)" aria-label="Adicionar exercício ao Set ${bisetNum}">
         <i data-lucide="plus" class="w-3.5 h-3.5"></i>
         <span>Exercício</span>
       </button>`
    : `<span class="text-[11px] font-mono px-2 py-1 rounded bg-white/5 text-zinc-400">Máx 3/3</span>`;

  const setCompleteBtnHTML = `<button type="button" data-act="toggleBisetCompleted" data-arg="${bisetNum}" class="px-3 h-11 rounded-xl flex items-center justify-center gap-1.5 transition-ui shrink-0 active:scale-[0.97] text-xs font-extrabold ${
    isBisetCompleted
      ? 'bg-iosEmerald text-black shadow-md shadow-iosEmerald/30'
      : 'bg-iosInput hover:bg-zinc-700 text-white border border-white/15'
  }" title="Concluir Set ${bisetNum}" aria-label="${isBisetCompleted ? `Reabrir Set ${bisetNum}` : `Concluir Set ${bisetNum}`}">
    <i data-lucide="check" class="w-4 h-4 stroke-[3]"></i>
    <span class="hidden sm:inline">${isBisetCompleted ? 'Concluído' : 'Concluir'}</span>
  </button>`;

  const collapseBtnHTML = isBisetCompleted
    ? `<button type="button" data-act="toggleBisetCollapse" data-arg="${bisetNum}" class="text-[11px] font-bold px-2.5 h-11 rounded-xl bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/30 flex items-center gap-0.5" aria-label="Recolher Set ${bisetNum}">
         <span>Recolher</span>
         <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
       </button>`
    : '';

  const stagnatedSet = new Set(
    (typeof detectMachineStagnation === 'function' && typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.hypertrophySessions))
      ? detectMachineStagnation(dashboardData.hypertrophySessions, 3, 14).map(x => String(x.machine || '').toLowerCase())
      : []
  );

  let rowsHTML = '';
  group.forEach((s) => {
    const isPR = isSetHistoricalPR(s);
    const isPlateau = stagnatedSet.has(String(s.machine || '').toLowerCase());
    const eqType = typeof classifyMachineEquipmentType === 'function' ? classifyMachineEquipmentType(s.machine) : 'machine';
    const isBodyweight = eqType === 'bodyweight';
    const safeMachineLabel = escapeHtml(s.machine);
    const progressionPill = s.badge
      ? `<span class="text-[11px] leading-none font-mono font-bold px-1.5 py-0.5 rounded bg-ringExercise/15 text-ringExercise border border-ringExercise/30">${escapeHtml(s.badge)}</span>`
      : '';
    const plateauPill = isPlateau
      ? `<span class="text-[11px] leading-none font-mono font-bold px-1.5 py-0.5 rounded bg-iosAmber/15 text-iosAmber border border-iosAmber/40">Platô</span>`
      : '';
    const eqPill = isBodyweight
      ? `<span class="text-[11px] leading-none font-mono font-bold px-1.5 py-0.5 rounded bg-ringStand/15 text-ringStand border border-ringStand/30">BW</span>`
      : '';
    const prPill = `<span id="setPrBadge-${s.index}" data-pr-badge class="${isPR ? '' : 'hidden '}text-[11px] leading-none font-mono font-bold px-1.5 py-0.5 rounded bg-ringStand/20 text-ringStand border border-ringStand/40">★ PR</span>`;

    const catalogPool = MACHINE_CATALOG.includes(s.machine)
      ? MACHINE_CATALOG
      : [s.machine, ...MACHINE_CATALOG];

    const machineOptions = catalogPool.map(m => {
      const safeM = escapeHtml(m);
      return `<option value="${safeM}" ${m === s.machine ? 'selected' : ''}>${safeM}</option>`;
    }).join('');

    const activeRir = (s.rir !== null && s.rir !== undefined && String(s.rir) !== '' && Number.isFinite(Number(s.rir)))
      ? Number(s.rir)
      : null;
    const rirChipsHTML = [0, 1, 2, 3, 4].map(val => {
      const isSel = activeRir === val;
      const cls = isSel
        ? 'h-11 min-w-[44px] flex-1 rounded-xl font-mono font-extrabold text-xs bg-ringStand/20 text-ringStand border border-ringStand/60 active:scale-[0.97] transition-ui'
        : 'h-11 min-w-[44px] flex-1 rounded-xl font-mono font-bold text-xs bg-iosInput/75 text-zinc-300 border border-transparent hover:text-white active:scale-[0.97] transition-ui';
      return `<button type="button" id="rirBtn-${s.index}-${val}" data-rir-chip="${val}" aria-pressed="${isSel ? 'true' : 'false'}" aria-label="RIR ${val} para ${safeMachineLabel}" data-act="toggleSetRir" data-arg="${s.index}" data-arg2="${val}" class="${cls}">${val}</button>`;
    }).join('');

    rowsHTML += `
      <div id="setRow-${s.index}" data-pr-active="${isPR ? 'true' : 'false'}" class="p-2 rounded-xl transition-colors ${s.completed ? 'bg-black/35' : 'bg-black/55'} ${isPR ? 'pr-record-row border' : ''} space-y-2">
        
        <div class="flex items-center justify-between gap-1.5">
          <div class="relative flex-1 min-w-0">
            <select data-chg="updateSetMachine" data-arg="${s.index}" aria-label="Máquina da série ${s.serie} do Set ${bisetNum}" class="w-full min-h-[44px] appearance-none bg-iosInput text-xs sm:text-sm font-bold text-white rounded-xl pl-3 pr-7 py-2.5 border border-white/10 focus:outline-none focus:border-ringMove truncate">
              ${machineOptions}
            </select>
            <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"></i>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <div class="flex flex-col items-end justify-center gap-0.5">
              <span class="text-[11px] leading-tight font-mono text-zinc-300 bg-white/5 px-1.5 py-0.5 rounded">
                Últ: ${isBodyweight ? ((Number(s.lastW) || 0) > 0 ? `BW+${Number(s.lastW) || 0}kg` : 'BW') : `${Number(s.lastW) || 0}kg`}×${Number(s.lastR) || 0}
              </span>
              <div class="flex items-center gap-1">
                ${eqPill}
                ${prPill}
                ${plateauPill}
                ${progressionPill}
              </div>
            </div>
            <button type="button" data-act="removeExerciseFromSet" data-arg="${s.index}" class="w-11 h-11 rounded-xl bg-iosInput hover:bg-ringMove/20 text-zinc-300 hover:text-ringMoveText flex items-center justify-center shrink-0 active:scale-[0.97] transition-ui" title="Excluir este exercício do Set ${bisetNum}" aria-label="Remover ${safeMachineLabel} do Set ${bisetNum}">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-1.5">
          
          <div class="flex items-center justify-between bg-iosCard p-0.5 rounded-xl border border-white/10 min-w-0">
            <button type="button" data-act="adjustWeight" data-arg="${s.index}" data-arg2="-5" aria-label="Diminuir carga de ${safeMachineLabel} em 5 kg" class="w-11 h-11 rounded-lg bg-iosInput hover:bg-zinc-700 active:scale-[0.97] transition-transform font-mono font-bold text-xs sm:text-sm text-zinc-200 tabular-nums flex items-center justify-center shrink-0 select-none">-5</button>
            <div class="relative flex-1 min-w-0 flex items-center justify-center">
              <input id="weightInput-${s.index}" type="number" inputmode="numeric" step="5" value="${Number(s.weight) || 0}" aria-label="Carga em kg para ${safeMachineLabel}" data-chg="setExactWeight" data-arg="${s.index}" class="w-full min-h-[44px] bg-transparent text-center font-mono font-extrabold text-sm sm:text-base text-white focus:outline-none tabular-nums pb-3 pt-0.5" />
              <span aria-hidden="true" class="pointer-events-none absolute bottom-1 inset-x-0 text-center text-[11px] font-semibold uppercase tracking-wider text-zinc-400 leading-none">${isBodyweight ? '+kg' : 'kg'}</span>
            </div>
            <button type="button" data-act="adjustWeight" data-arg="${s.index}" data-arg2="5" aria-label="Aumentar carga de ${safeMachineLabel} em 5 kg" class="w-11 h-11 rounded-lg bg-iosInput hover:bg-zinc-700 active:scale-[0.97] transition-transform font-mono font-bold text-xs sm:text-sm text-zinc-200 tabular-nums flex items-center justify-center shrink-0 select-none">+5</button>
          </div>

          <div class="flex items-center justify-between bg-iosCard p-0.5 rounded-xl border border-white/10 min-w-0">
            <button type="button" data-act="adjustReps" data-arg="${s.index}" data-arg2="-1" aria-label="Diminuir repetições de ${safeMachineLabel} em 1" class="w-11 h-11 rounded-lg bg-iosInput hover:bg-zinc-700 active:scale-[0.97] transition-transform font-mono font-bold text-xs sm:text-sm text-zinc-200 tabular-nums flex items-center justify-center shrink-0 select-none">-1</button>
            <div class="relative flex-1 min-w-0 flex items-center justify-center">
              <input id="repsInput-${s.index}" type="number" inputmode="numeric" step="1" value="${Number(s.reps) || 0}" aria-label="Repetições para ${safeMachineLabel}" data-chg="setExactReps" data-arg="${s.index}" class="w-full min-h-[44px] bg-transparent text-center font-mono font-extrabold text-sm sm:text-base text-white focus:outline-none tabular-nums pb-3 pt-0.5" />
              <span aria-hidden="true" class="pointer-events-none absolute bottom-1 inset-x-0 text-center text-[11px] font-semibold uppercase tracking-wider text-zinc-400 leading-none">reps</span>
            </div>
            <button type="button" data-act="adjustReps" data-arg="${s.index}" data-arg2="1" aria-label="Aumentar repetições de ${safeMachineLabel} em 1" class="w-11 h-11 rounded-lg bg-iosInput hover:bg-zinc-700 active:scale-[0.97] transition-transform font-mono font-bold text-xs sm:text-sm text-zinc-200 tabular-nums flex items-center justify-center shrink-0 select-none">+1</button>
          </div>

        </div>

        <div class="flex items-center gap-1.5" role="group" aria-label="RIR opcional para ${safeMachineLabel}">
          <span class="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400 shrink-0 w-7">RIR</span>
          <div class="flex items-center gap-1 flex-1 min-w-0">
            ${rirChipsHTML}
          </div>
        </div>

      </div>
    `;
  });

  card.innerHTML = `
    <div class="flex items-center justify-between mb-2 gap-1.5">
      <div class="flex items-center gap-1.5 min-w-0">
        <span class="text-xs font-extrabold uppercase tracking-wider text-white shrink-0">Set ${bisetNum}</span>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        ${addExBtnHTML}
        ${setCompleteBtnHTML}
        ${collapseBtnHTML}
        <button type="button" data-act="removeBiset" data-arg="${bisetNum}" class="w-11 h-11 text-zinc-400 hover:text-ringMoveText rounded-xl hover:bg-ringMove/15 flex items-center justify-center transition-colors" title="Remover Set ${bisetNum} inteiro" aria-label="Remover Set ${bisetNum} inteiro">
          <i data-lucide="trash-2" class="w-4 h-4"></i>
        </button>
      </div>
    </div>
    <div class="space-y-2">
      ${rowsHTML}
    </div>
  `;
  return card;
}

/** @param {number | string} bisetNum */
function refreshSingleBisetCard(bisetNum) {
  const container = document.getElementById('bisetsContainer');
  if (!container || typeof container.querySelector !== 'function') {
    renderBisets();
    return false;
  }
  const targetKey = Number(bisetNum);
  const existing = container.querySelector(`[data-biset-card="${targetKey}"]`);
  if (!existing || typeof existing.replaceWith !== 'function') {
    renderBisets();
    return false;
  }
  /** @type {Array<WorkoutSet & { index: number }>} */
  const group = [];
  appState.sets.forEach((s, idx) => {
    if (Number(s.biset || 1) === targetKey) {
      group.push({ ...s, index: idx });
    }
  });
  if (group.length === 0) {
    renderBisets();
    return false;
  }
  const nextCard = buildBisetCardElement(targetKey, group);
  existing.replaceWith(nextCard);
  safeCreateIcons(nextCard);
  return true;
}

function renderBisets() {
  const container = document.getElementById('bisetsContainer');
  if (!container) return;
  container.innerHTML = '';

  /** @type {Record<number, Array<WorkoutSet & { index: number }>>} */
  const bisetGroups = {};
  /** @type {Array<number>} */
  const orderedGroupKeys = [];
  appState.sets.forEach((s, idx) => {
    const groupKey = s.biset || 1;
    if (!bisetGroups[groupKey]) {
      bisetGroups[groupKey] = [];
      orderedGroupKeys.push(groupKey);
    }
    bisetGroups[groupKey].push({ ...s, index: idx });
  });

  orderedGroupKeys.forEach(bisetNum => {
    container.appendChild(buildBisetCardElement(bisetNum, bisetGroups[bisetNum]));
  });

  if (typeof renderHypertrophyActionStrip === 'function') renderHypertrophyActionStrip();
  safeCreateIcons(container);
}

function renderHypertrophyActionStrip() {
  const strip = document.getElementById('hypertrophyActionStrip');
  if (!strip) return;
  /** @type {Array<string>} */
  const chips = [];

  /** @type {Array<string>} */
  const readyPlus5 = [];
  const seenReady = new Set();
  (appState.sets || []).forEach(s => {
    if (!s || !s.machine) return;
    const key = String(s.machine).toLowerCase();
    if (seenReady.has(key)) return;
    if (Number(s.lastR) >= 12) {
      seenReady.add(key);
      readyPlus5.push(s.machine);
    }
  });
  if (readyPlus5.length > 0) {
    chips.push(`<span class="text-[11px] font-mono font-bold px-2 py-1 rounded-lg bg-ringExercise/15 text-ringExercise border border-ringExercise/30">+5 kg pronto: ${escapeHtml(readyPlus5.slice(0, 3).join(', '))}${readyPlus5.length > 3 ? ` +${readyPlus5.length - 3}` : ''}</span>`);
  }

  const hipHist = (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.hypertrophySessions))
    ? dashboardData.hypertrophySessions
    : [];
  if (typeof detectMachineStagnation === 'function' && hipHist.length > 0) {
    const stag = detectMachineStagnation(hipHist, 3, 14);
    if (stag.length > 0) {
      chips.push(`<span class="text-[11px] font-mono font-bold px-2 py-1 rounded-lg bg-iosAmber/15 text-iosAmber border border-iosAmber/30">Platô: ${escapeHtml(stag.slice(0, 2).map(x => x.machine).join(', '))}</span>`);
    }
  }
  if (typeof computeWeeklyMuscleVolume === 'function' && hipHist.length > 0) {
    const vol7 = computeWeeklyMuscleVolume(hipHist, null, appState.machineAxisOverrides || {}, 28);
    const zeroAxes = (vol7 && Array.isArray(vol7.groups) ? vol7.groups : [])
      .filter(g => g.totalSets === 0 && (g.key === 'calves' || g.key === 'core' || g.key === 'hip' || g.key === 'pull_v' || g.key === 'pull_h'))
      .map(g => g.label);
    if (zeroAxes.length > 0) {
      chips.push(`<span class="text-[11px] font-mono font-semibold px-2 py-1 rounded-lg bg-white/5 text-zinc-300 border border-white/10">Zerados (28d): ${escapeHtml(zeroAxes.slice(0, 3).join(', '))}</span>`);
    }
  }

  if (chips.length === 0) {
    strip.classList.add('hidden');
    strip.innerHTML = '';
    return;
  }
  strip.classList.remove('hidden');
  strip.innerHTML = chips.join('');
}

/** @param {number} bisetNum */
function toggleBisetCollapse(bisetNum) {
  appState.collapsedBisets[bisetNum] = !appState.collapsedBisets[bisetNum];
  refreshSingleBisetCard(bisetNum);
  syncState();
}

/** @param {number} idx @param {string} newMachine */
function updateSetMachine(idx, newMachine) {
  if (!appState.sets[idx]) return;
  appState.sets[idx].machine = newMachine;

  let occ = 0;
  for (let i = 0; i < idx; i++) {
    if (String(appState.sets[i].machine || '').toLowerCase() === String(newMachine || '').toLowerCase()) {
      occ++;
    }
  }
  const ref = getMachineHistoricalRef(newMachine, occ);
  appState.sets[idx].lastW = ref.lastW;
  appState.sets[idx].lastR = ref.lastR;

  if (appState.activePreset === 'suggested') {
    appState.sets[idx].weight = ref.suggW;
    appState.sets[idx].reps = ref.suggR;
    appState.sets[idx].badge = ref.badge;
  } else if (appState.activePreset === 'last') {
    appState.sets[idx].weight = ref.lastW;
    appState.sets[idx].reps = ref.lastR;
    appState.sets[idx].badge = '';
  }

  refreshSingleBisetCard(appState.sets[idx].biset || 1);
  updateSummaryMetrics();
  syncState();
}

/** @param {number} idx @param {number} delta */
function adjustWeight(idx, delta) {
  if (!appState.sets[idx]) return;
  const wasPR = isSetHistoricalPR(appState.sets[idx]);
  const nextVal = Math.max(0, (parseInt(String(appState.sets[idx].weight), 10) || 0) + delta);
  appState.sets[idx].weight = nextVal;
  const inputEl = getInputEl(`weightInput-${idx}`);
  if (inputEl) {
    inputEl.value = String(nextVal);
  } else {
    renderBisets();
  }
  refreshSetPRUI(idx, !wasPR && isSetHistoricalPR(appState.sets[idx]));
  updateSummaryMetrics();
  syncState();
}

/** @param {number} idx @param {string | number} val */
function setExactWeight(idx, val) {
  if (!appState.sets[idx]) return;
  const wasPR = isSetHistoricalPR(appState.sets[idx]);
  const parsed = Math.max(0, parseInt(String(val), 10) || 0);
  const snapped = Math.round(parsed / 5) * 5;
  appState.sets[idx].weight = snapped;
  const inputEl = getInputEl(`weightInput-${idx}`);
  if (inputEl && String(inputEl.value) !== String(snapped)) {
    inputEl.value = String(snapped);
  }
  if (snapped !== parsed && typeof showToast === 'function') {
    showToast(`Carga ajustada para placa de 5 kg (${snapped} kg).`);
  }
  refreshSetPRUI(idx, !wasPR && isSetHistoricalPR(appState.sets[idx]));
  updateSummaryMetrics();
  syncState();
}

/** @param {number} idx @param {number} delta */
function adjustReps(idx, delta) {
  if (!appState.sets[idx]) return;
  const wasPR = isSetHistoricalPR(appState.sets[idx]);
  const nextVal = Math.max(1, (parseInt(String(appState.sets[idx].reps), 10) || 1) + delta);
  appState.sets[idx].reps = nextVal;
  const inputEl = getInputEl(`repsInput-${idx}`);
  if (inputEl) {
    inputEl.value = String(nextVal);
  } else {
    renderBisets();
  }
  refreshSetPRUI(idx, !wasPR && isSetHistoricalPR(appState.sets[idx]));
  updateSummaryMetrics();
  syncState();
}

/** @param {number} idx @param {string | number} val */
function setExactReps(idx, val) {
  if (!appState.sets[idx]) return;
  const wasPR = isSetHistoricalPR(appState.sets[idx]);
  const parsed = Math.max(1, parseInt(String(val), 10) || 1);
  appState.sets[idx].reps = parsed;
  const inputEl = getInputEl(`repsInput-${idx}`);
  if (inputEl && String(inputEl.value) !== String(parsed)) {
    inputEl.value = String(parsed);
  }
  refreshSetPRUI(idx, !wasPR && isSetHistoricalPR(appState.sets[idx]));
  updateSummaryMetrics();
  syncState();
}

/** @param {number} idx @param {string | number} rirVal */
function toggleSetRir(idx, rirVal) {
  if (!appState.sets[idx]) return;
  const clean = Math.max(0, Math.min(4, parseInt(String(rirVal), 10)));
  if (isNaN(clean)) return;
  const wasPR = isSetHistoricalPR(appState.sets[idx]);
  const current = (appState.sets[idx].rir !== null && appState.sets[idx].rir !== undefined)
    ? Number(appState.sets[idx].rir)
    : null;
  appState.sets[idx].rir = (current === clean) ? null : clean;
  for (let v = 0; v <= 4; v++) {
    const btn = document.getElementById(`rirBtn-${idx}-${v}`);
    if (!btn) continue;
    const isSel = appState.sets[idx].rir === v;
    btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    btn.className = isSel
      ? 'h-11 min-w-[44px] flex-1 rounded-xl font-mono font-extrabold text-xs bg-ringStand/20 text-ringStand border border-ringStand/60 active:scale-[0.97] transition-ui'
      : 'h-11 min-w-[44px] flex-1 rounded-xl font-mono font-bold text-xs bg-iosInput/75 text-zinc-300 border border-transparent hover:text-white active:scale-[0.97] transition-ui';
  }
  refreshSetPRUI(idx, !wasPR && isSetHistoricalPR(appState.sets[idx]));
  updateSummaryMetrics();
  syncState();
}

/** @param {number} bisetNum */
function toggleBisetCompleted(bisetNum) {
  const targetSets = appState.sets.filter(s => s.biset === Number(bisetNum));
  const currentlyAllDone = targetSets.every(s => s.completed);
  const newStatus = !currentlyAllDone;
  /** @type {Array<string>} */
  const prMachines = [];

  appState.sets.forEach(s => {
    if (s.biset === Number(bisetNum)) {
      s.completed = newStatus;
      if (newStatus && isSetHistoricalPR(s)) {
        prMachines.push(s.machine);
      }
    }
  });

  appState.collapsedBisets[bisetNum] = newStatus;

  refreshSingleBisetCard(bisetNum);
  updateSummaryMetrics();
  syncState();

  if (newStatus) {
    triggerSetCompleteHaptic();
    if (prMachines.length > 0) {
      showToast(`Set ${bisetNum} concluído com PR em ${prMachines.join(' + ')}!`);
    }
  }
}

function toggleAllBisets() {
  const prevCompleted = appState.sets.map(s => Boolean(s.completed));
  const prevCollapsed = { ...(appState.collapsedBisets || {}) };
  const allDone = appState.sets.every(s => s.completed);
  const nextState = !allDone;
  appState.sets.forEach(s => {
    s.completed = nextState;
    appState.collapsedBisets[s.biset || 1] = nextState;
  });
  renderBisets();
  updateSummaryMetrics();
  syncState();
  if (typeof showToast === 'function') {
    showToast(nextState ? 'Todos os Sets marcados como concluídos.' : 'Marcações dos Sets limpas.', {
      actionLabel: 'Desfazer',
      durationMs: 6000,
      onAction: () => {
        appState.sets.forEach((s, i) => { s.completed = Boolean(prevCompleted[i]); });
        appState.collapsedBisets = prevCollapsed;
        renderBisets();
        updateSummaryMetrics();
        syncState();
      }
    });
  }
}

function updateSummaryMetrics() {
  const totalSeries = appState.sets.length;
  const doneSeries = appState.sets.filter(s => s.completed).length;
  const { doneSetsCount, totalSetsCount } = getCompletedSetsCount();

  let projectedTon = 0;
  let completedTon = 0;
  let totalReps = 0;
  let peak1RM = 0;
  let peakMachine = '-';

  appState.sets.forEach(s => {
    const effW = typeof resolveEffectiveExerciseLoad === 'function'
      ? resolveEffectiveExerciseLoad(s.machine, Number(s.weight) || 0)
      : (Number(s.weight) || 0);
    const vol = Math.round(effW * (Number(s.reps) || 0));
    const rm = typeof estimateExercise1RM === 'function'
      ? estimateExercise1RM(s.machine, Number(s.weight) || 0, Number(s.reps) || 0, s.rir)
      : estimate1RM(Number(s.weight) || 0, Number(s.reps) || 0, s.rir);
    projectedTon += vol;
    totalReps += (Number(s.reps) || 0);
    if (s.completed) completedTon += vol;
    if (rm > peak1RM) {
      peak1RM = rm;
      peakMachine = s.machine;
    }
  });

  const pctDone = totalSetsCount > 0 ? Math.round((doneSetsCount / totalSetsCount) * 100) : 0;

  const ringSetsEl = document.getElementById('ringSets');
  const ringTonEl = document.getElementById('ringTonnage');
  const ring1RMEl = document.getElementById('ring1RM');
  if (ringSetsEl) {
    const c1 = 326.73;
    ringSetsEl.style.strokeDashoffset = String(c1 - (c1 * Math.min(1, doneSetsCount / Math.max(1, totalSetsCount))));
  }
  if (ringTonEl) {
    const c2 = 257.61;
    const tonRatio = projectedTon > 0 ? Math.min(1, completedTon / projectedTon) : 0;
    ringTonEl.style.strokeDashoffset = String(c2 - (c2 * tonRatio));
  }
  const relStrength = typeof computeRelativeStrengthIndex === 'function'
    ? computeRelativeStrengthIndex(appState.sets, dashboardData.hypertrophySessions, LAST_WORKOUT_SETS)
    : { indexPct: Math.min(100, (peak1RM / 120) * 100), ratio: Math.min(1, peak1RM / 120), prCount: 0 };

  if (ring1RMEl) {
    const c3 = 188.50;
    ring1RMEl.style.strokeDashoffset = String(c3 - (c3 * relStrength.ratio));
  }

  /** @param {string} id @param {string} txt */
  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  const ringsSvgEl = document.getElementById('activityRingsSvg');
  if (ringsSvgEl) {
    ringsSvgEl.setAttribute('aria-label', `Anéis de progresso: ${doneSetsCount} de ${totalSetsCount} Sets (${pctDone}%), volume ${projectedTon.toLocaleString('pt-BR')} kg, 1RM pico ${peak1RM.toFixed(1).replace('.', ',')} kg`);
  }

  setTxt('ringCenterPct', `${pctDone}%`);
  setTxt('mobileBisetsText', `${doneSetsCount}/${totalSetsCount}`);
  setTxt('mobileTonText', `${projectedTon.toLocaleString('pt-BR')} kg`);
  setTxt('mobile1RMText', `${peak1RM.toFixed(1).replace('.', ',')} kg`);

  setTxt('metricBisetsDone', String(doneSetsCount));
  setTxt('metricBisetsTotal', `/ ${totalSetsCount} Sets`);
  setTxt('metricSeriesSub', `${doneSeries} / ${totalSeries} séries concluídas`);

  setTxt('metricTonnageProjected', projectedTon.toLocaleString('pt-BR'));
  setTxt('metricTonnageCompleted', `${completedTon.toLocaleString('pt-BR')} kg`);
  setTxt('metricTotalReps', `${totalReps} reps`);

  const baselineLastTon = computeTotalTonnage(LAST_WORKOUT_SETS) || 6980;
  const diffVsLast = ((projectedTon - baselineLastTon) / baselineLastTon) * 100;
  const sign = diffVsLast >= 0 ? '+' : '';
  setTxt('metricTonDiffBadge', `${sign}${diffVsLast.toFixed(1).replace('.', ',')}%`);

  setTxt('metricPeak1RM', peak1RM.toFixed(1).replace('.', ','));
  setTxt('metricPeakMachine', `Pico: ${peakMachine}`);
  const relBadgeEl = document.getElementById('metricRelStrengthBadge');
  if (relBadgeEl) {
    const idxPct = relStrength.indexPct || 0;
    if (idxPct > 100.2) {
      relBadgeEl.textContent = `+${(idxPct - 100).toFixed(1).replace('.', ',')}% PR`;
      relBadgeEl.className = 'text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-ringStand/20 text-ringStand';
    } else {
      relBadgeEl.textContent = `${Math.round(idxPct)}% ref.`;
      relBadgeEl.className = 'text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-zinc-300';
    }
  }
  updatePresetHeaderCards();
}
