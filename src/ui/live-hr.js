// @ts-check
// PulseLift 40 - Live BLE Heart Rate Telemetry & Optional Morning Readiness UI (Onda 9.3 / 9.5 / 9.8)

/** @type {any} */
let bleHrControllerInstance = null;
/** @type {'ativo' | 'passivo'} */
let liveHrrProtocol = 'ativo';

/** @returns {'ativo' | 'passivo'} */
function getLiveHrrProtocol() {
  return liveHrrProtocol === 'passivo' ? 'passivo' : 'ativo';
}

/** @param {string} proto */
function setLiveHrrProtocol(proto) {
  liveHrrProtocol = proto === 'passivo' ? 'passivo' : 'ativo';
  renderLiveHrPanel();
  if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
}
/** @type {LiveHrState} */
let liveHrState = {
  status: 'idle',
  deviceName: '',
  currentBpm: null,
  startedAt: null,
  samples: [],
  rrIntervalsMs: [],
  intervalMarks: [],
  effortEndTs: null,
  hrr60State: 'idle', // 'idle' | 'measuring' | 'ready'
  hrr60Result: null,
  hrr60Timer: null,
  morningCaptureActive: false,
  morningSamples: [],
  morningRrMs: [],
  morningTimer: null
};

/** @param {number | null} bpm @param {{ z2Min: number, z2Max: number, hiitMin: number, maxHr?: number }} zones */
function classifyCurrentHrZone(bpm, zones) {
  if (bpm === null || !Number.isFinite(bpm) || bpm <= 0) {
    return { label: 'Aguardando sinal', cls: 'bg-white/10 text-zinc-300 border-white/15' };
  }
  if (bpm >= zones.hiitMin) {
    return { label: '4x4 ≥85%', cls: 'bg-ringMove/20 text-ringMoveText border-ringMove/40' };
  }
  if (bpm > zones.z2Max) {
    return { label: 'Transição', cls: 'bg-iosAmber/20 text-iosAmber border-iosAmber/40' };
  }
  if (bpm >= zones.z2Min) {
    return { label: 'Zona 2', cls: 'bg-ringStand/20 text-ringStand border-ringStand/40' };
  }
  return { label: 'Abaixo Z2', cls: 'bg-white/10 text-zinc-300 border-white/15' };
}

function getOrCreateBleHrController() {
  if (bleHrControllerInstance) return bleHrControllerInstance;
  bleHrControllerInstance = createBleHrController({
    onStatusChange: (status, info) => {
      liveHrState.status = status;
      if (info && info.deviceName) liveHrState.deviceName = info.deviceName;
      if (status === 'connected') {
        if (!liveHrState.startedAt) liveHrState.startedAt = Date.now();
        if (typeof requestWakeLock === 'function') requestWakeLock();
      }
      renderLiveHrPanel();
    },
    onMeasurement: (m) => {
      const ts = Number(m.ts) || Date.now();
      liveHrState.currentBpm = m.bpm;
      if (!liveHrState.startedAt) liveHrState.startedAt = ts;
      liveHrState.samples.push({ ts, bpm: m.bpm });
      if (Array.isArray(m.rrIntervalsMs) && m.rrIntervalsMs.length > 0) {
        for (let i = 0; i < m.rrIntervalsMs.length; i++) {
          liveHrState.rrIntervalsMs.push(m.rrIntervalsMs[i]);
        }
      }
      if (liveHrState.morningCaptureActive) {
        liveHrState.morningSamples.push({ ts, bpm: m.bpm });
        if (Array.isArray(m.rrIntervalsMs) && m.rrIntervalsMs.length > 0) {
          for (let i = 0; i < m.rrIntervalsMs.length; i++) {
            liveHrState.morningRrMs.push(m.rrIntervalsMs[i]);
          }
        }
        updateMorningReadinessLiveDisplay();
      }
      if (liveHrState.hrr60State === 'measuring' && liveHrState.effortEndTs && ts >= (liveHrState.effortEndTs + 60000)) {
        finalizeAutoHrr60Capture();
      }
      renderLiveHrPanel();
    },
    onError: (err) => {
      const msg = (err && err.message) ? String(err.message) : 'Falha na conexão Bluetooth.';
      if (!/cancel|aborted/i.test(msg) && typeof showToast === 'function') {
        showToast(`Bluetooth HR: ${msg}`);
      }
      renderLiveHrPanel();
    }
  });
  return bleHrControllerInstance;
}

