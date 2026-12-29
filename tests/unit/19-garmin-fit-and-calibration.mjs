import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cloneRealm, readSrc } from './_helpers.mjs';

/**
 * Builds a valid binary Garmin FIT buffer from declarative definitions and data frames
 * matching Forerunner 55 field layouts (mesg 18, 19, 20, 26, 140, 211).
 * @param {Array<{ localNum: number, globalNum: number, fields: Array<{ num: number, size: number, type: number }>, rows: Array<Record<number, number | string>> }>} blocks
 * @returns {Uint8Array}
 */
function encodeFitBuffer(blocks) {
  /** @type {number[]} */
  const body = [];
  const pushU16LE = (/** @type {number} */ v) => { body.push(v & 0xFF, (v >>> 8) & 0xFF); };
  const pushU32LE = (/** @type {number} */ v) => {
    body.push(v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF);
  };
  const pushI32LE = (/** @type {number} */ v) => pushU32LE(v >>> 0);

  for (const blk of blocks) {
    // Definition message header: bit 6 = 1
    body.push(0x40 | (blk.localNum & 0x0F));
    body.push(0x00); // reserved
    body.push(0x00); // little-endian
    pushU16LE(blk.globalNum);
    body.push(blk.fields.length);
    for (const f of blk.fields) {
      body.push(f.num, f.size, f.type);
    }
    for (const row of blk.rows) {
      body.push(blk.localNum & 0x0F);
      for (const f of blk.fields) {
        const val = row[f.num];
        if (f.type === 0x07) {
          const str = typeof val === 'string' ? val : '';
          for (let i = 0; i < f.size; i++) {
            body.push(i < str.length ? str.charCodeAt(i) : 0);
          }
        } else if (f.size === 1) {
          body.push(val === undefined ? 0xFF : (Number(val) & 0xFF));
        } else if (f.size === 2) {
          pushU16LE(val === undefined ? 0xFFFF : Number(val));
        } else if (f.size === 4) {
          if (f.type === 0x85) {
            pushI32LE(val === undefined ? 0x7FFFFFFF : Number(val));
          } else {
            pushU32LE(val === undefined ? 0xFFFFFFFF : Number(val));
          }
        }
      }
    }
  }

  const hdr = new Uint8Array(14 + body.length + 2);
  const dv = new DataView(hdr.buffer);
  hdr[0] = 14;
  hdr[1] = 0x20;
  dv.setUint16(2, 2113, true);
  dv.setUint32(4, body.length, true);
  hdr[8] = 0x2E; hdr[9] = 0x46; hdr[10] = 0x49; hdr[11] = 0x54; // .FIT
  dv.setUint16(12, 0, true);
  for (let i = 0; i < body.length; i++) hdr[14 + i] = body[i];
  return hdr;
}

function makeGarminSandbox() {
  const schemaSrc = readSrc('src/data/schema.js');
  const physioSrc = readSrc('src/core/physiology.js');
  const physioLoadSrc = readSrc('src/core/physiology-load.js');
  const hrSrc = readSrc('src/core/hr-analytics.js');
  const fitSrc = readSrc('src/core/fit-parser.js');
  const utilsSrc = readSrc('src/core/utils.js');
  /** @type {Record<string, any>} */
  const sb = { window: {}, console, Uint8Array, ArrayBuffer, DataView, TextDecoder };
  vm.runInNewContext([schemaSrc, physioSrc, physioLoadSrc, hrSrc, fitSrc, utilsSrc].join('\n'), sb);
  return sb;
}

