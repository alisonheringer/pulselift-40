// @ts-check
let isRestoringState = false;
let wakeLockSentinel = null;
let isSyncInProgress = false;
let isFlushing = false;
let deepSyncTimer = null;
let pendingDeepSnapshot = null;
const inFlightSubmissions = {};
let lastSubmittedHash = '';
let lastSubmittedAt = 0;

const SYNC_BACKOFF_BASE_MS = 5000;
const SYNC_BACKOFF_MAX_MS = 15 * 60 * 1000;

const MACHINE_AXIS_STORAGE_KEY = 'pulselift40_machine_axes_v1';
const VALID_MACHINE_AXIS_KEYS = ['push_h', 'push_v', 'pull_v', 'pull_h', 'arms', 'quad', 'hip', 'calves', 'core'];

function sanitizeMachineAxisOverrides(raw) {
  const clean = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  Object.keys(raw).slice(0, 120).forEach(k => {
    const key = String(k || '').trim().toLowerCase().slice(0, 80);
    const val = String(raw[k] || '').trim().toLowerCase();
    if (key && VALID_MACHINE_AXIS_KEYS.includes(val)) {
      clean[key] = val;
    }
  });
  return clean;
}

let appState = {
  activeTab: 'hipertrofia',
  activePreset: 'suggested',
  cardioMode: '4x4',
  z2Surface: 'esteira',
  dashboardPeriod: '30d',
  dashboardCardioLens: '4x4',
  dashboardZ2SurfaceFilter: 'all',
  dashboardBioLens: 'pct',
  dashboardSelectedMachine: '',
  collapsedBisets: {},
  customBaseSets: JSON.parse(JSON.stringify(DEFAULT_BASE_SETS)),
  sets: [],
  sheetsWebhookUrl: DEFAULT_WEBHOOK_URL,
  sheetsApiToken: '',
  remoteSchemaVersion: SCHEMA_PL40.version,
  userProfile: { ...DEFAULT_USER_PROFILE },
  machineAxisOverrides: {},
  liveBleTelemetry: { hiit: null, z2: null },
  bioDirty: false,
  hiitDirty: false,
  updatedAt: Date.now()
};


let dashboardData = {
  hypertrophySessions: [],
  sessions: [],
  hiitSessions: [],
  z2Sessions: [],
  bioHistory: [],
  readinessHistory: []
};


function saveCloudHistoryCache() {
  try {
    const payload = {
      updatedAt: Date.now(),
      remoteSchemaVersion: appState.remoteSchemaVersion || SCHEMA_PL40.version,
      lastDateShort: LAST_WORKOUT_DATE_SHORT,
      lastDateFull: LAST_WORKOUT_DATE_FULL,
      lastSets: LAST_WORKOUT_SETS,
      suggestedSets: SUGGESTED_WORKOUT_SETS,
      dashboardData: dashboardData
    };
    safeSetStorage(CLOUD_HISTORY_CACHE_KEY, JSON.stringify(payload));
  } catch (e) {}
}

function loadCloudHistoryCache() {
  try {
    const raw = safeGetStorage(CLOUD_HISTORY_CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.remoteSchemaVersion) {
      appState.remoteSchemaVersion = String(parsed.remoteSchemaVersion).trim();
    }
    if (parsed && parsed.dashboardData) {
      dashboardData.hypertrophySessions = mergeByKey([], parsed.dashboardData.hypertrophySessions, 'dateISO');
      dashboardData.sessions = mergeByKey([], parsed.dashboardData.sessions, 'dateISO');
      dashboardData.hiitSessions = mergeByKey([], parsed.dashboardData.hiitSessions, 'dateISO');
      dashboardData.z2Sessions = mergeByKey([], parsed.dashboardData.z2Sessions, 'dateISO');
      dashboardData.bioHistory = mergeByKey([], parsed.dashboardData.bioHistory, 'date');
      dashboardData.readinessHistory = mergeByKey([], parsed.dashboardData.readinessHistory, 'dateISO');
    }
    if (dashboardData.hypertrophySessions.length > 0) {
      const latestSession = dashboardData.hypertrophySessions[dashboardData.hypertrophySessions.length - 1];
      const parts = latestSession.dateISO.split('-');
      LAST_WORKOUT_DATE_FULL = `${parts[2]}/${parts[1]}/${parts[0]}`;
      LAST_WORKOUT_DATE_SHORT = `${parts[2]}/${parts[1]}`;
      LAST_WORKOUT_SETS = latestSession.sets || LAST_WORKOUT_SETS;
      SUGGESTED_WORKOUT_SETS = computeSuggestedSetsFromLast(LAST_WORKOUT_SETS);
      updatePresetHeaderCards();
      return true;
    }
  } catch (e) {}
  return false;
}