async function connectBleHeartRate() {
  const ctrl = getOrCreateBleHrController();
  const ok = await ctrl.connect();
  if (ok && typeof showToast === 'function') {
    showToast(`Cinta FC conectada (${liveHrState.deviceName || 'BLE HR'}).`);
  }
}

async function disconnectBleHeartRate() {
  if (liveHrState.hrr60Timer) {
    clearTimeout(liveHrState.hrr60Timer);
    liveHrState.hrr60Timer = null;
  }
  if (bleHrControllerInstance) {
    await bleHrControllerInstance.disconnect();
  }
  liveHrState.status = 'idle';
  liveHrState.hrr60State = 'idle';
  renderLiveHrPanel();
}

function markNextHiitInterval() {
  if (liveHrState.status !== 'connected' && liveHrState.samples.length === 0) return;
  const ts = Date.now();
  liveHrState.intervalMarks.push(ts);
  if (typeof showToast === 'function') {
    showToast(`Tiro ${liveHrState.intervalMarks.length} marcado.`);
  }
  renderLiveHrPanel();
}

function startAutoHrr60Capture() {
  if (liveHrState.samples.length === 0) {
    if (typeof showToast === 'function') showToast('Aguardando leituras da cinta FC.');
    return;
  }
  if (liveHrState.hrr60Timer) {
    clearTimeout(liveHrState.hrr60Timer);
    liveHrState.hrr60Timer = null;
  }
  liveHrState.effortEndTs = Date.now();
  liveHrState.hrr60State = 'measuring';
  liveHrState.hrr60Result = null;
  if (typeof requestWakeLock === 'function') requestWakeLock();

  // Single passive timeout (never setInterval, no countdown UI, no Audio API)
  liveHrState.hrr60Timer = setTimeout(() => {
    finalizeAutoHrr60Capture();
  }, 60000);

  renderLiveHrPanel();
}

function finalizeAutoHrr60Capture() {
  if (liveHrState.hrr60Timer) {
    clearTimeout(liveHrState.hrr60Timer);
    liveHrState.hrr60Timer = null;
  }
  if (!liveHrState.effortEndTs) return null;
  const result = computeAutoHrr60(liveHrState.samples, liveHrState.effortEndTs);
  liveHrState.hrr60Result = result;
  liveHrState.hrr60State = result.available ? 'ready' : 'idle';
  if (result.available) {
    const fcFinalEl = getInputEl('hiitFcFinal');
    const hrr60El = getInputEl('hiitHrr60');
    if (fcFinalEl && result.peakEndBpm) fcFinalEl.value = String(result.peakEndBpm);
    if (hrr60El && result.hrAt60Bpm) hrr60El.value = String(result.hrAt60Bpm);
    if (!appState.liveBleTelemetry) appState.liveBleTelemetry = { hiit: null, z2: null };
    appState.liveBleTelemetry.hiit = {
      ...(appState.liveBleTelemetry.hiit || {}),
      hrr60Fonte: 'ble',
      hrSource: 'ble',
      fcPico: result.peakEndBpm
    };
    if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
    if (typeof showToast === 'function') {
      showToast(`HRR60 medido via BLE: queda de ${result.dropBpm} bpm.`);
    }
  }
  renderLiveHrPanel();
  return result;
}