export function register(test) {
  test('Garmin FIT Parser: decodes Forerunner 55 4x4 interval session, exact HRR60, protocol, and Firstbeat VO2max', () => {
    const sb = makeGarminSandbox();
    // 2026-12-23 12:50:01 BRT => FIT timestamp 1166975401
    const t0 = 1166975401;
    const tEndTiro4 = t0 + 1860;
    const fitBytes = encodeFitBuffer([
      {
        localNum: 0,
        globalNum: 26, // workout
        fields: [{ num: 8, size: 16, type: 0x07 }],
        rows: [{ 8: 'Treino 4x4' }]
      },
      {
        localNum: 1,
        globalNum: 18, // session
        fields: [
          { num: 2, size: 4, type: 0x86 },
          { num: 5, size: 1, type: 0x00 },
          { num: 8, size: 4, type: 0x86 },
          { num: 9, size: 4, type: 0x86 },
          { num: 16, size: 1, type: 0x02 },
          { num: 17, size: 1, type: 0x02 },
          { num: 124, size: 4, type: 0x86 }
        ],
        rows: [{ 2: t0, 5: 1, 8: 1986000, 9: 457800, 16: 150, 17: 178, 124: 2305 }]
      },
      {
        localNum: 2,
        globalNum: 140, // Firstbeat physiological summary (VO2max 834873 -> 44.59; Load 7299128 -> 111.4)
        fields: [
          { num: 2, size: 4, type: 0x86 },
          { num: 7, size: 4, type: 0x86 }
        ],
        rows: [{ 2: 7299128, 7: 834873 }]
      },
      {
        localNum: 3,
        globalNum: 19, // 9 laps: warmup + 4x(240s tiro + 180s rec)
        fields: [
          { num: 253, size: 4, type: 0x86 },
          { num: 8, size: 4, type: 0x86 },
          { num: 16, size: 1, type: 0x02 },
          { num: 110, size: 4, type: 0x86 }
        ],
        rows: [
          { 253: t0 + 300,  8: 300000, 16: 138, 110: 2527 },
          { 253: t0 + 540,  8: 240000, 16: 167, 110: 2888 },
          { 253: t0 + 720,  8: 180000, 16: 164, 110: 1638 },
          { 253: t0 + 960,  8: 240000, 16: 172, 110: 2805 },
          { 253: t0 + 1140, 8: 180000, 16: 174, 110: 1694 },
          { 253: t0 + 1380, 8: 240000, 16: 174, 110: 2888 },
          { 253: t0 + 1560, 8: 180000, 16: 172, 110: 1694 },
          { 253: tEndTiro4, 8: 240000, 16: 178, 110: 2861 },
          { 253: tEndTiro4 + 180, 8: 180000, 16: 177, 110: 1472 } // 5.3 km/h active recovery
        ]
      },
      {
        localNum: 4,
        globalNum: 20, // 1 Hz records around end of Tiro 4 and +60s
        fields: [
          { num: 253, size: 4, type: 0x86 },
          { num: 3, size: 1, type: 0x02 }
        ],
        rows: [
          { 253: tEndTiro4 - 10, 3: 175 },
          { 253: tEndTiro4 - 2,  3: 176 },
          { 253: tEndTiro4,      3: 176 },
          { 253: tEndTiro4 + 30, 3: 164 },
          { 253: tEndTiro4 + 60, 3: 149 }
        ]
      }
    ]);

    const parsed = cloneRealm(sb.parseGarminFitBuffer(fitBytes));
    assert.equal(parsed.ok, true);
    const classified = cloneRealm(sb.classifyGarminActivity(parsed));
    assert.equal(classified.kind, 'hiit4x4');
    assert.equal(classified.dateISO, '2026-12-23');
    assert.equal(classified.treadmillSpeedNeedsManual, true);
    assert.equal(classified.intervalPeaks, '167|172|174|178');
    assert.equal(classified.fcFinal, 176);
    assert.equal(classified.hrr60, 149);
    assert.equal(classified.dropBpm, 27);
    assert.equal(classified.protocolo, 'ativo');
    assert.equal(classified.garminVo2Max, 44.59);
    assert.equal(classified.garminLoad, 111.4);
  });

  test('Garmin FIT Parser: decodes non-running strength (Outros), Monitor RHR (mesg 211), and pairs with Hipertrofia', () => {
    const sb = makeGarminSandbox();
    // 2026-11-13 21:10:53 BRT => late night strength session (>= 20:30)
    const tLate = 1163549453;
    const strFit = encodeFitBuffer([
      {
        localNum: 0,
        globalNum: 18,
        fields: [
          { num: 2, size: 4, type: 0x86 },
          { num: 5, size: 1, type: 0x00 },
          { num: 8, size: 4, type: 0x86 },
          { num: 11, size: 2, type: 0x84 },
          { num: 16, size: 1, type: 0x02 },
          { num: 17, size: 1, type: 0x02 }
        ],
        rows: [{ 2: tLate, 5: 0, 8: 1977000, 11: 163, 16: 102, 17: 126 }]
      },
      {
        localNum: 1,
        globalNum: 140,
        fields: [{ num: 2, size: 4, type: 0x86 }],
        rows: [{ 2: 425984 }] // 6.5 load
      }
    ]);

    const cStr = cloneRealm(sb.classifyGarminActivity(sb.parseGarminFitBuffer(strFit)));
    assert.equal(cStr.kind, 'forca');
    assert.equal(cStr.dateISO, '2026-11-13');
    assert.equal(cStr.lateNightAlert, true);
    assert.equal(cStr.durationMin, 33);
    assert.equal(cStr.avgHr, 102);
    assert.equal(cStr.maxHr, 126);
    assert.equal(cStr.garminLoad, 6.5);
    assert.ok(cStr.noteTag.includes('FC102/126') && cStr.noteTag.includes('L6.5'));

    // Chained Monitor file with mesg 211 (daily RHR 48, 7d RHR 51)
    const monFit = encodeFitBuffer([
      {
        localNum: 0,
        globalNum: 211,
        fields: [
          { num: 253, size: 4, type: 0x86 },
          { num: 0, size: 1, type: 0x02 },
          { num: 1, size: 1, type: 0x02 }
        ],
        rows: [{ 253: 1167245520, 0: 48, 1: 51 }]
      }
    ]);
    const cMon = cloneRealm(sb.classifyGarminActivity(sb.parseGarminFitBuffer(monFit)));
    assert.equal(cMon.kind, 'monitor');
    assert.equal(cMon.restingHrDaily, 48);
    assert.equal(cMon.restingHr7d, 51);

    // Pair strength sessions with Garmin telemetry + detect unpaired December workout
    const pairedRes = cloneRealm(sb.pairStrengthSessionsWithGarmin(
      [{ dateISO: '2026-11-13', sessionId: 's-nov13', tonnage: 6365, setsCount: 15 }],
      [
        { id: 's-nov13', dateISO: '2026-11-13', type: 'forca', durationMin: 33, notes: cStr.noteTag },
        { id: 's-dec22', dateISO: '2026-12-22', type: 'forca', durationMin: 33, notes: '[G:12:31|FC93/124|L6.6]' }
      ]
    ));
    assert.equal(pairedRes.pairedCount, 1);
    assert.equal(pairedRes.unpairedCount, 1);
    assert.equal(pairedRes.unpairedGarminSessions[0].dateISO, '2026-12-22');
    assert.equal(pairedRes.paired[0].lateNightAlert, true);
    assert.equal(pairedRes.paired[0].mechanicalDensityKgMin, 192.9);
    assert.equal(pairedRes.paired[0].cardiacEfficiencyKgPerNetBeat, 3.78);
  });

  test('Calibration 3.2: Omron Female->Male biophysical converter, Male 40+ structural score, and Z2 threshold shield', () => {
    const sb = makeGarminSandbox();

    // Anchor identity check at EWMA reference weight 76.7 kg (BF_F 33.36%, Mus_F 29.17% -> BF_M 23.4%, Mus_M 36.2%, RM 1690)
    const anchorConv = cloneRealm(sb.convertBioEntryFemaleToMale({
      weight: 76.7, bmi: 24.5, fat: 33.36, muscle: 29.17, rm: 1559, age: 35.6, visceral: 5
    }));
    assert.equal(anchorConv.fat, 23.4);
    assert.equal(anchorConv.muscle, 36.2);
    assert.equal(anchorConv.rm, 1690);
    assert.equal(anchorConv.age, 45);
    assert.equal(anchorConv.visceral, 8);

    // Real historical row 16/11/2026 (77.1 kg, BF_F 33.6%, Mus_F 29.1%) converts into realistic Male 40+ metrics
    const nov16 = cloneRealm(sb.convertBioEntryFemaleToMale({
      weight: 77.1, bmi: 24.6, fat: 33.6, muscle: 29.1, rm: 1563, age: 36, visceral: 5
    }));
    assert.ok(nov16.fat >= 23.5 && nov16.fat <= 23.9, `Unexpected converted BF%: ${nov16.fat}`);
    assert.ok(nov16.muscle >= 36.0 && nov16.muscle <= 36.3, `Unexpected converted Muscle%: ${nov16.muscle}`);
    assert.ok(nov16.rm >= 1690 && nov16.rm <= 1700, `Unexpected converted RM: ${nov16.rm}`);

    // Zone 2 threshold shield: FC 168 bpm on calibrated 51/192 profile (z2Max = 150) is flagged isThresholdEffort
    const z2Thresh = cloneRealm(sb.computeZone2Efficiency(10.2, 168));
    assert.equal(z2Thresh.isThresholdEffort, true);
    assert.equal(z2Thresh.countsForZ2Base, false);
    assert.ok(z2Thresh.vTarget < 8.5, `Expected prescribed Z2 speed < 8.5 km/h, got ${z2Thresh.vTarget}`);

    const z2Clean = cloneRealm(sb.computeZone2Efficiency(8.8, 143, { fcFirstHalf: 141, fcSecondHalf: 145 }));
    assert.equal(z2Clean.isThresholdEffort, false);
    assert.equal(z2Clean.countsForZ2Base, true);
    assert.equal(z2Clean.status, 'optimal');
  });

  test('Apps Script syncGarmin: fail-closed auth and Drive FIT folder pairing/import into Sheets v3', () => {
    const gasSrc = readSrc('apps-script/Code.gs');
    // Build 1 strength FIT (2026-11-13) that pairs with existing forca row + 1 new Monitor RHR FIT
    const strBytes = Array.from(encodeFitBuffer([
      {
        localNum: 0,
        globalNum: 18,
        fields: [
          { num: 2, size: 4, type: 0x86 },
          { num: 5, size: 1, type: 0x00 },
          { num: 8, size: 4, type: 0x86 },
          { num: 16, size: 1, type: 0x02 },
          { num: 17, size: 1, type: 0x02 }
        ],
        rows: [{ 2: 1163549453, 5: 0, 8: 1980000, 16: 102, 17: 126 }]
      },
      {
        localNum: 1,
        globalNum: 140,
        fields: [{ num: 2, size: 4, type: 0x86 }],
        rows: [{ 2: 425984 }]
      }
    ])).map(b => (b > 127 ? b - 256 : b)); // signed int8 like GAS Blob.getBytes()

    const monBytes = Array.from(encodeFitBuffer([
      {
        localNum: 0,
        globalNum: 211,
        fields: [
          { num: 253, size: 4, type: 0x86 },
          { num: 0, size: 1, type: 0x02 },
          { num: 1, size: 1, type: 0x02 }
        ],
        rows: [{ 253: 1167245520, 0: 48, 1: 51 }]
      }
    ])).map(b => (b > 127 ? b - 256 : b));

    /** @type {Record<string, any[][]>} */
    const sheetStore = {
      Hipertrofia: [['id', 'Data', 'Sessao ID', 'Ordem', 'Exercicio', 'Carga (kg)', 'Reps', 'RIR', 'Tonelagem (kg)', 'e1RM (kg)']],
      Sessoes: [
        ['id', 'Data', 'Tipo', 'Duracao (min)', 'sRPE (0-10)', 'Carga sRPE', 'Observacoes'],
        ['forca-2026-11-13', new Date(2026, 10, 13), 'forca', '', 7, '', 'Migrado v2']
      ],
      HIIT: [['id', 'Data', 'Sessao ID', 'Vel. tiro', 'Vel. descanso', 'FC media', 'FC pico', 'FC final', 'HRR60', 'HRR60 fonte', 'HRR60 protocolo', 'Picos por tiro', 'Tempo >= 85% FCmax (s)', 'Fonte FC', 'Observacoes']],
      Zona2: [['id', 'Data', 'Sessao ID', 'Distancia', 'Tempo', 'Vel. media', 'FC media', 'FC 1a metade', 'FC 2a metade', 'Drift (%)', 'FC max', 'Tempo em zona (s)', 'Fonte FC', 'Observacoes']],
      Impedancia: [['id', 'Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat']],
      Prontidao: [['id', 'Data', 'FC repouso', 'RMSSD (ms)', 'Sono (h)', 'Qualidade do sono 1-5', 'Dor 1-5', 'Energia 1-5']]
    };

    const makeMockSheet = (/** @type {string} */ name) => ({
      getLastRow: () => sheetStore[name].length,
      getRange: (/** @type {number} */ r, /** @type {number} */ c, /** @type {number} */ nr = 1, /** @type {number} */ nc = 1) => ({
        getValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = sheetStore[name][r - 1 + i] || [];
            const slice = [];
            for (let j = 0; j < nc; j++) slice.push(row[c - 1 + j] !== undefined ? row[c - 1 + j] : '');
            out.push(slice);
          }
          return out;
        },
        setValues: (/** @type {any[][]} */ vals) => {
          for (let i = 0; i < vals.length; i++) {
            if (!sheetStore[name][r - 1 + i]) sheetStore[name][r - 1 + i] = [];
            for (let j = 0; j < vals[i].length; j++) sheetStore[name][r - 1 + i][c - 1 + j] = vals[i][j];
          }
        },
        setNumberFormat: () => {}
      })
    });

    const props = { API_TOKEN: 'sec-garmin-tok', SCHEMA_VERSION: '3.0.0', GARMIN_FOLDER_ID: 'g-root' };
    const makeIter = (/** @type {any[]} */ arr) => {
      let idx = 0;
      return { hasNext: () => idx < arr.length, next: () => arr[idx++] };
    };
    const subFolders = {
      Activity: [{ getName: () => '2026-11-13-21-10-53.fit', getLastUpdated: () => new Date(1700000100000), getBlob: () => ({ getBytes: () => strBytes }) }],
      Monitor: [{ getName: () => 'MCQF5225.FIT', getLastUpdated: () => new Date(1700000200000), getBlob: () => ({ getBytes: () => monBytes }) }],
      Sleep: []
    };

    const gasSb = {
      Uint8Array, ArrayBuffer, DataView, Date, Math, Number, String, Boolean, Object, Array, JSON, RegExp, parseInt, parseFloat, isNaN, isFinite,
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (/** @type {string} */ k) => props[k] || null,
          setProperty: (/** @type {string} */ k, /** @type {string} */ v) => { props[k] = String(v); }
        })
      },
      LockService: { getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} }) },
      CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
      ContentService: {
        MimeType: { JSON: 'application/json' },
        createTextOutput: (/** @type {string} */ s) => ({ setMimeType: () => ({ getContent: () => s }), getContent: () => s })
      },
      SpreadsheetApp: { openById: () => ({ getSheetByName: (/** @type {string} */ n) => (sheetStore[n] ? makeMockSheet(n) : null) }) },
      DriveApp: {
        getFolderById: () => ({
          getFoldersByName: (/** @type {string} */ sub) => makeIter(subFolders[sub] ? [{ getFiles: () => makeIter(subFolders[sub]) }] : [])
        })
      }
    };
    vm.runInNewContext(gasSrc, gasSb);

    // 1. Fail-closed check without valid token
    const unauth = JSON.parse(gasSb.doPost({ postData: { contents: JSON.stringify({ action: 'syncGarmin', token: 'wrong' }) } }).getContent());
    assert.equal(unauth.code, 'UNAUTHORIZED');

    // 2. Authorized syncGarmin pairs existing 2026-11-13 forca session (fills duration=33, load=33*7=231, tag [G:...]) & imports Monitor RHR=48
    const okRes = JSON.parse(gasSb.doPost({ postData: { contents: JSON.stringify({ action: 'syncGarmin', token: 'sec-garmin-tok' }) } }).getContent());
    assert.equal(okRes.status, 'ok');
    assert.equal(okRes.paired, 1);
    assert.equal(okRes.imported, 1);
    assert.equal(sheetStore.Sessoes[1][3], 33);
    assert.equal(sheetStore.Sessoes[1][5], 231);
    assert.ok(String(sheetStore.Sessoes[1][6]).includes('[G:21:10|FC102/126|L6.5]'));
    assert.equal(sheetStore.Prontidao[1][2], 48);
  });
}
