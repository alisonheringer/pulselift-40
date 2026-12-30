// @ts-check
// Cloud History v3 CRUD by UUID + RFC-4180 Formula-Safe CSV Export (Zero Dependencies)

const HISTORY_TABLE_META = {
  hipertrofia: { key: 'hipertrofia', label: 'Hipertrofia', sheet: 'Hipertrofia' },
  hiit4x4: { key: 'hiit4x4', label: 'Protocolo 4x4', sheet: 'HIIT' },
  zona2: { key: 'zona2', label: 'Zona 2', sheet: 'Zona2' },
  impedancia: { key: 'impedancia', label: 'Impedância', sheet: 'Impedancia' },
  prontidao: { key: 'prontidao', label: 'Prontidão', sheet: 'Prontidao' },
  sessoes: { key: 'sessoes', label: 'Sessões (sRPE)', sheet: 'Sessoes' }
};

/**
 * RFC-4180 CSV cell escaping with OWASP CSV/Spreadsheet formula-injection guard.
 * Numeric JS values remain clean numbers; strings starting with '=', '+', '-', '@', tab, or CR are prefixed with `'`.
 * @param {any} value
 * @returns {string}
 */
function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Format ISO date (YYYY-MM-DD) as DD/MM/YYYY for Sheets v3 row payloads.
 * @param {string} iso
 * @returns {string}
 */
function formatIsoDateToBR(iso) {
  const clean = normalizeToISODate(iso);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-');
    return `${d}/${m}/${y}`;
  }
  return clean;
}

/**
 * Build exact SCHEMA_PL40 v3 column array for a table record.
 * @param {string} tableKey
 * @param {any} rec
 * @returns {Array<any>}
 */
function buildRowArrayForTableV3(tableKey, rec) {
  const r = rec && typeof rec === 'object' ? rec : {};
  const id = String(r.id || generateUUIDv4()).trim();
  const dateBR = formatIsoDateToBR(r.dateISO || r.date || getLocalISODate());

  if (tableKey === 'hipertrofia') {
    const machine = String(r.machine || '').trim();
    const w = Math.max(0, Number(r.weight) || 0);
    const reps = Math.max(1, Math.round(Number(r.reps) || 1));
    const rir = (r.rir !== null && r.rir !== undefined && r.rir !== '' && Number.isFinite(Number(r.rir)))
      ? Number(r.rir)
      : '';
    const effW = typeof resolveEffectiveExerciseLoad === 'function' ? resolveEffectiveExerciseLoad(machine, w) : w;
    const ton = Math.round(effW * reps * 10) / 10;
    const e1rm = typeof estimateExercise1RM === 'function'
      ? Number(estimateExercise1RM(machine, w, reps, rir === '' ? null : rir).toFixed(1))
      : (typeof estimate1RM === 'function' ? Number(estimate1RM(w, reps, rir === '' ? null : rir).toFixed(1)) : w);
    return [id, dateBR, String(r.sessionId || ''), String(r.order || 'Série 1'), machine, w, reps, rir, ton, e1rm];
  }

  if (tableKey === 'sessoes') {
    const dur = (r.durationMin !== null && r.durationMin !== undefined && r.durationMin !== '' && Number.isFinite(Number(r.durationMin)))
      ? Number(r.durationMin)
      : '';
    const srpe = (r.srpe !== null && r.srpe !== undefined && r.srpe !== '' && Number.isFinite(Number(r.srpe)))
      ? Number(r.srpe)
      : '';
    const load = (dur !== '' && srpe !== '') ? Math.round(Number(dur) * Number(srpe)) : (Number.isFinite(Number(r.load)) && r.load !== '' && r.load !== null ? Number(r.load) : '');
    return [id, dateBR, String(r.type || 'hipertrofia'), dur, srpe, load, String(r.notes || '')];
  }

  /** @param {any} v */
  const numOrBlank = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) ? Number(v) : '';

  if (tableKey === 'hiit4x4') {
    return [
      id,
      dateBR,
      String(r.sessionId || ''),
      numOrBlank(r.speedTiro),
      numOrBlank(r.speedDesc),
      numOrBlank(r.fcMedia),
      numOrBlank(r.fcPico),
      numOrBlank(r.fcFinal),
      numOrBlank(r.hrr60),
      String(r.fonte || 'manual'),
      String(r.protocolo || 'ativo'),
      String(r.intervalPeaks || ''),
      numOrBlank(r.timeAbove85s),
      String(r.hrSource || 'manual'),
      String(r.notes || '')
    ];
  }

  if (tableKey === 'zona2') {
    const dist = numOrBlank(r.dist);
    const timeMin = numOrBlank(r.timeMin);
    const speed = (dist !== '' && timeMin !== '' && Number(timeMin) > 0)
      ? Math.round((Number(dist) / (Number(timeMin) / 60)) * 10) / 10
      : numOrBlank(r.speed);
    const fc1 = numOrBlank(r.fcFirstHalf);
    const fc2 = numOrBlank(r.fcSecondHalf);
    let drift = numOrBlank(r.driftPct);
    if (fc1 !== '' && fc2 !== '' && Number(fc1) > 0) {
      drift = Math.round(((Number(fc2) - Number(fc1)) / Number(fc1)) * 1000) / 10;
    }
    return [
      id,
      dateBR,
      String(r.sessionId || ''),
      dist,
      timeMin,
      speed,
      numOrBlank(r.fc),
      fc1,
      fc2,
      drift,
      numOrBlank(r.fcMax),
      numOrBlank(r.timeInZoneSec),
      String(r.hrSource || 'manual'),
      String(r.notes || '')
    ];
  }

  if (tableKey === 'impedancia') {
    return [
      id,
      dateBR,
      numOrBlank(r.weight),
      numOrBlank(r.bmi),
      numOrBlank(r.fat),
      numOrBlank(r.muscle),
      numOrBlank(r.rm),
      numOrBlank(r.age),
      numOrBlank(r.visceral)
    ];
  }

  if (tableKey === 'prontidao') {
    return [
      id,
      dateBR,
      numOrBlank(r.restingHr),
      numOrBlank(r.rmssd),
      numOrBlank(r.sleepHours),
      numOrBlank(r.sleepQuality),
      numOrBlank(r.soreness),
      numOrBlank(r.energy)
    ];
  }

  return [];
}

