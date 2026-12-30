import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cloneRealm, readSrc } from './_helpers.mjs';

function createLongevitySandbox() {
  const sb = {
    console, Math, Date, Number, String, Array, Object, RegExp, JSON,
    isNaN, isFinite, parseInt, parseFloat,
    appState: { machineAxisOverrides: {}, machineTypeOverrides: {} },
    dashboardData: { bioHistory: [] },
    window: {}
  };
  const files = [
    'src/data/schema.js',
    'src/core/physiology.js',
    'src/core/utils.js',
    'src/core/hr-analytics.js',
    'src/core/fit-parser.js',
    'src/core/physiology-load.js',
    'src/core/longevity.js',
    'src/charts/bento.js'
  ];
  for (const f of files) vm.runInNewContext(readSrc(f), sb);
  return sb;
}

export function register(test) {
  test('Onda 3.1: computeLongevityBenchmarks strictly separates free/BW (x BW & pull-up) from machines (personal peak only)', () => {
    const sb = createLongevitySandbox();
    const profile = { heightCm: 177, birthYear: 1986, restingHr: 51, maxHr: 192, sex: 'M' };

    // Case A: Machine-only user (like real baseline) -> ZERO x BW compounds, Machine Peak Index populated, blindspots detected
    const resMachinesOnly = cloneRealm(sb.computeLongevityBenchmarks({
      profile,
      anchorDate: '2026-12-28',
      bioHistory: [
        { date: '2026-12-01', weight: 77.2, fat: 23.8, muscle: 36.0, visceral: 8 },
        { date: '2026-12-28', weight: 76.7, fat: 23.4, muscle: 36.2, visceral: 8 }
      ],
      hypertrophySessions: [
        {
          dateISO: '2026-12-20',
          sets: [
            { machine: 'Leg press', weight: 90, reps: 10 },
            { machine: 'Chest press', weight: 55, reps: 10 },
            { machine: 'Lat machine', weight: 55, reps: 10 }
          ]
        },
        {
          dateISO: '2026-12-27',
          sets: [
            { machine: 'Leg press', weight: 95, reps: 10 },
            { machine: 'Chest press', weight: 55, reps: 10 },
            { machine: 'Lat machine', weight: 55, reps: 9 }
          ]
        }
      ],
      hiitSessions: [
        { dateISO: '2026-12-26', speedTiro: 11.7, fcFinal: 168, hrr60: 138, dropBpm: 30, notes: '[GVO2:44.6] 4x4 esteira' }
      ],
      z2Sessions: [
        { dateISO: '2026-12-22', speed: 8.5, fc: 138, notes: 'Z2 real' },
        { dateISO: '2026-12-25', speed: 10.1, fc: 162, notes: 'Limiar forte' }
      ]
    }));

    assert.equal(resMachinesOnly.strength.freeTrackedCount, 0, 'Machine-only routine must NOT populate x BW compounds');
    assert.equal(resMachinesOnly.strength.compounds.squat.ratioBW, null, 'Leg press must never count as Squat x BW');
    assert.equal(resMachinesOnly.strength.compounds.bench.ratioBW, null, 'Chest press must never count as Bench x BW');
    assert.equal(resMachinesOnly.strength.compounds.pullup.bestReps, 0, 'Lat machine must never count as Barra Fixa');
    assert.equal(resMachinesOnly.strength.machineCount, 3);
    assert.ok(resMachinesOnly.strength.machinePeakIndexPct >= 95 && resMachinesOnly.strength.machinePeakIndexPct <= 100);
    assert.equal(resMachinesOnly.strength.topMachine.name, 'Leg press');
    assert.equal(resMachinesOnly.cardio.vo2Max, 44.6);
    assert.equal(resMachinesOnly.cardio.vo2Source, 'garmin');
    assert.equal(resMachinesOnly.cardio.friend.available, true);
    assert.equal(resMachinesOnly.cardio.z2Compliance.realZ2Pct, 50);
    assert.equal(resMachinesOnly.cardio.lastHrr60, 30);
    assert.ok(resMachinesOnly.body.ffmi > 18 && resMachinesOnly.body.ffmi < 20);
    assert.equal(resMachinesOnly.body.visceral, 8);
    assert.equal(resMachinesOnly.body.visceralHealthy, true);
    assert.equal(resMachinesOnly.foundation.calvesPerWeek, 0);
    assert.equal(resMachinesOnly.foundation.corePerWeek, 0);
    assert.ok(resMachinesOnly.foundation.missingPillars.includes('Panturrilha'));
    assert.ok(resMachinesOnly.foundation.missingPillars.includes('Core'));
    assert.equal(resMachinesOnly.foundation.status, 'blindspot');

    // Case B: Free weights + Bodyweight + Core & Calves logged -> x BW ratios & pull-up reps computed accurately
    const resMixed = cloneRealm(sb.computeLongevityBenchmarks({
      profile,
      anchorDate: '2026-12-28',
      bioHistory: [{ date: '2026-12-28', weight: 80.0, fat: 18.0, muscle: 40.0, visceral: 6 }],
      hypertrophySessions: [
        {
          dateISO: '2026-12-27',
          sets: [
            { machine: 'Agachamento livre', weight: 95, reps: 8 },
            { machine: 'Levantamento terra', weight: 130, reps: 8 },
            { machine: 'Supino reto', weight: 80, reps: 8 },
            { machine: 'Barra fixa', weight: 0, reps: 15 },
            { machine: 'Calf raise', weight: 50, reps: 12 },
            { machine: 'Abdominal crunch', weight: 25, reps: 12 }
          ]
        }
      ]
    }));

    assert.equal(resMixed.strength.freeTrackedCount, 4, 'All 4 free/BW functional benchmarks must be tracked');
    assert.ok(resMixed.strength.compounds.squat.ratioBW >= 1.45, 'Squat 95x8 e1RM / 80 kg BW must be ~1.5x');
    assert.equal(resMixed.strength.compounds.squat.met, true);
    assert.ok(resMixed.strength.compounds.deadlift.ratioBW >= 1.95, 'Deadlift 125x8 e1RM / 80 kg BW must be ~2.0x');
    assert.equal(resMixed.strength.compounds.deadlift.met, true);
    assert.ok(resMixed.strength.compounds.bench.ratioBW >= 1.25, 'Bench 80x8 e1RM / 80 kg BW must be >= 1.25x');
    assert.equal(resMixed.strength.compounds.bench.met, true);
    assert.equal(resMixed.strength.compounds.pullup.bestReps, 15);
    assert.equal(resMixed.strength.compounds.pullup.met, true);
    assert.equal(resMixed.foundation.missingPillars.length, 0);
    assert.ok(resMixed.foundation.calvesPerWeek > 0 && resMixed.foundation.corePerWeek > 0);
  });

  test('Onda 3.2: Biomechanical Radar always exposes Core & Calves status chips and + Core & Panturrilha follows 5 kg / 8-12 reps', () => {
    const sb = createLongevitySandbox();
    const rdZero = cloneRealm(sb.computeBiomechanicalRadarData([
      { dateISO: '2026-12-27', sets: [{ machine: 'Leg press', weight: 90, reps: 10 }] }
    ]));
    const htmlZero = sb.buildBiomechanicalRadarSVG(rdZero);
    assert.ok(htmlZero.includes('data-radar-core-chip'), 'Radar must expose Core status chip even when 0');
    assert.ok(htmlZero.includes('data-radar-calves-chip'), 'Radar must expose Calves status chip even when 0');
    assert.ok(htmlZero.includes('Core: 0 s'), 'Core chip must display 0 sets explicitly');
    assert.ok(htmlZero.includes('Panturrilha: 0 s'), 'Calves chip must display 0 sets explicitly');

    const rdWithBase = cloneRealm(sb.computeBiomechanicalRadarData([
      {
        dateISO: '2026-12-27',
        sets: [
          { machine: 'Abdominal crunch', weight: 25, reps: 10 },
          { machine: 'Calf raise', weight: 50, reps: 12 }
        ]
      }
    ]));
    const htmlWithBase = sb.buildBiomechanicalRadarSVG(rdWithBase);
    assert.ok(htmlWithBase.includes('Core: 1 s'));
    assert.ok(htmlWithBase.includes('Panturrilha: 1 s'));

    const shellHtml = readSrc('src/ui/shell.html');
    assert.ok(shellHtml.includes('id="dashLongevityBenchmarks"'), 'Dashboard must include #dashLongevityBenchmarks container');
    assert.ok(shellHtml.includes('data-act="addCoreCalvesComplement"'), 'Hipertrofia must expose 1-tap Core & Calves complement action');
    const hypJs = readSrc('src/ui/hypertrophy.js');
    assert.ok(hypJs.includes('function addCoreCalvesComplement('), 'hypertrophy.js must define addCoreCalvesComplement');
  });

  test('Onda 3.3: Code.gs fixSheetFormulasOnce v3 mirrors Longevity 40+ KPIs (FFMI, Real Z2 %, HRR60, 4x4) with zero SCHEMA_PL40 changes', () => {
    const gasSrc = readSrc('apps-script/Code.gs');
    const dashFormulas = {};
    const dashValues = {};
    let maxCols = 21;
    const mockSS = {
      getSheetByName: (name) => {
        if (name === 'Hipertrofia') return { getName: () => 'Hipertrofia' };
        if (name === 'Dashboard') {
          return {
            getMaxColumns: () => maxCols,
            insertColumnsAfter: (_after, count) => { maxCols += count; },
            getRange: (a1) => ({
              setFormula: (f) => { dashFormulas[a1] = f; },
              setFormulas: () => {},
              setValue: (v) => { dashValues[a1] = v; }
            })
          };
        }
        return null;
      }
    };
    const storedPrefs = JSON.stringify({
      version: 1,
      updatedAt: 1735000000000,
      userProfile: { heightCm: 177, birthYear: 1986, restingHr: 51, maxHr: 192 }
    });
    const sb = {
      SpreadsheetApp: { openById: () => mockSS },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => {
            if (k === 'SCHEMA_VERSION') return '3.0.0';
            if (k === 'PL40_USER_PREFS_V1') return storedPrefs;
            return '';
          }
        })
      },
      Date, Math, JSON, Number, String, Array, Object, RegExp, Error, parseInt, parseFloat, isNaN, isFinite, console
    };
    vm.runInNewContext(gasSrc, sb);

    const res = cloneRealm(sb.fixSheetFormulasOnce());
    assert.equal(res.status, 'ok');
    assert.equal(maxCols, 29, 'fixSheetFormulasOnce must auto-expand Dashboard sheet from 21 to 29 columns before writing V5..AB6');
    assert.equal(dashValues.V5, 'FFMI (KG/M2)');
    assert.equal(dashValues.X5, 'ZONA 2 REAL (%)');
    assert.equal(dashValues.Z5, 'HRR60 ULTIMO (BPM)');
    assert.equal(dashValues.AB5, 'VEL 4X4 ULTIMA (KM/H)');

    // FFMI uses user height (1.77^2 = 3.1329) and existing Impedancia KPI cells B6 (Weight) & D6 (BF%)
    assert.ok(dashFormulas.V6.includes('B6*(1-(D6/100))') && dashFormulas.V6.includes('3.1329'), `Unexpected FFMI formula: ${dashFormulas.V6}`);
    // Real Z2 % uses Karvonen 60-70% for RHR=51, MaxHR=192 -> 136..150 bpm
    assert.ok(dashFormulas.X6.includes('COUNTIFS(Zona2!G2:G, ">=136", Zona2!G2:G, "<=150")'), `Unexpected Real Z2 formula: ${dashFormulas.X6}`);
    // Latest HRR60 drop (FC final H - HRR60 I) & 4x4 Speed (D) from existing HIIT v3 columns
    assert.ok(dashFormulas.Z6.includes('HIIT!H2:H-HIIT!I2:I'), `Unexpected HRR60 drop formula: ${dashFormulas.Z6}`);
    assert.ok(dashFormulas.AB6.includes('HIIT!D2:D'), `Unexpected 4x4 speed formula: ${dashFormulas.AB6}`);
    // Zero SCHEMA_PL40 version/column drift
    assert.equal(sb.SCHEMA_PL40.version, '3.0.0');
    assert.equal(sb.SCHEMA_PL40.tables.impedancia.columns.length, 9);
    assert.equal(sb.SCHEMA_PL40.tables.zona2.columns.length, 14);
  });
}
