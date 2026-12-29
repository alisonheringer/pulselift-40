import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cloneRealm, readSrc } from './_helpers.mjs';

function makePhysioSandbox(extraScripts = [], extraGlobals = {}) {
  const schemaSrc = readSrc('src/data/schema.js');
  const physioSrc = readSrc('src/core/physiology.js');
  const physioLoadSrc = readSrc('src/core/physiology-load.js');
  const utilsSrc = readSrc('src/core/utils.js');
  /** @type {Record<string, any>} */
  const sandbox = {
    window: {},
    console,
    crypto: globalThis.crypto,
    ...extraGlobals
  };
  vm.runInNewContext([schemaSrc, physioSrc, physioLoadSrc, utilsSrc, ...extraScripts].join('\n'), sandbox);
  return sandbox;
}

export function register(test) {
  // 6.1 & 6.2: Canonical estimate1RM + continuous e1RM progression (reference table + defaults)
  test('Science 6.1-6.2: canonical estimate1RM(w, r, rir) and continuous 5kg e1RM progression table', () => {
    const sb = makePhysioSandbox();

    // 6.1 Epley with RIR
    assert.equal(sb.estimate1RM(60, 12, 0), 84);
    assert.equal(sb.estimate1RM(60, 10, 2), 84);
    assert.equal(sb.estimate1RM(0, 10, 0), 0);
    assert.equal(sb.estimate1RM(50, 0, 2), 0);

    // 6.2 Reference acceptance table (rir = 0, targetReps = 8, targetRir = 0):
    // 15 kg -> 21 reps, 40 kg -> 13 reps, 60 kg -> 12 reps, 100 kg -> 10 reps
    const table = [
      { w: 15, minReps: 21 },
      { w: 40, minReps: 13 },
      { w: 60, minReps: 12 },
      { w: 100, minReps: 10 }
    ];
    for (const row of table) {
      const below = cloneRealm(sb.computeProgressionStep(row.w, row.minReps - 1, { rir: 0, targetReps: 8, targetRir: 0 }));
      assert.equal(below.weight, row.w, `${row.w}kg x ${row.minReps - 1} must NOT jump yet`);
      assert.equal(below.reps, row.minReps);
      assert.equal(below.badge, '+1 rep');

      const atThreshold = cloneRealm(sb.computeProgressionStep(row.w, row.minReps, { rir: 0, targetReps: 8, targetRir: 0 }));
      assert.equal(atThreshold.weight, row.w + 5, `${row.w}kg x ${row.minReps} must jump strictly +5 kg`);
      assert.equal(atThreshold.reps, 8);
      assert.equal(atThreshold.badge, '+5 kg');
    }

    // Default targetReps=8, targetRir=2: with rir=2 on current set, 60kg x 12 -> 65kg x 8
    const withRir2 = cloneRealm(sb.computeProgressionStep(60, 12, { rir: 2 }));
    assert.deepEqual(withRir2, { weight: 65, reps: 8, badge: '+5 kg' });
    const withRir0Default = cloneRealm(sb.computeProgressionStep(60, 13));
    assert.deepEqual(withRir0Default, { weight: 60, reps: 14, badge: '+1 rep' });
    const withRir0Jump = cloneRealm(sb.computeProgressionStep(60, 14));
    assert.deepEqual(withRir0Jump, { weight: 65, reps: 8, badge: '+5 kg' });
  });

  // 6.3, 6.4 & 6.11: Profile-tied HIIT, empty form validation, unambiguous HRR60 (Cole 1999)
  test('Science 6.3-6.4-6.11: profile-tied HIIT, zero fake form defaults, and unambiguous HRR60 contract', () => {
    const persistSrc = readSrc('src/core/persistence.js');
    const syncPayloadSrc = readSrc('src/core/sync-payload.js');
    const syncSrc = readSrc('src/core/sync.js');
    const emptyInputs = {
      hiitDate: { value: '2026-11-27' },
      hiitSpeedTiro: { value: '' },
      hiitSpeedDesc: { value: '' },
      hiitFcMedia: { value: '' },
      hiitFcFinal: { value: '' },
      hiitHrr60: { value: '' },
      hiitNotes: { value: '' },
      z2Date: { value: '2026-11-27' },
      z2Dist: { value: '' },
      z2Speed: { value: '' },
      z2Fc: { value: '' },
      z2FcMax: { value: '' },
      z2Notes: { value: '' },
      bioDate: { value: '2026-11-27' },
      bioWeight: { value: '' }
    };
    const sb = makePhysioSandbox([persistSrc, syncPayloadSrc, syncSrc], {
      document: { getElementById: (id) => emptyInputs[id] || null }
    });

    // 6.3 Custom profile maxHr = 190 -> 0.90*190 = 171, hiitMin = 162
    const prof190 = { restingHr: 55, maxHr: 190 };
    const prog = cloneRealm(sb.evaluateHiitSession({ speedTiro: 12.0, fcMedia: 168, fcFinal: 170, hrr60: 142 }, prof190));
    assert.equal(prog.status, 'progress');
    assert.equal(prog.canProgress, true);
    assert.equal(prog.suggestedNextSpeed, 12.3);

    // Same fcFinal=170 on profile maxHr=180 (0.90*180=162) must NOT progress
    const prof180 = { restingHr: 55, maxHr: 180 };
    const maint = cloneRealm(sb.evaluateHiitSession({ speedTiro: 12.0, fcMedia: 162, fcFinal: 170, hrr60: 140 }, prof180));
    assert.equal(maint.status, 'maintain');
    assert.equal(maint.canProgress, false);

    // fcMedia < hiitMin -> flagged too_easy ("facil demais")
    const easy = cloneRealm(sb.evaluateHiitSession({ speedTiro: 11.0, fcMedia: 150, fcFinal: 160, hrr60: 130 }, prof190));
    assert.equal(easy.status, 'too_easy');
    assert.equal(easy.tooEasy, true);

    // 6.11 Unambiguous HRR60: no <60 guessing, Cole 1999 <= 12 active alert
    const hrrNoGuess = cloneRealm(sb.normalizeHrr60({ fcFinal: 170, hrr60: 50, fonte: 'ble', protocolo: 'ativo' }));
    assert.equal(hrrNoGuess.dropBpm, 120, 'hrr60 is strictly absolute HR at 60s, never guessed as drop');
    assert.equal(hrrNoGuess.fonte, 'ble');
    assert.equal(hrrNoGuess.protocolo, 'ativo');

    const hrrColeAlert = cloneRealm(sb.normalizeHrr60({ fcFinal: 170, hrr60: 158, fonte: 'manual', protocolo: 'ativo' }));
    assert.equal(hrrColeAlert.dropBpm, 12);
    assert.equal(hrrColeAlert.alertThreshold, 12);
    assert.equal(hrrColeAlert.isAlert, true);

    const hrrActiveOk = cloneRealm(sb.normalizeHrr60({ fcFinal: 170, hrr60: 157, fonte: 'manual', protocolo: 'ativo' }));
    assert.equal(hrrActiveOk.dropBpm, 13);
    assert.equal(hrrActiveOk.isAlert, false);

    // 6.4 Empty forms must not fabricate 11.7/8.5/164/134 or submit fake rows
    assert.ok(cloneRealm(sb.buildPayloadForTarget('4x4')).error, 'Empty 4x4 form must return validation error');
    assert.ok(cloneRealm(sb.buildPayloadForTarget('z2')).error, 'Empty Z2 form must return validation error');
    assert.ok(cloneRealm(sb.buildPayloadForTarget('impedancia')).error, 'Empty Bio form must return validation error');
  });

  // 6.5: Honest Readiness Score (zero data -> null, 14-day half-life recency, weighted confidence)
  test('Science 6.5: honest Readiness Score returns null on zero data and weights recency (14d half-life)', () => {
    const sb = makePhysioSandbox();

    // Zero data -> score: null (NEVER 73!)
    const empty = cloneRealm(sb.computeMotorReadinessScore({}));
    assert.equal(empty.score, null);
    assert.equal(empty.confidence, 0);
    assert.equal(empty.tier, 'sem_dados');
    assert.equal(empty.systems.every(s => s.score === null && s.hasData === false), true);

    // 1 fresh system out of 4 -> confidence = 25%, score comes strictly from that system
    const oneFresh = cloneRealm(sb.computeMotorReadinessScore({
      referenceDate: '2026-11-20',
      hiitSessions: [{ dateISO: '2026-11-20', speedTiro: 12.0, fcFinal: 165, hrr60: 133, dropBpm: 32 }]
    }));
    assert.equal(oneFresh.score, 100);
    assert.equal(oneFresh.confidence, 25);

    // Same 1 system aged 14 days -> recency weight = 0.5 -> confidence = Math.round(0.5/4 * 100) = 13%
    const oneStale = cloneRealm(sb.computeMotorReadinessScore({
      referenceDate: '2026-12-04',
      hiitSessions: [{ dateISO: '2026-11-20', speedTiro: 12.0, fcFinal: 165, hrr60: 133, dropBpm: 32 }]
    }));
    assert.equal(oneStale.systems.find(s => s.key === 'vagal').recencyWeight, 0.5);
    assert.equal(oneStale.confidence, 13);
  });

  // 6.6 & 6.7: Zone 2 v@FC-alvo invariance + real cardiac drift (never fcMax - fcAvg)
  test('Science 6.6-6.7: Z2 v@FC-alvo speed invariance (+-2%), estimated flag, and real cardiac drift', () => {
    const sb = makePhysioSandbox();

    // Linear HR-speed physiology: restingHr=55, maxHr=185 -> z2Target=140, slope k=8.5 bpm/(km/h)
    const prof = { restingHr: 55, maxHr: 185 };
    const v1 = 9.0;
    const fc1 = 55 + 8.5 * v1; // 131.5 bpm
    const v2 = 11.0;
    const fc2 = 55 + 8.5 * v2; // 148.5 bpm

    const eval1 = cloneRealm(sb.computeZone2Efficiency(v1, fc1, null, prof));
    const eval2 = cloneRealm(sb.computeZone2Efficiency(v2, fc2, null, prof));
    assert.equal(eval1.estimated, false);
    assert.equal(eval2.estimated, false);
    const relDiff = Math.abs(eval1.vTarget - eval2.vTarget) / eval1.vTarget;
    assert.ok(relDiff <= 0.02, `v@FC-alvo must be speed-invariant within +-2%, got ${eval1.vTarget} vs ${eval2.vTarget}`);

    // Unconfigured restingHr -> marked estimated: true
    const estEval = cloneRealm(sb.computeZone2Efficiency(10.0, 140, null, { maxHr: 185 }));
    assert.equal(estEval.estimated, true);

    // 6.7 Real cardiac drift formula + missing halves = null (never fcMax - fcAvg)
    const driftGood = cloneRealm(sb.computeCardiacDrift(136, 141));
    assert.equal(driftGood.available, true);
    assert.equal(driftGood.driftPct, 3.68);
    assert.equal(driftGood.goodBase, true);

    const driftHigh = cloneRealm(sb.computeCardiacDrift(135, 144));
    assert.equal(driftHigh.available, true);
    assert.equal(driftHigh.driftPct, 6.67);
    assert.equal(driftHigh.goodBase, false);

    const driftMissing = cloneRealm(sb.computeCardiacDrift(null, null));
    assert.equal(driftMissing.available, false);
    assert.equal(driftMissing.driftPct, null);

    // Legacy numeric 3rd arg (fcMax) must NOT fabricate drift
    const noFakeDrift = cloneRealm(sb.computeZone2Efficiency(10.4, 138, 155, prof));
    assert.equal(noFakeDrift.driftPct, null);
    assert.equal(noFakeDrift.driftAvailable, false);
  });

  // 6.8: Explicit muscle-group radar catalog map (complete DEFAULT_MACHINE_CATALOG + arms/calves)
  test('Science 6.8: explicit muscle-group map covers full DEFAULT_MACHINE_CATALOG, arms, and calves', () => {
    const sb = makePhysioSandbox();

    const expectedCatalog = {
      'Arm curl': 'arms',
      'Leg extension': 'quad',
      'Shoulder press': 'push_v',
      'Leg press': 'quad',
      'Lat machine': 'pull_v',
      'Leg curl': 'hip',
      'Pectoral': 'push_h',
      'Low row': 'pull_h',
      'Chest press': 'push_h',
      'Hack squat / Agachamento': 'quad',
      'Romanian deadlift (RDL)': 'hip',
      'Triceps pulley': 'arms',
      'Calf raise': 'calves',
      'Abdominal crunch': 'core'
    };

    const defaultCatalog = cloneRealm(vm.runInNewContext('DEFAULT_MACHINE_CATALOG', sb));
    assert.equal(defaultCatalog.length, Object.keys(expectedCatalog).length);
    for (const machine of defaultCatalog) {
      assert.equal(sb.classifyMachineAxis(machine), expectedCatalog[machine], `Wrong axis for ${machine}`);
    }

    // Explicit arms & calves checks (old regex wrongly put these in pull_h and quad)
    assert.equal(sb.classifyMachineAxis('Triceps'), 'arms');
    assert.equal(sb.classifyMachineAxis('Rosca direta'), 'arms');
    assert.equal(sb.classifyMachineAxis('Biceps'), 'arms');
    assert.equal(sb.classifyMachineAxis('Cabo'), 'arms');
    assert.equal(sb.classifyMachineAxis('Panturrilha'), 'calves');
    assert.equal(sb.classifyMachineAxis('Panturrilha sentado'), 'calves');
    assert.equal(sb.classifyMachineAxis('Exercicio Desconhecido XYZ'), null);
  });

  // 6.9: Stagnation boundaries (>= 3 sessions AND >= 14 days without e1RM gain > 2%)
  test('Science 6.9: stagnation boundaries (2 sessions, <14 days, ==14 days <=2%, >2% reset)', () => {
    const sb = makePhysioSandbox();

    // 3 sessions in 10 days -> NOT stagnated
    assert.deepEqual(cloneRealm(sb.detectMachineStagnation([
      { dateISO: '2026-11-01', sets: [{ machine: 'Leg press', weight: 80, reps: 10 }] },
      { dateISO: '2026-11-06', sets: [{ machine: 'Leg press', weight: 80, reps: 10 }] },
      { dateISO: '2026-11-11', sets: [{ machine: 'Leg press', weight: 80, reps: 10 }] }
    ])), []);

    // 3 sessions spanning exactly 14 days with <= 2% gain -> STAGNATED
    const stag14 = cloneRealm(sb.detectMachineStagnation([
      { dateISO: '2026-11-01', sets: [{ machine: 'Leg press', weight: 100, reps: 10 }] },
      { dateISO: '2026-11-08', sets: [{ machine: 'Leg press', weight: 100, reps: 10 }] },
      { dateISO: '2026-11-15', sets: [{ machine: 'Leg press', weight: 102, reps: 10 }] } // exact +2.0%
    ]));
    assert.equal(stag14.length, 1);
    assert.equal(stag14[0].spanDays, 14);

    // 3 sessions spanning 14 days with +2.5% e1RM gain -> NOT stagnated
    const gainReset = cloneRealm(sb.detectMachineStagnation([
      { dateISO: '2026-11-01', sets: [{ machine: 'Leg press', weight: 100, reps: 10 }] },
      { dateISO: '2026-11-08', sets: [{ machine: 'Leg press', weight: 100, reps: 10 }] },
      { dateISO: '2026-11-15', sets: [{ machine: 'Leg press', weight: 103, reps: 10 }] } // +3.0% > 2%
    ]));
    assert.deepEqual(gainReset, []);
  });

  // 6.10: Time-aware EWMA (tau=7 & 28) irregular == daily equivalence + Theil-Sen slope kg/week
  test('Science 6.10: time-aware EWMA (tau=7/28) matches daily sampling and Theil-Sen resists outliers', () => {
    const sb = makePhysioSandbox();

    // Step from 70.0 on day 0 to 75.0 held constant through day 7
    const daily = [
      { date: '2026-11-01', value: 70 },
      { date: '2026-11-02', value: 75 },
      { date: '2026-11-03', value: 75 },
      { date: '2026-11-04', value: 75 },
      { date: '2026-11-05', value: 75 },
      { date: '2026-11-06', value: 75 },
      { date: '2026-11-07', value: 75 },
      { date: '2026-11-08', value: 75 }
    ];
    const irregular = [
      { date: '2026-11-01', value: 70 },
      { date: '2026-11-08', value: 75 }
    ];

    for (const tau of [7, 28]) {
      const eDaily = cloneRealm(sb.computeTimeAwareEWMA(daily, tau));
      const eIrreg = cloneRealm(sb.computeTimeAwareEWMA(irregular, tau));
      const diff = Math.abs(eDaily[eDaily.length - 1].ewma - eIrreg[eIrreg.length - 1].ewma);
      assert.ok(diff < 0.001, `Time-aware EWMA (tau=${tau}) diverged: daily=${eDaily[eDaily.length - 1].ewma}, irreg=${eIrreg[eIrreg.length - 1].ewma}`);
    }

    // Theil-Sen slope: +0.25 kg/week over 8 weeks with a +10 kg outlier on week 4
    const weeklyWithOutlier = [
      { date: '2026-10-01', value: 23.00 },
      { date: '2026-10-08', value: 23.25 },
      { date: '2026-10-15', value: 23.50 },
      { date: '2026-10-22', value: 23.75 },
      { date: '2026-10-29', value: 34.00 }, // huge outlier
      { date: '2026-11-05', value: 24.25 },
      { date: '2026-11-12', value: 24.50 },
      { date: '2026-11-19', value: 24.75 }
    ];
    const ts = cloneRealm(sb.computeTheilSenSlope(weeklyWithOutlier, 56));
    assert.ok(Math.abs(ts.slopePerWeek - 0.25) < 0.01, `Expected Theil-Sen slope ~0.25 kg/wk, got ${ts.slopePerWeek}`);
  });
}
