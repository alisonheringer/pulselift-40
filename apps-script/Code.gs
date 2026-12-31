// GENERATED FILE: apps-script/Code.gs - edit modules in gas-src/*.gs and run npm run build

// === GAS MODULE: gas-src/01-schema-config.gs ===
// <SCHEMA_PL40:BEGIN>
var SCHEMA_PL40 = {
  "version": "3.0.0",
  "tables": {
    "hipertrofia": {
      "sheet": "Hipertrofia",
      "startCol": 1,
      "minDataRow": 2,
      "idCol": 1,
      "dateCol": 2,
      "columns": [
        "id",
        "Data",
        "Sessao ID",
        "Ordem",
        "Exercicio",
        "Carga (kg)",
        "Reps",
        "RIR",
        "Tonelagem (kg)",
        "e1RM (kg)"
      ]
    },
    "sessoes": {
      "sheet": "Sessoes",
      "startCol": 1,
      "minDataRow": 2,
      "idCol": 1,
      "dateCol": 2,
      "columns": [
        "id",
        "Data",
        "Tipo",
        "Duracao (min)",
        "sRPE (0-10)",
        "Carga sRPE",
        "Observacoes"
      ]
    },
    "hiit4x4": {
      "sheet": "HIIT",
      "startCol": 1,
      "minDataRow": 2,
      "idCol": 1,
      "dateCol": 2,
      "columns": [
        "id",
        "Data",
        "Sessao ID",
        "Vel. tiro",
        "Vel. descanso",
        "FC media",
        "FC pico",
        "FC final",
        "HRR60",
        "HRR60 fonte",
        "HRR60 protocolo",
        "Picos por tiro",
        "Tempo >= 85% FCmax (s)",
        "Fonte FC",
        "Observacoes"
      ]
    },
    "zona2": {
      "sheet": "Zona2",
      "startCol": 1,
      "minDataRow": 2,
      "idCol": 1,
      "dateCol": 2,
      "columns": [
        "id",
        "Data",
        "Sessao ID",
        "Distancia",
        "Tempo",
        "Vel. media",
        "FC media",
        "FC 1a metade",
        "FC 2a metade",
        "Drift (%)",
        "FC max",
        "Tempo em zona (s)",
        "Fonte FC",
        "Observacoes"
      ]
    },
    "impedancia": {
      "sheet": "Impedancia",
      "startCol": 1,
      "minDataRow": 2,
      "idCol": 1,
      "dateCol": 2,
      "columns": [
        "id",
        "Data",
        "Peso (kg)",
        "BMI (IMC)",
        "Body Fat (%)",
        "Muscle (%)",
        "RM (kcal)",
        "Body Age",
        "Visceral Fat"
      ]
    },
    "prontidao": {
      "sheet": "Prontidao",
      "startCol": 1,
      "minDataRow": 2,
      "idCol": 1,
      "dateCol": 2,
      "columns": [
        "id",
        "Data",
        "FC repouso",
        "RMSSD (ms)",
        "Sono (h)",
        "Qualidade do sono 1-5",
        "Dor 1-5",
        "Energia 1-5"
      ]
    }
  },
  "legacyV2": {
    "version": "2.1.0",
    "tables": {
      "hipertrofia": {
        "sheet": "Treinos",
        "startCol": 2,
        "minDataRow": 10,
        "columns": [
          "Data",
          "Ordem da Serie",
          "Exercicio / Maquina",
          "Carga (kg)",
          "Repeticoes",
          "Tonelagem (kg)",
          "1RM Estimado (kg)"
        ]
      },
      "hiit4x4": {
        "sheet": "Treinos",
        "startCol": 10,
        "minDataRow": 10,
        "columns": [
          "Data",
          "Pace dos Tiros (km/h)",
          "Pace do Descanso (km/h)",
          "FC Media (bpm)",
          "FC Final 2min (bpm)",
          "HRR60 (bpm)",
          "Observacoes"
        ]
      },
      "zona2": {
        "sheet": "Treinos",
        "startCol": 18,
        "minDataRow": 10,
        "columns": [
          "Data",
          "Distancia (km)",
          "Tempo (min)",
          "Pace Medio",
          "FC Media (bpm)",
          "FC Maxima (bpm)",
          "Observacoes"
        ]
      },
      "impedancia": {
        "sheet": "Página1",
        "startCol": 1,
        "minDataRow": 2,
        "columns": [
          "Data",
          "Peso (kg)",
          "BMI (IMC)",
          "Body Fat (%)",
          "Muscle (%)",
          "RM (kcal)",
          "Body Age",
          "Visceral Fat"
        ]
      }
    }
  }
};
// <SCHEMA_PL40:END>

var FALLBACK_SPREADSHEET_ID = '';
var FALLBACK_BACKUP_FOLDER_ID = '';
var FALLBACK_GARMIN_FOLDER_ID = '';
var API_ENABLED_PROP_KEY = 'PL40_API_ENABLED';
var MAX_POST_PAYLOAD_BYTES = 131072;
var AUTH_FAIL_WINDOW_SEC = 300;
var AUTH_FAIL_MAX_ATTEMPTS = 15;
var AUTH_FAIL_CACHE_KEY = 'pl40_auth_fail_count';
var USER_PREFS_PROP_KEY = 'PL40_USER_PREFS_V1';
var GARMIN_SYNC_WATERMARK_PROP_KEY = 'PL40_GARMIN_LAST_SYNC_MS';
var SCHEMA_VERSION_PROP_KEY = 'SCHEMA_VERSION';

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
    var rawSex = String(raw.userProfile.sex || 'M').trim().toUpperCase();
    var wf = Math.round(Number(raw.userProfile.weeklyForcaTarget));
    var wh = Math.round(Number(raw.userProfile.weeklyHiitTarget));
    var wz = Math.round(Number(raw.userProfile.weeklyZ2MinTarget));
    out.userProfile = {
      heightCm: Math.round(Number(raw.userProfile.heightCm) || 177),
      birthYear: Math.round(Number(raw.userProfile.birthYear) || 1986),
      restingHr: Math.round(Number(raw.userProfile.restingHr) || 51),
      maxHr: Math.round(Number(raw.userProfile.maxHr) || 192),
      sex: rawSex === 'F' ? 'F' : 'M',
      weeklyForcaTarget: (isFinite(wf) && wf >= 1 && wf <= 7) ? wf : 3,
      weeklyHiitTarget: (isFinite(wh) && wh >= 0 && wh <= 7) ? wh : 1,
      weeklyZ2MinTarget: (isFinite(wz) && wz >= 30 && wz <= 600) ? wz : 150
    };
  }
  if (raw.machineAxisOverrides && typeof raw.machineAxisOverrides === 'object' && !Array.isArray(raw.machineAxisOverrides)) {
    var validAxes = ['push_h', 'push_v', 'pull_v', 'pull_h', 'arms', 'quad', 'hip', 'calves', 'core'];
    var cleanAxes = {};
    var axisKeys = Object.keys(raw.machineAxisOverrides).slice(0, 120);
    for (var i = 0; i < axisKeys.length; i++) {
      var k = String(axisKeys[i] || '').trim().toLowerCase().slice(0, 80);
      var v = String(raw.machineAxisOverrides[axisKeys[i]] || '').trim().toLowerCase();
      if (k && validAxes.indexOf(v) >= 0) cleanAxes[k] = v;
    }
    out.machineAxisOverrides = cleanAxes;
  }
  if (raw.machineTypeOverrides && typeof raw.machineTypeOverrides === 'object' && !Array.isArray(raw.machineTypeOverrides)) {
    var validTypes = ['machine', 'free', 'bodyweight'];
    var cleanTypes = {};
    var typeKeys = Object.keys(raw.machineTypeOverrides).slice(0, 120);
    for (var ti = 0; ti < typeKeys.length; ti++) {
      var tk = String(typeKeys[ti] || '').trim().toLowerCase().slice(0, 80);
      var tv = String(raw.machineTypeOverrides[typeKeys[ti]] || '').trim().toLowerCase();
      if (tk && validTypes.indexOf(tv) >= 0) cleanTypes[tk] = tv;
    }
    out.machineTypeOverrides = cleanTypes;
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
  if (raw.dashboardHipLens === 'evo' || raw.dashboardHipLens === 'tech') {
    out.dashboardHipLens = raw.dashboardHipLens;
  }
  if (raw.dashboardCardioLens === 'vo2' || raw.dashboardCardioLens === '4x4' || raw.dashboardCardioLens === 'z2') {
    out.dashboardCardioLens = raw.dashboardCardioLens;
  }
  if (raw.dashboardBioLens === 'evo' || raw.dashboardBioLens === 'kg' || raw.dashboardBioLens === 'pct') {
    out.dashboardBioLens = raw.dashboardBioLens;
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

function getGarminFolderId_() {
  try {
    var prop = PropertiesService.getScriptProperties().getProperty('GARMIN_FOLDER_ID');
    if (prop) return String(prop).trim();
  } catch (e) {}
  return FALLBACK_GARMIN_FOLDER_ID;
}

function getConfiguredApiToken_() {
  try {
    var tok = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
    return tok ? String(tok).trim() : '';
  } catch (e) {
    return '';
  }
}

function getActiveSchemaVersion_(ss) {
  try {
    var prop = PropertiesService.getScriptProperties().getProperty(SCHEMA_VERSION_PROP_KEY);
    if (prop && String(prop).trim().indexOf('3.') === 0) {
      return String(prop).trim();
    }
  } catch (e) {}
  if (ss && typeof ss.getSheetByName === 'function' && ss.getSheetByName(SCHEMA_PL40.tables.hipertrofia.sheet)) {
    return SCHEMA_PL40.version;
  }
  return SCHEMA_PL40.legacyV2 ? SCHEMA_PL40.legacyV2.version : '2.1.0';
}

function generateGasUuid_() {
  try {
    if (typeof Utilities !== 'undefined' && typeof Utilities.getUuid === 'function') {
      return Utilities.getUuid();
    }
  } catch (e) {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    var r = (Math.random() * 16) | 0;
    var v = c === 'x' ? r : ((r & 3) | 8);
    return v.toString(16);
  });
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

function isApiEnabled_() {
  try {
    var val = PropertiesService.getScriptProperties().getProperty(API_ENABLED_PROP_KEY);
    if (val === null || val === undefined) return true;
    var normalized = String(val).trim().toLowerCase();
    if (normalized === '0' || normalized === 'false') return false;
  } catch (e) {}
  return true;
}

function getAuthFailureCount_() {
  try {
    if (typeof CacheService === 'undefined' || !CacheService || typeof CacheService.getScriptCache !== 'function') {
      return 0;
    }
    var cache = CacheService.getScriptCache();
    if (!cache || typeof cache.get !== 'function') return 0;
    var raw = cache.get(AUTH_FAIL_CACHE_KEY);
    var count = parseInt(String(raw || '0'), 10);
    return (isFinite(count) && count > 0) ? count : 0;
  } catch (e) {
    return 0;
  }
}

function isAuthRateLimited_() {
  return getAuthFailureCount_() >= AUTH_FAIL_MAX_ATTEMPTS;
}

function recordAuthFailure_() {
  try {
    if (typeof CacheService === 'undefined' || !CacheService || typeof CacheService.getScriptCache !== 'function') {
      return 0;
    }
    var cache = CacheService.getScriptCache();
    if (!cache || typeof cache.get !== 'function' || typeof cache.put !== 'function') return 0;
    var current = parseInt(String(cache.get(AUTH_FAIL_CACHE_KEY) || '0'), 10);
    var next = ((isFinite(current) && current > 0) ? current : 0) + 1;
    cache.put(AUTH_FAIL_CACHE_KEY, String(next), AUTH_FAIL_WINDOW_SEC);
    return next;
  } catch (e) {
    return 0;
  }
}

function clearAuthFailures_() {
  try {
    if (typeof CacheService === 'undefined' || !CacheService || typeof CacheService.getScriptCache !== 'function') {
      return;
    }
    var cache = CacheService.getScriptCache();
    if (!cache) return;
    if (typeof cache.remove === 'function') {
      cache.remove(AUTH_FAIL_CACHE_KEY);
    } else if (typeof cache.put === 'function') {
      cache.put(AUTH_FAIL_CACHE_KEY, '0', 1);
    }
  } catch (e) {}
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

function escapeFormulaCell_(val) {
  if (typeof val === 'string' && /^[=+\-@\t\r]/.test(val)) {
    return "'" + val;
  }
  return val;
}

// === GAS MODULE: gas-src/02-storage-v3.gs ===
function normalizeTableKey_(rawKey) {
  var aliasMap = {
    hipertrofia: 'hipertrofia',
    sessoes: 'sessoes',
    '4x4': 'hiit4x4',
    hiit: 'hiit4x4',
    hiit4x4: 'hiit4x4',
    z2: 'zona2',
    zona2: 'zona2',
    impedancia: 'impedancia',
    prontidao: 'prontidao'
  };
  var k = String(rawKey || '').trim().toLowerCase();
  return aliasMap[k] || '';
}

function resolveTableSpec_(data, schemaVersion) {
  var useV3 = String(schemaVersion || '').indexOf('3.') === 0;
  var tables = useV3 ? SCHEMA_PL40.tables : SCHEMA_PL40.legacyV2.tables;
  var normalized = normalizeTableKey_(data.target);
  if (normalized && tables[normalized]) {
    return { key: normalized, spec: tables[normalized], isV3: useV3 };
  }
  var keys = Object.keys(tables);
  for (var i = 0; i < keys.length; i++) {
    var spec = tables[keys[i]];
    if (spec.sheet === data.sheet && Number(spec.startCol) === Number(data.startCol)) {
      return { key: keys[i], spec: spec, isV3: useV3 };
    }
  }
  return null;
}

function coerceRowForTable_(tableKey, row, schemaVersion) {
  var out = row.slice();
  var v3Spec = SCHEMA_PL40.tables[tableKey];
  var isV3 = String(schemaVersion || '').indexOf('3.') === 0 || (v3Spec && out.length === v3Spec.columns.length);

  if (isV3) {
    var rawId = String(out[0] === null || out[0] === undefined ? '' : out[0]).trim();
    out[0] = rawId || generateGasUuid_();
    var v3DateParts = parseDateToParts_(out[1]);
    if (v3DateParts) {
      out[1] = new Date(v3DateParts.y, v3DateParts.m - 1, v3DateParts.d);
    }

    var v3Numeric = [];
    if (tableKey === 'hipertrofia') {
      v3Numeric = [5, 6, 7, 8, 9];
    } else if (tableKey === 'sessoes') {
      v3Numeric = [3, 4, 5];
    } else if (tableKey === 'hiit4x4') {
      v3Numeric = [3, 4, 5, 6, 7, 8, 12];
    } else if (tableKey === 'zona2') {
      v3Numeric = [3, 4, 5, 6, 7, 8, 9, 10, 11];
    } else if (tableKey === 'impedancia') {
      v3Numeric = [2, 3, 4, 5, 6, 7, 8];
    } else if (tableKey === 'prontidao') {
      v3Numeric = [2, 3, 4, 5, 6, 7];
    }

    for (var vi = 0; vi < v3Numeric.length; vi++) {
      var vIdx = v3Numeric[vi];
      if (out[vIdx] === '' || out[vIdx] === null || out[vIdx] === undefined) {
        out[vIdx] = '';
      } else {
        var vNum = parseLocaleNumber_(out[vIdx]);
        if (!isNaN(vNum)) out[vIdx] = vNum;
      }
    }

    for (var vk = 0; vk < out.length; vk++) {
      out[vk] = escapeFormulaCell_(out[vk]);
    }
    return out;
  }

  // Legacy v2 coercion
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
    out[k] = escapeFormulaCell_(out[k]);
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

function upsertTableRowsV3_(ss, tableKey, rawRows) {
  var spec = SCHEMA_PL40.tables[tableKey];
  if (!spec) {
    return { errorCode: 'INVALID_TARGET', message: 'Tabela fora de SCHEMA_PL40: ' + tableKey };
  }
  var sheet = ss.getSheetByName(spec.sheet);
  if (!sheet) {
    return { errorCode: 'SHEET_NOT_FOUND', message: 'Aba nao encontrada: ' + spec.sheet };
  }

  var expectedCols = spec.columns.length;
  var minDataRow = spec.minDataRow || 2;
  var idToRow = {};
  var lastRow = sheet.getLastRow();
  if (lastRow >= minDataRow) {
    var existingIds = sheet.getRange(minDataRow, 1, lastRow - minDataRow + 1, 1).getValues();
    for (var e = 0; e < existingIds.length; e++) {
      var eid = String(existingIds[e][0] === null || existingIds[e][0] === undefined ? '' : existingIds[e][0]).trim();
      if (eid) idToRow[eid] = minDataRow + e;
    }
  }

  // Deduplicate incoming rows by id (last wins) while coercing
  var dedupedOrder = [];
  var dedupedById = {};
  for (var i = 0; i < rawRows.length; i++) {
    var coerced = coerceRowForTable_(tableKey, rawRows[i], SCHEMA_PL40.version);
    var rid = String(coerced[0]).trim();
    if (!Object.prototype.hasOwnProperty.call(dedupedById, rid)) {
      dedupedOrder.push(rid);
    }
    dedupedById[rid] = coerced;
  }

  var toInsert = [];
  var updatedCount = 0;
  var firstAffectedRow = 0;

  for (var u = 0; u < dedupedOrder.length; u++) {
    var rowId = dedupedOrder[u];
    var rowData = dedupedById[rowId];
    if (idToRow[rowId]) {
      var targetRowNum = idToRow[rowId];
      sheet.getRange(targetRowNum, 1, 1, expectedCols).setValues([rowData]);
      sheet.getRange(targetRowNum, 2, 1, 1).setNumberFormat('dd/mm/yyyy');
      if (!firstAffectedRow) firstAffectedRow = targetRowNum;
      updatedCount++;
    } else {
      toInsert.push(rowData);
    }
  }

  if (toInsert.length > 0) {
    var nextRow = findNextWritableRow_(sheet, 1, minDataRow);
    sheet.getRange(nextRow, 1, toInsert.length, expectedCols).setValues(toInsert);
    sheet.getRange(nextRow, 2, toInsert.length, 1).setNumberFormat('dd/mm/yyyy');
    if (!firstAffectedRow) firstAffectedRow = nextRow;
  }

  return {
    sheet: spec.sheet,
    row: firstAffectedRow,
    inserted: toInsert.length,
    updated: updatedCount,
    count: dedupedOrder.length
  };
}

function deleteTableRowsV3_(ss, tableKey, rawIds) {
  var spec = SCHEMA_PL40.tables[tableKey];
  if (!spec) {
    return { errorCode: 'INVALID_TARGET', message: 'Tabela fora de SCHEMA_PL40: ' + tableKey };
  }
  var sheet = ss.getSheetByName(spec.sheet);
  if (!sheet) {
    return { errorCode: 'SHEET_NOT_FOUND', message: 'Aba nao encontrada: ' + spec.sheet };
  }

  var idSet = {};
  var requestedIds = [];
  if (Array.isArray(rawIds)) {
    for (var i = 0; i < rawIds.length; i++) {
      var cleanId = String(rawIds[i] === null || rawIds[i] === undefined ? '' : rawIds[i]).trim();
      if (cleanId && !Object.prototype.hasOwnProperty.call(idSet, cleanId)) {
        idSet[cleanId] = true;
        requestedIds.push(cleanId);
      }
    }
  }
  if (requestedIds.length === 0 || requestedIds.length > 50) {
    return { errorCode: 'INVALID_ID', message: 'Informe entre 1 e 50 ids validos para exclusao.' };
  }

  var minDataRow = spec.minDataRow || 2;
  var lastRow = sheet.getLastRow();
  var matchedRows = [];
  var deletedIds = [];

  if (lastRow >= minDataRow) {
    var existingIds = sheet.getRange(minDataRow, 1, lastRow - minDataRow + 1, 1).getValues();
    for (var r = 0; r < existingIds.length; r++) {
      var eid = String(existingIds[r][0] === null || existingIds[r][0] === undefined ? '' : existingIds[r][0]).trim();
      if (eid && Object.prototype.hasOwnProperty.call(idSet, eid)) {
        matchedRows.push({ rowNum: minDataRow + r, id: eid });
      }
    }
  }

  // Delete bottom-up so earlier row indices never shift
  matchedRows.sort(function(a, b) { return b.rowNum - a.rowNum; });
  for (var m = 0; m < matchedRows.length; m++) {
    sheet.deleteRow(matchedRows[m].rowNum);
    deletedIds.push(matchedRows[m].id);
  }

  return {
    sheet: spec.sheet,
    deleted: deletedIds.length,
    notFound: Math.max(0, requestedIds.length - deletedIds.length),
    deletedIds: deletedIds
  };
}

function batchDeleteTableRowsV3_(ss, normalizedOps) {
  // Pre-validate every target sheet before mutating any sheet (all-or-nothing guard)
  for (var v = 0; v < normalizedOps.length; v++) {
    var vOp = normalizedOps[v];
    var vSpec = SCHEMA_PL40.tables[vOp.target];
    if (!vSpec) {
      return { errorCode: 'INVALID_TARGET', message: 'Tabela fora de SCHEMA_PL40: ' + String(vOp.target || '') };
    }
    var vSheet = ss.getSheetByName(vSpec.sheet);
    if (!vSheet) {
      return { errorCode: 'SHEET_NOT_FOUND', message: 'Aba nao encontrada: ' + vSpec.sheet };
    }
  }

  var results = [];
  var deletedTotal = 0;
  var notFoundTotal = 0;
  for (var i = 0; i < normalizedOps.length; i++) {
    var op = normalizedOps[i];
    var res = deleteTableRowsV3_(ss, op.target, op.ids);
    if (res.errorCode) {
      return res;
    }
    var opDeleted = typeof res.deleted === 'number' ? res.deleted : 0;
    var opNotFound = typeof res.notFound === 'number' ? res.notFound : 0;
    deletedTotal += opDeleted;
    notFoundTotal += opNotFound;
    results.push({
      target: op.target,
      sheet: res.sheet,
      deleted: opDeleted,
      notFound: opNotFound,
      deletedIds: res.deletedIds || []
    });
  }

  if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') {
    SpreadsheetApp.flush();
  }

  return {
    deletedTotal: deletedTotal,
    notFoundTotal: notFoundTotal,
    results: results
  };
}

function updateTableRowV3_(ss, tableKey, idRaw, rawRow) {
  var spec = SCHEMA_PL40.tables[tableKey];
  if (!spec) {
    return { errorCode: 'INVALID_TARGET', message: 'Tabela fora de SCHEMA_PL40: ' + tableKey };
  }
  var rowId = String(idRaw === null || idRaw === undefined ? '' : idRaw).trim();
  if (!rowId) {
    return { errorCode: 'INVALID_ID', message: 'id obrigatorio para updateRow.' };
  }
  var expectedCols = spec.columns.length;
  if (!Array.isArray(rawRow) || rawRow.length !== expectedCols) {
    return {
      errorCode: 'INVALID_COLUMNS',
      message: 'Linha deve ter exatamente ' + expectedCols + ' colunas para ' + tableKey + '.'
    };
  }
  var sheet = ss.getSheetByName(spec.sheet);
  if (!sheet) {
    return { errorCode: 'SHEET_NOT_FOUND', message: 'Aba nao encontrada: ' + spec.sheet };
  }

  var minDataRow = spec.minDataRow || 2;
  var lastRow = sheet.getLastRow();
  var targetRowNum = 0;
  if (lastRow >= minDataRow) {
    var existingIds = sheet.getRange(minDataRow, 1, lastRow - minDataRow + 1, 1).getValues();
    for (var r = 0; r < existingIds.length; r++) {
      var eid = String(existingIds[r][0] === null || existingIds[r][0] === undefined ? '' : existingIds[r][0]).trim();
      if (eid === rowId) {
        targetRowNum = minDataRow + r;
        break;
      }
    }
  }
  if (!targetRowNum) {
    return { errorCode: 'ROW_NOT_FOUND', message: 'Registro nao encontrado para id: ' + rowId };
  }

  var rowCopy = rawRow.slice();
  rowCopy[0] = rowId;
  var coerced = coerceRowForTable_(tableKey, rowCopy, SCHEMA_PL40.version);
  sheet.getRange(targetRowNum, 1, 1, expectedCols).setValues([coerced]);
  sheet.getRange(targetRowNum, 2, 1, 1).setNumberFormat('dd/mm/yyyy');

  return {
    sheet: spec.sheet,
    row: targetRowNum,
    id: rowId,
    updated: 1
  };
}

function downconvertV3RowToV2_(tableKey, row) {
  var dParts = parseDateToParts_(row[1]);
  var dateStr = dParts ? partsToBR_(dParts) : row[1];
  if (tableKey === 'hipertrofia') {
    return [dateStr, row[3], row[4], row[5], row[6], row[8], row[9]];
  }
  if (tableKey === 'hiit4x4') {
    return [dateStr, row[3], row[4], row[5], row[7], row[8], row[14]];
  }
  if (tableKey === 'zona2') {
    var speed = parseLocaleNumber_(row[5]);
    var paceStr = '';
    if (!isNaN(speed) && speed > 0) {
      var secPerKm = Math.round(3600 / speed);
      var pm = Math.floor(secPerKm / 60);
      var ps = secPerKm % 60;
      paceStr = pm + ':' + (ps < 10 ? '0' : '') + ps + ' min/km';
    }
    return [dateStr, row[3], row[4], paceStr, row[6], row[10], row[13]];
  }
  if (tableKey === 'impedancia') {
    return [dateStr, row[2], row[3], row[4], row[5], row[6], row[7], row[8]];
  }
  return null;
}

function readSheetRows_(sheet, minDataRow, numCols) {
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < minDataRow) return [];
  return sheet.getRange(minDataRow, 1, lastRow - minDataRow + 1, numCols).getValues();
}

function getUtf8ByteLength_(str) {
  var text = String(str || '');
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.newBlob === 'function') {
      return Utilities.newBlob(text).getBytes().length;
    }
  } catch (e) {}
  try {
    return unescape(encodeURIComponent(text)).length;
  } catch (e2) {
    return text.length;
  }
}

