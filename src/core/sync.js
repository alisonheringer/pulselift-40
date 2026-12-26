// @ts-check
function upsertHypertrophySessionInHistory(dateFullStr, setsArray) {
  const dateISO = brDateToISO(dateFullStr);
  if (!dateISO || !Array.isArray(setsArray) || setsArray.length === 0) return;

  let tonnage = 0;
  let reps = 0;
  let peak1RM = 0;
  let sum1RM = 0;

  setsArray.forEach(s => {
    const w = Number(s.weight) || 0;
    const r = Number(s.reps) || 0;
    const rm = estimate1RM(w, r, s.rir);
    tonnage += w * r;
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

function updateRecurringSyncStatusUI(sourceName, errorMsg = '') {
  const txtEl = document.getElementById('dashSyncStatusText');
  const dotEl = document.getElementById('dashSyncPulseDot');
  if (txtEl) {
    if (errorMsg) {
      txtEl.textContent = `${errorMsg} • usando ${sourceName}`;
    } else {
      txtEl.textContent = `Sincronizado às ${formatTimeHHMMSS(Date.now())} (${sourceName}) • Atualiza ao abrir, concluir treino ou impedância`;
    }
  }
  if (dotEl) {
    dotEl.className = errorMsg
      ? 'w-1.5 h-1.5 rounded-full bg-iosAmber shrink-0'
      : 'w-1.5 h-1.5 rounded-full bg-iosEmerald shrink-0';
  }
}

function applyBioAutoFill(force = false) {
  const list = dashboardData.bioHistory || [];
  if (list.length === 0) return;
  const lastBio = list[list.length - 1];

  const setTxt = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  const setHint = (id, val) => {
    const el = document.getElementById(id);
    if (el && val !== null && val !== undefined && !Number.isNaN(Number(val))) {
      el.placeholder = String(val);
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
      badge.textContent = `Ref: ${shortDt}`;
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
    const setZ2Hint = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== null && val !== undefined && val !== '' && !Number.isNaN(Number(val))) {
        el.placeholder = String(val);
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

    const setHint = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== null && val !== undefined && !Number.isNaN(Number(val)) && Number(val) > 0) {
        el.placeholder = String(val);
        if (el.dataset) el.dataset.lastValue = String(val);
      }
    };
    if (targetSpeed > 0) setHint('hiitSpeedTiro', targetSpeed.toFixed(1));
    if (lastHiit.speedDesc != null) setHint('hiitSpeedDesc', Number(lastHiit.speedDesc).toFixed(1));
    if (lastHiit.fcMedia != null) setHint('hiitFcMedia', Math.round(Number(lastHiit.fcMedia)));
    if (lastHiit.fcFinal != null) setHint('hiitFcFinal', Math.round(Number(lastHiit.fcFinal)));
    if (lastHiit.hrr60 != null) setHint('hiitHrr60', Math.round(Number(lastHiit.hrr60)));

    if (badge && baseSpeed > 0) {
      if (canProgress) {
        badge.textContent = `Sugerido (+0,3 → ${targetSpeed.toFixed(1).replace('.', ',')})`;
        badge.className = 'text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/30 shrink-0';
      } else {
        badge.textContent = `Mantido (${baseSpeed.toFixed(1).replace('.', ',')})`;
        badge.className = 'text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-iosAmber/20 text-iosAmber border border-iosAmber/30 shrink-0';
      }
    }
    updateHiitAnalysis();
  }
}

async function postToSheetsWebhook(payload) {
  const url = (appState.sheetsWebhookUrl || '').trim();
  if (!url.startsWith('https://')) {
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
    const err = new Error('Falha de rede ao enviar para o Google Sheets.');
    err.isNetworkError = true;
    throw err;
  }

  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (e) {}

  if (!res.ok) {
    const err = new Error((parsed && parsed.message) || `Erro HTTP ${res.status} no Apps Script.`);
    err.httpStatus = res.status;
    err.isServerError = res.status >= 500;
    err.code = (parsed && parsed.code) || `HTTP_${res.status}`;
    throw err;
  }

  if (!parsed || parsed.status !== 'ok') {
    const err = new Error((parsed && parsed.message) || 'Resposta inválida do Apps Script.');
    err.httpStatus = res.status;
    err.code = (parsed && parsed.code) || 'INVALID_RESPONSE';
    err.isServerError = err.code === 'INTERNAL_ERROR';
    throw err;
  }

  return parsed;
}

function applyCloudSyncPayload(data) {
  if (!data || typeof data !== 'object') {
    return { schemaVersion: appState.remoteSchemaVersion || SCHEMA_PL40.version, isV3: true };
  }
  const detectedSchema = String(data.schemaVersion || (SCHEMA_PL40.legacyV2 ? SCHEMA_PL40.legacyV2.version : '2.1.0')).trim();
  const isV3 = detectedSchema.startsWith('3.');
  appState.remoteSchemaVersion = detectedSchema;

  if (Array.isArray(data.allHypertrophy)) {
    dashboardData.hypertrophySessions = [];
    data.allHypertrophy.forEach(sess => {
      const dateStr = sess && (sess.date || (sess.dateISO ? formatDateBR(sess.dateISO) : ''));
      if (dateStr && Array.isArray(sess.sets)) {
        upsertHypertrophySessionInHistory(dateStr, sess.sets);
      }
    });
  }
  if (Array.isArray(data.allSessions)) {
    const normalizedSessions = data.allSessions.map((item, idx) => ({
      ...item,
      id: item.id || `sess_${idx}`,
      dateISO: normalizeToISODate(item.dateISO || item.date)
    }));
    dashboardData.sessions = mergeByKey([], normalizedSessions, 'dateISO');
  } else if (!isV3 && !Array.isArray(dashboardData.sessions)) {
    dashboardData.sessions = [];
  }
  if (Array.isArray(data.allHiit)) {
    const normalizedHiit = data.allHiit.map((item, idx) => ({
      ...item,
      createdAt: item.createdAt || (item.id ? String(item.id) : (item.rowIndex ? `row_${item.rowIndex}` : `idx_${idx}`))
    }));
    dashboardData.hiitSessions = mergeByKey([], normalizedHiit, 'dateISO');
  }
  if (Array.isArray(data.allZ2)) {
    const normalizedZ2 = data.allZ2.map((item, idx) => ({
      ...item,
      createdAt: item.createdAt || (item.id ? String(item.id) : (item.rowIndex ? `row_${item.rowIndex}` : `idx_${idx}`))
    }));
    dashboardData.z2Sessions = mergeByKey([], normalizedZ2, 'dateISO');
  }
  if (Array.isArray(data.allBio)) {
    dashboardData.bioHistory = mergeByKey([], data.allBio, 'date');
  }
  if (Array.isArray(data.allReadiness)) {
    const normalizedReadiness = data.allReadiness.map((item, idx) => ({
      ...item,
      id: item.id || `pron_${idx}`,
      dateISO: normalizeToISODate(item.dateISO || item.date)
    }));
    dashboardData.readinessHistory = mergeByKey([], normalizedReadiness, 'dateISO');
  }
  if (data.lastDate && Array.isArray(data.lastSets) && data.lastSets.length > 0) {
    applyNewLastWorkoutData(data.lastDate, data.lastSets, isV3 ? 'Apps Script v3' : 'Apps Script v2', false);
  }
  if (data.userPrefs && typeof applyCloudPreferencesIfNewer === 'function') {
    applyCloudPreferencesIfNewer(data.userPrefs);
  }
  return { schemaVersion: detectedSchema, isV3 };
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
      const reqBody = { action: 'sync' };
      if (appState.sheetsApiToken) {
        reqBody.token = appState.sheetsApiToken;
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
            syncSource = syncRes.isV3 ? 'Apps Script v3' : 'Apps Script v2';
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

let activeFinishModalTarget = '';
let activeFinishModalSrpe = null;

function sanitizeSessionMeta(meta) {
  if (!meta || typeof meta !== 'object') {
    return { durationMin: null, srpe: null, load: null, notes: '' };
  }
  const rawDur = meta.durationMin !== undefined && meta.durationMin !== '' && meta.durationMin !== null
    ? Number(meta.durationMin)
    : NaN;
  const durationMin = Number.isFinite(rawDur) && rawDur > 0 ? Math.min(360, Math.round(rawDur)) : null;
  const rawSrpe = meta.srpe !== undefined && meta.srpe !== '' && meta.srpe !== null
    ? Number(meta.srpe)
    : NaN;
  const srpe = Number.isFinite(rawSrpe) && rawSrpe >= 0 && rawSrpe <= 10 ? Math.round(rawSrpe) : null;
  const load = (durationMin !== null && srpe !== null) ? Math.round(durationMin * srpe) : null;
  const notes = String(meta.notes || '').trim().slice(0, 200);
  return { durationMin, srpe, load, notes };
}

function updateFinishModalLoadPreview() {
  const durEl = document.getElementById('finishDurationInput');
  const previewEl = document.getElementById('finishSrpeLoadPreview');
  if (!previewEl) return;
  const meta = sanitizeSessionMeta({
    durationMin: durEl ? durEl.value : '',
    srpe: activeFinishModalSrpe
  });
  if (meta.load !== null) {
    previewEl.textContent = `Carga sRPE: ${meta.load.toLocaleString('pt-BR')} UA (${meta.srpe} × ${meta.durationMin} min)`;
  } else if (meta.srpe !== null) {
    previewEl.textContent = `sRPE ${meta.srpe}/10 • Informe duração para calcular carga`;
  } else if (meta.durationMin !== null) {
    previewEl.textContent = `Duração ${meta.durationMin} min • sRPE opcional`;
  } else {
    previewEl.textContent = 'Opcional: toque no sRPE e duração ou confirme direto';
  }
}

function selectSessionFinishSrpe(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 10) return;
  activeFinishModalSrpe = (activeFinishModalSrpe === num) ? null : num;
  for (let i = 0; i <= 10; i++) {
    const btn = document.getElementById(`finishSrpeBtn-${i}`);
    if (!btn) continue;
    const selected = activeFinishModalSrpe === i;
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    btn.className = selected
      ? 'h-11 rounded-xl font-mono font-extrabold text-xs bg-ringStand/25 text-ringStand border border-ringStand/60 active:scale-[0.97] transition-ui'
      : 'h-11 rounded-xl font-mono font-bold text-xs bg-iosInput text-zinc-200 border border-white/10 hover:bg-zinc-700 active:scale-[0.97] transition-ui';
  }
  updateFinishModalLoadPreview();
}

function stepFinishDuration(delta) {
  const el = document.getElementById('finishDurationInput');
  if (!el) return;
  const curr = parseInt(el.value, 10);
  const base = Number.isFinite(curr) && curr > 0 ? curr : 30;
  const next = Math.max(5, Math.min(360, base + delta));
  el.value = String(next);
  updateFinishModalLoadPreview();
}

function openSessionFinishModal(target) {
  const precheck = buildPayloadForTarget(target);
  if (precheck.error) {
    showToast(precheck.error);
    return;
  }

  activeFinishModalTarget = target;
  activeFinishModalSrpe = null;

  const titleEl = document.getElementById('finishModalTitle');
  const summaryEl = document.getElementById('finishModalSummary');
  const partialEl = document.getElementById('finishModalPartialNotice');
  const durEl = document.getElementById('finishDurationInput');
  const notesEl = document.getElementById('finishSessionNotesInput');

  let defaultDur = '';
  let defaultNotes = '';
  if (target === 'hipertrofia') {
    const { doneSetsCount, totalSetsCount } = getCompletedSetsCount();
    const doneSeries = appState.sets.filter(s => s.completed).length;
    if (titleEl) titleEl.textContent = 'Finalizar Hipertrofia';
    if (summaryEl) summaryEl.textContent = `${doneSetsCount} Set${doneSetsCount > 1 ? 's' : ''} (${doneSeries} séries) prontos para envio.`;
    if (partialEl) {
      if (doneSetsCount > 0 && doneSetsCount < totalSetsCount) {
        partialEl.textContent = `Treino parcial: ${doneSetsCount} de ${totalSetsCount} Sets marcados.`;
        partialEl.classList.remove('hidden');
      } else {
        partialEl.classList.add('hidden');
      }
    }
    if (durEl) durEl.placeholder = '45';
  } else if (target === '4x4') {
    const sp = document.getElementById('hiitSpeedTiro')?.value || '';
    if (titleEl) titleEl.textContent = 'Finalizar 4x4 Norueguês';
    if (summaryEl) summaryEl.textContent = `Protocolo 4x4 (${String(sp).replace('.', ',')} km/h) pronto para envio.`;
    if (partialEl) partialEl.classList.add('hidden');
    if (durEl) durEl.placeholder = '28';
    defaultNotes = (document.getElementById('hiitNotes')?.value || '').trim();
  } else if (target === 'z2') {
    const dist = parseFloat(document.getElementById('z2Dist')?.value);
    const speed = parseFloat(document.getElementById('z2Speed')?.value);
    const m = computeZone2Metrics(dist, speed);
    if (titleEl) titleEl.textContent = 'Finalizar Zona 2';
    if (summaryEl) summaryEl.textContent = `${Number.isFinite(dist) ? dist.toFixed(1).replace('.', ',') : '—'} km (${m.timeLabel}) prontos para envio.`;
    if (partialEl) partialEl.classList.add('hidden');
    if (m.timeMin > 0) defaultDur = String(Math.round(m.timeMin));
    if (durEl) durEl.placeholder = '30';
    defaultNotes = (document.getElementById('z2Notes')?.value || '').trim();
  }

  if (durEl) durEl.value = defaultDur;
  if (notesEl) notesEl.value = defaultNotes;

  for (let i = 0; i <= 10; i++) {
    const btn = document.getElementById(`finishSrpeBtn-${i}`);
    if (!btn) continue;
    btn.setAttribute('aria-pressed', 'false');
    btn.className = 'h-11 rounded-xl font-mono font-bold text-xs bg-iosInput text-zinc-200 border border-white/10 hover:bg-zinc-700 active:scale-[0.97] transition-ui';
  }
  updateFinishModalLoadPreview();

  const modal = document.getElementById('sessionFinishModal');
  if (!modal) {
    submitToSheets(target, true, sanitizeSessionMeta({ durationMin: defaultDur, notes: defaultNotes }));
    return;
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
}

function closeSessionFinishModal() {
  const modal = document.getElementById('sessionFinishModal');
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

function confirmSessionFinishSubmit() {
  const target = activeFinishModalTarget;
  if (!target) return;
  const durEl = document.getElementById('finishDurationInput');
  const notesEl = document.getElementById('finishSessionNotesInput');
  const meta = sanitizeSessionMeta({
    durationMin: durEl ? durEl.value : '',
    srpe: activeFinishModalSrpe,
    notes: notesEl ? notesEl.value : ''
  });
  closeSessionFinishModal();
  submitToSheets(target, true, meta);
}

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
  copyTextToClipboard(payload.tsv);

  const btnIdMap = {
    hipertrofia: 'btnFinishHipertrofia',
    '4x4': 'btnFinish4x4',
    z2: 'btnFinishZ2',
    impedancia: 'btnFinishBio',
    prontidao: 'btnFinishProntidao'
  };
  const btn = document.getElementById(btnIdMap[target]);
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
          showToast(`Gravado na linha ${result.row} da aba ${result.sheet || payload.sheet} (${payload.count} registro${payload.count > 1 ? 's' : ''})!`);
        }
      } catch (err) {
        if (err.isNetworkError || err.isServerError) {
          enqueuePendingSync(payload);
          deliveredOrQueued = true;
          showToast('Sem conexão confiável: salvo na Fila Offline (e copiado no clipboard)!');
        } else {
          // Erro de validação ou autenticação: não limpa progresso local nem finge gravação
          lastSubmittedHash = '';
          showToast(`Falha ao gravar: ${err.message}`);
          throw err;
        }
      }
    } else {
      deliveredOrQueued = true;
      await new Promise(r => setTimeout(r, 350));
      showToast(`Dados copiados para ${payload.sheet}! Configure a URL do Apps Script no ícone de nuvem.`);
    }

    if (deliveredOrQueued) {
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
        const dateISO = document.getElementById('workoutDate')?.value || getLocalISODate();
        const dateBR = formatDateBR(dateISO);
        recordLocalSession(dateISO, 'forca');
        if (completedSets.length > 0) {
          appState.sets.forEach(s => { s.completed = false; s.rir = null; });
          appState.collapsedBisets = {};
          applyNewLastWorkoutData(dateBR, completedSets, 'Promoção Pós-Treino', false);
        }
      } else if (target === '4x4') {
        const dateISO = document.getElementById('hiitDate')?.value || getLocalISODate();
        const speedTiro = parseFloat(document.getElementById('hiitSpeedTiro')?.value);
        const speedDesc = parseFloat(document.getElementById('hiitSpeedDesc')?.value);
        const fcMedia = parseInt(document.getElementById('hiitFcMedia')?.value, 10);
        const fcFinal = parseInt(document.getElementById('hiitFcFinal')?.value, 10);
        const hrr60 = parseInt(document.getElementById('hiitHrr60')?.value, 10);
        const hiitNotes = (document.getElementById('hiitNotes')?.value || '').trim();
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
        const dateISO = document.getElementById('z2Date')?.value || getLocalISODate();
        const dist = parseFloat(document.getElementById('z2Dist')?.value);
        const speed = parseFloat(document.getElementById('z2Speed')?.value);
        const fc = parseInt(document.getElementById('z2Fc')?.value, 10);
        const rawFcMax = document.getElementById('z2FcMax')?.value;
        const fcMax = rawFcMax !== undefined && rawFcMax !== '' ? parseInt(rawFcMax, 10) : null;
        const rawFc1 = document.getElementById('z2FcFirstHalf')?.value;
        const rawFc2 = document.getElementById('z2FcSecondHalf')?.value;
        const fcFirstHalf = rawFc1 !== undefined && rawFc1 !== '' ? parseInt(rawFc1, 10) : null;
        const fcSecondHalf = rawFc2 !== undefined && rawFc2 !== '' ? parseInt(rawFc2, 10) : null;
        const driftInfo = typeof computeCardiacDrift === 'function'
          ? computeCardiacDrift(fcFirstHalf, fcSecondHalf)
          : { available: false, driftPct: null };
        const notes = (document.getElementById('z2Notes')?.value || '').trim();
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
          fcMax: isNaN(fcMax) ? null : fcMax,
          timeInZoneSec: (bleZ2 && Number.isFinite(Number(bleZ2.timeInZoneSec))) ? Number(bleZ2.timeInZoneSec) : null,
          hrSource: (bleZ2 && bleZ2.hrSource === 'ble') ? 'ble' : 'manual',
          notes
        }], 'dateISO');
        if (appState.liveBleTelemetry) appState.liveBleTelemetry.z2 = null;
        applyHiitAutoSuggestion(false);
        saveCloudHistoryCache();
        renderDashboard();
      } else if (target === 'impedancia') {
        const dateISO = document.getElementById('bioDate')?.value || getLocalISODate();
        const weight = parseFloat(document.getElementById('bioWeight')?.value);
        const bmi = parseFloat(document.getElementById('bioBmi')?.value);
        const fat = parseFloat(document.getElementById('bioFat')?.value);
        const muscle = parseFloat(document.getElementById('bioMuscle')?.value);
        const rm = parseInt(document.getElementById('bioRm')?.value, 10);
        const age = parseInt(document.getElementById('bioAge')?.value, 10);
        const visceral = parseInt(document.getElementById('bioVisceral')?.value, 10);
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
          [payload.readinessRecord],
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
      safeCreateIcons();
    }
  }
}

