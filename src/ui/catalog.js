// @ts-check
function saveCatalog(syncCloud = true) {
  safeSetStorage('pulselift40_catalog_v1', JSON.stringify(MACHINE_CATALOG));
  if (typeof MACHINE_AXIS_STORAGE_KEY !== 'undefined') {
    safeSetStorage(MACHINE_AXIS_STORAGE_KEY, JSON.stringify(sanitizeMachineAxisOverrides(appState.machineAxisOverrides)));
  }
  if (typeof MACHINE_TYPE_STORAGE_KEY !== 'undefined') {
    safeSetStorage(MACHINE_TYPE_STORAGE_KEY, JSON.stringify(sanitizeMachineTypeOverrides(appState.machineTypeOverrides)));
  }
  syncState();
  if (syncCloud && typeof syncPreferencesToCloud === 'function') syncPreferencesToCloud(true);
}

/**
 * @param {string} machineName
 * @returns {{ weight: number, reps: number, e1rm: number, dateISO: string, fromHistory: boolean } | null}
 */
function getMachineBestPR(machineName) {
  const targetKey = String(machineName || '').trim().toLowerCase();
  if (!targetKey) return null;

  /** @type {{ weight: number, reps: number, e1rm: number, dateISO: string, fromHistory: boolean } | null} */
  let best = null;
  /** @param {Record<string, any> | null | undefined} setItem @param {string} dateISO @param {boolean} fromHistory */
  const inspectSet = (setItem, dateISO, fromHistory) => {
    if (!setItem) return;
    if (String(setItem.machine || '').trim().toLowerCase() !== targetKey) return;
    const w = Math.max(0, Number(setItem.weight) || 0);
    const r = Number(setItem.reps) || 0;
    if (r <= 0) return;
    const effW = typeof resolveEffectiveExerciseLoad === 'function' ? resolveEffectiveExerciseLoad(machineName, w) : w;
    if (effW <= 0) return;
    const e1rm = Number(estimate1RM(effW, r, setItem.rir).toFixed(1));
    if (!best || e1rm > best.e1rm || (e1rm === best.e1rm && effW > best.weight)) {
      best = { weight: w, reps: r, e1rm, dateISO: dateISO || '', fromHistory: Boolean(fromHistory) };
    }
  };

  const sessions = (typeof dashboardData !== 'undefined' && dashboardData && Array.isArray(dashboardData.hypertrophySessions))
    ? dashboardData.hypertrophySessions
    : [];
  sessions.forEach(sess => {
    (sess && Array.isArray(sess.sets) ? sess.sets : []).forEach(st => inspectSet(st, sess.dateISO || '', true));
  });

  if (!best && typeof LAST_WORKOUT_SETS !== 'undefined' && Array.isArray(LAST_WORKOUT_SETS)) {
    LAST_WORKOUT_SETS.forEach(st => inspectSet(st, '', false));
  }

  return best;
}

/** @param {string} machineName @param {string} axisKey */
function setMachineAxisTag(machineName, axisKey) {
  const key = String(machineName || '').trim().toLowerCase();
  if (!key) return;
  const valid = typeof VALID_MACHINE_AXIS_KEYS !== 'undefined' ? VALID_MACHINE_AXIS_KEYS : ['push_h', 'push_v', 'pull_v', 'pull_h', 'arms', 'quad', 'hip', 'calves', 'core'];
  const normalized = String(axisKey || '').trim().toLowerCase();
  if (!appState.machineAxisOverrides || typeof appState.machineAxisOverrides !== 'object') {
    appState.machineAxisOverrides = {};
  }

  if (!normalized || normalized === 'auto') {
    delete appState.machineAxisOverrides[key];
  } else if (valid.includes(normalized)) {
    appState.machineAxisOverrides[key] = normalized;
  } else {
    return;
  }

  saveCatalog();
  renderCatalogList();
  if (typeof renderDashboard === 'function') renderDashboard();
  const label = typeof getMachineAxisLabel === 'function' ? getMachineAxisLabel(normalized || classifyMachineAxis(machineName) || 'core') : normalized;
  showToast(`Tag de "${machineName}" atualizada para ${label}.`);
}