/**
 * Extract flattened records for a v3 table sorted newest-first.
 * @param {string} tableKey
 * @param {any} [sourceData]
 * @returns {Array<{ id: string, dateISO: string, tableKey: string, title: string, subtitle: string, raw: any, row: Array<any> }>}
 */
function getHistoryRecordsForTable(tableKey, sourceData) {
  const src = sourceData || (typeof dashboardData !== 'undefined' ? dashboardData : {});
  /** @type {Array<{ id: string, dateISO: string, tableKey: string, title: string, subtitle: string, raw: any, row: Array<any> }>} */
  const list = [];

  if (tableKey === 'hipertrofia') {
    const sessions = Array.isArray(src.hypertrophySessions) ? src.hypertrophySessions : [];
    sessions.forEach((/** @type {any} */ sess, /** @type {number} */ sIdx) => {
      const dateISO = normalizeToISODate(sess && (sess.dateISO || sess.date));
      const sets = sess && Array.isArray(sess.sets) ? sess.sets : [];
      sets.forEach((/** @type {any} */ st, /** @type {number} */ idx) => {
        if (!st || !st.machine) return;
        const id = String(st.id || `hip_${dateISO}_${sIdx}_${idx}`);
        const raw = {
          id,
          dateISO,
          sessionId: String(st.sessionId || sess.sessionId || ''),
          order: String(st.order || `Série ${idx + 1}`),
          machine: String(st.machine || '').trim(),
          weight: Number(st.weight) || 0,
          reps: Number(st.reps) || 0,
          rir: (st.rir !== null && st.rir !== undefined && st.rir !== '' && Number.isFinite(Number(st.rir))) ? Number(st.rir) : null
        };
        const rirTxt = raw.rir !== null ? ` • RIR ${raw.rir}` : '';
        list.push({
          id,
          dateISO,
          tableKey,
          title: raw.machine,
          subtitle: `${raw.weight} kg × ${raw.reps} reps${rirTxt}`,
          raw,
          row: buildRowArrayForTableV3(tableKey, raw)
        });
      });
    });
  } else if (tableKey === 'sessoes') {
    const sessions = Array.isArray(src.sessions) ? src.sessions : [];
    sessions.forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item) return;
      const dateISO = normalizeToISODate(item.dateISO || item.date);
      const id = String(item.id || `sess_${dateISO}_${idx}`);
      const raw = { ...item, id, dateISO };
      const parts = [];
      if (raw.durationMin !== null && raw.durationMin !== undefined) parts.push(`${raw.durationMin} min`);
      if (raw.srpe !== null && raw.srpe !== undefined) parts.push(`sRPE ${raw.srpe}`);
      if (raw.load !== null && raw.load !== undefined) parts.push(`Carga ${raw.load}`);
      list.push({
        id,
        dateISO,
        tableKey,
        title: `Sessão ${String(raw.type || 'treino').toUpperCase()}`,
        subtitle: parts.join(' • ') || (raw.notes || 'Registrada'),
        raw,
        row: buildRowArrayForTableV3(tableKey, raw)
      });
    });
  } else if (tableKey === 'hiit4x4') {
    const items = Array.isArray(src.hiitSessions) ? src.hiitSessions : [];
    items.forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item) return;
      const dateISO = normalizeToISODate(item.dateISO || item.date);
      const id = String(item.id || `hiit_${dateISO}_${idx}`);
      const raw = { ...item, id, dateISO };
      const hrrTxt = raw.hrr60 !== null && raw.hrr60 !== undefined ? ` • HRR60 ${raw.hrr60}` : '';
      list.push({
        id,
        dateISO,
        tableKey,
        title: `4x4 • ${Number(raw.speedTiro || 0).toFixed(1).replace('.', ',')} km/h`,
        subtitle: `FC méd ${raw.fcMedia ?? '—'} • FC fin ${raw.fcFinal ?? '—'}${hrrTxt}`,
        raw,
        row: buildRowArrayForTableV3(tableKey, raw)
      });
    });
  } else if (tableKey === 'zona2') {
    const items = Array.isArray(src.z2Sessions) ? src.z2Sessions : [];
    items.forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item) return;
      const dateISO = normalizeToISODate(item.dateISO || item.date);
      const id = String(item.id || `z2_${dateISO}_${idx}`);
      const raw = { ...item, id, dateISO };
      list.push({
        id,
        dateISO,
        tableKey,
        title: `Zona 2 • ${Number(raw.dist || 0).toFixed(2).replace('.', ',')} km`,
        subtitle: `${raw.timeMin ?? '—'} min • FC ${raw.fc ?? '—'} bpm`,
        raw,
        row: buildRowArrayForTableV3(tableKey, raw)
      });
    });
  } else if (tableKey === 'impedancia') {
    const items = Array.isArray(src.bioHistory) ? src.bioHistory : [];
    items.forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item) return;
      const dateISO = normalizeToISODate(item.date || item.dateISO);
      const id = String(item.id || `bio_${dateISO}_${idx}`);
      const raw = { ...item, id, date: dateISO, dateISO };
      list.push({
        id,
        dateISO,
        tableKey,
        title: `${Number(raw.weight || 0).toFixed(1).replace('.', ',')} kg`,
        subtitle: `Gord. ${raw.fat ?? '—'}% • Músc. ${raw.muscle ?? '—'}% • Visc. ${raw.visceral ?? '—'}`,
        raw,
        row: buildRowArrayForTableV3(tableKey, raw)
      });
    });
  } else if (tableKey === 'prontidao') {
    const items = Array.isArray(src.readinessHistory) ? src.readinessHistory : [];
    items.forEach((/** @type {any} */ item, /** @type {number} */ idx) => {
      if (!item) return;
      const dateISO = normalizeToISODate(item.dateISO || item.date);
      const id = String(item.id || `pron_${dateISO}_${idx}`);
      const raw = { ...item, id, dateISO };
      list.push({
        id,
        dateISO,
        tableKey,
        title: `Prontidão • RMSSD ${raw.rmssd ?? '—'} ms`,
        subtitle: `FC rep ${raw.restingHr ?? '—'} • Sono ${raw.sleepHours ?? '—'}h • Energia ${raw.energy ?? '—'}/5`,
        raw,
        row: buildRowArrayForTableV3(tableKey, raw)
      });
    });
  }

  list.sort((a, b) => String(b.dateISO || '').localeCompare(String(a.dateISO || '')));
  return list;
}

