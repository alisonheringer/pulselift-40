const PREFS_UPDATED_AT_STORAGE_KEY = 'pulselift40_prefs_updated_at_v1';
let cloudPrefsSyncTimer = null;

function parseGvizDateCell(cell) {
  if (!cell) return null;
  const rawVal = cell.v !== undefined && cell.v !== null ? String(cell.v).trim() : '';
  const formatted = cell.f !== undefined && cell.f !== null ? String(cell.f).trim() : '';
  const iso = normalizeToISODate(rawVal) || normalizeToISODate(formatted);
  if (!iso) return null;
  const [yyyy, mm, dd] = iso.split('-');
  return {
    iso,
    full: `${dd}/${mm}/${yyyy}`,
    short: `${dd}/${mm}`,
    sortKey: Number(`${yyyy}${mm}${dd}`)
  };
}

async function fetchGvizTableSafe(sheetName, rangeStr) {
  if (!SPREADSHEET_ID) throw new Error('SPREADSHEET_ID not configured');
  const urlsToTry = [
    `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}&range=${encodeURIComponent(rangeStr)}&_=${Date.now()}`
  ];
  if (sheetName === 'Página1') {
    urlsToTry.push(`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:json&gid=0&range=${encodeURIComponent(rangeStr)}&_=${Date.now()}`);
  }

  for (const url of urlsToTry) {
    for (const credMode of ['same-origin', 'omit']) {
      try {
        const res = await fetch(url, { method: 'GET', credentials: credMode });
        if (!res.ok) continue;
        const text = await res.text();
        const startIdx = text.indexOf('{');
        const endIdx = text.lastIndexOf('}');
        if (startIdx === -1 || endIdx === -1) continue;
        const json = JSON.parse(text.substring(startIdx, endIdx + 1));
        if (json && json.table && Array.isArray(json.table.rows) && json.table.rows.length > 0) {
          return json.table.rows;
        }
      } catch (e) {}
    }
  }
  throw new Error('Empty gviz rows');
}