// === GAS MODULE: gas-src/03-sync-and-migration.gs ===
function handleSyncReadV3_(ss, sinceRaw) {
  var sinceISO = (typeof sinceRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sinceRaw.trim()))
    ? sinceRaw.trim()
    : '';
  var allHypMap = {};
  var latestIsoAll = '';
  /** @type {{ dateISO: string, dateBR: string, sessionId: string, sets: Array<any> } | null} */
  var latestHypEntryAll = null;
  var hipRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.hipertrofia.sheet), 2, SCHEMA_PL40.tables.hipertrofia.columns.length);
  for (var i = 0; i < hipRows.length; i++) {
    var rowId = String(hipRows[i][0] || '').trim();
    var dHip = parseDateToParts_(hipRows[i][1]);
    var machine = String(hipRows[i][4] || '').trim();
    var weight = parseLocaleNumber_(hipRows[i][5]);
    var reps = parseLocaleInt_(hipRows[i][6]);
    var rirVal = parseLocaleNumber_(hipRows[i][7]);
    if (dHip && machine && !isNaN(weight) && !isNaN(reps) && reps > 0) {
      var isoH = partsToISO_(dHip);
      var setObj = {
        id: rowId || ('hip_' + i),
        sessionId: String(hipRows[i][2] || '').trim(),
        order: String(hipRows[i][3] || '').trim(),
        machine: machine,
        weight: weight,
        reps: reps,
        rir: isNaN(rirVal) ? null : rirVal
      };
      if (!latestIsoAll || isoH > latestIsoAll) {
        latestIsoAll = isoH;
        latestHypEntryAll = { dateISO: isoH, dateBR: partsToBR_(dHip), sessionId: String(hipRows[i][2] || '').trim(), sets: [setObj] };
      } else if (isoH === latestIsoAll && latestHypEntryAll) {
        latestHypEntryAll.sets.push(setObj);
      }
      if (sinceISO && isoH < sinceISO) continue;
      if (!allHypMap[isoH]) {
        allHypMap[isoH] = { dateISO: isoH, dateBR: partsToBR_(dHip), sessionId: String(hipRows[i][2] || '').trim(), sets: [] };
      }
      allHypMap[isoH].sets.push(setObj);
    }
  }

  var allSessions = [];
  var sessRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.sessoes.sheet), 2, SCHEMA_PL40.tables.sessoes.columns.length);
  for (var s = 0; s < sessRows.length; s++) {
    var dSess = parseDateToParts_(sessRows[s][1]);
    var tipo = String(sessRows[s][2] || '').trim().toLowerCase();
    if (dSess && tipo) {
      var isoSess = partsToISO_(dSess);
      if (sinceISO && isoSess < sinceISO) continue;
      var dur = parseLocaleNumber_(sessRows[s][3]);
      var srpe = parseLocaleNumber_(sessRows[s][4]);
      var load = parseLocaleNumber_(sessRows[s][5]);
      allSessions.push({
        id: String(sessRows[s][0] || '').trim() || ('sess_' + s),
        dateISO: isoSess,
        type: tipo,
        durationMin: isNaN(dur) ? null : dur,
        srpe: isNaN(srpe) ? null : srpe,
        load: isNaN(load) ? ((!isNaN(dur) && !isNaN(srpe)) ? Math.round(dur * srpe) : null) : load,
        notes: String(sessRows[s][6] || '').trim()
      });
    }
  }

  var allHiit = [];
  var hiitRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.hiit4x4.sheet), 2, SCHEMA_PL40.tables.hiit4x4.columns.length);
  for (var h = 0; h < hiitRows.length; h++) {
    var dHiit = parseDateToParts_(hiitRows[h][1]);
    var spTiro = parseLocaleNumber_(hiitRows[h][3]);
    if (dHiit && !isNaN(spTiro) && spTiro > 0) {
      var isoHiit = partsToISO_(dHiit);
      if (sinceISO && isoHiit < sinceISO) continue;
      var spDesc = parseLocaleNumber_(hiitRows[h][4]);
      var fcMed = parseLocaleInt_(hiitRows[h][5]);
      var fcPico = parseLocaleInt_(hiitRows[h][6]);
      var fcFin = parseLocaleInt_(hiitRows[h][7]);
      var hrr = parseLocaleInt_(hiitRows[h][8]);
      var t85 = parseLocaleInt_(hiitRows[h][12]);
      var drop = (!isNaN(fcFin) && !isNaN(hrr)) ? Math.max(0, fcFin - hrr) : null;
      allHiit.push({
        id: String(hiitRows[h][0] || '').trim() || ('hiit_' + h),
        dateISO: isoHiit,
        sessionId: String(hiitRows[h][2] || '').trim(),
        speedTiro: spTiro,
        speedDesc: isNaN(spDesc) ? null : spDesc,
        fcMedia: isNaN(fcMed) ? null : fcMed,
        fcPico: isNaN(fcPico) ? null : fcPico,
        fcFinal: isNaN(fcFin) ? null : fcFin,
        hrr60: isNaN(hrr) ? null : hrr,
        fonte: String(hiitRows[h][9] || 'manual').trim() || 'manual',
        protocolo: String(hiitRows[h][10] || 'ativo').trim() || 'ativo',
        intervalPeaks: String(hiitRows[h][11] || '').trim(),
        timeAbove85s: isNaN(t85) ? null : t85,
        hrSource: String(hiitRows[h][13] || 'manual').trim() || 'manual',
        dropBpm: drop,
        notes: String(hiitRows[h][14] || '').trim()
      });
    }
  }

  var allZ2 = [];
  var z2Rows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.zona2.sheet), 2, SCHEMA_PL40.tables.zona2.columns.length);
  for (var z = 0; z < z2Rows.length; z++) {
    var dZ2 = parseDateToParts_(z2Rows[z][1]);
    var distZ = parseLocaleNumber_(z2Rows[z][3]);
    if (dZ2 && !isNaN(distZ) && distZ > 0) {
      var isoZ2 = partsToISO_(dZ2);
      if (sinceISO && isoZ2 < sinceISO) continue;
      var timeMin = parseLocaleNumber_(z2Rows[z][4]);
      var speedZ = parseLocaleNumber_(z2Rows[z][5]);
      if (isNaN(speedZ) && !isNaN(timeMin) && timeMin > 0) {
        speedZ = Math.round((distZ / (timeMin / 60)) * 10) / 10;
      }
      var fcMedZ = parseLocaleInt_(z2Rows[z][6]);
      var fc1 = parseLocaleInt_(z2Rows[z][7]);
      var fc2 = parseLocaleInt_(z2Rows[z][8]);
      var drift = parseLocaleNumber_(z2Rows[z][9]);
      var fcMaxZ = parseLocaleInt_(z2Rows[z][10]);
      var tZone = parseLocaleInt_(z2Rows[z][11]);
      var paceStr = '';
      if (!isNaN(speedZ) && speedZ > 0) {
        var spk = Math.round(3600 / speedZ);
        paceStr = Math.floor(spk / 60) + ':' + ((spk % 60) < 10 ? '0' : '') + (spk % 60) + ' min/km';
      }
      allZ2.push({
        id: String(z2Rows[z][0] || '').trim() || ('z2_' + z),
        dateISO: isoZ2,
        sessionId: String(z2Rows[z][2] || '').trim(),
        dist: distZ,
        timeMin: isNaN(timeMin) ? null : timeMin,
        pace: paceStr,
        speed: isNaN(speedZ) ? null : speedZ,
        fc: isNaN(fcMedZ) ? null : fcMedZ,
        fcFirstHalf: isNaN(fc1) ? null : fc1,
        fcSecondHalf: isNaN(fc2) ? null : fc2,
        driftPct: isNaN(drift) ? null : drift,
        fcMax: isNaN(fcMaxZ) ? null : fcMaxZ,
        timeInZoneSec: isNaN(tZone) ? null : tZone,
        hrSource: String(z2Rows[z][12] || 'manual').trim() || 'manual',
        notes: String(z2Rows[z][13] || '').trim()
      });
    }
  }

  var allBio = [];
  var bioRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.impedancia.sheet), 2, SCHEMA_PL40.tables.impedancia.columns.length);
  for (var b = 0; b < bioRows.length; b++) {
    var dBio = parseDateToParts_(bioRows[b][1]);
    var bw = parseLocaleNumber_(bioRows[b][2]);
    if (dBio && !isNaN(bw) && bw > 0) {
      var isoBio = partsToISO_(dBio);
      if (sinceISO && isoBio < sinceISO) continue;
      var bmi = parseLocaleNumber_(bioRows[b][3]);
      var fat = parseLocaleNumber_(bioRows[b][4]);
      var mus = parseLocaleNumber_(bioRows[b][5]);
      var rm = parseLocaleInt_(bioRows[b][6]);
      var age = parseLocaleInt_(bioRows[b][7]);
      var visc = parseLocaleInt_(bioRows[b][8]);
      allBio.push({
        id: String(bioRows[b][0] || '').trim() || ('bio_' + b),
        date: isoBio,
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

  var allReadiness = [];
  var pronRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.prontidao.sheet), 2, SCHEMA_PL40.tables.prontidao.columns.length);
  for (var p = 0; p < pronRows.length; p++) {
    var dPron = parseDateToParts_(pronRows[p][1]);
    if (dPron) {
      var isoPron = partsToISO_(dPron);
      if (sinceISO && isoPron < sinceISO) continue;
      var rhr = parseLocaleInt_(pronRows[p][2]);
      var rmssd = parseLocaleNumber_(pronRows[p][3]);
      var sleepH = parseLocaleNumber_(pronRows[p][4]);
      var sleepQ = parseLocaleInt_(pronRows[p][5]);
      var pain = parseLocaleInt_(pronRows[p][6]);
      var energy = parseLocaleInt_(pronRows[p][7]);
      allReadiness.push({
        id: String(pronRows[p][0] || '').trim() || ('pron_' + p),
        dateISO: isoPron,
        restingHr: isNaN(rhr) ? null : rhr,
        rmssd: isNaN(rmssd) ? null : rmssd,
        sleepHours: isNaN(sleepH) ? null : sleepH,
        sleepQuality: isNaN(sleepQ) ? null : sleepQ,
        soreness: isNaN(pain) ? null : pain,
        energy: isNaN(energy) ? null : energy
      });
    }
  }

  var sortedIsoKeys = Object.keys(allHypMap).sort();
  var allHyp = sortedIsoKeys.map(function(isoKey) {
    return {
      dateISO: isoKey,
      date: allHypMap[isoKey].dateBR,
      sessionId: allHypMap[isoKey].sessionId,
      sets: allHypMap[isoKey].sets
    };
  });
  var latestEntry = latestHypEntryAll || (sortedIsoKeys.length > 0 ? allHypMap[sortedIsoKeys[sortedIsoKeys.length - 1]] : null);

  return jsonOutput_({
    status: 'ok',
    schemaVersion: SCHEMA_PL40.version,
    incremental: Boolean(sinceISO),
    since: sinceISO || null,
    lastDate: latestEntry ? latestEntry.dateBR : '',
    lastDateISO: latestEntry ? latestEntry.dateISO : '',
    lastSets: latestEntry ? latestEntry.sets : [],
    allHypertrophy: allHyp,
    allSessions: allSessions,
    allHiit: allHiit,
    allZ2: allZ2,
    allBio: allBio,
    allReadiness: allReadiness,
    userPrefs: readUserPrefs_(),
    syncedAt: new Date().toISOString()
  });
}

function handleSyncReadV2_(ss) {
  var v2 = SCHEMA_PL40.legacyV2;
  var sh = ss.getSheetByName(v2.tables.hipertrofia.sheet);
  if (!sh) {
    return jsonOutput_({ status: 'error', code: 'SHEET_NOT_FOUND', message: 'Aba Treinos nao encontrada.' });
  }
  var startRow = v2.tables.hipertrofia.minDataRow;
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
  var shBio = ss.getSheetByName(v2.tables.impedancia.sheet) || ss.getSheets()[0];
  var bioStartRow = v2.tables.impedancia.minDataRow;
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
    schemaVersion: v2.version,
    lastDate: latestEntry ? latestEntry.dateBR : '',
    lastDateISO: latestEntry ? latestEntry.dateISO : '',
    lastSets: latestEntry ? latestEntry.sets : [],
    allHypertrophy: allHyp,
    allSessions: [],
    allHiit: allHiit,
    allZ2: allZ2,
    allBio: allBio,
    allReadiness: [],
    userPrefs: readUserPrefs_(),
    syncedAt: new Date().toISOString()
  });
}

