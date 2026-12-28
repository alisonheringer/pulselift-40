import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, readSrc, walkFiles } from './_helpers.mjs';

export function register(test) {
  test('Wave 16.1: GAS strict typecheck uses types/gas.d.ts, preserves .claspignore, and leaves apps-script/ clean', () => {
    const gasDtsPath = path.join(ROOT, 'types', 'gas.d.ts');
    const runnerPath = path.join(ROOT, 'scripts', 'typecheck-gas.mjs');
    assert.ok(fs.existsSync(gasDtsPath), 'types/gas.d.ts must exist');
    assert.ok(fs.existsSync(runnerPath), 'scripts/typecheck-gas.mjs must exist');

    const gasDts = readSrc('types/gas.d.ts');
    for (const svc of ['PropertiesService', 'ContentService', 'Utilities', 'LockService', 'CacheService', 'SpreadsheetApp', 'DriveApp', 'ScriptApp']) {
      assert.ok(gasDts.includes(`declare const ${svc}:`), `types/gas.d.ts must declare ${svc}`);
    }

    const runnerSrc = readSrc('scripts/typecheck-gas.mjs');
    assert.ok(runnerSrc.includes('os.tmpdir()'), 'typecheck-gas.mjs must stage temporary file in os.tmpdir()');
    assert.ok(runnerSrc.includes('strictNullChecks: true'), 'typecheck-gas.mjs must enable strictNullChecks');
    assert.ok(runnerSrc.includes('strictFunctionTypes: true'), 'typecheck-gas.mjs must enable strictFunctionTypes');
    assert.ok(runnerSrc.includes('strictBindCallApply: true'), 'typecheck-gas.mjs must enable strictBindCallApply');
    assert.ok(runnerSrc.includes('noImplicitThis: true'), 'typecheck-gas.mjs must enable noImplicitThis');
    assert.ok(runnerSrc.includes('noFallthroughCasesInSwitch: true'), 'typecheck-gas.mjs must enable noFallthroughCasesInSwitch');
    assert.ok(runnerSrc.includes('finally') && runnerSrc.includes('fs.rmSync('), 'typecheck-gas.mjs must clean up temp dir in finally');

    const run = spawnSync(process.execPath, [runnerPath], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024
    });
    assert.equal(run.status, 0, `typecheck-gas.mjs failed:\n${run.stdout}\n${run.stderr}`);

    // apps-script/ must remain strictly restricted to Code.gs and appsscript.json
    const gasEntries = fs.readdirSync(path.join(ROOT, 'apps-script')).sort();
    assert.deepEqual(gasEntries, ['Code.gs', 'appsscript.json'], 'apps-script/ must contain only Code.gs and appsscript.json');

    const claspIgnore = readSrc('.claspignore');
    assert.ok(claspIgnore.includes('!Code.gs') && claspIgnore.includes('!appsscript.json'), '.claspignore must allow only Code.gs and appsscript.json');
    assert.ok(!claspIgnore.includes('.d.ts') && !claspIgnore.includes('Code.js'), '.claspignore must not expose .d.ts or .js files');
  });

  test('Wave 16.2: tsconfig.science.json enforces full strict: true over pure-science and telemetry core', () => {
    const scienceCfg = JSON.parse(readSrc('tsconfig.science.json'));
    assert.equal(scienceCfg.compilerOptions.allowJs, true, 'tsconfig.science.json must enable allowJs');
    assert.equal(scienceCfg.compilerOptions.checkJs, true, 'tsconfig.science.json must enable checkJs');
    assert.equal(scienceCfg.compilerOptions.noEmit, true, 'tsconfig.science.json must enable noEmit');
    assert.equal(scienceCfg.compilerOptions.strict, true, 'tsconfig.science.json must enable full strict: true');
    assert.equal(scienceCfg.compilerOptions.noFallthroughCasesInSwitch, true, 'tsconfig.science.json must enable noFallthroughCasesInSwitch');
    assert.notEqual(scienceCfg.compilerOptions.noImplicitAny, false, 'tsconfig.science.json must not disable noImplicitAny');

    const inc = Array.isArray(scienceCfg.include) ? scienceCfg.include : [];
    for (const reqFile of [
      'src/core/globals.d.ts',
      'types/science-ambient.d.ts',
      'src/data/schema.js',
      'src/core/physiology.js',
      'src/core/physiology-load.js',
      'src/core/hr-analytics.js',
      'src/core/ble-hr.js'
    ]) {
      assert.ok(inc.includes(reqFile), `tsconfig.science.json must include ${reqFile}`);
    }
    assert.ok(fs.existsSync(path.join(ROOT, 'types', 'science-ambient.d.ts')), 'types/science-ambient.d.ts must exist');
  });

  test('Wave 16.3: 6/6 strict typecheck gates wired and zero @ts-ignore directives across entire repo including Code.gs', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    const tc = String(pkg.scripts.typecheck || '');
    for (const token of [
      'tsc --noEmit',
      'tsconfig.science.json',
      'tsconfig.sw.json',
      'tsconfig.scripts.json',
      'tsconfig.tests.json',
      'scripts/typecheck-gas.mjs'
    ]) {
      assert.ok(tc.includes(token), `package.json typecheck must include ${token}`);
    }

    const verifyQuiet = readSrc('scripts/verify_quiet.mjs');
    assert.ok(verifyQuiet.includes('tsconfig.science.json'), 'verify_quiet.mjs must run tsconfig.science.json');
    assert.ok(verifyQuiet.includes('scripts/typecheck-gas.mjs'), 'verify_quiet.mjs must run scripts/typecheck-gas.mjs');
    const tcStepMatches = verifyQuiet.match(/name:\s*'typecheck(?::[a-z]+)?'/g) || [];
    assert.equal(tcStepMatches.length, 6, `verify_quiet.mjs must run exactly 6 typecheck steps, found ${tcStepMatches.length}`);

    const allCheckedFiles = [
      ...walkFiles(path.join(ROOT, 'src', 'data')),
      ...walkFiles(path.join(ROOT, 'src', 'core')),
      ...walkFiles(path.join(ROOT, 'src', 'ui')),
      ...walkFiles(path.join(ROOT, 'src', 'charts')),
      path.join(ROOT, 'src', 'pwa', 'sw.js'),
      path.join(ROOT, 'apps-script', 'Code.gs'),
      ...walkFiles(path.join(ROOT, 'scripts')),
      ...walkFiles(path.join(ROOT, 'tests'))
    ].filter(f => /\.(js|mjs|gs)$/.test(f));

    assert.ok(allCheckedFiles.length >= 48, `Expected >= 48 JS/MJS/GS files checked, got ${allCheckedFiles.length}`);
    for (const file of allCheckedFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file);
      assert.ok(!/(?:\/\/|\/\*)\s*@ts-(?:ignore|nocheck)\b/.test(content), `${rel} must not contain @ts-ignore or @ts-nocheck directives`);
    }
  });
}