function flushDeepSync() {
  if (deepSyncTimer) {
    clearTimeout(deepSyncTimer);
    deepSyncTimer = null;
  }
  if (!pendingDeepSnapshot) return;
  const snapshotToPersist = pendingDeepSnapshot;
  pendingDeepSnapshot = null;

  saveToIndexedDB(snapshotToPersist);
}

function syncState(immediateDeep = false) {
  if (isRestoringState) return;
  const now = Date.now();
  appState.updatedAt = now;

  if (appState.activePreset === 'base') {
    appState.customBaseSets = appState.sets.map(s => ({
      serie: s.serie,
      biset: s.biset,
      axis: s.axis,
      machine: s.machine,
      weight: s.weight,
      reps: s.reps,
      badge: s.badge || ''
    }));
  }

  const fullSnapshot = {
    version: 5,
    updatedAt: now,
    activeTab: appState.activeTab || 'hipertrofia',
    activePreset: appState.activePreset || 'suggested',
    cardioMode: appState.cardioMode || '4x4',
    dashboardPeriod: appState.dashboardPeriod || '30d',
    collapsedBisets: appState.collapsedBisets || {},
    customBaseSets: appState.customBaseSets || DEFAULT_BASE_SETS,
    sets: appState.sets || [],
    catalog: MACHINE_CATALOG,
    userProfile: getUserProfile(),
    machineAxisOverrides: sanitizeMachineAxisOverrides(appState.machineAxisOverrides),
    bioDirty: Boolean(appState.bioDirty),
    hiitDirty: Boolean(appState.hiitDirty),
    forms: collectFormValues()
  };

  const serialized = JSON.stringify(fullSnapshot);

  // Camada Rápida (0 ms): localStorage
  safeSetStorage(SNAPSHOT_STORAGE_KEY, serialized);

  updateAutoSaveBadge(now);

  // Camada Profunda (Debounced 350 ms para evitar throttling no Safari iOS): IndexedDB
  pendingDeepSnapshot = fullSnapshot;
  if (immediateDeep) {
    flushDeepSync();
  } else {
    if (deepSyncTimer) clearTimeout(deepSyncTimer);
    deepSyncTimer = setTimeout(flushDeepSync, DEEP_SYNC_DEBOUNCE_MS);
  }
}

function upgradePulseLiftIDB_(db) {
  if (!db.objectStoreNames.contains(IDB_STORE)) {
    db.createObjectStore(IDB_STORE);
  }
  if (!db.objectStoreNames.contains(IDB_HR_SESSIONS_STORE)) {
    const hrStore = db.createObjectStore(IDB_HR_SESSIONS_STORE, { keyPath: 'id' });
    if (typeof hrStore.createIndex === 'function') {
      hrStore.createIndex('by_startedAt', 'startedAt', { unique: false });
    }
  }
}

function openPulseLiftIDB() {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) return resolve(null);
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = (e) => {
        upgradePulseLiftIDB_(e.target.result);
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = (e) => reject(e);
    } catch (err) {
      resolve(null);
    }
  });
}

function isHrSessionExpired(record, nowMs = Date.now(), retentionDays = HR_SESSIONS_RETENTION_DAYS) {
  const startedAt = Number(record && record.startedAt);
  if (!Number.isFinite(startedAt) || startedAt <= 0) return true;
  const maxAgeMs = Math.max(1, Number(retentionDays) || 90) * 86400000;
  return (nowMs - startedAt) > maxAgeMs;
}

