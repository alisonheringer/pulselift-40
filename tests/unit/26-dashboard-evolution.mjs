import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { mangleBundleInternalFunctions } from '../../scripts/minify-js.mjs';
import { ROOT, cloneRealm, readSrc } from './_helpers.mjs';

function loadEvolutionSandbox() {
  const domMap = {};
  const makeEl = (id) => ({
    id,
    textContent: '',
    innerHTML: '',
    className: '',
    attrs: {},
    dataset: {},
    addEventListener() {},
    querySelector(sel) {
      if (sel === '[data-exec-badge]') return this._badge || (this._badge = makeEl(id + '_badge'));
      if (sel === '[data-exec-sub]') return this._sub || (this._sub = makeEl(id + '_sub'));
      return null;
    },
    querySelectorAll() { return []; },
    classList: {
      hidden: false,
      add(c) { if (c === 'hidden') this.hidden = true; },
      remove(c) { if (c === 'hidden') this.hidden = false; },
      contains(c) { return c === 'hidden' ? this.hidden : false; },
      toggle(c, force) { if (c === 'hidden') this.hidden = Boolean(force); }
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] || null; },
    closest() { return null; }
  });

  [
    'dashHipLens-evo', 'dashHipLens-tech', 'dashHipVerdictArea', 'dashHipMachinePills',
    'dashHipCardTitle', 'dashHipMainVal', 'dashHipSubVal', 'dashHipDeltaBadge', 'dashHipAxisLabel',
    'dashHipLegend', 'dashChartHipertrofia', 'dashAlertsHipertrofia', 'dashHipLiveReadout',
    'dashCardioLens-vo2', 'dashCardioLens-4x4', 'dashCardioLens-z2', 'dashCardioVerdictArea',
    'dashCardioCardTitle', 'dashCardioMainVal', 'dashCardioSubVal', 'dashCardioDeltaBadge', 'dashCardioAxisLabel',
    'dashCardioLegend', 'dashChartCardio', 'dashAlertsCardio', 'dashCardioLiveReadout', 'dashZ2SurfacePills',
    'dashBioLens-evo', 'dashBioLens-pct', 'dashBioLens-kg', 'dashBioVerdictArea', 'dashBioTelemetryStrip',
    'dashBioCardTitle', 'dashBioMainVal', 'dashBioSubVal', 'dashBioDeltaBadge', 'dashBioAxisLabel',
    'dashBioLegend', 'dashChartBio', 'dashAlertsBio', 'dashBioLiveReadout',
    'dashBioEwmaVal', 'dashBioVisceralVal', 'dashBioRmVal', 'dashBioFfmiMfVal',
    'dashExecPill-hip', 'dashExecPill-cardio', 'dashExecPill-bio',
    'dashWeeklyRingsSection', 'dashWeeklyMuscleVolume', 'dashSessionRpeLoad'
  ].forEach(id => { domMap[id] = makeEl(id); });

  /** @type {Record<string, any>} */
  const boundCharts = {};
  /** @type {Record<string, any>} */
  const sb = {
    window: { innerWidth: 1024 },
    document: { getElementById: (id) => domMap[id] || null },
    appState: {
      dashboardPeriod: '12m',
      dashboardHipLens: 'evo',
      dashboardCardioLens: 'vo2',
      dashboardZ2SurfaceFilter: 'all',
      dashboardBioLens: 'evo',
      dashboardSelectedMachine: '',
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
      hypertrophySessions: [],
      hiitSessions: [],
      z2Sessions: [],
      bioHistory: [],
      sessions: [],
      readinessHistory: []
    },
    bindDashboardChartInteractions: (_el, chartId, entries) => {
      boundCharts[chartId] = entries;
    },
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
    readSrc('src/charts/evolution-engine.js'),
    readSrc('src/charts/evolution-svg.js'),
    readSrc('src/charts/dashboard-cards.js'),
    readSrc('src/charts/dashboard.js')
  ].join('\n'), sb);

  sb.bindDashboardChartInteractions = (_el, chartId, entries) => {
    boundCharts[chartId] = entries;
  };
  return { sb, domMap, boundCharts };
}

