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
    const rm = w * (1 + r / 30);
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
    return {
      serie: idx + 1,
      biset: parsedSetNum,
      axis: s.axis || (idx % 2 === 0 ? 'Superior' : 'Inferior'),
      machine: s.machine,
      weight: parseInt(s.weight, 10) || 0,
      reps: parseInt(s.reps, 10) || 0,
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
  if (lastBio.weight != null) setTxt('bioRefWeight', `Últ: ${Number(lastBio.weight).toFixed(1).replace('.', ',')} kg`);
  if (lastBio.fat != null) setTxt('bioRefFat', `Últ: ${Number(lastBio.fat).toFixed(1).replace('.', ',')}%`);
  if (lastBio.muscle != null) setTxt('bioRefMuscle', `Últ: ${Number(lastBio.muscle).toFixed(1).replace('.', ',')}%`);
  if (lastBio.rm != null) setTxt('bioRefRm', `Últ: ${lastBio.rm} kcal`);
  if (lastBio.age != null) setTxt('bioRefAge', `Últ: ${lastBio.age} anos`);
  if (lastBio.visceral != null) setTxt('bioRefVisceral', `Estável: Nível ${lastBio.visceral}`);

  const badge = document.getElementById('bioAutoFillBadge');
  if (force || !appState.bioDirty) {
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== null && val !== undefined && !Number.isNaN(val)) el.value = val;
    };
    if (lastBio.weight != null) setVal('bioWeight', Number(lastBio.weight).toFixed(1));
    if (lastBio.bmi != null) setVal('bioBmi', Number(lastBio.bmi).toFixed(1));
    if (lastBio.fat != null) setVal('bioFat', Number(lastBio.fat).toFixed(1));
    if (lastBio.muscle != null) setVal('bioMuscle', Number(lastBio.muscle).toFixed(1));
    if (lastBio.rm != null) setVal('bioRm', Math.round(Number(lastBio.rm)));
    if (lastBio.age != null) setVal('bioAge', Math.round(Number(lastBio.age)));
    if (lastBio.visceral != null) setVal('bioVisceral', Math.round(Number(lastBio.visceral)));

    if (badge) {
      const parts = String(lastBio.date || '').split('-');
      const shortDt = parts.length === 3 ? `${parts[2]}/${parts[1]}` : 'Última';
      badge.textContent = `Base: ${shortDt}`;
      badge.classList.remove('hidden');
    }
    updateBioAnalysis();
  }
}

