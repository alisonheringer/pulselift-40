// @ts-check
/** @param {string} dateFullStr @param {Array<Record<string, any>>} setsArray */
function upsertHypertrophySessionInHistory(dateFullStr, setsArray) {
  const dateISO = brDateToISO(dateFullStr);
  if (!dateISO || !Array.isArray(setsArray) || setsArray.length === 0) return;

  let tonnage = 0;
  let reps = 0;
  let peak1RM = 0;
  let sum1RM = 0;

  setsArray.forEach(s => {
    const w = Math.max(0, Number(s.weight) || 0);
    const r = Number(s.reps) || 0;
    const effW = typeof resolveEffectiveExerciseLoad === 'function' ? resolveEffectiveExerciseLoad(s.machine, w) : w;
    const rm = typeof estimateExercise1RM === 'function' ? estimateExercise1RM(s.machine, w, r, s.rir) : estimate1RM(w, r, s.rir);
    tonnage += Math.round(effW * r);
    reps += r;
    if (rm > peak1RM) peak1RM = rm;
    sum1RM += rm;
  });

  const avg1RM = Number((sum1RM / setsArray.length).toFixed(1));
  peak1RM = Number(peak1RM.toFixed(1));

  const existingIdx = dashboardData.hypertrophySessions.findIndex(x => x.dateISO === dateISO);
  const sessionObj = {
    dateISO,
    tonnage,
    reps,
    setsCount: setsArray.length,
    peak1RM,
    avg1RM,
    sets: JSON.parse(JSON.stringify(setsArray))
  };

  if (existingIdx >= 0) {
    dashboardData.hypertrophySessions[existingIdx] = sessionObj;
  } else {
    dashboardData.hypertrophySessions.push(sessionObj);
  }
  dashboardData.hypertrophySessions.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
}

/** @param {string} dateFullStr @param {Array<Record<string, any>>} setsArray @param {string} [sourceLabel] @param {boolean} [notify] */
function applyNewLastWorkoutData(dateFullStr, setsArray, sourceLabel = 'Planilha', notify = false) {
  if (!Array.isArray(setsArray) || setsArray.length === 0) return;

  const shortParts = String(dateFullStr || '').split('/');
  const shortDate = shortParts.length >= 2 ? `${shortParts[0]}/${shortParts[1]}` : String(dateFullStr || 'Recente');

  LAST_WORKOUT_DATE_FULL = dateFullStr;
  LAST_WORKOUT_DATE_SHORT = shortDate;

  LAST_WORKOUT_SETS = setsArray.map((s, idx) => {
    if (s.machine && !MACHINE_CATALOG.includes(s.machine)) {
      MACHINE_CATALOG.push(s.machine);
    }
    const parsedSetNum = s.biset || parseSetNumberFromOrderText(s.order) || Math.ceil((idx + 1) / 2);
    const parsedRir = (s.rir !== null && s.rir !== undefined && s.rir !== '' && Number.isFinite(Number(s.rir)))
      ? Number(s.rir)
      : null;
    return {
      id: s.id || '',
      serie: idx + 1,
      biset: parsedSetNum,
      axis: s.axis || (idx % 2 === 0 ? 'Superior' : 'Inferior'),
      machine: s.machine,
      weight: parseInt(s.weight, 10) || 0,
      reps: parseInt(s.reps, 10) || 0,
      rir: parsedRir,
      badge: ''
    };
  });

  upsertHypertrophySessionInHistory(dateFullStr, LAST_WORKOUT_SETS);
  SUGGESTED_WORKOUT_SETS = computeSuggestedSetsFromLast(LAST_WORKOUT_SETS);
  saveCloudHistoryCache();
  saveCatalog();
  renderCatalogList();
  updatePresetHeaderCards();

  if (!hasOngoingWorkoutProgress() && (appState.activePreset === 'last' || appState.activePreset === 'suggested')) {
    applySessionPresetData(appState.activePreset, false);
  } else {
    /** @type {Record<string, number>} */
    const machineCounter = {};
    appState.sets.forEach(s => {
      const mKey = String(s.machine || '').toLowerCase();
      const occ = machineCounter[mKey] || 0;
      machineCounter[mKey] = occ + 1;
      const ref = getMachineHistoricalRef(s.machine, occ);
      s.lastW = ref.lastW;
      s.lastR = ref.lastR;
    });
    renderBisets();
    updateSummaryMetrics();
    syncState();
  }

  renderDashboard();

  if (notify) {
    showToast(`Sincronizado (${sourceLabel}): ${dashboardData.hypertrophySessions.length} dias de treino e ${dashboardData.bioHistory.length} leituras!`);
  }
}

let lastSyncErrorCode = '';

