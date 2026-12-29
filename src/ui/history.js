// @ts-check
// Cloud History v3 Manager Modal (Edit/Delete by UUID + 6s Undo + CSV Export)

/** @type {{ tableKey: string, query: string, editingId: string | null, pendingDelete: Record<string, any> | null }} */
const HISTORY_MODAL_STATE = {
  tableKey: 'hipertrofia',
  query: '',
  editingId: null,
  pendingDelete: null
};

const HISTORY_TAB_ORDER = ['hipertrofia', 'hiit4x4', 'zona2', 'impedancia', 'prontidao', 'sessoes'];

/** @param {string} message @param {string} [tone] */
function setCloudHistoryStatus(message, tone = 'info') {
  const banner = document.getElementById('cloudHistoryStatusBanner');
  if (!banner) return;
  if (!message) {
    banner.textContent = '';
    banner.classList.add('hidden');
    return;
  }
  const toneCls = tone === 'error'
    ? 'bg-ringMove/15 border-ringMove/40 text-ringMoveText'
    : tone === 'warn'
      ? 'bg-iosAmber/15 border-iosAmber/40 text-iosAmber'
      : 'bg-iosEmerald/15 border-iosEmerald/40 text-iosEmerald';
  banner.className = `px-3 py-2 rounded-xl border text-xs font-medium ${toneCls}`;
  banner.textContent = String(message);
}

function hideCloudHistoryUndoBar() {
  const bar = document.getElementById('cloudHistoryUndoBar');
  if (bar) bar.classList.add('hidden');
}

/** @param {string} label */
function showCloudHistoryUndoBar(label) {
  const bar = document.getElementById('cloudHistoryUndoBar');
  const txt = document.getElementById('cloudHistoryUndoText');
  if (!bar || !txt) return;
  txt.textContent = String(label || 'Registro removido.');
  bar.classList.remove('hidden');
}

function flushPendingHistoryDeleteNow() {
  const pending = HISTORY_MODAL_STATE.pendingDelete;
  if (!pending) return;
  if (pending.timerId) clearTimeout(pending.timerId);
  HISTORY_MODAL_STATE.pendingDelete = null;
  hideCloudHistoryUndoBar();
  commitCloudHistoryDelete(pending);
}

/** @param {Record<string, any> | null | undefined} pending */
async function commitCloudHistoryDelete(pending) {
  if (!pending) return;
  const isSessionDelete = pending.kind === 'hypertrophy_session';
  if (!isSessionDelete && (!pending.tableKey || !pending.id)) return;
  if (isSessionDelete && (!Array.isArray(pending.seriesIds) || pending.seriesIds.length === 0)) return;

  const res = isSessionDelete
    ? await sendCloudHypertrophySessionDelete(pending.seriesIds, pending.linkedSessionIds || [])
    : await sendCloudRowDelete(pending.tableKey, [pending.id]);
  const modal = getDialogEl('cloudHistoryModal');
  const isModalOpen = Boolean(modal && modal.open);
  if (res && res.ok) {
    const entityLabel = isSessionDelete
      ? `Sessão (${pending.removedSeriesCount || pending.seriesIds.length} séries)`
      : 'Registro';
    const msg = res.cloud
      ? `${entityLabel} excluído(a) na nuvem.`
      : res.queued
        ? `Exclusão de ${entityLabel.toLowerCase()} salva offline e enfileirada para o Sheets.`
        : `${entityLabel} excluído(a) localmente.`;
    if (isModalOpen) {
      setCloudHistoryStatus(msg, res.queued ? 'warn' : 'info');
    } else if (typeof showToast === 'function') {
      showToast(msg);
    }
  } else {
    restoreLocalHistorySnapshot(pending.prevSnapshot);
    const errMsg = (res && res.error)
      ? `Não foi possível excluir na nuvem (${res.error}). Dados restaurados.`
      : 'Falha na exclusão na nuvem. Dados restaurados.';
    if (isModalOpen) {
      renderCloudHistoryModalList();
      setCloudHistoryStatus(errMsg, 'error');
    } else if (typeof showToast === 'function') {
      showToast(errMsg);
    }
  }
}