async function finishLiveBleSessionAndAutoFill() {
  const mode = appState.cardioMode === 'z2' ? 'z2' : '4x4';
  const zones = typeof computeKarvonenZones === 'function' ? computeKarvonenZones(getUserProfile()) : { z2Min: 134, z2Max: 147, hiitMin: 157 };
  const zoneSummary = computeHrZoneSummary(liveHrState.samples, zones);
  if (zoneSummary.sampleCount === 0) {
    if (typeof showToast === 'function') showToast('Nenhuma amostra de FC coletada nesta sessão.');
    return null;
  }

  const halfInfo = computeHalfSessionHr(liveHrState.samples);
  const marks = liveHrState.intervalMarks.length > 0
    ? liveHrState.intervalMarks
    : (liveHrState.startedAt ? [liveHrState.startedAt] : []);
  const peaksInfo = computeIntervalPeaks(liveHrState.samples, marks, liveHrState.effortEndTs || Date.now());
  const hrr = liveHrState.hrr60Result && liveHrState.hrr60Result.available
    ? liveHrState.hrr60Result
    : (liveHrState.effortEndTs ? computeAutoHrr60(liveHrState.samples, liveHrState.effortEndTs) : null);

  if (!appState.liveBleTelemetry) appState.liveBleTelemetry = { hiit: null, z2: null };

  if (mode === '4x4') {
    const fcMediaEl = getInputEl('hiitFcMedia');
    const fcFinalEl = getInputEl('hiitFcFinal');
    const hrr60El = getInputEl('hiitHrr60');
    if (fcMediaEl && zoneSummary.avgHr) fcMediaEl.value = String(zoneSummary.avgHr);
    if (fcFinalEl) {
      const finalVal = (hrr && hrr.peakEndBpm) ? hrr.peakEndBpm : zoneSummary.maxHr;
      if (finalVal) fcFinalEl.value = String(finalVal);
    }
    if (hrr60El && hrr && hrr.available && hrr.hrAt60Bpm) {
      hrr60El.value = String(hrr.hrAt60Bpm);
    }
    appState.liveBleTelemetry.hiit = {
      hrSource: 'ble',
      hrr60Fonte: (hrr && hrr.available) ? 'ble' : 'manual',
      hrr60Protocolo: getLiveHrrProtocol(),
      fcPico: zoneSummary.maxHr,
      intervalPeaks: peaksInfo.serialized,
      timeAbove85s: zoneSummary.timeAbove85Sec
    };
    appState.hiitDirty = true;
    if (typeof updateHiitAnalysis === 'function') updateHiitAnalysis();
  } else {
    const z2FcEl = getInputEl('z2Fc');
    const z2FcMaxEl = getInputEl('z2FcMax');
    const z2Fc1El = getInputEl('z2FcFirstHalf');
    const z2Fc2El = getInputEl('z2FcSecondHalf');
    if (z2FcEl && zoneSummary.avgHr) z2FcEl.value = String(zoneSummary.avgHr);
    if (z2FcMaxEl && zoneSummary.maxHr) z2FcMaxEl.value = String(zoneSummary.maxHr);
    if (z2Fc1El && halfInfo.fcFirstHalf) z2Fc1El.value = String(halfInfo.fcFirstHalf);
    if (z2Fc2El && halfInfo.fcSecondHalf) z2Fc2El.value = String(halfInfo.fcSecondHalf);
    appState.liveBleTelemetry.z2 = {
      hrSource: 'ble',
      timeInZoneSec: zoneSummary.timeInZ2Sec
    };
    if (typeof updateZ2Analysis === 'function') updateZ2Analysis();
  }

  const sessionRecord = {
    id: generateUUIDv4(),
    mode,
    dateISO: getInputVal(mode === 'z2' ? 'z2Date' : 'hiitDate') || getLocalISODate(),
    startedAt: liveHrState.startedAt || Date.now(),
    endedAt: Date.now(),
    deviceName: liveHrState.deviceName || 'Cinta FC',
    samples: liveHrState.samples.slice(),
    rrIntervalsMs: liveHrState.rrIntervalsMs.slice(),
    intervalMarks: liveHrState.intervalMarks.slice(),
    effortEndTs: liveHrState.effortEndTs,
    summary: {
      zoneSummary,
      halfInfo,
      peaksInfo,
      hrr
    }
  };
  if (typeof saveHrSessionToIDB === 'function') {
    await saveHrSessionToIDB(sessionRecord);
  }
  if (typeof syncState === 'function') syncState(true);
  if (typeof showToast === 'function') {
    showToast('Campos preenchidos via Bluetooth HR (editáveis). Revise e confirme para salvar.');
  }
  renderLiveHrPanel();
  return sessionRecord;
}

function resetLiveBleSession() {
  if (liveHrState.hrr60Timer) {
    clearTimeout(liveHrState.hrr60Timer);
    liveHrState.hrr60Timer = null;
  }
  liveHrState.startedAt = null;
  liveHrState.samples = [];
  liveHrState.rrIntervalsMs = [];
  liveHrState.intervalMarks = [];
  liveHrState.effortEndTs = null;
  liveHrState.hrr60State = 'idle';
  liveHrState.hrr60Result = null;
  renderLiveHrPanel();
}

