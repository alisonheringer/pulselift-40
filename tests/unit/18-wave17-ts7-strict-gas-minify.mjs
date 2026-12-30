import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { GAS_MODULES, GAS_SRC_DIR, MAX_LINES_PER_GAS_MODULE, buildGas } from '../../scripts/build-gas.mjs';
import { compactHtmlMarkup, compactJavaScript } from '../../scripts/minify-js.mjs';
import { ROOT, readSrc } from './_helpers.mjs';

export function register(test) {
  test('Wave 17.1: TypeScript 7.1.2 exact-pinned and full strict:true (noImplicitAny) across all 24 src/ modules', () => {
    const pkg = JSON.parse(readSrc('package.json'));
    assert.equal(pkg.devDependencies.typescript, '7.1.2', 'typescript devDependency must be pinned to 7.1.2');

    const baseCfg = JSON.parse(readSrc('tsconfig.json'));
    assert.equal(baseCfg.compilerOptions.strict, true, 'tsconfig.json must enable full strict: true');
    assert.equal(baseCfg.compilerOptions.noImplicitAny, true, 'tsconfig.json must enable noImplicitAny: true');
    assert.equal(baseCfg.compilerOptions.strictNullChecks, true, 'tsconfig.json must enable strictNullChecks: true');
    assert.equal(baseCfg.compilerOptions.noFallthroughCasesInSwitch, true, 'tsconfig.json must enable noFallthroughCasesInSwitch');
  });

  test('Wave 17.2: gas-src/*.gs modular sources assemble deterministic apps-script/Code.gs keeping apps-script/ pure', () => {
    assert.equal(GAS_MODULES.length, 6, 'Expected 6 modular GAS source files in gas-src/');
    for (const mod of GAS_MODULES) {
      const fullPath = path.join(GAS_SRC_DIR, mod);
      assert.ok(fs.existsSync(fullPath), `Missing gas-src/${mod}`);
      const lineCount = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n').split('\n').length;
      assert.ok(lineCount <= MAX_LINES_PER_GAS_MODULE, `gas-src/${mod} has ${lineCount} lines (max ${MAX_LINES_PER_GAS_MODULE})`);
    }

    const gasCheck = buildGas({ checkOnly: true });
    assert.equal(gasCheck.inSync, true, 'apps-script/Code.gs diverged from gas-src/*.gs. Run: npm run build');

    const gasEntries = fs.readdirSync(path.join(ROOT, 'apps-script')).sort();
    assert.deepEqual(gasEntries, ['Code.gs', 'appsscript.json'], 'apps-script/ must stay strictly limited to Code.gs and appsscript.json');
  });

  test('Wave 17.3: lexer-safe JS/HTML compaction preserves semantics and keeps dist/index.html <= 640 KB', () => {
    const sampleJs = [
      '/** @param {number} a @param {number} b */',
      'function calc(a, b) {',
      '  // line comment with /* trap */ and "quote"',
      '  const url = "https://example.com//keep/*this*/";',
      '  const ratio = a / b / 2;',
      '  const nested = `val=${`inner:${ratio}`} // stay`;',
      '  if (a > 0) /a\\/b[c/d]+/gi.test(url);',
      '  return { url, ratio, nested };',
      '}'
    ].join('\n');

    const compacted = compactJavaScript(sampleJs);
    assert.ok(!compacted.includes('@param'), 'JSDoc block comments must be stripped');
    assert.ok(!compacted.includes('line comment'), 'Line comments must be stripped');
    assert.ok(compacted.includes('"https://example.com//keep/*this*/"'), 'String literals with comment-like tokens must be preserved');
    assert.ok(compacted.includes('/a\\/b[c/d]+/gi'), 'Regex literals with escaped slashes and char classes must be preserved');

    const fn = new Function(`${compacted}\nreturn calc(20, 4);`);
    const out = fn();
    assert.equal(out.url, 'https://example.com//keep/*this*/');
    assert.equal(out.ratio, 2.5);
    assert.equal(out.nested, 'val=inner:2.5 // stay');

    const htmlSample = '<!DOCTYPE html>\n<!-- strip me -->\n<div>\n  <span>ok</span>\n</div>\n<!-- __INJECT_MODALS__ -->\n';
    const compactedHtml = compactHtmlMarkup(htmlSample);
    assert.ok(!compactedHtml.includes('strip me'), 'Non-placeholder HTML comments must be stripped');
    assert.ok(compactedHtml.includes('<!-- __INJECT_MODALS__ -->'), 'Build injection placeholders must be preserved');
    assert.ok(compactedHtml.includes('<div><span>ok</span></div>'), 'Inter-tag indentation must be compacted');

    const distBytes = fs.statSync(path.join(ROOT, 'dist', 'index.html')).size;
    // Budget updated from 580 KB (Wave 17) to 640 KB after Garmin FIT binary parser + Longevity Ondas 1-3
    assert.ok(distBytes <= 640 * 1024, `dist/index.html exceeded 640 KB compacted budget: ${(distBytes / 1024).toFixed(1)} KB`);
  });
}