/**
 * Build RFC-4180 formula-safe CSV for one SCHEMA_PL40 v3 table.
 * @param {string} tableKey
 * @param {any} [sourceData]
 * @param {{ withBom?: boolean }} [options]
 * @returns {string}
 */
function buildCsvForTableV3(tableKey, sourceData, options) {
  const tablesMap = /** @type {Record<string, { columns: Array<string> }>} */ (SCHEMA_PL40 && SCHEMA_PL40.tables ? SCHEMA_PL40.tables : {});
  const spec = tablesMap[tableKey] || null;
  if (!spec) return '';
  const opts = options && typeof options === 'object' ? options : {};
  const records = getHistoryRecordsForTable(tableKey, sourceData);
  const headerLine = spec.columns.map(escapeCsvCell).join(',');
  const dataLines = records.map(item => item.row.map(escapeCsvCell).join(','));
  const body = [headerLine, ...dataLines].join('\r\n');
  return opts.withBom === false ? body : `\uFEFF${body}`;
}

/**
 * Build unified multi-table summary CSV across all 6 SCHEMA_PL40 v3 tables.
 * @param {any} [sourceData]
 * @param {{ withBom?: boolean }} [options]
 * @returns {string}
 */
function buildUnifiedHistoryCsvV3(sourceData, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const headers = ['tabela', 'id', 'data', 'titulo', 'resumo'];
  /** @type {Array<string>} */
  const rows = [];
  const metaMap = /** @type {Record<string, { key: string, label: string, sheet: string }>} */ (HISTORY_TABLE_META);
  Object.keys(metaMap).forEach(tableKey => {
    const records = getHistoryRecordsForTable(tableKey, sourceData);
    records.forEach(item => {
      rows.push([
        metaMap[tableKey].sheet,
        item.id,
        formatIsoDateToBR(item.dateISO),
        item.title,
        item.subtitle
      ].map(escapeCsvCell).join(','));
    });
  });
  const body = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  return opts.withBom === false ? body : `\uFEFF${body}`;
}

/**
 * Trigger browser CSV download (or clipboard fallback).
 * @param {string} tableKey
 */