/** @param {number} index @param {string} axisKey */
function changeCatalogMachineAxis(index, axisKey) {
  const machineName = MACHINE_CATALOG[index];
  if (!machineName) return;
  setMachineAxisTag(machineName, axisKey);
}

/** @param {string} machineName @param {string} typeKey */
function setMachineEquipmentType(machineName, typeKey) {
  const key = String(machineName || '').trim().toLowerCase();
  if (!key) return;
  const valid = typeof VALID_MACHINE_TYPE_KEYS !== 'undefined' ? VALID_MACHINE_TYPE_KEYS : ['machine', 'free', 'bodyweight'];
  const normalized = String(typeKey || '').trim().toLowerCase();
  if (!appState.machineTypeOverrides || typeof appState.machineTypeOverrides !== 'object') {
    appState.machineTypeOverrides = {};
  }

  if (!normalized || normalized === 'auto') {
    delete appState.machineTypeOverrides[key];
  } else if (valid.includes(normalized)) {
    appState.machineTypeOverrides[key] = normalized;
  } else {
    return;
  }

  saveCatalog();
  renderCatalogList();
  if (typeof renderBisets === 'function') renderBisets();
  if (typeof renderDashboard === 'function') renderDashboard();
  const label = typeof getMachineEquipmentLabel === 'function' ? getMachineEquipmentLabel(normalized || classifyMachineEquipmentType(machineName)) : normalized;
  showToast(`Tipo de "${machineName}" atualizado para ${label}.`);
}

/** @param {number} index @param {string} typeKey */
function changeCatalogMachineType(index, typeKey) {
  const machineName = MACHINE_CATALOG[index];
  if (!machineName) return;
  setMachineEquipmentType(machineName, typeKey);
}

/** @param {number} index */
function openCatalogMachineChart(index) {
  const machineName = MACHINE_CATALOG[index];
  if (!machineName) return;
  if (typeof openMachineInDashboard === 'function') {
    openMachineInDashboard(machineName);
  }
}