function handleSyncRead_(sinceRaw) {
  var ss = SpreadsheetApp.openById(getSpreadsheetId_());
  var activeVersion = getActiveSchemaVersion_(ss);
  if (activeVersion.indexOf('3.') === 0) {
    return handleSyncReadV3_(ss, sinceRaw);
  }
  return handleSyncReadV2_(ss);
}

function migrateToV3_(dryRunInput) {
  var dryRun = (dryRunInput !== false);
  var ss = SpreadsheetApp.openById(getSpreadsheetId_());
  var currentVersion = getActiveSchemaVersion_(ss);
  var v2 = SCHEMA_PL40.legacyV2;
  var shTreinos = ss.getSheetByName(v2.tables.hipertrofia.sheet);
  var shBio = ss.getSheetByName(v2.tables.impedancia.sheet);

  if (currentVersion.indexOf('3.') === 0 && !shTreinos) {
    return {
      status: 'ok',
      action: 'migrateV3',
      dryRun: dryRun,
      alreadyV3: true,
      schemaVersion: currentVersion,
      counts: { hipertrofia: 0, sessoes: 0, hiit4x4: 0, zona2: 0, impedancia: 0, prontidao: 0 }
    };
  }

  var hipOut = [];
  var hiitOut = [];
  var z2Out = [];
  var bioOut = [];
  var sessMap = {};

  if (shTreinos) {
    var startRow = v2.tables.hipertrofia.minDataRow;
    var lastRowT = shTreinos.getLastRow();
    var vals = lastRowT >= startRow
      ? shTreinos.getRange(startRow, 2, lastRowT - startRow + 1, 23).getValues()
      : [];

    for (var i = 0; i < vals.length; i++) {
      // 1. Hipertrofia (B:H -> idx 0..6)
      var dHip = parseDateToParts_(vals[i][0]);
      var machine = String(vals[i][2] || '').trim();
      var weight = parseLocaleNumber_(vals[i][3]);
      var reps = parseLocaleInt_(vals[i][4]);
      if (dHip && machine && !isNaN(weight) && !isNaN(reps) && reps > 0) {
        var isoH = partsToISO_(dHip);
        var sessIdH = 'forca-' + isoH;
        var ton = parseLocaleNumber_(vals[i][5]);
        if (isNaN(ton)) ton = weight * reps;
        var e1rm = parseLocaleNumber_(vals[i][6]);
        if (isNaN(e1rm)) e1rm = Math.round(weight * (1 + reps / 30) * 10) / 10;
        hipOut.push([
          generateGasUuid_(),
          new Date(dHip.y, dHip.m - 1, dHip.d),
          sessIdH,
          escapeFormulaCell_(String(vals[i][1] || '').trim()),
          escapeFormulaCell_(machine),
          weight,
          reps,
          '',
          ton,
          e1rm
        ]);
        if (!sessMap[sessIdH]) {
          sessMap[sessIdH] = [sessIdH, new Date(dHip.y, dHip.m - 1, dHip.d), 'forca', '', '', '', 'Migrado v2'];
        }
      }

      // 2. HIIT 4x4 (J:P -> idx 8..14)
      var dHiit = parseDateToParts_(vals[i][8]);
      var spTiro = parseLocaleNumber_(vals[i][9]);
      if (dHiit && !isNaN(spTiro) && spTiro > 0) {
        var isoHiit = partsToISO_(dHiit);
        var sessIdHiit = 'hiit-' + isoHiit;
        var spDesc = parseLocaleNumber_(vals[i][10]);
        var fcMed = parseLocaleInt_(vals[i][11]);
        var fcFin = parseLocaleInt_(vals[i][12]);
        var hrr = parseLocaleInt_(vals[i][13]);
        var hiitNotes = escapeFormulaCell_(String(vals[i][14] || '').trim());
        hiitOut.push([
          generateGasUuid_(),
          new Date(dHiit.y, dHiit.m - 1, dHiit.d),
          sessIdHiit,
          spTiro,
          isNaN(spDesc) ? '' : spDesc,
          isNaN(fcMed) ? '' : fcMed,
          '',
          isNaN(fcFin) ? '' : fcFin,
          isNaN(hrr) ? '' : hrr,
          'manual',
          'ativo',
          '',
          '',
          'manual',
          hiitNotes
        ]);
        if (!sessMap[sessIdHiit]) {
          sessMap[sessIdHiit] = [sessIdHiit, new Date(dHiit.y, dHiit.m - 1, dHiit.d), 'hiit', '', '', '', 'Migrado v2'];
        }
      }

      // 3. Zona 2 (R:X -> idx 16..22)
      var dZ2 = parseDateToParts_(vals[i][16]);
      var distZ = parseLocaleNumber_(vals[i][17]);
      if (dZ2 && !isNaN(distZ) && distZ > 0) {
        var isoZ2 = partsToISO_(dZ2);
        var sessIdZ2 = 'z2-' + isoZ2;
        var timeMin = parseLocaleNumber_(vals[i][18]);
        var fcMedZ = parseLocaleInt_(vals[i][20]);
        var fcMaxZ = parseLocaleInt_(vals[i][21]);
        var speedZ = (!isNaN(timeMin) && timeMin > 0) ? Math.round((distZ / (timeMin / 60)) * 10) / 10 : '';
        var z2Notes = escapeFormulaCell_(String(vals[i][22] || '').trim());
        z2Out.push([
          generateGasUuid_(),
          new Date(dZ2.y, dZ2.m - 1, dZ2.d),
          sessIdZ2,
          distZ,
          isNaN(timeMin) ? '' : timeMin,
          speedZ,
          isNaN(fcMedZ) ? '' : fcMedZ,
          '',
          '',
          '',
          isNaN(fcMaxZ) ? '' : fcMaxZ,
          '',
          'manual',
          z2Notes
        ]);
        if (!sessMap[sessIdZ2]) {
          sessMap[sessIdZ2] = [sessIdZ2, new Date(dZ2.y, dZ2.m - 1, dZ2.d), 'z2', isNaN(timeMin) ? '' : Math.round(timeMin), '', '', 'Migrado v2'];
        }
      }
    }
  }

  if (shBio) {
    var bioStart = v2.tables.impedancia.minDataRow;
    var lastRowB = shBio.getLastRow();
    var bioVals = lastRowB >= bioStart
      ? shBio.getRange(bioStart, 1, lastRowB - bioStart + 1, 8).getValues()
      : [];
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
        bioOut.push([
          generateGasUuid_(),
          new Date(dBio.y, dBio.m - 1, dBio.d),
          bw,
          isNaN(bmi) ? '' : bmi,
          isNaN(fat) ? '' : fat,
          isNaN(mus) ? '' : mus,
          isNaN(rm) ? '' : rm,
          isNaN(age) ? '' : age,
          isNaN(visc) ? '' : visc
        ]);
      }
    }
  }

  var sessKeys = Object.keys(sessMap).sort();
  var sessOut = sessKeys.map(function(k) { return sessMap[k]; });
  var counts = {
    hipertrofia: hipOut.length,
    sessoes: sessOut.length,
    hiit4x4: hiitOut.length,
    zona2: z2Out.length,
    impedancia: bioOut.length,
    prontidao: 0
  };

  if (dryRun) {
    return {
      status: 'ok',
      action: 'migrateV3',
      dryRun: true,
      currentSchemaVersion: currentVersion,
      targetSchemaVersion: SCHEMA_PL40.version,
      counts: counts
    };
  }

  // Step 1: Weekly backup + explicit pre-v3 copy
  var backupName = '';
  try {
    backupName = createWeeklyBackup();
  } catch (bkErr) {}
  var preCopyName = 'Impedancia_PRE_V3_' + partsToISO_(parseDateToParts_(new Date()));
  try {
    if (typeof DriveApp !== 'undefined' && typeof DriveApp.getFileById === 'function') {
      var folderId = '';
      try { folderId = PropertiesService.getScriptProperties().getProperty('BACKUP_FOLDER_ID') || ''; } catch (e) {}
      if (!folderId) folderId = FALLBACK_BACKUP_FOLDER_ID;
      var fileRef = DriveApp.getFileById(getSpreadsheetId_());
      if (folderId && typeof DriveApp.getFolderById === 'function') {
        fileRef.makeCopy(preCopyName, DriveApp.getFolderById(folderId));
      } else {
        fileRef.makeCopy(preCopyName);
      }
    } else if (typeof ss.copy === 'function') {
      ss.copy(preCopyName);
    }
  } catch (copyErr) {}

  // Step 2 & 3: Create the 6 v3 tabs and populate headers + rows
  var tableDataMap = {
    hipertrofia: hipOut,
    sessoes: sessOut,
    hiit4x4: hiitOut,
    zona2: z2Out,
    impedancia: bioOut,
    prontidao: []
  };
  var tableKeys = Object.keys(SCHEMA_PL40.tables);
  for (var t = 0; t < tableKeys.length; t++) {
    var tKey = tableKeys[t];
    var spec = SCHEMA_PL40.tables[tKey];
    var targetSheet = ss.getSheetByName(spec.sheet);
    if (!targetSheet) {
      targetSheet = ss.insertSheet(spec.sheet);
    }
    targetSheet.getRange(1, 1, 1, spec.columns.length).setValues([spec.columns]);
    if (typeof targetSheet.setFrozenRows === 'function') {
      targetSheet.setFrozenRows(1);
    }
    var dataRows = tableDataMap[tKey];
    if (dataRows && dataRows.length > 0) {
      targetSheet.getRange(2, 1, dataRows.length, spec.columns.length).setValues(dataRows);
      targetSheet.getRange(2, 2, dataRows.length, 1).setNumberFormat('dd/mm/yyyy');
    }
  }

  // Step 4: Rename legacy tabs without deleting anything
  var legacySheets = [];
  if (shTreinos && typeof shTreinos.setName === 'function') {
    shTreinos.setName('Treinos_v2_legacy');
    legacySheets.push('Treinos_v2_legacy');
  }
  if (shBio && typeof shBio.setName === 'function') {
    shBio.setName('Pagina1_v2_legacy');
    legacySheets.push('Pagina1_v2_legacy');
  }

  // Step 5: Persist SCHEMA_VERSION = 3.0.0 and reconcile Dashboard formulas
  PropertiesService.getScriptProperties().setProperty(SCHEMA_VERSION_PROP_KEY, SCHEMA_PL40.version);
  try {
    if (typeof fixSheetFormulasOnce === 'function') fixSheetFormulasOnce();
  } catch (dashErr) {}

  return {
    status: 'ok',
    action: 'migrateV3',
    dryRun: false,
    schemaVersion: SCHEMA_PL40.version,
    backupName: backupName || preCopyName,
    preCopyName: preCopyName,
    counts: counts,
    legacySheets: legacySheets
  };
}

