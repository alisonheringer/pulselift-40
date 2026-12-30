// @ts-check
/** @type {Record<string, string>} */
const memoryStorageFallback = {};

/**
 * @param {any} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Typed DOM element lookup helpers (safe with plain-object unit test mocks).
 * @param {string} id
 * @returns {HTMLInputElement | null}
 */
function getInputEl(id) {
  return /** @type {any} */ (document.getElementById(id));
}

/**
 * @param {string} id
 * @returns {string}
 */
function getInputVal(id) {
  const el = getInputEl(id);
  return (el && el.value !== undefined && el.value !== null) ? String(el.value) : '';
}

/**
 * @param {string} id
 * @returns {HTMLDialogElement | null}
 */
function getDialogEl(id) {
  return /** @type {any} */ (document.getElementById(id));
}

/**
 * @param {string} id
 * @returns {HTMLButtonElement | null}
 */
function getButtonEl(id) {
  return /** @type {any} */ (document.getElementById(id));
}

/** @param {string} key */
function safeGetStorage(key) {
  try {
    if (window.localStorage) {
      const val = window.localStorage.getItem(key);
      if (val !== null) return val;
    }
  } catch (e) {}
  return memoryStorageFallback[key] !== undefined ? memoryStorageFallback[key] : null;
}

/** @param {string} key @param {any} val */
function safeSetStorage(key, val) {
  memoryStorageFallback[key] = String(val);
  try {
    if (window.localStorage) {
      window.localStorage.setItem(key, String(val));
    }
  } catch (e) {}
}

/** @param {Date | string | number} [dateInput] */
function getLocalISODate(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** @param {number | string} distKm @param {number | string} speedKmh */
function computeZone2Metrics(distKm, speedKmh) {
  const dist = parseFloat(String(distKm)) || 0;
  const speed = parseFloat(String(speedKmh)) || 0;
  if (dist <= 0 || speed <= 0) {
    return { timeMin: 0, paceStr: '0:00 min/km', timeLabel: '0m 00s' };
  }
  const timeMin = Number(((dist / speed) * 60).toFixed(2));
  const totalSeconds = Math.round((dist / speed) * 3600);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;

  const totalSecPerKm = Math.round(3600 / speed);
  const pMin = Math.floor(totalSecPerKm / 60);
  const pSec = totalSecPerKm % 60;
  return {
    timeMin,
    paceStr: `${pMin}:${pSec < 10 ? '0' : ''}${pSec} min/km`,
    timeLabel: `${mins}m ${secs < 10 ? '0' : ''}${secs}s`
  };
}

function generateUUIDv4() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  } catch (e) {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : ((r & 0x3) | 0x8);
    return v.toString(16);
  });
}

function buildRequestId() {
  return generateUUIDv4();
}

/**
 * @param {Array<any>} lastSets
 * @returns {Array<any>}
 */
function computeSuggestedSetsFromLast(lastSets) {
  if (!Array.isArray(lastSets) || lastSets.length === 0) return [];
  return lastSets.map((s, idx) => {
    const eqType = typeof classifyMachineEquipmentType === 'function' ? classifyMachineEquipmentType(s.machine) : 'machine';
    const step = computeProgressionStep(s.weight, s.reps, { rir: s.rir, equipmentType: eqType });
    return {
      serie: s.serie || (idx + 1),
      biset: s.biset || Math.ceil((idx + 1) / 2),
      axis: s.axis || (idx % 2 === 0 ? 'Superior' : 'Inferior'),
      machine: s.machine,
      weight: step.weight,
      reps: step.reps,
      badge: step.badge
    };
  });
}

let SUGGESTED_WORKOUT_SETS = computeSuggestedSetsFromLast(LAST_WORKOUT_SETS);