function exportHistoryCsvV3(tableKey) {
  const isAll = !tableKey || tableKey === 'all';
  const csvText = isAll
    ? buildUnifiedHistoryCsvV3(dashboardData, { withBom: true })
    : buildCsvForTableV3(tableKey, dashboardData, { withBom: true });

  if (!csvText) {
    if (typeof showToast === 'function') showToast('Tabela inválida para exportação CSV.');
    return false;
  }

  const fileSlug = isAll ? 'historico-v3' : String(tableKey).toLowerCase();
  const fileName = `pulselift40-${fileSlug}-${getLocalISODate()}.csv`;

  try {
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (typeof showToast === 'function') showToast(`CSV v3 exportado (${fileName}).`);
    return true;
  } catch (e) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(csvText).then(() => {
        if (typeof showToast === 'function') showToast('CSV copiado para a área de transferência.');
      }).catch(() => {});
    }
    return false;
  }
}

/**
 * Snapshot current dashboardData arrays for 6s undo rollback.
 */
function cloneDashboardHistorySnapshot() {
  return {
    hypertrophySessions: JSON.parse(JSON.stringify(dashboardData.hypertrophySessions || [])),
    sessions: JSON.parse(JSON.stringify(dashboardData.sessions || [])),
    hiitSessions: JSON.parse(JSON.stringify(dashboardData.hiitSessions || [])),
    z2Sessions: JSON.parse(JSON.stringify(dashboardData.z2Sessions || [])),
    bioHistory: JSON.parse(JSON.stringify(dashboardData.bioHistory || [])),
    readinessHistory: JSON.parse(JSON.stringify(dashboardData.readinessHistory || []))
  };
}

/**
 * Refresh local cache and dependent views after CRUD mutation or rollback.
 */
function refreshHistoryDependentViews() {
  if (typeof saveCloudHistoryCache === 'function') {
    saveCloudHistoryCache();
  }
  if (typeof updateMotorReadinessUI === 'function') updateMotorReadinessUI();
  if (typeof renderDashboard === 'function') renderDashboard();
  if (typeof updateSummaryMetrics === 'function') updateSummaryMetrics();
}

/**
 * Restore dashboardData from snapshot (used by 6s Undo).
 * @param {any} snapshot
 */
function restoreLocalHistorySnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return false;
  dashboardData.hypertrophySessions = JSON.parse(JSON.stringify(snapshot.hypertrophySessions || []));
  dashboardData.sessions = JSON.parse(JSON.stringify(snapshot.sessions || []));
  dashboardData.hiitSessions = JSON.parse(JSON.stringify(snapshot.hiitSessions || []));
  dashboardData.z2Sessions = JSON.parse(JSON.stringify(snapshot.z2Sessions || []));
  dashboardData.bioHistory = JSON.parse(JSON.stringify(snapshot.bioHistory || []));
  dashboardData.readinessHistory = JSON.parse(JSON.stringify(snapshot.readinessHistory || []));
  refreshHistoryDependentViews();
  return true;
}

/**
 * Build a stable session grouping key for hypertrophy records (UUID sessionId or date fallback).
 * @param {string} sessionId
 * @param {string} dateISO
 * @returns {string}
 */
function buildHypertrophySessionGroupKey(sessionId, dateISO) {
  const cleanSid = String(sessionId || '').trim();
  if (cleanSid) return `sid:${cleanSid}`;
  return `date:${normalizeToISODate(dateISO)}`;
}

/**
 * Group hypertrophy history records by sessionId (or dateISO fallback), preserving order.
 * @param {Array<{ id: string, dateISO: string, tableKey: string, title: string, subtitle: string, raw: any, row: Array<any> }>} records
 */
function groupHypertrophyHistoryRecords(records) {
  /** @type {Map<string, { groupKey: string, sessionId: string, dateISO: string, totalTonnage: number, seriesCount: number, records: Array<any> }>} */
  const map = new Map();
  (Array.isArray(records) ? records : []).forEach(rec => {
    if (!rec) return;
    const raw = rec.raw || {};
    const sid = String(raw.sessionId || '').trim();
    const dateISO = normalizeToISODate(rec.dateISO || raw.dateISO || '');
    const groupKey = buildHypertrophySessionGroupKey(sid, dateISO);
    let grp = map.get(groupKey);
    if (!grp) {
      grp = {
        groupKey,
        sessionId: sid,
        dateISO,
        totalTonnage: 0,
        seriesCount: 0,
        records: []
      };
      map.set(groupKey, grp);
    }
    const ton = (Number(raw.weight) || 0) * (Number(raw.reps) || 0);
    grp.totalTonnage += ton;
    grp.seriesCount += 1;
    grp.records.push(rec);
  });
  return Array.from(map.values());
}

/**
 * Remove an entire hypertrophy session (all sets sharing sessionId or legacy dateISO) plus linked Sessoes row.
 * @param {string} groupKey
 */
