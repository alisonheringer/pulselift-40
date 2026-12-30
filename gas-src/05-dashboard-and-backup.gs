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
      '=IF(D' + row + '=0, "-", IF(D' + row + '*(1+E' + row + '/30)>=(D' + row + '+5)*(1+10/30), (D' + row + '+5)&" kg x 8 reps", D' + row + '&" kg x "&(E' + row + '+1)&" reps"))',
      '=IF(D' + row + '=0, 0, IF(D' + row + '*(1+E' + row + '/30)>=(D' + row + '+5)*(1+10/30), ROUND((D' + row + '+5)*(1+10/30), 1), ROUND(D' + row + '*(1+(E' + row + '+1)/30), 1)))'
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

  return {
    status: 'ok',
    action: 'syncGarmin',
    scanned: batch.length,
    remaining: Math.max(0, candidates.length - batch.length),
    imported: importedCount,
    paired: pairedCount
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
