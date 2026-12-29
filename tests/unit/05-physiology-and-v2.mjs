import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, walkFiles, cloneRealm, readSrc } from './_helpers.mjs';

export function register(test) {
  // Wave 2 Synapse Physiology Engine unit tests
  test('Physiology Engine 2.0: EWMA, FFMI, Karvonen, ACSM VO2, Z2 EF, relative 3rd ring, and Readiness 0-100', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const physioLoadSrc = readSrc('src/core/physiology-load.js');
    const sandbox = { window: {}, console };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${physioLoadSrc}\n${utilsSrc}`, sandbox);

    const defZones = cloneRealm(sandbox.computeKarvonenZones());
    assert.equal(defZones.heightCm, 177);
    assert.equal(defZones.restingHr, 51);
    assert.equal(defZones.maxHr, 192);
    assert.equal(defZones.z2Min, 136);
    assert.equal(defZones.z2Max, 150);
    assert.equal(defZones.hiitMin, 163);
    assert.equal(defZones.hiitMax, 182);

    const ewma = cloneRealm(sandbox.computeEWMA([22.0, 23.0, 22.2, 22.6], 0.25));
    assert.equal(ewma[0], 22.0);
    assert.equal(ewma[1], 22.25);
    assert.equal(ewma[2], 22.24);
    assert.equal(ewma[3], 22.33);

    const ffmi = cloneRealm(sandbox.computeFFMI(77.4, 32.0, 177));
    assert.equal(ffmi.leanMassKg, 52.63);
    assert.equal(ffmi.ffmi, 16.8);
    assert.equal(sandbox.computeMuscleToFatRatio(30.0, 32.0), 0.94);

    const vo2 = cloneRealm(sandbox.computeOperationalVO2(11.5, 172));
    assert.ok(vo2.vo2Interval > 43.0 && vo2.vo2Interval < 44.2, `Unexpected VO2 interval: ${vo2.vo2Interval}`);
    assert.ok(vo2.vo2MaxEst > 47.0 && vo2.vo2MaxEst < 51.0, `Unexpected VO2max est: ${vo2.vo2MaxEst}`);

    const z2Good = cloneRealm(sandbox.computeZone2Efficiency(10.4, 136, { fcFirstHalf: 134, fcSecondHalf: 138 }, { restingHr: 58, maxHr: 185 }));
    assert.equal(z2Good.status, 'optimal');
    assert.equal(z2Good.estimated, false);
    assert.ok(z2Good.vTarget > 10.5 && z2Good.vTarget < 11.5, `Unexpected vTarget: ${z2Good.vTarget}`);
    assert.equal(z2Good.driftGoodBase, true);
    assert.equal(z2Good.suggestedNextSpeed, 10.4);

    const z2High = cloneRealm(sandbox.computeZone2Efficiency(10.2, 168, null, { restingHr: 58, maxHr: 185 }));
    assert.equal(z2High.status, 'above');
    assert.equal(z2High.inZone, false);

    const z2Drift = cloneRealm(sandbox.computeZone2Efficiency(10.4, 140, { fcFirstHalf: 134, fcSecondHalf: 144 }, { restingHr: 58, maxHr: 185 }));
    assert.equal(z2Drift.status, 'drift');
    assert.ok(z2Drift.driftPct >= 5);

    const histSessions = [
      {
        dateISO: '2026-11-25',
        sets: [
          { machine: 'Leg press', weight: 90, reps: 12 },
          { machine: 'Arm curl', weight: 25, reps: 10 }
        ]
      }
    ];
    const curMatching = [
      { machine: 'Leg press', weight: 90, reps: 12 },
      { machine: 'Arm curl', weight: 25, reps: 10 }
    ];
    const relEqual = cloneRealm(sandbox.computeRelativeStrengthIndex(curMatching, histSessions, []));
    assert.equal(relEqual.indexPct, 100);
    assert.equal(relEqual.ratio, 1);

    const curPR = [
      { machine: 'Leg press', weight: 95, reps: 10 },
      { machine: 'Arm curl', weight: 25, reps: 12 }
    ];
    const relPR = cloneRealm(sandbox.computeRelativeStrengthIndex(curPR, histSessions, []));
    assert.ok(relPR.indexPct > 100, `Expected >100% on PR circuit, got ${relPR.indexPct}`);
    assert.equal(relPR.ratio, 1);
    assert.equal(relPR.prCount, 2);

    const greenState = cloneRealm(sandbox.computeMotorReadinessScore({
      referenceDate: '2026-11-12',
      bioHistory: [
        { date: '2026-10-15', weight: 75.6, fat: 23.6, muscle: 35.9, visceral: 7 },
        { date: '2026-11-12', weight: 76.7, fat: 23.0, muscle: 36.6, visceral: 7 }
      ],
      hiitSessions: [{ dateISO: '2026-11-10', speedTiro: 11.5, fcFinal: 170, hrr60: 138, dropBpm: 32 }],
      z2Sessions: [{ dateISO: '2026-11-12', speed: 9.0, fc: 142 }],
      hypertrophySessions: [
        { dateISO: '2026-11-09', tonnage: 6400, sets: [{ machine: 'Leg press', weight: 80, reps: 12 }] },
        { dateISO: '2026-11-11', tonnage: 6980, sets: [{ machine: 'Leg press', weight: 85, reps: 10 }] }
      ]
    }));
    assert.equal(greenState.systems.length, 4);
    assert.ok(greenState.score >= 80 && greenState.score <= 100, `Expected green score >=80, got ${greenState.score}`);
    assert.equal(greenState.tier, 'verde');
    assert.ok(greenState.confidence >= 90, `Expected high confidence for fresh data, got ${greenState.confidence}`);

    const vagalFatigued = cloneRealm(sandbox.computeMotorReadinessScore({
      referenceDate: '2026-11-14',
      bioHistory: [{ date: '2026-11-09', weight: 77.4, fat: 32.0, muscle: 30.0, visceral: 5 }],
      hiitSessions: [{ dateISO: '2026-11-14', speedTiro: 11.5, fcFinal: 172, hrr60: 161, dropBpm: 11, protocolo: 'ativo' }],
      z2Sessions: [{ dateISO: '2026-11-12', speed: 10.4, fc: 136 }],
      hypertrophySessions: [{ dateISO: '2026-11-11', tonnage: 6980, sets: [{ machine: 'Leg press', weight: 85, reps: 10 }] }]
    }));
    assert.equal(vagalFatigued.vagalDropBpm, 11);
    assert.equal(vagalFatigued.vagalAlert, true);
    assert.notEqual(vagalFatigued.tier, 'verde', 'HRR60 drop <= 12 bpm (Cole 1999 active) must cap tier below verde');
  });

  // Wave 3 SVG Engine 2.0 & Bento Cockpit OLED unit tests
  test('SVG Engine 2.0 & Bento Cockpit: monotonic splines, 84d heatmap, 6-axis radar, dual lenses, drill-down', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const bentoSrc = readSrc('src/charts/bento.js');
    const svgSrc = readSrc('src/charts/svg-engine.js');
    const dashSrc = readSrc('src/charts/dashboard.js');
    const sandbox = { window: { innerWidth: 390 }, document: { getElementById: () => null }, console };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${persistSrc}\n${bentoSrc}\n${svgSrc}\n${dashSrc}`, sandbox);

    const stepPts = [
      { x: 0, y: 100 },
      { x: 50, y: 100 },
      { x: 100, y: 20 },
      { x: 150, y: 20 },
      { x: 200, y: 80 }
    ];
    const tangents = cloneRealm(sandbox.computeMonotonicTangents(stepPts));
    assert.equal(tangents.length, 5);
    assert.equal(tangents[0], 0);
    assert.equal(tangents[1], 0);
    assert.equal(tangents[2], 0);
    assert.equal(tangents[3], 0);

    const splineD = sandbox.buildMonotonicSplinePath(stepPts);
    assert.ok(splineD.startsWith('M 0.0 100.0 C '), 'Monotonic spline must emit cubic Bezier C commands');
    const areaD = sandbox.buildMonotonicAreaPath(stepPts, 140);
    assert.ok(areaD.endsWith('L 200.0 140.0 L 0.0 140.0 Z'), 'Monotonic area path must close cleanly to baseline');

    const hm = cloneRealm(sandbox.computeConsistencyHeatmapData({
      hypertrophySessions: [{ dateISO: '2026-11-09' }, { dateISO: '2026-11-11' }],
      hiitSessions: [{ dateISO: '2026-11-10' }],
      z2Sessions: [{ dateISO: '2026-11-11' }],
      bioHistory: [{ date: '2026-11-08' }]
    }, new Date('2026-11-11T12:00:00')));
    assert.equal(hm.days.length, 84, 'Consistency heatmap must have exactly 84 days (12 weeks)');
    assert.equal(hm.activeDays, 3);
    assert.equal(hm.days.find(d => d.iso === '2026-11-11').level, 3);
    assert.equal(hm.days.find(d => d.iso === '2026-11-08').level, 1);

    assert.equal(sandbox.classifyMachineAxis('Chest press'), 'push_h');
    assert.equal(sandbox.classifyMachineAxis('Shoulder press'), 'push_v');
    assert.equal(sandbox.classifyMachineAxis('Lat machine'), 'pull_v');
    assert.equal(sandbox.classifyMachineAxis('Low row'), 'pull_h');
    assert.equal(sandbox.classifyMachineAxis('Leg press'), 'quad');
    assert.equal(sandbox.classifyMachineAxis('Leg curl'), 'hip');
    const radarData = cloneRealm(sandbox.computeBiomechanicalRadarData([
      {
        dateISO: '2026-11-11',
        sets: [
          { machine: 'Chest press', weight: 55, reps: 10 },
          { machine: 'Shoulder press', weight: 30, reps: 10 },
          { machine: 'Lat machine', weight: 55, reps: 10 },
          { machine: 'Low row', weight: 70, reps: 10 },
          { machine: 'Leg press', weight: 80, reps: 12 },
          { machine: 'Leg press', weight: 80, reps: 12 },
          { machine: 'Leg curl', weight: 35, reps: 10 }
        ]
      }
    ]));
    assert.equal(radarData.axes.length, 8);
    assert.equal(radarData.totalSets, 7);
    assert.equal(radarData.strongest.key, 'quad');
    const radarHtml = sandbox.buildBiomechanicalRadarSVG(radarData);
    assert.ok(radarHtml.includes('<polygon') && radarHtml.includes('pl40RadarGrad'));

    const z2Svg = sandbox.buildZone2LensChartSVG(
      [{ label: '08/11', ef: 1.24, fc: 138, speed: 10.2 }, { label: '12/11', ef: 1.28, fc: 136, speed: 10.5 }],
      { z2Min: 134, z2Max: 147 },
      'Vazio',
      { chartId: 'cardio', viewportWidth: 390 }
    );
    assert.ok(z2Svg.includes('pl40GradZ2Ef') && z2Svg.includes(' C '));

    const bioKgSvg = sandbox.buildBioKgEwmaChartSVG(
      [
        { label: '01/11', muscleKg: 22.1, fatKg: 25.4, ewmaMuscleKg: 22.1 },
        { label: '03/11', muscleKg: 22.4, fatKg: 25.1, ewmaMuscleKg: 22.18 },
        { label: '05/11', muscleKg: 22.6, fatKg: 24.9, ewmaMuscleKg: 22.29 },
        { label: '07/11', muscleKg: 22.8, fatKg: 24.8, ewmaMuscleKg: 22.42 },
        { label: '09/11', muscleKg: 23.2, fatKg: 24.7, ewmaMuscleKg: 22.61 },
        { label: '10/11', muscleKg: 23.1, fatKg: 24.6, ewmaMuscleKg: 22.73 },
        { label: '11/11', muscleKg: 23.2, fatKg: 24.7, ewmaMuscleKg: 22.85 }
      ],
      'Vazio',
      { chartId: 'bio', viewportWidth: 390 }
    );
    assert.ok(bioKgSvg.includes('pl40GradBioEwma') && bioKgSvg.includes('rotate(-35 '));

    const drillSeries = cloneRealm(sandbox.buildMachineDrilldownSeries([
      { dateISO: '2026-11-11', sets: [{ machine: 'Leg press', weight: 85, reps: 10 }, { machine: 'Leg press', weight: 85, reps: 12 }] },
      { dateISO: '2026-11-09', sets: [{ machine: 'Leg press', weight: 80, reps: 12 }] }
    ], 'Leg press'));
    assert.equal(drillSeries.length, 2);
    assert.equal(drillSeries[0].dateISO, '2026-11-09');
    assert.equal(drillSeries[1].dateISO, '2026-11-11');
    assert.equal(drillSeries[1].isPR, true);
    assert.equal(drillSeries[1].peak1RM, 119);
  });

  // Wave 4 Biomechanical Catalog, PR Glow OLED & Haptic Guard
  test('Wave 4: Biomechanical catalog overrides, PR detection, haptic guard, and PR Glow CSS', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const bentoSrc = readSrc('src/charts/bento.js');
    const catalogSrc = readSrc('src/ui/catalog.js');
    const hypSrc = readSrc('src/ui/hypertrophy.js');

    const vibrateCalls = [];
    const store = {};
    const sandbox = {
      window: { innerWidth: 390, location: { protocol: 'file:' } },
      document: { getElementById: () => null },
      navigator: { vibrate: (ms) => vibrateCalls.push(ms) },
      localStorage: {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); }
      },
      showToast: () => {},
      safeCreateIcons: () => {},
      renderDashboard: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      console
    };
    vm.runInNewContext(
      `${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${persistSrc}\n${bentoSrc}\n${catalogSrc}\n${hypSrc}\nthis.__getAppState = () => appState; this.__getDashboardData = () => dashboardData;`,
      sandbox
    );

    assert.equal(sandbox.classifyMachineAxis('Maquina Custom X'), null);
    sandbox.setMachineAxisTag('Maquina Custom X', 'pull_v');
    assert.equal(sandbox.classifyMachineAxis('Maquina Custom X'), 'pull_v');

    const radar = cloneRealm(sandbox.computeBiomechanicalRadarData([
      { dateISO: '2026-11-11', sets: [{ machine: 'Maquina Custom X', weight: 60, reps: 10 }] }
    ]));
    assert.equal(radar.axes.find(a => a.key === 'pull_v').sets, 1);

    sandbox.__getAppState().sheetsApiToken = 'secret-never-export';
    const backup = cloneRealm(sandbox.buildConfigBackupPayload());
    assert.equal(backup.machineAxisOverrides['maquina custom x'], 'pull_v');
    assert.ok(!JSON.stringify(backup).includes('secret-never-export'));
    const validated = cloneRealm(sandbox.parseAndValidateConfigBackup(JSON.stringify(backup)));
    assert.equal(validated.ok, true);
    assert.equal(validated.data.machineAxisOverrides['maquina custom x'], 'pull_v');

    sandbox.__getDashboardData().hypertrophySessions = [
      { dateISO: '2026-11-09', sets: [{ machine: 'Leg press', weight: 80, reps: 12 }] }
    ];
    const bestPr = cloneRealm(sandbox.getMachineBestPR('Leg press'));
    assert.equal(bestPr.weight, 80);
    assert.equal(bestPr.reps, 12);
    assert.equal(bestPr.e1rm, 112);

    assert.equal(sandbox.isSetHistoricalPR({ machine: 'Leg press', weight: 80, reps: 12 }), false);
    assert.equal(sandbox.isSetHistoricalPR({ machine: 'Leg press', weight: 85, reps: 12 }), true);

    sandbox.triggerPRHaptic();
    assert.deepEqual(vibrateCalls, [10]);

    const distHtml = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
    assert.ok(distHtml.includes('@keyframes pl40PrGlow'));
    assert.ok(distHtml.includes('.pr-glow-pulse'));
    assert.ok(distHtml.includes('.pr-record-row'));
  });

  // v2.1 Smart Deload, Z2 Surface Filter, Cloud Prefs, Remote Maintenance & Zero Unused Icons
  test('v2.1: Deload 5kg math, Z2 surface tag, cloud prefs sync, Apps Script maintenance & PWA PNG icons', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const physioLoadSrc = readSrc('src/core/physiology-load.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const syncCfgSrc = readSrc('src/core/sync-config.js');

    const store = {};
    const sandbox = {
      window: { innerWidth: 390, location: { protocol: 'file:' } },
      document: { getElementById: () => null },
      navigator: { onLine: false },
      localStorage: {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); }
      },
      showToast: () => {},
      safeCreateIcons: () => {},
      renderDashboard: () => {},
      renderCatalogList: () => {},
      updatePresetHeaderCards: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      console
    };
    vm.runInNewContext(
      `${schemaSrc}\n${physioSrc}\n${physioLoadSrc}\n${utilsSrc}\n${persistSrc}\n${syncCfgSrc}\nthis.__getAppState = () => appState; this.__getCatalog = () => MACHINE_CATALOG;`,
      sandbox
    );

    const d85 = cloneRealm(sandbox.computeDeloadSetTarget(85, 12));
    assert.equal(d85.weight, 85);
    assert.equal(d85.weight % 5, 0);
    assert.equal(d85.reps, 9);
    assert.equal(d85.rirTarget, 3);
    assert.equal(d85.mode, 'volume');

    const d40 = cloneRealm(sandbox.computeDeloadSetTarget(40, 12));
    assert.equal(d40.weight, 40);
    assert.equal(d40.weight % 5, 0);
    assert.equal(d40.reps, 9);

    const d10 = cloneRealm(sandbox.computeDeloadSetTarget(10, 12));
    assert.equal(d10.weight, 10);
    assert.equal(d10.reps, 9);

    assert.equal(sandbox.computeDeloadRecommendation({ tier: 'verde', score: 86, vagalDropBpm: 30 }).active, false);
    assert.equal(sandbox.computeDeloadRecommendation({ tier: 'amarelo', score: 72, vagalDropBpm: 11, vagalAlert: true, label: 'Amarelo' }).active, true);
    assert.equal(sandbox.computeDeloadRecommendation({ tier: 'protecao', score: 50, vagalDropBpm: 22, label: 'Protecao' }).active, true);
    assert.equal(sandbox.computeDeloadRecommendation({ tier: 'sem_dados', score: null, vagalDropBpm: null }).active, false);

    assert.equal(sandbox.detectZone2Surface('Corrida na rua.'), 'rua');
    assert.equal(sandbox.detectZone2Surface('Zona 2 Karvonen limpa'), 'esteira');
    assert.equal(sandbox.detectZone2Surface(sandbox.formatZone2NotesWithSurface('Zona 2 Karvonen limpa', 'rua')), 'rua');
    assert.equal(sandbox.detectZone2Surface(sandbox.formatZone2NotesWithSurface('[Rua] Corrida na rua', 'esteira')), 'esteira');

    sandbox.__getAppState().sheetsApiToken = 'top-secret-token-v21';
    const prefsOut = cloneRealm(sandbox.buildCloudPrefsPayload(2000));
    assert.ok(!JSON.stringify(prefsOut).includes('top-secret-token-v21'));
    assert.equal(prefsOut.updatedAt, 2000);

    const applied = sandbox.applyCloudPreferencesIfNewer({
      version: 1,
      updatedAt: 5000,
      userProfile: { heightCm: 181, birthYear: 1985, restingHr: 54, maxHr: 186 },
      machineAxisOverrides: { 'leg press': 'quad' },
      catalog: ['Leg press', 'Remada Cloud v21']
    });
    assert.equal(applied, true);
    assert.equal(sandbox.__getAppState().userProfile.heightCm, 181);
    assert.ok(sandbox.__getCatalog().includes('Remada Cloud v21'));
    assert.equal(sandbox.applyCloudPreferencesIfNewer({ version: 1, updatedAt: 4000, userProfile: { heightCm: 160 } }), false);

    const gasCode = readSrc('apps-script/Code.gs');
    const propsMap = { API_TOKEN: 'unit-tok' };
    const formulaWrites = {};
    const makeRange = (sheetName, a1) => ({
      setValue: (v) => { formulaWrites[`${sheetName}!${a1}:val`] = v; },
      setFormula: (f) => { formulaWrites[`${sheetName}!${a1}`] = f; },
      getValues: () => [[]],
      getDisplayValues: () => [[]],
      setValues: () => {},
      setNumberFormat: () => {}
    });
    const fakeSheet = (name) => ({ getLastRow: () => 12, getRange: (a1) => makeRange(name, a1) });
    const gasSandbox = {
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (k in propsMap ? propsMap[k] : null),
          setProperty: (k, v) => { propsMap[k] = String(v); }
        })
      },
      LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
      CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
      ContentService: {
        MimeType: { JSON: 'JSON' },
        createTextOutput: (txt) => ({ setMimeType: () => ({ getContent: () => txt }) })
      },
      SpreadsheetApp: {
        openById: () => ({
          getSheetByName: (n) => (['Dashboard', 'Treinos', 'P\u00e1gina1'].includes(n) ? fakeSheet(n) : null),
          getSheets: () => [fakeSheet('P\u00e1gina1')]
        })
      },
      console
    };
    vm.runInNewContext(gasCode, gasSandbox);

    const unauthFix = JSON.parse(gasSandbox.doPost({ postData: { contents: JSON.stringify({ action: 'fixFormulas', token: 'wrong' }) } }).getContent());
    assert.equal(unauthFix.code, 'UNAUTHORIZED');

    const okFix = JSON.parse(gasSandbox.doPost({ postData: { contents: JSON.stringify({ action: 'fixFormulas', token: 'unit-tok' }) } }).getContent());
    assert.equal(okFix.status, 'ok');
    assert.ok(formulaWrites['Treinos!R6'].includes('ISNUMBER(R10:R)'));
    assert.ok(formulaWrites['Dashboard!H11'].includes('>=14'));
    assert.ok(formulaWrites['Dashboard!R6'].includes('ISNUMBER(Treinos!R10:R)'));

    const saveRes = JSON.parse(gasSandbox.doPost({
      postData: { contents: JSON.stringify({ action: 'savePrefs', token: 'unit-tok', prefs: { updatedAt: 9999, userProfile: { heightCm: 179 } } }) }
    }).getContent());
    assert.equal(saveRes.status, 'ok');
    assert.equal(saveRes.saved, true);
    const syncPost = JSON.parse(gasSandbox.doPost({
      postData: { contents: JSON.stringify({ action: 'sync', token: 'unit-tok' }) }
    }).getContent());
    assert.equal(syncPost.status, 'ok');
    assert.equal(syncPost.userPrefs.userProfile.heightCm, 179);

    const iconsSrc = readSrc('src/data/icons.js');
    const iconKeys = [...iconsSrc.matchAll(/^\s*'([a-z0-9-]+)':/gm)].map(m => m[1]);
    const allSrcText = walkFiles(path.join(ROOT, 'src'))
      .filter(f => /\.(html|js)$/.test(f) && !f.endsWith('icons.js'))
      .map(f => fs.readFileSync(f, 'utf8'))
      .join('\n');
    const unused = iconKeys.filter(k => !allSrcText.includes(k));
    assert.deepEqual(unused, [], `Unused icons found in src/data/icons.js: ${unused.join(', ')}`);

    for (const asset of ['icon-180.png', 'icon-192.png', 'icon-512.png']) {
      const p = path.join(ROOT, 'dist', asset);
      assert.ok(fs.existsSync(p) && fs.statSync(p).size > 500, `Missing PWA icon in dist/: ${asset}`);
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'manifest.webmanifest'), 'utf8'));
    assert.ok(manifest.icons.some(ic => ic.sizes === '192x192' && ic.type === 'image/png'));
    assert.ok(manifest.icons.some(ic => ic.sizes === '512x512' && ic.type === 'image/png'));
  });
}