function applyLocalHypertrophySessionDelete(groupKey) {
  const rawKey = String(groupKey || '').trim();
  if (!rawKey) return { ok: false, error: 'Sessão inválida.' };

  const isSidKey = rawKey.startsWith('sid:');
  const isDateKey = rawKey.startsWith('date:');
  const targetSid = isSidKey ? rawKey.slice(4).trim() : (!isDateKey ? rawKey : '');
  const targetDate = isDateKey ? normalizeToISODate(rawKey.slice(5).trim()) : '';

  const prevSnapshot = cloneDashboardHistorySnapshot();
  /** @type {Array<string>} */
  const seriesIds = [];
  let removedTonnage = 0;
  let matchedDateISO = targetDate;
  /** @type {Array<HypertrophySession>} */
  const nextSessions = [];

  (dashboardData.hypertrophySessions || []).forEach(sess => {
    const sessDate = normalizeToISODate(sess && (sess.dateISO || sess.date));
    const sessSid = String((sess && sess.sessionId) || '').trim();
    const sets = Array.isArray(sess && sess.sets) ? sess.sets : [];
    /** @type {Array<WorkoutSet>} */
    const kept = [];

    sets.forEach(st => {
      const stSid = String((st && st.sessionId) || sessSid || '').trim();
      const stDate = normalizeToISODate((st && st.dateISO) || sessDate);
      const match = targetSid
        ? (stSid === targetSid)
        : (!stSid && stDate === targetDate);

      if (match) {
        const sid = String((st && st.id) || '').trim();
        if (sid) seriesIds.push(sid);
        removedTonnage += (Number(st && st.weight) || 0) * (Number(st && st.reps) || 0);
        if (!matchedDateISO && stDate) matchedDateISO = stDate;
      } else {
        kept.push(st);
      }
    });

    if (kept.length > 0) {
      const ton = kept.reduce((acc, s) => acc + ((Number(s.weight) || 0) * (Number(s.reps) || 0)), 0);
      nextSessions.push({ ...sess, sets: kept, tonnage: ton });
    }
  });

  if (seriesIds.length === 0) {
    return { ok: false, error: 'Nenhuma série encontrada para esta sessão.' };
  }

  dashboardData.hypertrophySessions = nextSessions;

  /** @type {Array<string>} */
  const linkedSessionIds = [];
  const hasRemainingForDate = matchedDateISO
    ? nextSessions.some(s => normalizeToISODate(s && (s.dateISO || s.date)) === matchedDateISO)
    : true;

  if (Array.isArray(dashboardData.sessions) && dashboardData.sessions.length > 0) {
    dashboardData.sessions = dashboardData.sessions.filter(item => {
      if (!item) return true;
      const itemId = String(item.id || '').trim();
      const itemDate = normalizeToISODate(item.dateISO || item.date);
      const isStrengthType = /^(hipertrofia|forca|força|strength)$/i.test(String(item.type || '').trim());
      const matchBySid = Boolean(targetSid && itemId === targetSid);
      const matchByLegacyDate = Boolean(!targetSid && !hasRemainingForDate && matchedDateISO && itemDate === matchedDateISO && isStrengthType);
      if (matchBySid || matchByLegacyDate) {
        if (itemId) linkedSessionIds.push(itemId);
        return false;
      }
      return true;
    });
  }

  refreshHistoryDependentViews();
  return {
    ok: true,
    prevSnapshot,
    seriesIds,
    linkedSessionIds,
    removedSeriesCount: seriesIds.length,
    dateISO: matchedDateISO,
    totalTonnage: Math.round(removedTonnage)
  };
}

/**
 * Remove one record by UUID from local dashboardData and return rollback snapshot.
 * @param {string} tableKey
 * @param {string} id
 */
function applyLocalHistoryDelete(tableKey, id) {
  const targetId = String(id || '').trim();
  if (!targetId) return null;
  const prevSnapshot = cloneDashboardHistorySnapshot();
  let removed = false;

  if (tableKey === 'hipertrofia') {
    /** @type {Array<HypertrophySession>} */
    const nextSessions = [];
    (dashboardData.hypertrophySessions || []).forEach(sess => {
      const sets = Array.isArray(sess.sets) ? sess.sets : [];
      const kept = sets.filter(st => String(st && st.id || '') !== targetId);
      if (kept.length !== sets.length) removed = true;
      if (kept.length > 0) {
        const ton = kept.reduce((acc, s) => acc + ((Number(s.weight) || 0) * (Number(s.reps) || 0)), 0);
        nextSessions.push({ ...sess, sets: kept, tonnage: ton });
      }
    });
    if (removed) dashboardData.hypertrophySessions = nextSessions;
  } else {
    /** @type {Record<string, 'sessions' | 'hiitSessions' | 'z2Sessions' | 'bioHistory' | 'readinessHistory'>} */
    const propMap = {
      sessoes: 'sessions',
      hiit4x4: 'hiitSessions',
      zona2: 'z2Sessions',
      impedancia: 'bioHistory',
      prontidao: 'readinessHistory'
    };
    const prop = propMap[tableKey];
    const dashRecord = /** @type {Record<string, Array<any>>} */ (/** @type {unknown} */ (dashboardData));
    if (prop && Array.isArray(dashRecord[prop])) {
      const prevLen = dashRecord[prop].length;
      dashRecord[prop] = dashRecord[prop].filter(item => String(item && item.id || '') !== targetId);
      removed = dashRecord[prop].length !== prevLen;
    }
  }

  if (!removed) return null;
  refreshHistoryDependentViews();
  return prevSnapshot;
}