function renderLiveHrPanel() {
  const mount = document.getElementById('liveHrPanelMount');
  if (!mount) return;

  const supported = isWebBluetoothSupported();
  const profile = typeof getUserProfile === 'function' ? getUserProfile() : { maxHr: 185 };
  const zones = typeof computeKarvonenZones === 'function' ? computeKarvonenZones(profile) : { z2Min: 134, z2Max: 147, hiitMin: 157, maxHr: 185 };

  if (!supported) {
    mount.innerHTML = `
      <div class="bg-iosCard rounded-2xl px-3 py-2.5 border border-white/10 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <i data-lucide="bluetooth" class="w-4 h-4 text-zinc-400 shrink-0"></i>
          <div class="min-w-0">
            <div class="text-xs font-bold text-zinc-200 truncate">Telemetria Bluetooth HR (Chrome Android)</div>
            <div class="text-[11px] text-zinc-400">Navegador sem Web Bluetooth • Fluxo manual 100% ativo.</div>
          </div>
        </div>
        <span class="text-[11px] font-mono px-2 py-0.5 rounded-lg bg-white/5 text-zinc-300 border border-white/10 shrink-0">Manual</span>
      </div>
    `;
    safeCreateIcons();
    return;
  }

  const isConnected = liveHrState.status === 'connected';
  const isBusy = liveHrState.status === 'connecting' || liveHrState.status === 'reconnecting';
  const bpm = liveHrState.currentBpm;
  const pctMax = (bpm !== null && Number.isFinite(bpm) && zones.maxHr > 0) ? Math.round((bpm / zones.maxHr) * 100) : null;
  const zoneInfo = classifyCurrentHrZone(bpm, zones);
  const mode = appState.cardioMode === 'z2' ? 'z2' : '4x4';
  const isMeasuringHrr = liveHrState.hrr60State === 'measuring';
  const hrrReadyResult = (liveHrState.hrr60State === 'ready' && liveHrState.hrr60Result && liveHrState.hrr60Result.available)
    ? liveHrState.hrr60Result
    : null;

  const statusText = isConnected
    ? `Conectado • ${escapeHtml(liveHrState.deviceName || 'Cinta FC')}`
    : (liveHrState.status === 'reconnecting'
      ? 'Reconectando cinta FC…'
      : (liveHrState.status === 'connecting' ? 'Conectando…' : 'Cinta BLE 0x180D pronta'));

  mount.innerHTML = `
    <div id="liveHrPanelCard" class="bg-iosCard rounded-2xl p-3 border border-white/10 space-y-2.5">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 min-w-0">
          <i data-lucide="bluetooth" class="w-4 h-4 ${isConnected ? 'text-ringStand' : 'text-zinc-300'} shrink-0"></i>
          <div class="min-w-0">
            <div class="text-xs font-bold text-white truncate">Cinta FC ao Vivo (BLE)</div>
            <div id="liveHrStatusText" class="text-[11px] font-mono text-zinc-400 truncate">${statusText}</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${isConnected
            ? `<button type="button" id="btnBleDisconnect" data-act="disconnectBleHeartRate" class="px-3 py-2 rounded-xl bg-iosInput hover:bg-zinc-700 text-xs font-bold text-zinc-200 transition-ui active:scale-[0.97]">Desconectar</button>`
            : `<button type="button" id="btnBleConnect" ${isBusy ? 'disabled' : ''} data-act="connectBleHeartRate" class="px-3 py-2 rounded-xl bg-ringStand text-black text-xs font-extrabold transition-ui active:scale-[0.97] flex items-center gap-1.5"><i data-lucide="bluetooth" class="w-3.5 h-3.5"></i><span>Conectar Cinta FC</span></button>`
          }
        </div>
      </div>

      ${(isConnected || liveHrState.samples.length > 0) ? `
        <div class="bg-black/60 rounded-xl p-3 border border-white/10 flex items-center justify-between gap-3">
          <div class="flex items-baseline gap-2">
            <span id="liveHrBpmValue" aria-live="polite" class="text-3xl font-black font-mono tabular-nums text-white">${Number.isFinite(bpm) ? bpm : '—'}</span>
            <span class="text-xs font-mono font-bold text-zinc-400">bpm</span>
          </div>
          <div class="text-right space-y-1">
            <span id="liveHrZoneBadge" class="inline-block px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border ${zoneInfo.cls}">${escapeHtml(zoneInfo.label)}</span>
            <div id="liveHrPctMax" class="text-xs font-mono font-bold text-zinc-300 tabular-nums">${pctMax !== null ? `${pctMax}% FCmáx` : '— % FCmáx'}</div>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-400 flex-wrap">
          <span>Amostras: <strong class="text-white tabular-nums">${liveHrState.samples.length}</strong>${mode === '4x4' ? ` • Tiros: <strong class="text-white tabular-nums">${liveHrState.intervalMarks.length}</strong>` : ''}</span>
          <div class="flex items-center gap-1.5">
            ${mode === '4x4' ? `
              <div class="inline-flex bg-black/60 p-0.5 rounded-lg" role="group" aria-label="Protocolo HRR60">
                <button type="button" data-act="setLiveHrrProtocol" data-arg="ativo" class="px-2 py-1 rounded text-[11px] font-mono font-bold ${getLiveHrrProtocol() === 'ativo' ? 'bg-iosInput text-ringStand' : 'text-zinc-400'}">Ativo</button>
                <button type="button" data-act="setLiveHrrProtocol" data-arg="passivo" class="px-2 py-1 rounded text-[11px] font-mono font-bold ${getLiveHrrProtocol() === 'passivo' ? 'bg-iosInput text-iosAmber' : 'text-zinc-400'}">Passivo</button>
              </div>
            ` : ''}
            <span id="liveHrr60Status" aria-live="polite" class="${isMeasuringHrr ? 'text-ringStand font-bold' : (hrrReadyResult ? 'text-iosEmerald font-bold' : 'text-zinc-400')}">
              ${isMeasuringHrr ? 'HRR60: Medindo…' : (hrrReadyResult ? `HRR60 pronto (-${hrrReadyResult.dropBpm} bpm)` : 'HRR60: pronto para marcar')}
            </span>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          ${mode === '4x4' ? `
            <button type="button" id="btnBleNextInterval" data-act="markNextHiitInterval" class="py-2.5 px-3 rounded-xl bg-iosInput hover:bg-zinc-700 text-xs font-bold text-white border border-white/10 transition-ui active:scale-[0.97]">Próximo tiro</button>
            <button type="button" id="btnBleEffortEnd" data-act="startAutoHrr60Capture" class="py-2.5 px-3 rounded-xl bg-iosAmber/20 hover:bg-iosAmber/30 text-xs font-bold text-iosAmber border border-iosAmber/40 transition-ui active:scale-[0.97]">Fim do esforço</button>
          ` : ''}
          <button type="button" id="btnBleAutoFill" data-act="finishLiveBleSessionAndAutoFill" class="py-2.5 px-3 rounded-xl bg-iosEmerald text-black text-xs font-extrabold transition-ui active:scale-[0.97] ${mode === '4x4' ? 'col-span-2 sm:col-span-1' : 'col-span-2 sm:col-span-3'}">Parar Cinta e Preencher</button>
        </div>
      ` : ''}
    </div>
  `;
  safeCreateIcons(mount);
}