function undoPendingHistoryDelete() {
  const pending = HISTORY_MODAL_STATE.pendingDelete;
  if (!pending) return;
  if (pending.timerId) clearTimeout(pending.timerId);
  HISTORY_MODAL_STATE.pendingDelete = null;
  hideCloudHistoryUndoBar();
  restoreLocalHistorySnapshot(pending.prevSnapshot);
  renderCloudHistoryModalList();
  setCloudHistoryStatus('Exclusão desfeita. Registro preservado.', 'info');
}

/** @param {string} [initialTableKey] */
function openCloudHistoryModal(initialTableKey) {
  const metaMap = /** @type {Record<string, { key: string, label: string, sheet: string }>} */ (HISTORY_TABLE_META);
  if (initialTableKey && metaMap[initialTableKey]) {
    HISTORY_MODAL_STATE.tableKey = initialTableKey;
  }
  HISTORY_MODAL_STATE.editingId = null;
  setCloudHistoryStatus('');
  const searchEl = getInputEl('cloudHistorySearchInput');
  if (searchEl) searchEl.value = HISTORY_MODAL_STATE.query || '';

  updateHistoryTableTabsUI();
  renderCloudHistoryModalList();

  const modal = getDialogEl('cloudHistoryModal');
  if (!modal) return;
  if (!modal.dataset.pl40CloseBound) {
    modal.dataset.pl40CloseBound = '1';
    modal.addEventListener('close', () => {
      modal.returnValue = '';
      promotePendingHistoryDeleteToToast();
    });
  }
  try {
    if (typeof modal.showModal === 'function') {
      if (!modal.open) modal.showModal();
    } else {
      modal.setAttribute('open', '');
    }
  } catch (e) {
    modal.setAttribute('open', '');
  }
  if (typeof safeCreateIcons === 'function') safeCreateIcons(modal);
}

function promotePendingHistoryDeleteToToast() {
  const pending = HISTORY_MODAL_STATE.pendingDelete;
  if (!pending) return;
  if (pending.timerId) clearTimeout(pending.timerId);
  HISTORY_MODAL_STATE.pendingDelete = null;
  hideCloudHistoryUndoBar();
  const remainingMs = Math.max(2500, Number(pending.expiresAt || 0) - Date.now());
  if (typeof showToast === 'function') {
    showToast(`Registro removido (${pending.label}).`, {
      actionLabel: 'Desfazer',
      durationMs: remainingMs,
      onAction: () => {
        restoreLocalHistorySnapshot(pending.prevSnapshot);
        showToast('Exclusão desfeita.');
      },
      onExpire: () => {
        commitCloudHistoryDelete(pending);
      }
    });
  } else {
    commitCloudHistoryDelete(pending);
  }
}

function closeCloudHistoryModal() {
  const modal = getDialogEl('cloudHistoryModal');
  if (!modal) return;
  try {
    if (typeof modal.close === 'function' && modal.open) {
      modal.close();
      modal.returnValue = '';
    } else {
      modal.removeAttribute('open');
    }
  } catch (e) {
    modal.removeAttribute('open');
  }
  promotePendingHistoryDeleteToToast();
}

function updateHistoryTableTabsUI() {
  HISTORY_TAB_ORDER.forEach(key => {
    const btn = document.getElementById(`histTabBtn-${key}`);
    if (!btn) return;
    const active = HISTORY_MODAL_STATE.tableKey === key;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.className = active
      ? 'px-2.5 py-2 rounded-lg text-[11px] font-bold bg-iosInput text-white border border-ringMove/70 shrink-0 transition-ui'
      : 'px-2.5 py-2 rounded-lg text-[11px] font-semibold text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent shrink-0 transition-ui';
  });
}

/** @param {string} tableKey */
function setHistoryModalTable(tableKey) {
  const metaMap = /** @type {Record<string, { key: string, label: string, sheet: string }>} */ (HISTORY_TABLE_META);
  if (!metaMap[tableKey]) return;
  HISTORY_MODAL_STATE.tableKey = tableKey;
  HISTORY_MODAL_STATE.editingId = null;
  setCloudHistoryStatus('');
  updateHistoryTableTabsUI();
  renderCloudHistoryModalList();
}

/** @param {string} val */
function setHistoryModalQuery(val) {
  HISTORY_MODAL_STATE.query = String(val || '');
  renderCloudHistoryModalList();
}

