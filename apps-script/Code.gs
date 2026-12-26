var SCHEMA_PL40 = {
  version: '2.1.0',
  tables: {
    hipertrofia: {
      sheet: 'Treinos',
      startCol: 2,
      minDataRow: 10,
      columns: ['Data', 'Ordem da Serie', 'Exercicio / Maquina', 'Carga (kg)', 'Repeticoes', 'Tonelagem (kg)', '1RM Estimado (kg)']
    },
    hiit4x4: {
      sheet: 'Treinos',
      startCol: 10,
      minDataRow: 10,
      columns: ['Data', 'Pace dos Tiros (km/h)', 'Pace do Descanso (km/h)', 'FC Media (bpm)', 'FC Final 2min (bpm)', 'HRR60 (bpm)', 'Observacoes']
    },
    zona2: {
      sheet: 'Treinos',
      startCol: 18,
      minDataRow: 10,
      columns: ['Data', 'Distancia (km)', 'Tempo (min)', 'Pace Medio', 'FC Media (bpm)', 'FC Maxima (bpm)', 'Observacoes']
    },
    impedancia: {
      sheet: 'Página1',
      startCol: 1,
      minDataRow: 2,
      columns: ['Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat']
    }
  }
};

var FALLBACK_SPREADSHEET_ID = '1Zs3NdqMbK1bcUdnAdmyov8kLkPzQlblV0ISLWox8qQg';
var FALLBACK_BACKUP_FOLDER_ID = '1MHoPaV5hY2wtdUGPoc_MKgkXvGOfB44c';
var USER_PREFS_PROP_KEY = 'PL40_USER_PREFS_V1';

function readUserPrefs_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(USER_PREFS_PROP_KEY);
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function sanitizeUserPrefs_(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  var updatedAt = Number(raw.updatedAt);
  if (!isFinite(updatedAt) || updatedAt <= 0) updatedAt = Date.now();
  var out = { version: 1, updatedAt: Math.round(updatedAt) };

  if (raw.userProfile && typeof raw.userProfile === 'object' && !Array.isArray(raw.userProfile)) {
    out.userProfile = {
      heightCm: Math.round(Number(raw.userProfile.heightCm) || 177),
      birthYear: Math.round(Number(raw.userProfile.birthYear) || 1986),
      restingHr: Math.round(Number(raw.userProfile.restingHr) || 58),
      maxHr: Math.round(Number(raw.userProfile.maxHr) || 185)
    };
  }
  if (raw.machineAxisOverrides && typeof raw.machineAxisOverrides === 'object' && !Array.isArray(raw.machineAxisOverrides)) {
    var validAxes = ['push_h', 'push_v', 'pull_v', 'pull_h', 'quad', 'hip', 'core'];
    var cleanAxes = {};
    var axisKeys = Object.keys(raw.machineAxisOverrides).slice(0, 120);
    for (var i = 0; i < axisKeys.length; i++) {
      var k = String(axisKeys[i] || '').trim().toLowerCase().slice(0, 80);
      var v = String(raw.machineAxisOverrides[axisKeys[i]] || '').trim().toLowerCase();
      if (k && validAxes.indexOf(v) >= 0) cleanAxes[k] = v;
    }
    out.machineAxisOverrides = cleanAxes;
  }
  if (Array.isArray(raw.catalog)) {
    var cleanCat = [];
    for (var c = 0; c < raw.catalog.length && cleanCat.length < 120; c++) {
      var name = String(raw.catalog[c] || '').trim().slice(0, 80);
      if (name && cleanCat.indexOf(name) === -1) cleanCat.push(name);
    }
    if (cleanCat.length > 0) out.catalog = cleanCat;
  }
  if (Array.isArray(raw.customBaseSets)) {
    var cleanBase = [];
    for (var b = 0; b < raw.customBaseSets.length && cleanBase.length < 40; b++) {
      var st = raw.customBaseSets[b];
      if (!st || typeof st !== 'object') continue;
      var m = String(st.machine || '').trim().slice(0, 80);
      if (!m) continue;
      cleanBase.push({
        serie: Number(st.serie) || (cleanBase.length + 1),
        biset: Math.max(1, Number(st.biset) || Math.ceil((cleanBase.length + 1) / 2)),
        axis: String(st.axis || 'Superior').slice(0, 30),
        machine: m,
        weight: Math.max(0, Math.round(Number(st.weight) || 0)),
        reps: Math.max(1, Math.round(Number(st.reps) || 10))
      });
    }
    if (cleanBase.length > 0) out.customBaseSets = cleanBase;
  }
  return out;
}

