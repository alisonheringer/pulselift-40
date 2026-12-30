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