/** @param {any} raw @param {string} [defaultYear] */
function normalizeToISODate(raw, defaultYear = String(new Date().getFullYear())) {
  if (raw === undefined || raw === null) return '';
  const str = String(raw).trim();
  if (!str) return '';

  const dateCtorMatch = str.match(/^Date\((\d{4}),\s*(\d{1,2}),\s*(\d{1,2})/);
  if (dateCtorMatch) {
    const yyyy = dateCtorMatch[1];
    const mm = String(parseInt(dateCtorMatch[2], 10) + 1).padStart(2, '0');
    const dd = String(parseInt(dateCtorMatch[3], 10)).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const brFull = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (brFull) {
    const dd = brFull[1].padStart(2, '0');
    const mm = brFull[2].padStart(2, '0');
    let yyyy = brFull[3];
    if (yyyy.length === 2) yyyy = '20' + yyyy;
    return `${yyyy}-${mm}-${dd}`;
  }

  const brShort = str.match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (brShort) {
    const dd = brShort[1].padStart(2, '0');
    const mm = brShort[2].padStart(2, '0');
    return `${defaultYear}-${mm}-${dd}`;
  }

  if (/^\d{5}(\.\d+)?$/.test(str)) {
    const serial = parseFloat(str);
    const utcDays = Math.floor(serial - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!isNaN(dt.getTime())) {
      const yyyy = dt.getUTCFullYear();
      const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(dt.getUTCDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  return '';
}

/**
 * @template {Record<string, any>} T
 * @param {Array<T> | null | undefined} baseList
 * @param {Array<T> | null | undefined} incomingList
 * @param {string} keyName
 * @returns {Array<T>}
 */
function mergeByKey(baseList, incomingList, keyName) {
  /** @type {Record<string, T>} */
  const map = {};
  const isDateKey = (keyName === 'date' || keyName === 'dateISO');
  /** @param {T} item */
  const makeEntryKey = (item) => {
    const primary = isDateKey ? normalizeToISODate(item[keyName]) : String(item[keyName]);
    if (!primary) return null;
    if (item.id !== undefined && item.id !== null && String(item.id).trim() !== '') {
      return { mapKey: String(item.id).trim(), primary };
    }
    if (keyName === 'dateISO' && item.createdAt !== undefined && item.createdAt !== null && String(item.createdAt).trim() !== '') {
      return { mapKey: `${primary}|${String(item.createdAt).trim()}`, primary };
    }
    return { mapKey: primary, primary };
  };
  (baseList || []).forEach(item => {
    if (!item || !item[keyName]) return;
    const resolved = makeEntryKey(item);
    if (resolved) {
      map[resolved.mapKey] = { ...item, [keyName]: resolved.primary };
    }
  });
  (incomingList || []).forEach(item => {
    if (!item || !item[keyName]) return;
    const resolved = makeEntryKey(item);
    if (resolved) {
      map[resolved.mapKey] = { ...item, [keyName]: resolved.primary };
    }
  });
  return Object.values(map).sort((a, b) => {
    const cmp = String(a[keyName]).localeCompare(String(b[keyName]));
    if (cmp !== 0) return cmp;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

/** @param {ParentNode | null} [root] */
function safeCreateIcons(root) {
  try {
    if (typeof document === 'undefined') return;
    const scope = (root && typeof root.querySelectorAll === 'function') ? root : document;
    const nodes = scope.querySelectorAll('i[data-lucide]');
    /** @type {Record<string, string>} */
    const iconMap = typeof LUCIDE_ICONS !== 'undefined' ? LUCIDE_ICONS : {};
    nodes.forEach(node => {
      const name = node.getAttribute('data-lucide');
      if (!name) return;
      const inner = iconMap[name];
      if (!inner) return;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('data-lucide', name);
      if (node.id) svg.setAttribute('id', node.id);
      const cls = node.getAttribute('class');
      if (cls) svg.setAttribute('class', cls);
      svg.innerHTML = inner;
      if (node.parentNode) {
        node.parentNode.replaceChild(svg, node);
      }
    });
  } catch (e) {}
}

/**
 * @param {Array<any>} setsList
 * @returns {number}
 */
function computeTotalTonnage(setsList) {
  return (setsList || []).reduce((acc, s) => acc + ((Number(s.weight) || 0) * (Number(s.reps) || 0)), 0);
}

/**
 * @param {string} machineName
 * @param {number} [occurrenceIndex=0]
 */
function getMachineHistoricalRef(machineName, occurrenceIndex = 0) {
  const target = String(machineName || '').trim().toLowerCase();
  const matches = (LAST_WORKOUT_SETS || []).filter(
    (/** @type {any} */ s) => String(s.machine || '').trim().toLowerCase() === target
  );
  if (matches.length > 0) {
    const chosen = matches[Math.min(occurrenceIndex, matches.length - 1)];
    const eqType = typeof classifyMachineEquipmentType === 'function' ? classifyMachineEquipmentType(chosen.machine) : 'machine';
    const step = computeProgressionStep(chosen.weight, chosen.reps, { equipmentType: eqType });
    return {
      lastW: chosen.weight,
      lastR: chosen.reps,
      suggW: step.weight,
      suggR: step.reps,
      badge: step.badge
    };
  }
  const baseMatch = (DEFAULT_BASE_SETS || []).find(
    (/** @type {any} */ s) => String(s.machine || '').trim().toLowerCase() === target
  );
  const defW = baseMatch ? baseMatch.weight : 30;
  const defR = baseMatch ? baseMatch.reps : 10;
  return {
    lastW: defW,
    lastR: defR,
    suggW: defW,
    suggR: defR,
    badge: ''
  };
}

function normalizeSetsOrder() {
  /** @type {Array<number>} */
  const orderedGroups = [];
  /** @type {Record<number, Array<WorkoutSet>>} */
  const groupMap = {};

  appState.sets.forEach(s => {
    const key = s.biset || 1;
    if (!groupMap[key]) {
      groupMap[key] = [];
      orderedGroups.push(key);
    }
    groupMap[key].push(s);
  });

  /** @type {Record<string, boolean>} */
  const newCollapsed = {};
  /** @type {Array<WorkoutSet>} */
  const rebuiltSets = [];
  let serieCounter = 1;

  orderedGroups.forEach((oldKey, idx) => {
    const newSetNum = idx + 1;
    if (appState.collapsedBisets && appState.collapsedBisets[oldKey]) {
      newCollapsed[newSetNum] = true;
    }
    const items = groupMap[oldKey];
    items.forEach(item => {
      item.biset = newSetNum;
      item.serie = serieCounter++;
      rebuiltSets.push(item);
    });
  });

  appState.collapsedBisets = newCollapsed;
  appState.sets = rebuiltSets;
}

/** @param {Array<WorkoutSet>} [setsArray] */
function getUniqueSetNumbers(setsArray = appState.sets) {
  /** @type {Array<number>} */
  const nums = [];
  (setsArray || []).forEach(s => {
    const b = s.biset || 1;
    if (!nums.includes(b)) nums.push(b);
  });
  return nums;
}

/** @param {Array<WorkoutSet>} [setsArray] */
function getCompletedSetsCount(setsArray = appState.sets) {
  const setNums = getUniqueSetNumbers(setsArray);
  let doneCount = 0;
  setNums.forEach(num => {
    const group = (setsArray || []).filter(s => (s.biset || 1) === num);
    if (group.length > 0 && group.every(s => s.completed)) {
      doneCount++;
    }
  });
  return { doneSetsCount: doneCount, totalSetsCount: setNums.length };
}

/** @param {string | null | undefined} orderStr */
function parseSetNumberFromOrderText(orderStr) {
  if (!orderStr) return null;
  const m = String(orderStr).match(/\((?:Bi-)?set\s*(\d+)\)/i);
  if (m && m[1]) return parseInt(m[1], 10);
  return null;
}

/** @param {any} brStr */
function brDateToISO(brStr) {
  return normalizeToISODate(brStr);
}

/** @param {number | string | Date} ts */
function formatTimeHHMMSS(ts) {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/** @param {string} isoDate */
function formatDateBR(isoDate) {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