function getLocalPrefsUpdatedAt() {
  const raw = safeGetStorage(PREFS_UPDATED_AT_STORAGE_KEY);
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function markLocalPrefsUpdated(ts = Date.now()) {
  const cleanTs = Number.isFinite(Number(ts)) && Number(ts) > 0 ? Math.round(Number(ts)) : Date.now();
  safeSetStorage(PREFS_UPDATED_AT_STORAGE_KEY, String(cleanTs));
  return cleanTs;
}

function buildCloudPrefsPayload(updatedAtTs) {
  const ts = Number.isFinite(Number(updatedAtTs)) && Number(updatedAtTs) > 0
    ? Math.round(Number(updatedAtTs))
    : (getLocalPrefsUpdatedAt() || Date.now());
  return {
    version: 1,
    updatedAt: ts,
    userProfile: sanitizeUserProfile(appState.userProfile || DEFAULT_USER_PROFILE),
    machineAxisOverrides: sanitizeMachineAxisOverrides(appState.machineAxisOverrides || {}),
    customBaseSets: Array.isArray(appState.customBaseSets) ? appState.customBaseSets : [],
    catalog: Array.isArray(MACHINE_CATALOG) ? MACHINE_CATALOG.slice(0, 120) : []
  };
}

function applyCloudPreferencesIfNewer(cloudPrefs) {
  if (!cloudPrefs || typeof cloudPrefs !== 'object' || Array.isArray(cloudPrefs)) return false;
  const cloudTs = Number(cloudPrefs.updatedAt) || 0;
  const localTs = getLocalPrefsUpdatedAt();
  if (cloudTs <= 0 || cloudTs <= localTs) return false;

  if (cloudPrefs.userProfile && typeof cloudPrefs.userProfile === 'object') {
    appState.userProfile = sanitizeUserProfile(cloudPrefs.userProfile);
    safeSetStorage(USER_PROFILE_STORAGE_KEY, JSON.stringify(appState.userProfile));
  }
  if (cloudPrefs.machineAxisOverrides && typeof cloudPrefs.machineAxisOverrides === 'object') {
    appState.machineAxisOverrides = sanitizeMachineAxisOverrides(cloudPrefs.machineAxisOverrides);
    safeSetStorage(MACHINE_AXIS_STORAGE_KEY, JSON.stringify(appState.machineAxisOverrides));
  }
  if (Array.isArray(cloudPrefs.catalog) && cloudPrefs.catalog.length > 0) {
    const cleanCat = [...new Set(cloudPrefs.catalog.map(x => String(x || '').trim().slice(0, 80)).filter(Boolean))];
    if (cleanCat.length > 0) {
      MACHINE_CATALOG = cleanCat;
      safeSetStorage('pulselift40_catalog_v1', JSON.stringify(MACHINE_CATALOG));
    }
  }
  if (Array.isArray(cloudPrefs.customBaseSets) && cloudPrefs.customBaseSets.length > 0) {
    const cleanBase = cloudPrefs.customBaseSets
      .filter(s => s && typeof s === 'object' && String(s.machine || '').trim())
      .slice(0, 40)
      .map((s, idx) => ({
        serie: Number(s.serie) || (idx + 1),
        biset: Math.max(1, Number(s.biset) || Math.ceil((idx + 1) / 2)),
        axis: String(s.axis || 'Superior').slice(0, 30),
        machine: String(s.machine).trim().slice(0, 80),
        weight: Math.max(0, Math.round(Number(s.weight) || 0)),
        reps: Math.max(1, Math.round(Number(s.reps) || 10))
      }));
    if (cleanBase.length > 0) {
      appState.customBaseSets = cleanBase;
    }
  }

  markLocalPrefsUpdated(cloudTs);
  if (typeof updatePresetHeaderCards === 'function') updatePresetHeaderCards();
  if (typeof renderCatalogList === 'function') renderCatalogList();
  if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
  if (typeof updateZ2Analysis === 'function') updateZ2Analysis();
  if (typeof updateBioAnalysis === 'function') updateBioAnalysis();
  if (typeof renderDashboard === 'function' && appState.activeTab === 'dashboard') renderDashboard();
  syncState(true);
  return true;
}

function syncPreferencesToCloud(silent = true) {
  const ts = markLocalPrefsUpdated(Date.now());
  const url = (appState.sheetsWebhookUrl || '').trim();
  if (!url || !url.startsWith('https://') || typeof navigator === 'undefined' || !navigator.onLine) {
    return;
  }
  if (cloudPrefsSyncTimer) clearTimeout(cloudPrefsSyncTimer);
  cloudPrefsSyncTimer = setTimeout(async () => {
    cloudPrefsSyncTimer = null;
    try {
      const payload = {
        action: 'savePrefs',
        prefs: buildCloudPrefsPayload(ts)
      };
      if (appState.sheetsApiToken) payload.token = appState.sheetsApiToken;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow'
      });
      if (!silent && res && res.ok) {
        showToast('Preferências sincronizadas na nuvem!');
      }
    } catch (e) {}
  }, silent ? 450 : 10);
}

async function runRemoteSheetFormulaFix() {
  const url = (appState.sheetsWebhookUrl || '').trim();
  if (!url || !url.startsWith('https://')) {
    showToast('Configure a URL do Apps Script primeiro.');
    return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    showToast('Sem conexão com a internet para reparar fórmulas.');
    return;
  }
  const btn = document.getElementById('btnFixSheetFormulas');
  const prevHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Reparando...';
  }
  try {
    const payload = { action: 'fixFormulas' };
    if (appState.sheetsApiToken) payload.token = appState.sheetsApiToken;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow'
    });
    const text = await res.text();
    const json = text && text.trim().startsWith('{') ? JSON.parse(text) : null;
    if (json && json.status === 'ok') {
      showToast(`Fórmulas da planilha reparadas (${json.updatedCount || 0} blocos)!`);
    } else if (json && json.code === 'UNAUTHORIZED') {
      showToast('API_TOKEN inválido ou ausente para manutenção remota.');
    } else {
      showToast((json && json.message) || 'Erro ao reparar fórmulas na planilha.');
    }
  } catch (err) {
    showToast('Falha de rede ao acionar manutenção remota no Apps Script.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
      safeCreateIcons();
    }
  }
}