// === GAS MODULE: gas-src/04-handlers.gs ===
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
    if (!isApiEnabled_()) {
      return jsonOutput_({ status: 'error', code: 'API_DISABLED', message: 'API temporariamente desabilitada.' });
    }

    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput_({ status: 'error', code: 'EMPTY_BODY', message: 'Corpo da requisicao vazio.' });
    }

    var rawContents = String(e.postData.contents);
    if (rawContents.length > MAX_POST_PAYLOAD_BYTES || getUtf8ByteLength_(rawContents) > MAX_POST_PAYLOAD_BYTES) {
      return jsonOutput_({ status: 'error', code: 'PAYLOAD_TOO_LARGE', message: 'Payload excede limite seguro.' });
    }

    if (isAuthRateLimited_()) {
      return jsonOutput_({ status: 'error', code: 'RATE_LIMITED', message: 'Muitas tentativas invalidas. Aguarde alguns minutos.' });
    }

    var data = JSON.parse(rawContents);
    if (!data || typeof data !== 'object' || !isAuthorized_(data.token)) {
      recordAuthFailure_();
      return jsonOutput_({ status: 'error', code: 'UNAUTHORIZED', message: 'Token invalido.' });
    }
    clearAuthFailures_();

    if (data.action === 'sync') {
      return handleSyncRead_(data.since);
    }

    if (data.action === 'migrateV3') {
      var isDryRun = (data.dryRun !== false);
      if (!isDryRun) {
        lock.waitLock(30000);
        lockAcquired = true;
      }
      return jsonOutput_(migrateToV3_(isDryRun));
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

    if (data.action === 'syncGarmin') {
      lock.waitLock(30000);
      lockAcquired = true;
      var gSyncRes = syncGarminFromDrive_({
        maxFiles: Number(data.maxFiles) > 0 ? Math.min(80, Math.round(Number(data.maxFiles))) : 25,
        sinceISO: typeof data.sinceISO === 'string' ? data.sinceISO.trim() : '',
        resetWatermark: data.resetWatermark === true
      });
      return jsonOutput_(gSyncRes);
    }

    if (data.action === 'sendDigest') {
      lock.waitLock(15000);
      lockAcquired = true;
      return jsonOutput_(sendWeeklyLongevityDigest({
        dryRun: data.dryRun === true,
        to: typeof data.to === 'string' ? data.to.trim() : ''
      }));
    }

    if (data.action === 'setupDigestTrigger') {
      lock.waitLock(15000);
      lockAcquired = true;
      var trigMsg = setupWeeklyDigestTrigger();
      return jsonOutput_({ status: 'ok', action: 'setupDigestTrigger', message: trigMsg });
    }

    if (data.action === 'savePrefs') {
      var cleanPrefs = sanitizeUserPrefs_(data.prefs);
      if (!cleanPrefs) {
        return jsonOutput_({ status: 'error', code: 'INVALID_PREFS', message: 'Objeto prefs invalido.' });
      }
      var serialized = JSON.stringify(cleanPrefs);
      if (getUtf8ByteLength_(serialized) > 8500) {
        return jsonOutput_({ status: 'error', code: 'PREFS_TOO_LARGE', message: 'Preferencias excedem limite seguro.' });
      }
      lock.waitLock(15000);
      lockAcquired = true;
      var currentPrefs = readUserPrefs_();
      if (!currentPrefs || Number(cleanPrefs.updatedAt) >= Number(currentPrefs.updatedAt || 0)) {
        PropertiesService.getScriptProperties().setProperty(USER_PREFS_PROP_KEY, serialized);
        var dashboardSynced = false;
        var profileChanged = JSON.stringify(cleanPrefs.userProfile || null) !== JSON.stringify((currentPrefs && currentPrefs.userProfile) || null);
        var catalogChanged = JSON.stringify(cleanPrefs.catalog || null) !== JSON.stringify((currentPrefs && currentPrefs.catalog) || null);
        if ((profileChanged || catalogChanged) && typeof SpreadsheetApp !== 'undefined' && typeof fixSheetFormulasOnce === 'function') {
          try {
            fixSheetFormulasOnce();
            dashboardSynced = true;
          } catch (dashErr) {}
        }
        return jsonOutput_({
          status: 'ok',
          action: 'savePrefs',
          saved: true,
          dashboardSynced: dashboardSynced,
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

    if (data.action === 'batchDeleteRows') {
      var rawOps = Array.isArray(data.operations) ? data.operations : [];
      if (rawOps.length === 0 || rawOps.length > 10) {
        return jsonOutput_({ status: 'error', code: 'INVALID_OPERATIONS', message: 'Informe entre 1 e 10 operacoes validas em batchDeleteRows.' });
      }
      var normalizedOps = [];
      var totalRequestedIds = 0;
      for (var oi = 0; oi < rawOps.length; oi++) {
        var rawOp = rawOps[oi];
        if (!rawOp || typeof rawOp !== 'object') {
          return jsonOutput_({ status: 'error', code: 'INVALID_OPERATIONS', message: 'Operacao invalida na posicao ' + oi + '.' });
        }
        var opNormKey = normalizeTableKey_(rawOp.target);
        var opSpec = opNormKey ? SCHEMA_PL40.tables[opNormKey] : null;
        if (!opSpec) {
          return jsonOutput_({ status: 'error', code: 'INVALID_TARGET', message: 'Tabela fora de SCHEMA_PL40: ' + String(rawOp.target || '') });
        }
        var opRawIds = Array.isArray(rawOp.ids) ? rawOp.ids : [];
        var opCleanIds = [];
        var opSeen = {};
        for (var oj = 0; oj < opRawIds.length; oj++) {
          var opCid = String(opRawIds[oj] === null || opRawIds[oj] === undefined ? '' : opRawIds[oj]).trim();
          if (opCid && !Object.prototype.hasOwnProperty.call(opSeen, opCid)) {
            opSeen[opCid] = true;
            opCleanIds.push(opCid);
          }
        }
        if (opCleanIds.length === 0 || opCleanIds.length > 50) {
          return jsonOutput_({ status: 'error', code: 'INVALID_ID', message: 'Informe entre 1 e 50 ids validos por operacao em batchDeleteRows.' });
        }
        totalRequestedIds += opCleanIds.length;
        if (totalRequestedIds > 100) {
          return jsonOutput_({ status: 'error', code: 'INVALID_OPERATIONS', message: 'Limite maximo de 100 ids por lote em batchDeleteRows.' });
        }
        normalizedOps.push({ target: opNormKey, ids: opCleanIds });
      }

      lock.waitLock(15000);
      lockAcquired = true;

      /** @type {GasCache | null} */
      var batchDelCache = null;
      var batchDelCacheKey = data.requestId ? ('pl40_req_' + String(data.requestId).slice(0, 120)) : '';
      if (batchDelCacheKey) {
        try {
          batchDelCache = CacheService.getScriptCache();
          if (batchDelCache.get(batchDelCacheKey)) {
            return jsonOutput_({
              status: 'ok',
              action: 'batchDeleteRows',
              duplicate: true,
              schemaVersion: SCHEMA_PL40.version,
              deletedTotal: 0,
              notFoundTotal: 0,
              results: []
            });
          }
        } catch (bdcErr) {}
      }

      var ssBatchDel = SpreadsheetApp.openById(getSpreadsheetId_());
      var activeVerBatchDel = getActiveSchemaVersion_(ssBatchDel);
      if (activeVerBatchDel.indexOf('3.') !== 0) {
        return jsonOutput_({ status: 'error', code: 'SCHEMA_V3_REQUIRED', message: 'Exclusao em lote por UUID exige planilha migrada para v3.' });
      }
      var batchDelRes = batchDeleteTableRowsV3_(ssBatchDel, normalizedOps);
      if (batchDelRes.errorCode) {
        return jsonOutput_({ status: 'error', code: batchDelRes.errorCode, message: batchDelRes.message });
      }
      if (batchDelCache && batchDelCacheKey) {
        try { batchDelCache.put(batchDelCacheKey, String(batchDelRes.deletedTotal), 21600); } catch (bdcPutErr) {}
      }
      return jsonOutput_({
        status: 'ok',
        action: 'batchDeleteRows',
        schemaVersion: SCHEMA_PL40.version,
        deletedTotal: batchDelRes.deletedTotal,
        notFoundTotal: batchDelRes.notFoundTotal,
        results: batchDelRes.results
      });
    }

    if (data.action === 'deleteRows' || data.action === 'deleteRow') {
      var delNormKey = normalizeTableKey_(data.target);
      var delSpec = delNormKey ? SCHEMA_PL40.tables[delNormKey] : null;
      if (!delSpec) {
        return jsonOutput_({ status: 'error', code: 'INVALID_TARGET', message: 'Tabela fora de SCHEMA_PL40: ' + String(data.target || '') });
      }
      var rawDelIds = Array.isArray(data.ids) ? data.ids : (data.id !== undefined && data.id !== null ? [data.id] : []);
      var cleanDelIds = [];
      for (var di = 0; di < rawDelIds.length; di++) {
        var cid = String(rawDelIds[di] === null || rawDelIds[di] === undefined ? '' : rawDelIds[di]).trim();
        if (cid) cleanDelIds.push(cid);
      }
      if (cleanDelIds.length === 0 || cleanDelIds.length > 50) {
        return jsonOutput_({ status: 'error', code: 'INVALID_ID', message: 'Informe entre 1 e 50 ids validos para exclusao.' });
      }

      lock.waitLock(15000);
      lockAcquired = true;

      /** @type {GasCache | null} */
      var delCache = null;
      var delCacheKey = data.requestId ? ('pl40_req_' + String(data.requestId).slice(0, 120)) : '';
      if (delCacheKey) {
        try {
          delCache = CacheService.getScriptCache();
          if (delCache.get(delCacheKey)) {
            return jsonOutput_({
              status: 'ok',
              action: 'deleteRows',
              duplicate: true,
              schemaVersion: SCHEMA_PL40.version,
              sheet: delSpec.sheet,
              deleted: 0,
              notFound: 0,
              deletedIds: []
            });
          }
        } catch (dcErr) {}
      }

      var ssDel = SpreadsheetApp.openById(getSpreadsheetId_());
      var activeVerDel = getActiveSchemaVersion_(ssDel);
      if (activeVerDel.indexOf('3.') !== 0) {
        return jsonOutput_({ status: 'error', code: 'SCHEMA_V3_REQUIRED', message: 'Exclusao por UUID exige planilha migrada para v3.' });
      }
      var delRes = deleteTableRowsV3_(ssDel, delNormKey, cleanDelIds);
      if (delRes.errorCode) {
        return jsonOutput_({ status: 'error', code: delRes.errorCode, message: delRes.message });
      }
      if (delCache && delCacheKey) {
        try { delCache.put(delCacheKey, String(delRes.deleted), 21600); } catch (dcPutErr) {}
      }
      return jsonOutput_({
        status: 'ok',
        action: 'deleteRows',
        schemaVersion: SCHEMA_PL40.version,
        sheet: delRes.sheet,
        deleted: delRes.deleted,
        notFound: delRes.notFound,
        deletedIds: delRes.deletedIds
      });
    }

    if (data.action === 'updateRow') {
      var updNormKey = normalizeTableKey_(data.target);
      var updSpec = updNormKey ? SCHEMA_PL40.tables[updNormKey] : null;
      if (!updSpec) {
        return jsonOutput_({ status: 'error', code: 'INVALID_TARGET', message: 'Tabela fora de SCHEMA_PL40: ' + String(data.target || '') });
      }
      var updId = String((data.id !== undefined && data.id !== null) ? data.id : (Array.isArray(data.row) ? data.row[0] : '')).trim();
      if (!updId) {
        return jsonOutput_({ status: 'error', code: 'INVALID_ID', message: 'id obrigatorio para updateRow.' });
      }
      if (!Array.isArray(data.row) || data.row.length !== updSpec.columns.length) {
        return jsonOutput_({
          status: 'error',
          code: 'INVALID_COLUMNS',
          message: 'Linha deve ter exatamente ' + updSpec.columns.length + ' colunas para ' + updNormKey + '.'
        });
      }

      lock.waitLock(15000);
      lockAcquired = true;

      /** @type {GasCache | null} */
      var updCache = null;
      var updCacheKey = data.requestId ? ('pl40_req_' + String(data.requestId).slice(0, 120)) : '';
      if (updCacheKey) {
        try {
          updCache = CacheService.getScriptCache();
          var cachedUpdRow = updCache.get(updCacheKey);
          if (cachedUpdRow) {
            return jsonOutput_({
              status: 'ok',
              action: 'updateRow',
              duplicate: true,
              schemaVersion: SCHEMA_PL40.version,
              sheet: updSpec.sheet,
              row: parseInt(cachedUpdRow, 10) || 0,
              id: updId,
              updated: 0
            });
          }
        } catch (ucErr) {}
      }

      var ssUpd = SpreadsheetApp.openById(getSpreadsheetId_());
      var activeVerUpd = getActiveSchemaVersion_(ssUpd);
      if (activeVerUpd.indexOf('3.') !== 0) {
        return jsonOutput_({ status: 'error', code: 'SCHEMA_V3_REQUIRED', message: 'Edicao por UUID exige planilha migrada para v3.' });
      }
      var updRes = updateTableRowV3_(ssUpd, updNormKey, updId, data.row);
      if (updRes.errorCode) {
        return jsonOutput_({ status: 'error', code: updRes.errorCode, message: updRes.message });
      }
      if (updCache && updCacheKey) {
        try { updCache.put(updCacheKey, String(updRes.row), 21600); } catch (ucPutErr) {}
      }
      return jsonOutput_({
        status: 'ok',
        action: 'updateRow',
        schemaVersion: SCHEMA_PL40.version,
        sheet: updRes.sheet,
        row: updRes.row,
        id: updRes.id,
        updated: updRes.updated
      });
    }

    // Batched multi-table write: { rows: { hipertrofia: [...], sessoes: [...] } }
    if (data.rows && typeof data.rows === 'object' && !Array.isArray(data.rows)) {
      var batchKeys = Object.keys(data.rows);
      if (batchKeys.length === 0) {
        return jsonOutput_({ status: 'error', code: 'INVALID_ROWS', message: 'Objeto rows vazio.' });
      }

      var normalizedBatch = [];
      var totalBatchRows = 0;
      for (var bk = 0; bk < batchKeys.length; bk++) {
        var normKey = normalizeTableKey_(batchKeys[bk]);
        var tSpec = normKey ? SCHEMA_PL40.tables[normKey] : null;
        if (!tSpec) {
          return jsonOutput_({ status: 'error', code: 'INVALID_TARGET', message: 'Tabela fora de SCHEMA_PL40: ' + batchKeys[bk] });
        }
        var tRows = data.rows[batchKeys[bk]];
        if (!Array.isArray(tRows) || tRows.length === 0 || tRows.length > 100) {
          return jsonOutput_({ status: 'error', code: 'INVALID_ROWS', message: 'rows.' + normKey + ' deve ter entre 1 e 100 linhas.' });
        }
        for (var tr = 0; tr < tRows.length; tr++) {
          if (!Array.isArray(tRows[tr]) || tRows[tr].length !== tSpec.columns.length) {
            return jsonOutput_({
              status: 'error',
              code: 'INVALID_COLUMNS',
              message: 'Linha ' + tr + ' deve ter exatamente ' + tSpec.columns.length + ' colunas para ' + normKey + '.'
            });
          }
        }
        totalBatchRows += tRows.length;
        normalizedBatch.push({ key: normKey, spec: tSpec, rows: tRows });
      }
      if (totalBatchRows > 200) {
        return jsonOutput_({ status: 'error', code: 'INVALID_ROWS', message: 'Lote excede 200 linhas.' });
      }

      lock.waitLock(15000);
      lockAcquired = true;

      /** @type {GasCache | null} */
      var batchCache = null;
      var batchCacheKey = data.requestId ? ('pl40_req_' + String(data.requestId).slice(0, 120)) : '';
      if (batchCacheKey) {
        try {
          batchCache = CacheService.getScriptCache();
          var cachedBatchRow = batchCache.get(batchCacheKey);
          if (cachedBatchRow) {
            return jsonOutput_({
              status: 'ok',
              duplicate: true,
              schemaVersion: SCHEMA_PL40.version,
              sheet: normalizedBatch[0].spec.sheet,
              row: parseInt(cachedBatchRow, 10) || 0,
              count: totalBatchRows
            });
          }
        } catch (bcErr) {}
      }

      var ssBatch = SpreadsheetApp.openById(getSpreadsheetId_());
      var activeVerBatch = getActiveSchemaVersion_(ssBatch);
      var batchResults = {};
      var primaryRow = 0;
      var primarySheet = normalizedBatch[0].spec.sheet;

      if (activeVerBatch.indexOf('3.') === 0) {
        for (var bi = 0; bi < normalizedBatch.length; bi++) {
          var entry = normalizedBatch[bi];
          var upRes = upsertTableRowsV3_(ssBatch, entry.key, entry.rows);
          if (upRes.errorCode) {
            return jsonOutput_({ status: 'error', code: upRes.errorCode, message: upRes.message });
          }
          batchResults[entry.key] = upRes;
          if (!primaryRow && typeof upRes.row === 'number') {
            primaryRow = upRes.row;
            if (upRes.sheet) primarySheet = upRes.sheet;
          }
        }
      } else {
        // Transition safety: if sheet is still v2, down-convert supported v3 tables to v2
        for (var dj = 0; dj < normalizedBatch.length; dj++) {
          var dEntry = normalizedBatch[dj];
          var v2Spec = SCHEMA_PL40.legacyV2.tables[dEntry.key];
          if (!v2Spec) continue;
          var v2Sheet = ssBatch.getSheetByName(v2Spec.sheet);
          if (!v2Sheet) {
            return jsonOutput_({ status: 'error', code: 'SHEET_NOT_FOUND', message: 'Aba nao encontrada: ' + v2Spec.sheet });
          }
          var v2Coerced = dEntry.rows.map(function(row) {
            var converted = downconvertV3RowToV2_(dEntry.key, row);
            return coerceRowForTable_(dEntry.key, converted, SCHEMA_PL40.legacyV2.version);
          });
          var v2Next = findNextWritableRow_(v2Sheet, v2Spec.startCol, v2Spec.minDataRow);
          v2Sheet.getRange(v2Next, v2Spec.startCol, v2Coerced.length, v2Spec.columns.length).setValues(v2Coerced);
          v2Sheet.getRange(v2Next, v2Spec.startCol, v2Coerced.length, 1).setNumberFormat('dd/mm/yyyy');
          batchResults[dEntry.key] = { sheet: v2Spec.sheet, row: v2Next, inserted: v2Coerced.length, updated: 0, count: v2Coerced.length };
          if (!primaryRow) {
            primaryRow = v2Next;
            primarySheet = v2Spec.sheet;
          }
        }
      }

      if (batchCache && batchCacheKey) {
        try { batchCache.put(batchCacheKey, String(primaryRow), 21600); } catch (bcPutErr) {}
      }

      return jsonOutput_({
        status: 'ok',
        duplicate: false,
        schemaVersion: activeVerBatch,
        sheet: primarySheet,
        row: primaryRow,
        count: totalBatchRows,
        results: batchResults
      });
    }

    // Single-table array write (v3 or v2 transition compatible)
    var ss = SpreadsheetApp.openById(getSpreadsheetId_());
    var activeVer = getActiveSchemaVersion_(ss);
    var requestedVer = String(data.schemaVersion || '');
    var useV3Single = activeVer.indexOf('3.') === 0 && (requestedVer.indexOf('3.') === 0 || (Array.isArray(data.rows) && data.rows[0] && SCHEMA_PL40.tables[normalizeTableKey_(data.target)] && data.rows[0].length === SCHEMA_PL40.tables[normalizeTableKey_(data.target)].columns.length));
    var resolved = resolveTableSpec_(data, useV3Single ? SCHEMA_PL40.version : SCHEMA_PL40.legacyV2.version);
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
    /** @type {GasCache | null} */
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
            schemaVersion: resolved.isV3 ? SCHEMA_PL40.version : SCHEMA_PL40.legacyV2.version,
            target: resolved.key,
            sheet: spec.sheet,
            row: parseInt(cachedRow, 10) || 0,
            count: data.rows.length
          });
        }
      } catch (cacheErr) {}
    }

    if (resolved.isV3) {
      var upsertResult = upsertTableRowsV3_(ss, resolved.key, data.rows);
      if (upsertResult.errorCode) {
        return jsonOutput_({ status: 'error', code: upsertResult.errorCode, message: upsertResult.message });
      }
      if (cache && cacheKey) {
        try { cache.put(cacheKey, String(upsertResult.row), 21600); } catch (cpErr) {}
      }
      return jsonOutput_({
        status: 'ok',
        duplicate: false,
        schemaVersion: SCHEMA_PL40.version,
        target: resolved.key,
        sheet: upsertResult.sheet,
        row: upsertResult.row,
        inserted: upsertResult.inserted,
        updated: upsertResult.updated,
        count: upsertResult.count
      });
    }

    var sheet = ss.getSheetByName(spec.sheet);
    if (!sheet) {
      return jsonOutput_({ status: 'error', code: 'SHEET_NOT_FOUND', message: 'Aba nao encontrada: ' + spec.sheet });
    }

    var nextRow = findNextWritableRow_(sheet, spec.startCol, spec.minDataRow);
    var resolvedKey = resolved.key;
    var coercedRows = data.rows.map(function(row) {
      return coerceRowForTable_(resolvedKey, row, SCHEMA_PL40.legacyV2.version);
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
      schemaVersion: SCHEMA_PL40.legacyV2.version,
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

// === GAS MODULE: gas-src/05-dashboard-and-backup.gs ===
function resolveDashboardProfileMetrics_() {
  var prefs = (typeof readUserPrefs_ === 'function') ? readUserPrefs_() : null;
  var up = (prefs && prefs.userProfile) ? prefs.userProfile : {};
  var hCm = Number(up.heightCm) || 177;
  var hM = Math.max(1.2, Math.min(2.3, hCm / 100));
  var birthYear = Number(up.birthYear) || 1986;
  var age = Math.max(18, Math.min(95, (new Date()).getFullYear() - birthYear));
  var rhr = Number(up.restingHr) || 51;
  var maxHr = Number(up.maxHr) || Math.round(208 - 0.7 * age);
  var hrr = Math.max(40, maxHr - rhr);
  return {
    heightSq: Number((hM * hM).toFixed(4)),
    z2Min: Math.round(rhr + 0.60 * hrr),
    z2Max: Math.round(rhr + 0.70 * hrr)
  };
}

function syncDashboardMachineRows_(ss, shDash) {
  /** @type {{ machineCount: number, endRow: number, totalRow: number, added: Array<string> }} */
  var defaultResult = { machineCount: 12, endRow: 22, totalRow: 23, added: [] };
  if (!shDash || typeof shDash.getRange !== 'function') return defaultResult;
  var maxScan = 45;
  try {
    if (typeof shDash.getLastRow === 'function') {
      var lr = Number(shDash.getLastRow()) || 0;
      if (lr >= 11) maxScan = Math.min(45, Math.max(25, lr));
    }
  } catch (e) {}

  var colBRange = shDash.getRange('B11:B' + maxScan);
  if (!colBRange || typeof colBRange.getValues !== 'function') return defaultResult;
  var colBVals = colBRange.getValues();
  if (!Array.isArray(colBVals) || colBVals.length === 0) return defaultResult;

  var totalRow = 23;
  var foundTotal = false;
  /** @type {Array<string>} */
  var existing = [];
  /** @type {Record<string, boolean>} */
  var seen = {};
  for (var i = 0; i < colBVals.length; i++) {
    var cellText = String(colBVals[i] && colBVals[i][0] !== undefined ? colBVals[i][0] : '').trim();
    var upper = cellText.toUpperCase();
    if (upper.indexOf('TOTAL') === 0) {
      totalRow = 11 + i;
      foundTotal = true;
      break;
    }
    if (cellText) {
      existing.push(cellText);
      seen[cellText.toLowerCase()] = true;
    }
  }

  var baseCount = foundTotal ? Math.max(12, totalRow - 11) : Math.max(12, existing.length);
  if (!foundTotal) totalRow = 11 + baseCount;

  /** @type {Array<string>} */
  var candidates = [];
  var prefs = (typeof readUserPrefs_ === 'function') ? readUserPrefs_() : null;
  if (prefs && Array.isArray(prefs.catalog)) {
    for (var c = 0; c < prefs.catalog.length; c++) {
      var cname = String(prefs.catalog[c] || '').trim();
      if (cname) candidates.push(cname);
    }
  }
  if (ss && typeof ss.getSheetByName === 'function' && typeof readSheetRows_ === 'function') {
    var shHip = ss.getSheetByName(SCHEMA_PL40.tables.hipertrofia.sheet);
    var hipRows = shHip ? readSheetRows_(shHip, 2, 5) : [];
    for (var h = 0; h < hipRows.length; h++) {
      var hname = String(hipRows[h][4] || '').trim();
      if (hname) candidates.push(hname);
    }
  }

  /** @type {Array<string>} */
  var extra = [];
  var maxMachines = 30;
  for (var k = 0; k < candidates.length && (baseCount + extra.length) < maxMachines; k++) {
    var cand = candidates[k];
    var low = cand.toLowerCase();
    if (!seen[low] && cand.toUpperCase().indexOf('TOTAL') !== 0) {
      seen[low] = true;
      extra.push(cand);
    }
  }

  if (existing.length > 0 && extra.length > 0 && typeof shDash.insertRowsBefore === 'function') {
    shDash.insertRowsBefore(totalRow, extra.length);
    var insertEnd = totalRow + extra.length - 1;
    var nameMatrix = [];
    for (var m = 0; m < extra.length; m++) nameMatrix.push([escapeFormulaCell_(extra[m])]);
    var targetRange = shDash.getRange('B' + totalRow + ':B' + insertEnd);
    if (targetRange && typeof targetRange.setValues === 'function') {
      targetRange.setValues(nameMatrix);
    } else {
      for (var mi = 0; mi < extra.length; mi++) {
        shDash.getRange('B' + (totalRow + mi)).setValue(escapeFormulaCell_(extra[mi]));
      }
    }
    var newCount = baseCount + extra.length;
    return { machineCount: newCount, endRow: 10 + newCount, totalRow: 11 + newCount, added: extra };
  }

  return { machineCount: baseCount, endRow: 10 + baseCount, totalRow: 11 + baseCount, added: [] };
}

function buildDashboardV3Formulas_(machineCountInput) {
  var pm = resolveDashboardProfileMetrics_();
  var count = (typeof machineCountInput === 'number' && machineCountInput >= 12 && machineCountInput <= 30)
    ? Math.round(machineCountInput)
    : 12;
  var endRow = 10 + count;
  var kpis = {
    B6: '=IFERROR(INDEX(Impedancia!C2:C, COUNTA(Impedancia!C2:C)), 0)',
    D6: '=IFERROR(INDEX(Impedancia!E2:E, COUNTA(Impedancia!E2:E)), 0)',
    F6: '=IFERROR(INDEX(Impedancia!F2:F, COUNTA(Impedancia!F2:F)), 0)',
    H6: '=IFERROR(SUM(Hipertrofia!I2:I), 0)',
    J6: '=IFERROR(MAX(Hipertrofia!J2:J), 0)',
    L6: '=IFERROR(COUNTA(Hipertrofia!E2:E), 0)',
    N6: '=IFERROR(INDEX(Impedancia!G2:G, COUNTA(Impedancia!G2:G)), 0)',
    P6: '=IFERROR(ROUND(B6*(F6/100), 2), 0)',
    R6: '=IFERROR(ROUND(AVERAGE(ARRAYFORMULA(IF((ISNUMBER(Zona2!D2:D))*(Zona2!D2:D>0)*(Zona2!E2:E>0)*(Zona2!G2:G>0), (Zona2!D2:D*1000)/(Zona2!E2:E*Zona2!G2:G), ""))), 2), 0)',
    T6: '=IFERROR(COUNTIF(G11:G' + endRow + ', ">0"), 0)',
    V6: '=IFERROR(ROUND((B6*(1-(D6/100)))/' + pm.heightSq + ', 2), 0)',
    X6: '=IFERROR(ROUND(100*COUNTIFS(Zona2!G2:G, ">=' + pm.z2Min + '", Zona2!G2:G, "<=' + pm.z2Max + '")/COUNTIF(Zona2!G2:G, ">0"), 0), 0)',
    Z6: '=IFERROR(INDEX(FILTER(HIIT!H2:H-HIIT!I2:I, ISNUMBER(HIIT!H2:H), ISNUMBER(HIIT!I2:I), HIIT!H2:H>0, HIIT!I2:I>0), COUNTA(FILTER(HIIT!I2:I, ISNUMBER(HIIT!H2:H), ISNUMBER(HIIT!I2:I), HIIT!H2:H>0, HIIT!I2:I>0))), 0)',
    AB6: '=IFERROR(INDEX(FILTER(HIIT!D2:D, ISNUMBER(HIIT!D2:D), HIIT!D2:D>0), COUNTA(FILTER(HIIT!D2:D, ISNUMBER(HIIT!D2:D), HIIT!D2:D>0))), 0)'
  };
  var progMatrix = [];
  for (var row = 11; row <= endRow; row++) {
    progMatrix.push([
      '=COUNTIF(Hipertrofia!$E$2:$E, B' + row + ')',
      '=IFERROR(MAXIFS(Hipertrofia!$F$2:$F, Hipertrofia!$E$2:$E, B' + row + '), 0)',
      '=IFERROR(MAXIFS(Hipertrofia!$G$2:$G, Hipertrofia!$E$2:$E, B' + row + ', Hipertrofia!$F$2:$F, D' + row + '), 0)',
      '=IFERROR(SUMIFS(Hipertrofia!$I$2:$I, Hipertrofia!$E$2:$E, B' + row + '), 0)',
      '=IFERROR(MAXIFS(Hipertrofia!$J$2:$J, Hipertrofia!$E$2:$E, B' + row + '), 0)',
      '=IF(D' + row + '=0, "-", IF(E' + row + '>=12, (D' + row + '+5)&" kg x 8 reps", D' + row + '&" kg x "&MIN(12, E' + row + '+2)&" reps"))',
      '=IF(D' + row + '=0, 0, IF(E' + row + '>=12, ROUND((D' + row + '+5)*(1+8/30), 1), ROUND(D' + row + '*(1+MIN(12, E' + row + '+2)/30), 1)))'
    ]);
  }
  return { kpis: kpis, progMatrix: progMatrix, endRow: endRow };
}

function writeCellMap_(sh, cellMap, asValue, sheetPrefix, updated) {
  var keys = Object.keys(cellMap);
  for (var i = 0; i < keys.length; i++) {
    var a1 = keys[i];
    var rng = sh.getRange(a1);
    if (asValue) {
      if (typeof rng.setValue === 'function') { rng.setValue(cellMap[a1]); updated.push(sheetPrefix + '!' + a1); }
    } else {
      rng.setFormula(cellMap[a1]);
      updated.push(sheetPrefix + '!' + a1);
    }
  }
}

function writeFormulaMatrix_(sh, rangeA1, matrix, updated) {
  var rng = sh.getRange(rangeA1);
  if (rng && typeof rng.setFormulas === 'function') {
    rng.setFormulas(matrix);
    updated.push('Dashboard!' + rangeA1);
    return;
  }
  var cols = ['C', 'D', 'E', 'F', 'G', 'H', 'I'];
  for (var r = 0; r < matrix.length; r++) {
    var rNum = 11 + r;
    for (var c = 0; c < cols.length; c++) sh.getRange(cols[c] + rNum).setFormula(matrix[r][c]);
    updated.push('Dashboard!C' + rNum + ':I' + rNum);
  }
}

function fixSheetFormulasOnce() {
  var ss = SpreadsheetApp.openById(getSpreadsheetId_());
  var activeVersion = getActiveSchemaVersion_(ss);
  var isV3 = activeVersion.indexOf('3.') === 0;
  var updated = [];

  var shDash = ss.getSheetByName('Dashboard');
  /** @type {{ machineCount: number, endRow: number, totalRow: number, added: Array<string> }} */
  var machineSync = { machineCount: 12, endRow: 22, totalRow: 23, added: [] };
  if (shDash) {
    var dashLabels = { P5: 'MASSA MUSCULAR ESQ. (KG)', R5: 'EF ZONA 2 (M/BPM)', T5: 'PRS ATIVOS' };
    if (isV3) {
      if (typeof shDash.getMaxColumns === 'function' && typeof shDash.insertColumnsAfter === 'function') {
        var curCols = shDash.getMaxColumns();
        if (curCols > 0 && curCols < 29) shDash.insertColumnsAfter(curCols, 29 - curCols);
      }
      dashLabels.V5 = 'FFMI (KG/M2)';
      dashLabels.X5 = 'ZONA 2 REAL (%)';
      dashLabels.Z5 = 'HRR60 ULTIMO (BPM)';
      dashLabels.AB5 = 'VEL 4X4 ULTIMA (KM/H)';
    }
    writeCellMap_(shDash, dashLabels, true, 'Dashboard', updated);

    if (isV3) {
      machineSync = syncDashboardMachineRows_(ss, shDash);
      if (machineSync.added.length > 0) {
        var addedStart = machineSync.endRow - machineSync.added.length + 1;
        updated.push('Dashboard!B' + addedStart + ':B' + machineSync.endRow);
      }
      var v3Formulas = buildDashboardV3Formulas_(machineSync.machineCount);
      writeCellMap_(shDash, v3Formulas.kpis, false, 'Dashboard', updated);
      var kpiFmts = { V6: '0.00" kg/m²"', X6: '0"%"', Z6: '0" bpm"', AB6: '0.0" km/h"' };
      var fmtKeys = Object.keys(kpiFmts);
      for (var fk = 0; fk < fmtKeys.length; fk++) { var fr = shDash.getRange(fmtKeys[fk]); if (typeof fr.setNumberFormat === 'function') fr.setNumberFormat(kpiFmts[fmtKeys[fk]]); }
      writeFormulaMatrix_(shDash, 'C11:I' + machineSync.endRow, v3Formulas.progMatrix, updated);
    } else {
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
      writeCellMap_(shDash, dashKpis, false, 'Dashboard', updated);

      var legacyMatrix = [];
      for (var row = 11; row <= 22; row++) {
        legacyMatrix.push([
          '=COUNTIF(Treinos!$D$10:$D, B' + row + ')',
          '=IFERROR(MAXIFS(Treinos!$E$10:$E, Treinos!$D$10:$D, B' + row + '), 0)',
          '=IFERROR(MAXIFS(Treinos!$F$10:$F, Treinos!$D$10:$D, B' + row + ', Treinos!$E$10:$E, D' + row + '), 0)',
          '=IFERROR(SUMIFS(Treinos!$G$10:$G, Treinos!$D$10:$D, B' + row + '), 0)',
          '=IFERROR(MAXIFS(Treinos!$H$10:$H, Treinos!$D$10:$D, B' + row + '), 0)',
          '=IF(D' + row + '=0, "-", IF((D' + row + '<40)*(E' + row + '>=14)+(D' + row + '>=40)*(E' + row + '>=12), (D' + row + '+5)&" kg x 10 reps", D' + row + '&" kg x "&(E' + row + '+1)&" reps"))',
          '=IF(D' + row + '=0, 0, IF((D' + row + '<40)*(E' + row + '>=14)+(D' + row + '>=40)*(E' + row + '>=12), ROUND((D' + row + '+5)*(1+10/30), 1), ROUND(D' + row + '*(1+(E' + row + '+1)/30), 1)))'
        ]);
      }
      writeFormulaMatrix_(shDash, 'C11:I22', legacyMatrix, updated);
    }

    var totRow = machineSync.totalRow;
    var endRow = machineSync.endRow;
    shDash.getRange('C' + totRow).setFormula('=IFERROR(SUM(C11:C' + endRow + '), 0)');
    shDash.getRange('F' + totRow).setFormula('=IFERROR(SUM(F11:F' + endRow + '), 0)');
    shDash.getRange('G' + totRow).setFormula('=IFERROR(AVERAGE(G11:G' + endRow + '), 0)');
    shDash.getRange('I' + totRow).setFormula('=IFERROR(AVERAGE(I11:I' + endRow + '), 0)');
    updated.push('Dashboard!C' + totRow + ',F' + totRow + ',G' + totRow + ',I' + totRow);
  }

  var shTreinos = !isV3 ? ss.getSheetByName('Treinos') : null;
  if (shTreinos) {
    writeCellMap_(shTreinos, { Y5: 'EF MÉDIA ZONA 2' }, true, 'Treinos', updated);
    writeCellMap_(shTreinos, {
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
    }, false, 'Treinos', updated);
  }

  return {
    status: 'ok',
    schemaVersion: activeVersion,
    machineCount: isV3 ? machineSync.machineCount : 12,
    machinesAdded: isV3 ? machineSync.added : [],
    updatedCount: updated.length,
    updated: updated
  };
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
  try {
    if (typeof SpreadsheetApp !== 'undefined' && typeof fixSheetFormulasOnce === 'function') {
      fixSheetFormulasOnce();
    }
  } catch (dashErr) {}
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

function buildWeeklyLongevityDigest_(ss, anchorDateInput) {
  var pm = resolveDashboardProfileMetrics_();
  var prefs = (typeof readUserPrefs_ === 'function') ? readUserPrefs_() : null;
  var up = (prefs && prefs.userProfile) ? prefs.userProfile : {};
  var forcaTarget = Number(up.weeklyForcaTarget) || 3;
  var hiitTarget = (up.weeklyHiitTarget !== undefined && up.weeklyHiitTarget !== null) ? Number(up.weeklyHiitTarget) : 1;
  var z2MinTarget = Number(up.weeklyZ2MinTarget) || 150;

  var isDateObj = anchorDateInput && Object.prototype.toString.call(anchorDateInput) === '[object Date]' && !isNaN(anchorDateInput.getTime());
  var anchor = isDateObj ? anchorDateInput : new Date();
  var anchorUtc = Date.UTC(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  var inLast7d = function(rawDate) {
    var dp = parseDateToParts_(rawDate);
    if (!dp) return false;
    var dUtc = Date.UTC(dp.y, dp.m - 1, dp.d);
    var diff = Math.round((anchorUtc - dUtc) / 86400000);
    return diff >= 0 && diff <= 6;
  };

  var hipRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.hipertrofia.sheet), 2, 10);
  var sessRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.sessoes.sheet), 2, 7);
  var hiitRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.hiit4x4.sheet), 2, 15);
  var z2Rows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.zona2.sheet), 2, 14);
  var bioRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.impedancia.sheet), 2, 9);
  var prontRows = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.prontidao.sheet), 2, 8);

  /** @type {Record<string, boolean>} */
  var hipDates7 = {};
  /** @type {Record<string, { maxW: number, maxRAtW: number }>} */
  var machineStats = {};
  for (var h = 0; h < hipRows.length; h++) {
    var hr = hipRows[h];
    var dpH = parseDateToParts_(hr[1]);
    if (dpH && inLast7d(hr[1])) hipDates7[partsToISO_(dpH)] = true;
    var mName = String(hr[4] || '').trim();
    var mW = parseLocaleNumber_(hr[5]);
    var mR = parseLocaleNumber_(hr[6]);
    if (mName && !isNaN(mW) && mW > 0 && !isNaN(mR) && mR > 0) {
      var cur = machineStats[mName];
      if (!cur || mW > cur.maxW) {
        machineStats[mName] = { maxW: mW, maxRAtW: mR };
      } else if (mW === cur.maxW && mR > cur.maxRAtW) {
        cur.maxRAtW = mR;
      }
    }
  }
  var readyPlus5 = [];
  var mKeys = Object.keys(machineStats);
  for (var mk = 0; mk < mKeys.length; mk++) {
    var st = machineStats[mKeys[mk]];
    if (st.maxRAtW >= 12) readyPlus5.push(mKeys[mk] + ' (' + st.maxW + '->' + (st.maxW + 5) + ' kg)');
  }

  var unloggedGarminForca = 0;
  /** @type {number | null} */
  var latestGvo2 = null;
  for (var s = 0; s < sessRows.length; s++) {
    var sr = sessRows[s];
    var sType = String(sr[2] || '').trim().toLowerCase();
    var sNotes = String(sr[6] || '');
    var gMatch = sNotes.match(/\[GVO2:(\d+(?:[.,]\d+)?)\]/i);
    if (gMatch) {
      var gv = parseFloat(gMatch[1].replace(',', '.'));
      if (isFinite(gv)) latestGvo2 = gv;
    }
    if (sType === 'forca' && inLast7d(sr[1]) && String(sr[0] || '').indexOf('garmin-forca-') === 0) {
      var dpS = parseDateToParts_(sr[1]);
      if (dpS && !hipDates7[partsToISO_(dpS)]) unloggedGarminForca++;
    }
  }

  /** @type {Record<string, boolean>} */
  var hiitDates7 = {};
  /** @type {number | null} */
  var lastHrrDrop = null;
  /** @type {number | null} */
  var lastHiitSpeed = null;
  for (var i = 0; i < hiitRows.length; i++) {
    var ir = hiitRows[i];
    var dpI = parseDateToParts_(ir[1]);
    if (dpI && inLast7d(ir[1])) hiitDates7[partsToISO_(dpI)] = true;
    var spdI = parseLocaleNumber_(ir[3]);
    var fcFin = parseLocaleNumber_(ir[7]);
    var fc60 = parseLocaleNumber_(ir[8]);
    if (!isNaN(spdI) && spdI > 0) lastHiitSpeed = spdI;
    if (!isNaN(fcFin) && fcFin > 0 && !isNaN(fc60) && fc60 > 0) lastHrrDrop = Math.round(fcFin - fc60);
  }

  var z2RealMin7 = 0;
  var z2ThresholdMin7 = 0;
  var z2TotalCount = 0;
  var z2InZoneCount = 0;
  for (var z = 0; z < z2Rows.length; z++) {
    var zr = z2Rows[z];
    var fcZ = parseLocaleNumber_(zr[6]);
    var durZ = parseLocaleNumber_(zr[4]);
    var inZSec = parseLocaleNumber_(zr[11]);
    if (!isNaN(fcZ) && fcZ > 0) {
      z2TotalCount++;
      if (fcZ >= pm.z2Min && fcZ <= pm.z2Max) z2InZoneCount++;
    }
    if (inLast7d(zr[1]) && !isNaN(durZ) && durZ > 0) {
      if (!isNaN(inZSec) && inZSec >= 0) {
        var effM = inZSec / 60;
        z2RealMin7 += effM;
        if (!isNaN(fcZ) && fcZ > pm.z2Max + 5) z2ThresholdMin7 += Math.max(0, durZ - effM);
      } else if (!isNaN(fcZ) && fcZ > pm.z2Max + 5) {
        z2ThresholdMin7 += durZ;
      } else {
        z2RealMin7 += durZ;
      }
    }
  }
  var z2RealPctAll = z2TotalCount > 0 ? Math.round((100 * z2InZoneCount) / z2TotalCount) : null;

  /** @type {number | null} */
  var lastFfmi = null;
  /** @type {number | null} */
  var lastWeight = null;
  for (var b = bioRows.length - 1; b >= 0; b--) {
    var bw = parseLocaleNumber_(bioRows[b][2]);
    var bf = parseLocaleNumber_(bioRows[b][4]);
    if (!isNaN(bw) && bw > 0) {
      lastWeight = bw;
      if (!isNaN(bf) && bf > 0) lastFfmi = Number(((bw * (1 - bf / 100)) / pm.heightSq).toFixed(2));
      break;
    }
  }

  /** @type {number | null} */
  var lastRhr = null;
  for (var p = prontRows.length - 1; p >= 0; p--) {
    var rhrV = parseLocaleNumber_(prontRows[p][2]);
    if (!isNaN(rhrV) && rhrV >= 30 && rhrV <= 120) { lastRhr = Math.round(rhrV); break; }
  }

  var forcaCount7 = Object.keys(hipDates7).length;
  var hiitCount7 = Object.keys(hiitDates7).length;
  var z2Min7 = Math.round(z2RealMin7);
  var z2Lim7 = Math.round(z2ThresholdMin7);

  var lines = [
    'PulseLift 40 — Resumo Semanal de Longevidade 40+',
    'Aneis (7d): Forca ' + forcaCount7 + '/' + forcaTarget + ' | 4x4 HIIT ' + hiitCount7 + '/' + hiitTarget + ' | Zona 2 Real ' + z2Min7 + '/' + z2MinTarget + ' min' + (z2Lim7 > 0 ? ' (+' + z2Lim7 + ' min em Limiar)' : ''),
    'Cardio: Zona 2 Real historica ' + (z2RealPctAll !== null ? z2RealPctAll + '%' : '-') + ' (alvo ' + pm.z2Min + '-' + pm.z2Max + ' bpm) | VO2 Garmin ' + (latestGvo2 !== null ? latestGvo2.toFixed(1) : '-') + ' | HRR60 ultimo ' + (lastHrrDrop !== null ? lastHrrDrop + ' bpm' : '-') + ' | 4x4 ' + (lastHiitSpeed !== null ? lastHiitSpeed.toFixed(1) + ' km/h' : '-'),
    'Corpo & Prontidao: Peso ' + (lastWeight !== null ? lastWeight.toFixed(1) + ' kg' : '-') + ' | FFMI ' + (lastFfmi !== null ? lastFfmi.toFixed(2) + ' kg/m2' : '-') + ' | FC repouso ' + (lastRhr !== null ? lastRhr + ' bpm' : '-'),
    'Prontas para +5 kg (8 reps): ' + (readyPlus5.length > 0 ? readyPlus5.slice(0, 6).join(', ') : 'nenhuma pendente')
  ];
  if (unloggedGarminForca > 0) {
    lines.push('Atencao: ' + unloggedGarminForca + ' treino(s) de forca do Garmin nos ultimos 7d sem series lancadas no app.');
  }

  var htmlRows = lines.slice(1).map(function(l) {
    return '<li style="margin:6px 0;color:#1f2937;font-size:14px;">' + l + '</li>';
  }).join('');
  var htmlBody = '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;padding:16px;border:1px solid #e5e7eb;border-radius:12px;">'
    + '<h2 style="margin:0 0 12px;color:#111827;font-size:18px;">PulseLift 40 &bull; Resumo Semanal</h2>'
    + '<ul style="padding-left:18px;margin:0;">' + htmlRows + '</ul>'
    + '</div>';

  return {
    subject: 'PulseLift 40 • Resumo Semanal (' + forcaCount7 + '/' + forcaTarget + ' Forca • ' + z2Min7 + 'm Z2)',
    textBody: lines.join('\n'),
    htmlBody: htmlBody,
    metrics: {
      forcaCount7: forcaCount7,
      forcaTarget: forcaTarget,
      hiitCount7: hiitCount7,
      hiitTarget: hiitTarget,
      z2RealMin7: z2Min7,
      z2ThresholdMin7: z2Lim7,
      z2RealPctAll: z2RealPctAll,
      latestGvo2: latestGvo2,
      lastHrrDrop: lastHrrDrop,
      lastFfmi: lastFfmi,
      lastRhr: lastRhr,
      readyPlus5Count: readyPlus5.length,
      unloggedGarminForca: unloggedGarminForca
    }
  };
}