function renderCatalogList() {
  const container = document.getElementById('catalogListContainer');
  const countBadge = document.getElementById('catalogCountBadge');
  if (countBadge) {
    countBadge.textContent = `${MACHINE_CATALOG.length} ${MACHINE_CATALOG.length === 1 ? 'máquina' : 'máquinas'}`;
  }
  if (!container) return;
  container.innerHTML = '';

  const axisOptions = (typeof CATALOG_AXIS_OPTIONS !== 'undefined' && Array.isArray(CATALOG_AXIS_OPTIONS))
    ? CATALOG_AXIS_OPTIONS
    : [
        { key: 'push_h', label: 'Emp. Horiz.' },
        { key: 'push_v', label: 'Emp. Vert.' },
        { key: 'pull_v', label: 'Pux. Vert.' },
        { key: 'pull_h', label: 'Pux. Horiz.' },
        { key: 'quad', label: 'Joelho/Quad.' },
        { key: 'hip', label: 'Quadril/Post.' },
        { key: 'core', label: 'Core' }
      ];

  const equipmentOptions = (typeof CATALOG_EQUIPMENT_OPTIONS !== 'undefined' && Array.isArray(CATALOG_EQUIPMENT_OPTIONS))
    ? CATALOG_EQUIPMENT_OPTIONS
    : [
        { key: 'machine', label: 'Máquina', shortLabel: 'Máq.' },
        { key: 'free', label: 'Peso Livre', shortLabel: 'Livre' },
        { key: 'bodyweight', label: 'Peso Corporal', shortLabel: 'BW' }
      ];

  MACHINE_CATALOG.forEach((machineName, idx) => {
    const inUseCount = appState.sets.filter(s => s.machine === machineName).length;
    const usageBadge = inUseCount > 0
      ? `<span class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-zinc-300 shrink-0">${inUseCount}× hoje</span>`
      : '';

    const currentType = typeof classifyMachineEquipmentType === 'function' ? classifyMachineEquipmentType(machineName) : 'machine';
    const isCustomType = Boolean(appState.machineTypeOverrides && appState.machineTypeOverrides[String(machineName).trim().toLowerCase()]);
    const pr = getMachineBestPR(machineName);
    const prLoadLabel = pr
      ? (currentType === 'bodyweight' ? (pr.weight > 0 ? `BW+${pr.weight}kg` : 'BW') : `${pr.weight}kg`)
      : '';
    const prBadge = pr
      ? `<span data-catalog-pr class="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-ringStand/15 text-ringStand border border-ringStand/30 flex items-center gap-1 shrink-0 tabular-nums"><i data-lucide="trophy" class="w-3 h-3"></i>PR ${prLoadLabel}×${pr.reps}</span>`
      : `<span data-catalog-pr class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-zinc-400 border border-white/5 shrink-0">Sem PR</span>`;

    const currentAxis = typeof classifyMachineAxis === 'function' ? (classifyMachineAxis(machineName) || 'core') : 'core';
    const isCustomAxis = Boolean(appState.machineAxisOverrides && appState.machineAxisOverrides[String(machineName).trim().toLowerCase()]);
    const selectOptions = axisOptions.map(opt => (
      `<option value="${opt.key}" ${opt.key === currentAxis ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
    )).join('');
    const typeOptions = equipmentOptions.map(opt => (
      `<option value="${opt.key}" ${opt.key === currentType ? 'selected' : ''}>${escapeHtml(opt.shortLabel || opt.label)}</option>`
    )).join('');

    const item = document.createElement('div');
    item.className = 'bg-black/50 hover:bg-black/70 px-3 py-2.5 rounded-xl transition-colors space-y-2';
    item.setAttribute('data-catalog-machine', machineName);
    item.innerHTML = `
      <div class="flex items-center justify-between gap-2 min-w-0">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-6 h-6 rounded-lg bg-iosInput text-[11px] font-mono font-bold text-zinc-300 flex items-center justify-center shrink-0">${idx + 1}</span>
          <span class="text-xs sm:text-sm font-bold text-white truncate">${escapeHtml(machineName)}</span>
          ${usageBadge}
        </div>
        ${prBadge}
      </div>
      <div class="flex items-center justify-between gap-1.5">
        <div class="relative flex-1 min-w-0">
          <select data-chg="changeCatalogMachineAxis" data-arg="${idx}" aria-label="Eixo biomecânico de ${escapeHtml(machineName)}" class="w-full min-h-[44px] appearance-none bg-iosInput text-[11px] font-mono font-semibold ${isCustomAxis ? 'text-iosIndigo border-iosIndigo/40' : 'text-zinc-200 border-white/10'} rounded-lg pl-2.5 pr-6 py-2.5 border focus:outline-none focus:border-iosIndigo truncate">
            ${selectOptions}
          </select>
          <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"></i>
        </div>
        <div class="relative w-20 shrink-0">
          <select data-chg="changeCatalogMachineType" data-arg="${idx}" aria-label="Tipo de equipamento de ${escapeHtml(machineName)}" class="w-full min-h-[44px] appearance-none bg-iosInput text-[11px] font-mono font-semibold ${isCustomType || currentType !== 'machine' ? 'text-ringStand border-ringStand/40' : 'text-zinc-200 border-white/10'} rounded-lg pl-2 pr-5 py-2.5 border focus:outline-none focus:border-ringStand truncate">
            ${typeOptions}
          </select>
          <i data-lucide="chevron-down" class="w-3 h-3 text-zinc-400 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2"></i>
        </div>
        <button type="button" data-act="openCatalogMachineChart" data-arg="${idx}" class="px-2.5 h-11 rounded-lg bg-ringStand/15 hover:bg-ringStand/25 text-ringStand border border-ringStand/30 text-[11px] font-mono font-bold flex items-center gap-1 shrink-0 active:scale-[0.97] transition-ui" title="Abrir gráfico de ${escapeHtml(machineName)}" aria-label="Abrir gráfico de ${escapeHtml(machineName)}">
          <i data-lucide="bar-chart-3" class="w-3.5 h-3.5"></i>
          <span>Gráfico</span>
        </button>
        <button type="button" data-act="removeCatalogExercise" data-arg="${idx}" class="w-11 h-11 rounded-lg bg-iosInput hover:bg-ringMove/20 text-zinc-300 hover:text-ringMoveText flex items-center justify-center shrink-0 active:scale-[0.97] transition-ui" title="Excluir exercício" aria-label="Excluir ${escapeHtml(machineName)}">
          <i data-lucide="trash-2" class="w-4 h-4"></i>
        </button>
      </div>
    `;
    container.appendChild(item);
  });

  safeCreateIcons(container);
}

function addCatalogExercise() {
  const input = getInputEl('newExerciseInput');
  if (!input) return;
  const name = input.value.trim();
  if (!name) {
    showToast('Digite o nome do exercício para cadastrar.');
    return;
  }
  const exists = MACHINE_CATALOG.some(m => m.toLowerCase() === name.toLowerCase());
  if (exists) {
    showToast('Este exercício já está cadastrado na lista.');
    return;
  }
  MACHINE_CATALOG.push(name);
  input.value = '';
  saveCatalog();
  renderCatalogList();
  renderBisets();
  showToast(`"${name}" adicionado ao catálogo!`);
}

/** @param {number} index */
function removeCatalogExercise(index) {
  if (MACHINE_CATALOG.length <= 1) {
    showToast('Mantenha pelo menos 1 exercício cadastrado no catálogo.');
    return;
  }
  const prevCatalog = [...MACHINE_CATALOG];
  const prevOverrides = { ...(appState.machineAxisOverrides || {}) };
  const prevTypeOverrides = { ...(appState.machineTypeOverrides || {}) };
  const removed = MACHINE_CATALOG.splice(index, 1)[0];
  if (removed && appState.machineAxisOverrides) {
    delete appState.machineAxisOverrides[String(removed).trim().toLowerCase()];
  }
  if (removed && appState.machineTypeOverrides) {
    delete appState.machineTypeOverrides[String(removed).trim().toLowerCase()];
  }
  saveCatalog(false);
  renderCatalogList();
  renderBisets();
  showToast(`"${removed}" removido do catálogo.`, {
    actionLabel: 'Desfazer',
    durationMs: 6000,
    onAction: () => {
      MACHINE_CATALOG = prevCatalog;
      appState.machineAxisOverrides = prevOverrides;
      appState.machineTypeOverrides = prevTypeOverrides;
      saveCatalog(true);
      renderCatalogList();
      renderBisets();
      if (typeof renderDashboard === 'function') renderDashboard();
      showToast(`"${removed}" restaurado no catálogo.`);
    },
    onExpire: () => {
      if (typeof syncPreferencesToCloud === 'function') syncPreferencesToCloud(true);
    }
  });
}

function resetCatalogDefault() {
  const prevCatalog = [...MACHINE_CATALOG];
  const prevOverrides = { ...(appState.machineAxisOverrides || {}) };
  const prevTypeOverrides = { ...(appState.machineTypeOverrides || {}) };
  MACHINE_CATALOG = [...DEFAULT_MACHINE_CATALOG];
  appState.machineAxisOverrides = {};
  appState.machineTypeOverrides = {};
  saveCatalog(false);
  renderCatalogList();
  renderBisets();
  if (typeof renderDashboard === 'function') renderDashboard();
  showToast('Catálogo padrão restaurado.', {
    actionLabel: 'Desfazer',
    durationMs: 6000,
    onAction: () => {
      MACHINE_CATALOG = prevCatalog;
      appState.machineAxisOverrides = prevOverrides;
      appState.machineTypeOverrides = prevTypeOverrides;
      saveCatalog(true);
      renderCatalogList();
      renderBisets();
      if (typeof renderDashboard === 'function') renderDashboard();
      showToast('Catálogo anterior restaurado.');
    },
    onExpire: () => {
      if (typeof syncPreferencesToCloud === 'function') syncPreferencesToCloud(true);
    }
  });
}