export function register(test) {
  test('EVO.1: resolveSmartPeriodBuckets prevents 12m collapse when <=2 active months have >=4 sessions', () => {
    const { sb } = loadEvolutionSandbox();
    const tenSessionsInTwoMonths = [
      { dateISO: '2026-11-02' }, { dateISO: '2026-11-08' }, { dateISO: '2026-11-15' },
      { dateISO: '2026-11-22' }, { dateISO: '2026-11-29' },
      { dateISO: '2026-12-03' }, { dateISO: '2026-12-09' }, { dateISO: '2026-12-16' },
      { dateISO: '2026-12-22' }, { dateISO: '2026-12-28' }
    ];
    const res = cloneRealm(sb.resolveSmartPeriodBuckets(tenSessionsInTwoMonths, 'dateISO', '12m'));
    assert.equal(res.degraded, true, '12m with 10 records in 2 months must degrade granularity');
    assert.equal(res.effectivePeriodKey, '30d', '<=12 records degrades to daily');
    assert.equal(res.buckets.length, 10, 'Should preserve all 10 session points instead of 2 bars');
    assert.ok(res.granularityLabel.includes('2 meses ativos'));

    const fifteenSessionsInTwoMonths = Array.from({ length: 15 }, (_, i) => ({
      dateISO: i < 7 ? `2026-11-${String(2 + i * 4).padStart(2, '0')}` : `2026-12-${String(2 + (i - 7) * 3).padStart(2, '0')}`
    }));
    const resW = cloneRealm(sb.resolveSmartPeriodBuckets(fifteenSessionsInTwoMonths, 'dateISO', '12m'));
    assert.equal(resW.degraded, true);
    assert.equal(resW.effectivePeriodKey, '6m', '>12 records degrades to weekly');
    assert.ok(resW.buckets.length >= 6);
  });

  test('EVO.2: Cardio VO2 series unifies Garmin [GVO2] across 4x4+Z2, never mixes ACSM when >=2 Garmin exist, and applies +/-0.5 threshold', () => {
    const { sb } = loadEvolutionSandbox();
    const hiit = [
      { dateISO: '2026-11-05', speedTiro: 10.0, fcFinal: 170, dropBpm: 24, notes: '[GVO2:43.0] 4x4' },
      { dateISO: '2026-11-20', speedTiro: 12.0, fcFinal: 165, dropBpm: 26, notes: '4x4 sem tag garmin' },
      { dateISO: '2026-12-10', speedTiro: 10.5, fcFinal: 168, dropBpm: 25, notes: '[GVO2:44.6] 4x4' }
    ];
    const z2 = [
      { dateISO: '2026-11-12', speed: 8.5, fc: 142, notes: '[GVO2:43.4] Z2' },
      { dateISO: '2026-12-01', speed: 8.6, fc: 141, notes: '[GVO2:44.2] Z2' }
    ];
    const series = cloneRealm(sb.buildCardioVo2EvolutionSeries(hiit, z2, '12m', sb.appState.userProfile));
    assert.equal(series.source, 'garmin', 'Must pick homogeneous Garmin source');
    assert.equal(series.points.length, 4, 'Must exclude untagged ACSM run from Garmin curve');
    assert.equal(series.points.every(p => p.isEstimated === false), true);
    assert.ok(series.deltaEwma >= 0.5, `Expected EWMA gain >= 0.5, got ${series.deltaEwma}`);

    const verdict = cloneRealm(sb.computeCardioVerdict(series, hiit, z2, sb.appState.userProfile));
    assert.equal(verdict.status, 'up');
    assert.equal(verdict.tone, 'emerald');
    assert.equal(verdict.signals.length, 3);

    // Fallback to ACSM when Garmin tags are absent
    const hiitNoTag = [
      { dateISO: '2026-11-05', speedTiro: 10.0, fcFinal: 170, dropBpm: 24, notes: '' },
      { dateISO: '2026-11-19', speedTiro: 10.0, fcFinal: 170, dropBpm: 25, notes: '' }
    ];
    const estSeries = cloneRealm(sb.buildCardioVo2EvolutionSeries(hiitNoTag, [], '30d', sb.appState.userProfile));
    assert.equal(estSeries.source, 'estimated');
    const estVerdict = cloneRealm(sb.computeCardioVerdict(estSeries, hiitNoTag, [], sb.appState.userProfile));
    assert.equal(estVerdict.status, 'stable');

    // Cole vagal alert overrides to attention even with stable VO2
    const hiitVagal = [
      { dateISO: '2026-11-05', speedTiro: 10.5, fcFinal: 172, hrr60: 150, dropBpm: 22, protocolo: 'ativo', notes: '[GVO2:44.0]' },
      { dateISO: '2026-11-19', speedTiro: 10.5, fcFinal: 172, hrr60: 162, dropBpm: 10, protocolo: 'ativo', notes: '[GVO2:44.2]' }
    ];
    const vagalSeries = cloneRealm(sb.buildCardioVo2EvolutionSeries(hiitVagal, [], '30d', sb.appState.userProfile));
    const vagalVerdict = cloneRealm(sb.computeCardioVerdict(vagalSeries, hiitVagal, [], sb.appState.userProfile));
    assert.equal(vagalVerdict.status, 'attention');
    assert.equal(vagalVerdict.tone, 'amber');
  });

  test('EVO.3: Strength Relative Index (Base 100) is immune to leg-day vs arm-day zigzag', () => {
    const { sb } = loadEvolutionSandbox();
    const alternatingSessions = [
      { dateISO: '2026-11-01', tonnage: 6000, peak1RM: 240, sets: [{ machine: 'Leg press', weight: 180, reps: 10 }] },
      { dateISO: '2026-11-04', tonnage: 900, peak1RM: 40, sets: [{ machine: 'Arm curl', weight: 30, reps: 10 }] },
      { dateISO: '2026-11-08', tonnage: 6300, peak1RM: 253, sets: [{ machine: 'Leg press', weight: 190, reps: 10 }] },
      { dateISO: '2026-11-11', tonnage: 1050, peak1RM: 46.7, sets: [{ machine: 'Arm curl', weight: 35, reps: 10 }] }
    ];
    const series = cloneRealm(sb.buildStrengthEvolutionSeries(alternatingSessions, '', '30d'));
    assert.equal(series.mode, 'general');
    assert.equal(series.points.length, 4);
    assert.equal(series.points[0].rawValue, 100, 'Day 1 leg baseline is 100');
    assert.equal(series.points[1].rawValue, 100, 'Day 2 arm baseline is also 100 (zero false drop)');
    assert.ok(series.points[2].rawValue > 104, 'Leg press gain pushes index above 104');
    assert.ok(series.points[3].rawValue > 110, 'Arm curl gain pushes index above 110');
    assert.equal(series.totalPRs, 2);

    const verdict = cloneRealm(sb.computeStrengthVerdict(series, alternatingSessions, alternatingSessions, ''));
    assert.equal(verdict.status, 'up');
    assert.equal(verdict.tone, 'emerald');

    // Machine drill-down
    const legSeries = cloneRealm(sb.buildStrengthEvolutionSeries(alternatingSessions, 'Leg press', '30d'));
    assert.equal(legSeries.mode, 'machine');
    assert.equal(legSeries.points.length, 2);
    assert.equal(legSeries.points[1].isPR, true);
  });

  test('EVO.4: Body Recomposition verdict classifies all 5 states cleanly on EWMA kg', () => {
    const { sb } = loadEvolutionSandbox();
    const mk = (rows) => {
      const s = cloneRealm(sb.buildBodyRecompEvolutionSeries(rows, '30d'));
      return cloneRealm(sb.computeBodyRecompVerdict(s, rows, sb.appState.userProfile));
    };

    // 1. Recomposition: muscle up, fat down
    const recomp = mk([
      { date: '2026-11-01', weight: 80.0, muscle: 30.0, fat: 30.0, visceral: 6 },
      { date: '2026-11-15', weight: 79.5, muscle: 31.5, fat: 28.0, visceral: 6 },
      { date: '2026-11-29', weight: 79.0, muscle: 33.0, fat: 26.0, visceral: 5 }
    ]);
    assert.equal(recomp.status, 'recomp');
    assert.equal(recomp.tone, 'emerald');

    // 2. Lean gain: muscle up, fat stable
    const lean = mk([
      { date: '2026-11-01', weight: 80.0, muscle: 30.0, fat: 25.0, visceral: 5 },
      { date: '2026-11-15', weight: 80.8, muscle: 31.0, fat: 24.8, visceral: 5 },
      { date: '2026-11-29', weight: 81.5, muscle: 32.0, fat: 24.6, visceral: 5 }
    ]);
    assert.equal(lean.status, 'lean_gain');

    // 3. Cutting well: fat down, muscle preserved
    const cut = mk([
      { date: '2026-11-01', weight: 80.0, muscle: 30.0, fat: 30.0, visceral: 6 },
      { date: '2026-11-15', weight: 79.0, muscle: 30.4, fat: 28.5, visceral: 6 },
      { date: '2026-11-29', weight: 78.0, muscle: 30.8, fat: 27.0, visceral: 5 }
    ]);
    assert.equal(cut.status, 'cutting');

    // 4. Stable (noise within +/-0.25 kg)
    const stable = mk([
      { date: '2026-11-01', weight: 80.0, muscle: 30.0, fat: 25.0, visceral: 5 },
      { date: '2026-11-15', weight: 80.1, muscle: 30.0, fat: 25.1, visceral: 5 }
    ]);
    assert.equal(stable.status, 'stable');

    // 5. Attention: fat rose > +0.35 kg
    const attn = mk([
      { date: '2026-11-01', weight: 80.0, muscle: 30.0, fat: 25.0, visceral: 7 },
      { date: '2026-11-15', weight: 81.0, muscle: 29.6, fat: 26.2, visceral: 8 },
      { date: '2026-11-29', weight: 82.0, muscle: 29.2, fat: 27.5, visceral: 9 }
    ]);
    assert.equal(attn.status, 'attention');
    assert.equal(attn.tone, 'amber');
  });

  test('EVO.5: Cardio 4x4 lens fixes Leitura 1:1 Garmin VO2 coherence, (1a->ult.) badge, and 12m anti-collapse', () => {
    const { sb, domMap, boundCharts } = loadEvolutionSandbox();
    sb.dashboardData.hiitSessions = [
      { dateISO: '2026-11-02', speedTiro: 10.0, fcFinal: 170, dropBpm: 23, notes: '[GVO2:44.0]' },
      { dateISO: '2026-11-10', speedTiro: 11.2, fcFinal: 171, dropBpm: 24, notes: '[GVO2:44.2]' },
      { dateISO: '2026-12-05', speedTiro: 10.4, fcFinal: 168, dropBpm: 22, notes: '[GVO2:44.5]' },
      { dateISO: '2026-12-18', speedTiro: 10.6, fcFinal: 168, dropBpm: 21, notes: '[GVO2:44.6]' }
    ];
    sb.appState.dashboardPeriod = '12m';
    sb.setDashboardCardioLens('4x4');

    assert.equal(boundCharts.cardio.length, 4, '4x4 on 12m with 4 runs in 2 months must not collapse to 2 bars');
    assert.equal(boundCharts.cardio[3].rows[2].label, 'VO2 Garmin', 'Leitura 1:1 must show VO2 Garmin when tag exists');
    assert.ok(boundCharts.cardio[3].rows[2].value.includes('44,6'), 'Leitura 1:1 value must match Garmin 44,6');
    assert.ok(domMap['dashCardioDeltaBadge'].textContent.includes('(1'), 'Delta badge must explicitly clarify first-to-last');
  });

  test('EVO.6: SVG builders render valid single-line (with FRIEND refs) and dual-trend SVGs + human cockpit summaries', () => {
    const { sb } = loadEvolutionSandbox();
    const singleSvg = sb.buildSingleLineEvolutionSVG(
      [
        { label: '01/11', rawValue: 43.2, ewmaValue: 43.2, isPR: false, isEstimated: false },
        { label: '15/11', rawValue: 44.6, ewmaValue: 44.1, isPR: true, isEstimated: false }
      ],
      {
        chartId: 'cardio',
        lineColor: '#A4FF00',
        refLines: [
          { value: 35.3, label: 'Media', color: '#A1A1AA' },
          { value: 40.9, label: 'Excelente', color: '#00F5EA' },
          { value: 50.8, label: 'Top 10%', color: '#30D158' }
        ]
      }
    );
    assert.ok(singleSvg.includes('<svg'));
    assert.ok(singleSvg.includes('data-evo-pr="true"'));
    assert.ok(singleSvg.includes('data-evo-ref="Excelente"'));

    const dualSvg = sb.buildDualTrendLinesSVG([
      { label: '01/11', muscleKg: 23.0, fatKg: 25.0, ewmaMuscleKg: 23.0, ewmaFatKg: 25.0 },
      { label: '15/11', muscleKg: 23.4, fatKg: 24.4, ewmaMuscleKg: 23.3, ewmaFatKg: 24.6 }
    ], { chartId: 'bio' });
    assert.ok(dualSvg.includes('<svg'));
    assert.ok(dualSvg.includes('stroke="#30D158"'));
    assert.ok(dualSvg.includes('stroke="#FF5C85"'));

    const summaries = cloneRealm(sb.buildHumanCockpitSummaries({
      readiness: { score: 86, tier: 'verde' },
      heatmap: { days: Array.from({ length: 84 }, (_, i) => ({ workouts: i < 70 ? 1 : 0 })) },
      radar: { totalSets: 24, maxCount: 10, weakest: { label: 'Posterior', sets: 2 } },
      weeklyRings: { forcaCount: 2, forcaTarget: 3, hiitCount: 1, hiitTarget: 1, z2Minutes: 130, z2MinTarget: 150 },
      load: { hasData: true, weekLoad: 1200, fourWeekAvg: 1150, deltaPctVs4w: 4.3, monotony: 1.2 }
    }));
    assert.ok(summaries.scoreLine.includes('treinar forte'));
    assert.ok(summaries.heatmapLine.includes('10 de 12 semanas'));
    assert.ok(summaries.radarLine.includes('Posterior'));
    assert.ok(summaries.ringsLine.includes('1 treino de For'));
    assert.ok(summaries.ringsLine.includes('20 min de Zona 2'));
    assert.equal(summaries.loadSummary.badge, 'Equilibrada');
    assert.equal(summaries.loadSummary.varietyLabel, 'Boa variedade');

    const closedRings = cloneRealm(sb.buildHumanCockpitSummaries({
      weeklyRings: { forcaCount: 3, forcaTarget: 3, hiitCount: 1, hiitTarget: 1, z2Minutes: 150, z2MinTarget: 150 }
    }));
    assert.ok(closedRings.ringsLine.includes('Semana fechada'));
  });

  test('EVO.7: Context event annotations detect pauses >7d, 4x4 pace shifts, vagal alerts and strength load spikes without false monthly positives', () => {
    const { sb } = loadEvolutionSandbox();

    // Strength: pause of 12 days + load spike (+50% tonnage)
    const hipSer = cloneRealm(sb.buildStrengthEvolutionSeries([
      { dateISO: '2026-11-01', tonnage: 4000, sets: [{ machine: 'Leg press', weight: 80, reps: 10 }] },
      { dateISO: '2026-11-04', tonnage: 4200, sets: [{ machine: 'Leg press', weight: 80, reps: 11 }] },
      { dateISO: '2026-11-16', tonnage: 4100, sets: [{ machine: 'Leg press', weight: 80, reps: 11 }] },
      { dateISO: '2026-11-19', tonnage: 6500, sets: [{ machine: 'Leg press', weight: 85, reps: 12 }] }
    ], '', '30d'));
    assert.ok(hipSer.events.some(e => e.kind === 'pause' && e.shortTag.includes('12d')), 'Must detect 12d training pause');
    assert.ok(hipSer.events.some(e => e.kind === 'load_spike'), 'Must detect >=30% tonnage spike');

    // Cardio: pause of 10d + pace shift (+0.8 km/h) + HRR60 vagal alert
    const cardioSer = cloneRealm(sb.buildCardioVo2EvolutionSeries(
      [
        { dateISO: '2026-11-01', speedTiro: 10.0, fcFinal: 170, dropBpm: 25, notes: '[GVO2:44.0]' },
        { dateISO: '2026-11-11', speedTiro: 10.8, fcFinal: 172, dropBpm: 24, notes: '[GVO2:44.4]' },
        { dateISO: '2026-11-15', speedTiro: 10.8, fcFinal: 174, dropBpm: 11, notes: '[GVO2:44.5]' }
      ],
      [],
      '30d',
      { birthYear: 1986, sex: 'M', restingHr: 51, maxHr: 192 }
    ));
    assert.ok(cardioSer.events.some(e => e.kind === 'pause'), 'Must detect 10d cardio pause');
    assert.ok(cardioSer.events.some(e => e.kind === 'vagal'), 'Must detect HRR60 vagal alert');

    // Pace shift when no higher-priority pause/vagal sits on the exact same point
    const paceSer = cloneRealm(sb.buildCardioVo2EvolutionSeries(
      [
        { dateISO: '2026-11-01', speedTiro: 10.0, fcFinal: 170, dropBpm: 25, notes: '[GVO2:44.0]' },
        { dateISO: '2026-11-05', speedTiro: 10.8, fcFinal: 171, dropBpm: 24, notes: '[GVO2:44.5]' }
      ],
      [],
      '30d',
      { birthYear: 1986, sex: 'M', restingHr: 51, maxHr: 192 }
    ));
    assert.ok(paceSer.events.some(e => e.kind === 'pace' && e.tone === 'emerald'), 'Must detect +0.8 km/h pace shift');

    const svgWithEvents = sb.buildSingleLineEvolutionSVG(cardioSer.points, { chartId: 'cardio', events: cardioSer.events });
    assert.ok(svgWithEvents.includes('data-evo-event="pause"'), 'SVG must render pause event marker');
    assert.ok(svgWithEvents.includes('data-evo-event="vagal"'), 'SVG must render vagal event marker');
    const stripHtml = sb.renderEvolutionEventsStripHTML(cardioSer.events);
    assert.ok(stripHtml.includes('data-evo-events-bar="true"'), 'Events strip must render when events exist');
  });

  test('EVO.8: Humanized Longevity 40+ summary and card renderer provide plain-language traffic-light pills while preserving policy copy', () => {
    const { sb } = loadEvolutionSandbox();
    const strongBm = {
      age: 40, bwKg: 82.0,
      strength: { machinePeakIndexPct: 98, machineCount: 6, freeTrackedCount: 1, topMachine: { name: 'Leg press', peak1RM: 112 }, compoundList: [{ key: 'squat', ratioBW: 1.5, targetRatio: 1.5, met: true }, { key: 'pullup', bestReps: 10, targetReps: 10, met: true }] },
      cardio: { vo2Max: 48.0, vo2Source: 'garmin', friend: { available: true, percentile: 82 }, z2Compliance: { realZ2Pct: 85 }, lastHrr60: 27 },
      body: { ffmi: 21.0, visceral: 6, ffmiClass: { tier: 'strong', tone: 'emerald', shortLabel: 'Atleta', targetAthlete: 20 } },
      foundation: { status: 'complete', missingPillars: [], calvesPerWeek: 4, corePerWeek: 4, hipPerWeek: 4 }
    };
    const strongSum = cloneRealm(sb.buildHumanLongevitySummary(strongBm));
    assert.equal(strongSum.overall.tone, 'emerald');
    assert.equal(strongSum.pillars.strength.badge, 'No auge');
    assert.equal(strongSum.pillars.cardio.badge, 'Excelente');
    assert.equal(strongSum.pillars.body.badge, 'Forte');
    assert.equal(strongSum.pillars.foundation.badge, 'Completa');

    const container = { innerHTML: '' };
    sb.renderDashboardLongevityHumanCard(container, strongBm);
    assert.ok(container.innerHTML.includes('Benchmarks de Longevidade 40+'));
    assert.ok(container.innerHTML.includes('pico pessoal'));
    assert.ok(container.innerHTML.includes('data-longevity-overall'));
    assert.ok(container.innerHTML.includes('data-longevity-pill="body"'));

    const warnBm = {
      ...strongBm,
      body: { ffmi: 17.2, visceral: 12, ffmiClass: { tier: 'low', tone: 'amber', shortLabel: 'Abaixo', targetAthlete: 20 } },
      foundation: { status: 'missing', missingPillars: ['Core', 'Panturrilha'], calvesPerWeek: 0, corePerWeek: 0, hipPerWeek: 2 }
    };
    const warnSum = cloneRealm(sb.buildHumanLongevitySummary(warnBm));
    assert.equal(warnSum.overall.tone, 'amber');
    assert.equal(warnSum.pillars.body.tone, 'amber');
    assert.equal(warnSum.pillars.foundation.tone, 'amber');
  });

  test('EVO.9: Dashboard lens setters trigger persistence sync and backup validator round-trips lens settings safely', () => {
    const { sb } = loadEvolutionSandbox();
    let syncCalls = 0;
    sb.syncState = () => { syncCalls++; };
    sb.setDashboardHipLens('tech');
    sb.setDashboardCardioLens('z2');
    sb.setDashboardBioLens('kg');
    assert.equal(syncCalls, 3, 'Switching all 3 Dashboard lenses must persist via syncState');
    assert.equal(sb.appState.dashboardHipLens, 'tech');
    assert.equal(sb.appState.dashboardCardioLens, 'z2');
    assert.equal(sb.appState.dashboardBioLens, 'kg');

    // shouldSync=false must not re-trigger syncState
    sb.setDashboardHipLens('evo', false);
    assert.equal(syncCalls, 3, 'shouldSync=false must skip syncState');

    const persSrc = readSrc('src/core/persistence.js');
    const bootSrc = readSrc('src/core/bootstrap.js');
    assert.ok(persSrc.includes('dashboardHipLens:') && persSrc.includes('dashboardCardioLens:') && persSrc.includes('dashboardBioLens:'), 'persistence.js must persist all 3 lenses');
    assert.ok(bootSrc.includes('snap.dashboardHipLens') && bootSrc.includes('snap.dashboardCardioLens') && bootSrc.includes('snap.dashboardBioLens'), 'bootstrap.js must restore all 3 lenses from snapshot');
  });

  test('EVO.10: Bio evolution detects hydration spikes, visceral threshold crossings, and pauses with SVG markers', () => {
    const { sb, domMap } = loadEvolutionSandbox();
    const bioRows = [
      { date: '2026-10-01', weight: 80.0, muscle: 42.0, fat: 18.0, visceral: 9 },
      { date: '2026-10-02', weight: 81.6, muscle: 41.8, fat: 18.2, visceral: 9 },
      { date: '2026-10-08', weight: 80.4, muscle: 42.1, fat: 17.9, visceral: 10 },
      { date: '2026-10-25', weight: 79.8, muscle: 42.4, fat: 17.4, visceral: 10 },
      { date: '2026-10-30', weight: 79.4, muscle: 42.7, fat: 17.0, visceral: 9 }
    ];
    const ser = cloneRealm(sb.buildBodyRecompEvolutionSeries(bioRows, '30d'));
    assert.ok(Array.isArray(ser.events) && ser.events.length >= 4, 'Must detect hydration, visceral crossings, and pause events');
    assert.ok(ser.events.some(e => e.kind === 'hydration' && e.tone === 'amber'), 'Must detect rapid +1.6 kg hydration jump in <=2d');
    assert.ok(ser.events.some(e => e.kind === 'visceral_up' && e.tone === 'amber'), 'Must detect visceral crossing >= 10');
    assert.ok(ser.events.some(e => e.kind === 'pause' && e.tone === 'amber'), 'Must detect >= 15d weighing pause');
    assert.ok(ser.events.some(e => e.kind === 'visceral_down' && e.tone === 'emerald'), 'Must detect visceral return < 10');

    const svg = sb.buildDualTrendLinesSVG(ser.points, { chartId: 'bio', events: ser.events });
    assert.ok(svg.includes('data-evo-event="hydration"'), 'Bio SVG must render hydration event marker');
    assert.ok(svg.includes('data-evo-event="visceral_up"'), 'Bio SVG must render visceral_up event marker');
    assert.ok(svg.includes('data-evo-event="visceral_down"'), 'Bio SVG must render visceral_down event marker');
    assert.ok(svg.includes('data-evo-event="pause"'), 'Bio SVG must render pause event marker');

    sb.dashboardData.bioHistory = bioRows;
    sb.renderDashboardBioEvolutionLens('30d', bioRows, sb.getUserProfile(), () => {});
    assert.ok(domMap.dashBioVerdictArea.innerHTML.includes('data-evo-events-bar="true"'), 'Bio verdict area must display events strip');
    assert.ok(domMap.dashChartBio.innerHTML.includes('data-evo-event="hydration"'), 'Bio chart must include event markers');
  });

  test('EVO.11: Cloud preferences sync and GAS sanitizeUserPrefs_ round-trip Dashboard lenses safely', () => {
    const { sb } = loadEvolutionSandbox();
    const store = {};
    sb.safeGetStorage = (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null);
    sb.safeSetStorage = (k, v) => { store[k] = String(v); };
    sb.USER_PROFILE_STORAGE_KEY = 'pl40_prof';
    sb.MACHINE_AXIS_STORAGE_KEY = 'pl40_axis';
    sb.MACHINE_TYPE_STORAGE_KEY = 'pl40_type';
    sb.DEFAULT_USER_PROFILE = { heightCm: 177, birthYear: 1986, restingHr: 51, maxHr: 192, sex: 'M' };
    sb.sanitizeMachineAxisOverrides = (x) => x || {};
    sb.sanitizeMachineTypeOverrides = (x) => x || {};
    sb.MACHINE_CATALOG = ['Leg press'];
    sb.syncState = () => {};
    vm.runInContext(readSrc('src/core/sync-config.js'), sb);

    let cloudCalls = 0;
    sb.syncPreferencesToCloud = () => { cloudCalls++; };
    sb.setDashboardHipLens('tech');
    sb.setDashboardCardioLens('4x4');
    sb.setDashboardBioLens('pct');
    assert.equal(cloudCalls, 3, 'Manual lens switches must schedule cloud prefs sync');
    sb.setDashboardBioLens('evo', false);
    assert.equal(cloudCalls, 3, 'shouldSync=false must not schedule cloud prefs sync');

    sb.appState.dashboardHipLens = 'tech';
    sb.appState.dashboardCardioLens = 'z2';
    sb.appState.dashboardBioLens = 'kg';
    const payload = cloneRealm(sb.buildCloudPrefsPayload(2000));
    assert.equal(payload.dashboardHipLens, 'tech');
    assert.equal(payload.dashboardCardioLens, 'z2');
    assert.equal(payload.dashboardBioLens, 'kg');

    // Reset local state and apply newer cloud prefs
    sb.appState.dashboardHipLens = 'evo';
    sb.appState.dashboardCardioLens = 'vo2';
    sb.appState.dashboardBioLens = 'evo';
    const applied = sb.applyCloudPreferencesIfNewer({ ...payload, updatedAt: 5000 });
    assert.equal(applied, true, 'Newer cloud preferences must apply');
    assert.equal(sb.appState.dashboardHipLens, 'tech');
    assert.equal(sb.appState.dashboardCardioLens, 'z2');
    assert.equal(sb.appState.dashboardBioLens, 'kg');

    // GAS sanitizeUserPrefs_ must preserve valid lenses and drop invalid values
    const gasSb = vm.createContext({ Date, Math, Number, String, Array, Object, isFinite, parseInt, parseFloat, isNaN });
    vm.runInContext(readSrc('gas-src/01-schema-config.gs'), gasSb);
    const cleanValid = cloneRealm(gasSb.sanitizeUserPrefs_({
      updatedAt: 5000,
      dashboardHipLens: 'tech',
      dashboardCardioLens: 'z2',
      dashboardBioLens: 'pct'
    }));
    assert.equal(cleanValid.dashboardHipLens, 'tech');
    assert.equal(cleanValid.dashboardCardioLens, 'z2');
    assert.equal(cleanValid.dashboardBioLens, 'pct');

    const cleanInvalid = cloneRealm(gasSb.sanitizeUserPrefs_({
      updatedAt: 5000,
      dashboardHipLens: 'bogus',
      dashboardCardioLens: 'invalid',
      dashboardBioLens: 'nope'
    }));
    assert.equal(cleanInvalid.dashboardHipLens, undefined);
    assert.equal(cleanInvalid.dashboardCardioLens, undefined);
    assert.equal(cleanInvalid.dashboardBioLens, undefined);
  });

  test('EVO.12: Whole-bundle function mangler preserves public API/properties, dist headroom <= 570 KB, and MAPA lists evolution modules', () => {
    const sampleBundle = [
      'function internalHelperOne(x) { return x * 2; }',
      'function publicApiEntry(v) { const obj = { internalHelperOne: 9 }; return internalHelperOne(v) + obj.internalHelperOne; }',
      'function runBundle() { return publicApiEntry(5); }'
    ].join('\n');
    const res = mangleBundleInternalFunctions(sampleBundle, ['publicApiEntry', 'runBundle']);
    assert.equal(res.renamedCount, 1, 'Only internal non-reserved helper should be renamed');
    assert.ok(res.code.includes('function publicApiEntry('), 'Reserved public symbol must stay untouched');
    assert.ok(res.code.includes('obj.internalHelperOne'), 'Property access with same name must stay untouched');
    assert.ok(res.code.includes('{internalHelperOne:9}'), 'Object key with same name must stay untouched');
    const out = new Function(`${res.code}\nreturn runBundle();`)();
    assert.equal(out, 19, 'Mangled bundle must execute identically to source');

    const distBytes = fs.statSync(path.join(ROOT, 'dist', 'index.html')).size;
    assert.ok(distBytes <= 570 * 1024, `dist/index.html must stay <= 570 KB with v2.6 headroom (got ${(distBytes / 1024).toFixed(1)} KB)`);

    const mapa = readSrc('docs/MAPA.md');
    assert.ok(mapa.includes('src/charts/evolution-engine.js'), 'docs/MAPA.md must index src/charts/evolution-engine.js');
    assert.ok(mapa.includes('src/charts/evolution-svg.js'), 'docs/MAPA.md must index src/charts/evolution-svg.js');
  });

  test('EVO.13: Regression guards for Evolution SVG scrubber hooks, monthly cardio events, 12m cardio verdict fallback, and bodyweight strength', () => {
    const { sb } = loadEvolutionSandbox();

    // 1. Evolution SVGs must emit .chart-scrubber-line and .chart-active-dot with data-ratio-y (no dead data-chart-crosshair)
    const singleSvg = sb.buildSingleLineEvolutionSVG([
      { label: '01/11', rawValue: 100, ewmaValue: 100, isPR: false, isEstimated: false },
      { label: '08/11', rawValue: 105, ewmaValue: 103.2, isPR: true, isEstimated: false }
    ], { chartId: 'hip', lineColor: '#FF5C85' });
    assert.ok(singleSvg.includes('class="chart-scrubber-line" data-idx="0"'), 'Single-line Evolution SVG must emit .chart-scrubber-line');
    assert.ok(singleSvg.includes('class="chart-active-dot" data-idx="1" data-ratio-y="'), 'Single-line Evolution SVG must emit .chart-active-dot with data-ratio-y');
    assert.ok(!singleSvg.includes('data-chart-crosshair'), 'Dead data-chart-crosshair line must not remain');

    const dualSvg = sb.buildDualTrendLinesSVG([
      { label: '01/11', ewmaMuscleKg: 35.2, ewmaFatKg: 14.8, muscleKg: 35.2, fatKg: 14.8 },
      { label: '08/11', ewmaMuscleKg: 35.6, ewmaFatKg: 14.3, muscleKg: 35.6, fatKg: 14.3 }
    ], { chartId: 'bio' });
    assert.ok(dualSvg.includes('class="chart-scrubber-line" data-idx="1"'), 'Dual-line Evolution SVG must emit .chart-scrubber-line');
    assert.ok(dualSvg.includes('class="chart-active-dot" data-idx="1" data-ratio-y="'), 'Dual-line Evolution SVG must emit .chart-active-dot with data-ratio-y');
    assert.ok(!dualSvg.includes('data-chart-crosshair'), 'Dead data-chart-crosshair line must not remain in dual SVG');

    // 2. Monthly (12m) bucketed Cardio VO2 must preserve HIIT vagal/pace events >4 days earlier in the same month
    const hiit12m = [
      { dateISO: '2026-01-03', speedTiro: 11.0, fcFinal: 170, hrr60: 140, dropBpm: 30, notes: '[GVO2:48.0]' },
      { dateISO: '2026-02-02', speedTiro: 11.6, fcFinal: 172, hrr60: 161, dropBpm: 11, notes: '[GVO2:48.2]' },
      { dateISO: '2026-03-05', speedTiro: 11.6, fcFinal: 168, hrr60: 138, dropBpm: 30, notes: '[GVO2:49.0]' }
    ];
    const z212m = [
      { dateISO: '2026-01-25', avgHr: 138, speed: 9.0, notes: '[GVO2:48.1]' },
      { dateISO: '2026-02-26', avgHr: 138, speed: 9.1, notes: '[GVO2:48.5]' },
      { dateISO: '2026-03-27', avgHr: 137, speed: 9.2, notes: '[GVO2:49.4]' }
    ];
    const cardio12m = cloneRealm(sb.buildCardioVo2EvolutionSeries(hiit12m, z212m, '12m', { birthYear: 1986, sex: 'male', maxHr: 185, restingHr: 55 }));
    assert.equal(cardio12m.points.length, 3, '3 monthly buckets expected in 12m view');
    assert.ok(cardio12m.events.some(e => e.kind === 'vagal' && e.index === 1), 'Vagal event on Feb 02 must match Feb bucket even when latest record is Feb 26');

    // 3. Cardio 12m fallback in renderDashboardCardioEvolutionLens & ExecutiveStrip must pass historical HIIT/Z2 to computeCardioVerdict
    sb.dashboardData.hiitSessions = hiit12m;
    sb.dashboardData.z2Sessions = z212m;
    const texts = {};
    const setTxt = (id, txt) => { texts[id] = txt; };
    sb.renderDashboardCardioEvolutionLens('30d', [], [], { z2Min: 134, z2Max: 147 }, setTxt);
    assert.ok(String(texts.dashCardioSubVal || '').includes('3x 4x4 / 3x Z2'), 'Fallback Cardio lens must reflect historical session counts instead of 0x');
    const verdictHtml = sb.document.getElementById('dashCardioVerdictArea').innerHTML;
    assert.ok(!verdictHtml.includes('Sem 4x4'), 'Fallback Cardio verdict must use historical HIIT sessions rather than empty 30d window');

    // 4. Strength Evolution must include bodyweight exercises logged with weight === 0 via estimateExercise1RM + Bio EWMA
    sb.dashboardData.bioHistory = [{ date: '2026-10-01', weight: 80, muscle: 42, fat: 18 }];
    const bwSessions = [
      { dateISO: '2026-10-01', sets: [{ machine: 'Barra fixa', weight: 0, reps: 8, rir: 1 }] },
      { dateISO: '2026-10-08', sets: [{ machine: 'Barra fixa', weight: 0, reps: 10, rir: 1 }] },
      { dateISO: '2026-10-15', sets: [{ machine: 'Barra fixa', weight: 0, reps: 12, rir: 1 }] }
    ];
    const bwGeneral = cloneRealm(sb.buildStrengthEvolutionSeries(bwSessions, '', '30d'));
    assert.equal(bwGeneral.points.length, 3, 'General strength evolution must include bodyweight sessions with weight=0');
    assert.ok(bwGeneral.latestValue > 100, 'Increasing bodyweight reps must raise Relative Strength Index above 100');
    const bwMachine = cloneRealm(sb.buildStrengthEvolutionSeries(bwSessions, 'Barra fixa', '30d'));
    assert.equal(bwMachine.points.length, 3, 'Per-machine strength evolution must include Barra fixa with weight=0');
    assert.ok(bwMachine.totalPRs >= 2, 'Increasing bodyweight reps from 8 -> 10 -> 12 must record PRs');

    // 5. setDashboardMachineFilter must reference real DOM IDs (dashChartHipertrofia / view-dashboard)
    const dashSrc = readSrc('src/charts/dashboard.js');
    assert.ok(!dashSrc.includes('dashChartHip\'') && !dashSrc.includes('tab-dashboard'), 'dashboard.js must not reference nonexistent dashChartHip or tab-dashboard IDs');
  });
}
