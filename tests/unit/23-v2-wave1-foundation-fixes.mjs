import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { GAS_MODULES, GAS_SRC_DIR, MAX_LINES_PER_GAS_MODULE } from '../../scripts/build-gas.mjs';
import { applyUtilityAliases, compileUtilitiesCSS } from '../../scripts/css-compiler.mjs';
import { ROOT, cloneRealm, readSrc } from './_helpers.mjs';

export function register(test) {
  test('V2.1.1: gas-src splits Garmin sync into 06-garmin-sync.gs with wide headroom and preserves full userProfile prefs', () => {
    assert.deepEqual(GAS_MODULES, [
      '01-schema-config.gs',
      '02-storage-v3.gs',
      '03-sync-and-migration.gs',
      '04-handlers.gs',
      '05-dashboard-and-backup.gs',
      '06-garmin-sync.gs'
    ]);
    const lines05 = fs.readFileSync(path.join(GAS_SRC_DIR, '05-dashboard-and-backup.gs'), 'utf8').split('\n').length;
    const lines06 = fs.readFileSync(path.join(GAS_SRC_DIR, '06-garmin-sync.gs'), 'utf8').split('\n').length;
    assert.ok(lines05 <= 400, `05-dashboard-and-backup.gs should have wide headroom, got ${lines05}L`);
    assert.ok(lines06 <= MAX_LINES_PER_GAS_MODULE, `06-garmin-sync.gs exceeded limit: ${lines06}L`);

    const gasCode = readSrc('apps-script/Code.gs');
    const sb = {
      Logger: { log() {} },
      Utilities: { getUuid: () => 'uuid-test' },
      PropertiesService: { getScriptProperties: () => ({ getProperty: () => '' }) }
    };
    vm.runInNewContext(gasCode, sb);

    const prefs = cloneRealm(sb.sanitizeUserPrefs_({
      userProfile: {
        heightCm: 178,
        birthYear: 1984,
        restingHr: 50,
        maxHr: 190,
        sex: 'f',
        weeklyForcaTarget: 4,
        weeklyHiitTarget: 2,
        weeklyZ2MinTarget: 180
      }
    }));
    assert.equal(prefs.userProfile.sex, 'F');
    assert.equal(prefs.userProfile.weeklyForcaTarget, 4);
    assert.equal(prefs.userProfile.weeklyHiitTarget, 2);
    assert.equal(prefs.userProfile.weeklyZ2MinTarget, 180);

    const fallback = cloneRealm(sb.sanitizeUserPrefs_({
      userProfile: { sex: 'invalid', weeklyForcaTarget: 99, weeklyHiitTarget: -1, weeklyZ2MinTarget: 5 }
    }));
    assert.equal(fallback.userProfile.sex, 'M');
    assert.equal(fallback.userProfile.weeklyForcaTarget, 3);
    assert.equal(fallback.userProfile.weeklyHiitTarget, 1);
    assert.equal(fallback.userProfile.weeklyZ2MinTarget, 150);
  });

  test('V2.1.2: Bioimpedance v3 payload uses deterministic date primaryRowId and Sheets progMatrix uses strict 8-10-12 rule', () => {
    const inputs = {
      bioDate: '2026-12-29',
      bioWeight: '76.7',
      bioBmi: '24.5',
      bioFat: '23.4',
      bioMuscle: '36.2',
      bioRm: '1690',
      bioAge: '45',
      bioVisceral: '8'
    };
    const sb = {
      window: {},
      document: {
        getElementById: (id) => (Object.prototype.hasOwnProperty.call(inputs, id) ? { value: inputs[id] } : null)
      },
      appState: {
        activeSchemaVersion: '3.0.0',
        activeSets: [],
        sessionFinishMeta: { durationMin: null, srpe: null, notes: '' }
      },
      Date, Math, Number, String, Array, Object, JSON, RegExp, parseFloat, parseInt, isNaN
    };
    vm.runInNewContext([
      readSrc('src/data/schema.js'),
      readSrc('src/core/physiology.js'),
      readSrc('src/core/utils.js'),
      readSrc('src/core/sync-payload.js')
    ].join('\n'), sb);

    const p1 = cloneRealm(sb.buildPayloadForTarget('impedancia'));
    const p2 = cloneRealm(sb.buildPayloadForTarget('impedancia'));
    assert.equal(p1.primaryRowId, 'bio-2026-12-29', 'Bioimpedance v3 primaryRowId must be deterministic by dateISO');
    assert.equal(p1.rows.impedancia[0][0], 'bio-2026-12-29');
    assert.equal(p2.primaryRowId, p1.primaryRowId, 'Repeated same-day bio submissions must upsert same ID');

    const gasCode = readSrc('apps-script/Code.gs');
    const gasSb = {
      Logger: { log() {} },
      PropertiesService: { getScriptProperties: () => ({ getProperty: () => '' }) }
    };
    vm.runInNewContext(gasCode, gasSb);
    const dash = cloneRealm(gasSb.buildDashboardV3Formulas_());
    assert.equal(dash.progMatrix.length, 12);
    assert.ok(dash.progMatrix[0][5].includes('IF(E11>=12, (D11+5)&" kg x 8 reps", D11&" kg x "&MIN(12, E11+2)&" reps")'));
    assert.ok(dash.progMatrix[0][6].includes('ROUND((D11+5)*(1+8/30), 1)'));
    assert.ok(dash.progMatrix[0][6].includes('MIN(12, E11+2)'));
  });

  test('V2.1.3: Zero-CDN CSS utility aliasing preserves interpolations, keeps original selectors, and brings dist/index.html <= 600 KB', () => {
    const compiled = compileUtilitiesCSS(path.join(ROOT, 'src'), { enableAliases: true });
    assert.ok(compiled.aliasCount >= 100, `Expected >= 100 aliased utilities, got ${compiled.aliasCount}`);
    const hoverMediaCount = (compiled.css.match(/@media \(hover: hover\) and \(pointer: fine\)/g) || []).length;
    assert.equal(hoverMediaCount, 1, 'Top-level hover rules should be grouped into a single @media block');

    const sample = '<div class="items-center font-mono ${dynClass} border-white/10">ok</div>';
    const aliased = applyUtilityAliases(sample, compiled.aliasMap);
    assert.ok(aliased.includes('${dynClass}'), 'Template interpolation inside class attribute must stay untouched');
    assert.ok(aliased.length < sample.length, 'Static utility tokens inside class attribute should be shortened');

    const distBytes = fs.statSync(path.join(ROOT, 'dist', 'index.html')).size;
    assert.ok(distBytes <= 600 * 1024, `dist/index.html must be <= 600 KB after V2.1 compaction (got ${(distBytes / 1024).toFixed(1)} KB)`);
  });
}
