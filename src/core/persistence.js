// @ts-check
let isRestoringState = false;
/** @type {any} */
let wakeLockSentinel = null;
let isSyncInProgress = false;
let isFlushing = false;
/** @type {ReturnType<typeof setTimeout> | null} */
let deepSyncTimer = null;
/** @type {Record<string, any> | null} */
let pendingDeepSnapshot = null;
/** @type {Record<string, boolean>} */
const inFlightSubmissions = {};
let lastSubmittedHash = '';
let lastSubmittedAt = 0;

const SYNC_BACKOFF_BASE_MS = 5000;
const SYNC_BACKOFF_MAX_MS = 15 * 60 * 1000;

const MACHINE_AXIS_STORAGE_KEY = 'pulselift40_machine_axes_v1';
const VALID_MACHINE_AXIS_KEYS = ['push_h', 'push_v', 'pull_v', 'pull_h', 'arms', 'quad', 'hip', 'calves', 'core'];
const MACHINE_TYPE_STORAGE_KEY = 'pulselift40_machine_types_v1';
const VALID_MACHINE_TYPE_KEYS = ['machine', 'free', 'bodyweight'];

/**
 * @param {any} raw
 * @returns {Record<string, string>}
 */
function sanitizeMachineAxisOverrides(raw) {
  /** @type {Record<string, string>} */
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

/**
 * @param {any} raw
 * @returns {Record<string, string>}
 */
function sanitizeMachineTypeOverrides(raw) {
  /** @type {Record<string, string>} */
  const clean = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  Object.keys(raw).slice(0, 120).forEach(k => {
    const key = String(k || '').trim().toLowerCase().slice(0, 80);
    const val = String(raw[k] || '').trim().toLowerCase();
    if (key && VALID_MACHINE_TYPE_KEYS.includes(val)) {
      clean[key] = val;
    }
  });
  return clean;
}

/** @type {AppState} */
let appState = {
  activeTab: 'hipertrofia',
  activePreset: 'suggested',
  cardioMode: '4x4',
  z2Surface: 'esteira',
  dashboardPeriod: '30d',
  dashboardHipLens: 'evo',
  dashboardCardioLens: 'vo2',
  dashboardZ2SurfaceFilter: 'all',
  dashboardBioLens: 'evo',
  dashboardSelectedMachine: '',
  collapsedBisets: {},
  customBaseSets: JSON.parse(JSON.stringify(DEFAULT_BASE_SETS)),
  sets: [],
  sheetsWebhookUrl: DEFAULT_WEBHOOK_URL,
  sheetsApiToken: '',
  remoteSchemaVersion: SCHEMA_PL40.version,
  lastCloudSyncISO: '',
  userProfile: { ...DEFAULT_USER_PROFILE },
  machineAxisOverrides: {},
  machineTypeOverrides: {},
  liveBleTelemetry: { hiit: null, z2: null },
  bioDirty: false,
  hiitDirty: false,
  updatedAt: Date.now()
};


/** @type {DashboardData} */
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
      lastCloudSyncISO: appState.lastCloudSyncISO || '',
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
    if (parsed && parsed.lastCloudSyncISO && /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.lastCloudSyncISO))) {
      appState.lastCloudSyncISO = String(parsed.lastCloudSyncISO);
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
    dashboardHipLens: appState.dashboardHipLens === 'tech' ? 'tech' : 'evo',
    dashboardCardioLens: appState.dashboardCardioLens === 'z2' ? 'z2' : (appState.dashboardCardioLens === '4x4' ? '4x4' : 'vo2'),
    dashboardBioLens: appState.dashboardBioLens === 'kg' ? 'kg' : (appState.dashboardBioLens === 'pct' ? 'pct' : 'evo'),
    collapsedBisets: appState.collapsedBisets || {},
    customBaseSets: appState.customBaseSets || DEFAULT_BASE_SETS,
    sets: appState.sets || [],
    catalog: MACHINE_CATALOG,
    userProfile: getUserProfile(),
    machineAxisOverrides: sanitizeMachineAxisOverrides(appState.machineAxisOverrides),
    machineTypeOverrides: sanitizeMachineTypeOverrides(appState.machineTypeOverrides),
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

/** @param {IDBDatabase} db */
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

/** @returns {Promise<IDBDatabase | null>} */
function openPulseLiftIDB() {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) return resolve(null);
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = (e) => {
        const target = /** @type {IDBOpenDBRequest} */ (e.target);
        upgradePulseLiftIDB_(target.result);
      };
      req.onsuccess = (e) => {
        const target = /** @type {IDBOpenDBRequest} */ (e.target);
        resolve(target.result);
      };
      req.onerror = (e) => reject(e);
    } catch (err) {
      resolve(null);
    }
  });
}

