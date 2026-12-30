import assert from 'node:assert/strict';
import vm from 'node:vm';
import { cloneRealm, readSrc } from './_helpers.mjs';

export function register(test) {
  // 11A.1 Modularization headroom and @ts-check contract
  test('Wave 11A (11A.1): physiology/dashboard modularization keeps <900 lines per module with @ts-check in core/', () => {
    const modules = [
      'src/core/physiology.js',
      'src/core/physiology-load.js',
      'src/charts/dashboard.js',
      'src/charts/dashboard-cards.js'
    ];
    for (const rel of modules) {
      const src = readSrc(rel);
      const lines = src.split('\n').length;
      assert.ok(lines > 200 && lines < 900, `${rel} must sit between 200 and 900 lines, got ${lines}`);
    }
    assert.ok(readSrc('src/core/physiology.js').startsWith('// @ts-check'), 'physiology.js must keep // @ts-check');
    assert.ok(readSrc('src/core/physiology-load.js').startsWith('// @ts-check'), 'physiology-load.js must start with // @ts-check');
  });

  // 11A.2 SVG Y-axis scales, <title>, and non-color cues across all 4 chart builders
  test('Wave 11A (11A.2): all 4 SVG charts emit Y-axis min/max scales, <title>, and non-color patterns/shapes', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const svgSrc = readSrc('src/charts/svg-engine.js');
    const sb = { window: { innerWidth: 390 }, console };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${svgSrc}\nthis.__getChartState = () => DASHBOARD_CHART_STATE;`, sb);

    // Dual combo with PR diamond marker
    const dualSvg = sb.buildDualComboChartSVG(
      [
        { label: '01/12', weight: 80, peak1RM: 106.7, isPR: false },
        { label: '08/12', weight: 85, peak1RM: 113.3, isPR: true }
      ],
      'weight', 'peak1RM', '#FA114F', '#00F5EA', 'Vazio', 'kg',
      { chartId: 'hip', viewportWidth: 390 }
    );
    assert.ok(dualSvg.includes('data-axis="y"'), 'Dual combo chart must include Y-axis scale group');
    assert.ok(dualSvg.includes('<title>'), 'Dual combo chart must include SVG <title>');
    assert.ok(dualSvg.includes('data-pr-marker="diamond"'), 'Dual combo chart must mark PR with diamond polygon');
    assert.ok(dualSvg.includes('data-ratio-y="'), 'Dual combo active dots must expose data-ratio-y');

    // Zone 2 with Karvonen label and above/below/in-zone patterns
    const z2Svg = sb.buildZone2LensChartSVG(
      [
        { label: '01/12', fc: 130, ef: 9.8 },
        { label: '05/12', fc: 140, ef: 10.4 },
        { label: '10/12', fc: 154, ef: 10.1 }
      ],
      { z2Min: 134, z2Max: 147 },
      'Vazio',
      { chartId: 'cardio-z2', viewportWidth: 390 }
    );
    assert.ok(z2Svg.includes('data-axis="y"'), 'Zone 2 chart must include Y-axis scale group');
    assert.ok(z2Svg.includes('Z2 134-147'), 'Zone 2 chart must label Karvonen band');
    assert.ok(z2Svg.includes('pl40HatchZ2High'), 'Zone 2 chart must define diagonal hatch pattern for above-zone bars');
    assert.ok(z2Svg.includes('data-zone-state="above"') && z2Svg.includes('data-zone-state="below"') && z2Svg.includes('data-zone-state="in"'),
      'Zone 2 bars must expose in/above/below zone states');

    // Bio % and Bio kg charts with Fat diagonal hatch and Y-axis scales
    const bioPctSvg = sb.buildBioColumnsAndWeightLineSVG(
      [
        { label: '01/12', muscle: 29.0, fat: 33.8, weight: 77.4 },
        { label: '10/12', muscle: 29.3, fat: 33.2, weight: 77.0 }
      ],
      'Vazio',
      { chartId: 'bio', viewportWidth: 390 }
    );
    assert.ok(bioPctSvg.includes('data-axis="y"'), 'Bio % chart must include Y-axis scale group');
    assert.ok(bioPctSvg.includes('url(#pl40HatchFatPct)'), 'Bio % fat bars must use diagonal hatch pattern');
    assert.ok(bioPctSvg.includes('data-series="muscle"') && bioPctSvg.includes('data-series="fat"'), 'Bio % bars must tag series');

    const bioKgSvg = sb.buildBioKgEwmaChartSVG(
      [
        { label: '01/12', muscleKg: 22.4, fatKg: 26.1, ewmaMuscleKg: 22.4 },
        { label: '10/12', muscleKg: 22.6, fatKg: 25.5, ewmaMuscleKg: 22.5 }
      ],
      'Vazio',
      { chartId: 'bio-kg', viewportWidth: 390 }
    );
    assert.ok(bioKgSvg.includes('data-axis="y"'), 'Bio kg chart must include Y-axis scale group');
    assert.ok(bioKgSvg.includes('url(#pl40HatchFatKg)'), 'Bio kg fat bars must use diagonal hatch pattern');
  });

  // 11A.3 Safe tooltip placement prevents top-label collision
  test('Wave 11A (11A.3): computeSafeTooltipPlacement and showChartTooltip flip away from top points', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const svgSrc = readSrc('src/charts/svg-engine.js');
    const sb = {
      window: { innerWidth: 390 },
      document: { getElementById: () => null },
      console
    };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${svgSrc}\nthis.__getChartState = () => DASHBOARD_CHART_STATE;`, sb);

    const upperPt = cloneRealm(sb.computeSafeTooltipPlacement(360, 176, 150, 68, 0.2, 0.16));
    assert.equal(upperPt.placement, 'bottom', 'Point near top of chart must place tooltip at bottom');
    assert.ok(upperPt.left >= 70, 'Point on left side must place tooltip to the right');

    const lowerPt = cloneRealm(sb.computeSafeTooltipPlacement(360, 176, 150, 68, 0.85, 0.78));
    assert.equal(lowerPt.placement, 'top', 'Point near bottom of chart may place tooltip at top');
    assert.ok(lowerPt.left < 200, 'Point on right side must place tooltip to the left');

    // End-to-end showChartTooltip DOM write check
    const attrs = {};
    const tooltipEl = {
      innerHTML: '',
      offsetWidth: 148,
      offsetHeight: 64,
      style: {},
      classList: { remove: () => {}, add: () => {} },
      setAttribute: (k, v) => { attrs[k] = v; }
    };
    const activeDot = {
      getAttribute: (k) => (k === 'data-ratio-y' ? '0.18' : '0'),
      setAttribute: () => {}
    };
    const container = {
      clientWidth: 360,
      clientHeight: 176,
      querySelector: (sel) => (sel === '[data-chart-tooltip]' ? tooltipEl : activeDot),
      querySelectorAll: () => []
    };
    sb.__getChartState().testChart = {
      container,
      entries: [{ title: '08/12', ratioX: 0.75, rows: [{ label: '1RM', value: '126 kg', color: '#00F5EA' }] }],
      pinnedIdx: null,
      activeIdx: null,
      readoutId: null
    };
    sb.showChartTooltip('testChart', 0, false);
    assert.equal(attrs['data-placement'], 'bottom');
    assert.equal(tooltipEl.style.bottom, '8px');
    assert.equal(tooltipEl.style.top, 'auto');
  });

  // 11A.4 Non-color cues in Heatmap, Biomechanical Radar, and Sync status dots
  test('Wave 11A (11A.4): Heatmap, Radar, and Sync status dots expose non-color visual cues', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const physioLoadSrc = readSrc('src/core/physiology-load.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const bentoSrc = readSrc('src/charts/bento.js');
    const syncCfgSrc = readSrc('src/core/sync-config.js');
    const persistSrc = readSrc('src/core/persistence.js');

    const dotAttrs = {};
    const dotEl = {
      className: '',
      setAttribute: (k, v) => { dotAttrs[k] = v; }
    };
    const store = {};
    const sb = {
      window: { innerWidth: 390, location: { protocol: 'file:' } },
      document: { getElementById: (id) => (id === 'sheetsStatusDot' ? dotEl : null) },
      navigator: { onLine: true },
      localStorage: {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); }
      },
      lastSyncErrorCode: '',
      console
    };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${physioLoadSrc}\n${utilsSrc}\n${persistSrc}\n${bentoSrc}\n${syncCfgSrc}\nthis.__getAppState = () => appState;`, sb);

    const hmData = {
      activeDays: 3,
      weeklyStreak: 1,
      days: Array.from({ length: 84 }, (_, i) => ({
        iso: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`,
        level: i % 4,
        summary: `Dia ${i}`
      }))
    };
    const hmHtml = sb.buildConsistencyHeatmapHTML(hmData);
    assert.ok(hmHtml.includes('data-level="1"') && hmHtml.includes('data-level="2"') && hmHtml.includes('data-level="3"'),
      'Heatmap must tag all intensity levels');
    assert.ok(hmHtml.includes('aria-hidden="true"') && hmHtml.includes('\u25c6'), 'Heatmap level 3 must include non-color diamond glyph');

    const radarData = sb.computeBiomechanicalRadarData([
      {
        dateISO: '2026-12-20',
        sets: [
          { machine: 'Chest press', weight: 55, reps: 10 },
          { machine: 'Chest press', weight: 55, reps: 10 },
          { machine: 'Leg press', weight: 85, reps: 10 }
        ]
      }
    ]);
    const radarHtml = sb.buildBiomechanicalRadarSVG(radarData);
    assert.ok(radarHtml.includes('data-radar-weak="true"'), 'Radar must mark weak axis with non-color diamond polygon');
    assert.ok(radarHtml.includes('<title>'), 'Radar SVG must include <title>');

    // Status dot shape changes between warn and ok
    sb.__getAppState().sheetsWebhookUrl = '';
    sb.updateSheetsConnectorIndicator();
    assert.ok(dotEl.className.includes('status-dot-warn'), 'Disconnected status dot must use warn diamond class');
    assert.equal(dotAttrs['data-status-state'], 'warn');

    sb.__getAppState().sheetsWebhookUrl = 'https://script.google.com/macros/s/test/exec';
    sb.updateSheetsConnectorIndicator();
    assert.ok(dotEl.className.includes('rounded-full') && !dotEl.className.includes('status-dot-warn'), 'Connected status dot must use circle class');
    assert.equal(dotAttrs['data-status-state'], 'ok');
  });

  // 11A.5 Targeted per-card rendering in Hypertrophy & Dashboard (Achado A7)
  test('Wave 11A (11A.5): single-card updates avoid full container rebuilds in hypertrophy and dashboard', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const physioLoadSrc = readSrc('src/core/physiology-load.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const hypSrc = readSrc('src/ui/hypertrophy.js');

    let fullContainerClears = 0;
    let cardReplacements = 0;
    const iconRoots = [];

    const makeEl = () => {
      const el = {
        className: '',
        innerHTML: '',
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k]; },
        replaceWith(next) {
          cardReplacements++;
          const idx = container.children.indexOf(this);
          if (idx >= 0) container.children[idx] = next;
        }
      };
      return el;
    };

    const container = {
      /** @type {any[]} */
      children: [],
      _innerHTML: '',
      set innerHTML(v) {
        this._innerHTML = v;
        if (v === '') {
          fullContainerClears++;
          this.children = [];
        }
      },
      get innerHTML() { return this._innerHTML; },
      appendChild(child) { this.children.push(child); },
      querySelector(sel) {
        const m = sel.match(/data-biset-card="(\d+)"/);
        if (!m) return null;
        return this.children.find(c => c.getAttribute('data-biset-card') === m[1]) || null;
      }
    };

    const sb = {
      window: { innerWidth: 390 },
      document: {
        getElementById: (id) => (id === 'bisetsContainer' ? container : null),
        createElement: () => makeEl()
      },
      navigator: { vibrate: () => {} },
      appState: {
        activePreset: 'suggested',
        collapsedBisets: {},
        sets: [
          { biset: 1, serie: 1, machine: 'Chest press', weight: 55, reps: 10, lastW: 55, lastR: 10, badge: '', completed: false },
          { biset: 2, serie: 2, machine: 'Leg press', weight: 85, reps: 10, lastW: 85, lastR: 10, badge: '', completed: false }
        ]
      },
      dashboardData: { hypertrophySessions: [] },
      safeCreateIcons: (root) => { iconRoots.push(root); },
      syncState: () => {},
      showToast: () => {},
      updateSummaryMetrics: () => {},
      console
    };

    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${physioLoadSrc}\n${utilsSrc}\n${hypSrc}`, sb);
    sb.safeCreateIcons = (root) => { iconRoots.push(root); };

    // Initial full render creates 2 cards
    sb.renderBisets();
    assert.equal(fullContainerClears, 1);
    assert.equal(container.children.length, 2);

    // Completing Set 1 must replace ONLY Set 1 card (zero full rebuilds)
    sb.toggleBisetCompleted(1);
    assert.equal(fullContainerClears, 1, 'toggleBisetCompleted must not clear #bisetsContainer');
    assert.equal(cardReplacements, 1, 'toggleBisetCompleted must replace only the toggled card');
    assert.equal(iconRoots[iconRoots.length - 1], container.children[0], 'safeCreateIcons must be scoped to replaced card');

    // Expanding Set 1 must replace ONLY Set 1 card
    sb.toggleBisetCollapse(1);
    assert.equal(fullContainerClears, 1, 'toggleBisetCollapse must not clear #bisetsContainer');
    assert.equal(cardReplacements, 2, 'toggleBisetCollapse must replace only the collapsed/expanded card');

    // Changing machine in Set 2 must replace ONLY Set 2 card
    sb.updateSetMachine(1, 'Leg extension');
    assert.equal(fullContainerClears, 1, 'updateSetMachine must not clear #bisetsContainer');
    assert.equal(cardReplacements, 3, 'updateSetMachine must replace only the edited card');
    assert.equal(iconRoots[iconRoots.length - 1], container.children[1], 'safeCreateIcons must be scoped to Set 2 card');

    // Dashboard lens switches must only invoke the targeted card renderer
    const dashSrc = readSrc('src/charts/dashboard.js');
    const calls = { full: 0, hip: 0, cardio: 0, bio: 0, icons: 0 };
    const dashSb = {
      window: { innerWidth: 1024 },
      document: { getElementById: () => null },
      appState: { dashboardPeriod: '30d', dashboardHipLens: 'evo', dashboardCardioLens: 'vo2', dashboardBioLens: 'evo', dashboardSelectedMachine: '' },
      dashboardData: { hypertrophySessions: [], hiitSessions: [], z2Sessions: [], bioHistory: [] },
      safeCreateIcons: () => { calls.icons++; },
      renderDashboardCardioCard: () => { calls.cardio++; },
      renderDashboardBioCard: () => { calls.bio++; },
      console
    };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${physioLoadSrc}\n${utilsSrc}\n${dashSrc}`, dashSb);
    dashSb.renderDashboard = () => { calls.full++; };
    dashSb.renderDashboardHypertrophyCard = () => { calls.hip++; };

    dashSb.setDashboardHipLens('tech');
    assert.equal(calls.hip, 1);
    assert.equal(calls.full, 0, 'setDashboardHipLens must not trigger full renderDashboard');
    assert.equal(calls.cardio, 0);

    dashSb.setDashboardCardioLens('z2');
    assert.equal(calls.cardio, 1);
    assert.equal(calls.full, 0, 'setDashboardCardioLens must not trigger full renderDashboard');
    assert.equal(calls.bio, 0);

    dashSb.setDashboardBioLens('kg');
    assert.equal(calls.bio, 1);
    assert.equal(calls.full, 0, 'setDashboardBioLens must not trigger full renderDashboard');

    dashSb.setDashboardMachineFilter('Leg press');
    assert.equal(calls.hip, 2);
    assert.equal(calls.full, 0, 'setDashboardMachineFilter must not trigger full renderDashboard');
  });
}
