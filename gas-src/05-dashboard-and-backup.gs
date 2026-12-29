function buildDashboardV3Formulas_() {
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
    T6: '=IFERROR(COUNTIF(G11:G22, ">0"), 0)'
  };
  var progMatrix = [];
  for (var row = 11; row <= 22; row++) {
    progMatrix.push([
      '=COUNTIF(Hipertrofia!$E$2:$E, B' + row + ')',
      '=IFERROR(MAXIFS(Hipertrofia!$F$2:$F, Hipertrofia!$E$2:$E, B' + row + '), 0)',
      '=IFERROR(MAXIFS(Hipertrofia!$G$2:$G, Hipertrofia!$E$2:$E, B' + row + ', Hipertrofia!$F$2:$F, D' + row + '), 0)',
      '=IFERROR(SUMIFS(Hipertrofia!$I$2:$I, Hipertrofia!$E$2:$E, B' + row + '), 0)',
      '=IFERROR(MAXIFS(Hipertrofia!$J$2:$J, Hipertrofia!$E$2:$E, B' + row + '), 0)',
      '=IF(D' + row + '=0, "-", IF(D' + row + '*(1+E' + row + '/30)>=(D' + row + '+5)*(1+10/30), (D' + row + '+5)&" kg x 8 reps", D' + row + '&" kg x "&(E' + row + '+1)&" reps"))',
      '=IF(D' + row + '=0, 0, IF(D' + row + '*(1+E' + row + '/30)>=(D' + row + '+5)*(1+10/30), ROUND((D' + row + '+5)*(1+10/30), 1), ROUND(D' + row + '*(1+(E' + row + '+1)/30), 1)))'
    ]);
  }
  return { kpis: kpis, progMatrix: progMatrix };
}

function fixSheetFormulasOnce() {
  var ss = SpreadsheetApp.openById(getSpreadsheetId_());
  var activeVersion = getActiveSchemaVersion_(ss);
  var isV3 = activeVersion.indexOf('3.') === 0;
  var updated = [];

  var shDash = ss.getSheetByName('Dashboard');
  if (shDash) {
    var dashLabels = {
      P5: 'MASSA MAGRA (KG)',
      R5: 'EF ZONA 2 (M/BPM)',
      T5: 'PRS ATIVOS'
    };
    var dashLabelKeys = Object.keys(dashLabels);
    for (var dl = 0; dl < dashLabelKeys.length; dl++) {
      var dlA1 = dashLabelKeys[dl];
      var rng = shDash.getRange(dlA1);
      if (typeof rng.setValue === 'function') {
        rng.setValue(dashLabels[dlA1]);
        updated.push('Dashboard!' + dlA1);
      }
    }

    if (isV3) {
      var v3Formulas = buildDashboardV3Formulas_();
      var v3KpiKeys = Object.keys(v3Formulas.kpis);
      for (var vk = 0; vk < v3KpiKeys.length; vk++) {
        var v3A1 = v3KpiKeys[vk];
        shDash.getRange(v3A1).setFormula(v3Formulas.kpis[v3A1]);
        updated.push('Dashboard!' + v3A1);
      }

      var progRange = shDash.getRange('C11:I22');
      if (progRange && typeof progRange.setFormulas === 'function') {
        progRange.setFormulas(v3Formulas.progMatrix);
        updated.push('Dashboard!C11:I22');
      } else {
        var colsV3 = ['C', 'D', 'E', 'F', 'G', 'H', 'I'];
        for (var rIdx = 0; rIdx < v3Formulas.progMatrix.length; rIdx++) {
          var rNum = 11 + rIdx;
          for (var cIdx = 0; cIdx < colsV3.length; cIdx++) {
            shDash.getRange(colsV3[cIdx] + rNum).setFormula(v3Formulas.progMatrix[rIdx][cIdx]);
          }
          updated.push('Dashboard!C' + rNum + ':I' + rNum);
        }
      }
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
      var v2KpiKeys = Object.keys(dashKpis);
      for (var dk = 0; dk < v2KpiKeys.length; dk++) {
        var v2A1 = v2KpiKeys[dk];
        shDash.getRange(v2A1).setFormula(dashKpis[v2A1]);
        updated.push('Dashboard!' + v2A1);
      }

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
      var legacyRange = shDash.getRange('C11:I22');
      if (legacyRange && typeof legacyRange.setFormulas === 'function') {
        legacyRange.setFormulas(legacyMatrix);
        updated.push('Dashboard!C11:I22');
      } else {
        var colsV2 = ['C', 'D', 'E', 'F', 'G', 'H', 'I'];
        for (var lIdx = 0; lIdx < legacyMatrix.length; lIdx++) {
          var lRow = 11 + lIdx;
          for (var lc = 0; lc < colsV2.length; lc++) {
            shDash.getRange(colsV2[lc] + lRow).setFormula(legacyMatrix[lIdx][lc]);
          }
          updated.push('Dashboard!C' + lRow + ':I' + lRow);
        }
      }
    }

    shDash.getRange('C23').setFormula('=IFERROR(SUM(C11:C22), 0)');
    shDash.getRange('F23').setFormula('=IFERROR(SUM(F11:F22), 0)');
    shDash.getRange('G23').setFormula('=IFERROR(AVERAGE(G11:G22), 0)');
    shDash.getRange('I23').setFormula('=IFERROR(AVERAGE(I11:I22), 0)');
    updated.push('Dashboard!C23,F23,G23,I23');
  }

  var shTreinos = !isV3 ? ss.getSheetByName('Treinos') : null;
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
    var treinosKpiKeys = Object.keys(treinosKpis);
    for (var tk = 0; tk < treinosKpiKeys.length; tk++) {
      var trA1 = treinosKpiKeys[tk];
      shTreinos.getRange(trA1).setFormula(treinosKpis[trA1]);
      updated.push('Treinos!' + trA1);
    }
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
