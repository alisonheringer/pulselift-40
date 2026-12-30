import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cloneRealm, readSrc } from './_helpers.mjs';

function loadV2ScienceSandbox() {
  const sb = {
    window: {},
    appState: {
      userProfile: {
        heightCm: 177,
        birthYear: 1986,
        restingHr: 51,
        maxHr: 192,
        sex: 'M',
        weeklyForcaTarget: 3,
        weeklyHiitTarget: 1,
        weeklyZ2MinTarget: 150
      },
      machineAxisOverrides: {},
      machineTypeOverrides: {}
    },
    Date, Math, Number, String, Array, Object, JSON, RegExp, parseFloat, parseInt, isNaN
  };
  vm.runInNewContext([
    readSrc('src/data/schema.js'),
    readSrc('src/core/physiology.js'),
    readSrc('src/core/utils.js'),
    readSrc('src/core/fit-parser.js'),
    readSrc('src/core/hr-analytics.js'),
    readSrc('src/core/physiology-load.js'),
    readSrc('src/core/longevity.js')
  ].join('\n'), sb);
  return sb;
}

export function register(test) {
  test('V2.2.1: Pre-run Zone 2 prescription separates Esteira vs Rua and HIIT quality analyzer reads intervalPeaks + timeAbove85s', () => {
    const sb = loadV2ScienceSandbox();
    const z2Hist = [
      { dateISO: '2026-12-13', speed: 10.4, fc: 166, notes: '[Rua] Corrida Garmin' },
      { dateISO: '2026-12-20', speed: 10.2, fc: 171, notes: '[Rua] Corrida Garmin' }
    ];
    const ruaTarget = cloneRealm(sb.computeZone2PreRunTarget(z2Hist, 'rua'));
    assert.equal(ruaTarget.hasHistory, true);
    assert.equal(ruaTarget.surface, 'rua');
    assert.equal(ruaTarget.tone, 'amber', 'Threshold-heavy runs must trigger deceleration tone');
    assert.ok(ruaTarget.suggestedSpeedKmh < 9.2 && ruaTarget.suggestedSpeedKmh >= 7.5, `Expected slower Z2 target, got ${ruaTarget.suggestedSpeedKmh}`);
    assert.ok(ruaTarget.suggestedPace.includes('min/km'));

    const hiitQual = cloneRealm(sb.analyzeHiitSessionQuality({
      dateISO: '2026-12-23',
      speedTiro: 10.3,
      fcFinal: 176,
      hrr60: 155,
      protocolo: 'passivo',
      intervalPeaks: '167|172|174|178',
      timeAbove85s: 840
    }));
    assert.equal(hiitQual.hasData, true);
    assert.deepEqual(hiitQual.peaks, [167, 172, 174, 178]);
    assert.equal(hiitQual.peakDriftBpm, 11);
    assert.equal(hiitQual.peaksInZoneCount, 4);
    assert.equal(hiitQual.timeAbove85Min, 14);
    assert.equal(hiitQual.stimulusStatus, 'optimal');
    assert.equal(hiitQual.hrrDropBpm, 21);
  });

  test('V2.2.2: Weekly Z2 ring excludes threshold runs, Morning Readiness uses Garmin RHR, and sRPE load estimates Garmin sessions', () => {
    const sb = loadV2ScienceSandbox();
    const rings = cloneRealm(sb.computeWeeklyRingsSummary({
      hypertrophySessions: [{ dateISO: '2026-12-22', sets: [{ machine: 'Leg press', weight: 90, reps: 10 }] }],
      hiitSessions: [{ dateISO: '2026-12-23' }],
      z2Sessions: [
        { dateISO: '2026-12-20', dist: 5.03, timeMin: 29.43, speed: 10.2, fc: 171 },
        { dateISO: '2026-12-24', dist: 5.0, timeMin: 35, speed: 8.5, fc: 142, timeInZoneSec: 1800 }
      ]
    }, null, '2026-12-25'));
    assert.equal(rings.z2Minutes, 30, 'Only real in-zone minutes (1800s = 30m) should count toward blue ring');
    assert.equal(rings.z2ThresholdMinutes, 29, 'Threshold 171 bpm run must be tracked separately as Limiar');
    assert.equal(rings.z2ThresholdCount, 1);

    const readinessRhrOnly = cloneRealm(sb.computeMorningReadinessStatus([
      { dateISO: '2026-11-05', restingHr: 49 },
      { dateISO: '2026-11-20', restingHr: 49 },
      { dateISO: '2026-12-01', restingHr: 50 },
      { dateISO: '2026-12-12', restingHr: 56 }
    ], null, '2026-12-12'));
    assert.notEqual(readinessRhrOnly.status, 'sem_dados', 'Garmin RHR-only rows must not return sem_dados');
    assert.equal(readinessRhrOnly.todayRestingHr, 56);
    assert.equal(readinessRhrOnly.status, 'amarelo', '+6.7 bpm RHR spike must elevate readiness alert');

    const garminSessions = [
      { dateISO: '2026-12-19', type: 'forca', durationMin: 34, srpe: null, load: null, notes: '[G:12:12|FC90/115|L3.5]' },
      { dateISO: '2026-12-20', type: 'z2', durationMin: 29, srpe: null, load: null, notes: '[Rua] Corrida Garmin' },
      { dateISO: '2026-12-23', type: 'hiit', durationMin: 35, srpe: null, load: null, notes: 'HIIT Garmin' }
    ];
    const strictLoad = cloneRealm(sb.computeSessionRpeLoad(garminSessions, '2026-12-25'));
    assert.equal(strictLoad.hasData, false, 'Default mode without includeEstimated must stay backward compatible');

    const estLoad = cloneRealm(sb.computeSessionRpeLoad(garminSessions, '2026-12-25', {
      includeEstimated: true,
      hiitSessions: [{ dateISO: '2026-12-23', fcMedia: 150 }],
      z2Sessions: [{ dateISO: '2026-12-20', fc: 171, timeMin: 29 }]
    }));
    assert.equal(estLoad.hasData, true);
    assert.equal(estLoad.estimatedIn28d, 3);
    assert.ok(estLoad.weekLoad > 500, `Expected non-zero Garmin estimated weekly load, got ${estLoad.weekLoad}`);
  });

  test('V2.2.3: GAS weekly longevity digest builds executive metrics, sends via MailApp, and configures Sunday trigger', () => {
    const gasCode = readSrc('apps-script/Code.gs');
    const sentEmails = [];
    const createdTriggers = [];
    const tables = {
      Hipertrofia: [
        ['id', 'Data', 'Sessao ID', 'Ordem', 'Exercicio', 'Carga (kg)', 'Reps', 'RIR', 'Tonelagem (kg)', 'e1RM (kg)'],
        ['h1', '22/12/2026', 'forca-2026-12-22', 'Serie 1', 'Leg press', 90, 12, '', 1080, 126]
      ],
      Sessoes: [
        ['id', 'Data', 'Tipo', 'Duracao (min)', 'sRPE (0-10)', 'Carga sRPE', 'Observacoes'],
        ['garmin-forca-2026-12-24', '24/12/2026', 'forca', 32, '', '', '[G:12:00|FC90/115|L3.5]'],
        ['garmin-sess-z2-2026-12-20', '20/12/2026', 'z2', 29, '', '', '[Rua] Corrida Garmin [GVO2:44.6]']
      ],
      HIIT: [
        ['id', 'Data', 'Sessao ID', 'Vel. tiro', 'Vel. descanso', 'FC media', 'FC pico', 'FC final', 'HRR60', 'HRR60 fonte', 'HRR60 protocolo', 'Picos por tiro', 'Tempo >= 85% FCmax (s)', 'Fonte FC', 'Observacoes'],
        ['garmin-hiit-2026-12-23', '23/12/2026', 'garmin-sess-hiit-2026-12-23', 10.3, 3.4, 150, 178, 176, 155, 'garmin', 'passivo', '167|172|174|178', 840, 'garmin', '[GVO2:44.6]']
      ],
      Zona2: [
        ['id', 'Data', 'Sessao ID', 'Distancia', 'Tempo', 'Vel. media', 'FC media', 'FC 1a metade', 'FC 2a metade', 'Drift (%)', 'FC max', 'Tempo em zona (s)', 'Fonte FC', 'Observacoes'],
        ['garmin-z2-2026-12-20', '20/12/2026', 'garmin-sess-z2-2026-12-20', 5.03, 29.43, 10.2, 171, 170, 178, 4.71, 184, 0, 'garmin', '[Rua]']
      ],
      Impedancia: [
        ['id', 'Data', 'Peso (kg)', 'BMI (IMC)', 'Body Fat (%)', 'Muscle (%)', 'RM (kcal)', 'Body Age', 'Visceral Fat'],
        ['bio-2026-12-29', '29/12/2026', 76.7, 24.5, 23.4, 36.2, 1690, 45, 8]
      ],
      Prontidao: [
        ['id', 'Data', 'FC repouso', 'RMSSD (ms)', 'Sono (h)', 'Qualidade do sono 1-5', 'Dor 1-5', 'Energia 1-5'],
        ['garmin-pront-2026-12-12', '12/12/2026', 49, '', '', '', '', '']
      ]
    };
    const makeSheet = (rows) => ({
      getLastRow: () => rows.length,
      getRange: (r, c, nr, nc) => ({
        getValues: () => rows.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc))
      })
    });
    const mockSs = { getSheetByName: (n) => (tables[n] ? makeSheet(tables[n]) : null) };
    const sb = {
      Logger: { log() {} },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (k === 'DIGEST_EMAIL' ? 'alison@example.com' : (k === 'SPREADSHEET_ID' ? 'sheet-1' : ''))
        })
      },
      SpreadsheetApp: { openById: () => mockSs },
      MailApp: { sendEmail: (opts) => sentEmails.push(opts) },
      Session: { getEffectiveUser: () => ({ getEmail: () => 'fallback@example.com' }) },
      ScriptApp: {
        WeekDay: { SUNDAY: 'SUNDAY' },
        getProjectTriggers: () => [],
        deleteTrigger: () => {},
        newTrigger: (fnName) => ({
          timeBased: () => ({
            onWeekDay: (d) => ({
              atHour: (h) => ({
                create: () => createdTriggers.push({ fnName, d, h })
              })
            })
          })
        })
      }
    };
    vm.runInNewContext(gasCode, sb);

    const res = cloneRealm(sb.sendWeeklyLongevityDigest({ anchorDate: new Date(2026, 11, 25) }));
    assert.equal(res.status, 'ok');
    assert.equal(res.sent, true);
    assert.equal(res.recipient, 'alison@example.com');
    assert.equal(res.metrics.forcaCount7, 1);
    assert.equal(res.metrics.hiitCount7, 1);
    assert.equal(res.metrics.z2RealMin7, 0);
    assert.equal(res.metrics.z2ThresholdMin7, 29);
    assert.equal(res.metrics.lastHrrDrop, 21);
    assert.equal(res.metrics.latestGvo2, 44.6);
    assert.equal(res.metrics.lastRhr, 49);
    assert.equal(res.metrics.readyPlus5Count, 1);
    assert.equal(res.metrics.unloggedGarminForca, 1);
    assert.equal(sentEmails.length, 1);
    assert.ok(sentEmails[0].htmlBody.includes('PulseLift 40'));

    const trigMsg = sb.setupWeeklyDigestTrigger();
    assert.ok(String(trigMsg).includes('Domingos 08:00'));
    assert.equal(createdTriggers.length, 1);
    assert.equal(createdTriggers[0].fnName, 'sendWeeklyLongevityDigest');
  });
}