async function saveHrSessionToIDB(sessionRecord) {
  if (!sessionRecord || typeof sessionRecord !== 'object') return false;
  const record = {
    id: String(sessionRecord.id || generateUUIDv4()),
    mode: String(sessionRecord.mode || '4x4'),
    dateISO: String(sessionRecord.dateISO || getLocalISODate()),
    startedAt: Number(sessionRecord.startedAt) || Date.now(),
    endedAt: Number(sessionRecord.endedAt) || Date.now(),
    deviceName: String(sessionRecord.deviceName || 'Cinta FC').slice(0, 80),
    samples: Array.isArray(sessionRecord.samples) ? sessionRecord.samples : [],
    rrIntervalsMs: Array.isArray(sessionRecord.rrIntervalsMs) ? sessionRecord.rrIntervalsMs : [],
    intervalMarks: Array.isArray(sessionRecord.intervalMarks) ? sessionRecord.intervalMarks : [],
    effortEndTs: Number.isFinite(Number(sessionRecord.effortEndTs)) ? Number(sessionRecord.effortEndTs) : null,
    summary: sessionRecord.summary || null
  };
  try {
    const db = await openPulseLiftIDB();
    if (!db) return false;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_HR_SESSIONS_STORE, 'readwrite');
      tx.objectStore(IDB_HR_SESSIONS_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = (e) => reject(e);
    });
    await pruneOldHrSessionsIDB(HR_SESSIONS_RETENTION_DAYS);
    return true;
  } catch (e) {
    return false;
  }
}

async function loadHrSessionsFromIDB() {
  try {
    const db = await openPulseLiftIDB();
    if (!db) return [];
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_HR_SESSIONS_STORE, 'readonly');
      const getAllReq = tx.objectStore(IDB_HR_SESSIONS_STORE).getAll();
      getAllReq.onsuccess = () => resolve(Array.isArray(getAllReq.result) ? getAllReq.result : []);
      getAllReq.onerror = () => resolve([]);
    });
  } catch (e) {
    return [];
  }
}

async function pruneOldHrSessionsIDB(retentionDays = HR_SESSIONS_RETENTION_DAYS, nowMs = Date.now()) {
  try {
    const db = await openPulseLiftIDB();
    if (!db) return 0;
    const all = await loadHrSessionsFromIDB();
    const expiredIds = all.filter(rec => isHrSessionExpired(rec, nowMs, retentionDays)).map(rec => rec.id);
    if (expiredIds.length === 0) return 0;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_HR_SESSIONS_STORE, 'readwrite');
      const store = tx.objectStore(IDB_HR_SESSIONS_STORE);
      expiredIds.forEach(id => store.delete(id));
      tx.oncomplete = () => resolve(true);
      tx.onerror = (e) => reject(e);
    });
    return expiredIds.length;
  } catch (e) {
    return 0;
  }
}

function saveToIndexedDB(snapshot) {
  try {
    openPulseLiftIDB().then((db) => {
      if (!db) return;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(snapshot, 'latest');
    }).catch(() => {});
  } catch (e) {}
}

function loadFromIndexedDB() {
  return openPulseLiftIDB().then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const getReq = tx.objectStore(IDB_STORE).get('latest');
        getReq.onsuccess = () => resolve(getReq.result || null);
        getReq.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  }).catch(() => null);
}

function collectFormValues() {
  const forms = {};
  FORM_FIELD_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el) forms[id] = el.value;
  });
  return forms;
}

function applyFormValues(forms) {
  if (!forms || typeof forms !== 'object') return;
  FORM_FIELD_IDS.forEach(id => {
    if (forms[id] !== undefined && forms[id] !== null && forms[id] !== '') {
      const el = document.getElementById(id);
      if (el) el.value = forms[id];
    }
  });
}


function updateAutoSaveBadge(ts) {
  const badge = document.getElementById('autoSaveBadge');
  if (!badge) return;
  const { doneSetsCount } = getCompletedSetsCount();
  badge.textContent = `Salvo ${formatTimeHHMMSS(ts || Date.now())} • ${doneSetsCount} Set${doneSetsCount === 1 ? '' : 's'}`;
}

