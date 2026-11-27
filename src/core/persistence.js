let isRestoringState = false;
let wakeLockSentinel = null;
let isSyncInProgress = false;
let deepSyncTimer = null;
let pendingDeepSnapshot = null;
const inFlightSubmissions = {};
let lastSubmittedHash = '';
let lastSubmittedAt = 0;

let appState = {
  activeTab: 'hipertrofia',
  activePreset: 'suggested',
  cardioMode: '4x4',
  dashboardPeriod: '30d',
  collapsedBisets: {},
  customBaseSets: JSON.parse(JSON.stringify(DEFAULT_BASE_SETS)),
  sets: [],
  sheetsWebhookUrl: DEFAULT_WEBHOOK_URL,
  sheetsApiToken: '',
  bioDirty: false,
  hiitDirty: false,
  updatedAt: Date.now()
};


let dashboardData = {
  hypertrophySessions: [],
  hiitSessions: [],
  z2Sessions: [],
  bioHistory: []
};


function saveCloudHistoryCache() {
  try {
    const payload = {
      updatedAt: Date.now(),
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
    if (parsed && parsed.dashboardData) {
      dashboardData.hypertrophySessions = mergeByKey([], parsed.dashboardData.hypertrophySessions, 'dateISO');
      dashboardData.hiitSessions = mergeByKey([], parsed.dashboardData.hiitSessions, 'dateISO');
      dashboardData.z2Sessions = mergeByKey([], parsed.dashboardData.z2Sessions, 'dateISO');
      dashboardData.bioHistory = mergeByKey([], parsed.dashboardData.bioHistory, 'date');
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

  try {
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      const encoded = encodeSnapshotToHash(snapshotToPersist);
      if (encoded) {
        window.history.replaceState(null, '', '#pl40=' + encoded);
      }
    }
  } catch (e) {}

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
    bioDirty: Boolean(appState.bioDirty),
    hiitDirty: Boolean(appState.hiitDirty),
    forms: collectFormValues()
  };

  const serialized = JSON.stringify(fullSnapshot);

  // Camada Rápida (0 ms): localStorage + window.name
  safeSetStorage(SNAPSHOT_STORAGE_KEY, serialized);

  try {
    window.name = 'PL40_V5:' + serialized;
  } catch (e) {}

  updateAutoSaveBadge(now);

  // Camada Profunda (Debounced 350 ms para evitar throttling no Safari iOS)
  pendingDeepSnapshot = fullSnapshot;
  if (immediateDeep) {
    flushDeepSync();
  } else {
    if (deepSyncTimer) clearTimeout(deepSyncTimer);
    deepSyncTimer = setTimeout(flushDeepSync, DEEP_SYNC_DEBOUNCE_MS);
  }
}


function encodeSnapshotToHash(snapshot) {
  try {
    const json = JSON.stringify(snapshot);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  } catch (e) {
    return '';
  }
}

function decodeSnapshotFromHash(b64) {
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

function saveToIndexedDB(snapshot) {
  try {
    if (!window.indexedDB) return;
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = (e) => {
      const db = e.target.result;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(snapshot, 'latest');
    };
    req.onerror = () => {};
  } catch (e) {}
}

function loadFromIndexedDB() {
  return new Promise((resolve) => {
    try {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = (e) => {
        try {
          const db = e.target.result;
          const tx = db.transaction(IDB_STORE, 'readonly');
          const getReq = tx.objectStore(IDB_STORE).get('latest');
          getReq.onsuccess = () => resolve(getReq.result || null);
          getReq.onerror = () => resolve(null);
        } catch (err) {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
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
    if (window.location.hash && window.location.hash.startsWith('#pl40=')) {
      const fromHash = decodeSnapshotFromHash(window.location.hash.slice(6));
      if (fromHash && Array.isArray(fromHash.sets) && fromHash.sets.length > 0) {
        candidates.push(fromHash);
      }
    }
  } catch (e) {}

  try {
    if (window.name && window.name.startsWith('PL40_V5:')) {
      const fromWin = JSON.parse(window.name.slice(8));
      if (fromWin && Array.isArray(fromWin.sets) && fromWin.sets.length > 0) {
        candidates.push(fromWin);
      }
    }
  } catch (e) {}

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
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function savePendingSyncQueue(queue) {
  safeSetStorage(PENDING_QUEUE_KEY, JSON.stringify(queue));
  updateSheetsConnectorIndicator();
}

async function flushPendingSyncQueue(silent = false) {
  const queue = getPendingSyncQueue();
  if (queue.length === 0) return;
  if (!appState.sheetsWebhookUrl || !appState.sheetsWebhookUrl.startsWith('https://')) return;

  const remaining = [];
  let sentCount = 0;
  for (const item of queue) {
    try {
      await postToSheetsWebhook(item);
      sentCount++;
    } catch (err) {
      remaining.push(item);
    }
  }
  savePendingSyncQueue(remaining);
  if (!silent) {
    if (remaining.length === 0 && sentCount > 0) {
      showToast('Todos os registros pendentes foram sincronizados com a planilha!');
    } else if (remaining.length > 0) {
      showToast(`${remaining.length} envio(s) ainda aguardam conexão válida com o Apps Script.`);
    }
  }
}