function applyHiitAutoSuggestion(force = false) {
  const list = dashboardData.hiitSessions || [];
  if (list.length === 0) return;
  const lastHiit = list[list.length - 1];
  const badge = document.getElementById('hiitAutoSuggestBadge');

  if (force || !appState.hiitDirty) {
    const fcFinal = Number(lastHiit.fcFinal) || 164;
    const hrr60 = Number(lastHiit.hrr60) || 134;
    const dropBpm = lastHiit.dropBpm != null ? Number(lastHiit.dropBpm) : Math.max(0, fcFinal - hrr60);
    const baseSpeed = Number(lastHiit.speedTiro) || 11.4;
    const canProgress = (fcFinal <= 166 && dropBpm >= 25);
    const targetSpeed = canProgress ? (baseSpeed + 0.3) : baseSpeed;

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    };
    setVal('hiitSpeedTiro', targetSpeed.toFixed(1));
    if (lastHiit.speedDesc != null) setVal('hiitSpeedDesc', Number(lastHiit.speedDesc).toFixed(1));
    if (lastHiit.fcMedia != null) setVal('hiitFcMedia', Math.round(Number(lastHiit.fcMedia)));
    setVal('hiitFcFinal', Math.round(fcFinal));
    setVal('hiitHrr60', Math.round(hrr60));

    if (badge) {
      if (canProgress) {
        badge.textContent = 'Sugerido (+0,3)';
        badge.className = 'text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-iosEmerald/20 text-iosEmerald border border-iosEmerald/30 shrink-0';
      } else {
        badge.textContent = `Mantido (${baseSpeed.toFixed(1).replace('.', ',')})`;
        badge.className = 'text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-iosAmber/20 text-iosAmber border border-iosAmber/30 shrink-0';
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
    err.isServerError = res.status >= 500;
    err.code = (parsed && parsed.code) || `HTTP_${res.status}`;
    throw err;
  }

  if (!parsed || parsed.status !== 'ok') {
    const err = new Error((parsed && parsed.message) || 'Resposta inválida do Apps Script.');
    err.code = (parsed && parsed.code) || 'INVALID_RESPONSE';
    err.isServerError = err.code === 'INTERNAL_ERROR';
    throw err;
  }

  return parsed;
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

  // 1. Canal primário: Webhook Apps Script (doGet?action=sync) — funciona com planilha privada no Safari iOS
  const activeWebhookUrl = (appState.sheetsWebhookUrl || '').trim();
  if (activeWebhookUrl && activeWebhookUrl.startsWith('https://')) {
    try {
      const tokenParam = appState.sheetsApiToken
        ? `&token=${encodeURIComponent(appState.sheetsApiToken)}`
        : '';
      const sep = activeWebhookUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${activeWebhookUrl}${sep}action=sync${tokenParam}&_=${Date.now()}`, {
        method: 'GET',
        redirect: 'follow'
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
            if (Array.isArray(data.allHypertrophy)) {
              dashboardData.hypertrophySessions = [];
              data.allHypertrophy.forEach(sess => {
                if (sess.date && Array.isArray(sess.sets)) {
                  upsertHypertrophySessionInHistory(sess.date, sess.sets);
                }
              });
            }
            if (Array.isArray(data.allHiit)) {
              dashboardData.hiitSessions = mergeByKey([], data.allHiit, 'dateISO');
            }
            if (Array.isArray(data.allZ2)) {
              dashboardData.z2Sessions = mergeByKey([], data.allZ2, 'dateISO');
            }
            if (Array.isArray(data.allBio)) {
              dashboardData.bioHistory = mergeByKey([], data.allBio, 'date');
            }
            if (data.lastDate && Array.isArray(data.lastSets) && data.lastSets.length > 0) {
              applyNewLastWorkoutData(data.lastDate, data.lastSets, 'Apps Script', false);
            }
            updatedFromCloud = true;
            syncSource = 'Apps Script';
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

  // 2. Fallback opcional via gviz (somente se webhook não respondeu e SPREADSHEET_ID estiver definido)
  if (!updatedFromCloud && SPREADSHEET_ID) {
    try {
      const minRow = SCHEMA_PL40.tables.hipertrofia.minDataRow;
      const rows = await fetchGvizTableSafe('Treinos', `B${minRow}:X600`);
      const sessionsByDate = {};
      let latestDateObj = null;
      const parsedHiit = [];
      const parsedZ2 = [];

      rows.forEach(r => {
        const c = r.c;
        if (!c) return;

        // Banco 1: Hipertrofia (B:H -> c[0..6])
        if (c[0]) {
          const dInfo = parseGvizDateCell(c[0]);
          if (dInfo) {
            const orderStr = c[1] && (c[1].v || c[1].f) ? String(c[1].v || c[1].f).trim() : '';
            const machine = c[2] && (c[2].v || c[2].f) ? String(c[2].v || c[2].f).trim() : '';
            const weight = c[3] && c[3].v !== null && c[3].v !== undefined ? parseFloat(String(c[3].v).replace(',', '.')) : NaN;
            const reps = c[4] && c[4].v !== null && c[4].v !== undefined ? parseInt(String(c[4].v), 10) : NaN;

            if (machine && !isNaN(weight) && !isNaN(reps) && reps > 0) {
              if (!sessionsByDate[dInfo.full]) {
                sessionsByDate[dInfo.full] = { dateInfo: dInfo, sets: [] };
              }
              const currentIdx = sessionsByDate[dInfo.full].sets.length;
              const parsedBiset = parseSetNumberFromOrderText(orderStr) || Math.ceil((currentIdx + 1) / 2);

              sessionsByDate[dInfo.full].sets.push({
                order: orderStr,
                biset: parsedBiset,
                machine,
                weight: Math.round(weight),
                reps: Math.round(reps)
              });

              if (!latestDateObj || dInfo.sortKey >= latestDateObj.sortKey) {
                latestDateObj = dInfo;
              }
            }
          }
        }

        // Banco 2: 4x4 Norueguês (J:P -> c[8..14])
        if (c[8]) {
          const dHiit = parseGvizDateCell(c[8]);
          if (dHiit) {
            const spTiro = parseFloat(String(c[9]?.v ?? c[9]?.f ?? '').replace(',', '.'));
            const spDesc = parseFloat(String(c[10]?.v ?? c[10]?.f ?? '').replace(',', '.'));
            const fcMed = parseInt(String(c[11]?.v ?? c[11]?.f ?? ''), 10);
            const fcFin = parseInt(String(c[12]?.v ?? c[12]?.f ?? ''), 10);
            const hrr = parseInt(String(c[13]?.v ?? c[13]?.f ?? ''), 10);
            if (!isNaN(spTiro) && spTiro > 0) {
              const drop = (!isNaN(fcFin) && !isNaN(hrr)) ? (hrr < 60 ? hrr : Math.max(0, fcFin - hrr)) : null;
              parsedHiit.push({
                dateISO: brDateToISO(dHiit.full),
                speedTiro: spTiro,
                speedDesc: isNaN(spDesc) ? null : spDesc,
                fcMedia: isNaN(fcMed) ? null : fcMed,
                fcFinal: isNaN(fcFin) ? null : fcFin,
                hrr60: isNaN(hrr) ? null : hrr,
                dropBpm: drop
              });
            }
          }
        }

        // Banco 3: Corrida Zona 2 (R:X -> c[16..22], 7 colunas reais)
        if (c[16]) {
          const dZ2 = parseGvizDateCell(c[16]);
          if (dZ2) {
            const dist = parseFloat(String(c[17]?.v ?? c[17]?.f ?? '').replace(',', '.'));
            const timeMin = parseFloat(String(c[18]?.v ?? c[18]?.f ?? '').replace(',', '.'));
            const pace = String(c[19]?.v ?? c[19]?.f ?? '').trim();
            const fc = parseInt(String(c[20]?.v ?? c[20]?.f ?? ''), 10);
            const fcMax = parseInt(String(c[21]?.v ?? c[21]?.f ?? ''), 10);
            const speed = (!isNaN(dist) && dist > 0 && !isNaN(timeMin) && timeMin > 0)
              ? Number((dist / (timeMin / 60)).toFixed(1))
              : null;
            if (!isNaN(dist) && dist > 0) {
              parsedZ2.push({
                dateISO: brDateToISO(dZ2.full),
                dist,
                timeMin: isNaN(timeMin) ? null : timeMin,
                pace,
                speed,
                fc: isNaN(fc) ? null : fc,
                fcMax: isNaN(fcMax) ? null : fcMax
              });
            }
          }
        }
      });

      dashboardData.hypertrophySessions = [];
      Object.keys(sessionsByDate).forEach(fullDateKey => {
        upsertHypertrophySessionInHistory(fullDateKey, sessionsByDate[fullDateKey].sets);
      });
      dashboardData.hiitSessions = mergeByKey([], parsedHiit, 'dateISO');
      dashboardData.z2Sessions = mergeByKey([], parsedZ2, 'dateISO');

      if (latestDateObj && sessionsByDate[latestDateObj.full] && sessionsByDate[latestDateObj.full].sets.length > 0) {
        applyNewLastWorkoutData(latestDateObj.full, sessionsByDate[latestDateObj.full].sets, 'Google Sheets', false);
        updatedFromCloud = true;
        syncSource = 'Google Sheets';
      }
    } catch (gvizErr) {}

    try {
      const bioRows = await fetchGvizTableSafe('Página1', 'A2:H400');
      const parsedBioList = [];
      bioRows.forEach(r => {
        const c = r.c;
        if (!c || !c[0] || !c[1]) return;
        const dBio = parseGvizDateCell(c[0]);
        const isoDate = dBio ? dBio.iso : normalizeToISODate(c[0].v ?? c[0].f ?? '');
        const w = parseFloat(String(c[1].v ?? c[1].f ?? '').replace(',', '.'));
        if (!isoDate || isNaN(w) || w <= 0) return;

        let fatVal = parseFloat(String(c[3]?.v ?? c[3]?.f ?? '').replace('%', '').replace(',', '.'));
        let musVal = parseFloat(String(c[4]?.v ?? c[4]?.f ?? '').replace('%', '').replace(',', '.'));
        if (!isNaN(fatVal) && fatVal > 0 && fatVal < 1) fatVal = Number((fatVal * 100).toFixed(1));
        if (!isNaN(musVal) && musVal > 0 && musVal < 1) musVal = Number((musVal * 100).toFixed(1));

        const bmiVal = parseFloat(String(c[2]?.v ?? c[2]?.f ?? '').replace(',', '.'));
        const rmVal = parseInt(String(c[5]?.v ?? c[5]?.f ?? ''), 10);
        const ageVal = parseInt(String(c[6]?.v ?? c[6]?.f ?? ''), 10);
        const viscVal = parseInt(String(c[7]?.v ?? c[7]?.f ?? ''), 10);

        parsedBioList.push({
          date: isoDate,
          weight: w,
          bmi: isNaN(bmiVal) ? null : bmiVal,
          fat: isNaN(fatVal) ? null : fatVal,
          muscle: isNaN(musVal) ? null : musVal,
          rm: isNaN(rmVal) ? null : rmVal,
          age: isNaN(ageVal) ? null : ageVal,
          visceral: isNaN(viscVal) ? null : viscVal
        });
      });

      if (parsedBioList.length > 0) {
        dashboardData.bioHistory = mergeByKey([], parsedBioList, 'date');
        updatedFromCloud = true;
      }
    } catch (e) {}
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

async function submitToSheets(target, bypassPartialCheck = false) {
  if (inFlightSubmissions[target]) return;

  const payload = buildPayloadForTarget(target);
  if (payload.error) {
    showToast(payload.error);
    return;
  }

  // Confirmação de treino parcial na aba Hipertrofia
  if (target === 'hipertrofia' && !bypassPartialCheck) {
    const { doneSetsCount, totalSetsCount } = getCompletedSetsCount();
    const completedSeriesCount = appState.sets.filter(s => s.completed).length;
    const totalSeriesCount = appState.sets.length;
    if (doneSetsCount > 0 && doneSetsCount < totalSetsCount) {
      openSessionProtectModal(
        'Enviar Treino Parcial?',
        `Você marcou ${doneSetsCount} de ${totalSetsCount} Sets (${completedSeriesCount} de ${totalSeriesCount} séries). Deseja enviar apenas os ${doneSetsCount} Sets concluídos para o Google Sheets agora?`,
        () => submitToSheets('hipertrofia', true),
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
    impedancia: 'btnFinishBio'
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
          showToast(`Registro já confirmado na linha ${result.row} da aba ${payload.sheet} (anti-duplicidade).`);
        } else {
          showToast(`Gravado na linha ${result.row} da aba ${payload.sheet} (${payload.count} registro${payload.count > 1 ? 's' : ''})!`);
        }
      } catch (err) {
        if (err.isNetworkError || err.isServerError) {
          const queue = getPendingSyncQueue();
          queue.push(payload);
          savePendingSyncQueue(queue);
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
      if (target === 'hipertrofia') {
        const completedSets = appState.sets.filter(s => s.completed);
        const dateISO = document.getElementById('workoutDate')?.value || getLocalISODate();
        const dateBR = formatDateBR(dateISO);
        if (completedSets.length > 0) {
          appState.sets.forEach(s => { s.completed = false; });
          appState.collapsedBisets = {};
          applyNewLastWorkoutData(dateBR, completedSets, 'Promoção Pós-Treino', false);
        }
      } else if (target === '4x4') {
        const dateISO = document.getElementById('hiitDate')?.value || getLocalISODate();
        const speedTiro = parseFloat(document.getElementById('hiitSpeedTiro')?.value) || 11.7;
        const speedDesc = parseFloat(document.getElementById('hiitSpeedDesc')?.value) || 8.5;
        const fcMedia = parseInt(document.getElementById('hiitFcMedia')?.value, 10) || 163;
        const fcFinal = parseInt(document.getElementById('hiitFcFinal')?.value, 10) || 164;
        const hrr60 = parseInt(document.getElementById('hiitHrr60')?.value, 10) || 134;
        dashboardData.hiitSessions = mergeByKey(dashboardData.hiitSessions, [{
          dateISO,
          speedTiro,
          speedDesc,
          fcMedia,
          fcFinal,
          hrr60,
          dropBpm: Math.max(0, fcFinal - hrr60)
        }], 'dateISO');
        appState.hiitDirty = false;
        applyHiitAutoSuggestion(true);
        saveCloudHistoryCache();
        renderDashboard();
      } else if (target === 'z2') {
        const dateISO = document.getElementById('z2Date')?.value || getLocalISODate();
        const dist = parseFloat(document.getElementById('z2Dist')?.value) || 5.0;
        const speed = parseFloat(document.getElementById('z2Speed')?.value) || 10.4;
        const fc = parseInt(document.getElementById('z2Fc')?.value, 10) || 138;
        const rawFcMax = document.getElementById('z2FcMax')?.value;
        const fcMax = rawFcMax !== undefined && rawFcMax !== '' ? parseInt(rawFcMax, 10) : null;
        const metrics = computeZone2Metrics(dist, speed);
        dashboardData.z2Sessions = mergeByKey(dashboardData.z2Sessions, [{
          dateISO,
          dist,
          timeMin: metrics.timeMin,
          pace: metrics.paceStr,
          speed,
          fc,
          fcMax: isNaN(fcMax) ? null : fcMax
        }], 'dateISO');
        saveCloudHistoryCache();
        renderDashboard();
      } else if (target === 'impedancia') {
        const dateISO = document.getElementById('bioDate')?.value || getLocalISODate();
        const weight = parseFloat(document.getElementById('bioWeight')?.value) || 77.4;
        const bmi = parseFloat(document.getElementById('bioBmi')?.value) || 24.7;
        const fat = parseFloat(document.getElementById('bioFat')?.value) || 32.0;
        const muscle = parseFloat(document.getElementById('bioMuscle')?.value) || 30.0;
        const rm = parseInt(document.getElementById('bioRm')?.value, 10) || 1577;
        const age = parseInt(document.getElementById('bioAge')?.value, 10) || 35;
        const visceral = parseInt(document.getElementById('bioVisceral')?.value, 10) || 5;
        dashboardData.bioHistory = mergeByKey(dashboardData.bioHistory, [{
          date: dateISO, weight, bmi, fat, muscle, rm, age, visceral
        }], 'date');
        appState.bioDirty = false;
        applyBioAutoFill(true);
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

function buildPayloadForTarget(target) {
  if (target === 'hipertrofia') {
    const spec = SCHEMA_PL40.tables.hipertrofia;
    const completedSets = appState.sets.filter(s => s.completed);
    if (completedSets.length === 0) {
      return { error: 'Marque pelo menos 1 Set como concluído (✓) antes de finalizar o treino.' };
    }
    const dateISO = document.getElementById('workoutDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);

    const rows = completedSets.map((s, idx) => {
      const w = Number(s.weight) || 0;
      const r = Number(s.reps) || 0;
      const ton = w * r;
      const rm = Number((w * (1 + r / 30)).toFixed(1));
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
      schemaVersion: SCHEMA_PL40.version,
      requestId: buildRequestId('hipertrofia', spec.sheet, spec.startCol, rows),
      sheet: spec.sheet,
      startCol: spec.startCol,
      count: rows.length,
      rows,
      tsv
    };
  }

  if (target === '4x4') {
    const spec = SCHEMA_PL40.tables.hiit4x4;
    const dateISO = document.getElementById('hiitDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const speedTiro = parseFloat(document.getElementById('hiitSpeedTiro')?.value) || 11.7;
    const speedDesc = parseFloat(document.getElementById('hiitSpeedDesc')?.value) || 8.5;
    const fcMedia = parseInt(document.getElementById('hiitFcMedia')?.value, 10) || 163;
    const fcFinal = parseInt(document.getElementById('hiitFcFinal')?.value, 10) || 164;
    const hrr60 = parseInt(document.getElementById('hiitHrr60')?.value, 10) || 134;
    const notes = (document.getElementById('hiitNotes')?.value || '').trim();

    const row = [
      dateBR,
      speedTiro,
      speedDesc,
      fcMedia,
      fcFinal,
      hrr60,
      notes
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'hiit4x4',
      schemaVersion: SCHEMA_PL40.version,
      requestId: buildRequestId('hiit4x4', spec.sheet, spec.startCol, [row]),
      sheet: spec.sheet,
      startCol: spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  if (target === 'z2') {
    const spec = SCHEMA_PL40.tables.zona2;
    const dateISO = document.getElementById('z2Date')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const dist = parseFloat(document.getElementById('z2Dist')?.value) || 5.0;
    const speed = parseFloat(document.getElementById('z2Speed')?.value) || 10.4;
    const fcMedia = parseInt(document.getElementById('z2Fc')?.value, 10) || 138;
    const rawFcMax = (document.getElementById('z2FcMax')?.value || '').trim();
    const parsedFcMax = rawFcMax !== '' ? parseInt(rawFcMax, 10) : NaN;
    const fcMax = !isNaN(parsedFcMax) && parsedFcMax > 0 ? parsedFcMax : '';
    const notes = (document.getElementById('z2Notes')?.value || '').trim();
    const metrics = computeZone2Metrics(dist, speed);

    // 7 colunas reais da aba Treinos!R:X: [Data, Distancia, Tempo min, Pace Medio, FC Media, FC Maxima, Observacoes]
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
      schemaVersion: SCHEMA_PL40.version,
      requestId: buildRequestId('zona2', spec.sheet, spec.startCol, [row]),
      sheet: spec.sheet,
      startCol: spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  if (target === 'impedancia') {
    const spec = SCHEMA_PL40.tables.impedancia;
    const dateISO = document.getElementById('bioDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const w = parseFloat(document.getElementById('bioWeight')?.value) || 77.4;
    const bmi = parseFloat(document.getElementById('bioBmi')?.value) || 24.7;
    const fat = parseFloat(document.getElementById('bioFat')?.value) || 32.0;
    const mus = parseFloat(document.getElementById('bioMuscle')?.value) || 30.0;
    const rm = parseInt(document.getElementById('bioRm')?.value, 10) || 1577;
    const age = parseInt(document.getElementById('bioAge')?.value, 10) || 35;
    const visc = parseInt(document.getElementById('bioVisceral')?.value, 10) || 5;

    const row = [
      dateBR,
      w,
      bmi,
      fat,
      mus,
      rm,
      age,
      visc
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'impedancia',
      schemaVersion: SCHEMA_PL40.version,
      requestId: buildRequestId('impedancia', spec.sheet, spec.startCol, [row]),
      sheet: spec.sheet,
      startCol: spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  return { error: 'Destino desconhecido.' };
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