/** @param {string} defaultUrl @param {string} savedUrl @param {string} lastCiUrl */
function resolveInitialWebhookUrl(defaultUrl, savedUrl, lastCiUrl) {
  const cleanDefault = String(defaultUrl || '').trim();
  const cleanSaved = String(savedUrl || '').trim();
  const cleanLastCi = String(lastCiUrl || '').trim();

  if (cleanDefault && cleanDefault.startsWith('https://')) {
    if (!cleanSaved || cleanDefault !== cleanLastCi) {
      return { url: cleanDefault, source: 'auto', shouldPersistCiMarker: true };
    }
    return {
      url: cleanSaved,
      source: cleanSaved === cleanDefault ? 'auto' : 'custom',
      shouldPersistCiMarker: false
    };
  }
  return { url: cleanSaved, source: cleanSaved ? 'custom' : 'none', shouldPersistCiMarker: false };
}

/** @param {string} sourceName @param {string} [errorMsg] */
function updateRecurringSyncStatusUI(sourceName, errorMsg = '') {
  const txtEl = document.getElementById('dashSyncStatusText');
  const dotEl = document.getElementById('dashSyncPulseDot');
  if (txtEl) {
    const nowHm = formatTimeHHMMSS(Date.now()).slice(0, 5);
    if (errorMsg) {
      txtEl.textContent = `${errorMsg} • ${sourceName}`;
    } else {
      txtEl.textContent = `Sync ${nowHm} (${sourceName})`;
    }
  }
  if (dotEl) {
    dotEl.className = errorMsg
      ? 'w-1.5 h-1.5 bg-iosAmber status-dot-warn shrink-0'
      : 'w-1.5 h-1.5 rounded-full bg-iosEmerald shrink-0';
    if (typeof dotEl.setAttribute === 'function') dotEl.setAttribute('data-status-state', errorMsg ? 'warn' : 'ok');
  }
}

function applyBioAutoFill(force = false) {
  const list = dashboardData.bioHistory || [];
  if (list.length === 0) return;
  const lastBio = list[list.length - 1];

  /** @param {string} id @param {string} txt */
  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  /** @param {string} id @param {any} val */
  const setHint = (id, val) => {
    const el = getInputEl(id);
    if (el && val !== null && val !== undefined && !Number.isNaN(Number(val))) {
      el.placeholder = `Últ: ${String(val).replace('.', ',')}`;
      if (el.dataset) el.dataset.lastValue = String(val);
    }
  };
  if (lastBio.weight != null) {
    setTxt('bioRefWeight', `Últ: ${Number(lastBio.weight).toFixed(1).replace('.', ',')} kg`);
    setHint('bioWeight', Number(lastBio.weight).toFixed(1));
  }
  if (lastBio.bmi != null) setHint('bioBmi', Number(lastBio.bmi).toFixed(1));
  if (lastBio.fat != null) {
    setTxt('bioRefFat', `Últ: ${Number(lastBio.fat).toFixed(1).replace('.', ',')}%`);
    setHint('bioFat', Number(lastBio.fat).toFixed(1));
  }
  if (lastBio.muscle != null) {
    setTxt('bioRefMuscle', `Últ: ${Number(lastBio.muscle).toFixed(1).replace('.', ',')}%`);
    setHint('bioMuscle', Number(lastBio.muscle).toFixed(1));
  }
  if (lastBio.rm != null) {
    setTxt('bioRefRm', `Últ: ${lastBio.rm} kcal`);
    setHint('bioRm', Math.round(Number(lastBio.rm)));
  }
  if (lastBio.age != null) {
    setTxt('bioRefAge', `Últ: ${lastBio.age} anos`);
    setHint('bioAge', Math.round(Number(lastBio.age)));
  }
  if (lastBio.visceral != null) {
    setTxt('bioRefVisceral', `Estável: Nível ${lastBio.visceral}`);
    setHint('bioVisceral', Math.round(Number(lastBio.visceral)));
  }

  const badge = document.getElementById('bioAutoFillBadge');
  if (force || !appState.bioDirty) {
    if (badge) {
      const parts = String(lastBio.date || '').split('-');
      const shortDt = parts.length === 3 ? `${parts[2]}/${parts[1]}` : 'Última';
      badge.textContent = `Repetir ${shortDt}`;
      badge.classList.remove('hidden');
    }
    updateBioAnalysis();
  }
}