function buildPayloadForTarget(target, options = {}) {
  const requestedSchema = String((options && options.schemaVersion) || appState.remoteSchemaVersion || SCHEMA_PL40.version);
  const useV3 = requestedSchema.startsWith('3.');
  const meta = sanitizeSessionMeta(options && options.sessionMeta);

  if (target === 'hipertrofia') {
    const completedSets = appState.sets.filter(s => s.completed);
    if (completedSets.length === 0) {
      return { error: 'Marque pelo menos 1 Set como concluído (✓) antes de finalizar o treino.' };
    }
    const dateISO = document.getElementById('workoutDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);

    if (useV3) {
      const spec = SCHEMA_PL40.tables.hipertrofia;
      const sessionId = generateUUIDv4();
      const hipRows = completedSets.map((s, idx) => {
        const w = Number(s.weight) || 0;
        const r = Number(s.reps) || 0;
        const rirVal = (s.rir !== null && s.rir !== undefined && s.rir !== '' && Number.isFinite(Number(s.rir)))
          ? Number(s.rir)
          : '';
        const ton = w * r;
        const rm = Number(estimate1RM(w, r, rirVal === '' ? 0 : rirVal).toFixed(1));
        return [
          generateUUIDv4(),
          dateBR,
          sessionId,
          `Série ${idx + 1} (Set ${s.biset})`,
          s.machine,
          w,
          r,
          rirVal,
          ton,
          rm
        ];
      });
      const sessRow = [
        sessionId,
        dateBR,
        'forca',
        meta.durationMin !== null ? meta.durationMin : '',
        meta.srpe !== null ? meta.srpe : '',
        meta.load !== null ? meta.load : '',
        meta.notes
      ];
      const tsv = hipRows.map(r => r.map(v => String(v).replace('.', ',')).join('\t')).join('\n');
      return {
        target: 'hipertrofia',
        schemaVersion: SCHEMA_PL40.version,
        requestId: buildRequestId(),
        sessionId,
        sheet: spec.sheet,
        startCol: spec.startCol,
        count: hipRows.length,
        rows: { hipertrofia: hipRows, sessoes: [sessRow] },
        tsv
      };
    }

    const v2Spec = SCHEMA_PL40.legacyV2.tables.hipertrofia;
    const rows = completedSets.map((s, idx) => {
      const w = Number(s.weight) || 0;
      const r = Number(s.reps) || 0;
      const ton = w * r;
      const rm = Number(estimate1RM(w, r, s.rir).toFixed(1));
      return [
        dateBR,
        `Série ${idx + 1} (Set ${s.biset})`,
        s.machine,
        w,
        r,
        ton,
        rm
      ];
    });
    const tsv = rows.map(r => r.map(v => String(v).replace('.', ',')).join('\t')).join('\n');
    return {
      target: 'hipertrofia',
      schemaVersion: SCHEMA_PL40.legacyV2.version,
      requestId: buildRequestId(),
      sheet: v2Spec.sheet,
      startCol: v2Spec.startCol,
      count: rows.length,
      rows,
      tsv
    };
  }

  if (target === '4x4') {
    const dateISO = document.getElementById('hiitDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const speedTiro = parseFloat(document.getElementById('hiitSpeedTiro')?.value);
    const speedDesc = parseFloat(document.getElementById('hiitSpeedDesc')?.value);
    const fcMedia = parseInt(document.getElementById('hiitFcMedia')?.value, 10);
    const fcFinal = parseInt(document.getElementById('hiitFcFinal')?.value, 10);
    const hrr60 = parseInt(document.getElementById('hiitHrr60')?.value, 10);
    const notes = (document.getElementById('hiitNotes')?.value || '').trim();

    if (!Number.isFinite(speedTiro) || speedTiro <= 0 || !Number.isFinite(fcFinal) || fcFinal <= 0) {
      return { error: 'Preencha velocidade dos tiros e FC Final antes de finalizar o 4x4.' };
    }

    if (useV3) {
      const spec = SCHEMA_PL40.tables.hiit4x4;
      const rowId = generateUUIDv4();
      const sessionId = generateUUIDv4();
      const ble = (options && options.bleMeta) || (appState.liveBleTelemetry && appState.liveBleTelemetry.hiit) || null;
      const hrSource = (ble && ble.hrSource === 'ble') ? 'ble' : 'manual';
      const hrrFonte = (ble && ble.hrr60Fonte === 'ble') ? 'ble' : 'manual';
      const fcPicoVal = (ble && Number.isFinite(Number(ble.fcPico)) && Number(ble.fcPico) > 0) ? Math.round(Number(ble.fcPico)) : '';
      const peaksStr = (ble && ble.intervalPeaks) ? String(ble.intervalPeaks) : '';
      const above85Val = (ble && Number.isFinite(Number(ble.timeAbove85s)) && Number(ble.timeAbove85s) >= 0) ? Math.round(Number(ble.timeAbove85s)) : '';
      const hiitRow = [
        rowId,
        dateBR,
        sessionId,
        speedTiro,
        Number.isFinite(speedDesc) && speedDesc > 0 ? speedDesc : '',
        Number.isFinite(fcMedia) && fcMedia > 0 ? fcMedia : '',
        fcPicoVal,
        fcFinal,
        Number.isFinite(hrr60) && hrr60 > 0 ? hrr60 : '',
        hrrFonte,
        (ble && ble.hrr60Protocolo) || 'ativo',
        peaksStr,
        above85Val,
        hrSource,
        notes
      ];
      const sessRow = [
        sessionId,
        dateBR,
        'hiit',
        meta.durationMin !== null ? meta.durationMin : '',
        meta.srpe !== null ? meta.srpe : '',
        meta.load !== null ? meta.load : '',
        meta.notes || notes
      ];
      const tsv = hiitRow.map(v => String(v).replace('.', ',')).join('\t');
      return {
        target: 'hiit4x4',
        schemaVersion: SCHEMA_PL40.version,
        requestId: buildRequestId(),
        primaryRowId: rowId,
        sessionId,
        sheet: spec.sheet,
        startCol: spec.startCol,
        count: 1,
        rows: { hiit4x4: [hiitRow], sessoes: [sessRow] },
        tsv
      };
    }

    const v2Spec = SCHEMA_PL40.legacyV2.tables.hiit4x4;
    const row = [
      dateBR,
      speedTiro,
      Number.isFinite(speedDesc) && speedDesc > 0 ? speedDesc : '',
      Number.isFinite(fcMedia) && fcMedia > 0 ? fcMedia : '',
      fcFinal,
      Number.isFinite(hrr60) && hrr60 > 0 ? hrr60 : '',
      notes
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'hiit4x4',
      schemaVersion: SCHEMA_PL40.legacyV2.version,
      requestId: buildRequestId(),
      sheet: v2Spec.sheet,
      startCol: v2Spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  if (target === 'z2') {
    const dateISO = document.getElementById('z2Date')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const dist = parseFloat(document.getElementById('z2Dist')?.value);
    const speed = parseFloat(document.getElementById('z2Speed')?.value);
    const fcMedia = parseInt(document.getElementById('z2Fc')?.value, 10);
    const rawFcMax = (document.getElementById('z2FcMax')?.value || '').trim();
    const parsedFcMax = rawFcMax !== '' ? parseInt(rawFcMax, 10) : NaN;
    const fcMax = !isNaN(parsedFcMax) && parsedFcMax > 0 ? parsedFcMax : '';
    const rawFc1 = (document.getElementById('z2FcFirstHalf')?.value || '').trim();
    const rawFc2 = (document.getElementById('z2FcSecondHalf')?.value || '').trim();
    const fc1 = rawFc1 !== '' && Number.isFinite(parseInt(rawFc1, 10)) && parseInt(rawFc1, 10) > 0 ? parseInt(rawFc1, 10) : '';
    const fc2 = rawFc2 !== '' && Number.isFinite(parseInt(rawFc2, 10)) && parseInt(rawFc2, 10) > 0 ? parseInt(rawFc2, 10) : '';
    const driftObj = (fc1 !== '' && fc2 !== '' && typeof computeCardiacDrift === 'function')
      ? computeCardiacDrift(fc1, fc2)
      : { available: false, driftPct: null };
    const notes = (document.getElementById('z2Notes')?.value || '').trim();

    if (!Number.isFinite(dist) || dist <= 0 || !Number.isFinite(speed) || speed <= 0 || !Number.isFinite(fcMedia) || fcMedia <= 0) {
      return { error: 'Preencha distância, velocidade e FC Média antes de finalizar a Zona 2.' };
    }
    const metrics = computeZone2Metrics(dist, speed);

    if (useV3) {
      const spec = SCHEMA_PL40.tables.zona2;
      const rowId = generateUUIDv4();
      const sessionId = generateUUIDv4();
      const ble = (options && options.bleMeta) || (appState.liveBleTelemetry && appState.liveBleTelemetry.z2) || null;
      const hrSource = (ble && ble.hrSource === 'ble') ? 'ble' : 'manual';
      const inZoneSec = (ble && Number.isFinite(Number(ble.timeInZoneSec)) && Number(ble.timeInZoneSec) >= 0) ? Math.round(Number(ble.timeInZoneSec)) : '';
      const z2Row = [
        rowId,
        dateBR,
        sessionId,
        dist,
        metrics.timeMin,
        speed,
        fcMedia,
        fc1,
        fc2,
        driftObj.available ? driftObj.driftPct : '',
        fcMax,
        inZoneSec,
        hrSource,
        notes
      ];
      const sessDur = meta.durationMin !== null ? meta.durationMin : (metrics.timeMin > 0 ? Math.round(metrics.timeMin) : '');
      const sessLoad = (sessDur !== '' && meta.srpe !== null) ? Math.round(Number(sessDur) * meta.srpe) : '';
      const sessRow = [
        sessionId,
        dateBR,
        'z2',
        sessDur,
        meta.srpe !== null ? meta.srpe : '',
        sessLoad,
        meta.notes || notes
      ];
      const tsv = z2Row.map(v => String(v).replace('.', ',')).join('\t');
      return {
        target: 'zona2',
        schemaVersion: SCHEMA_PL40.version,
        requestId: buildRequestId(),
        primaryRowId: rowId,
        sessionId,
        sheet: spec.sheet,
        startCol: spec.startCol,
        count: 1,
        rows: { zona2: [z2Row], sessoes: [sessRow] },
        tsv
      };
    }

    const v2Spec = SCHEMA_PL40.legacyV2.tables.zona2;
    const row = [
      dateBR,
      dist,
      metrics.timeMin,
      metrics.paceStr,
      fcMedia,
      fcMax,
      notes
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'zona2',
      schemaVersion: SCHEMA_PL40.legacyV2.version,
      requestId: buildRequestId(),
      sheet: v2Spec.sheet,
      startCol: v2Spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  if (target === 'impedancia') {
    const dateISO = document.getElementById('bioDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const w = parseFloat(document.getElementById('bioWeight')?.value);
    const bmi = parseFloat(document.getElementById('bioBmi')?.value);
    const fat = parseFloat(document.getElementById('bioFat')?.value);
    const mus = parseFloat(document.getElementById('bioMuscle')?.value);
    const rm = parseInt(document.getElementById('bioRm')?.value, 10);
    const age = parseInt(document.getElementById('bioAge')?.value, 10);
    const visc = parseInt(document.getElementById('bioVisceral')?.value, 10);

    if (!Number.isFinite(w) || w <= 0) {
      return { error: 'Preencha ao menos o Peso (kg) antes de registrar a impedância.' };
    }

    if (useV3) {
      const spec = SCHEMA_PL40.tables.impedancia;
      const rowId = generateUUIDv4();
      const bioRow = [
        rowId,
        dateBR,
        w,
        Number.isFinite(bmi) ? bmi : '',
        Number.isFinite(fat) ? fat : '',
        Number.isFinite(mus) ? mus : '',
        Number.isFinite(rm) ? rm : '',
        Number.isFinite(age) ? age : '',
        Number.isFinite(visc) ? visc : ''
      ];
      const tsv = bioRow.map(v => String(v).replace('.', ',')).join('\t');
      return {
        target: 'impedancia',
        schemaVersion: SCHEMA_PL40.version,
        requestId: buildRequestId(),
        primaryRowId: rowId,
        sheet: spec.sheet,
        startCol: spec.startCol,
        count: 1,
        rows: { impedancia: [bioRow] },
        tsv
      };
    }

    const v2Spec = SCHEMA_PL40.legacyV2.tables.impedancia;
    const row = [
      dateBR,
      w,
      Number.isFinite(bmi) ? bmi : '',
      Number.isFinite(fat) ? fat : '',
      Number.isFinite(mus) ? mus : '',
      Number.isFinite(rm) ? rm : '',
      Number.isFinite(age) ? age : '',
      Number.isFinite(visc) ? visc : ''
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'impedancia',
      schemaVersion: SCHEMA_PL40.legacyV2.version,
      requestId: buildRequestId(),
      sheet: v2Spec.sheet,
      startCol: v2Spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  if (target === 'prontidao') {
    const draft = (options && options.readinessDraft)
      || (typeof collectMorningReadinessDraft === 'function' ? collectMorningReadinessDraft() : null);
    if (!draft) return { error: 'Preencha ao menos um indicador de prontidão matinal.' };
    const dateISO = draft.dateISO || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const hasAny = [draft.restingHr, draft.rmssd, draft.sleepHours, draft.sleepQuality, draft.soreness, draft.energy]
      .some(v => v !== null && v !== undefined && Number.isFinite(Number(v)));
    if (!hasAny) return { error: 'Informe RMSSD, FC repouso, sono, dor ou energia antes de salvar.' };
    const spec = SCHEMA_PL40.tables.prontidao;
    const rowId = generateUUIDv4();
    const row = [
      rowId,
      dateBR,
      draft.restingHr !== null ? Math.round(draft.restingHr) : '',
      draft.rmssd !== null ? Number(draft.rmssd.toFixed(1)) : '',
      draft.sleepHours !== null ? Number(draft.sleepHours.toFixed(1)) : '',
      draft.sleepQuality !== null ? Math.round(draft.sleepQuality) : '',
      draft.soreness !== null ? Math.round(draft.soreness) : '',
      draft.energy !== null ? Math.round(draft.energy) : ''
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'prontidao',
      schemaVersion: SCHEMA_PL40.version,
      requestId: buildRequestId(),
      primaryRowId: rowId,
      readinessRecord: { id: rowId, dateISO, ...draft },
      sheet: spec.sheet,
      startCol: spec.startCol,
      count: 1,
      rows: { prontidao: [row] },
      tsv
    };
  }

  return { error: 'Destino desconhecido.' };
}
