import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cloneRealm, readSrc } from './_helpers.mjs';

function loadVo2LensSandbox() {
  const domMap = {};
  const makeEl = (id) => ({
    id,
    textContent: '',
    innerHTML: '',
    className: '',
    attrs: {},
    dataset: {},
    addEventListener() {},
    querySelectorAll() { return []; },
    classList: {
      hidden: false,
      add(c) { if (c === 'hidden') this.hidden = true; },
      remove(c) { if (c === 'hidden') this.hidden = false; },
      contains(c) { return c === 'hidden' ? this.hidden : false; }
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] || null; },
    closest() { return null; }
  });
  [
    'dashCardioLens-4x4',
    'dashCardioLens-z2',
    'dashCardioLens-vo2',
    'dashChartCardio',
    'dashCardioLegend',
    'dashAlertsCardio',
    'dashZ2SurfacePills',
    'dashCardioCardTitle',
    'dashCardioMainVal',
    'dashCardioSubVal',
    'dashCardioDeltaBadge',
    'dashCardioLiveReadout'
  ].forEach(id => { domMap[id] = makeEl(id); });

  const sb = {
    window: { innerWidth: 1024 },
    document: { getElementById: (id) => domMap[id] || null },
    appState: {
      dashboardPeriod: '12m',
      dashboardCardioLens: '4x4',
      dashboardZ2SurfaceFilter: 'all',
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
    dashboardData: {
      hiitSessions: [
        { dateISO: '2026-01-12', speedTiro: 11.5, fcFinal: 172, hrr60: 146, dropBpm: 26, notes: '[GVO2:47.0] Garmin 4x4' },
        { dateISO: '2026-12-20', speedTiro: 10.3, fcFinal: 168, hrr60: 147, dropBpm: 21, notes: '[GVO2:44.6] Garmin 4x4' }
      ],
      z2Sessions: [
        { dateISO: '2026-01-18', speed: 8.6, fc: 144, timeMin: 40, notes: '[GVO2:47.0] Z2 real' },
        { dateISO: '2026-06-15', speed: 9.8, fc: 162, timeMin: 35, notes: 'Corrida limiar sem tag' },
        { dateISO: '2026-12-22', speed: 8.4, fc: 142, timeMin: 42, notes: '[GVO2:44.6] Z2 controlada' }
      ],
      sessions: [
        { dateISO: '2026-01-18', type: 'z2', durationMin: 40, notes: '[GVO2:47.0]' },
        { dateISO: '2026-12-22', type: 'z2', durationMin: 42, notes: '[GVO2:44.6]' }
      ],
      hypertrophySessions: [],
      bioHistory: []
    },
    bindDashboardChartInteractions: () => {},
    safeCreateIcons: () => {},
    Date, Math, Number, String, Array, Object, JSON, RegExp, parseFloat, parseInt, isNaN, console
  };

  vm.runInNewContext([
    readSrc('src/data/schema.js'),
    readSrc('src/core/physiology.js'),
    readSrc('src/core/utils.js'),
    readSrc('src/core/fit-parser.js'),
    readSrc('src/core/hr-analytics.js'),
    readSrc('src/core/physiology-load.js'),
    readSrc('src/core/longevity.js'),
    readSrc('src/charts/svg-engine.js'),
    readSrc('src/charts/dashboard-cards.js'),
    readSrc('src/charts/dashboard.js')
  ].join('\n'), sb);

  return { sb, domMap };
}

