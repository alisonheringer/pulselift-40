import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readSrc } from './_helpers.mjs';

function makeDataView(bytes) {
  const buf = new ArrayBuffer(bytes.length);
  const view = new DataView(buf);
  bytes.forEach((b, i) => view.setUint8(i, b));
  return view;
}

function loadTelemetrySandbox(extraGlobals = {}) {
  const schemaSrc = readSrc('src/data/schema.js');
  const physioSrc = readSrc('src/core/physiology.js');
  const hrAnalyticsSrc = readSrc('src/core/hr-analytics.js');
  const bleSrc = readSrc('src/core/ble-hr.js');
  const utilsSrc = readSrc('src/core/utils.js');
  const persistSrc = readSrc('src/core/persistence.js');
  const syncPayloadSrc = readSrc('src/core/sync-payload.js');
  const syncSrc = readSrc('src/core/sync.js');
  const liveHrSrc = readSrc('src/ui/live-hr.js');

  /** @type {Record<string, any>} */
  const sb = {
    console,
    Date,
    Math,
    DataView,
    ArrayBuffer,
    Uint8Array,
    setTimeout,
    clearTimeout,
    window: { innerWidth: 390 },
    document: { getElementById: () => null },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: { onLine: true },
    safeCreateIcons: () => {},
    showToast: () => {},
    renderDashboard: () => {},
    updateHiitAnalysis: () => {},
    updateZ2Analysis: () => {},
    ...extraGlobals
  };
  vm.runInNewContext(
    `${schemaSrc}\n${physioSrc}\n${hrAnalyticsSrc}\n${bleSrc}\n${utilsSrc}\n${persistSrc}\n${syncPayloadSrc}\n${syncSrc}\n${liveHrSrc}`,
    sb
  );
  return sb;
}

