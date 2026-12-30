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

function buildDashboardV3Formulas_() {
  var pm = resolveDashboardProfileMetrics_();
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
    T6: '=IFERROR(COUNTIF(G11:G22, ">0"), 0)',
    V6: '=IFERROR(ROUND((B6*(1-(D6/100)))/' + pm.heightSq + ', 2), 0)',
    X6: '=IFERROR(ROUND(100*COUNTIFS(Zona2!G2:G, ">=' + pm.z2Min + '", Zona2!G2:G, "<=' + pm.z2Max + '")/COUNTIF(Zona2!G2:G, ">0"), 0), 0)',
    Z6: '=IFERROR(INDEX(FILTER(HIIT!H2:H-HIIT!I2:I, ISNUMBER(HIIT!H2:H), ISNUMBER(HIIT!I2:I), HIIT!H2:H>0, HIIT!I2:I>0), COUNTA(FILTER(HIIT!I2:I, ISNUMBER(HIIT!H2:H), ISNUMBER(HIIT!I2:I), HIIT!H2:H>0, HIIT!I2:I>0))), 0)',
    AB6: '=IFERROR(INDEX(FILTER(HIIT!D2:D, ISNUMBER(HIIT!D2:D), HIIT!D2:D>0), COUNTA(FILTER(HIIT!D2:D, ISNUMBER(HIIT!D2:D), HIIT!D2:D>0))), 0)'
  };
  var progMatrix = [];
  for (var row = 11; row <= 22; row++) {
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
  return { kpis: kpis, progMatrix: progMatrix };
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
      var v3Formulas = buildDashboardV3Formulas_();
      writeCellMap_(shDash, v3Formulas.kpis, false, 'Dashboard', updated);
      var kpiFmts = { V6: '0.00" kg/m²"', X6: '0"%"', Z6: '0" bpm"', AB6: '0.0" km/h"' };
      var fmtKeys = Object.keys(kpiFmts);
      for (var fk = 0; fk < fmtKeys.length; fk++) { var fr = shDash.getRange(fmtKeys[fk]); if (typeof fr.setNumberFormat === 'function') fr.setNumberFormat(kpiFmts[fmtKeys[fk]]); }
      writeFormulaMatrix_(shDash, 'C11:I22', v3Formulas.progMatrix, updated);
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

    shDash.getRange('C23').setFormula('=IFERROR(SUM(C11:C22), 0)');
    shDash.getRange('F23').setFormula('=IFERROR(SUM(F11:F22), 0)');
    shDash.getRange('G23').setFormula('=IFERROR(AVERAGE(G11:G22), 0)');
    shDash.getRange('I23').setFormula('=IFERROR(AVERAGE(I11:I22), 0)');
    updated.push('Dashboard!C23,F23,G23,I23');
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

  return { status: 'ok', schemaVersion: activeVersion, updatedCount: updated.length, updated: updated };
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