/** @param {Record<string, any> | null | undefined} record @param {number} [nowMs] @param {number} [retentionDays] */
function isHrSessionExpired(record, nowMs = Date.now(), retentionDays = HR_SESSIONS_RETENTION_DAYS) {
  const startedAt = Number(record && record.startedAt);
  if (!Number.isFinite(startedAt) || startedAt <= 0) return true;
  const maxAgeMs = Math.max(1, Number(retentionDays) || 90) * 86400000;
  return (nowMs - startedAt) > maxAgeMs;
}

/** @param {Record<string, any> | null | undefined} sessionRecord */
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
    const expiredIds = all.filter((/** @type {any} */ rec) => isHrSessionExpired(rec, nowMs, retentionDays)).map((/** @type {any} */ rec) => rec.id);
    if (expiredIds.length === 0) return 0;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_HR_SESSIONS_STORE, 'readwrite');
      const store = tx.objectStore(IDB_HR_SESSIONS_STORE);
      expiredIds.forEach((/** @type {any} */ id) => store.delete(id));
      tx.oncomplete = () => resolve(true);
      tx.onerror = (e) => reject(e);
    });
    return expiredIds.length;
  } catch (e) {
    return 0;
  }
}

/** @param {Record<string, any>} snapshot */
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
  /** @type {Record<string, string>} */
  const forms = {};
  FORM_FIELD_IDS.forEach(id => {
    const el = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
    if (el) forms[id] = el.value;
  });
  return forms;
}

/** @param {Record<string, string> | null | undefined} forms */
function applyFormValues(forms) {
  if (!forms || typeof forms !== 'object') return;
  FORM_FIELD_IDS.forEach(id => {
    if (forms[id] !== undefined && forms[id] !== null && forms[id] !== '') {
      const el = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
      if (el) el.value = forms[id];
    }
  });
}


/** @param {number | null | undefined} [ts] */
function updateAutoSaveBadge(ts) {
  const badge = document.getElementById('autoSaveBadge');
  if (!badge) return;
  const hhmm = formatTimeHHMMSS(ts || Date.now()).slice(0, 5);
  badge.textContent = `Salvo ${hhmm}`;
}