export function register(test) {
  // 9.1 Web Bluetooth GATT 0x2A37 parser + feature-detect + backoff reconnect
  test('Onda 9 (9.1): 0x2A37 parser handles flags 0x00, 0x01, 0x08, 0x10, 0x19 + feature-detect + reconnect backoff', async () => {
    const scheduledDelays = [];
    const scheduledFns = [];
    const fakeSetTimeout = (fn, ms) => {
      scheduledDelays.push(ms);
      scheduledFns.push(fn);
      return scheduledFns.length;
    };
    const sb = loadTelemetrySandbox({ setTimeout: fakeSetTimeout, clearTimeout: () => {} });

    // Feature-detect
    assert.equal(sb.isWebBluetoothSupported({}), false);
    assert.equal(sb.isWebBluetoothSupported({ bluetooth: {} }), false);
    assert.equal(sb.isWebBluetoothSupported({ bluetooth: { requestDevice: async () => ({}) } }), true);

    // Flag 0x00: uint8 HR only (142 bpm)
    const p00 = sb.parseHeartRateMeasurement(makeDataView([0x00, 142]));
    assert.equal(p00.bpm, 142);
    assert.equal(p00.isUint16, false);
    assert.equal(p00.energyExpendedKj, null);
    assert.deepEqual(Array.from(p00.rrIntervalsMs), []);

    // Flag 0x01: uint16 LE HR (0x0104 = 260 bpm)
    const p01 = sb.parseHeartRateMeasurement(makeDataView([0x01, 0x04, 0x01]));
    assert.equal(p01.bpm, 260);
    assert.equal(p01.isUint16, true);
    assert.equal(p01.energyExpendedKj, null);
    assert.deepEqual(Array.from(p01.rrIntervalsMs), []);

    // Flag 0x08: uint8 HR (155) + Energy Expended uint16 LE (0x012C = 300 kJ)
    const p08 = sb.parseHeartRateMeasurement(makeDataView([0x08, 155, 0x2c, 0x01]));
    assert.equal(p08.bpm, 155);
    assert.equal(p08.energyExpendedKj, 300);
    assert.deepEqual(Array.from(p08.rrIntervalsMs), []);

    // Flag 0x10: uint8 HR (62) + two RR intervals (1024 -> 1000.0 ms, 512 -> 500.0 ms)
    const p10 = sb.parseHeartRateMeasurement(makeDataView([0x10, 62, 0x00, 0x04, 0x00, 0x02]));
    assert.equal(p10.bpm, 62);
    assert.equal(p10.energyExpendedKj, null);
    assert.deepEqual(Array.from(p10.rrIntervalsMs), [1000, 500]);

    // Flag 0x19 (0x01 | 0x08 | 0x10): uint16 HR (176) + Energy Expended (450 kJ) + RR (768 -> 750 ms)
    const p19 = sb.parseHeartRateMeasurement(makeDataView([0x19, 0xb0, 0x00, 0xc2, 0x01, 0x00, 0x03]));
    assert.equal(p19.bpm, 176);
    assert.equal(p19.isUint16, true);
    assert.equal(p19.energyExpendedKj, 450);
    assert.deepEqual(Array.from(p19.rrIntervalsMs), [750]);

    // Reconnection with exponential backoff on gattserverdisconnected
    const listeners = {};
    let connectCalls = 0;
    const mockChar = {
      addEventListener: () => {},
      removeEventListener: () => {},
      startNotifications: async () => {},
      stopNotifications: async () => {}
    };
    const mockDevice = {
      name: 'Polar H10',
      addEventListener: (evt, fn) => { listeners[evt] = fn; },
      removeEventListener: () => {},
      gatt: {
        connected: true,
        connect: async () => {
          connectCalls += 1;
          if (connectCalls === 2) throw new Error('Transient BLE error');
          return {
            getPrimaryService: async () => ({
              getCharacteristic: async () => mockChar
            })
          };
        },
        disconnect: () => {}
      }
    };
    const statuses = [];
    const ctrl = sb.createBleHrController({
      navigatorRef: { bluetooth: { requestDevice: async () => mockDevice } },
      onStatusChange: (st) => statuses.push(st)
    });
    const ok = await ctrl.connect();
    assert.equal(ok, true);
    assert.equal(connectCalls, 1);

    // Simulate unexpected disconnect -> backoff 1000ms -> fails -> backoff 2000ms -> succeeds
    listeners.gattserverdisconnected();
    assert.equal(scheduledDelays[0], 1000);
    await scheduledFns[0]();
    assert.equal(scheduledDelays[1], 2000);
    await scheduledFns[1]();
    assert.equal(connectCalls, 3);
    assert.equal(statuses[statuses.length - 1], 'connected');
  });

  // 9.2 Pure HR analytics: zones, half-session drift, interval peaks, auto HRR60, RMSSD artifact filter
  test('Onda 9 (9.2): HR zones, half-session drift, interval peaks, auto HRR60 and RMSSD artifact filter', () => {
    const sb = loadTelemetrySandbox();
    const t0 = 1700000000000;
    const zones = { z2Min: 134, z2Max: 147, hiitMin: 157 };

    // Zone summary synthetic series: 10s in Z2 (140), 10s in HIIT (168)
    const samples = [];
    for (let i = 0; i < 10; i++) samples.push({ ts: t0 + i * 1000, bpm: 140 });
    for (let i = 10; i < 20; i++) samples.push({ ts: t0 + i * 1000, bpm: 168 });

    const zSum = sb.computeHrZoneSummary(samples, zones);
    assert.equal(zSum.sampleCount, 20);
    assert.equal(zSum.avgHr, 154);
    assert.equal(zSum.maxHr, 168);
    assert.equal(zSum.timeInZ2Sec, 10);
    assert.equal(zSum.timeAbove85Sec, 10);

    // Half-session HR & drift: first half 136, second half 142 -> +4.41%
    const z2Samples = [];
    for (let i = 0; i < 10; i++) z2Samples.push({ ts: t0 + i * 1000, bpm: 136 });
    for (let i = 10; i < 20; i++) z2Samples.push({ ts: t0 + i * 1000, bpm: 142 });
    const half = sb.computeHalfSessionHr(z2Samples);
    assert.equal(half.available, true);
    assert.equal(half.fcFirstHalf, 136);
    assert.equal(half.fcSecondHalf, 142);
    assert.ok(Math.abs(half.driftPct - 4.41) < 0.05);

    // Interval peaks: 4 marked intervals
    const hiitSamples = [
      { ts: t0 + 1000, bpm: 162 }, { ts: t0 + 2000, bpm: 168 },
      { ts: t0 + 11000, bpm: 165 }, { ts: t0 + 12000, bpm: 171 },
      { ts: t0 + 21000, bpm: 169 }, { ts: t0 + 22000, bpm: 174 },
      { ts: t0 + 31000, bpm: 172 }, { ts: t0 + 32000, bpm: 177 }
    ];
    const marks = [t0, t0 + 10000, t0 + 20000, t0 + 30000];
    const peaks = sb.computeIntervalPeaks(hiitSamples, marks, t0 + 35000);
    assert.deepEqual(Array.from(peaks.peaks), [168, 171, 174, 177]);
    assert.equal(peaks.serialized, '168|171|174|177');

    // Auto HRR60: peak in [effortEndTs - 10s, effortEndTs] = 176, HR at +60s = 144 -> drop 32 bpm
    const effortEnd = t0 + 100000;
    const hrrSamples = [
      { ts: effortEnd - 15000, bpm: 182 }, // outside last 10s window
      { ts: effortEnd - 8000, bpm: 174 },
      { ts: effortEnd - 2000, bpm: 176 },
      { ts: effortEnd + 60000, bpm: 144 }
    ];
    const hrr = sb.computeAutoHrr60(hrrSamples, effortEnd);
    assert.equal(hrr.available, true);
    assert.equal(hrr.peakEndBpm, 176);
    assert.equal(hrr.hrAt60Bpm, 144);
    assert.equal(hrr.dropBpm, 32);
    assert.equal(hrr.fonte, 'ble');
    assert.equal(hrr.protocolo, 'ativo');

    // RMSSD with +/- 20% median artifact filter:
    // Clean series alternating 980 / 1020 ms -> successive diff = 40 ms -> RMSSD = 40.0 ms
    // Inject two artifacts: 450 ms (ectopic) and 1600 ms (missed beat)
    const rrList = [980, 1020, 450, 980, 1020, 1600, 980, 1020];
    const rmssdRes = sb.computeRmssdFromRR(rrList);
    assert.equal(rmssdRes.available, true);
    assert.equal(rmssdRes.rejectedCount, 2);
    assert.equal(rmssdRes.validCount, 6);
    assert.equal(rmssdRes.rmssd, 40);
    assert.ok(Math.abs(rmssdRes.lnRmssd - Math.log(40)) < 0.01);
  });

  // 9.4 IndexedDB v1 -> v2 upgrade + 90-day retention pruning
  test('Onda 9 (9.4): IndexedDB upgrades v1 -> v2 with hr_sessions store and prunes sessions > 90 days', async () => {
    const stores = new Map([['snapshots', new Map()]]);
    const createdIndexes = [];
    const fakeDb = {
      objectStoreNames: { contains: (name) => stores.has(name) },
      createObjectStore: (name) => {
        stores.set(name, new Map());
        return {
          createIndex: (idxName, keyPath) => createdIndexes.push({ name, idxName, keyPath })
        };
      },
      transaction: (storeName) => {
        const map = stores.get(storeName) || new Map();
        /** @type {{ oncomplete: (() => void) | null, onerror: ((e?: any) => void) | null, objectStore: () => any }} */
        const tx = {
          oncomplete: null,
          onerror: null,
          objectStore: () => ({
            put: (val, key) => {
              const k = key !== undefined ? key : val.id;
              map.set(k, val);
              setTimeout(() => { if (tx.oncomplete) tx.oncomplete(); }, 0);
            },
            getAll: () => {
              /** @type {{ result: any[], onsuccess: (() => void) | null, onerror: ((e?: any) => void) | null }} */
              const req = { result: [...map.values()], onsuccess: null, onerror: null };
              setTimeout(() => { if (req.onsuccess) req.onsuccess(); }, 0);
              return req;
            },
            delete: (k) => {
              map.delete(k);
              setTimeout(() => { if (tx.oncomplete) tx.oncomplete(); }, 0);
            }
          })
        };
        return tx;
      }
    };

    let openedVersion = 0;
    const fakeIndexedDB = {
      open: (_name, version) => {
        openedVersion = version;
        /** @type {{ onupgradeneeded: ((e: any) => void) | null, onsuccess: ((e: any) => void) | null, onerror: ((e: any) => void) | null }} */
        const req = { onupgradeneeded: null, onsuccess: null, onerror: null };
        setTimeout(() => {
          if (!stores.has('hr_sessions') && req.onupgradeneeded) {
            req.onupgradeneeded({ target: { result: fakeDb } });
          }
          if (req.onsuccess) req.onsuccess({ target: { result: fakeDb } });
        }, 0);
        return req;
      }
    };

    const sb = loadTelemetrySandbox({ indexedDB: fakeIndexedDB });
    const now = Date.now();
    const oldTs = now - 95 * 86400000;
    const freshTs = now - 10 * 86400000;

    // Trigger v1 -> v2 upgrade via saveHrSessionToIDB
    await sb.saveHrSessionToIDB({ id: 'fresh-10d', mode: 'z2', startedAt: freshTs, samples: [{ ts: freshTs, bpm: 138 }] });
    // Seed an expired 95-day record directly into hr_sessions to verify pruneOldHrSessionsIDB
    const hrStore = stores.get('hr_sessions');
    assert.ok(hrStore, 'hr_sessions store must exist after v2 upgrade');
    hrStore.set('old-95d', { id: 'old-95d', mode: '4x4', startedAt: oldTs, samples: [{ ts: oldTs, bpm: 160 }] });

    assert.equal(openedVersion, 2);
    assert.equal(stores.has('snapshots'), true);
    assert.equal(stores.has('hr_sessions'), true);
    assert.equal(createdIndexes.some(i => i.idxName === 'by_startedAt'), true);

    const pruned = await sb.pruneOldHrSessionsIDB(90, now);
    assert.equal(pruned, 1);
    const remaining = await sb.loadHrSessionsFromIDB();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, 'fresh-10d');
  });

  // 9.5 Auto-fill BLE metadata in 4x4 & Z2 payloads (Fonte FC = ble, editable fallback = manual)
  test('Onda 9 (9.5): BLE telemetry populates Schema v3 4x4 and Z2 payloads with Fonte FC = ble', () => {
    const inputs = {
      hiitDate: { value: '2026-12-26' },
      hiitSpeedTiro: { value: '12.0' },
      hiitSpeedDesc: { value: '6.0' },
      hiitFcMedia: { value: '164' },
      hiitFcFinal: { value: '175' },
      hiitHrr60: { value: '142' },
      hiitNotes: { value: 'Esteira 1%' },
      z2Date: { value: '2026-12-26' },
      z2Dist: { value: '5.0' },
      z2Speed: { value: '10.4' },
      z2Fc: { value: '140' },
      z2FcMax: { value: '147' },
      z2FcFirstHalf: { value: '138' },
      z2FcSecondHalf: { value: '142' },
      z2Notes: { value: '[Esteira 1%] Limpa' }
    };
    const sb = loadTelemetrySandbox({
      document: { getElementById: (id) => inputs[id] || null }
    });

    vm.runInNewContext(`
      appState.liveBleTelemetry = {
        hiit: { hrSource: 'ble', hrr60Fonte: 'ble', hrr60Protocolo: 'ativo', fcPico: 178, intervalPeaks: '170|172|175|178', timeAbove85s: 960 },
        z2: { hrSource: 'ble', timeInZoneSec: 1620 }
      };
    `, sb);

    const hiitPayload = sb.buildPayloadForTarget('4x4', { schemaVersion: '3.0.0' });
    const hiitRow = hiitPayload.rows.hiit4x4[0];
    assert.equal(hiitRow[6], 178); // FC pico
    assert.equal(hiitRow[9], 'ble'); // HRR60 fonte
    assert.equal(hiitRow[11], '170|172|175|178'); // Picos por tiro
    assert.equal(hiitRow[12], 960); // Tempo >= 85% FCmax (s)
    assert.equal(hiitRow[13], 'ble'); // Fonte FC

    const z2Payload = sb.buildPayloadForTarget('z2', { schemaVersion: '3.0.0' });
    const z2Row = z2Payload.rows.zona2[0];
    assert.equal(z2Row[11], 1620); // Tempo em zona (s)
    assert.equal(z2Row[12], 'ble'); // Fonte FC

    // Without BLE telemetry, defaults to manual
    vm.runInNewContext('appState.liveBleTelemetry = { hiit: null, z2: null };', sb);
    const manualHiit = sb.buildPayloadForTarget('4x4', { schemaVersion: '3.0.0' });
    assert.equal(manualHiit.rows.hiit4x4[0][9], 'manual');
    assert.equal(manualHiit.rows.hiit4x4[0][13], 'manual');
  });

  // 9.6 Weekly Activity Rings (default 2x strength, 1x HIIT, 150 min Z2 + custom profile targets)
  test('Onda 9 (9.6): Weekly Activity Rings aggregate trailing 7 days against configurable targets', () => {
    const sb = loadTelemetrySandbox();
    const data = {
      hypertrophySessions: [
        { dateISO: '2026-12-22', sets: [{ machine: 'Leg press', weight: 80, reps: 10 }] },
        { dateISO: '2026-12-25', sets: [{ machine: 'Chest press', weight: 55, reps: 10 }] },
        { dateISO: '2026-12-10', sets: [{ machine: 'Arm curl', weight: 30, reps: 10 }] } // older than 7d
      ],
      hiitSessions: [
        { dateISO: '2026-12-24', speedTiro: 12.0 }
      ],
      z2Sessions: [
        { dateISO: '2026-12-21', dist: 10, speed: 10, timeMin: 60 },
        { dateISO: '2026-12-23', dist: 10, speed: 10, timeMin: 60 },
        { dateISO: '2026-12-26', dist: 5, speed: 10, timeMin: 30 }
      ]
    };

    const resDefault = sb.computeWeeklyRingsSummary(data, null, '2026-12-26');
    assert.equal(resDefault.forcaCount, 2);
    assert.equal(resDefault.forcaTarget, 2);
    assert.equal(resDefault.hiitCount, 1);
    assert.equal(resDefault.hiitTarget, 1);
    assert.equal(resDefault.z2Minutes, 150);
    assert.equal(resDefault.z2MinTarget, 150);
    assert.equal(resDefault.closedCount, 3);

    const resCustom = sb.computeWeeklyRingsSummary(data, { weeklyForcaTarget: 3, weeklyHiitTarget: 2, weeklyZ2MinTarget: 180 }, '2026-12-26');
    assert.equal(resCustom.closedCount, 0);
    assert.equal(resCustom.forcaTarget, 3);
    assert.equal(resCustom.z2MinTarget, 180);
  });

  // 9.7 VO2max FRIEND 2022 primary-source reference points (Kaminsky et al., Mayo Clin Proc 2022)
  test('Onda 9 (9.7): FRIEND 2022 VO2max percentiles match Kaminsky et al. 2022 published reference points', () => {
    const sb = loadTelemetrySandbox();
    const hrSrc = readSrc('src/core/hr-analytics.js');
    assert.ok(hrSrc.includes('10.1016/j.mayocp.2021.08.020'), 'Primary source DOI must be cited in hr-analytics.js');

    // Point 1: Men 20-29 P50 = 46.5 mL/kg/min
    const m25 = sb.lookupFriend2022Vo2Percentile(46.5, 25, 'M');
    assert.equal(m25.available, true);
    assert.equal(m25.percentile, 50);
    assert.equal(m25.ageGroup, '20\u201329');

    // Point 2: Men 40-49 P90 = 50.8 mL/kg/min
    const m45 = sb.lookupFriend2022Vo2Percentile(50.8, 45, 'M');
    assert.equal(m45.percentile, 90);
    assert.equal(m45.medianRef, 35.3);

    // Point 3: Women 30-39 P50 = 28.3 mL/kg/min
    const f35 = sb.lookupFriend2022Vo2Percentile(28.3, 35, 'F');
    assert.equal(f35.percentile, 50);
    assert.equal(f35.sex, 'F');

    // Point 4: Women 40-49 P90 = 37.8 mL/kg/min
    const f45 = sb.lookupFriend2022Vo2Percentile(37.8, 45, 'F');
    assert.equal(f45.percentile, 90);
  });

  // 9.8 Morning Readiness (Prontidao): 7-day ln(RMSSD) baseline +/- 0.5 SD + subjective markers + payload
  test('Onda 9 (9.8): Morning Readiness evaluates 7-day ln(RMSSD) baseline +/- 0.5 SD and builds Prontidao payload', () => {
    const sb = loadTelemetrySandbox();
    const history = [
      { dateISO: '2026-12-20', rmssd: 58 },
      { dateISO: '2026-12-21', rmssd: 62 },
      { dateISO: '2026-12-22', rmssd: 60 },
      { dateISO: '2026-12-23', rmssd: 61 },
      { dateISO: '2026-12-24', rmssd: 59 },
      { dateISO: '2026-12-25', rmssd: 60 }
    ];

    // Normal morning reading -> green
    const green = sb.computeMorningReadinessStatus(history, {
      dateISO: '2026-12-26', rmssd: 61, restingHr: 55, sleepHours: 7.5, sleepQuality: 4, soreness: 2, energy: 4
    });
    assert.equal(green.status, 'verde');
    assert.equal(green.baselineCount, 6);
    assert.ok(green.swcLow < green.baselineMean && green.swcHigh > green.baselineMean);

    // Suppressed ln(RMSSD) + poor sleep + high soreness -> attention (red)
    const alert = sb.computeMorningReadinessStatus(history, {
      dateISO: '2026-12-26', rmssd: 34, restingHr: 64, sleepHours: 5.0, sleepQuality: 2, soreness: 4, energy: 2
    });
    assert.equal(alert.status, 'atencao');
    assert.ok(!/prev[e\u00ea]\s+les|risco\s+de\s+les/i.test(alert.summary), 'Must never claim injury prediction');

    // Payload builder for Prontidao v3 table
    const payload = sb.buildPayloadForTarget('prontidao', {
      schemaVersion: '3.0.0',
      readinessDraft: {
        dateISO: '2026-12-26', restingHr: 55, rmssd: 61.2, sleepHours: 7.5, sleepQuality: 4, soreness: 2, energy: 4
      }
    });
    assert.equal(payload.target, 'prontidao');
    assert.equal(payload.sheet, 'Prontidao');
    assert.equal(payload.rows.prontidao.length, 1);
    assert.equal(payload.rows.prontidao[0].length, 8);
    assert.equal(payload.rows.prontidao[0][2], 55);
    assert.equal(payload.rows.prontidao[0][3], 61.2);
  });
}