// =========================================================================
// 9.8 PRONTIDAO MATINAL OPCIONAL (1 min RMSSD BLE ou manual + sono/dor/energia)
// =========================================================================

function openMorningReadinessModal() {
  const dlg = getDialogEl('morningReadinessModal');
  if (!dlg) return;
  renderMorningReadinessModalBody();
  try {
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  } catch (e) {
    dlg.setAttribute('open', '');
  }
}

function closeMorningReadinessModal() {
  stopMorningRmssdCapture(false);
  const dlg = getDialogEl('morningReadinessModal');
  if (!dlg) return;
  try {
    if (typeof dlg.close === 'function' && dlg.open) {
      dlg.close();
    } else {
      dlg.removeAttribute('open');
    }
  } catch (e) {
    dlg.removeAttribute('open');
  }
}

function startMorningRmssdCapture() {
  if (!isWebBluetoothSupported()) {
    if (typeof showToast === 'function') showToast('Web Bluetooth indisponível. Preencha RMSSD e FC repouso manualmente.');
    return;
  }
  if (liveHrState.status !== 'connected') {
    connectBleHeartRate().then(() => {
      if (liveHrState.status === 'connected') startMorningRmssdCapture();
    });
    return;
  }
  stopMorningRmssdCapture(false);
  liveHrState.morningCaptureActive = true;
  liveHrState.morningSamples = [];
  liveHrState.morningRrMs = [];
  if (typeof requestWakeLock === 'function') requestWakeLock();
  liveHrState.morningTimer = setTimeout(() => {
    stopMorningRmssdCapture(true);
  }, 60000);
  updateMorningReadinessLiveDisplay();
}