function sendWeeklyLongevityDigest(opts) {
  var cfg = (opts && typeof opts === 'object') ? opts : {};
  var ss = SpreadsheetApp.openById(getSpreadsheetId_());
  var digest = buildWeeklyLongevityDigest_(ss, cfg.anchorDate || new Date());
  var props = PropertiesService.getScriptProperties();
  var recipient = String(cfg.to || props.getProperty('DIGEST_EMAIL') || '').trim();
  if (!recipient && typeof Session !== 'undefined' && Session && typeof Session.getEffectiveUser === 'function') {
    try { recipient = String(Session.getEffectiveUser().getEmail() || '').trim(); } catch (e) {}
  }
  if (cfg.dryRun === true) {
    return { status: 'ok', action: 'sendDigest', dryRun: true, recipient: recipient || null, digest: digest };
  }
  if (!recipient) {
    return { status: 'error', code: 'NO_RECIPIENT', message: 'Configure DIGEST_EMAIL em Script Properties para enviar o resumo semanal.' };
  }
  MailApp.sendEmail({
    to: recipient,
    subject: digest.subject,
    body: digest.textBody,
    htmlBody: digest.htmlBody
  });
  return { status: 'ok', action: 'sendDigest', sent: true, recipient: recipient, metrics: digest.metrics };
}

function setupWeeklyDigestTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === 'sendWeeklyLongevityDigest') {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
  ScriptApp.newTrigger('sendWeeklyLongevityDigest')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(8)
    .create();
  return 'Trigger de resumo semanal configurado (Domingos 08:00 BRT).';
}

// === GAS MODULE: gas-src/06-garmin-sync.gs ===
var GAS_FIT_EPOCH_OFFSET_SEC_ = 631065600;
var GAS_FIT_TYPES_ = {
  0x00: { s: 1, sg: false, fl: false, inv: 0xFF },
  0x01: { s: 1, sg: true,  fl: false, inv: 0x7F },
  0x02: { s: 1, sg: false, fl: false, inv: 0xFF },
  0x83: { s: 2, sg: true,  fl: false, inv: 0x7FFF },
  0x84: { s: 2, sg: false, fl: false, inv: 0xFFFF },
  0x85: { s: 4, sg: true,  fl: false, inv: 0x7FFFFFFF },
  0x86: { s: 4, sg: false, fl: false, inv: 0xFFFFFFFF },
  0x88: { s: 4, sg: true,  fl: true,  inv: 0xFFFFFFFF },
  0x0A: { s: 1, sg: false, fl: false, inv: 0x00 },
  0x8B: { s: 2, sg: false, fl: false, inv: 0x0000 },
  0x8C: { s: 4, sg: false, fl: false, inv: 0x00000000 },
  0x0D: { s: 1, sg: false, fl: false, inv: 0xFF }
};

