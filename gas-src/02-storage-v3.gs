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