function applyHiitAutoSuggestion(force = false) {
  const list = dashboardData.hiitSessions || [];
  const z2List = dashboardData.z2Sessions || [];

  if (z2List.length > 0) {
    const lastZ2 = z2List[z2List.length - 1];
    /** @param {string} id @param {any} val */
    const setZ2Hint = (id, val) => {
      const el = getInputEl(id);
      if (el && val !== null && val !== undefined && val !== '' && !Number.isNaN(Number(val))) {
        el.placeholder = `Últ: ${String(val).replace('.', ',')}`;
        if (el.dataset) el.dataset.lastValue = String(val);
      }
    };
    if (lastZ2.dist != null) setZ2Hint('z2Dist', Number(lastZ2.dist).toFixed(1));
    if (lastZ2.speed != null) setZ2Hint('z2Speed', Number(lastZ2.speed).toFixed(1));
    if (lastZ2.fc != null) setZ2Hint('z2Fc', Math.round(Number(lastZ2.fc)));
    if (lastZ2.fcMax != null) setZ2Hint('z2FcMax', Math.round(Number(lastZ2.fcMax)));
  }

  if (list.length === 0) return;
  const lastHiit = list[list.length - 1];
  const badge = document.getElementById('hiitAutoSuggestBadge');

  if (force || !appState.hiitDirty) {
    const profile = typeof getUserProfile === 'function' ? getUserProfile() : null;
    const evalLast = typeof evaluateHiitSession === 'function'
      ? evaluateHiitSession(lastHiit, profile)
      : null;
    const baseSpeed = Number(lastHiit.speedTiro) || 0;
    const canProgress = Boolean(evalLast && evalLast.canProgress);
    const targetSpeed = (evalLast && evalLast.suggestedNextSpeed) ? evalLast.suggestedNextSpeed : baseSpeed;

    /** @param {string} id @param {any} val @param {string} [prefix] */
    const setHint = (id, val, prefix = 'Últ') => {
      const el = getInputEl(id);
      if (el && val !== null && val !== undefined && !Number.isNaN(Number(val)) && Number(val) > 0) {
        el.placeholder = `${prefix}: ${String(val).replace('.', ',')}`;
        if (el.dataset) el.dataset.lastValue = String(val);
      }
    };
    if (targetSpeed > 0) setHint('hiitSpeedTiro', targetSpeed.toFixed(1), canProgress ? 'Sug' : 'Últ');
    if (lastHiit.speedDesc != null) setHint('hiitSpeedDesc', Number(lastHiit.speedDesc).toFixed(1));
    if (lastHiit.fcMedia != null) setHint('hiitFcMedia', Math.round(Number(lastHiit.fcMedia)));
    if (lastHiit.fcFinal != null) setHint('hiitFcFinal', Math.round(Number(lastHiit.fcFinal)));
    if (lastHiit.hrr60 != null) setHint('hiitHrr60', Math.round(Number(lastHiit.hrr60)));

    if (badge && baseSpeed > 0) {
      if (canProgress) {
        badge.textContent = `Sug: ${targetSpeed.toFixed(1).replace('.', ',')}`;
        badge.className = 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-iosEmerald/20 hover:bg-iosEmerald/30 text-iosEmerald border border-iosEmerald/40 shrink-0 transition-ui active:scale-[0.97]';
      } else {
        badge.textContent = `Últ: ${baseSpeed.toFixed(1).replace('.', ',')}`;
        badge.className = 'text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-iosAmber/20 hover:bg-iosAmber/30 text-iosAmber border border-iosAmber/40 shrink-0 transition-ui active:scale-[0.97]';
      }
    }
    updateHiitAnalysis();
  }
}

/** @param {Record<string, any>} payload */
async function postToSheetsWebhook(payload) {
  const url = (appState.sheetsWebhookUrl || '').trim();
  if (!url.startsWith('https://')) {
    /** @type {SyncHttpError} */
    const err = new Error('URL do Apps Script não configurada.');
    err.code = 'NO_WEBHOOK';
    throw err;
  }

  const wireBody = { ...payload };
  if (appState.sheetsApiToken) {
    wireBody.token = appState.sheetsApiToken;
  }

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(wireBody)
    });
  } catch (netErr) {
    /** @type {SyncHttpError} */
    const err = new Error('Falha de rede ao enviar para o Google Sheets.');
    err.isNetworkError = true;
    throw err;
  }

  const text = await res.text();
  /** @type {Record<string, any> | null} */
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (e) {}

  if (!res.ok) {
    /** @type {SyncHttpError} */
    const err = new Error((parsed && parsed.message) || `Erro HTTP ${res.status} no Apps Script.`);
    err.httpStatus = res.status;
    err.isServerError = res.status >= 500;
    err.code = (parsed && parsed.code) || `HTTP_${res.status}`;
    throw err;
  }

  if (!parsed || parsed.status !== 'ok') {
    /** @type {SyncHttpError} */
    const err = new Error((parsed && parsed.message) || 'Resposta inválida do Apps Script.');
    err.httpStatus = res.status;
    err.code = (parsed && parsed.code) || 'INVALID_RESPONSE';
    err.isServerError = err.code === 'INTERNAL_ERROR';
    throw err;
  }

  return parsed;
}