function stopMorningRmssdCapture(applyResult = true) {
  if (liveHrState.morningTimer) {
    clearTimeout(liveHrState.morningTimer);
    liveHrState.morningTimer = null;
  }
  const wasActive = liveHrState.morningCaptureActive;
  liveHrState.morningCaptureActive = false;
  if (applyResult && wasActive) {
    const rmssdStats = computeRmssdFromRR(liveHrState.morningRrMs);
    const avgHr = liveHrState.morningSamples.length > 0
      ? Math.round(liveHrState.morningSamples.reduce((a, s) => a + s.bpm, 0) / liveHrState.morningSamples.length)
      : null;
    const hrEl = getInputEl('morningRestingHrInput');
    const rmssdEl = getInputEl('morningRmssdInput');
    if (hrEl && avgHr) hrEl.value = String(avgHr);
    if (rmssdEl && rmssdStats.available && rmssdStats.rmssd !== null) {
      rmssdEl.value = String(rmssdStats.rmssd);
    }
    if (typeof showToast === 'function') {
      showToast(rmssdStats.available ? `Leitura matinal concluída (RMSSD ${rmssdStats.rmssd} ms).` : 'Leitura finalizada (poucos intervalos RR válidos).');
    }
  }
  updateMorningReadinessLiveDisplay();
  updateMorningReadinessPreview();
}

function updateMorningReadinessLiveDisplay() {
  const statusEl = document.getElementById('morningBleStatus');
  if (!statusEl) return;
  if (liveHrState.morningCaptureActive) {
    statusEl.textContent = `Medindo… (${liveHrState.morningRrMs.length} intervalos RR)`;
    statusEl.className = 'text-[11px] font-mono font-bold text-ringStand';
  } else {
    statusEl.textContent = isWebBluetoothSupported()
      ? 'Opcional: 1 min com cinta FC BLE ou preenchimento manual'
      : 'Preenchimento manual opcional (sem cinta BLE)';
    statusEl.className = 'text-[11px] font-mono text-zinc-400';
  }
}

function collectMorningReadinessDraft() {
  const dateISO = getInputVal('morningDateInput') || getLocalISODate();
  /** @param {string} id */
  const numOrNull = (id) => {
    const raw = getInputVal(id);
    if (raw === '') return null;
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : null;
  };
  return {
    dateISO,
    restingHr: numOrNull('morningRestingHrInput'),
    rmssd: numOrNull('morningRmssdInput'),
    sleepHours: numOrNull('morningSleepHoursInput'),
    sleepQuality: numOrNull('morningSleepQualityInput'),
    soreness: numOrNull('morningSorenessInput'),
    energy: numOrNull('morningEnergyInput')
  };
}

function updateMorningReadinessPreview() {
  const box = document.getElementById('morningReadinessStatusBox');
  if (!box || typeof computeMorningReadinessStatus !== 'function') return;
  const draft = collectMorningReadinessDraft();
  const status = computeMorningReadinessStatus(dashboardData.readinessHistory || [], draft, draft.dateISO);
  const toneCls = {
    emerald: 'bg-iosEmerald/15 border-iosEmerald/40 text-iosEmerald',
    amber: 'bg-iosAmber/15 border-iosAmber/40 text-iosAmber',
    red: 'bg-ringMove/15 border-ringMove/40 text-ringMoveText',
    neutral: 'bg-white/5 border-white/10 text-zinc-300'
  }[status.tone] || 'bg-white/5 border-white/10 text-zinc-300';

  box.className = `p-2.5 rounded-xl border ${toneCls} space-y-1`;
  box.innerHTML = `
    <div class="text-[11px] font-bold uppercase tracking-wider">${escapeHtml(status.label)}</div>
    <p class="text-xs text-zinc-200 leading-snug">${escapeHtml(status.summary)}</p>
  `;
}

