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