function computeIncrementalSinceISO(lookbackDays = 7) {
  const remoteVer = String(appState.remoteSchemaVersion || '');
  if (!remoteVer.startsWith('3.')) return '';
  const hasCachedHistory = (dashboardData.hypertrophySessions && dashboardData.hypertrophySessions.length > 0)
    || (dashboardData.bioHistory && dashboardData.bioHistory.length > 0)
    || (dashboardData.hiitSessions && dashboardData.hiitSessions.length > 0)
    || (dashboardData.z2Sessions && dashboardData.z2Sessions.length > 0);
  if (!hasCachedHistory) return '';

  /** @type {Array<string>} */
  const candidates = [];
  if (appState.lastCloudSyncISO && /^\d{4}-\d{2}-\d{2}$/.test(appState.lastCloudSyncISO)) {
    candidates.push(appState.lastCloudSyncISO);
  }
  /** @param {Array<Record<string, any>> | null | undefined} arr @param {string} field */
  const collectMax = (arr, field) => {
    if (!Array.isArray(arr) || arr.length === 0) return;
    const last = arr[arr.length - 1];
    const iso = last && last[field] ? normalizeToISODate(last[field]) : '';
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) candidates.push(iso);
  };
  collectMax(dashboardData.hypertrophySessions, 'dateISO');
  collectMax(dashboardData.sessions, 'dateISO');
  collectMax(dashboardData.hiitSessions, 'dateISO');
  collectMax(dashboardData.z2Sessions, 'dateISO');
  collectMax(dashboardData.bioHistory, 'date');
  collectMax(dashboardData.readinessHistory, 'dateISO');
  if (candidates.length === 0) return '';

  candidates.sort();
  const latestISO = candidates[candidates.length - 1];
  const parts = latestISO.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  dt.setUTCDate(dt.getUTCDate() - Math.max(1, lookbackDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** @param {Record<string, any> | null | undefined} data */
function applyCloudSyncPayload(data) {
  if (!data || typeof data !== 'object') {
    return { schemaVersion: appState.remoteSchemaVersion || SCHEMA_PL40.version, isV3: true, incremental: false };
  }
  const detectedSchema = String(data.schemaVersion || (SCHEMA_PL40.legacyV2 ? SCHEMA_PL40.legacyV2.version : '2.1.0')).trim();
  const isV3 = detectedSchema.startsWith('3.');
  const isIncremental = Boolean(data.incremental);
  appState.remoteSchemaVersion = detectedSchema;

  if (Array.isArray(data.allHypertrophy)) {
    if (!isIncremental) {
      dashboardData.hypertrophySessions = [];
    }
    data.allHypertrophy.forEach((/** @type {any} */ sess) => {
      const dateStr = sess && (sess.date || (sess.dateISO ? formatDateBR(sess.dateISO) : ''));
      if (dateStr && Array.isArray(sess.sets)) {
        upsertHypertrophySessionInHistory(dateStr, sess.sets);
      }
    });
  }
  if (Array.isArray(data.allSessions)) {
    const normalizedSessions = data.allSessions.map((/** @type {any} */ item, /** @type {number} */ idx) => ({
      ...item,
      id: item.id || `sess_${idx}`,
      dateISO: normalizeToISODate(item.dateISO || item.date)
    }));
    const baseSessions = isIncremental ? (dashboardData.sessions || []) : [];
    dashboardData.sessions = mergeByKey(baseSessions, normalizedSessions, 'dateISO');
  } else if (!isV3 && !Array.isArray(dashboardData.sessions)) {
    dashboardData.sessions = [];
  }
  if (Array.isArray(data.allHiit)) {
    const normalizedHiit = data.allHiit.map((/** @type {any} */ item, /** @type {number} */ idx) => ({
      ...item,
      createdAt: item.createdAt || (item.id ? String(item.id) : (item.rowIndex ? `row_${item.rowIndex}` : `idx_${idx}`))
    }));
    const baseHiit = isIncremental ? (dashboardData.hiitSessions || []) : [];
    dashboardData.hiitSessions = mergeByKey(baseHiit, normalizedHiit, 'dateISO');
  }
  if (Array.isArray(data.allZ2)) {
    const normalizedZ2 = data.allZ2.map((/** @type {any} */ item, /** @type {number} */ idx) => ({
      ...item,
      createdAt: item.createdAt || (item.id ? String(item.id) : (item.rowIndex ? `row_${item.rowIndex}` : `idx_${idx}`))
    }));
    const baseZ2 = isIncremental ? (dashboardData.z2Sessions || []) : [];
    dashboardData.z2Sessions = mergeByKey(baseZ2, normalizedZ2, 'dateISO');
  }
  if (Array.isArray(data.allBio)) {
    const baseBio = isIncremental ? (dashboardData.bioHistory || []) : [];
    dashboardData.bioHistory = mergeByKey(baseBio, data.allBio, 'date');
  }
  if (Array.isArray(data.allReadiness)) {
    const normalizedReadiness = data.allReadiness.map((/** @type {any} */ item, /** @type {number} */ idx) => ({
      ...item,
      id: item.id || `pron_${idx}`,
      dateISO: normalizeToISODate(item.dateISO || item.date)
    }));
    const baseReadiness = isIncremental ? (dashboardData.readinessHistory || []) : [];
    dashboardData.readinessHistory = mergeByKey(baseReadiness, normalizedReadiness, 'dateISO');
  }
  if (data.lastDate && Array.isArray(data.lastSets) && data.lastSets.length > 0) {
    applyNewLastWorkoutData(data.lastDate, data.lastSets, isV3 ? 'Apps Script v3' : 'Apps Script v2', false);
  }
  if (data.userPrefs && typeof applyCloudPreferencesIfNewer === 'function') {
    applyCloudPreferencesIfNewer(data.userPrefs);
  }
  appState.lastCloudSyncISO = (typeof getLocalISODate === 'function') ? getLocalISODate() : '';
  return { schemaVersion: detectedSchema, isV3, incremental: isIncremental };
}

async function syncFromGoogleSheets(manualNotify = false) {
  if (isSyncInProgress) return;
  isSyncInProgress = true;

  const iconEl = document.getElementById('syncFromSheetsIcon');
  if (iconEl) iconEl.classList.add('animate-spin');

  let updatedFromCloud = false;
  let syncSource = 'Cache Local';
  let syncErrorCode = '';
  let syncErrorMessage = '';

  // Canal único: Webhook Apps Script via POST (token no corpo text/plain, sem preflight CORS)
  const activeWebhookUrl = (appState.sheetsWebhookUrl || '').trim();
  if (activeWebhookUrl && activeWebhookUrl.startsWith('https://')) {
    try {
      /** @type {Record<string, any>} */
      const reqBody = { action: 'sync' };
      if (appState.sheetsApiToken) {
        reqBody.token = appState.sheetsApiToken;
      }
      if (!manualNotify) {
        const sinceISO = computeIncrementalSinceISO(7);
        if (sinceISO) reqBody.since = sinceISO;
      }
      const res = await fetch(activeWebhookUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(reqBody)
      });
      if (res.ok) {
        const text = await res.text();
        if (text && text.trim().startsWith('{')) {
          const data = JSON.parse(text);
          if (data.status === 'error') {
            syncErrorCode = data.code || 'APP_ERROR';
            syncErrorMessage = syncErrorCode === 'UNAUTHORIZED'
              ? (appState.sheetsApiToken ? 'API_TOKEN inválido no Apps Script.' : 'Informe seu API_TOKEN no ícone da nuvem.')
              : (data.message || 'Erro no Apps Script.');
          } else {
            const syncRes = applyCloudSyncPayload(data);
            updatedFromCloud = true;
            syncSource = syncRes.isV3
              ? (syncRes.incremental ? 'Apps Script v3 (inc)' : 'Apps Script v3')
              : 'Apps Script v2';
          }
        } else {
          syncErrorCode = 'NON_JSON_RESPONSE';
          syncErrorMessage = 'Apps Script retornou HTML em vez de JSON (verifique URL /exec e acesso Qualquer pessoa).';
        }
      } else {
        syncErrorCode = `HTTP_${res.status}`;
        syncErrorMessage = `Erro HTTP ${res.status} ao consultar Apps Script.`;
      }
    } catch (webhookErr) {
      syncErrorCode = 'NETWORK_ERROR';
      syncErrorMessage = 'Falha de rede/CORS ao conectar no Apps Script.';
    }
  }

  lastSyncErrorCode = updatedFromCloud ? '' : syncErrorCode;
  applyBioAutoFill(false);
  applyHiitAutoSuggestion(false);
  if (typeof updateMotorReadinessUI === 'function') updateMotorReadinessUI();
  saveCloudHistoryCache();
  renderDashboard();
  updateRecurringSyncStatusUI(syncSource, updatedFromCloud ? '' : syncErrorMessage);
  updateSheetsConnectorIndicator();

  if (iconEl) iconEl.classList.remove('animate-spin');
  isSyncInProgress = false;

  if (manualNotify) {
    if (updatedFromCloud) {
      showToast(`Sincronizado (${syncSource}): ${dashboardData.hypertrophySessions.length} dia(s) de treino e ${dashboardData.bioHistory.length} leituras!`);
    } else if (syncErrorMessage) {
      showToast(syncErrorMessage);
    } else if (!appState.sheetsWebhookUrl) {
      showToast('Configure a URL do Apps Script no ícone de nuvem para sincronizar.');
    } else {
      showToast(`Sincronização concluída (${syncSource}).`);
    }
  } else if (!updatedFromCloud && syncErrorCode === 'UNAUTHORIZED') {
    showToast(syncErrorMessage || 'Informe seu API_TOKEN no ícone da nuvem.');
  }
}

/**
 * @param {string} target
 * @param {boolean} [bypassPartialCheck]
 * @param {Record<string, any> | null} [sessionMetaInput]
 */
async function submitToSheets(target, bypassPartialCheck = false, sessionMetaInput = null) {
  if (inFlightSubmissions[target]) return;

  const sessionMeta = sanitizeSessionMeta(sessionMetaInput);
  const payload = buildPayloadForTarget(target, { sessionMeta });
  if (payload.error) {
    showToast(payload.error);
    return;
  }

  // Confirmação de treino parcial na aba Hipertrofia (quando chamado diretamente sem modal)
  if (target === 'hipertrofia' && !bypassPartialCheck) {
    const { doneSetsCount, totalSetsCount } = getCompletedSetsCount();
    const completedSeriesCount = appState.sets.filter(s => s.completed).length;
    const totalSeriesCount = appState.sets.length;
    if (doneSetsCount > 0 && doneSetsCount < totalSetsCount) {
      openSessionProtectModal(
        'Enviar Treino Parcial?',
        `Você marcou ${doneSetsCount} de ${totalSetsCount} Sets (${completedSeriesCount} de ${totalSeriesCount} séries). Deseja enviar apenas os ${doneSetsCount} Sets concluídos para o Google Sheets agora?`,
        () => submitToSheets('hipertrofia', true, sessionMeta),
        {
          cancelLabel: 'Voltar e Marcar',
          confirmLabel: `Enviar ${doneSetsCount} Set${doneSetsCount > 1 ? 's' : ''}`,
          confirmClass: 'px-4 py-2 rounded-xl bg-iosEmerald text-black text-xs font-extrabold'
        }
      );
      return;
    }
  }

  // Trava Anti-Duplicidade (Idempotency Guard de 10 segundos)
  const submissionSignature = `${target}|${payload.sheet}|${payload.startCol}|${JSON.stringify(payload.rows)}`;
  const nowMs = Date.now();
  if (submissionSignature === lastSubmittedHash && (nowMs - lastSubmittedAt) < DUPLICATE_WINDOW_MS) {
    showToast('Envio já registrado há instantes (proteção anti-duplicidade ativa).');
    return;
  }

  inFlightSubmissions[target] = true;
  lastSubmittedHash = submissionSignature;
  lastSubmittedAt = nowMs;

  syncState(true);
  copyTextToClipboard(payload.tsv || '');

  /** @type {Record<string, string>} */
  const btnIdMap = {
    hipertrofia: 'btnFinishHipertrofia',
    '4x4': 'btnFinish4x4',
    z2: 'btnFinishZ2',
    impedancia: 'btnFinishBio',
    prontidao: 'btnFinishProntidao'
  };
  const btn = getButtonEl(btnIdMap[target] || '');
  const originalHTML = btn ? btn.innerHTML : '';
  let deliveredOrQueued = false;

  try {
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Enviando para o Google Sheets...</span>`;
      safeCreateIcons();
    }

    if (appState.sheetsWebhookUrl && appState.sheetsWebhookUrl.startsWith('https://')) {
      try {
        const result = await postToSheetsWebhook(payload);
        deliveredOrQueued = true;
        if (result.duplicate) {
          showToast(`Registro já confirmado na linha ${result.row} da aba ${result.sheet || payload.sheet} (anti-duplicidade).`);
        } else {
          const rowCount = Number(payload.count || 0);
          showToast(`Gravado na linha ${result.row} da aba ${result.sheet || payload.sheet} (${rowCount} registro${rowCount > 1 ? 's' : ''})!`);
        }
      } catch (err) {
        const syncErr = /** @type {SyncHttpError} */ (err);
        if (syncErr.isNetworkError || syncErr.isServerError) {
          enqueuePendingSync(payload);
          deliveredOrQueued = true;
          showToast('Sem conexão confiável: salvo na Fila Offline (e copiado no clipboard)!');
        } else {
          // Erro de validação ou autenticação: não limpa progresso local nem finge gravação
          lastSubmittedHash = '';
          showToast(`Falha ao gravar: ${syncErr.message}`);
          throw err;
        }
      }
    } else {
      deliveredOrQueued = true;
      await new Promise(r => setTimeout(r, 350));
      showToast(`Dados copiados para ${payload.sheet}! Configure a URL do Apps Script no ícone de nuvem.`);
    }

    if (deliveredOrQueued) {
      /**
       * @param {string} dateISO
       * @param {string} type
       * @param {number | null} [fallbackDur]
       * @param {string} [fallbackNotes]
       */
      const recordLocalSession = (dateISO, type, fallbackDur = null, fallbackNotes = '') => {
        const dur = sessionMeta.durationMin !== null ? sessionMeta.durationMin : fallbackDur;
        const srpe = sessionMeta.srpe;
        const load = (dur !== null && srpe !== null) ? Math.round(dur * srpe) : null;
        if (dur !== null || srpe !== null) {
          dashboardData.sessions = mergeByKey(dashboardData.sessions || [], [{
            id: payload.sessionId || generateUUIDv4(),
            dateISO,
            type,
            durationMin: dur,
            srpe,
            load,
            notes: sessionMeta.notes || fallbackNotes
          }], 'dateISO');
        }
      };

      if (target === 'hipertrofia') {
        const completedSets = appState.sets.filter(s => s.completed);
        const dateISO = getInputVal('workoutDate') || getLocalISODate();
        const dateBR = formatDateBR(dateISO);
        recordLocalSession(dateISO, 'forca');
        if (completedSets.length > 0) {
          appState.sets.forEach(s => { s.completed = false; s.rir = null; });
          appState.collapsedBisets = {};
          applyNewLastWorkoutData(dateBR, completedSets, 'Promoção Pós-Treino', false);
        }
      } else if (target === '4x4') {
        const dateISO = getInputVal('hiitDate') || getLocalISODate();
        const speedTiro = parseFloat(getInputVal('hiitSpeedTiro'));
        const speedDesc = parseFloat(getInputVal('hiitSpeedDesc'));
        const fcMedia = parseInt(getInputVal('hiitFcMedia'), 10);
        const fcFinal = parseInt(getInputVal('hiitFcFinal'), 10);
        const hrr60 = parseInt(getInputVal('hiitHrr60'), 10);
        const hiitNotes = getInputVal('hiitNotes').trim();
        recordLocalSession(dateISO, 'hiit', null, hiitNotes);
        const bleHiit = (appState.liveBleTelemetry && appState.liveBleTelemetry.hiit) || null;
        dashboardData.hiitSessions = mergeByKey(dashboardData.hiitSessions, [{
          id: payload.primaryRowId || generateUUIDv4(),
          sessionId: payload.sessionId || '',
          dateISO,
          createdAt: new Date().toISOString(),
          speedTiro: Number.isFinite(speedTiro) ? speedTiro : 0,
          speedDesc: Number.isFinite(speedDesc) ? speedDesc : 0,
          fcMedia: Number.isFinite(fcMedia) ? fcMedia : null,
          fcPico: (bleHiit && Number.isFinite(Number(bleHiit.fcPico))) ? Number(bleHiit.fcPico) : null,
          fcFinal: Number.isFinite(fcFinal) ? fcFinal : 0,
          hrr60: Number.isFinite(hrr60) ? hrr60 : 0,
          fonte: (bleHiit && bleHiit.hrr60Fonte === 'ble') ? 'ble' : 'manual',
          protocolo: (bleHiit && bleHiit.hrr60Protocolo) || 'ativo',
          intervalPeaks: (bleHiit && bleHiit.intervalPeaks) || '',
          timeAbove85s: (bleHiit && Number.isFinite(Number(bleHiit.timeAbove85s))) ? Number(bleHiit.timeAbove85s) : null,
          hrSource: (bleHiit && bleHiit.hrSource === 'ble') ? 'ble' : 'manual',
          dropBpm: (Number.isFinite(fcFinal) && Number.isFinite(hrr60)) ? Math.max(0, fcFinal - hrr60) : null,
          notes: hiitNotes
        }], 'dateISO');
        if (appState.liveBleTelemetry) appState.liveBleTelemetry.hiit = null;
        appState.hiitDirty = false;
        applyHiitAutoSuggestion(true);
        saveCloudHistoryCache();
        renderDashboard();
      } else if (target === 'z2') {
        const dateISO = getInputVal('z2Date') || getLocalISODate();
        const dist = parseFloat(getInputVal('z2Dist'));
        const speed = parseFloat(getInputVal('z2Speed'));
        const fc = parseInt(getInputVal('z2Fc'), 10);
        const rawFcMax = getInputVal('z2FcMax');
        const fcMax = rawFcMax !== '' ? parseInt(rawFcMax, 10) : null;
        const rawFc1 = getInputVal('z2FcFirstHalf');
        const rawFc2 = getInputVal('z2FcSecondHalf');
        const fcFirstHalf = rawFc1 !== '' ? parseInt(rawFc1, 10) : null;
        const fcSecondHalf = rawFc2 !== '' ? parseInt(rawFc2, 10) : null;
        const driftInfo = typeof computeCardiacDrift === 'function'
          ? computeCardiacDrift(fcFirstHalf, fcSecondHalf)
          : { available: false, driftPct: null };
        const notes = getInputVal('z2Notes').trim();
        const metrics = computeZone2Metrics(dist, speed);
        recordLocalSession(dateISO, 'z2', metrics.timeMin > 0 ? Math.round(metrics.timeMin) : null, notes);
        const bleZ2 = (appState.liveBleTelemetry && appState.liveBleTelemetry.z2) || null;
        dashboardData.z2Sessions = mergeByKey(dashboardData.z2Sessions, [{
          id: payload.primaryRowId || generateUUIDv4(),
          sessionId: payload.sessionId || '',
          dateISO,
          createdAt: new Date().toISOString(),
          dist,
          timeMin: metrics.timeMin,
          pace: metrics.paceStr,
          speed,
          fc,
          fcFirstHalf: Number.isFinite(fcFirstHalf) ? fcFirstHalf : null,
          fcSecondHalf: Number.isFinite(fcSecondHalf) ? fcSecondHalf : null,
          driftPct: driftInfo.available ? driftInfo.driftPct : null,
          fcMax: (fcMax !== null && Number.isFinite(fcMax)) ? fcMax : null,
          timeInZoneSec: (bleZ2 && Number.isFinite(Number(bleZ2.timeInZoneSec))) ? Number(bleZ2.timeInZoneSec) : null,
          hrSource: (bleZ2 && bleZ2.hrSource === 'ble') ? 'ble' : 'manual',
          notes
        }], 'dateISO');
        if (appState.liveBleTelemetry) appState.liveBleTelemetry.z2 = null;
        applyHiitAutoSuggestion(false);
        saveCloudHistoryCache();
        renderDashboard();
      } else if (target === 'impedancia') {
        const dateISO = getInputVal('bioDate') || getLocalISODate();
        const weight = parseFloat(getInputVal('bioWeight'));
        const bmi = parseFloat(getInputVal('bioBmi'));
        const fat = parseFloat(getInputVal('bioFat'));
        const muscle = parseFloat(getInputVal('bioMuscle'));
        const rm = parseInt(getInputVal('bioRm'), 10);
        const age = parseInt(getInputVal('bioAge'), 10);
        const visceral = parseInt(getInputVal('bioVisceral'), 10);
        dashboardData.bioHistory = mergeByKey(dashboardData.bioHistory, [{
          id: payload.primaryRowId || generateUUIDv4(),
          date: dateISO,
          weight,
          bmi: Number.isFinite(bmi) ? bmi : null,
          fat: Number.isFinite(fat) ? fat : null,
          muscle: Number.isFinite(muscle) ? muscle : null,
          rm: Number.isFinite(rm) ? rm : null,
          age: Number.isFinite(age) ? age : null,
          visceral: Number.isFinite(visceral) ? visceral : null
        }], 'date');
        appState.bioDirty = false;
        applyBioAutoFill(true);
        saveCloudHistoryCache();
        renderDashboard();
      } else if (target === 'prontidao' && payload.readinessRecord) {
        dashboardData.readinessHistory = mergeByKey(
          dashboardData.readinessHistory || [],
          [/** @type {ReadinessEntry} */ (payload.readinessRecord)],
          'dateISO'
        );
        saveCloudHistoryCache();
        renderDashboard();
      }

      if (navigator.onLine && appState.sheetsWebhookUrl) {
        setTimeout(() => {
          syncFromGoogleSheets(false);
        }, 1200);
      }

      if (btn) {
        btn.innerHTML = `<i data-lucide="check-circle-2" class="w-4 h-4"></i><span>Confirmado no Google Sheets!</span>`;
        safeCreateIcons();
        setTimeout(() => {
          btn.disabled = false;
          btn.innerHTML = originalHTML;
          safeCreateIcons();
          inFlightSubmissions[target] = false;
        }, 1800);
      } else {
        inFlightSubmissions[target] = false;
      }
    }
  } catch (submitErr) {
    inFlightSubmissions[target] = false;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHTML;
      safeCreateIcons(btn);
    }
  }
}