function renderMorningReadinessModalBody() {
  const container = document.getElementById('morningReadinessBody');
  if (!container) return;
  const todayISO = getLocalISODate();
  const bleOk = isWebBluetoothSupported();
  container.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <label for="morningDateInput" class="text-[11px] font-bold uppercase text-zinc-300">Data da Leitura</label>
        <input type="date" id="morningDateInput" value="${escapeHtml(todayISO)}" data-chg="updateMorningReadinessPreview" class="bg-iosInput text-xs font-mono font-semibold text-white rounded-xl px-2.5 py-2 border border-white/10" />
      </div>

      ${bleOk ? `
        <div class="bg-black/50 rounded-xl p-2.5 border border-white/10 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-white">Captura RMSSD (1 min BLE)</div>
            <div id="morningBleStatus" aria-live="polite" class="text-[11px] font-mono text-zinc-400">Opcional: 1 min com cinta FC BLE ou preenchimento manual</div>
          </div>
          <button type="button" id="btnMorningBleCapture" data-act="startMorningRmssdCapture" class="px-3 py-2 rounded-xl bg-ringStand text-black text-xs font-extrabold shrink-0">Medir 1 min</button>
        </div>
      ` : `<div id="morningBleStatus" class="text-[11px] font-mono text-zinc-400">Preenchimento manual opcional (sem cinta BLE)</div>`}

      <div class="grid grid-cols-2 gap-2">
        <div>
          <label for="morningRestingHrInput" class="text-[11px] font-bold text-zinc-300 block mb-0.5">FC Repouso (bpm)</label>
          <input type="number" inputmode="numeric" id="morningRestingHrInput" min="30" max="120" step="1" placeholder="56" data-inp="updateMorningReadinessPreview" class="w-full bg-iosInput text-center font-mono font-bold text-sm py-2.5 rounded-xl border border-white/10 text-white" />
        </div>
        <div>
          <label for="morningRmssdInput" class="text-[11px] font-bold text-zinc-300 block mb-0.5">RMSSD (ms)</label>
          <input type="number" inputmode="decimal" id="morningRmssdInput" min="5" max="250" step="0.1" placeholder="52.4" data-inp="updateMorningReadinessPreview" class="w-full bg-iosInput text-center font-mono font-bold text-sm py-2.5 rounded-xl border border-white/10 text-white" />
        </div>
        <div>
          <label for="morningSleepHoursInput" class="text-[11px] font-bold text-zinc-300 block mb-0.5">Sono (h)</label>
          <input type="number" inputmode="decimal" id="morningSleepHoursInput" min="0" max="16" step="0.5" placeholder="7.5" data-inp="updateMorningReadinessPreview" class="w-full bg-iosInput text-center font-mono font-bold text-sm py-2.5 rounded-xl border border-white/10 text-white" />
        </div>
        <div>
          <label for="morningSleepQualityInput" class="text-[11px] font-bold text-zinc-300 block mb-0.5">Qualidade Sono (1–5)</label>
          <input type="number" inputmode="numeric" id="morningSleepQualityInput" min="1" max="5" step="1" placeholder="4" data-inp="updateMorningReadinessPreview" class="w-full bg-iosInput text-center font-mono font-bold text-sm py-2.5 rounded-xl border border-white/10 text-white" />
        </div>
        <div>
          <label for="morningSorenessInput" class="text-[11px] font-bold text-zinc-300 block mb-0.5">Dor Muscular (1–5)</label>
          <input type="number" inputmode="numeric" id="morningSorenessInput" min="1" max="5" step="1" placeholder="2" data-inp="updateMorningReadinessPreview" class="w-full bg-iosInput text-center font-mono font-bold text-sm py-2.5 rounded-xl border border-white/10 text-white" />
        </div>
        <div>
          <label for="morningEnergyInput" class="text-[11px] font-bold text-zinc-300 block mb-0.5">Energia (1–5)</label>
          <input type="number" inputmode="numeric" id="morningEnergyInput" min="1" max="5" step="1" placeholder="4" data-inp="updateMorningReadinessPreview" class="w-full bg-iosInput text-center font-mono font-bold text-sm py-2.5 rounded-xl border border-white/10 text-white" />
        </div>
      </div>

      <div id="morningReadinessStatusBox" aria-live="polite"></div>

      <div class="flex items-center justify-end gap-2 pt-1">
        <button type="button" data-act="closeMorningReadinessModal" class="px-4 py-2.5 rounded-xl bg-iosInput text-xs font-semibold text-zinc-200">Fechar</button>
        <button type="button" id="btnFinishProntidao" data-act="saveMorningReadinessEntry" class="px-4 py-2.5 rounded-xl bg-iosEmerald text-black text-xs font-extrabold">Salvar Prontidão</button>
      </div>
    </div>
  `;
  updateMorningReadinessLiveDisplay();
  updateMorningReadinessPreview();
}

async function saveMorningReadinessEntry() {
  if (typeof submitToSheets === 'function') {
    await submitToSheets('prontidao', true);
    closeMorningReadinessModal();
  }
}