async function findBestSavedSnapshot() {
  /** @type {Array<Record<string, any>>} */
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
    const doneA = (a.sets || []).filter((/** @type {any} */ s) => s.completed).length;
    const doneB = (b.sets || []).filter((/** @type {any} */ s) => s.completed).length;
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

/** @param {Array<Record<string, any>>} queue */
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

/** @param {Array<Record<string, any>>} list */
function saveDeadLetterQueue(list) {
  safeSetStorage(DEAD_LETTER_QUEUE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  if (typeof updateSheetsConnectorIndicator === 'function') updateSheetsConnectorIndicator();
}

/** @param {Record<string, any>} payload */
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

/** @param {SyncHttpError | Record<string, any> | null | undefined} err */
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
    code === 'INVALID_OPERATIONS' ||
    code === 'INVALID_ROWS' ||
    code === 'INVALID_COLUMNS' ||
    code === 'INVALID_ID' ||
    code === 'ROW_NOT_FOUND' ||
    code === 'SCHEMA_V3_REQUIRED' ||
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

/** @param {number} attemptsCount */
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
  /** @type {Array<Record<string, any>>} */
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
        const syncErr = /** @type {SyncHttpError} */ (err);
        const category = classifySyncError(syncErr);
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
            errorCode: (syncErr && syncErr.code) || 'VALIDATION_ERROR',
            errorMessage: (syncErr && syncErr.message) || 'Erro de validação no Apps Script.'
          });
          deadLetteredCount++;
        } else {
          const prevAttempts = Number(item.attempts) || 0;
          const delayMs = computeSyncBackoffMs(prevAttempts);
          remaining.push({
            ...item,
            attempts: prevAttempts + 1,
            lastError: (syncErr && syncErr.message) || 'Falha transitória de rede/servidor.',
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

/** @param {number | string} index */
function retryDeadLetterItem(index) {
  const deadLetters = getDeadLetterQueue();
  const idx = parseInt(String(index), 10);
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

/** @param {number | string} index */
function discardDeadLetterItem(index) {
  const deadLetters = getDeadLetterQueue();
  const idx = parseInt(String(index), 10);
  if (isNaN(idx) || idx < 0 || idx >= deadLetters.length) return;
  deadLetters.splice(idx, 1);
  saveDeadLetterQueue(deadLetters);
  showToast('Registro rejeitado descartado.');
}

function buildConfigBackupPayload() {
  /** @param {any} arr */
  const safeClone = (arr) => Array.isArray(arr) ? JSON.parse(JSON.stringify(arr)) : [];
  return {
    app: 'PulseLift40',
    backupVersion: 3,
    schemaVersion: SCHEMA_PL40.version,
    exportedAt: new Date().toISOString(),
    catalog: [...(MACHINE_CATALOG || DEFAULT_MACHINE_CATALOG)],
    customBaseSets: JSON.parse(JSON.stringify(appState.customBaseSets || DEFAULT_BASE_SETS)),
    userProfile: getUserProfile(),
    machineAxisOverrides: sanitizeMachineAxisOverrides(appState.machineAxisOverrides),
    machineTypeOverrides: sanitizeMachineTypeOverrides(appState.machineTypeOverrides),
    settings: {
      activePreset: appState.activePreset || 'suggested',
      cardioMode: appState.cardioMode || '4x4',
      dashboardPeriod: appState.dashboardPeriod || '30d',
      dashboardHipLens: appState.dashboardHipLens === 'tech' ? 'tech' : 'evo',
      dashboardCardioLens: appState.dashboardCardioLens === 'z2' ? 'z2' : (appState.dashboardCardioLens === '4x4' ? '4x4' : 'vo2'),
      dashboardBioLens: appState.dashboardBioLens === 'kg' ? 'kg' : (appState.dashboardBioLens === 'pct' ? 'pct' : 'evo'),
      sheetsWebhookUrl: appState.sheetsWebhookUrl || ''
    },
    historyV3: {
      hypertrophySessions: safeClone(dashboardData.hypertrophySessions),
      sessions: safeClone(dashboardData.sessions),
      hiitSessions: safeClone(dashboardData.hiitSessions),
      z2Sessions: safeClone(dashboardData.z2Sessions),
      bioHistory: safeClone(dashboardData.bioHistory),
      readinessHistory: safeClone(dashboardData.readinessHistory)
    }
  };
}

/** @param {Record<string, any> | null | undefined} rawHist */
function sanitizeBackupHistoryV3(rawHist) {
  if (!rawHist || typeof rawHist !== 'object') return null;
  /** @param {any} v @param {number} [min] @param {number} [max] */
  const numOrNull = (v, min, max) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    if (min !== undefined && n < min) return null;
    if (max !== undefined && n > max) return null;
    return n;
  };
  /** @param {any} raw */
  const isoOrEmpty = (raw) => {
    const iso = normalizeToISODate(raw);
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : '';
  };

  /** @type {Array<Record<string, any>>} */
  const hypertrophySessions = [];
  if (Array.isArray(rawHist.hypertrophySessions)) {
    rawHist.hypertrophySessions.slice(0, 600).forEach((/** @type {any} */ sess) => {
      if (!sess || typeof sess !== 'object') return;
      const dateISO = isoOrEmpty(sess.dateISO || sess.date);
      if (!dateISO || !Array.isArray(sess.sets)) return;
      /** @type {Array<Record<string, any>>} */
      const sets = [];
      sess.sets.slice(0, 80).forEach((/** @type {any} */ s, /** @type {number} */ idx) => {
        if (!s || typeof s !== 'object') return;
        const machine = String(s.machine || '').trim().slice(0, 80);
        const weight = numOrNull(s.weight, 0, 1000);
        const reps = numOrNull(s.reps, 1, 500);
        if (!machine || weight === null || reps === null) return;
        const rir = numOrNull(s.rir, 0, 10);
        sets.push({
          id: String(s.id || `hip_${dateISO}_${idx}`).slice(0, 80),
          sessionId: String(s.sessionId || sess.sessionId || '').slice(0, 80),
          order: String(s.order || `Série ${idx + 1}`).slice(0, 60),
          machine,
          weight,
          reps: Math.round(reps),
          rir: rir !== null ? rir : null
        });
      });
      if (sets.length > 0) {
        hypertrophySessions.push({
          dateISO,
          date: formatDateBR(dateISO),
          sessionId: String(sess.sessionId || '').slice(0, 80),
          sets
        });
      }
    });
  }

  /** @type {Array<Record<string, any>>} */
  const sessions = [];
  if (Array.isArray(rawHist.sessions)) {
    rawHist.sessions.slice(0, 1000).forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item || typeof item !== 'object') return;
      const dateISO = isoOrEmpty(item.dateISO || item.date);
      const type = String(item.type || '').trim().toLowerCase();
      if (!dateISO || !['forca', 'hiit', 'z2'].includes(type)) return;
      const durationMin = numOrNull(item.durationMin, 1, 360);
      const srpe = numOrNull(item.srpe, 0, 10);
      const load = numOrNull(item.load, 0, 5000) ?? ((durationMin !== null && srpe !== null) ? Math.round(durationMin * srpe) : null);
      sessions.push({
        id: String(item.id || `sess_${dateISO}_${idx}`).slice(0, 80),
        dateISO,
        type,
        durationMin: durationMin !== null ? Math.round(durationMin) : null,
        srpe: srpe !== null ? Math.round(srpe) : null,
        load,
        notes: String(item.notes || '').trim().slice(0, 200)
      });
    });
  }

  /** @type {Array<Record<string, any>>} */
  const hiitSessions = [];
  if (Array.isArray(rawHist.hiitSessions)) {
    rawHist.hiitSessions.slice(0, 600).forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item || typeof item !== 'object') return;
      const dateISO = isoOrEmpty(item.dateISO || item.date);
      const speedTiro = numOrNull(item.speedTiro, 1, 35);
      if (!dateISO || speedTiro === null) return;
      const id = String(item.id || `hiit_${dateISO}_${idx}`).slice(0, 80);
      hiitSessions.push({
        id,
        createdAt: String(item.createdAt || id).slice(0, 80),
        dateISO,
        sessionId: String(item.sessionId || '').slice(0, 80),
        speedTiro,
        speedDesc: numOrNull(item.speedDesc, 0, 30),
        fcMedia: numOrNull(item.fcMedia, 40, 240),
        fcPico: numOrNull(item.fcPico, 40, 240),
        fcFinal: numOrNull(item.fcFinal, 40, 240),
        hrr60: numOrNull(item.hrr60, 0, 240),
        dropBpm: numOrNull(item.dropBpm, 0, 150),
        fonte: String(item.fonte || 'manual').slice(0, 20),
        protocolo: String(item.protocolo || 'ativo').slice(0, 20),
        intervalPeaks: String(item.intervalPeaks || '').slice(0, 60),
        timeAbove85s: numOrNull(item.timeAbove85s, 0, 7200),
        hrSource: String(item.hrSource || 'manual').slice(0, 20),
        notes: String(item.notes || '').trim().slice(0, 200)
      });
    });
  }

  /** @type {Array<Record<string, any>>} */
  const z2Sessions = [];
  if (Array.isArray(rawHist.z2Sessions)) {
    rawHist.z2Sessions.slice(0, 600).forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item || typeof item !== 'object') return;
      const dateISO = isoOrEmpty(item.dateISO || item.date);
      const dist = numOrNull(item.dist, 0.1, 100);
      if (!dateISO || dist === null) return;
      const id = String(item.id || `z2_${dateISO}_${idx}`).slice(0, 80);
      z2Sessions.push({
        id,
        createdAt: String(item.createdAt || id).slice(0, 80),
        dateISO,
        sessionId: String(item.sessionId || '').slice(0, 80),
        dist,
        timeMin: numOrNull(item.timeMin, 1, 600),
        pace: String(item.pace || '').slice(0, 30),
        speed: numOrNull(item.speed, 1, 35),
        fc: numOrNull(item.fc, 40, 240),
        fcFirstHalf: numOrNull(item.fcFirstHalf, 40, 240),
        fcSecondHalf: numOrNull(item.fcSecondHalf, 40, 240),
        driftPct: numOrNull(item.driftPct, -50, 100),
        fcMax: numOrNull(item.fcMax, 40, 240),
        timeInZoneSec: numOrNull(item.timeInZoneSec, 0, 36000),
        hrSource: String(item.hrSource || 'manual').slice(0, 20),
        notes: String(item.notes || '').trim().slice(0, 200)
      });
    });
  }

  /** @type {Array<Record<string, any>>} */
  const bioHistory = [];
  if (Array.isArray(rawHist.bioHistory)) {
    rawHist.bioHistory.slice(0, 1000).forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item || typeof item !== 'object') return;
      const date = isoOrEmpty(item.date || item.dateISO);
      const weight = numOrNull(item.weight, 20, 350);
      if (!date || weight === null) return;
      bioHistory.push({
        id: String(item.id || `bio_${date}_${idx}`).slice(0, 80),
        date,
        weight,
        bmi: numOrNull(item.bmi, 10, 70),
        fat: numOrNull(item.fat, 1, 75),
        muscle: numOrNull(item.muscle, 5, 80),
        rm: numOrNull(item.rm, 500, 6000),
        age: numOrNull(item.age, 10, 110),
        visceral: numOrNull(item.visceral, 1, 40)
      });
    });
  }

  /** @type {Array<Record<string, any>>} */
  const readinessHistory = [];
  if (Array.isArray(rawHist.readinessHistory)) {
    rawHist.readinessHistory.slice(0, 1000).forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item || typeof item !== 'object') return;
      const dateISO = isoOrEmpty(item.dateISO || item.date);
      if (!dateISO) return;
      readinessHistory.push({
        id: String(item.id || `pron_${dateISO}_${idx}`).slice(0, 80),
        dateISO,
        restingHr: numOrNull(item.restingHr, 30, 140),
        rmssd: numOrNull(item.rmssd, 1, 300),
        sleepHours: numOrNull(item.sleepHours, 0, 24),
        sleepQuality: numOrNull(item.sleepQuality, 1, 5),
        soreness: numOrNull(item.soreness, 1, 5),
        energy: numOrNull(item.energy, 1, 5)
      });
    });
  }

  const totalItems = hypertrophySessions.length + sessions.length + hiitSessions.length + z2Sessions.length + bioHistory.length + readinessHistory.length;
  if (totalItems === 0) return null;
  return { hypertrophySessions, sessions, hiitSessions, z2Sessions, bioHistory, readinessHistory };
}