function fitTsToBrtPartsGas_(fitTs) {
  var ts = Number(fitTs);
  if (!isFinite(ts) || ts < 100000000) return null;
  var dt = new Date((ts + GAS_FIT_EPOCH_OFFSET_SEC_ - 180 * 60) * 1000);
  if (isNaN(dt.getTime())) return null;
  var y = dt.getUTCFullYear();
  var m = dt.getUTCMonth() + 1;
  var d = dt.getUTCDate();
  var hh = dt.getUTCHours();
  var mm = dt.getUTCMinutes();
  var dateISO = y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  var dateBR = (d < 10 ? '0' : '') + d + '/' + (m < 10 ? '0' : '') + m + '/' + y;
  var timeHHMM = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  return { dateISO: dateISO, dateBR: dateBR, timeHHMM: timeHHMM, hour: hh, minute: mm };
}

function decodeFitFieldGas_(view, bytes, offset, size, baseType, le) {
  if (offset + size > bytes.length || size <= 0) return null;
  var low = baseType & 0x1F;
  if (baseType === 0x07 || low === 7) {
    var end = offset;
    var lim = offset + size;
    while (end < lim && bytes[end] !== 0) end++;
    if (end <= offset) return null;
    var s = '';
    for (var c = offset; c < end; c++) s += String.fromCharCode(bytes[c]);
    return s.trim() || null;
  }
  var spec = GAS_FIT_TYPES_[baseType];
  if (!spec) {
    var ks = Object.keys(GAS_FIT_TYPES_);
    for (var ki = 0; ki < ks.length; ki++) {
      var kNum = Number(ks[ki]);
      if ((kNum & 0x1F) === low) { spec = GAS_FIT_TYPES_[kNum]; break; }
    }
  }
  if (!spec || size < spec.s || (size % spec.s) !== 0) return null;
  var cnt = size / spec.s;
  var arr = [];
  for (var i = 0; i < cnt; i++) {
    var p = offset + i * spec.s;
    var v = null;
    if (spec.s === 1) {
      var r1 = view.getUint8(p);
      if (r1 !== spec.inv) v = spec.sg ? view.getInt8(p) : r1;
    } else if (spec.s === 2) {
      var r2 = view.getUint16(p, le);
      if (r2 !== spec.inv) v = spec.sg ? view.getInt16(p, le) : r2;
    } else if (spec.s === 4) {
      var r4 = view.getUint32(p, le);
      if (r4 !== spec.inv) {
        if (spec.fl) {
          var fv = view.getFloat32(p, le);
          v = isFinite(fv) ? fv : null;
        } else {
          v = spec.sg ? view.getInt32(p, le) : r4;
        }
      }
    }
    arr.push(v);
  }
  var anyValid = false;
  for (var a = 0; a < arr.length; a++) { if (arr[a] !== null) { anyValid = true; break; } }
  if (!anyValid) return null;
  return cnt === 1 ? arr[0] : arr;
}

function parseGarminFitBytesGas_(signedBytes) {
  var len = Array.isArray(signedBytes) ? signedBytes.length : 0;
  var bytes = new Uint8Array(len);
  for (var bi = 0; bi < len; bi++) bytes[bi] = signedBytes[bi] & 0xFF;
  var view = new DataView(bytes.buffer);
  var messages = [];
  var pos = 0;
  while (pos + 12 <= len) {
    var hdrSize = bytes[pos];
    if ((hdrSize !== 12 && hdrSize !== 14) || pos + hdrSize > len) break;
    var dataSize = view.getUint32(pos + 4, true);
    if (bytes[pos + 8] !== 0x2E || bytes[pos + 9] !== 0x46 || bytes[pos + 10] !== 0x49 || bytes[pos + 11] !== 0x54) break;
    var dataEnd = Math.min(len, pos + hdrSize + dataSize);
    var p = pos + hdrSize;
    /** @type {Record<number, { le: boolean, g: number, f: Array<{ n: number, sz: number, tp: number }>, dv: number }>} */
    var defs = {};
    /** @type {number | null} */
    var lastTs = null;
    while (p < dataEnd) {
      var rh = bytes[p++];
      if ((rh & 0x80) !== 0) {
        var lNumC = (rh >> 5) & 0x03;
        var tOff = rh & 0x1F;
        if (lastTs !== null) {
          var nextTs = (lastTs & ~0x1F) + tOff;
          if (nextTs < lastTs) nextTs += 0x20;
          lastTs = nextTs;
        }
        var defC = defs[lNumC];
        if (!defC) break;
        var msgC = { _mesg: defC.g };
        if (lastTs !== null) msgC['253'] = lastTs;
        var truncC = false;
        for (var fc = 0; fc < defC.f.length; fc++) {
          var fldC = defC.f[fc];
          if (p + fldC.sz > dataEnd) { truncC = true; break; }
          var valC = decodeFitFieldGas_(view, bytes, p, fldC.sz, fldC.tp, defC.le);
          p += fldC.sz;
          if (valC !== null) {
            msgC[String(fldC.n)] = valC;
            if (fldC.n === 253 && typeof valC === 'number') lastTs = valC;
          }
        }
        if (truncC) break;
        p = Math.min(dataEnd, p + defC.dv);
        messages.push(msgC);
      } else if ((rh & 0x40) !== 0) {
        var hasDev = (rh & 0x20) !== 0;
        var lNumD = rh & 0x0F;
        if (p + 5 > dataEnd) break;
        var le = bytes[p + 1] !== 1;
        var gNum = view.getUint16(p + 2, le);
        var nf = bytes[p + 4];
        p += 5;
        var flds = [];
        for (var fi = 0; fi < nf; fi++) {
          if (p + 3 > dataEnd) break;
          flds.push({ n: bytes[p], sz: bytes[p + 1], tp: bytes[p + 2] });
          p += 3;
        }
        var dvSz = 0;
        if (hasDev && p < dataEnd) {
          var nd = bytes[p++];
          for (var di = 0; di < nd; di++) {
            if (p + 3 > dataEnd) break;
            dvSz += bytes[p + 1];
            p += 3;
          }
        }
        defs[lNumD] = { le: le, g: gNum, f: flds, dv: dvSz };
      } else {
        var lNumN = rh & 0x0F;
        var defN = defs[lNumN];
        if (!defN) break;
        var msgN = { _mesg: defN.g };
        var truncN = false;
        for (var fn = 0; fn < defN.f.length; fn++) {
          var fldN = defN.f[fn];
          if (p + fldN.sz > dataEnd) { truncN = true; break; }
          var valN = decodeFitFieldGas_(view, bytes, p, fldN.sz, fldN.tp, defN.le);
          p += fldN.sz;
          if (valN !== null) {
            msgN[String(fldN.n)] = valN;
            if (fldN.n === 253 && typeof valN === 'number') lastTs = valN;
          }
        }
        if (truncN) break;
        p = Math.min(dataEnd, p + defN.dv);
        messages.push(msgN);
      }
    }
    pos = dataEnd + 2;
  }
  return messages;
}

function classifyGarminFitGas_(messages, profile) {
  if (!Array.isArray(messages) || messages.length === 0) return null;
  var rhrProf = (profile && Number(profile.restingHr) > 30) ? Number(profile.restingHr) : 51;
  var maxProf = (profile && Number(profile.maxHr) > 120) ? Number(profile.maxHr) : 192;
  var hrrSpan = Math.max(40, maxProf - rhrProf);
  var z2Min = Math.round(rhrProf + 0.60 * hrrSpan);
  var z2Max = Math.round(rhrProf + 0.70 * hrrSpan);
  var hiitMin = Math.round(maxProf * 0.85);

  var sessions = [];
  var m211 = [];
  var m273 = [];
  for (var i = 0; i < messages.length; i++) {
    var gm = messages[i]._mesg;
    if (gm === 18) sessions.push(messages[i]);
    else if (gm === 211) m211.push(messages[i]);
    else if (gm === 273) m273.push(messages[i]);
  }

  if (sessions.length === 0) {
    if (m211.length > 0) {
      var last211 = m211[m211.length - 1];
      var ptM = fitTsToBrtPartsGas_(last211['253']);
      var rhrVal = Number(last211['0']);
      if (ptM && isFinite(rhrVal) && rhrVal >= 35 && rhrVal <= 105) {
        return { kind: 'monitor', dateISO: ptM.dateISO, dateBR: ptM.dateBR, restingHr: Math.round(rhrVal) };
      }
    }
    if (m273.length > 0) {
      var m275 = messages.filter(function(x) { return x._mesg === 275; });
      var m276 = messages.filter(function(x) { return x._mesg === 276; });
      var stS = Number(m273[0]['253']);
      var enS = m276.length > 0 ? Number(m276[m276.length - 1]['253']) : NaN;
      var ptS = fitTsToBrtPartsGas_(isFinite(enS) ? enS : stS);
      var offMin = m275.filter(function(x) { return Number(x['0']) === 0; }).length;
      var spanH = (isFinite(stS) && isFinite(enS) && enS > stS) ? Number(((enS - stS) / 3600).toFixed(1)) : NaN;
      if (ptS && isFinite(spanH) && spanH >= 3.5 && spanH <= 13 && offMin < 60) {
        return { kind: 'sleep', dateISO: ptS.dateISO, dateBR: ptS.dateBR, sleepHours: spanH };
      }
    }
    return null;
  }

  var sess = sessions[0];
  var pt = fitTsToBrtPartsGas_(sess['2'] || sess['253']);
  if (!pt) return null;
  var sportId = Number(sess['5']);
  var timerSec = (Number(sess['8']) || 0) / 1000;
  var durMin = timerSec > 0 ? Number((timerSec / 60).toFixed(2)) : 0;
  var distKm = ((Number(sess['9']) || 0) / 100) / 1000;
  var rawSpd = sess['124'] !== undefined ? Number(sess['124']) : Number(sess['14']);
  var avgSpd = (isFinite(rawSpd) && rawSpd > 0) ? Number(((rawSpd / 1000) * 3.6).toFixed(1)) : 0;
  var avgHr = isFinite(Number(sess['16'])) ? Math.round(Number(sess['16'])) : '';
  var maxHr = isFinite(Number(sess['17'])) ? Math.round(Number(sess['17'])) : '';

  /** @type {number | null} */
  var m140Val2 = null;
  /** @type {number | null} */
  var m140Val7 = null;
  for (var j = 0; j < messages.length; j++) {
    if (messages[j]._mesg === 140) {
      m140Val2 = Number(messages[j]['2']);
      m140Val7 = Number(messages[j]['7']);
      break;
    }
  }
  var gLoad = (m140Val2 !== null && isFinite(m140Val2) && m140Val2 > 0) ? Number((m140Val2 / 65536).toFixed(1)) : null;
  var gVo2 = (m140Val7 !== null && isFinite(m140Val7) && m140Val7 > 0) ? Number(((m140Val7 / 65536) * 3.5).toFixed(1)) : null;

  if (sportId !== 1) {
    if (durMin < 10) return null;
    var tagParts = [pt.timeHHMM];
    if (avgHr !== '') tagParts.push('FC' + avgHr + (maxHr !== '' ? '/' + maxHr : ''));
    if (gLoad !== null) tagParts.push('L' + gLoad.toFixed(1));
    return {
      kind: 'forca',
      dateISO: pt.dateISO,
      dateBR: pt.dateBR,
      durationMin: Math.round(durMin),
      tag: '[G:' + tagParts.join('|') + ']'
    };
  }

  var recs = [];
  var laps = [];
  var wName = '';
  var hasGps = false;
  for (var r = 0; r < messages.length; r++) {
    var rm = messages[r];
    if (rm._mesg === 20) {
      if (rm['0'] !== undefined && rm['1'] !== undefined) hasGps = true;
      var rts = Number(rm['253']);
      var rhr = Number(rm['3']);
      if (isFinite(rts) && isFinite(rhr) && rhr > 25 && rhr < 245) recs.push({ ts: rts, hr: rhr });
    } else if (rm._mesg === 19) {
      laps.push(rm);
    } else if (rm._mesg === 26 && typeof rm['8'] === 'string') {
      wName = rm['8'];
    }
  }
  recs.sort(function(a, b) { return a.ts - b.ts; });

  var secZ2 = 0;
  var sec85 = 0;
  for (var h = 0; h < recs.length; h++) {
    var dtS = h < recs.length - 1 ? Math.min(5, Math.max(0, recs[h + 1].ts - recs[h].ts)) : 1;
    if (recs[h].hr >= z2Min && recs[h].hr <= z2Max) secZ2 += dtS;
    if (recs[h].hr >= hiitMin) sec85 += dtS;
  }

  var lDurs = laps.map(function(lp) { return (Number(lp['8']) || 0) / 1000; });
  var is4x4 = /4\s*x\s*4/i.test(wName) || (laps.length >= 9 && lDurs[1] >= 200 && lDurs[1] <= 275 && lDurs[3] >= 200 && lDurs[3] <= 275 && lDurs[5] >= 200 && lDurs[5] <= 275 && lDurs[7] >= 200 && lDurs[7] <= 275);
  var vo2Suffix = gVo2 !== null ? (' [GVO2:' + gVo2.toFixed(1) + ']') : '';

  if (is4x4 && laps.length >= 8) {
    var tIdx = [1, 3, 5, 7];
    var pks = [];
    var tSpds = [];
    for (var ti = 0; ti < tIdx.length; ti++) {
      var lpT = laps[tIdx[ti]];
      if (lpT && isFinite(Number(lpT['16']))) pks.push(Math.round(Number(lpT['16'])));
      var spRaw = lpT ? (lpT['110'] !== undefined ? Number(lpT['110']) : Number(lpT['13'])) : NaN;
      if (isFinite(spRaw) && spRaw > 0) tSpds.push((spRaw / 1000) * 3.6);
    }
    var spTiroW = tSpds.length > 0 ? Number((tSpds.reduce(function(a, b) { return a + b; }, 0) / tSpds.length).toFixed(1)) : avgSpd;
    var lpRec = laps[8] || laps[2] || null;
    var spRecRaw = lpRec ? (lpRec['110'] !== undefined ? Number(lpRec['110']) : Number(lpRec['13'])) : NaN;
    var spDescW = isFinite(spRecRaw) ? Number(((spRecRaw / 1000) * 3.6).toFixed(1)) : '';
    var prot = (typeof spDescW === 'number' && spDescW < 4.5) ? 'passivo' : 'ativo';
    var tEnd4 = Number(laps[7]['253']);
    /** @type {number | string} */
    var fcFin = pks.length > 0 ? pks[pks.length - 1] : maxHr;
    /** @type {number | string} */
    var hrr60 = '';
    if (isFinite(tEnd4) && recs.length > 0) {
      var maxEnd = 0;
      var bestD = 999;
      for (var ri = 0; ri < recs.length; ri++) {
        if (recs[ri].ts >= tEnd4 - 15 && recs[ri].ts <= tEnd4 + 2 && recs[ri].hr > maxEnd) maxEnd = Math.round(recs[ri].hr);
        var d60 = Math.abs(recs[ri].ts - (tEnd4 + 60));
        if (d60 <= 5 && d60 < bestD) { bestD = d60; hrr60 = Math.round(recs[ri].hr); }
      }
      if (maxEnd > 0) fcFin = maxEnd;
    }
    return {
      kind: 'hiit4x4', dateISO: pt.dateISO, dateBR: pt.dateBR, durationMin: Math.round(durMin), hasGps: hasGps,
      speedTiro: spTiroW, speedDesc: spDescW, avgHr: avgHr, maxHr: maxHr, fcFinal: fcFin,
      hrr60: hrr60, protocolo: prot, peaks: pks.join('|'), timeAbove85s: Math.round(sec85),
      notes: ((hasGps ? '[Rua] ' : '') + 'Garmin 4x4' + vo2Suffix).trim()
    };
  }

  if (durMin < 12 || distKm < 1.5) return null;
  /** @type {number | string} */
  var fc1 = '';
  /** @type {number | string} */
  var fc2 = '';
  /** @type {number | string} */
  var drift = '';
  if (recs.length >= 20) {
    var t0 = recs[0].ts;
    var t1 = recs[recs.length - 1].ts;
    var pool = (t1 - t0) >= 900 ? recs.filter(function(x) { return x.ts >= t0 + 180; }) : recs;
    if (pool.length < 16) pool = recs;
    var mid = (pool[0].ts + pool[pool.length - 1].ts) / 2;
    var s1 = 0, c1 = 0, s2 = 0, c2 = 0;
    for (var pi = 0; pi < pool.length; pi++) {
      if (pool[pi].ts <= mid) { s1 += pool[pi].hr; c1++; } else { s2 += pool[pi].hr; c2++; }
    }
    if (c1 > 0 && c2 > 0) {
      var fc1Num = Math.round(s1 / c1);
      var fc2Num = Math.round(s2 / c2);
      fc1 = fc1Num; fc2 = fc2Num;
      if (fc1Num > 0) drift = Number((((fc2Num - fc1Num) / fc1Num) * 100).toFixed(2));
    }
  }
  return {
    kind: 'zona2', dateISO: pt.dateISO, dateBR: pt.dateBR, durationMin: Number(durMin.toFixed(2)),
    distKm: Number(distKm.toFixed(2)), speedKmh: avgSpd, avgHr: avgHr, maxHr: maxHr,
    fc1: fc1, fc2: fc2, drift: drift, timeInZoneSec: Math.round(secZ2),
    notes: ((hasGps ? '[Rua] Corrida Garmin' : 'Esteira 1% Garmin') + vo2Suffix).trim()
  };
}

