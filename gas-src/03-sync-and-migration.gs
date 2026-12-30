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