function getSpreadsheetId_() {
  try {
    var prop = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (prop) return String(prop).trim();
  } catch (e) {}
  return FALLBACK_SPREADSHEET_ID;
}

function getConfiguredApiToken_() {
  try {
    var tok = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
    return tok ? String(tok).trim() : '';
  } catch (e) {
    return '';
  }
}

function constantTimeEqual_(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  var lenA = strA.length;
  var lenB = strB.length;
  var maxLen = Math.max(lenA, lenB);
  var diff = lenA ^ lenB;
  for (var i = 0; i < maxLen; i++) {
    var codeA = i < lenA ? strA.charCodeAt(i) : 0;
    var codeB = i < lenB ? strB.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

function isAuthorized_(providedToken) {
  var expected = getConfiguredApiToken_();
  if (!expected) return false;
  var provided = String(providedToken || '').trim();
  if (!provided) return false;
  return constantTimeEqual_(provided, expected);
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function parseLocaleNumber_(val) {
  if (typeof val === 'number') return isNaN(val) ? NaN : val;
  if (val === null || val === undefined) return NaN;
  var cleaned = String(val).trim().replace('%', '').replace(',', '.');
  if (!cleaned) return NaN;
  return parseFloat(cleaned);
}

function parseLocaleInt_(val) {
  var n = parseLocaleNumber_(val);
  return isNaN(n) ? NaN : Math.round(n);
}

function parseDateToParts_(raw) {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return { y: raw.getFullYear(), m: raw.getMonth() + 1, d: raw.getDate() };
  }
  var s = String(raw || '').trim();
  if (!s) return null;

  var iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return { y: parseInt(iso[1], 10), m: parseInt(iso[2], 10), d: parseInt(iso[3], 10) };
  }
  var br = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (br) {
    var yyyy = parseInt(br[3], 10);
    if (yyyy < 100) yyyy += 2000;
    return { y: yyyy, m: parseInt(br[2], 10), d: parseInt(br[1], 10) };
  }
  return null;
}

function partsToISO_(p) {
  if (!p) return '';
  var mm = (p.m < 10 ? '0' : '') + p.m;
  var dd = (p.d < 10 ? '0' : '') + p.d;
  return p.y + '-' + mm + '-' + dd;
}

function partsToBR_(p) {
  if (!p) return '';
  var mm = (p.m < 10 ? '0' : '') + p.m;
  var dd = (p.d < 10 ? '0' : '') + p.d;
  return dd + '/' + mm + '/' + p.y;
}

function resolveTableSpec_(data) {
  var aliasMap = {
    hipertrofia: 'hipertrofia',
    '4x4': 'hiit4x4',
    hiit4x4: 'hiit4x4',
    z2: 'zona2',
    zona2: 'zona2',
    impedancia: 'impedancia'
  };
  if (data.target && aliasMap[data.target]) {
    var key = aliasMap[data.target];
    return { key: key, spec: SCHEMA_PL40.tables[key] };
  }
  var keys = Object.keys(SCHEMA_PL40.tables);
  for (var i = 0; i < keys.length; i++) {
    var spec = SCHEMA_PL40.tables[keys[i]];
    if (spec.sheet === data.sheet && Number(spec.startCol) === Number(data.startCol)) {
      return { key: keys[i], spec: spec };
    }
  }
  return null;
}

function coerceRowForTable_(tableKey, row) {
  var out = row.slice();
  var dateParts = parseDateToParts_(out[0]);
  if (dateParts) {
    out[0] = new Date(dateParts.y, dateParts.m - 1, dateParts.d);
  }

  var numericIndices = [];
  if (tableKey === 'hipertrofia') {
    numericIndices = [3, 4, 5, 6];
  } else if (tableKey === 'hiit4x4') {
    numericIndices = [1, 2, 3, 4, 5];
  } else if (tableKey === 'zona2') {
    numericIndices = [1, 2, 4, 5];
  } else if (tableKey === 'impedancia') {
    numericIndices = [1, 2, 3, 4, 5, 6, 7];
  }

  for (var i = 0; i < numericIndices.length; i++) {
    var idx = numericIndices[i];
    if (out[idx] === '' || out[idx] === null || out[idx] === undefined) {
      out[idx] = '';
    } else {
      var num = parseLocaleNumber_(out[idx]);
      if (!isNaN(num)) out[idx] = num;
    }
  }

  for (var k = 0; k < out.length; k++) {
    if (typeof out[k] === 'string' && /^[=+\-@\t\r]/.test(out[k])) {
      out[k] = "'" + out[k];
    }
  }
  return out;
}

function findNextWritableRow_(sheet, startCol, minDataRow) {
  var lastSheetRow = Math.max(sheet.getLastRow(), minDataRow);
  var numRows = lastSheetRow - minDataRow + 1;
  if (numRows <= 0) return minDataRow;

  var colValues = sheet.getRange(minDataRow, startCol, numRows, 1).getValues();
  var lastOccupiedOffset = -1;
  for (var i = colValues.length - 1; i >= 0; i--) {
    var cell = colValues[i][0];
    if (cell !== '' && cell !== null && cell !== undefined) {
      lastOccupiedOffset = i;
      break;
    }
  }
  return lastOccupiedOffset >= 0 ? (minDataRow + lastOccupiedOffset + 1) : minDataRow;
}

function handleSyncRead_() {
  var ss = SpreadsheetApp.openById(getSpreadsheetId_());
  var sh = ss.getSheetByName('Treinos');
  if (!sh) {
    return jsonOutput_({ status: 'error', code: 'SHEET_NOT_FOUND', message: 'Aba Treinos nao encontrada.' });
  }
  var startRow = SCHEMA_PL40.tables.hipertrofia.minDataRow;
  var lastRowTreinos = sh.getLastRow();
  var vals = lastRowTreinos >= startRow
    ? sh.getRange(startRow, 2, lastRowTreinos - startRow + 1, 23).getDisplayValues()
    : [];

  var byDateISO = {};
  var allHiit = [];
  var allZ2 = [];

  for (var i = 0; i < vals.length; i++) {
    // 1. Hipertrofia (B:H -> idx 0..6)
    var dHip = parseDateToParts_(vals[i][0]);
    var machine = String(vals[i][2] || '').trim();
    var weight = parseLocaleNumber_(vals[i][3]);
    var reps = parseLocaleInt_(vals[i][4]);
    if (dHip && machine && !isNaN(weight) && !isNaN(reps) && reps > 0) {
      var isoH = partsToISO_(dHip);
      if (!byDateISO[isoH]) {
        byDateISO[isoH] = { dateISO: isoH, dateBR: partsToBR_(dHip), sets: [] };
      }
      byDateISO[isoH].sets.push({
        order: String(vals[i][1] || '').trim(),
        machine: machine,
        weight: weight,
        reps: reps
      });
    }

    // 2. Protocolo 4x4 (J:P -> idx 8..14)
    var dHiit = parseDateToParts_(vals[i][8]);
    var spTiro = parseLocaleNumber_(vals[i][9]);
    if (dHiit && !isNaN(spTiro) && spTiro > 0) {
      var spDesc = parseLocaleNumber_(vals[i][10]);
      var fcMed = parseLocaleInt_(vals[i][11]);
      var fcFin = parseLocaleInt_(vals[i][12]);
      var hrr = parseLocaleInt_(vals[i][13]);
      var drop = (!isNaN(fcFin) && !isNaN(hrr)) ? (hrr < 60 ? hrr : Math.max(0, fcFin - hrr)) : null;
      allHiit.push({
        dateISO: partsToISO_(dHiit),
        rowIndex: startRow + i,
        speedTiro: spTiro,
        speedDesc: isNaN(spDesc) ? null : spDesc,
        fcMedia: isNaN(fcMed) ? null : fcMed,
        fcFinal: isNaN(fcFin) ? null : fcFin,
        hrr60: isNaN(hrr) ? null : hrr,
        dropBpm: drop,
        notes: String(vals[i][14] || '').trim()
      });
    }

    // 3. Corrida Zona 2 (R:X -> idx 16..22, 7 colunas reais)
    var dZ2 = parseDateToParts_(vals[i][16]);
    var distZ = parseLocaleNumber_(vals[i][17]);
    if (dZ2 && !isNaN(distZ) && distZ > 0) {
      var timeMin = parseLocaleNumber_(vals[i][18]);
      var paceStr = String(vals[i][19] || '').trim();
      var fcMedZ = parseLocaleInt_(vals[i][20]);
      var fcMaxZ = parseLocaleInt_(vals[i][21]);
      var speedZ = (!isNaN(timeMin) && timeMin > 0)
        ? Math.round((distZ / (timeMin / 60)) * 10) / 10
        : null;
      allZ2.push({
        dateISO: partsToISO_(dZ2),
        rowIndex: startRow + i,
        dist: distZ,
        timeMin: isNaN(timeMin) ? null : timeMin,
        pace: paceStr,
        speed: speedZ,
        fc: isNaN(fcMedZ) ? null : fcMedZ,
        fcMax: isNaN(fcMaxZ) ? null : fcMaxZ,
        notes: String(vals[i][22] || '').trim()
      });
    }
  }

  // 4. Bioimpedancia (Pagina1!A2:H)
  var shBio = ss.getSheetByName(SCHEMA_PL40.tables.impedancia.sheet) || ss.getSheets()[0];
  var bioStartRow = SCHEMA_PL40.tables.impedancia.minDataRow;
  var lastRowBio = shBio.getLastRow();
  var bioVals = lastRowBio >= bioStartRow
    ? shBio.getRange(bioStartRow, 1, lastRowBio - bioStartRow + 1, 8).getDisplayValues()
    : [];
  var allBio = [];
  for (var j = 0; j < bioVals.length; j++) {
    var dBio = parseDateToParts_(bioVals[j][0]);
    var bw = parseLocaleNumber_(bioVals[j][1]);
    if (dBio && !isNaN(bw) && bw > 0) {
      var bmi = parseLocaleNumber_(bioVals[j][2]);
      var fat = parseLocaleNumber_(bioVals[j][3]);
      var mus = parseLocaleNumber_(bioVals[j][4]);
      var rm = parseLocaleInt_(bioVals[j][5]);
      var age = parseLocaleInt_(bioVals[j][6]);
      var visc = parseLocaleInt_(bioVals[j][7]);
      allBio.push({
        date: partsToISO_(dBio),
        weight: bw,
        bmi: isNaN(bmi) ? null : bmi,
        fat: isNaN(fat) ? null : fat,
        muscle: isNaN(mus) ? null : mus,
        rm: isNaN(rm) ? null : rm,
        age: isNaN(age) ? null : age,
        visceral: isNaN(visc) ? null : visc
      });
    }
  }

  var sortedIsoKeys = Object.keys(byDateISO).sort();
  var allHyp = sortedIsoKeys.map(function(isoKey) {
    return {
      dateISO: isoKey,
      date: byDateISO[isoKey].dateBR,
      sets: byDateISO[isoKey].sets
    };
  });
  var latestEntry = sortedIsoKeys.length > 0 ? byDateISO[sortedIsoKeys[sortedIsoKeys.length - 1]] : null;

  return jsonOutput_({
    status: 'ok',
    schemaVersion: SCHEMA_PL40.version,
    lastDate: latestEntry ? latestEntry.dateBR : '',
    lastDateISO: latestEntry ? latestEntry.dateISO : '',
    lastSets: latestEntry ? latestEntry.sets : [],
    allHypertrophy: allHyp,
    allHiit: allHiit,
    allZ2: allZ2,
    allBio: allBio,
    userPrefs: readUserPrefs_(),
    syncedAt: new Date().toISOString()
  });
}

function doGet(e) {
  try {
    return jsonOutput_({
      status: 'ok',
      ping: true,
      service: 'PulseLift 40 Webhook Ativo',
      schemaVersion: SCHEMA_PL40.version
    });
  } catch (err) {
    return jsonOutput_({
      status: 'error',
      code: 'INTERNAL_ERROR',
      message: err && err.message ? String(err.message) : String(err)
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput_({ status: 'error', code: 'EMPTY_BODY', message: 'Corpo da requisicao vazio.' });
    }

    var data = JSON.parse(e.postData.contents);
    if (!isAuthorized_(data.token)) {
      return jsonOutput_({ status: 'error', code: 'UNAUTHORIZED', message: 'Token invalido.' });
    }

    if (data.action === 'sync') {
      return handleSyncRead_();
    }

    if (data.action === 'fixFormulas') {
      lock.waitLock(15000);
      lockAcquired = true;
      var fixRes = fixSheetFormulasOnce();
      return jsonOutput_({
        status: 'ok',
        action: 'fixFormulas',
        schemaVersion: SCHEMA_PL40.version,
        updatedCount: fixRes.updatedCount,
        updated: fixRes.updated
      });
    }

    if (data.action === 'savePrefs') {
      var cleanPrefs = sanitizeUserPrefs_(data.prefs);
      if (!cleanPrefs) {
        return jsonOutput_({ status: 'error', code: 'INVALID_PREFS', message: 'Objeto prefs invalido.' });
      }
      var serialized = JSON.stringify(cleanPrefs);
      if (serialized.length > 8500) {
        return jsonOutput_({ status: 'error', code: 'PREFS_TOO_LARGE', message: 'Preferencias excedem limite seguro.' });
      }
      lock.waitLock(15000);
      lockAcquired = true;
      var currentPrefs = readUserPrefs_();
      if (!currentPrefs || Number(cleanPrefs.updatedAt) >= Number(currentPrefs.updatedAt || 0)) {
        PropertiesService.getScriptProperties().setProperty(USER_PREFS_PROP_KEY, serialized);
        return jsonOutput_({
          status: 'ok',
          action: 'savePrefs',
          saved: true,
          updatedAt: cleanPrefs.updatedAt
        });
      }
      return jsonOutput_({
        status: 'ok',
        action: 'savePrefs',
        saved: false,
        updatedAt: currentPrefs.updatedAt,
        userPrefs: currentPrefs
      });
    }

    var resolved = resolveTableSpec_(data);
    if (!resolved) {
      return jsonOutput_({ status: 'error', code: 'INVALID_TARGET', message: 'Destino ou coluna inicial fora de SCHEMA_PL40.' });
    }

    var spec = resolved.spec;
    if (!Array.isArray(data.rows) || data.rows.length === 0 || data.rows.length > 100) {
      return jsonOutput_({ status: 'error', code: 'INVALID_ROWS', message: 'rows deve ter entre 1 e 100 linhas.' });
    }

    var expectedCols = spec.columns.length;
    for (var r = 0; r < data.rows.length; r++) {
      if (!Array.isArray(data.rows[r]) || data.rows[r].length !== expectedCols) {
        return jsonOutput_({
          status: 'error',
          code: 'INVALID_COLUMNS',
          message: 'Linha ' + r + ' deve ter exatamente ' + expectedCols + ' colunas para ' + resolved.key + '.'
        });
      }
    }

    lock.waitLock(15000);
    lockAcquired = true;

    // Idempotencia por requestId (TTL 6 horas = 21600 s)
    var cache = null;
    var cacheKey = data.requestId ? ('pl40_req_' + String(data.requestId).slice(0, 120)) : '';
    if (cacheKey) {
      try {
        cache = CacheService.getScriptCache();
        var cachedRow = cache.get(cacheKey);
        if (cachedRow) {
          return jsonOutput_({
            status: 'ok',
            duplicate: true,
            schemaVersion: SCHEMA_PL40.version,
            target: resolved.key,
            sheet: spec.sheet,
            row: parseInt(cachedRow, 10) || 0,
            count: data.rows.length
          });
        }
      } catch (cacheErr) {}
    }

    var ss = SpreadsheetApp.openById(getSpreadsheetId_());
    var sheet = ss.getSheetByName(spec.sheet);
    if (!sheet) {
      return jsonOutput_({ status: 'error', code: 'SHEET_NOT_FOUND', message: 'Aba nao encontrada: ' + spec.sheet });
    }

    var nextRow = findNextWritableRow_(sheet, spec.startCol, spec.minDataRow);
    var coercedRows = data.rows.map(function(row) {
      return coerceRowForTable_(resolved.key, row);
    });

    var targetRange = sheet.getRange(nextRow, spec.startCol, coercedRows.length, expectedCols);
    targetRange.setValues(coercedRows);
    sheet.getRange(nextRow, spec.startCol, coercedRows.length, 1).setNumberFormat('dd/mm/yyyy');

    if (cache && cacheKey) {
      try {
        cache.put(cacheKey, String(nextRow), 21600);
      } catch (cachePutErr) {}
    }

    return jsonOutput_({
      status: 'ok',
      duplicate: false,
      schemaVersion: SCHEMA_PL40.version,
      target: resolved.key,
      sheet: spec.sheet,
      row: nextRow,
      count: coercedRows.length
    });
  } catch (err) {
    return jsonOutput_({
      status: 'error',
      code: 'INTERNAL_ERROR',
      message: err && err.message ? String(err.message) : String(err)
    });
  } finally {
    if (lockAcquired) {
      try { lock.releaseLock(); } catch (relErr) {}
    }
  }
}

function fixSheetFormulasOnce() {
  var ss = SpreadsheetApp.openById(getSpreadsheetId_());
  var updated = [];

  var shDash = ss.getSheetByName('Dashboard');
  if (shDash) {
    var dashLabels = {
      P5: 'MASSA MAGRA (KG)',
      R5: 'EF ZONA 2 (M/BPM)',
      T5: 'PRS ATIVOS'
    };
    Object.keys(dashLabels).forEach(function(a1) {
      var rng = shDash.getRange(a1);
      if (typeof rng.setValue === 'function') {
        rng.setValue(dashLabels[a1]);
        updated.push('Dashboard!' + a1);
      }
    });

    var dashKpis = {
      B6: "=INDEX('Página1'!B2:B, COUNTA('Página1'!B2:B))",
      D6: "=INDEX('Página1'!D2:D, COUNTA('Página1'!D2:D))",
      F6: "=INDEX('Página1'!E2:E, COUNTA('Página1'!E2:E))",
      H6: '=IFERROR(SUM(Treinos!G10:G), 0)',
      J6: '=IFERROR(MAX(Treinos!H10:H), 0)',
      L6: '=IFERROR(COUNTA(Treinos!D10:D), 0)',
      N6: "=INDEX('Página1'!F2:F, COUNTA('Página1'!F2:F))",
      P6: '=IFERROR(ROUND(B6*(F6/100), 2), 0)',
      R6: '=IFERROR(ROUND(AVERAGE(ARRAYFORMULA(IF((ISNUMBER(Treinos!R10:R))*(Treinos!S10:S>0)*(Treinos!T10:T>0)*(Treinos!V10:V>0), (Treinos!S10:S*1000)/(Treinos!T10:T*Treinos!V10:V), ""))), 2), 0)',
      T6: '=IFERROR(COUNTIF(G11:G22, ">0"), 0)'
    };
    Object.keys(dashKpis).forEach(function(a1) {
      shDash.getRange(a1).setFormula(dashKpis[a1]);
      updated.push('Dashboard!' + a1);
    });

    for (var row = 11; row <= 22; row++) {
      shDash.getRange('C' + row).setFormula('=COUNTIF(Treinos!$D$10:$D, B' + row + ')');
      shDash.getRange('D' + row).setFormula('=IFERROR(MAXIFS(Treinos!$E$10:$E, Treinos!$D$10:$D, B' + row + '), 0)');
      shDash.getRange('E' + row).setFormula('=IFERROR(MAXIFS(Treinos!$F$10:$F, Treinos!$D$10:$D, B' + row + ', Treinos!$E$10:$E, D' + row + '), 0)');
      shDash.getRange('F' + row).setFormula('=IFERROR(SUMIFS(Treinos!$G$10:$G, Treinos!$D$10:$D, B' + row + '), 0)');
      shDash.getRange('G' + row).setFormula('=IFERROR(MAXIFS(Treinos!$H$10:$H, Treinos!$D$10:$D, B' + row + '), 0)');
      shDash.getRange('H' + row).setFormula('=IF(D' + row + '=0, "-", IF((D' + row + '<40)*(E' + row + '>=14)+(D' + row + '>=40)*(E' + row + '>=12), (D' + row + '+5)&" kg x 10 reps", D' + row + '&" kg x "&(E' + row + '+1)&" reps"))');
      shDash.getRange('I' + row).setFormula('=IF(D' + row + '=0, 0, IF((D' + row + '<40)*(E' + row + '>=14)+(D' + row + '>=40)*(E' + row + '>=12), ROUND((D' + row + '+5)*(1+10/30), 1), ROUND(D' + row + '*(1+(E' + row + '+1)/30), 1)))');
      updated.push('Dashboard!C' + row + ':I' + row);
    }

    shDash.getRange('C23').setFormula('=IFERROR(SUM(C11:C22), 0)');
    shDash.getRange('F23').setFormula('=IFERROR(SUM(F11:F22), 0)');
    shDash.getRange('G23').setFormula('=IFERROR(AVERAGE(G11:G22), 0)');
    shDash.getRange('I23').setFormula('=IFERROR(AVERAGE(I11:I22), 0)');
    updated.push('Dashboard!C23,F23,G23,I23');
  }

  var shTreinos = ss.getSheetByName('Treinos');
  if (shTreinos) {
    var z2EfLbl = shTreinos.getRange('Y5');
    if (typeof z2EfLbl.setValue === 'function') {
      z2EfLbl.setValue('EF MÉDIA ZONA 2');
      updated.push('Treinos!Y5');
    }

    var treinosKpis = {
      B6: '=IFERROR(SUM(G10:G), 0)',
      D6: '=IFERROR(COUNTA(D10:D), 0)',
      F6: '=IFERROR(SUM(F10:F), 0)',
      H6: '=IFERROR(MAX(H10:H), 0)',
      J6: '=IFERROR(COUNTA(J10:J), 0)',
      L6: '=IFERROR(AVERAGE(N10:N), "-")',
      O6: '=IFERROR(AVERAGE(O10:O), "-")',
      R6: '=IFERROR(SUM(FILTER(S10:S, ISNUMBER(R10:R), S10:S>0)), 0)',
      T6: '=IFERROR(SUM(FILTER(T10:T, ISNUMBER(R10:R), T10:T>0)), 0)',
      V6: '=IFERROR(AVERAGE(FILTER(V10:V, ISNUMBER(R10:R), V10:V>0)), "-")',
      Y6: '=IFERROR(ROUND(AVERAGE(ARRAYFORMULA(IF((ISNUMBER(R10:R))*(S10:S>0)*(T10:T>0)*(V10:V>0), (S10:S*1000)/(T10:T*V10:V), ""))), 2), "-")'
    };
    Object.keys(treinosKpis).forEach(function(a1) {
      shTreinos.getRange(a1).setFormula(treinosKpis[a1]);
      updated.push('Treinos!' + a1);
    });
  }

  return { status: 'ok', updatedCount: updated.length, updated: updated };
}

function createWeeklyBackup() {
  var folderId = '';
  try {
    folderId = PropertiesService.getScriptProperties().getProperty('BACKUP_FOLDER_ID') || '';
  } catch (e) {}
  if (!folderId) folderId = FALLBACK_BACKUP_FOLDER_ID;
  if (!folderId) {
    throw new Error('Configure BACKUP_FOLDER_ID em Script Properties antes de executar backups.');
  }
  var ssFile = DriveApp.getFileById(getSpreadsheetId_());
  var folder = DriveApp.getFolderById(folderId);
  var stamp = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  var backupName = 'Impedancia_BACKUP_' + stamp;
  ssFile.makeCopy(backupName, folder);

  var backups = [];
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (f.getName().indexOf('Impedancia_BACKUP_') === 0) {
      backups.push(f);
    }
  }
  backups.sort(function(a, b) {
    return b.getDateCreated().getTime() - a.getDateCreated().getTime();
  });
  for (var i = 12; i < backups.length; i++) {
    backups[i].setTrashed(true);
  }
  return backupName;
}

function setupWeeklyBackupTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === 'createWeeklyBackup') {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
  ScriptApp.newTrigger('createWeeklyBackup')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(3)
    .create();
  return 'Trigger semanal configurado (Domingos 03:00 BRT).';
}