export function register(test) {
  test('V2.3.1: buildCardioVo2Z2Series tracks Garmin VO2max trend, real Z2 pct, HRR60, peak PR and carry-forward', () => {
    const { sb } = loadVo2LensSandbox();
    const res = cloneRealm(sb.buildCardioVo2Z2Series(
      sb.dashboardData.hiitSessions,
      sb.dashboardData.z2Sessions,
      sb.dashboardData.sessions,
      sb.appState.userProfile,
      '12m'
    ));

    assert.equal(res.buckets.length, 3, 'Should group into 3 monthly buckets');
    assert.equal(res.firstVo2, 47.0);
    assert.equal(res.latestVo2, 44.6);
    assert.equal(res.peakVo2, 47.0);
    assert.equal(res.deltaVo2, -2.4);
    assert.equal(res.latestSource, 'garmin');
    assert.equal(res.buckets[0].isPR, true, 'Peak VO2 bucket should have PR diamond flag');
    assert.equal(res.buckets[0].realZ2Pct, 100);
    assert.equal(res.buckets[0].hrr60, 26);
    assert.equal(res.buckets[1].vo2Source, 'carried', 'Z2-only middle bucket carries prior VO2 without dropping to 0');
    assert.equal(res.buckets[1].vo2Max, 47.0);
    assert.equal(res.buckets[1].realZ2Pct, 0, '162 bpm run is above Karvonen Z2 (136-150)');
    assert.equal(res.buckets[2].realZ2Pct, 100);
    assert.equal(res.buckets[2].hrr60, 21);
    assert.equal(res.overallRealZ2Pct, 67);
  });

  test('V2.3.2: setDashboardCardioLens("vo2") updates all 3 tabs ARIA state and renders VO2 dual chart + drop alert', () => {
    const { sb, domMap } = loadVo2LensSandbox();
    sb.setDashboardCardioLens('vo2');

    assert.equal(sb.appState.dashboardCardioLens, 'vo2');
    assert.equal(domMap['dashCardioLens-4x4'].getAttribute('aria-selected'), 'false');
    assert.equal(domMap['dashCardioLens-z2'].getAttribute('aria-selected'), 'false');
    assert.equal(domMap['dashCardioLens-vo2'].getAttribute('aria-selected'), 'true');
    assert.ok(domMap['dashCardioMainVal'].textContent.includes('44,6 ml/kg'), 'Main KPI shows latest Garmin VO2');
    assert.ok(domMap['dashCardioSubVal'].textContent.includes('Pico: 47,0'), 'Sub KPI shows peak VO2');
    assert.ok(domMap['dashCardioDeltaBadge'].textContent.includes('-2,4 ml/kg'), 'Delta badge shows VO2 change');
    assert.ok(domMap['dashChartCardio'].innerHTML.includes('<svg'), 'Renders SVG chart');
    assert.ok(domMap['dashAlertsCardio'].innerHTML.includes('47,0'), 'Shows contextual VO2 drop alert');
  });

  test('V2.3.3: GAS fixSheetFormulasOnce dynamically expands Dashboard rows before TOTAL for new catalog/Hipertrofia machines', () => {
    const gasSrc = readSrc('apps-script/Code.gs');
    const colB = [
      ['Leg press'], ['Low row'], ['Lat machine'], ['Chest press'],
      ['Leg extension'], ['Leg curl'], ['Shoulder press'], ['Arm curl'],
      ['Pectoral'], ['Triceps pulley'], ['Calf raise'], ['Abdominal crunch'],
      ['TOTAL / MEDIA GERAL']
    ];
    let insertedCalls = [];
    /** @type {any} */
    let writtenNames = null;
    let writtenMatrixRange = '';
    /** @type {any} */
    let writtenMatrix = null;
    /** @type {Record<string, string>} */
    const formulas = {};

    const shDash = {
      getLastRow: () => 10 + colB.length,
      getMaxColumns: () => 29,
      insertRowsBefore: (beforeRow, count) => {
        insertedCalls.push({ beforeRow, count });
        for (let i = 0; i < count; i++) colB.splice(beforeRow - 11, 0, ['']);
      },
      getRange: (a1) => ({
        getValues: () => colB.map(r => [r[0]]),
        setValues: (vals) => { writtenNames = { a1, vals }; },
        setFormula: (f) => { formulas[a1] = f; },
        setFormulas: (m) => { writtenMatrixRange = a1; writtenMatrix = m; },
        setValue: () => {},
        setNumberFormat: () => {}
      })
    };
    const shHip = {
      getLastRow: () => 3,
      getRange: () => ({
        getValues: () => [
          ['h1', new Date(2026, 11, 20), 's1', 'Serie 1', 'Leg press'],
          ['h2', new Date(2026, 11, 20), 's1', 'Serie 2', 'Supino reto']
        ]
      })
    };
    const mockSS = {
      getSheetByName: (name) => (name === 'Dashboard' ? shDash : (name === 'Hipertrofia' ? shHip : null))
    };
    const props = {
      SCHEMA_VERSION: '3.0.0',
      PL40_USER_PREFS_V1: JSON.stringify({
        version: 1,
        updatedAt: 1700000000000,
        catalog: ['Leg press', 'Barra fixa']
      })
    };
    const sb = {
      SpreadsheetApp: { openById: () => mockSS },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null }) },
      Date, Math, JSON, Number, String, Array, Object, RegExp, Error, parseInt, parseFloat, isNaN, console
    };
    vm.runInNewContext(gasSrc, sb);

    const res = cloneRealm(sb.fixSheetFormulasOnce());
    assert.equal(res.status, 'ok');
    assert.equal(res.machineCount, 14, '12 base + Barra fixa (catalog) + Supino reto (Hipertrofia)');
    assert.deepEqual(res.machinesAdded, ['Barra fixa', 'Supino reto']);
    assert.equal(insertedCalls.length, 1);
    assert.equal(insertedCalls[0].beforeRow, 23, 'Inserts right before TOTAL row 23');
    assert.equal(insertedCalls[0].count, 2);
    assert.equal(writtenNames.a1, 'B23:B24');
    assert.deepEqual(cloneRealm(writtenNames.vals), [['Barra fixa'], ['Supino reto']]);
    assert.equal(writtenMatrixRange, 'C11:I24');
    assert.equal(writtenMatrix.length, 14);
    assert.equal(formulas.T6, '=IFERROR(COUNTIF(G11:G24, ">0"), 0)');
    assert.equal(formulas.C25, '=IFERROR(SUM(C11:C24), 0)', 'TOTAL row shifts cleanly to row 25');
  });

  test('V2.3.4: GAS auto-reconciles Dashboard on savePrefs (catalog/profile change) and before createWeeklyBackup', () => {
    const gasSrc = readSrc('apps-script/Code.gs');
    let fixCalls = 0;
    const propStore = {
      API_TOKEN: 'tok-test',
      SCHEMA_VERSION: '3.0.0',
      BACKUP_FOLDER_ID: 'folder-1'
    };
    const sb = {
      SpreadsheetApp: { openById: () => ({ getSheetByName: () => null }) },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => propStore[k] || null,
          setProperty: (k, v) => { propStore[k] = String(v); }
        })
      },
      LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
      ContentService: {
        MimeType: { JSON: 'application/json' },
        createTextOutput: (txt) => ({ getContent: () => txt, setMimeType() { return this; } })
      },
      DriveApp: {
        getFileById: () => ({ makeCopy: () => {} }),
        getFolderById: () => ({ getFiles: () => ({ hasNext: () => false }) })
      },
      Utilities: { formatDate: () => '2026-12-30' },
      Date, Math, JSON, Number, String, Array, Object, RegExp, Error, parseInt, parseFloat, isNaN, console
    };
    vm.runInNewContext(gasSrc, sb);
    sb.fixSheetFormulasOnce = () => { fixCalls++; return { status: 'ok' }; };

    // 1) savePrefs with new catalog triggers Dashboard sync
    const out1 = JSON.parse(sb.doPost({
      postData: {
        contents: JSON.stringify({
          token: 'tok-test',
          action: 'savePrefs',
          prefs: { updatedAt: 1000, catalog: ['Leg press', 'Barra fixa'] }
        })
      }
    }).getContent());
    assert.equal(out1.status, 'ok');
    assert.equal(out1.dashboardSynced, true);
    assert.equal(fixCalls, 1);

    // 2) savePrefs changing only machineAxisOverrides does NOT re-trigger Dashboard sync
    const out2 = JSON.parse(sb.doPost({
      postData: {
        contents: JSON.stringify({
          token: 'tok-test',
          action: 'savePrefs',
          prefs: { updatedAt: 2000, catalog: ['Leg press', 'Barra fixa'], machineAxisOverrides: { 'barra fixa': 'pull_v' } }
        })
      }
    }).getContent());
    assert.equal(out2.status, 'ok');
    assert.equal(out2.dashboardSynced, false);
    assert.equal(fixCalls, 1);

    // 3) createWeeklyBackup triggers Dashboard sync before making copy
    const bName = sb.createWeeklyBackup();
    assert.equal(bName, 'Impedancia_BACKUP_2026-12-30');
    assert.equal(fixCalls, 2);
  });
}
