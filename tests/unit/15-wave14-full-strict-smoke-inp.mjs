import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkAppsScriptEndpoint } from '../../scripts/smoke-check.mjs';
import { ROOT, walkFiles, readSrc } from './_helpers.mjs';

export function register(test) {
  // 14.1 Unified strictNullChecks: true in root tsconfig.json + removal of obsolete bridge files
  test('Wave 14.1: unified strictNullChecks across all 24 src/ modules + SW + scripts with zero bridge and zero @ts-ignore', () => {
    const rootCfg = JSON.parse(readSrc('tsconfig.json'));
    assert.equal(rootCfg.compilerOptions.checkJs, true);
    assert.equal(rootCfg.compilerOptions.strictNullChecks, true);
    assert.equal(fs.existsSync(path.join(ROOT, 'tsconfig.strict.json')), false, 'Obsolete tsconfig.strict.json must be removed');
    assert.equal(fs.existsSync(path.join(ROOT, 'types', 'strict-bridge.d.ts')), false, 'Obsolete types/strict-bridge.d.ts must be removed');

    const srcJsFiles = [
      ...walkFiles(path.join(ROOT, 'src', 'data')),
      ...walkFiles(path.join(ROOT, 'src', 'core')),
      ...walkFiles(path.join(ROOT, 'src', 'ui')),
      ...walkFiles(path.join(ROOT, 'src', 'charts')),
      path.join(ROOT, 'src', 'pwa', 'sw.js'),
      ...walkFiles(path.join(ROOT, 'scripts'))
    ].filter(f => /\.(js|mjs)$/.test(f));

    assert.ok(srcJsFiles.length >= 30, `Expected >= 30 JS/MJS files checked, got ${srcJsFiles.length}`);
    for (const file of srcJsFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file);
      assert.ok(!/@ts-ignore|@ts-nocheck/.test(content), `${rel} must not contain @ts-ignore or @ts-nocheck`);
    }
  });

  // 14.2 Expanded smoke-check probes GET ping + unauth sync POST + unauth batchDeleteRows POST
  test('Wave 14.2: checkAppsScriptEndpoint verifies fail-closed UNAUTHORIZED on both sync and batchDeleteRows', async () => {
    const seen = [];
    const okFetch = async (url, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const body = init.body ? JSON.parse(String(init.body)) : null;
      seen.push({ url, method, action: body ? body.action : null, operations: body ? body.operations : null });
      if (method === 'GET') {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ status: 'ok', ping: true, schemaVersion: '3.0.0' })
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'error', code: 'UNAUTHORIZED', message: 'Token obrigatorio.' })
      };
    };

    const res = await checkAppsScriptEndpoint('https://script.google.com/macros/s/test/exec', 5000, /** @type {any} */ (okFetch));
    assert.equal(res.schemaVersion, '3.0.0');
    assert.equal(res.failClosed, 'UNAUTHORIZED');
    assert.equal(res.batchDeleteFailClosed, 'UNAUTHORIZED');
    assert.equal(seen.length, 3);
    assert.equal(seen[0].method, 'GET');
    assert.equal(seen[1].action, 'sync');
    assert.equal(seen[2].action, 'batchDeleteRows');
    assert.ok(Array.isArray(seen[2].operations) && seen[2].operations.length === 1);

    // Must fail loudly if batchDeleteRows does not reject unauthenticated request with UNAUTHORIZED
    const leakyBatchFetch = async (_url, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const body = init.body ? JSON.parse(String(init.body)) : null;
      if (method === 'GET') {
        return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok', ping: true, schemaVersion: '3.0.0' }) };
      }
      if (body && body.action === 'batchDeleteRows') {
        return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok', deletedCount: 0 }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'error', code: 'UNAUTHORIZED' }) };
    };

    await assert.rejects(
      () => checkAppsScriptEndpoint('https://script.google.com/macros/s/test/exec', 5000, /** @type {any} */ (leakyBatchFetch)),
      /batchDeleteRows fail-closed violation/i
    );
  });

  // 14.3 E2E INP stability benchmark uses median-of-3 under 4x CPU throttling
  test('Wave 14.3: E2E browser suite measures median-of-3 INP (< 200ms) and max freeze guard (< 600ms)', () => {
    const e2eSrc = readSrc('tests/e2e-browser.mjs');
    assert.ok(e2eSrc.includes('measureInpClick'), 'tests/e2e-browser.mjs must define measureInpClick helper');
    assert.ok(e2eSrc.includes('inpMedian < 200'), 'tests/e2e-browser.mjs must assert median-of-3 INP < 200ms');
    assert.ok(e2eSrc.includes('inpMax < 600'), 'tests/e2e-browser.mjs must guard against single-click freeze >= 600ms');
  });
}
