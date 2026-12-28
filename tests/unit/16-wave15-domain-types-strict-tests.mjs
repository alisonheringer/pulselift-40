import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, walkFiles, readSrc, cloneRealm } from './_helpers.mjs';

export function register(test) {
  // 15.1 Explicit domain interfaces in globals.d.ts + JSDoc wiring + history-crud session metrics fix
  test('Wave 15.1: explicit domain interfaces replace generic Record<string, any> and keep HypertrophySession metrics intact', () => {
    const globalsDts = readSrc('src/core/globals.d.ts');
    const requiredInterfaces = [
      'UserProfile',
      'WorkoutSet',
      'HypertrophySession',
      'SessionLogEntry',
      'HiitSession',
      'Z2Session',
      'BioEntry',
      'ReadinessEntry',
      'BleLiveTelemetry',
      'Hrr60Result',
      'LiveHrState',
      'AppState',
      'DashboardData'
    ];
    for (const iface of requiredInterfaces) {
      assert.ok(
        new RegExp(`interface\\s+${iface}\\s*\\{`).test(globalsDts),
        `src/core/globals.d.ts must declare interface ${iface}`
      );
    }

    const persistSrc = readSrc('src/core/persistence.js');
    assert.ok(persistSrc.includes('/** @type {AppState} */\nlet appState ='), 'appState must be typed as AppState');
    assert.ok(persistSrc.includes('/** @type {DashboardData} */\nlet dashboardData ='), 'dashboardData must be typed as DashboardData');

    const liveHrSrc = readSrc('src/ui/live-hr.js');
    assert.ok(liveHrSrc.includes('/** @type {LiveHrState} */\nlet liveHrState ='), 'liveHrState must be typed as LiveHrState');

    // Behavioral check: moving a set to a brand-new date creates a full HypertrophySession with reps/setsCount/peak1RM/avg1RM
    const schemaSrc = readSrc('src/data/schema.js');
    const physioSrc = readSrc('src/core/physiology.js');
    const utilsSrc = readSrc('src/core/utils.js');
    const crudSrc = readSrc('src/core/history-crud.js');
    /** @type {Record<string, any>} */
    const sb = {
      console,
      dashboardData: {
        hypertrophySessions: [
          {
            dateISO: '2026-12-20',
            date: '20/12/2026',
            sessionId: 'sess-1',
            tonnage: 600,
            reps: 10,
            setsCount: 1,
            peak1RM: 80,
            avg1RM: 80,
            sets: [{ id: 'set-1', sessionId: 'sess-1', machine: 'Leg press', weight: 60, reps: 10, rir: 0, order: 'Serie 1' }]
          }
        ],
        sessions: [],
        hiitSessions: [],
        z2Sessions: [],
        bioHistory: [],
        readinessHistory: []
      }
    };
    vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${utilsSrc}\n${crudSrc}`, sb);

    const res = cloneRealm(sb.applyLocalHistoryUpdate('hipertrofia', 'set-1', {
      dateISO: '2026-12-22',
      machine: 'Leg press',
      weight: 60,
      reps: 12,
      rir: 0
    }));
    assert.equal(res.ok, true);
    const sessions = cloneRealm(sb.dashboardData.hypertrophySessions);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].dateISO, '2026-12-22');
    assert.equal(sessions[0].tonnage, 720);
    assert.equal(sessions[0].reps, 12);
    assert.equal(sessions[0].setsCount, 1);
    assert.equal(sessions[0].peak1RM, 84);
    assert.equal(sessions[0].avg1RM, 84);
  });

  // 15.2 All 4 strict TypeScript projects enforce 5 strict compiler flags with zero @ts-ignore across repo
  test('Wave 15.2: all 4 tsconfig projects enforce strict compiler flags and zero @ts-ignore across src/scripts/tests', () => {
    const configs = [
      'tsconfig.json',
      'tsconfig.sw.json',
      'tsconfig.scripts.json',
      'tsconfig.tests.json'
    ];
    const requiredFlags = [
      'checkJs',
      'noEmit',
      'strictNullChecks',
      'strictFunctionTypes',
      'strictBindCallApply',
      'noImplicitThis',
      'noFallthroughCasesInSwitch'
    ];

    for (const cfgFile of configs) {
      assert.ok(fs.existsSync(path.join(ROOT, cfgFile)), `Missing TypeScript config: ${cfgFile}`);
      const parsed = JSON.parse(readSrc(cfgFile));
      for (const flag of requiredFlags) {
        assert.equal(
          parsed.compilerOptions[flag],
          true,
          `${cfgFile} must enable compilerOptions.${flag} = true`
        );
      }
    }

    const pkg = JSON.parse(readSrc('package.json'));
    assert.ok(pkg.scripts.typecheck.includes('tsconfig.tests.json'), 'package.json typecheck must include tsconfig.tests.json');
    const verifyQuiet = readSrc('scripts/verify_quiet.mjs');
    assert.ok(verifyQuiet.includes('tsconfig.tests.json'), 'verify_quiet.mjs must run tsconfig.tests.json');
    assert.ok(verifyQuiet.includes('typecheck=OK(4/4)'), 'verify_quiet.mjs must report typecheck=OK(4/4)');

    const allCheckedFiles = [
      ...walkFiles(path.join(ROOT, 'src', 'data')),
      ...walkFiles(path.join(ROOT, 'src', 'core')),
      ...walkFiles(path.join(ROOT, 'src', 'ui')),
      ...walkFiles(path.join(ROOT, 'src', 'charts')),
      path.join(ROOT, 'src', 'pwa', 'sw.js'),
      ...walkFiles(path.join(ROOT, 'scripts')),
      ...walkFiles(path.join(ROOT, 'tests'))
    ].filter(f => /\.(js|mjs)$/.test(f));

    assert.ok(allCheckedFiles.length >= 45, `Expected >= 45 JS/MJS files checked, got ${allCheckedFiles.length}`);
    for (const file of allCheckedFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file);
      assert.ok(!/(?:\/\/|\/\*)\s*@ts-(?:ignore|nocheck)\b/.test(content), `${rel} must not contain @ts-ignore or @ts-nocheck directives`);
    }
  });
}
