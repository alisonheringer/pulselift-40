import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, walkFiles, readSrc } from './_helpers.mjs';

function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseRootTokens(cssText) {
  const m = cssText.match(/:root\s*\{([\s\S]*?)\}/);
  assert.ok(m, 'Missing :root block in src/styles/theme.css');
  const tokens = {};
  for (const match of m[1].matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\s*;/g)) {
    tokens[match[1]] = match[2];
  }
  return tokens;
}

export function register(test) {
  // 7.5 WCAG AA Contrast Verification on theme.css tokens & micro-typography floor
  test('Onda 7 (7.5): WCAG AA contrast on theme.css tokens, zero zinc-500, zero <11px text', () => {
    const css = readSrc('src/styles/theme.css');
    const tokens = parseRootTokens(css);

    /** @type {Array<[string, string, number]>} */
    const requiredPairs = [
      ['--fg-primary', '--bg-oled', 4.5],
      ['--fg-primary', '--bg-card', 4.5],
      ['--fg-primary', '--bg-input', 4.5],
      ['--fg-muted', '--bg-oled', 4.5],
      ['--fg-muted', '--bg-card', 4.5],
      ['--fg-muted', '--bg-input', 4.5],
      ['--accent-move-text', '--bg-oled', 4.5],
      ['--accent-move-text', '--bg-card', 4.5],
      ['--accent-move-text', '--bg-input', 4.5],
      ['--accent-exercise', '--bg-oled', 4.5],
      ['--accent-stand', '--bg-card', 4.5],
      ['--accent-emerald', '--bg-card', 4.5],
      ['--accent-amber', '--bg-card', 4.5]
    ];

    for (const [fgKey, bgKey, minRatio] of requiredPairs) {
      assert.ok(tokens[fgKey], `Missing CSS token ${fgKey}`);
      assert.ok(tokens[bgKey], `Missing CSS token ${bgKey}`);
      const ratio = contrastRatio(tokens[fgKey], tokens[bgKey]);
      assert.ok(
        ratio >= minRatio,
        `WCAG AA contrast fail for ${fgKey} (${tokens[fgKey]}) on ${bgKey} (${tokens[bgKey]}): ${ratio.toFixed(2)}:1 < ${minRatio}:1`
      );
    }

    // Filled action button pairs
    const whiteOnMoveFill = contrastRatio('#FFFFFF', tokens['--accent-move-fill']);
    assert.ok(whiteOnMoveFill >= 4.5, `White on --accent-move-fill (${tokens['--accent-move-fill']}) must be >= 4.5:1, got ${whiteOnMoveFill.toFixed(2)}:1`);

    const blackButtonTokens = ['--accent-emerald', '--accent-amber', '--accent-exercise', '--accent-stand', '--accent-blue'];
    for (const bgKey of blackButtonTokens) {
      const ratio = contrastRatio('#000000', tokens[bgKey]);
      assert.ok(ratio >= 4.5, `Black on ${bgKey} (${tokens[bgKey]}) must be >= 4.5:1, got ${ratio.toFixed(2)}:1`);
    }

    // Static scan across src/ for low-contrast zinc-500, white-on-raw-ringMove, off-palette hues, and sub-11px labels
    const srcFiles = walkFiles(path.join(ROOT, 'src')).filter(f => /\.(html|js|css)$/.test(f));
    const offPaletteHueRe = /\b(?:bg|text|border)-(?:red|pink|emerald|cyan|teal|purple|amber|blue)-(?:400|500|600|700)\b/;
    for (const f of srcFiles) {
      const content = fs.readFileSync(f, 'utf8');
      const rel = path.relative(ROOT, f);
      assert.ok(!content.includes('text-zinc-500'), `Low-contrast text-zinc-500 found in ${rel}`);
      assert.ok(!/bg-ringMove\s+text-white/.test(content), `Low-contrast bg-ringMove text-white found in ${rel}`);
      assert.ok(!/text-\[(?:8|9|10)px\]/.test(content), `Sub-11px typography found in ${rel}`);
      assert.ok(!offPaletteHueRe.test(content), `Off-palette raw Tailwind hue found in ${rel}; use semantic OLED tokens`);
    }

    // Impeccable visual regression guards (legacy copy, version drift, nested catalog scroll, 44px form floor)
    const shellCheck = readSrc('src/ui/shell.html');
    const bentoCheck = readSrc('src/charts/bento.js');
    assert.ok(!shellCheck.includes('(P\u00e1gina1)') && !shellCheck.includes('Pagina1'), 'Legacy sheet name (Pagina1) must not appear in UI');
    assert.ok(!bentoCheck.includes('Score Motor 2.1'), 'Stale Score Motor 2.1 label must not appear in bento.js');
    assert.ok(!/id="catalogListContainer"[^>]*max-h-\[55vh\]/.test(shellCheck), 'Catalog list must not be trapped in a nested 55vh scroll box');
    assert.ok(/select\s*\{[\s\S]*?min-height:\s*44px/.test(css), 'Form inputs and selects must enforce 44px minimum height in theme.css');
  });

  // 7.1, 7.3, 7.4, 7.6 Structural DOM & CSS checks
  test('Onda 7 (7.1/7.3/7.4/7.6): 44px floor, safe-area insets, native <dialog>, semantic ARIA & SVG role=img', () => {
    const css = readSrc('src/styles/theme.css');
    assert.ok(/min-width:\s*44px/.test(css) && /min-height:\s*44px/.test(css), 'Missing 44px minimum button target floor in theme.css');
    assert.ok(css.includes('env(safe-area-inset-top'), 'Header must respect env(safe-area-inset-top)');
    assert.ok(css.includes('env(safe-area-inset-bottom'), 'Footer/toast must respect env(safe-area-inset-bottom)');
    assert.ok(css.includes('.toast-safe'), 'Toast must define .toast-safe safe-area offset');
    assert.ok(css.includes('dialog.dialog-modal[open]'), 'Native modal dialogs must scope display to [open]');

    const shell = `${readSrc('src/ui/shell.html')}\n${readSrc('src/ui/modals.html')}`;
    assert.ok(shell.includes('<dialog id="sheetsConfigModal" closedby="any" aria-labelledby="sheetsConfigModalTitle"'), 'sheetsConfigModal must be native <dialog>');
    assert.ok(shell.includes('<dialog id="sessionProtectModal" closedby="any" aria-labelledby="protectModalTitle"'), 'sessionProtectModal must be native <dialog>');
    assert.ok(shell.includes('<dialog id="readinessBottomSheet" closedby="any" aria-labelledby="readinessSheetTitle"'), 'readinessBottomSheet must be native <dialog>');
    assert.ok(!shell.includes('role="dialog"'), 'Native <dialog> must not carry redundant role="dialog"');
    assert.ok(!shell.includes('aria-modal="true"'), 'Native <dialog> must not carry redundant aria-modal="true"');

    // 7.6 Semantic tabs & live regions
    assert.ok(shell.includes('aria-current="page"'), 'Active nav tab must carry aria-current="page"');
    assert.ok((shell.match(/role="tablist"/g) || []).length >= 6, 'Segmented controls must declare role="tablist"');
    assert.ok((shell.match(/role="tab"/g) || []).length >= 12, 'Segmented control buttons must declare role="tab"');
    assert.ok(shell.includes('id="dashHipLiveReadout" aria-live="polite"'), 'Hipertrofia live readout needs aria-live="polite"');
    assert.ok(shell.includes('id="dashCardioLiveReadout" aria-live="polite"'), 'Cardio live readout needs aria-live="polite"');
    assert.ok(shell.includes('id="dashBioLiveReadout" aria-live="polite"'), 'Bio live readout needs aria-live="polite"');
    assert.ok(shell.includes('id="activityRingsSvg"') && shell.includes('role="img"'), 'Activity rings SVG must carry role="img" and aria-label');

    // Verify all chart generators emit role="img" and descriptive aria-label
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const bentoSrc = readSrc('src/charts/bento.js');
    const svgSrc = readSrc('src/charts/svg-engine.js');
    const sb = { window: { innerWidth: 390 }, document: { getElementById: () => null }, console };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${persistSrc}\n${bentoSrc}\n${svgSrc}`, sb);

    const dualSvg = sb.buildDualComboChartSVG(
      [{ label: '10/11', tonnage: 6500, peak1RM: 112 }, { label: '11/11', tonnage: 6980, peak1RM: 114 }],
      'tonnage', 'peak1RM', '#FA114F', '#00F5EA', 'Vazio', ' kg', { chartId: 'hip', viewportWidth: 390 }
    );
    const z2Svg = sb.buildZone2LensChartSVG(
      [{ label: '10/11', ef: 10.2, fc: 138, speed: 10.2 }],
      { z2Min: 134, z2Max: 147 }, 'Vazio', { chartId: 'cardio-z2', viewportWidth: 390 }
    );
    const bioPctSvg = sb.buildBioColumnsAndWeightLineSVG(
      [{ label: '10/11', muscle: 30, fat: 32, weight: 77.4 }],
      'Vazio', { chartId: 'bio', viewportWidth: 390 }
    );
    const bioKgSvg = sb.buildBioKgEwmaChartSVG(
      [{ label: '10/11', muscleKg: 23.2, fatKg: 24.7, ewmaMuscleKg: 23.1 }],
      'Vazio', { chartId: 'bio-kg', viewportWidth: 390 }
    );
    const scoreHtml = sb.buildReadinessRingWidgetHTML({ score: 82, confidence: 80, tier: 'verde', label: 'Pronto', systems: [] });
    const radarHtml = sb.buildBiomechanicalRadarSVG(sb.computeBiomechanicalRadarData([]));

    for (const [name, markup] of [
      ['dual', dualSvg],
      ['z2', z2Svg],
      ['bioPct', bioPctSvg],
      ['bioKg', bioKgSvg],
      ['score', scoreHtml],
      ['radar', radarHtml]
    ]) {
      assert.ok(/<svg[^>]*role="img"[^>]*aria-label="[^"]{10,}"/.test(markup), `Chart ${name} SVG must expose role="img" + descriptive aria-label`);
    }
  });

  // 7.2 Soft-delete with 6s Desfazer toast before cloud sync
  test('Onda 7 (7.2): soft delete offers 6s Desfazer toast and defers cloud sync until window expires', () => {
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const persistSrc = readSrc('src/core/persistence.js');
    const catalogSrc = readSrc('src/ui/catalog.js');
    const hypSrc = readSrc('src/ui/hypertrophy.js');

    /** @type {any} */
    let lastToast = null;
    let cloudSyncCalls = 0;
    const sb = {
      console,
      setTimeout,
      clearTimeout,
      window: { innerWidth: 390 },
      document: { getElementById: () => null },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      showToast: (msg, opts) => { lastToast = { msg, opts }; },
      syncPreferencesToCloud: () => { cloudSyncCalls += 1; },
      renderDashboard: () => {},
      safeCreateIcons: () => {}
    };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${persistSrc}\n${catalogSrc}\n${hypSrc}`, sb);

    // Test 1: removeExerciseFromSet -> undo restores exact row
    vm.runInNewContext(`
      appState.sets = [
        { serie: 1, biset: 1, machine: 'Arm curl', weight: 30, reps: 10, lastW: 30, lastR: 9, completed: false },
        { serie: 2, biset: 1, machine: 'Leg press', weight: 85, reps: 12, lastW: 85, lastR: 11, completed: false }
      ];
    `, sb);
    sb.removeExerciseFromSet(0);
    assert.equal(vm.runInNewContext('appState.sets.length', sb), 1);
    assert.equal(lastToast.opts.actionLabel, 'Desfazer');
    assert.equal(lastToast.opts.durationMs, 6000);
    lastToast.opts.onAction();
    assert.equal(vm.runInNewContext('appState.sets.length', sb), 2);
    assert.equal(vm.runInNewContext('appState.sets[0].machine', sb), 'Arm curl');

    // Test 2: removeCatalogExercise -> soft delete defers cloud sync; undo restores; expire commits cloud sync
    const initialCatLen = vm.runInNewContext('MACHINE_CATALOG.length', sb);
    const removedName = vm.runInNewContext('MACHINE_CATALOG[0]', sb);
    cloudSyncCalls = 0;
    sb.removeCatalogExercise(0);
    assert.equal(vm.runInNewContext('MACHINE_CATALOG.length', sb), initialCatLen - 1);
    assert.equal(cloudSyncCalls, 0, 'Catalog soft delete must NOT sync to cloud before 6s undo window expires');
    assert.equal(lastToast.opts.actionLabel, 'Desfazer');
    assert.equal(lastToast.opts.durationMs, 6000);

    // Undo restores exact exercise
    lastToast.opts.onAction();
    assert.equal(vm.runInNewContext('MACHINE_CATALOG.length', sb), initialCatLen);
    assert.equal(vm.runInNewContext('MACHINE_CATALOG[0]', sb), removedName);

    // Deleting again and letting window expire fires cloud sync
    cloudSyncCalls = 0;
    sb.removeCatalogExercise(0);
    assert.equal(cloudSyncCalls, 0);
    lastToast.opts.onExpire();
    assert.equal(cloudSyncCalls, 1, 'Cloud sync must fire once 6s undo window expires');
  });
}
