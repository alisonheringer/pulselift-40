// Onda 1: 8-10-12 progression cap, humanized 1-tap FinishModal sRPE, and Free/Bodyweight equipment support
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readSrc, cloneRealm } from './_helpers.mjs';

function makeOnda1Sandbox(extra) {
  const schemaSrc = readSrc('src/data/schema.js');
  const physioSrc = readSrc('src/core/physiology.js');
  const loadSrc = readSrc('src/core/physiology-load.js');
  const utilsSrc = readSrc('src/core/utils.js');
  const persistSrc = readSrc('src/core/persistence.js');
  const syncPayloadSrc = readSrc('src/core/sync-payload.js');
  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    JSON,
    crypto: globalThis.crypto,
    window: {},
    document: { getElementById: () => null },
    ...(extra || {})
  };
  vm.runInNewContext(`${schemaSrc}\n${physioSrc}\n${loadSrc}\n${utilsSrc}\n${persistSrc}\n${syncPayloadSrc}`, sandbox);
  return sandbox;
}

export function register(test) {
  test('Onda 1.1: strict 8-10-12 progression cap across all loads and bodyweight', () => {
    const sb = makeOnda1Sandbox();

    // Never suggests > 12 reps on light or heavy loads
    for (const w of [10, 15, 25, 30, 55, 90, 120]) {
      for (let r = 8; r <= 11; r++) {
        const step = cloneRealm(sb.computeProgressionStep(w, r));
        assert.equal(step.weight, w);
        assert.equal(step.reps, r + 1);
        assert.ok(step.reps <= 12, `Reps must never exceed 12 (got ${step.reps})`);
        assert.equal(step.badge, '+1 rep');
      }
      const jump = cloneRealm(sb.computeProgressionStep(w, 12));
      assert.deepEqual(jump, { weight: w + 5, reps: 8, badge: '+5 kg' });
      assert.equal(sb.getDoubleProgressionRepTarget(w), 12);
    }

    // Bodyweight exercise at 0 kg extra load progresses 8..12 then jumps to +5 kg x 8
    const suggested = cloneRealm(sb.computeSuggestedSetsFromLast([
      { serie: 1, biset: 1, axis: 'Superior', machine: 'Barra fixa', weight: 0, reps: 10 },
      { serie: 2, biset: 1, axis: 'Superior', machine: 'Barra fixa', weight: 0, reps: 12 }
    ]));
    assert.equal(suggested[0].weight, 0);
    assert.equal(suggested[0].reps, 11);
    assert.equal(suggested[0].badge, '+1 rep');
    assert.equal(suggested[1].weight, 5);
    assert.equal(suggested[1].reps, 8);
    assert.equal(suggested[1].badge, '+5 kg');
  });

  test('Onda 1.2: Free/Bodyweight classification, overrides, and Bio EWMA effective 1RM', () => {
    const sb = makeOnda1Sandbox();

    // Explicit defaults
    assert.equal(sb.classifyMachineEquipmentType('Leg press'), 'machine');
    assert.equal(sb.classifyMachineEquipmentType('Lat machine'), 'machine');
    assert.equal(sb.classifyMachineEquipmentType('Romanian deadlift (RDL)'), 'free');
    assert.equal(sb.classifyMachineEquipmentType('Agachamento livre'), 'free');
    assert.equal(sb.classifyMachineEquipmentType('Supino reto'), 'free');
    assert.equal(sb.classifyMachineEquipmentType('Levantamento terra'), 'free');
    assert.equal(sb.classifyMachineEquipmentType('Barra fixa'), 'bodyweight');
    assert.equal(sb.classifyMachineEquipmentType('Pull-up'), 'bodyweight');
    assert.equal(sb.classifyMachineEquipmentType('Paralelas'), 'bodyweight');

    // User override takes precedence and sanitizes cleanly
    const cleanTypes = cloneRealm(sb.sanitizeMachineTypeOverrides({
      'Hack squat / Agachamento': 'free',
      'Invalid Machine': 'invalid_type'
    }));
    assert.deepEqual(cleanTypes, { 'hack squat / agachamento': 'free' });
    assert.equal(sb.classifyMachineEquipmentType('Hack squat / Agachamento', cleanTypes), 'free');

    // Bio EWMA effective load for bodyweight exercise at 0 kg and +5 kg
    const bioHist = [
      { dateISO: '2026-12-01', weight: 76.0 },
      { dateISO: '2026-12-15', weight: 76.6 }
    ];
    const latestBw = sb.getLatestBodyWeightKg(bioHist);
    assert.ok(latestBw >= 76.0 && latestBw <= 76.6, `Expected BW EWMA in [76.0, 76.6], got ${latestBw}`);

    const effZero = sb.resolveEffectiveExerciseLoad('Barra fixa', 0, { bioHistory: bioHist });
    assert.equal(effZero, latestBw);
    const effPlus5 = sb.resolveEffectiveExerciseLoad('Barra fixa', 5, { bioHistory: bioHist });
    assert.equal(effPlus5, Number((latestBw + 5).toFixed(1)));

    // Canonical estimate1RM stays 0 at w=0, while estimateExercise1RM uses BW EWMA for Barra fixa
    assert.equal(sb.estimate1RM(0, 10, 0), 0);
    const bw1RM = sb.estimateExercise1RM('Barra fixa', 0, 10, 0, { bioHistory: bioHist });
    assert.ok(Math.abs(bw1RM - latestBw * (1 + 10 / 30)) < 0.05);

    // Without bio history, bodyweight at 0 kg returns 0 safely (never invents fake weight)
    assert.equal(sb.estimateExercise1RM('Barra fixa', 0, 10, 0, { bioHistory: [] }), 0);

    // Payload v3 keeps Carga (kg) = 0 while computing effective tonnage and e1RM
    vm.runInNewContext(`
      dashboardData.bioHistory = [{ dateISO: '2026-12-29', weight: 76.0 }];
      appState.sets = [{ serie: 1, biset: 1, axis: 'Superior', machine: 'Barra fixa', weight: 0, reps: 10, completed: true }];
    `, sb);
    const payload = cloneRealm(sb.buildPayloadForTarget('hipertrofia', { durationMin: 40, srpe: 8 }));
    assert.equal(payload.error, undefined);
    const hipRow = payload.rows.hipertrofia[0];
    assert.equal(hipRow[4], 'Barra fixa');
    assert.equal(hipRow[5], 0, 'Saved Carga (kg) must preserve user-entered 0 kg');
    assert.equal(hipRow[6], 10);
    assert.equal(hipRow[8], 760, 'Tonelagem must reflect effective BW load (76 * 10)');
    assert.equal(hipRow[9], 101.3, '1RM Est. must reflect effective BW load (76 * 1.3333)');
  });

  test('Onda 1.3: Humanized 1-tap FinishModal maps to sRPE (0-10) without RIR or joint pain inputs', () => {
    const modalsHtml = readSrc('src/ui/modals.html');
    for (const val of [4, 6, 8, 9, 10]) {
      assert.ok(modalsHtml.includes(`id="finishFeelBtn-${val}"`), `Missing finishFeelBtn-${val}`);
      assert.ok(modalsHtml.includes(`data-arg="${val}"`), `Missing data-arg=${val}`);
    }
    assert.ok(modalsHtml.includes('id="finishSrpeExactDetails"'), 'Exact 0-10 grid must live inside native details');
    assert.ok(modalsHtml.includes('id="finishSrpeBtn-7"'), 'Exact 0-10 buttons must remain available');
    assert.equal(/dor articular/i.test(modalsHtml), false, 'Must NOT include joint pain input');
    assert.equal(/sobraram reps/i.test(modalsHtml), false, 'Must NOT include session RIR question');

    const previewEl = { textContent: '' };
    const durEl = { value: '45' };
    const buttons = {};
    for (const v of [4, 6, 8, 9, 10]) {
      buttons[`finishFeelBtn-${v}`] = { attrs: {}, className: '', setAttribute(k, val) { this.attrs[k] = val; } };
    }
    for (let i = 0; i <= 10; i++) {
      buttons[`finishSrpeBtn-${i}`] = { attrs: {}, className: '', setAttribute(k, val) { this.attrs[k] = val; } };
    }
    const sb = makeOnda1Sandbox({
      document: {
        getElementById: (id) => {
          if (id === 'finishSrpeLoadPreview') return previewEl;
          if (id === 'finishDurationInput') return durEl;
          return buttons[id] || null;
        }
      }
    });

    sb.selectSessionFinishSrpe(8);
    assert.equal(buttons['finishFeelBtn-8'].attrs['aria-pressed'], 'true');
    assert.equal(buttons['finishSrpeBtn-8'].attrs['aria-pressed'], 'true');
    assert.ok(previewEl.textContent.includes('Forte'), 'Preview must display qualitative label');
    assert.ok(previewEl.textContent.includes('360'), 'Preview must display 8 * 45 = 360 UA');

    // Toggle off on second tap
    sb.selectSessionFinishSrpe(8);
    assert.equal(buttons['finishFeelBtn-8'].attrs['aria-pressed'], 'false');
    assert.equal(buttons['finishSrpeBtn-8'].attrs['aria-pressed'], 'false');

    // GAS prefs sanitizer preserves machineTypeOverrides without touching SCHEMA_PL40 columns
    const gasConfig = readSrc('gas-src/01-schema-config.gs');
    assert.ok(gasConfig.includes('machineTypeOverrides'), 'GAS prefs sanitizer must accept machineTypeOverrides');
  });
}