/**
 * Update one record by UUID locally and build the exact v3 row array for Apps Script updateRow.
 * @param {string} tableKey
 * @param {string} id
 * @param {Record<string, any>} patch
 */
function applyLocalHistoryUpdate(tableKey, id, patch) {
  const targetId = String(id || '').trim();
  if (!targetId || !patch || typeof patch !== 'object') {
    return { ok: false, error: 'Dados inválidos para edição.' };
  }
  const prevSnapshot = cloneDashboardHistorySnapshot();
  /** @type {any} */
  let updatedRec = null;

  /** @param {any} v */
  const numOrNull = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };

  if (tableKey === 'hipertrofia') {
    /** @type {any} */
    let found = null;
    /** @type {Array<HypertrophySession>} */
    const nextSessions = [];
    (dashboardData.hypertrophySessions || []).forEach(sess => {
      const sets = Array.isArray(sess.sets) ? sess.sets : [];
      /** @type {Array<WorkoutSet>} */
      const kept = [];
      sets.forEach(st => {
        if (String(st && st.id || '') === targetId) {
          const nextDateISO = normalizeToISODate(patch.dateISO || sess.dateISO || sess.date);
          const nextW = Math.max(0, Number(numOrNull(patch.weight) ?? st.weight ?? 0));
          const nextR = Math.max(1, Math.round(Number(numOrNull(patch.reps) ?? st.reps ?? 1)));
          const nextRir = patch.rir !== undefined ? numOrNull(patch.rir) : (st.rir ?? null);
          const nextMachine = String(patch.machine !== undefined ? patch.machine : st.machine).trim() || st.machine;
          found = {
            ...st,
            id: targetId,
            dateISO: nextDateISO,
            sessionId: st.sessionId || sess.sessionId || '',
            machine: nextMachine,
            weight: nextW,
            reps: nextR,
            rir: nextRir
          };
          if (nextDateISO === normalizeToISODate(sess.dateISO || sess.date)) {
            kept.push(found);
          }
        } else {
          kept.push(st);
        }
      });
      if (kept.length > 0) {
        const ton = kept.reduce((acc, s) => acc + ((Number(s.weight) || 0) * (Number(s.reps) || 0)), 0);
        nextSessions.push({ ...sess, sets: kept, tonnage: ton });
      }
    });
    if (found) {
      const existingTarget = nextSessions.find(s => normalizeToISODate(s.dateISO || s.date) === found.dateISO);
      if (existingTarget) {
        if (!existingTarget.sets.some(s => s.id === targetId)) {
          existingTarget.sets.push(found);
          existingTarget.tonnage = existingTarget.sets.reduce((acc, s) => acc + ((Number(s.weight) || 0) * (Number(s.reps) || 0)), 0);
        }
      } else {
        const w = Math.max(0, Number(found.weight) || 0);
        const r = Number(found.reps) || 0;
        const effW = typeof resolveEffectiveExerciseLoad === 'function' ? resolveEffectiveExerciseLoad(found.machine, w) : w;
        const estRm = typeof estimateExercise1RM === 'function'
          ? Number(estimateExercise1RM(found.machine, w, r, found.rir).toFixed(1))
          : (typeof estimate1RM === 'function' ? Number(estimate1RM(w, r, found.rir).toFixed(1)) : w);
        nextSessions.push({
          dateISO: found.dateISO,
          date: formatIsoDateToBR(found.dateISO),
          sessionId: found.sessionId || '',
          sets: [found],
          tonnage: Math.round(effW * r),
          reps: r,
          setsCount: 1,
          peak1RM: estRm,
          avg1RM: estRm
        });
      }
      nextSessions.sort((a, b) => String(a.dateISO || '').localeCompare(String(b.dateISO || '')));
      dashboardData.hypertrophySessions = nextSessions;
      updatedRec = found;
    }
  } else if (tableKey === 'hiit4x4') {
    const arr = dashboardData.hiitSessions || [];
    const idx = arr.findIndex(item => String(item && item.id || '') === targetId);
    if (idx >= 0) {
      const cur = arr[idx];
      const fcFinalVal = patch.fcFinal !== undefined ? numOrNull(patch.fcFinal) : cur.fcFinal;
      const hrr60Val = patch.hrr60 !== undefined ? numOrNull(patch.hrr60) : cur.hrr60;
      const next = {
        ...cur,
        id: targetId,
        dateISO: normalizeToISODate(patch.dateISO || cur.dateISO),
        speedTiro: numOrNull(patch.speedTiro) ?? cur.speedTiro,
        speedDesc: patch.speedDesc !== undefined ? numOrNull(patch.speedDesc) : cur.speedDesc,
        fcMedia: patch.fcMedia !== undefined ? numOrNull(patch.fcMedia) : cur.fcMedia,
        fcFinal: fcFinalVal,
        hrr60: hrr60Val,
        dropBpm: (fcFinalVal !== null && hrr60Val !== null) ? Math.max(0, fcFinalVal - hrr60Val) : null,
        notes: patch.notes !== undefined ? String(patch.notes).trim() : (cur.notes || '')
      };
      arr[idx] = next;
      updatedRec = next;
    }
  } else if (tableKey === 'zona2') {
    const arr = dashboardData.z2Sessions || [];
    const idx = arr.findIndex(item => String(item && item.id || '') === targetId);
    if (idx >= 0) {
      const cur = arr[idx];
      const dist = numOrNull(patch.dist) ?? cur.dist;
      const timeMin = patch.timeMin !== undefined ? numOrNull(patch.timeMin) : cur.timeMin;
      const speed = (dist && timeMin && timeMin > 0) ? Math.round((dist / (timeMin / 60)) * 10) / 10 : cur.speed;
      const next = {
        ...cur,
        id: targetId,
        dateISO: normalizeToISODate(patch.dateISO || cur.dateISO),
        dist,
        timeMin,
        speed,
        fc: patch.fc !== undefined ? numOrNull(patch.fc) : cur.fc,
        fcMax: patch.fcMax !== undefined ? numOrNull(patch.fcMax) : cur.fcMax,
        notes: patch.notes !== undefined ? String(patch.notes).trim() : (cur.notes || '')
      };
      arr[idx] = next;
      updatedRec = next;
    }
  } else if (tableKey === 'impedancia') {
    const arr = dashboardData.bioHistory || [];
    const idx = arr.findIndex(item => String(item && item.id || '') === targetId);
    if (idx >= 0) {
      const cur = arr[idx];
      const nextDate = normalizeToISODate(patch.dateISO || cur.date);
      const next = {
        ...cur,
        id: targetId,
        date: nextDate,
        dateISO: nextDate,
        weight: numOrNull(patch.weight) ?? cur.weight,
        bmi: patch.bmi !== undefined ? numOrNull(patch.bmi) : cur.bmi,
        fat: patch.fat !== undefined ? numOrNull(patch.fat) : cur.fat,
        muscle: patch.muscle !== undefined ? numOrNull(patch.muscle) : cur.muscle,
        rm: patch.rm !== undefined ? numOrNull(patch.rm) : cur.rm,
        age: patch.age !== undefined ? numOrNull(patch.age) : cur.age,
        visceral: patch.visceral !== undefined ? numOrNull(patch.visceral) : cur.visceral
      };
      arr[idx] = next;
      updatedRec = next;
    }
  } else if (tableKey === 'prontidao') {
    const arr = dashboardData.readinessHistory || [];
    const idx = arr.findIndex(item => String(item && item.id || '') === targetId);
    if (idx >= 0) {
      const cur = arr[idx];
      const next = {
        ...cur,
        id: targetId,
        dateISO: normalizeToISODate(patch.dateISO || cur.dateISO),
        restingHr: patch.restingHr !== undefined ? numOrNull(patch.restingHr) : cur.restingHr,
        rmssd: patch.rmssd !== undefined ? numOrNull(patch.rmssd) : cur.rmssd,
        sleepHours: patch.sleepHours !== undefined ? numOrNull(patch.sleepHours) : cur.sleepHours,
        sleepQuality: patch.sleepQuality !== undefined ? numOrNull(patch.sleepQuality) : cur.sleepQuality,
        soreness: patch.soreness !== undefined ? numOrNull(patch.soreness) : cur.soreness,
        energy: patch.energy !== undefined ? numOrNull(patch.energy) : cur.energy
      };
      arr[idx] = next;
      updatedRec = next;
    }
  } else if (tableKey === 'sessoes') {
    const arr = dashboardData.sessions || [];
    const idx = arr.findIndex(item => String(item && item.id || '') === targetId);
    if (idx >= 0) {
      const cur = arr[idx];
      const dur = patch.durationMin !== undefined ? numOrNull(patch.durationMin) : cur.durationMin;
      const srpe = patch.srpe !== undefined ? numOrNull(patch.srpe) : cur.srpe;
      const next = {
        ...cur,
        id: targetId,
        dateISO: normalizeToISODate(patch.dateISO || cur.dateISO),
        durationMin: dur,
        srpe,
        load: (dur !== null && srpe !== null) ? Math.round(dur * srpe) : null,
        notes: patch.notes !== undefined ? String(patch.notes).trim() : (cur.notes || '')
      };
      arr[idx] = next;
      updatedRec = next;
    }
  }

  if (!updatedRec) {
    return { ok: false, error: 'Registro não encontrado no histórico local.' };
  }
  const row = buildRowArrayForTableV3(tableKey, updatedRec);
  refreshHistoryDependentViews();
  return { ok: true, record: updatedRec, row, prevSnapshot };
}

