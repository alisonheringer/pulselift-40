function saveCatalog() {
  safeSetStorage('pulselift40_catalog_v1', JSON.stringify(MACHINE_CATALOG));
  syncState();
}

function renderCatalogList() {
  const container = document.getElementById('catalogListContainer');
  const countBadge = document.getElementById('catalogCountBadge');
  if (countBadge) {
    countBadge.textContent = `${MACHINE_CATALOG.length} ${MACHINE_CATALOG.length === 1 ? 'máquina' : 'máquinas'}`;
  }
  if (!container) return;
  container.innerHTML = '';

  MACHINE_CATALOG.forEach((machineName, idx) => {
    const inUseCount = appState.sets.filter(s => s.machine === machineName).length;
    const usageBadge = inUseCount > 0
      ? `<span class="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-zinc-400 border border-white/5">${inUseCount}x no treino</span>`
      : '';

    const item = document.createElement('div');
    item.className = 'flex items-center justify-between gap-2 bg-black/50 hover:bg-black/70 px-3 py-2 rounded-xl border border-white/5 transition-colors';
    item.innerHTML = `
      <div class="flex items-center gap-2 min-w-0">
        <span class="w-5 h-5 rounded-lg bg-iosInput text-[10px] font-mono font-bold text-zinc-400 flex items-center justify-center shrink-0">${idx + 1}</span>
        <span class="text-xs sm:text-sm font-bold text-white truncate">${escapeHtml(machineName)}</span>
        ${usageBadge}
      </div>
      <button onclick="removeCatalogExercise(${idx})" class="w-8 h-8 rounded-xl bg-iosInput hover:bg-red-500/20 text-zinc-400 hover:text-red-400 flex items-center justify-center shrink-0 active:scale-[0.97] transition-ui" title="Excluir exercício">
        <i data-lucide="trash-2" class="w-4 h-4"></i>
      </button>
    `;
    container.appendChild(item);
  });

  safeCreateIcons();
}

function addCatalogExercise() {
  const input = document.getElementById('newExerciseInput');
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

function removeCatalogExercise(index) {
  if (MACHINE_CATALOG.length <= 1) {
    showToast('Mantenha pelo menos 1 exercício cadastrado no catálogo.');
    return;
  }
  const removed = MACHINE_CATALOG.splice(index, 1)[0];
  saveCatalog();
  renderCatalogList();
  renderBisets();
  showToast(`"${removed}" removido do catálogo.`);
}

function resetCatalogDefault() {
  MACHINE_CATALOG = [...DEFAULT_MACHINE_CATALOG];
  saveCatalog();
  renderCatalogList();
  renderBisets();
  showToast('Catálogo padrão restaurado.');
}
