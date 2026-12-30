// Onda 2: Zone 2 real Karvonen compliance, multi-trigger Deload, and Natural Recomposition + FFMI 40+
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readSrc, cloneRealm } from './_helpers.mjs';

function makeOnda2Sandbox(extra) {
  const schemaSrc = readSrc('src/data/schema.js');
  const physioSrc = readSrc('src/core/physiology.js');
  const longevitySrc = readSrc('src/core/longevity.js');
  const loadSrc = readSrc('src/core/physiology-load.js');
  const hrSrc = readSrc('src/core/hr-analytics.js');
  const utilsSrc = readSrc('src/core/utils.js');
  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    JSON,
    window: {},
    document: { getElementById: () => null },
    ...(extra || {})
  };
  vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${longevitySrc}\n${loadSrc}\n${hrSrc}\n${utilsSrc}`, sandbox);
  return sandbox;
}

export function register(test) {
  test('Onda 2.1: Zone 2 threshold badge (Acima da Zona 2 / Limiar) and compliance summary', () => {
    const sb = makeOnda2Sandbox();
    // User real-world profile: restingHr=49, maxHr=181 -> Karvonen Z2 (60-70% HRR) = 128..141 bpm
    const prof = { restingHr: 49, maxHr: 181, birthYear: 1986, sex: 'M', heightCm: 177 };
    const zones = cloneRealm(sb.computeKarvonenZones(prof));
    assert.equal(zones.z2Min, 128);
    assert.equal(zones.z2Max, 141);

    // 1. Real street 5 km run at 168 bpm -> threshold effort, red tone, Limiar badge
    const limiar = cloneRealm(sb.computeZone2Efficiency(10.5, 168, null, prof));
    assert.equal(limiar.isThresholdEffort, true);
    assert.equal(limiar.countsForZ2Base, false);
    assert.equal(limiar.zoneClass, 'threshold');
    assert.equal(limiar.tone, 'red');
    assert.ok(limiar.zoneBadge.includes('Limiar'), `Expected Limiar badge, got ${limiar.zoneBadge}`);
    assert.ok(limiar.slowdownHint.length > 10, 'Expected slowdownHint explaining VO2max benefit');

    // 2. Borderline high (+3 bpm above z2Max = 144 bpm) -> amber warning, not threshold
    const border = cloneRealm(sb.computeZone2Efficiency(9.2, 144, null, prof));
    assert.equal(border.isThresholdEffort, false);
    assert.equal(border.zoneClass, 'borderline');
    assert.equal(border.tone, 'amber');

    // 3. Clean Zone 2 run (136 bpm) -> emerald in_zone
    const clean = cloneRealm(sb.computeZone2Efficiency(8.5, 136, { fcFirstHalf: 134, fcSecondHalf: 138 }, prof));
    assert.equal(clean.isThresholdEffort, false);
    assert.equal(clean.inZone, true);
    assert.equal(clean.zoneClass, 'in_zone');
    assert.equal(clean.tone, 'emerald');
    assert.equal(clean.zoneBadge, 'Zona 2 Real');

    // 4. Compliance summary across mixed and threshold-heavy sessions
    const compMixed = cloneRealm(sb.summarizeZone2Compliance([
      { speed: 8.5, fc: 136 },
      { speed: 10.5, fc: 168 },
      { speed: 10.4, fc: 170 },
      { speed: 9.0, fc: 144 }
    ], prof));
    assert.equal(compMixed.validCount, 4);
    assert.equal(compMixed.inZoneCount, 1);
    assert.equal(compMixed.borderlineCount, 1);
    assert.equal(compMixed.thresholdCount, 2);
    assert.equal(compMixed.realZ2Pct, 25);
    assert.equal(compMixed.status, 'threshold_heavy');

    const compGood = cloneRealm(sb.summarizeZone2Compliance([
      { speed: 8.4, fc: 135 },
      { speed: 8.6, fc: 138 }
    ], prof));
    assert.equal(compGood.realZ2Pct, 100);
    assert.equal(compGood.thresholdCount, 0);
    assert.equal(compGood.status, 'good');
  });

  test('Onda 2.2: Multi-trigger Deload (HRR60, >=3 stagnated machines, morning alert, sRPE spike) preserves 5kg plates', () => {
    const sb = makeOnda2Sandbox();
    const greenReadiness = { tier: 'verde', score: 86, label: 'Verde', vagalDropBpm: 30, vagalAlert: false, stagnatedCount: 0 };

    // Negative control: 2 stagnated machines + healthy morning + normal sRPE -> inactive
    const noDeload = cloneRealm(sb.computeDeloadRecommendation(greenReadiness, {
      stagnatedMachines: [{ machine: 'Arm curl' }, { machine: 'Low row' }],
      morningReadiness: { status: 'verde', summary: 'ok' },
      srpeLoad: { hasData: true, weekLoad: 1100, fourWeekAvg: 1000, deltaPctVs4w: 10, monotony: 1.2 }
    }));
    assert.equal(noDeload.active, false);
    assert.equal(noDeload.triggerCount, 0);

    // Trigger 1: >= 3 stagnated machines alone -> activates volume deload (amber, RIR 3)
    const stag3 = cloneRealm(sb.computeDeloadRecommendation(greenReadiness, {
      stagnatedMachines: [{ machine: 'Lat machine' }, { machine: 'Low row' }, { machine: 'Shoulder press' }]
    }));
    assert.equal(stag3.active, true);
    assert.equal(stag3.triggerCount, 1);
    assert.equal(stag3.triggers[0].key, 'stagnation');
    assert.equal(stag3.tone, 'amber');
    assert.equal(stag3.rirTarget, 3);
    assert.equal(stag3.mode, 'volume');

    // Trigger 2: Morning readiness alert alone -> activates red deload
    const morningAlert = cloneRealm(sb.computeDeloadRecommendation(greenReadiness, {
      morningReadiness: { status: 'atencao', summary: 'ln(RMSSD) abaixo + sono curto' }
    }));
    assert.equal(morningAlert.active, true);
    assert.equal(morningAlert.triggers[0].key, 'morning');
    assert.equal(morningAlert.tone, 'red');

    // Trigger 3: Foster sRPE spike >= +50% vs 4-week rolling avg -> activates deload
    const srpeSpike = cloneRealm(sb.computeDeloadRecommendation(greenReadiness, {
      srpeLoad: { hasData: true, weekLoad: 1600, fourWeekAvg: 1000, deltaPctVs4w: 60, monotony: 1.4 }
    }));
    assert.equal(srpeSpike.active, true);
    assert.equal(srpeSpike.triggers[0].key, 'srpe_spike');

    // Trigger 4: Multiple simultaneous triggers (HRR60 + 3 plateaus) -> escalates to protecao (RIR 4, red)
    const multi = cloneRealm(sb.computeDeloadRecommendation(
      { tier: 'amarelo', score: 70, label: 'Amarelo', vagalDropBpm: 11, vagalAlert: true, vagalAlertThreshold: 12 },
      { stagnatedMachines: [{ machine: 'A' }, { machine: 'B' }, { machine: 'C' }] }
    ));
    assert.equal(multi.active, true);
    assert.equal(multi.triggerCount, 2);
    assert.equal(multi.severity, 'protecao');
    assert.equal(multi.tone, 'red');
    assert.equal(multi.rirTarget, 4);
    assert.equal(multi.volumeReductionPct, 45);
  });

  test('Onda 2.3: FFMI 40+ reference bands and Natural Recomposition Semaphore (Theil-Sen 28d/56d)', () => {
    const sb = makeOnda2Sandbox();
    const profM = { heightCm: 177, birthYear: 1986, sex: 'M', restingHr: 49, maxHr: 181 };
    const profF = { heightCm: 165, birthYear: 1986, sex: 'F', restingHr: 55, maxHr: 181 };

    // Real user Dec 2026 numbers: 76.7 kg, 23.4% BF, 177 cm -> FFMI ~ 18.8 (Saudavel 40+)
    const ffmiReal = cloneRealm(sb.computeFFMI(76.7, 23.4, 177));
    assert.equal(ffmiReal.ffmi, 18.8);
    const clsReal = cloneRealm(sb.classifyFFMI(ffmiReal.ffmi, profM));
    assert.equal(clsReal.tier, 'average');
    assert.equal(clsReal.shortLabel, 'Saud\u00e1vel');
    assert.equal(clsReal.tone, 'blue');

    // Low / Strong / Advanced bands for Male 40+ and Female 40+
    assert.equal(cloneRealm(sb.classifyFFMI(17.2, profM)).tier, 'low');
    assert.equal(cloneRealm(sb.classifyFFMI(20.6, profM)).tier, 'strong');
    assert.equal(cloneRealm(sb.classifyFFMI(22.4, profM)).tier, 'advanced');
    assert.equal(cloneRealm(sb.classifyFFMI(17.0, profF)).tier, 'strong');

    // 1. Recomposition trajectory over 28d (weight steady, fat down, muscle kg up)
    const recompHist = [
      { date: '2026-11-01', weight: 76.6, fat: 23.8, muscle: 35.8, visceral: 8 },
      { date: '2026-11-10', weight: 76.7, fat: 23.4, muscle: 36.1, visceral: 8 },
      { date: '2026-11-20', weight: 76.6, fat: 23.0, muscle: 36.4, visceral: 7 },
      { date: '2026-11-28', weight: 76.7, fat: 22.6, muscle: 36.7, visceral: 7 }
    ];
    const rRecomp = cloneRealm(sb.evaluateNaturalRecomposition(recompHist, null, '2026-11-28'));
    assert.equal(rRecomp.status, 'recomp');
    assert.equal(rRecomp.tone, 'emerald');
    assert.equal(rRecomp.windowDaysUsed, 28);
    assert.ok(rRecomp.muscleKgSlopePerWeek > 0.05);
    assert.ok(rRecomp.fatPctSlopePerWeek < -0.1);

    // 2. Auto-fallback to 56d when fewer than 3 readings exist in trailing 28d
    const sparseHist = [
      { date: '2026-10-10', weight: 77.5, fat: 24.4, muscle: 35.8, visceral: 8 },
      { date: '2026-11-25', weight: 75.8, fat: 23.2, muscle: 36.6, visceral: 7 }
    ];
    const rCut = cloneRealm(sb.evaluateNaturalRecomposition(sparseHist, null, '2026-11-25'));
    assert.equal(rCut.windowDaysUsed, 56);
    assert.equal(rCut.status, 'clean_cut');
    assert.equal(rCut.tone, 'emerald');

    // 3. Excessive caloric surplus (fat rising fast) -> red alert
    const fatGainHist = [
      { date: '2026-11-01', weight: 76.0, fat: 23.0, muscle: 36.0, visceral: 8 },
      { date: '2026-11-12', weight: 77.0, fat: 23.8, muscle: 35.6, visceral: 9 },
      { date: '2026-11-25', weight: 78.2, fat: 24.7, muscle: 35.1, visceral: 9 }
    ];
    const rFat = cloneRealm(sb.evaluateNaturalRecomposition(fatGainHist, null, '2026-11-25'));
    assert.equal(rFat.status, 'fat_gain');
    assert.equal(rFat.tone, 'red');

    // 4. Insufficient data (< 2 points in 56d) -> neutral calibrating state
    const rInsuff = cloneRealm(sb.evaluateNaturalRecomposition([{ date: '2026-11-25', weight: 76.7, fat: 23.4, muscle: 36.2 }]));
    assert.equal(rInsuff.status, 'insufficient');
    assert.equal(rInsuff.tone, 'neutral');

    // 5. computeBioTelemetry bundles ffmiClass and recomposition cleanly
    const tel = cloneRealm(sb.computeBioTelemetry(recompHist, null, profM));
    assert.equal(tel.recomposition.status, 'recomp');
    assert.equal(tel.ffmiClass.tier, 'average');
  });
}