/**
 * Persist an updateRow mutation to Apps Script (or enqueue offline on transient failure).
 * @param {string} tableKey
 * @param {string} id
 * @param {Array<any>} row
 */
async function sendCloudRowUpdate(tableKey, id, row) {
  const payload = {
    action: 'updateRow',
    target: tableKey,
    id: String(id || '').trim(),
    row,
    requestId: buildRequestId()
  };
  if (!appState.sheetsWebhookUrl || !appState.sheetsWebhookUrl.startsWith('https://')) {
    return { ok: true, localOnly: true };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueuePendingSync(payload);
    return { ok: true, queued: true };
  }
  try {
    const res = await postToSheetsWebhook(payload);
    return { ok: true, cloud: true, response: res };
  } catch (err) {
    const e = /** @type {SyncHttpError} */ (err);
    const cat = typeof classifySyncError === 'function' ? classifySyncError(e) : 'TRANSIENT';
    if (cat === 'TRANSIENT') {
      enqueuePendingSync(payload);
      return { ok: true, queued: true, error: e && e.message ? e.message : '' };
    }
    return { ok: false, code: e && e.code ? e.code : 'SYNC_ERROR', error: e && e.message ? e.message : 'Erro ao atualizar na nuvem.' };
  }
}

/**
 * Persist a deleteRows mutation to Apps Script (or enqueue offline on transient failure).
 * @param {string} tableKey
 * @param {Array<string>} ids
 */