async function findBestSavedSnapshot() {
  const candidates = [];

  try {
    const rawV5 = safeGetStorage(SNAPSHOT_STORAGE_KEY);
    if (rawV5) {
      const fromLS = JSON.parse(rawV5);
      if (fromLS && Array.isArray(fromLS.sets) && fromLS.sets.length > 0) {
        candidates.push(fromLS);
      }
    }
  } catch (e) {}

  const fromIDB = await loadFromIndexedDB();
  if (fromIDB && Array.isArray(fromIDB.sets) && fromIDB.sets.length > 0) {
    candidates.push(fromIDB);
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const doneA = (a.sets || []).filter(s => s.completed).length;
    const doneB = (b.sets || []).filter(s => s.completed).length;
    const timeDiff = (b.updatedAt || 0) - (a.updatedAt || 0);
    if (Math.abs(timeDiff) > 5000) return timeDiff;
    return doneB - doneA;
  });

  return candidates[0];
}

async function requestWakeLock() {
  const badge = document.getElementById('wakeLockBadge');
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      if (badge) badge.classList.remove('hidden');
      wakeLockSentinel.addEventListener('release', () => {
        if (badge) badge.classList.add('hidden');
      });
    }
  } catch (e) {
    if (badge) badge.classList.add('hidden');
  }
}