function importPastedSheetRows() {
  const ta = document.getElementById('pasteSheetRowsInput');
  const raw = (ta?.value || '').trim();
  if (!raw) {
    showToast('Cole as linhas copiadas da planilha primeiro.');
    return;
  }

  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const groupedByDate = {};
  let lastDetectedDate = '';

  lines.forEach((line, idx) => {
    const cols = line.split('\t').map(c => c.trim());
    if (cols.length >= 5) {
      const dtStr = cols[0] || lastDetectedDate || formatDateBR(document.getElementById('workoutDate')?.value || getLocalISODate());
      lastDetectedDate = dtStr;
      const orderStr = cols[1];
      const machine = cols[2];
      const weight = parseFloat(cols[3].replace(',', '.'));
      const reps = parseInt(cols[4], 10);
      const parsedBiset = parseSetNumberFromOrderText(orderStr) || Math.ceil((idx + 1) / 2);
      if (machine && !isNaN(weight) && !isNaN(reps)) {
        if (!groupedByDate[dtStr]) groupedByDate[dtStr] = [];
        groupedByDate[dtStr].push({ order: orderStr, biset: parsedBiset, machine, weight: Math.round(weight), reps });
      }
    } else if (cols.length >= 3) {
      const dtStr = lastDetectedDate || formatDateBR(document.getElementById('workoutDate')?.value || getLocalISODate());
      const machine = cols[0];
      const weight = parseFloat(cols[1].replace(',', '.'));
      const reps = parseInt(cols[2], 10);
      if (machine && !isNaN(weight) && !isNaN(reps)) {
        if (!groupedByDate[dtStr]) groupedByDate[dtStr] = [];
        groupedByDate[dtStr].push({ biset: Math.ceil((idx + 1) / 2), machine, weight: Math.round(weight), reps });
      }
    }
  });

  const dateKeys = Object.keys(groupedByDate);
  if (dateKeys.length === 0) {
    showToast('Não foi possível identificar séries válidas no texto colado.');
    return;
  }

  dateKeys.forEach(dKey => {
    applyNewLastWorkoutData(dKey, groupedByDate[dKey], 'Importação Manual', false);
  });

  showToast(`${dateKeys.length} dia(s) de treino importado(s) para o histórico!`);
  if (ta) ta.value = '';
  closeSheetsConfigModal();
}

function openSheetsConfigModal() {
  const webhookInput = document.getElementById('sheetsWebhookInput');
  const tokenInput = document.getElementById('sheetsTokenInput');
  const autoBadge = document.getElementById('sheetsAutoUrlBadge');
  const effectiveUrl = appState.sheetsWebhookUrl || DEFAULT_WEBHOOK_URL || '';
  if (webhookInput) webhookInput.value = effectiveUrl;
  if (tokenInput) tokenInput.value = appState.sheetsApiToken || '';
  if (autoBadge) {
    const isAuto = Boolean(DEFAULT_WEBHOOK_URL && effectiveUrl === DEFAULT_WEBHOOK_URL);
    autoBadge.classList.toggle('hidden', !isAuto);
  }
  if (typeof populateProfileModalInputs === 'function') populateProfileModalInputs();
  updateSheetsConnectorIndicator();
  const modal = document.getElementById('sheetsConfigModal');
  if (modal) modal.classList.remove('hidden');
}