async function sendCloudRowDelete(tableKey, ids) {
  const cleanIds = (Array.isArray(ids) ? ids : []).map(x => String(x || '').trim()).filter(Boolean);
  if (cleanIds.length === 0) return { ok: false, error: 'Nenhum id informado.' };
  const payload = {
    action: 'deleteRows',
    target: tableKey,
    ids: cleanIds,
    requestId: buildRequestId()
  };
  if (!appState.sheetsWebhookUrl || !appState.sheetsWebhookUrl.startsWith('https://')) {
    return { ok: true, localOnly: true };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueuePendingSync(payload);
    return { ok: true, queued: true };
  }
  try {
    const res = await postToSheetsWebhook(payload);
    return { ok: true, cloud: true, response: res };
  } catch (err) {
    const e = /** @type {SyncHttpError} */ (err);
    const cat = typeof classifySyncError === 'function' ? classifySyncError(e) : 'TRANSIENT';
    if (cat === 'TRANSIENT') {
      enqueuePendingSync(payload);
      return { ok: true, queued: true, error: e && e.message ? e.message : '' };
    }
    return { ok: false, code: e && e.code ? e.code : 'SYNC_ERROR', error: e && e.message ? e.message : 'Erro ao excluir na nuvem.' };
  }
}

/**
 * Persist an atomic multi-table batchDeleteRows mutation to Apps Script (or enqueue offline as 1 atomic item).
 * @param {Array<{ target: string, ids: Array<string> }>} operations
 */
async function sendCloudBatchRowDelete(operations) {
  const cleanOps = (Array.isArray(operations) ? operations : [])
    .map(op => {
      const target = String((op && op.target) || '').trim();
      const ids = Array.from(new Set((Array.isArray(op && op.ids) ? op.ids : []).map(x => String(x || '').trim()).filter(Boolean)));
      return { target, ids };
    })
    .filter(op => op.target && op.ids.length > 0);

  if (cleanOps.length === 0) return { ok: false, error: 'Nenhuma operação válida informada.' };
  const payload = {
    action: 'batchDeleteRows',
    operations: cleanOps,
    requestId: buildRequestId()
  };
  if (!appState.sheetsWebhookUrl || !appState.sheetsWebhookUrl.startsWith('https://')) {
    return { ok: true, localOnly: true };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueuePendingSync(payload);
    return { ok: true, queued: true };
  }
  try {
    const res = await postToSheetsWebhook(payload);
    return { ok: true, cloud: true, response: res };
  } catch (err) {
    const e = /** @type {SyncHttpError} */ (err);
    const cat = typeof classifySyncError === 'function' ? classifySyncError(e) : 'TRANSIENT';
    if (cat === 'TRANSIENT') {
      enqueuePendingSync(payload);
      return { ok: true, queued: true, error: e && e.message ? e.message : '' };
    }
    return { ok: false, code: e && e.code ? e.code : 'SYNC_ERROR', error: e && e.message ? e.message : 'Erro ao excluir lote na nuvem.' };
  }
}

/**
 * Persist grouped hypertrophy session deletion atomically (Hipertrofia + linked Sessoes in 1 round-trip).
 * @param {Array<string>} seriesIds
 * @param {Array<string>} [linkedSessionIds]
 */
async function sendCloudHypertrophySessionDelete(seriesIds, linkedSessionIds = []) {
  const cleanSeries = Array.from(new Set((Array.isArray(seriesIds) ? seriesIds : []).map(x => String(x || '').trim()).filter(Boolean)));
  if (cleanSeries.length === 0) return { ok: false, error: 'Nenhum id de série informado.' };

  const cleanLinked = Array.from(new Set((Array.isArray(linkedSessionIds) ? linkedSessionIds : []).map(x => String(x || '').trim()).filter(Boolean)));
  if (cleanLinked.length === 0) {
    return sendCloudRowDelete('hipertrofia', cleanSeries);
  }

  return sendCloudBatchRowDelete([
    { target: 'hipertrofia', ids: cleanSeries },
    { target: 'sessoes', ids: cleanLinked }
  ]);
}
