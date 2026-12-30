// @ts-check
const PREFS_UPDATED_AT_STORAGE_KEY = 'pulselift40_prefs_updated_at_v1';
/** @type {ReturnType<typeof setTimeout> | null} */
let cloudPrefsSyncTimer = null;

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

/** @param {number} [updatedAtTs] */
function buildCloudPrefsPayload(updatedAtTs) {
  const ts = Number.isFinite(Number(updatedAtTs)) && Number(updatedAtTs) > 0
    ? Math.round(Number(updatedAtTs))
    : (getLocalPrefsUpdatedAt() || Date.now());
  return {
    version: 1,
    updatedAt: ts,
    userProfile: sanitizeUserProfile(appState.userProfile || DEFAULT_USER_PROFILE),
    machineAxisOverrides: sanitizeMachineAxisOverrides(appState.machineAxisOverrides || {}),
    machineTypeOverrides: sanitizeMachineTypeOverrides(appState.machineTypeOverrides || {}),
    customBaseSets: Array.isArray(appState.customBaseSets) ? appState.customBaseSets : [],
    catalog: Array.isArray(MACHINE_CATALOG) ? MACHINE_CATALOG.slice(0, 120) : [],
    dashboardHipLens: appState.dashboardHipLens === 'tech' ? 'tech' : 'evo',
    dashboardCardioLens: appState.dashboardCardioLens === 'z2' ? 'z2' : (appState.dashboardCardioLens === '4x4' ? '4x4' : 'vo2'),
    dashboardBioLens: appState.dashboardBioLens === 'kg' ? 'kg' : (appState.dashboardBioLens === 'pct' ? 'pct' : 'evo')
  };
}