/** @param {string} tableKey @param {Record<string, any>} rec */
function buildInlineEditFormHTML(tableKey, rec) {
  const raw = rec.raw || {};
  /** @param {any} v */
  const esc = (v) => escapeHtml(v === null || v === undefined ? '' : String(v));
  /** @param {string} name @param {string} label @param {any} value @param {string} [type] @param {string} [extra] */
  const field = (name, label, value, type = 'number', extra = '') => `
    <div>
      <label class="text-[11px] font-bold uppercase text-zinc-400 block mb-0.5">${escapeHtml(label)}</label>
      <input type="${type}" data-hist-field="${name}" value="${esc(value)}" ${extra} class="w-full min-h-[44px] bg-iosInput text-xs font-mono text-white px-2.5 py-2 rounded-lg border border-white/15 focus:outline-none focus:border-iosEmerald" />
    </div>`;

  let fieldsHTML = field('dateISO', 'Data', raw.dateISO || raw.date || '', 'date');

  if (tableKey === 'hipertrofia') {
    fieldsHTML += field('machine', 'Exercício', raw.machine || '', 'text');
    fieldsHTML += field('weight', 'Carga (kg)', raw.weight ?? '', 'number', 'inputmode="decimal" step="5" min="0"');
    fieldsHTML += field('reps', 'Reps', raw.reps ?? '', 'number', 'inputmode="numeric" step="1" min="1"');
    fieldsHTML += field('rir', 'RIR (0-4)', raw.rir ?? '', 'number', 'inputmode="numeric" step="1" min="0" max="5"');
  } else if (tableKey === 'hiit4x4') {
    fieldsHTML += field('speedTiro', 'Vel. Tiro (km/h)', raw.speedTiro ?? '', 'number', 'inputmode="decimal" step="0.1"');
    fieldsHTML += field('speedDesc', 'Vel. Desc (km/h)', raw.speedDesc ?? '', 'number', 'inputmode="decimal" step="0.1"');
    fieldsHTML += field('fcMedia', 'FC Média', raw.fcMedia ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('fcFinal', 'FC Final', raw.fcFinal ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('hrr60', 'HRR60', raw.hrr60 ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('notes', 'Obs.', raw.notes || '', 'text');
  } else if (tableKey === 'zona2') {
    fieldsHTML += field('dist', 'Dist. (km)', raw.dist ?? '', 'number', 'inputmode="decimal" step="0.05"');
    fieldsHTML += field('timeMin', 'Tempo (min)', raw.timeMin ?? '', 'number', 'inputmode="decimal" step="0.5"');
    fieldsHTML += field('fc', 'FC Média', raw.fc ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('fcMax', 'FC Máx', raw.fcMax ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('notes', 'Obs.', raw.notes || '', 'text');
  } else if (tableKey === 'impedancia') {
    fieldsHTML += field('weight', 'Peso (kg)', raw.weight ?? '', 'number', 'inputmode="decimal" step="0.1"');
    fieldsHTML += field('fat', 'Gordura (%)', raw.fat ?? '', 'number', 'inputmode="decimal" step="0.1"');
    fieldsHTML += field('muscle', 'Músculo (%)', raw.muscle ?? '', 'number', 'inputmode="decimal" step="0.1"');
    fieldsHTML += field('visceral', 'Visceral', raw.visceral ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('bmi', 'IMC', raw.bmi ?? '', 'number', 'inputmode="decimal" step="0.1"');
    fieldsHTML += field('rm', 'RM (kcal)', raw.rm ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('age', 'Idade Corp.', raw.age ?? '', 'number', 'inputmode="numeric"');
  } else if (tableKey === 'prontidao') {
    fieldsHTML += field('restingHr', 'FC Repouso', raw.restingHr ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('rmssd', 'RMSSD (ms)', raw.rmssd ?? '', 'number', 'inputmode="decimal" step="0.5"');
    fieldsHTML += field('sleepHours', 'Sono (h)', raw.sleepHours ?? '', 'number', 'inputmode="decimal" step="0.5"');
    fieldsHTML += field('sleepQuality', 'Qualid. (1-5)', raw.sleepQuality ?? '', 'number', 'inputmode="numeric" min="1" max="5"');
    fieldsHTML += field('soreness', 'Dor (1-5)', raw.soreness ?? '', 'number', 'inputmode="numeric" min="1" max="5"');
    fieldsHTML += field('energy', 'Energia (1-5)', raw.energy ?? '', 'number', 'inputmode="numeric" min="1" max="5"');
  } else if (tableKey === 'sessoes') {
    fieldsHTML += field('durationMin', 'Duração (min)', raw.durationMin ?? '', 'number', 'inputmode="numeric"');
    fieldsHTML += field('srpe', 'sRPE (0-10)', raw.srpe ?? '', 'number', 'inputmode="numeric" min="0" max="10"');
    fieldsHTML += field('notes', 'Obs.', raw.notes || '', 'text');
  }

  return `
    <div id="histEditForm" class="mt-2 pt-2 border-t border-white/10 space-y-2">
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${fieldsHTML}</div>
      <div class="flex items-center justify-end gap-1.5">
        <button type="button" data-act="cancelEditHistoryRecord" class="px-3 py-2 rounded-lg bg-iosInput text-xs font-semibold text-zinc-200 min-h-[44px]">Cancelar</button>
        <button type="button" data-act="saveEditHistoryRecord" data-arg="${escapeHtml(tableKey)}" data-arg2="${escapeHtml(rec.id)}" class="px-3 py-2 rounded-lg bg-iosEmerald text-black text-xs font-extrabold min-h-[44px] flex items-center gap-1">
          <i data-lucide="check" class="w-3.5 h-3.5"></i> Salvar
        </button>
      </div>
    </div>`;
}

/** @param {string} tableKey @param {Record<string, any>} rec */
function renderSingleHistoryRecordCardHTML(tableKey, rec) {
  const isEditing = HISTORY_MODAL_STATE.editingId === rec.id;
  const safeId = escapeHtml(rec.id);
  const safeTable = escapeHtml(tableKey);
  const dateBR = escapeHtml(formatIsoDateToBR(rec.dateISO));
  return `
    <div data-hist-row="${safeId}" class="p-2.5 rounded-xl bg-black/60 border border-white/10">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-zinc-300">${dateBR}</span>
            <span class="text-xs font-bold text-white truncate">${escapeHtml(rec.title)}</span>
          </div>
          <p class="text-[11px] font-mono text-zinc-400 mt-0.5 truncate">${escapeHtml(rec.subtitle)}</p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button type="button" data-act="startEditHistoryRecord" data-arg="${safeTable}" data-arg2="${safeId}" aria-label="Editar registro de ${dateBR}" class="w-11 h-11 rounded-xl bg-iosInput hover:bg-zinc-700 text-zinc-200 flex items-center justify-center active:scale-[0.97] transition-ui">
            <i data-lucide="pencil" class="w-4 h-4"></i>
          </button>
          <button type="button" data-act="requestDeleteHistoryRecord" data-arg="${safeTable}" data-arg2="${safeId}" aria-label="Excluir registro de ${dateBR}" class="w-11 h-11 rounded-xl bg-iosInput hover:bg-ringMove/20 text-zinc-300 hover:text-ringMoveText flex items-center justify-center active:scale-[0.97] transition-ui">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
      ${isEditing ? buildInlineEditFormHTML(tableKey, rec) : ''}
    </div>`;
}

function renderCloudHistoryModalList() {
  const listEl = document.getElementById('cloudHistoryList');
  const countEl = document.getElementById('cloudHistoryCountLabel');
  if (!listEl) return;

  const tableKey = HISTORY_MODAL_STATE.tableKey;
  const allRecords = getHistoryRecordsForTable(tableKey, dashboardData);
  const q = String(HISTORY_MODAL_STATE.query || '').trim().toLowerCase();
  const filtered = q
    ? allRecords.filter(r => (
        `${r.dateISO} ${formatIsoDateToBR(r.dateISO)} ${r.title} ${r.subtitle} ${r.id} ${(r.raw && r.raw.sessionId) || ''}`.toLowerCase().includes(q)
      ))
    : allRecords;

  if (countEl) {
    const meta = (/** @type {Record<string, { key: string, label: string, sheet: string }>} */ (HISTORY_TABLE_META))[tableKey];
    countEl.textContent = `${meta ? meta.label : tableKey}: ${filtered.length} registro(s)${filtered.length > 60 ? ' (mostrando 60 mais recentes)' : ''}`;
  }

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="p-4 rounded-xl bg-black/50 border border-white/10 text-center text-xs text-zinc-400">Nenhum registro encontrado nesta tabela.</div>`;
    return;
  }

  if (tableKey === 'hipertrofia' && typeof groupHypertrophyHistoryRecords === 'function') {
    const allGroups = groupHypertrophyHistoryRecords(filtered);
    const visibleGroups = [];
    let shownCount = 0;
    for (const grp of allGroups) {
      if (visibleGroups.length > 0 && shownCount >= 60) break;
      visibleGroups.push(grp);
      shownCount += grp.seriesCount;
    }

    listEl.innerHTML = visibleGroups.map(grp => {
      const safeGroupKey = escapeHtml(grp.groupKey);
      const dateBR = escapeHtml(formatIsoDateToBR(grp.dateISO));
      const tonLabel = `${Math.round(grp.totalTonnage).toLocaleString('pt-BR')} kg`;
      const seriesLabel = `${grp.seriesCount} ${grp.seriesCount === 1 ? 'série' : 'séries'}`;
      const cardsHtml = grp.records.map(rec => renderSingleHistoryRecordCardHTML(tableKey, rec)).join('');
      return `
        <section data-hist-session="${safeGroupKey}" class="rounded-2xl bg-white/5 border border-white/10 p-2 space-y-1.5">
          <div class="flex items-center justify-between gap-2 px-1">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[11px] font-mono font-bold text-white">Sessão ${dateBR}</span>
                <span class="text-[11px] font-mono text-zinc-400">• ${seriesLabel} • ${tonLabel}</span>
              </div>
            </div>
            <button type="button" data-act="requestDeleteHistorySession" data-arg="${safeGroupKey}" aria-label="Excluir sessão de ${dateBR} (${seriesLabel})" class="px-2.5 min-h-[44px] rounded-xl bg-iosInput hover:bg-ringMove/20 text-zinc-200 hover:text-ringMoveText text-[11px] font-bold flex items-center gap-1.5 shrink-0 active:scale-[0.97] transition-ui">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              <span>Excluir sessão</span>
            </button>
          </div>
          <div class="space-y-1.5">${cardsHtml}</div>
        </section>`;
    }).join('');
  } else {
    const slice = filtered.slice(0, 60);
    listEl.innerHTML = slice.map(rec => renderSingleHistoryRecordCardHTML(tableKey, rec)).join('');
  }

  if (typeof safeCreateIcons === 'function') safeCreateIcons(listEl);
}

/** @param {string} tableKey @param {string} id */
function startEditHistoryRecord(tableKey, id) {
  const metaMap = /** @type {Record<string, { key: string, label: string, sheet: string }>} */ (HISTORY_TABLE_META);
  HISTORY_MODAL_STATE.tableKey = metaMap[tableKey] ? tableKey : HISTORY_MODAL_STATE.tableKey;
  HISTORY_MODAL_STATE.editingId = HISTORY_MODAL_STATE.editingId === id ? null : id;
  setCloudHistoryStatus('');
  renderCloudHistoryModalList();
}

function cancelEditHistoryRecord() {
  HISTORY_MODAL_STATE.editingId = null;
  renderCloudHistoryModalList();
}

/** @param {string} tableKey @param {string} id */
async function saveEditHistoryRecord(tableKey, id) {
  const form = document.getElementById('histEditForm');
  if (!form) return;
  /** @type {Record<string, any>} */
  const patch = {};
  const inputs = form.querySelectorAll('[data-hist-field]');
  inputs.forEach(inp => {
    const fieldName = inp.getAttribute('data-hist-field');
    if (fieldName) patch[fieldName] = /** @type {HTMLInputElement} */ (inp).value;
  });

  const localRes = applyLocalHistoryUpdate(tableKey, id, patch);
  if (!localRes.ok || !localRes.row) {
    setCloudHistoryStatus(localRes.error || 'Erro ao aplicar edição local.', 'error');
    return;
  }

  HISTORY_MODAL_STATE.editingId = null;
  renderCloudHistoryModalList();
  setCloudHistoryStatus('Salvando alteração na nuvem...', 'info');

  const cloudRes = await sendCloudRowUpdate(tableKey, id, localRes.row);
  if (cloudRes && cloudRes.ok) {
    const msg = cloudRes.cloud
      ? 'Alteração salva na nuvem (UUID atualizado).'
      : cloudRes.queued
        ? 'Alteração salva localmente e enfileirada para o Sheets.'
        : 'Alteração salva localmente.';
    setCloudHistoryStatus(msg, cloudRes.queued ? 'warn' : 'info');
  } else {
    restoreLocalHistorySnapshot(localRes.prevSnapshot);
    renderCloudHistoryModalList();
    setCloudHistoryStatus(`Falha ao salvar na nuvem (${(cloudRes && cloudRes.error) || 'erro'}). Alteração revertida.`, 'error');
  }
}

/** @param {Record<string, any>} pending @param {string} bannerLabel */
function schedulePendingHistoryDelete(pending, bannerLabel) {
  /** @param {number} delay */
  const scheduleExpire = (delay) => {
    pending.timerId = setTimeout(() => {
      const undoBtn = document.getElementById('cloudHistoryUndoBtn');
      if (typeof document !== 'undefined' && undoBtn && document.activeElement === undoBtn) {
        scheduleExpire(2000);
        return;
      }
      if (HISTORY_MODAL_STATE.pendingDelete !== pending) return;
      HISTORY_MODAL_STATE.pendingDelete = null;
      hideCloudHistoryUndoBar();
      commitCloudHistoryDelete(pending);
    }, delay);
  };

  HISTORY_MODAL_STATE.pendingDelete = pending;
  showCloudHistoryUndoBar(bannerLabel);
  scheduleExpire(6000);
}

/** @param {string} tableKey @param {string} id */
function requestDeleteHistoryRecord(tableKey, id) {
  if (HISTORY_MODAL_STATE.pendingDelete) {
    flushPendingHistoryDeleteNow();
  }
  const records = getHistoryRecordsForTable(tableKey, dashboardData);
  const targetRec = records.find(r => r.id === id);
  const label = targetRec ? `${targetRec.title} (${formatIsoDateToBR(targetRec.dateISO)})` : id;

  const prevSnapshot = applyLocalHistoryDelete(tableKey, id);
  if (!prevSnapshot) {
    setCloudHistoryStatus('Registro não encontrado.', 'error');
    return;
  }

  if (HISTORY_MODAL_STATE.editingId === id) HISTORY_MODAL_STATE.editingId = null;
  renderCloudHistoryModalList();
  setCloudHistoryStatus('');

  schedulePendingHistoryDelete({
    kind: 'single',
    tableKey,
    id,
    label,
    prevSnapshot,
    expiresAt: Date.now() + 6000,
    timerId: null
  }, `Removido: ${label}`);
}

/** @param {string} groupKey */
function requestDeleteHistorySession(groupKey) {
  if (HISTORY_MODAL_STATE.pendingDelete) {
    flushPendingHistoryDeleteNow();
  }
  const res = applyLocalHypertrophySessionDelete(groupKey);
  if (!res || !res.ok) {
    setCloudHistoryStatus((res && res.error) || 'Sessão não encontrada.', 'error');
    return;
  }

  const seriesIds = Array.isArray(res.seriesIds) ? res.seriesIds : [];
  if (HISTORY_MODAL_STATE.editingId && seriesIds.includes(HISTORY_MODAL_STATE.editingId)) {
    HISTORY_MODAL_STATE.editingId = null;
  }
  renderCloudHistoryModalList();
  setCloudHistoryStatus('');

  const dateBR = formatIsoDateToBR(res.dateISO || '');
  const label = `Sessão ${dateBR} (${res.removedSeriesCount} ${res.removedSeriesCount === 1 ? 'série' : 'séries'})`;
  schedulePendingHistoryDelete({
    kind: 'hypertrophy_session',
    tableKey: 'hipertrofia',
    groupKey,
    seriesIds,
    linkedSessionIds: res.linkedSessionIds,
    removedSeriesCount: res.removedSeriesCount,
    label,
    prevSnapshot: res.prevSnapshot,
    expiresAt: Date.now() + 6000,
    timerId: null
  }, `Removida: ${label}`);
}

function exportActiveHistoryTableCsv() {
  exportHistoryCsvV3(HISTORY_MODAL_STATE.tableKey);
}