function syncGarminFromDrive_(options) {
  var opts = (options && typeof options === 'object') ? options : {};
  var maxFiles = Number(opts.maxFiles) > 0 ? Math.min(80, Math.round(Number(opts.maxFiles))) : 25;
  var sinceISO = typeof opts.sinceISO === 'string' ? opts.sinceISO.trim() : '';
  var folderId = getGarminFolderId_();
  if (!folderId) {
    return { status: 'ok', action: 'syncGarmin', scanned: 0, imported: 0, paired: 0, message: 'GARMIN_FOLDER_ID nao configurado.' };
  }
  /** @type {GasDriveFolder | null} */
  var rootFolder = null;
  try {
    rootFolder = DriveApp.getFolderById(folderId);
  } catch (err) {
    return { status: 'error', code: 'GARMIN_FOLDER_UNAVAILABLE', message: 'Pasta GARMIN inacessivel no Drive.' };
  }
  if (!rootFolder) {
    return { status: 'error', code: 'GARMIN_FOLDER_UNAVAILABLE', message: 'Pasta GARMIN inacessivel no Drive.' };
  }

  var props = PropertiesService.getScriptProperties();
  var watermark = opts.resetWatermark ? 0 : (Number(props.getProperty(GARMIN_SYNC_WATERMARK_PROP_KEY)) || 0);
  var prefs = readUserPrefs_();
  var profile = (prefs && prefs.userProfile) ? prefs.userProfile : null;

  /** @type {Array<{ sub: string, file: GasDriveFile, updatedMs: number }>} */
  var candidates = [];
  var subs = ['Activity', 'Monitor', 'Sleep'];
  for (var si = 0; si < subs.length; si++) {
    var subIt = rootFolder.getFoldersByName(subs[si]);
    if (!subIt.hasNext()) continue;
    var subFolder = subIt.next();
    var fIt = subFolder.getFiles();
    while (fIt.hasNext()) {
      var f = fIt.next();
      var fname = String(f.getName() || '');
      if (!/\.fit$/i.test(fname)) continue;
      var updMs = f.getLastUpdated().getTime();
      if (updMs <= watermark && !sinceISO) continue;
      if (sinceISO && subs[si] === 'Activity' && /^\d{4}-\d{2}-\d{2}/.test(fname) && fname.slice(0, 10) < sinceISO) continue;
      candidates.push({ sub: subs[si], file: f, updatedMs: updMs });
    }
  }
  candidates.sort(function(a, b) { return a.updatedMs - b.updatedMs; });
  var batch = candidates.slice(0, maxFiles);

  var ss = SpreadsheetApp.openById(getSpreadsheetId_());
  if (getActiveSchemaVersion_(ss).indexOf('3.') !== 0) {
    return { status: 'error', code: 'SCHEMA_V3_REQUIRED', message: 'Sync Garmin exige planilha v3.' };
  }

  var sessExisting = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.sessoes.sheet), 2, 7);
  var hiitExisting = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.hiit4x4.sheet), 2, 15);
  var z2Existing = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.zona2.sheet), 2, 14);
  var prontExisting = readSheetRows_(ss.getSheetByName(SCHEMA_PL40.tables.prontidao.sheet), 2, 8);

  /** @type {Record<string, Array<any>>} */
  var forcaByDate = {};
  for (var e1 = 0; e1 < sessExisting.length; e1++) {
    var dp1 = parseDateToParts_(sessExisting[e1][1]);
    if (dp1 && String(sessExisting[e1][2] || '').toLowerCase() === 'forca') {
      forcaByDate[partsToISO_(dp1)] = sessExisting[e1];
    }
  }
  /** @type {Record<string, Array<any>>} */
  var hiitByDate = {};
  for (var e2 = 0; e2 < hiitExisting.length; e2++) {
    var dp2 = parseDateToParts_(hiitExisting[e2][1]);
    if (dp2) hiitByDate[partsToISO_(dp2)] = hiitExisting[e2];
  }
  /** @type {Record<string, Array<any>>} */
  var z2ByDate = {};
  for (var e3 = 0; e3 < z2Existing.length; e3++) {
    var dp3 = parseDateToParts_(z2Existing[e3][1]);
    if (dp3) z2ByDate[partsToISO_(dp3)] = z2Existing[e3];
  }
  /** @type {Record<string, Array<any>>} */
  var prontByDate = {};
  for (var e4 = 0; e4 < prontExisting.length; e4++) {
    var dp4 = parseDateToParts_(prontExisting[e4][1]);
    if (dp4) prontByDate[partsToISO_(dp4)] = prontExisting[e4];
  }

  var rowsSess = [];
  var rowsHiit = [];
  var rowsZ2 = [];
  var rowsPront = [];
  var pairedCount = 0;
  var importedCount = 0;
  var maxProcessedMs = watermark;

  for (var bi = 0; bi < batch.length; bi++) {
    var item = batch[bi];
    var msgs = parseGarminFitBytesGas_(item.file.getBlob().getBytes());
    var cls = classifyGarminFitGas_(msgs, profile);
    if (item.updatedMs > maxProcessedMs) maxProcessedMs = item.updatedMs;
    if (!cls || (sinceISO && cls.dateISO < sinceISO)) continue;

    if (cls.kind === 'forca') {
      var exF = forcaByDate[cls.dateISO];
      if (exF) {
        var curNotesF = String(exF[6] || '').trim();
        var nextNotesF = curNotesF.indexOf('[G:') >= 0 ? curNotesF : (curNotesF ? (curNotesF + ' ' + cls.tag) : cls.tag);
        var durF = exF[3] !== '' && exF[3] !== null ? exF[3] : cls.durationMin;
        var srpeF = parseLocaleNumber_(exF[4]);
        var loadF = (!isNaN(srpeF) && Number(durF) > 0) ? Math.round(Number(durF) * srpeF) : (exF[5] || '');
        rowsSess.push([exF[0], cls.dateBR, 'forca', durF, exF[4] || '', loadF, nextNotesF]);
        pairedCount++;
      } else {
        var newForcaRow = ['garmin-forca-' + cls.dateISO, cls.dateBR, 'forca', cls.durationMin, '', '', cls.tag];
        rowsSess.push(newForcaRow);
        forcaByDate[cls.dateISO] = newForcaRow;
        importedCount++;
      }
    } else if (cls.kind === 'hiit4x4') {
      if (z2ByDate[cls.dateISO]) continue;
      var clsNotesH = String(cls.notes || '');
      var exH = hiitByDate[cls.dateISO];
      if (exH) {
        var curNH = String(exH[14] || '').trim();
        var vo2Match = clsNotesH.match(/\[GVO2:[^\]]+\]/);
        var nextNH = (vo2Match && curNH.indexOf('[GVO2:') < 0) ? (curNH + ' ' + vo2Match[0]).trim() : curNH;
        rowsHiit.push([
          exH[0], cls.dateBR, exH[2] || ('hiit-' + cls.dateISO),
          exH[3] || cls.speedTiro, exH[4] !== '' ? exH[4] : cls.speedDesc,
          exH[5] || cls.avgHr, exH[6] || cls.maxHr, exH[7] || cls.fcFinal,
          exH[8] || cls.hrr60, exH[8] ? (exH[9] || 'manual') : 'garmin', exH[8] ? (exH[10] || cls.protocolo) : cls.protocolo,
          exH[11] || cls.peaks, exH[12] !== '' ? exH[12] : cls.timeAbove85s, 'garmin', nextNH
        ]);
        pairedCount++;
      } else {
        var sidH = 'garmin-sess-hiit-' + cls.dateISO;
        rowsHiit.push([
          'garmin-hiit-' + cls.dateISO, cls.dateBR, sidH,
          cls.speedTiro, cls.speedDesc, cls.avgHr, cls.maxHr, cls.fcFinal,
          cls.hrr60, 'garmin', cls.protocolo, cls.peaks, cls.timeAbove85s, 'garmin', clsNotesH
        ]);
        rowsSess.push([sidH, cls.dateBR, 'hiit', cls.durationMin || '', '', '', clsNotesH]);
        importedCount++;
      }
    } else if (cls.kind === 'zona2') {
      var clsNotesZ = String(cls.notes || '');
      var exZ = z2ByDate[cls.dateISO];
      if (exZ) {
        var curNZ = String(exZ[13] || '').trim();
        var vo2MZ = clsNotesZ.match(/\[GVO2:[^\]]+\]/);
        var nextNZ = (vo2MZ && curNZ.indexOf('[GVO2:') < 0) ? (curNZ + ' ' + vo2MZ[0]).trim() : curNZ;
        rowsZ2.push([
          exZ[0], cls.dateBR, exZ[2] || ('z2-' + cls.dateISO),
          exZ[3] || cls.distKm, exZ[4] || cls.durationMin, exZ[5] || cls.speedKmh,
          exZ[6] || cls.avgHr, exZ[7] !== '' ? exZ[7] : cls.fc1, exZ[8] !== '' ? exZ[8] : cls.fc2,
          exZ[9] !== '' ? exZ[9] : cls.drift, exZ[10] || cls.maxHr, exZ[11] !== '' ? exZ[11] : cls.timeInZoneSec,
          'garmin', nextNZ
        ]);
        pairedCount++;
      } else {
        var sidZ = 'garmin-sess-z2-' + cls.dateISO;
        var durZ = Number(cls.durationMin) || 0;
        rowsZ2.push([
          'garmin-z2-' + cls.dateISO, cls.dateBR, sidZ,
          cls.distKm, durZ, cls.speedKmh, cls.avgHr,
          cls.fc1, cls.fc2, cls.drift, cls.maxHr, cls.timeInZoneSec, 'garmin', clsNotesZ
        ]);
        rowsSess.push([sidZ, cls.dateBR, 'z2', durZ > 0 ? Math.round(durZ) : '', '', '', clsNotesZ]);
        importedCount++;
      }
    } else if (cls.kind === 'monitor' || cls.kind === 'sleep') {
      var exP = prontByDate[cls.dateISO] || ['garmin-pront-' + cls.dateISO, cls.dateBR, '', '', '', '', '', ''];
      var nextRhr = cls.kind === 'monitor' ? cls.restingHr : (exP[2] || '');
      var nextSlp = cls.kind === 'sleep' ? cls.sleepHours : (exP[4] || '');
      var mergedP = [exP[0], cls.dateBR, nextRhr, exP[3] || '', nextSlp, exP[5] || '', exP[6] || '', exP[7] || ''];
      prontByDate[cls.dateISO] = mergedP;
      rowsPront.push(mergedP);
      importedCount++;
    }
  }

  if (rowsSess.length > 0) upsertTableRowsV3_(ss, 'sessoes', rowsSess);
  if (rowsHiit.length > 0) upsertTableRowsV3_(ss, 'hiit4x4', rowsHiit);
  if (rowsZ2.length > 0) upsertTableRowsV3_(ss, 'zona2', rowsZ2);
  if (rowsPront.length > 0) upsertTableRowsV3_(ss, 'prontidao', rowsPront);
  if (!sinceISO && maxProcessedMs > watermark) {
    props.setProperty(GARMIN_SYNC_WATERMARK_PROP_KEY, String(maxProcessedMs));
  }

  var dashboardUpdated = false;
  if ((importedCount > 0 || pairedCount > 0) && typeof fixSheetFormulasOnce === 'function') {
    try {
      fixSheetFormulasOnce();
      dashboardUpdated = true;
    } catch (dashErr) {}
  }

  return {
    status: 'ok',
    action: 'syncGarmin',
    scanned: batch.length,
    remaining: Math.max(0, candidates.length - batch.length),
    imported: importedCount,
    paired: pairedCount,
    dashboardUpdated: dashboardUpdated
  };
}

function runScheduledGarminDriveSync() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return null;
  try {
    return syncGarminFromDrive_({ maxFiles: 25 });
  } finally {
    lock.releaseLock();
  }
}

function setupGarminDriveSyncTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === 'runScheduledGarminDriveSync') {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
  ScriptApp.newTrigger('runScheduledGarminDriveSync')
    .timeBased()
    .everyHours(6)
    .create();
  return 'Trigger Garmin Drive configurado (a cada 6h).';
}