/** @param {Record<string, any> | null | undefined} cloudPrefs */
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
  if (cloudPrefs.machineTypeOverrides && typeof cloudPrefs.machineTypeOverrides === 'object') {
    appState.machineTypeOverrides = sanitizeMachineTypeOverrides(cloudPrefs.machineTypeOverrides);
    safeSetStorage(MACHINE_TYPE_STORAGE_KEY, JSON.stringify(appState.machineTypeOverrides));
  }
  if (Array.isArray(cloudPrefs.catalog) && cloudPrefs.catalog.length > 0) {
    const cleanCat = [...new Set(cloudPrefs.catalog.map((/** @type {any} */ x) => String(x || '').trim().slice(0, 80)).filter(Boolean))];
    if (cleanCat.length > 0) {
      MACHINE_CATALOG = cleanCat;
      safeSetStorage('pulselift40_catalog_v1', JSON.stringify(MACHINE_CATALOG));
    }
  }
  if (Array.isArray(cloudPrefs.customBaseSets) && cloudPrefs.customBaseSets.length > 0) {
    const cleanBase = cloudPrefs.customBaseSets
      .filter((/** @type {any} */ s) => s && typeof s === 'object' && String(s.machine || '').trim())
      .slice(0, 40)
      .map((/** @type {any} */ s, /** @type {number} */ idx) => ({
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
  if (cloudPrefs.dashboardHipLens === 'evo' || cloudPrefs.dashboardHipLens === 'tech') {
    appState.dashboardHipLens = cloudPrefs.dashboardHipLens;
  }
  if (cloudPrefs.dashboardCardioLens === 'vo2' || cloudPrefs.dashboardCardioLens === '4x4' || cloudPrefs.dashboardCardioLens === 'z2') {
    appState.dashboardCardioLens = cloudPrefs.dashboardCardioLens;
  }
  if (cloudPrefs.dashboardBioLens === 'evo' || cloudPrefs.dashboardBioLens === 'kg' || cloudPrefs.dashboardBioLens === 'pct') {
    appState.dashboardBioLens = cloudPrefs.dashboardBioLens;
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
      /** @type {Record<string, any>} */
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
  const btn = getButtonEl('btnFixSheetFormulas');
  const prevHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Reparando...';
  }
  try {
    /** @type {Record<string, any>} */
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

async function runRemoteGarminDriveSync() {
  const url = (appState.sheetsWebhookUrl || '').trim();
  if (!url || !url.startsWith('https://')) {
    showToast('Configure a URL do Apps Script primeiro.');
    return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    showToast('Sem conexão para sincronizar a pasta GARMIN do Drive.');
    return;
  }
  const btn = getButtonEl('btnSyncGarminDrive');
  const prevHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Lendo FIT...';
  }
  try {
    /** @type {Record<string, any>} */
    const payload = { action: 'syncGarmin', maxFiles: 30 };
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
      showToast(`Garmin Drive: ${json.imported || 0} importado(s), ${json.paired || 0} pareado(s)!`);
      if (typeof syncFromGoogleSheets === 'function') syncFromGoogleSheets(true);
    } else if (json && json.code === 'UNAUTHORIZED') {
      showToast('API_TOKEN inválido ou ausente para sincronizar Garmin.');
    } else {
      showToast((json && json.message) || 'Erro ao sincronizar pasta GARMIN no Drive.');
    }
  } catch (err) {
    showToast('Falha de rede ao acionar sincronização Garmin no Apps Script.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
      safeCreateIcons();
    }
  }
}

function triggerGarminFitImport() {
  const inp = getInputEl('garminFitFileInput');
  if (inp) inp.click();
}

/** @param {HTMLInputElement | null} inputEl */
async function importGarminFitFiles(inputEl) {
  if (!inputEl || !inputEl.files || inputEl.files.length === 0) return;
  if (typeof parseGarminFitBuffer !== 'function' || typeof classifyGarminActivity !== 'function') return;
  const files = Array.from(inputEl.files).slice(0, 20);
  let cF = 0, cC = 0, cP = 0;
  const prof = getUserProfile();
  const qRow = (/** @type {string} */ t, /** @type {Record<string, any[][]>} */ rows) => {
    enqueuePendingSync({ target: t, schemaVersion: SCHEMA_PL40.version, requestId: buildRequestId(), rows });
  };

  for (let i = 0; i < files.length; i++) {
    const cls = classifyGarminActivity(parseGarminFitBuffer(await files[i].arrayBuffer()), prof);
    if (!cls.dateISO) continue;
    const dBR = formatDateBR(cls.dateISO);
    const note = cls.noteTag || '';

    if (cls.kind === 'forca' && (cls.durationMin || 0) >= 10) {
      const ex = dashboardData.sessions.find(s => s.dateISO === cls.dateISO && s.type === 'forca');
      if (ex) {
        if (!ex.durationMin) ex.durationMin = cls.durationMin || null;
        if (note && !String(ex.notes || '').includes('[G:')) ex.notes = `${String(ex.notes || '').trim()} ${note}`.trim();
      } else {
        const sid = `garmin-forca-${cls.dateISO}`;
        dashboardData.sessions.push({ id: sid, dateISO: cls.dateISO, type: 'forca', durationMin: cls.durationMin || null, srpe: null, load: null, notes: note });
        qRow('sessoes', { sessoes: [[sid, dBR, 'forca', cls.durationMin || '', '', '', note]] });
      }
      cF++;
    } else if (cls.kind === 'hiit4x4') {
      const sid = `garmin-sess-hiit-${cls.dateISO}`, hid = `garmin-hiit-${cls.dateISO}`;
      const spT = cls.speedTiroWatch || 10.5, spD = cls.speedDescWatch ?? '';
      dashboardData.hiitSessions = mergeByKey(dashboardData.hiitSessions, [{
        id: hid, sessionId: sid, dateISO: cls.dateISO, speedTiro: spT, speedDesc: typeof spD === 'number' ? spD : null,
        fcMedia: cls.avgHr ?? null, fcPico: cls.maxHr ?? null, fcFinal: cls.fcFinal ?? null, hrr60: cls.hrr60 ?? null,
        fonte: 'garmin', protocolo: cls.protocolo || 'ativo', intervalPeaks: cls.intervalPeaks || '',
        timeAbove85s: cls.timeAbove85Sec ?? null, hrSource: 'garmin', dropBpm: cls.dropBpm ?? null, notes: note
      }], 'dateISO');
      qRow('hiit4x4', {
        hiit4x4: [[hid, dBR, sid, spT, spD, cls.avgHr || '', cls.maxHr || '', cls.fcFinal || '', cls.hrr60 || '', 'garmin', cls.protocolo || 'ativo', cls.intervalPeaks || '', cls.timeAbove85Sec ?? '', 'garmin', note]],
        sessoes: [[sid, dBR, 'hiit', cls.durationMin || '', '', '', note]]
      });
      cC++;
    } else if (cls.kind === 'zona2' && (cls.distKm || 0) >= 1.5) {
      const sid = `garmin-sess-z2-${cls.dateISO}`, zid = `garmin-z2-${cls.dateISO}`;
      dashboardData.z2Sessions = mergeByKey(dashboardData.z2Sessions, [{
        id: zid, sessionId: sid, dateISO: cls.dateISO, dist: cls.distKm || 0, timeMin: cls.durationMin || null,
        speed: cls.speedKmh || 0, fc: cls.avgHr ?? null, fcFirstHalf: cls.fcFirstHalf ?? null,
        fcSecondHalf: cls.fcSecondHalf ?? null, driftPct: cls.driftPct ?? null, fcMax: cls.maxHr ?? null,
        timeInZoneSec: cls.timeInZoneSec ?? null, hrSource: 'garmin', notes: note
      }], 'dateISO');
      qRow('zona2', {
        zona2: [[zid, dBR, sid, cls.distKm || 0, cls.durationMin || '', cls.speedKmh || 0, cls.avgHr || '', cls.fcFirstHalf ?? '', cls.fcSecondHalf ?? '', cls.driftPct ?? '', cls.maxHr || '', cls.timeInZoneSec ?? '', 'garmin', note]],
        sessoes: [[sid, dBR, 'z2', Math.round(cls.durationMin || 0) || '', '', '', note]]
      });
      cC++;
    } else if ((cls.kind === 'monitor' && cls.restingHrDaily) || (cls.kind === 'sleep' && cls.sleepWindowHours)) {
      const pid = `garmin-pront-${cls.dateISO}`;
      const rhr = cls.kind === 'monitor' ? (cls.restingHrDaily || null) : null;
      const slp = cls.kind === 'sleep' ? (cls.sleepWindowHours || null) : null;
      dashboardData.readinessHistory = mergeByKey(dashboardData.readinessHistory, [{
        id: pid, dateISO: cls.dateISO, restingHr: rhr, rmssd: null, sleepHours: slp, sleepQuality: null, soreness: null, energy: null
      }], 'dateISO');
      qRow('prontidao', { prontidao: [[pid, dBR, rhr ?? '', '', slp ?? '', '', '', '']] });
      cP++;
    }
  }
  inputEl.value = '';
  saveCloudHistoryCache();
  updateMotorReadinessUI();
  if (typeof renderDashboard === 'function') renderDashboard();
  flushPendingSyncQueue();
  showToast(`FIT: ${cF} força, ${cC} corrida(s), ${cP} prontidão.`);
}

function applyBalancedBase40Preset() {
  DEFAULT_MACHINE_CATALOG.forEach(m => {
    if (!MACHINE_CATALOG.some(x => x.toLowerCase() === m.toLowerCase())) {
      MACHINE_CATALOG.push(m);
    }
  });
  safeSetStorage('pulselift40_catalog_v1', JSON.stringify(MACHINE_CATALOG));
  appState.customBaseSets = JSON.parse(JSON.stringify(DEFAULT_BASE_SETS));
  if (typeof updatePresetHeaderCards === 'function') updatePresetHeaderCards();
  if (typeof renderCatalogList === 'function') renderCatalogList();
  if (appState.activePreset === 'base' && typeof applySessionPresetData === 'function') {
    applySessionPresetData('base', false);
  }
  syncState(true);
  syncPreferencesToCloud(true);
  showToast('Circuito Base 40+ atualizado (Sugestão atual preservada)!');
}

function importPastedSheetRows() {
  const ta = getInputEl('pasteSheetRowsInput');
  const raw = (ta?.value || '').trim();
  if (!raw) {
    showToast('Cole as linhas copiadas da planilha primeiro.');
    return;
  }

  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  /** @type {Record<string, Array<Record<string, any>>>} */
  const groupedByDate = {};
  let lastDetectedDate = '';

  lines.forEach((line, idx) => {
    const cols = line.split('\t').map(c => c.trim());
    if (cols.length >= 5) {
      const dtStr = cols[0] || lastDetectedDate || formatDateBR(getInputVal('workoutDate') || getLocalISODate());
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
      const dtStr = lastDetectedDate || formatDateBR(getInputVal('workoutDate') || getLocalISODate());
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
  const webhookInput = getInputEl('sheetsWebhookInput');
  const tokenInput = getInputEl('sheetsTokenInput');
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
  const modal = getDialogEl('sheetsConfigModal');
  if (!modal) return;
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

function closeSheetsConfigModal() {
  const modal = getDialogEl('sheetsConfigModal');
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

function saveSheetsWebhookUrl() {
  const input = getInputEl('sheetsWebhookInput');
  const tokenInput = getInputEl('sheetsTokenInput');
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

  // Persist local anthropometric, cardiac & weekly ring targets if present in modal
  const hEl = getInputEl('profileHeightInput');
  const bEl = getInputEl('profileBirthYearInput');
  const rEl = getInputEl('profileRestingHrInput');
  const mEl = getInputEl('profileMaxHrInput');
  const sexEl = getInputEl('profileSexInput');
  const fTargetEl = getInputEl('profileForcaTargetInput');
  const hTargetEl = getInputEl('profileHiitTargetInput');
  const zTargetEl = getInputEl('profileZ2TargetInput');
  if (hEl || bEl || rEl || mEl || sexEl || fTargetEl || hTargetEl || zTargetEl) {
    const prevProfile = getUserProfile();
    appState.userProfile = sanitizeUserProfile({
      heightCm: hEl ? hEl.value : prevProfile.heightCm,
      birthYear: bEl ? bEl.value : prevProfile.birthYear,
      restingHr: rEl ? rEl.value : prevProfile.restingHr,
      maxHr: mEl ? mEl.value : prevProfile.maxHr,
      sex: sexEl ? sexEl.value : prevProfile.sex,
      weeklyForcaTarget: fTargetEl ? fTargetEl.value : prevProfile.weeklyForcaTarget,
      weeklyHiitTarget: hTargetEl ? hTargetEl.value : prevProfile.weeklyHiitTarget,
      weeklyZ2MinTarget: zTargetEl ? zTargetEl.value : prevProfile.weeklyZ2MinTarget
    });
    safeSetStorage(USER_PROFILE_STORAGE_KEY, JSON.stringify(appState.userProfile));
    if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
    if (typeof updateZ2Analysis === 'function') updateZ2Analysis();
    if (typeof updateBioAnalysis === 'function') updateBioAnalysis();
    if (typeof renderDashboard === 'function' && appState.activeTab === 'dashboard') renderDashboard();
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

function renderDeadLetterQueueBox() {
  const box = document.getElementById('deadLetterQueueBox');
  const listEl = document.getElementById('deadLetterQueueList');
  if (!box || !listEl) return;
  const deadLetters = typeof getDeadLetterQueue === 'function' ? getDeadLetterQueue() : [];
  if (deadLetters.length === 0) {
    box.classList.add('hidden');
    listEl.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  listEl.innerHTML = deadLetters.map((item, idx) => {
    const label = escapeHtml(String(item.target || item.sheet || 'registro'));
    const reason = escapeHtml(String(item.errorMessage || item.errorCode || 'Erro de validação'));
    return `<div class="flex items-center justify-between gap-2 bg-black/50 rounded-lg px-2 py-1.5 border border-white/10">
      <div class="min-w-0">
        <div class="text-[11px] font-mono font-bold text-white truncate">${label}</div>
        <div class="text-[11px] text-zinc-400 truncate">${reason}</div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" data-dl-action="retry" data-dl-idx="${idx}" class="px-3 py-2 rounded-lg bg-iosAmber/20 text-iosAmber text-[11px] font-bold">Reenviar</button>
        <button type="button" data-dl-action="discard" data-dl-idx="${idx}" class="px-3 py-2 rounded-lg bg-white/10 text-zinc-200 text-[11px] font-bold">Descartar</button>
      </div>
    </div>`;
  }).join('');
}

function updateSheetsConnectorIndicator() {
  const dot = document.getElementById('sheetsStatusDot');
  const badge = document.getElementById('pendingSyncBadge');
  const box = document.getElementById('pendingQueueBox');
  const boxTxt = document.getElementById('pendingQueueText');
  const queue = getPendingSyncQueue();
  const deadLetters = typeof getDeadLetterQueue === 'function' ? getDeadLetterQueue() : [];
  const totalBadge = queue.length + deadLetters.length;

  if (badge) {
    if (totalBadge > 0) {
      badge.textContent = String(totalBadge);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }
  if (box && boxTxt) {
    if (queue.length > 0) {
      box.classList.remove('hidden');
      boxTxt.textContent = `${queue.length} envio(s) guardado(s) aguardando conexão válida.`;
    } else {
      box.classList.add('hidden');
    }
  }
  renderDeadLetterQueueBox();

  if (!dot) return;
  if (appState.sheetsWebhookUrl && appState.sheetsWebhookUrl.startsWith('https://') && !lastSyncErrorCode && deadLetters.length === 0) {
    dot.className = 'w-1.5 h-1.5 rounded-full bg-iosEmerald animate-pulse';
    if (typeof dot.setAttribute === 'function') dot.setAttribute('data-status-state', 'ok');
  } else {
    dot.className = 'w-1.5 h-1.5 bg-iosAmber status-dot-warn';
    if (typeof dot.setAttribute === 'function') dot.setAttribute('data-status-state', 'warn');
  }
}