/** @param {string} rawText */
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
  /** @type {Array<string>} */
  const cleanCatalog = [];
  if (Array.isArray(parsed.catalog)) {
    parsed.catalog.slice(0, 80).forEach((/** @type {any} */ item) => {
      const name = String(item || '').trim().slice(0, 80);
      const key = name.toLowerCase();
      if (name && !seenMachines.has(key)) {
        seenMachines.add(key);
        cleanCatalog.push(name);
      }
    });
  }

  /** @type {Array<WorkoutSet>} */
  const cleanBaseSets = [];
  if (Array.isArray(parsed.customBaseSets)) {
    parsed.customBaseSets.slice(0, 60).forEach((/** @type {any} */ s, /** @type {number} */ idx) => {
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
  const cleanTypeOverrides = sanitizeMachineTypeOverrides(parsed.machineTypeOverrides);
  const cleanHistoryV3 = sanitizeBackupHistoryV3(parsed.historyV3);

  if (cleanCatalog.length === 0 && cleanBaseSets.length === 0 && !rawProfile && Object.keys(cleanAxisOverrides).length === 0 && Object.keys(cleanTypeOverrides).length === 0 && !cleanHistoryV3) {
    return { ok: false, error: 'Backup vazio: nenhum exercício, treino Base ou histórico v3 encontrado.' };
  }

  const rawSettings = (parsed.settings && typeof parsed.settings === 'object') ? parsed.settings : {};
  const validPresets = ['base', 'last', 'suggested'];
  const validCardio = ['4x4', 'z2'];
  const validPeriods = ['30d', '6m', '12m'];
  const validHipLenses = ['evo', 'tech'];
  const validCardioLenses = ['vo2', '4x4', 'z2'];
  const validBioLenses = ['evo', 'pct', 'kg'];
  const rawUrl = String(rawSettings.sheetsWebhookUrl || '').trim();
  const safeUrl = rawUrl.startsWith('https://') ? rawUrl : '';

  return {
    ok: true,
    data: {
      backupVersion: Number(parsed.backupVersion) || 2,
      catalog: cleanCatalog,
      customBaseSets: cleanBaseSets,
      userProfile: rawProfile,
      machineAxisOverrides: cleanAxisOverrides,
      machineTypeOverrides: cleanTypeOverrides,
      historyV3: cleanHistoryV3,
      settings: {
        activePreset: validPresets.includes(rawSettings.activePreset) ? rawSettings.activePreset : null,
        cardioMode: validCardio.includes(rawSettings.cardioMode) ? rawSettings.cardioMode : null,
        dashboardPeriod: validPeriods.includes(rawSettings.dashboardPeriod) ? rawSettings.dashboardPeriod : null,
        dashboardHipLens: validHipLenses.includes(rawSettings.dashboardHipLens) ? rawSettings.dashboardHipLens : null,
        dashboardCardioLens: validCardioLenses.includes(rawSettings.dashboardCardioLens) ? rawSettings.dashboardCardioLens : null,
        dashboardBioLens: validBioLenses.includes(rawSettings.dashboardBioLens) ? rawSettings.dashboardBioLens : null,
        sheetsWebhookUrl: safeUrl
      }
    }
  };
}

/** @param {Record<string, any> | null | undefined} data */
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
  if (data.machineTypeOverrides && typeof data.machineTypeOverrides === 'object') {
    appState.machineTypeOverrides = sanitizeMachineTypeOverrides(data.machineTypeOverrides);
    safeSetStorage(MACHINE_TYPE_STORAGE_KEY, JSON.stringify(appState.machineTypeOverrides));
  }
  if (data.historyV3 && typeof data.historyV3 === 'object') {
    const h = data.historyV3;
    if (Array.isArray(h.hypertrophySessions) && h.hypertrophySessions.length > 0) {
      dashboardData.hypertrophySessions = mergeByKey(dashboardData.hypertrophySessions || [], h.hypertrophySessions, 'dateISO');
      const latestHyp = dashboardData.hypertrophySessions[dashboardData.hypertrophySessions.length - 1];
      if (latestHyp && Array.isArray(latestHyp.sets) && latestHyp.sets.length > 0 && typeof applyNewLastWorkoutData === 'function') {
        applyNewLastWorkoutData(latestHyp.date || formatDateBR(latestHyp.dateISO), latestHyp.sets, 'Backup v3', false);
      }
    }
    if (Array.isArray(h.sessions) && h.sessions.length > 0) {
      dashboardData.sessions = mergeByKey(dashboardData.sessions || [], h.sessions, 'dateISO');
    }
    if (Array.isArray(h.hiitSessions) && h.hiitSessions.length > 0) {
      dashboardData.hiitSessions = mergeByKey(dashboardData.hiitSessions || [], h.hiitSessions, 'dateISO');
    }
    if (Array.isArray(h.z2Sessions) && h.z2Sessions.length > 0) {
      dashboardData.z2Sessions = mergeByKey(dashboardData.z2Sessions || [], h.z2Sessions, 'dateISO');
    }
    if (Array.isArray(h.bioHistory) && h.bioHistory.length > 0) {
      dashboardData.bioHistory = mergeByKey(dashboardData.bioHistory || [], h.bioHistory, 'date');
    }
    if (Array.isArray(h.readinessHistory) && h.readinessHistory.length > 0) {
      dashboardData.readinessHistory = mergeByKey(dashboardData.readinessHistory || [], h.readinessHistory, 'dateISO');
    }
    saveCloudHistoryCache();
  }
  if (data.settings) {
    if (data.settings.sheetsWebhookUrl) {
      appState.sheetsWebhookUrl = data.settings.sheetsWebhookUrl;
      safeSetStorage(SHEETS_WEBHOOK_STORAGE_KEY, data.settings.sheetsWebhookUrl);
      const webhookInput = /** @type {HTMLInputElement | null} */ (document.getElementById('sheetsWebhookInput'));
      if (webhookInput) webhookInput.value = data.settings.sheetsWebhookUrl;
    }
    if (data.settings.cardioMode && typeof switchCardioMode === 'function') {
      switchCardioMode(data.settings.cardioMode, false);
    }
    if (data.settings.dashboardHipLens) {
      appState.dashboardHipLens = data.settings.dashboardHipLens;
    }
    if (data.settings.dashboardCardioLens) {
      appState.dashboardCardioLens = data.settings.dashboardCardioLens;
    }
    if (data.settings.dashboardBioLens) {
      appState.dashboardBioLens = data.settings.dashboardBioLens;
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
  if (typeof updateMotorReadinessUI === 'function') updateMotorReadinessUI();
  if (typeof renderDashboard === 'function') renderDashboard();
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

/** @param {HTMLInputElement | null} fileInput */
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
    if (!res.ok || !res.data) {
      showToast(res.error || 'Backup inválido.');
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