function getPendingSyncQueue() {
  try {
    const raw = safeGetStorage(PENDING_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function savePendingSyncQueue(queue) {
  safeSetStorage(PENDING_QUEUE_KEY, JSON.stringify(Array.isArray(queue) ? queue : []));
  if (typeof updateSheetsConnectorIndicator === 'function') updateSheetsConnectorIndicator();
}

function getDeadLetterQueue() {
  try {
    const raw = safeGetStorage(DEAD_LETTER_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveDeadLetterQueue(list) {
  safeSetStorage(DEAD_LETTER_QUEUE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  if (typeof updateSheetsConnectorIndicator === 'function') updateSheetsConnectorIndicator();
}

function enqueuePendingSync(payload) {
  const queue = getPendingSyncQueue();
  const item = {
    ...payload,
    requestId: (payload && payload.requestId) ? String(payload.requestId) : buildRequestId(),
    enqueuedAt: Date.now(),
    attempts: 0,
    nextAttemptAt: 0
  };
  queue.push(item);
  savePendingSyncQueue(queue);
  return item;
}

function classifySyncError(err) {
  const code = String((err && err.code) || '').toUpperCase();
  const httpStatus = Number(err && err.httpStatus) || 0;
  if (code === 'UNAUTHORIZED' || httpStatus === 401 || httpStatus === 403) {
    return 'UNAUTHORIZED';
  }
  if (
    (err && (err.isNetworkError || err.isServerError)) ||
    code === 'INTERNAL_ERROR' ||
    code === 'NETWORK_ERROR' ||
    code === 'NO_WEBHOOK' ||
    httpStatus >= 500 ||
    /^HTTP_5\d\d$/.test(code)
  ) {
    return 'TRANSIENT';
  }
  if (
    code === 'INVALID_TARGET' ||
    code === 'INVALID_ROWS' ||
    code === 'INVALID_COLUMNS' ||
    code === 'EMPTY_BODY' ||
    code === 'SHEET_NOT_FOUND' ||
    code === 'INVALID_PREFS' ||
    code === 'PREFS_TOO_LARGE' ||
    (httpStatus >= 400 && httpStatus < 500) ||
    /^HTTP_4\d\d$/.test(code)
  ) {
    return 'VALIDATION';
  }
  return 'TRANSIENT';
}

function computeSyncBackoffMs(attemptsCount) {
  const n = Math.max(0, Number(attemptsCount) || 0);
  return Math.min(SYNC_BACKOFF_MAX_MS, Math.pow(2, n) * SYNC_BACKOFF_BASE_MS);
}

async function flushPendingSyncQueue(silent = false) {
  if (isFlushing) return { skipped: true, reason: 'locked' };
  const queue = getPendingSyncQueue();
  if (queue.length === 0) return { sent: 0, remaining: 0, deadLettered: 0, pausedAuth: false };
  if (!appState.sheetsWebhookUrl || !appState.sheetsWebhookUrl.startsWith('https://')) {
    return { sent: 0, remaining: queue.length, deadLettered: 0, pausedAuth: false };
  }

  isFlushing = true;
  const now = Date.now();
  const remaining = [];
  const deadLetters = getDeadLetterQueue();
  let sentCount = 0;
  let deadLetteredCount = 0;
  let pausedAuth = false;

  try {
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (!item || typeof item !== 'object') continue;
      if (!item.requestId) item.requestId = buildRequestId();

      if (silent && Number(item.nextAttemptAt) > now) {
        remaining.push(item);
        continue;
      }

      try {
        await postToSheetsWebhook(item);
        sentCount++;
      } catch (err) {
        const category = classifySyncError(err);
        if (category === 'UNAUTHORIZED') {
          pausedAuth = true;
          if (typeof lastSyncErrorCode !== 'undefined') lastSyncErrorCode = 'UNAUTHORIZED';
          remaining.push(item);
          for (let j = i + 1; j < queue.length; j++) {
            remaining.push(queue[j]);
          }
          break;
        } else if (category === 'VALIDATION') {
          deadLetters.push({
            ...item,
            failedAt: Date.now(),
            errorCode: (err && err.code) || 'VALIDATION_ERROR',
            errorMessage: (err && err.message) || 'Erro de validação no Apps Script.'
          });
          deadLetteredCount++;
        } else {
          const prevAttempts = Number(item.attempts) || 0;
          const delayMs = computeSyncBackoffMs(prevAttempts);
          remaining.push({
            ...item,
            attempts: prevAttempts + 1,
            lastError: (err && err.message) || 'Falha transitória de rede/servidor.',
            nextAttemptAt: Date.now() + delayMs
          });
        }
      }
    }

    savePendingSyncQueue(remaining);
    if (deadLetteredCount > 0) {
      saveDeadLetterQueue(deadLetters);
    }

    if (pausedAuth) {
      showToast('Fila pausada: informe ou corrija seu API_TOKEN no ícone da nuvem.');
    } else if (!silent) {
      if (remaining.length === 0 && sentCount > 0 && deadLetteredCount === 0) {
        showToast('Todos os registros pendentes foram sincronizados com a planilha!');
      } else if (deadLetteredCount > 0) {
        showToast(`${deadLetteredCount} envio(s) com erro de validação movido(s) para revisão na nuvem.`);
      } else if (remaining.length > 0) {
        showToast(`${remaining.length} envio(s) ainda aguardam conexão válida com o Apps Script.`);
      }
    }
    return { sent: sentCount, remaining: remaining.length, deadLettered: deadLetteredCount, pausedAuth };
  } finally {
    isFlushing = false;
  }
}

function retryDeadLetterItem(index) {
  const deadLetters = getDeadLetterQueue();
  const idx = parseInt(index, 10);
  if (isNaN(idx) || idx < 0 || idx >= deadLetters.length) return;
  const [item] = deadLetters.splice(idx, 1);
  saveDeadLetterQueue(deadLetters);
  const { failedAt, errorCode, errorMessage, ...cleanPayload } = item;
  enqueuePendingSync({ ...cleanPayload, requestId: buildRequestId() });
  showToast('Registro recolocado na fila para reenvio.');
  if (typeof navigator !== 'undefined' && navigator.onLine) {
    flushPendingSyncQueue(false);
  }
}

function discardDeadLetterItem(index) {
  const deadLetters = getDeadLetterQueue();
  const idx = parseInt(index, 10);
  if (isNaN(idx) || idx < 0 || idx >= deadLetters.length) return;
  deadLetters.splice(idx, 1);
  saveDeadLetterQueue(deadLetters);
  showToast('Registro rejeitado descartado.');
}

function buildConfigBackupPayload() {
  return {
    app: 'PulseLift40',
    backupVersion: 2,
    schemaVersion: SCHEMA_PL40.version,
    exportedAt: new Date().toISOString(),
    catalog: [...(MACHINE_CATALOG || DEFAULT_MACHINE_CATALOG)],
    customBaseSets: JSON.parse(JSON.stringify(appState.customBaseSets || DEFAULT_BASE_SETS)),
    userProfile: getUserProfile(),
    machineAxisOverrides: sanitizeMachineAxisOverrides(appState.machineAxisOverrides),
    settings: {
      activePreset: appState.activePreset || 'suggested',
      cardioMode: appState.cardioMode || '4x4',
      dashboardPeriod: appState.dashboardPeriod || '30d',
      sheetsWebhookUrl: appState.sheetsWebhookUrl || ''
    }
  };
}

function parseAndValidateConfigBackup(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText || ''));
  } catch (e) {
    return { ok: false, error: 'Arquivo JSON inválido.' };
  }
  if (!parsed || typeof parsed !== 'object' || parsed.app !== 'PulseLift40') {
    return { ok: false, error: 'Backup não reconhecido (esperado formato PulseLift40).' };
  }

  const seenMachines = new Set();
  const cleanCatalog = [];
  if (Array.isArray(parsed.catalog)) {
    parsed.catalog.slice(0, 80).forEach(item => {
      const name = String(item || '').trim().slice(0, 80);
      const key = name.toLowerCase();
      if (name && !seenMachines.has(key)) {
        seenMachines.add(key);
        cleanCatalog.push(name);
      }
    });
  }

  const cleanBaseSets = [];
  if (Array.isArray(parsed.customBaseSets)) {
    parsed.customBaseSets.slice(0, 60).forEach((s, idx) => {
      if (!s || typeof s !== 'object') return;
      const machine = String(s.machine || '').trim().slice(0, 80);
      const weight = Math.max(0, parseInt(s.weight, 10) || 0);
      const reps = Math.max(1, parseInt(s.reps, 10) || 10);
      const biset = Math.max(1, parseInt(s.biset, 10) || Math.ceil((idx + 1) / 2));
      if (!machine) return;
      cleanBaseSets.push({
        serie: idx + 1,
        biset,
        axis: s.axis === 'Inferior' ? 'Inferior' : 'Superior',
        machine,
        weight,
        reps,
        badge: ''
      });
    });
  }

  const rawProfile = (parsed.userProfile && typeof parsed.userProfile === 'object')
    ? sanitizeUserProfile(parsed.userProfile)
    : null;
  const cleanAxisOverrides = sanitizeMachineAxisOverrides(parsed.machineAxisOverrides);

  if (cleanCatalog.length === 0 && cleanBaseSets.length === 0 && !rawProfile && Object.keys(cleanAxisOverrides).length === 0) {
    return { ok: false, error: 'Backup vazio: nenhum exercício ou treino Base encontrado.' };
  }

  const rawSettings = (parsed.settings && typeof parsed.settings === 'object') ? parsed.settings : {};
  const validPresets = ['base', 'last', 'suggested'];
  const validCardio = ['4x4', 'z2'];
  const validPeriods = ['30d', '6m', '12m'];
  const rawUrl = String(rawSettings.sheetsWebhookUrl || '').trim();
  const safeUrl = rawUrl.startsWith('https://') ? rawUrl : '';

  return {
    ok: true,
    data: {
      catalog: cleanCatalog,
      customBaseSets: cleanBaseSets,
      userProfile: rawProfile,
      machineAxisOverrides: cleanAxisOverrides,
      settings: {
        activePreset: validPresets.includes(rawSettings.activePreset) ? rawSettings.activePreset : null,
        cardioMode: validCardio.includes(rawSettings.cardioMode) ? rawSettings.cardioMode : null,
        dashboardPeriod: validPeriods.includes(rawSettings.dashboardPeriod) ? rawSettings.dashboardPeriod : null,
        sheetsWebhookUrl: safeUrl
      }
    }
  };
}

function applyConfigBackupObject(data) {
  if (!data || typeof data !== 'object') return;
  if (Array.isArray(data.catalog) && data.catalog.length > 0) {
    MACHINE_CATALOG = [...data.catalog];
    safeSetStorage('pulselift40_catalog_v1', JSON.stringify(MACHINE_CATALOG));
  }
  if (Array.isArray(data.customBaseSets) && data.customBaseSets.length > 0) {
    appState.customBaseSets = JSON.parse(JSON.stringify(data.customBaseSets));
  }
  if (data.userProfile && typeof data.userProfile === 'object') {
    appState.userProfile = sanitizeUserProfile(data.userProfile);
    safeSetStorage(USER_PROFILE_STORAGE_KEY, JSON.stringify(appState.userProfile));
    if (typeof populateProfileModalInputs === 'function') populateProfileModalInputs();
  }
  if (data.machineAxisOverrides && typeof data.machineAxisOverrides === 'object') {
    appState.machineAxisOverrides = sanitizeMachineAxisOverrides(data.machineAxisOverrides);
    safeSetStorage(MACHINE_AXIS_STORAGE_KEY, JSON.stringify(appState.machineAxisOverrides));
  }
  if (data.settings) {
    if (data.settings.sheetsWebhookUrl) {
      appState.sheetsWebhookUrl = data.settings.sheetsWebhookUrl;
      safeSetStorage(SHEETS_WEBHOOK_STORAGE_KEY, data.settings.sheetsWebhookUrl);
      const webhookInput = document.getElementById('sheetsWebhookInput');
      if (webhookInput) webhookInput.value = data.settings.sheetsWebhookUrl;
    }
    if (data.settings.cardioMode && typeof switchCardioMode === 'function') {
      switchCardioMode(data.settings.cardioMode, false);
    }
    if (data.settings.dashboardPeriod && typeof setDashboardPeriod === 'function') {
      setDashboardPeriod(data.settings.dashboardPeriod, false);
    }
  }

  if (typeof renderCatalogList === 'function') renderCatalogList();
  if (typeof updatePresetHeaderCards === 'function') updatePresetHeaderCards();
  if (typeof updateSheetsConnectorIndicator === 'function') updateSheetsConnectorIndicator();
  if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
  if (typeof updateZ2Analysis === 'function') updateZ2Analysis();
  if (typeof updateBioAnalysis === 'function') updateBioAnalysis();
  if (appState.activePreset === 'base' && typeof hasOngoingWorkoutProgress === 'function' && !hasOngoingWorkoutProgress()) {
    applySessionPresetData('base', false);
  } else if (typeof renderBisets === 'function') {
    renderBisets();
  }
  syncState(true);
  if (typeof syncPreferencesToCloud === 'function') syncPreferencesToCloud(true);
}

function exportConfigBackupJSON() {
  const payload = buildConfigBackupPayload();
  const jsonText = JSON.stringify(payload, null, 2);
  const fileName = `pulselift40-backup-${getLocalISODate()}.json`;
  try {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Backup ${fileName} exportado (sem API_TOKEN)!`);
  } catch (err) {
    if (typeof copyTextToClipboard === 'function') copyTextToClipboard(jsonText);
    showToast('Backup JSON copiado para a área de transferência (sem API_TOKEN)!');
  }
}

function triggerConfigBackupImport() {
  const input = document.getElementById('configBackupFileInput');
  if (input) input.click();
}

async function importConfigBackupFile(fileInput) {
  const file = fileInput && fileInput.files ? fileInput.files[0] : null;
  if (!file) return;
  try {
    const text = typeof file.text === 'function'
      ? await file.text()
      : await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
          reader.readAsText(file);
        });
    const res = parseAndValidateConfigBackup(text);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    applyConfigBackupObject(res.data);
    if (typeof closeSheetsConfigModal === 'function') closeSheetsConfigModal();
    showToast(`Backup restaurado: ${res.data.catalog.length} máquinas e ${res.data.customBaseSets.length} séries Base!`);
  } catch (err) {
    showToast('Erro ao importar arquivo JSON.');
  } finally {
    if (fileInput) fileInput.value = '';
  }
}