function closeSheetsConfigModal() {
  const modal = document.getElementById('sheetsConfigModal');
  if (modal) modal.classList.add('hidden');
}

function saveSheetsWebhookUrl() {
  const input = document.getElementById('sheetsWebhookInput');
  const tokenInput = document.getElementById('sheetsTokenInput');
  let url = (input?.value || '').trim();
  const token = (tokenInput?.value || '').trim();
  if (!url && DEFAULT_WEBHOOK_URL) {
    url = DEFAULT_WEBHOOK_URL;
  }
  appState.sheetsWebhookUrl = url;
  appState.sheetsApiToken = token;
  lastSyncErrorCode = '';
  safeSetStorage(SHEETS_WEBHOOK_STORAGE_KEY, url);
  safeSetStorage(SHEETS_TOKEN_STORAGE_KEY, token);
  if (DEFAULT_WEBHOOK_URL) {
    safeSetStorage(SHEETS_LAST_CI_WEBHOOK_KEY, DEFAULT_WEBHOOK_URL);
  }

  // Persist local anthropometric & cardiac profile if present in modal
  const hEl = document.getElementById('profileHeightInput');
  const bEl = document.getElementById('profileBirthYearInput');
  const rEl = document.getElementById('profileRestingHrInput');
  const mEl = document.getElementById('profileMaxHrInput');
  if (hEl || bEl || rEl || mEl) {
    const prevProfile = getUserProfile();
    appState.userProfile = sanitizeUserProfile({
      heightCm: hEl ? hEl.value : prevProfile.heightCm,
      birthYear: bEl ? bEl.value : prevProfile.birthYear,
      restingHr: rEl ? rEl.value : prevProfile.restingHr,
      maxHr: mEl ? mEl.value : prevProfile.maxHr
    });
    safeSetStorage(USER_PROFILE_STORAGE_KEY, JSON.stringify(appState.userProfile));
    if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
    if (typeof updateZ2Analysis === 'function') updateZ2Analysis();
    if (typeof updateBioAnalysis === 'function') updateBioAnalysis();
    syncState(true);
    syncPreferencesToCloud(true);
  }

  updateSheetsConnectorIndicator();
  closeSheetsConfigModal();
  showToast(url ? 'Conexão e perfil fisiológico salvos!' : 'Perfil salvo (URL do Sheets removida).');
  if (url && navigator.onLine) {
    if (isSyncInProgress) {
      setTimeout(() => syncFromGoogleSheets(true), 400);
    } else {
      syncFromGoogleSheets(true);
    }
  }
}

function updateSheetsConnectorIndicator() {
  const dot = document.getElementById('sheetsStatusDot');
  const badge = document.getElementById('pendingSyncBadge');
  const box = document.getElementById('pendingQueueBox');
  const boxTxt = document.getElementById('pendingQueueText');
  const queue = getPendingSyncQueue();

  if (badge) {
    if (queue.length > 0) {
      badge.textContent = String(queue.length);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }
  if (box && boxTxt) {
    if (queue.length > 0) {
      box.classList.remove('hidden');
      boxTxt.textContent = `${queue.length} envio(s) guardado(s) aguardando internet.`;
    } else {
      box.classList.add('hidden');
    }
  }

  if (!dot) return;
  if (appState.sheetsWebhookUrl && appState.sheetsWebhookUrl.startsWith('https://') && !lastSyncErrorCode) {
    dot.className = 'w-1.5 h-1.5 rounded-full bg-iosEmerald animate-pulse';
  } else {
    dot.className = 'w-1.5 h-1.5 rounded-full bg-iosAmber';
  }
}

function copyAppsScriptCode() {
  const scriptCode = __INJECT_APPS_SCRIPT_JSON__;
  copyTextToClipboard(scriptCode);
  showToast('Script Completo (SCHEMA_PL40 v2 + LockService + Idempotência) copiado!');
}
