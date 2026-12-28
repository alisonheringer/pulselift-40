// @ts-check
// Session finish modal (sRPE + duration) and v2/v3 payload builders

let activeFinishModalTarget = '';
let activeFinishModalSrpe = null;

function sanitizeSessionMeta(meta) {
  if (!meta || typeof meta !== 'object') {
    return { durationMin: null, srpe: null, load: null, notes: '' };
  }
  const rawDur = meta.durationMin !== undefined && meta.durationMin !== '' && meta.durationMin !== null
    ? Number(meta.durationMin)
    : NaN;
  const durationMin = Number.isFinite(rawDur) && rawDur > 0 ? Math.min(360, Math.round(rawDur)) : null;
  const rawSrpe = meta.srpe !== undefined && meta.srpe !== '' && meta.srpe !== null
    ? Number(meta.srpe)
    : NaN;
  const srpe = Number.isFinite(rawSrpe) && rawSrpe >= 0 && rawSrpe <= 10 ? Math.round(rawSrpe) : null;
  const load = (durationMin !== null && srpe !== null) ? Math.round(durationMin * srpe) : null;
  const notes = String(meta.notes || '').trim().slice(0, 200);
  return { durationMin, srpe, load, notes };
}

function updateFinishModalLoadPreview() {
  const durEl = document.getElementById('finishDurationInput');
  const previewEl = document.getElementById('finishSrpeLoadPreview');
  if (!previewEl) return;
  const meta = sanitizeSessionMeta({
    durationMin: durEl ? durEl.value : '',
    srpe: activeFinishModalSrpe
  });
  if (meta.load !== null) {
    previewEl.textContent = `Carga sRPE: ${meta.load.toLocaleString('pt-BR')} UA (${meta.srpe} × ${meta.durationMin} min)`;
  } else if (meta.srpe !== null) {
    previewEl.textContent = `sRPE ${meta.srpe}/10 • Informe duração para calcular carga`;
  } else if (meta.durationMin !== null) {
    previewEl.textContent = `Duração ${meta.durationMin} min • sRPE opcional`;
  } else {
    previewEl.textContent = 'Opcional: toque no sRPE e duração ou confirme direto';
  }
}

function selectSessionFinishSrpe(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 10) return;
  activeFinishModalSrpe = (activeFinishModalSrpe === num) ? null : num;
  for (let i = 0; i <= 10; i++) {
    const btn = document.getElementById(`finishSrpeBtn-${i}`);
    if (!btn) continue;
    const selected = activeFinishModalSrpe === i;
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    btn.className = selected
      ? 'h-11 rounded-xl font-mono font-extrabold text-xs bg-ringStand/25 text-ringStand border border-ringStand/60 active:scale-[0.97] transition-ui'
      : 'h-11 rounded-xl font-mono font-bold text-xs bg-iosInput text-zinc-200 border border-white/10 hover:bg-zinc-700 active:scale-[0.97] transition-ui';
  }
  updateFinishModalLoadPreview();
}

function stepFinishDuration(delta) {
  const el = document.getElementById('finishDurationInput');
  if (!el) return;
  const curr = parseInt(el.value, 10);
  const base = Number.isFinite(curr) && curr > 0 ? curr : 30;
  const next = Math.max(5, Math.min(360, base + delta));
  el.value = String(next);
  updateFinishModalLoadPreview();
}

function openSessionFinishModal(target) {
  const precheck = buildPayloadForTarget(target);
  if (precheck.error) {
    showToast(precheck.error);
    return;
  }

  activeFinishModalTarget = target;
  activeFinishModalSrpe = null;

  const titleEl = document.getElementById('finishModalTitle');
  const summaryEl = document.getElementById('finishModalSummary');
  const partialEl = document.getElementById('finishModalPartialNotice');
  const durEl = document.getElementById('finishDurationInput');
  const notesEl = document.getElementById('finishSessionNotesInput');

  let defaultDur = '';
  let defaultNotes = '';
  if (target === 'hipertrofia') {
    const { doneSetsCount, totalSetsCount } = getCompletedSetsCount();
    const doneSeries = appState.sets.filter(s => s.completed).length;
    if (titleEl) titleEl.textContent = 'Finalizar Hipertrofia';
    if (summaryEl) summaryEl.textContent = `${doneSetsCount} Set${doneSetsCount > 1 ? 's' : ''} (${doneSeries} séries) prontos para envio.`;
    if (partialEl) {
      if (doneSetsCount > 0 && doneSetsCount < totalSetsCount) {
        partialEl.textContent = `Treino parcial: ${doneSetsCount} de ${totalSetsCount} Sets marcados.`;
        partialEl.classList.remove('hidden');
      } else {
        partialEl.classList.add('hidden');
      }
    }
    if (durEl) durEl.placeholder = '45';
  } else if (target === '4x4') {
    const sp = document.getElementById('hiitSpeedTiro')?.value || '';
    if (titleEl) titleEl.textContent = 'Finalizar 4x4 Norueguês';
    if (summaryEl) summaryEl.textContent = `Protocolo 4x4 (${String(sp).replace('.', ',')} km/h) pronto para envio.`;
    if (partialEl) partialEl.classList.add('hidden');
    if (durEl) durEl.placeholder = '28';
    defaultNotes = (document.getElementById('hiitNotes')?.value || '').trim();
  } else if (target === 'z2') {
    const dist = parseFloat(document.getElementById('z2Dist')?.value);
    const speed = parseFloat(document.getElementById('z2Speed')?.value);
    const m = computeZone2Metrics(dist, speed);
    if (titleEl) titleEl.textContent = 'Finalizar Zona 2';
    if (summaryEl) summaryEl.textContent = `${Number.isFinite(dist) ? dist.toFixed(1).replace('.', ',') : '—'} km (${m.timeLabel}) prontos para envio.`;
    if (partialEl) partialEl.classList.add('hidden');
    if (m.timeMin > 0) defaultDur = String(Math.round(m.timeMin));
    if (durEl) durEl.placeholder = '30';
    defaultNotes = (document.getElementById('z2Notes')?.value || '').trim();
  }

  if (durEl) durEl.value = defaultDur;
  if (notesEl) notesEl.value = defaultNotes;

  for (let i = 0; i <= 10; i++) {
    const btn = document.getElementById(`finishSrpeBtn-${i}`);
    if (!btn) continue;
    btn.setAttribute('aria-pressed', 'false');
    btn.className = 'h-11 rounded-xl font-mono font-bold text-xs bg-iosInput text-zinc-200 border border-white/10 hover:bg-zinc-700 active:scale-[0.97] transition-ui';
  }
  updateFinishModalLoadPreview();

  const modal = document.getElementById('sessionFinishModal');
  if (!modal) {
    submitToSheets(target, true, sanitizeSessionMeta({ durationMin: defaultDur, notes: defaultNotes }));
    return;
  }
  try {
    if (typeof modal.showModal === 'function') {
      if (!modal.open) modal.showModal();
    } else {
      modal.setAttribute('open', '');
    }
  } catch (e) {
    modal.setAttribute('open', '');
  }
}

function closeSessionFinishModal() {
  const modal = document.getElementById('sessionFinishModal');
  if (!modal) return;
  try {
    if (typeof modal.close === 'function' && modal.open) {
      modal.close();
    } else {
      modal.removeAttribute('open');
    }
  } catch (e) {
    modal.removeAttribute('open');
  }
}

function confirmSessionFinishSubmit() {
  const target = activeFinishModalTarget;
  if (!target) return;
  const durEl = document.getElementById('finishDurationInput');
  const notesEl = document.getElementById('finishSessionNotesInput');
  const meta = sanitizeSessionMeta({
    durationMin: durEl ? durEl.value : '',
    srpe: activeFinishModalSrpe,
    notes: notesEl ? notesEl.value : ''
  });
  closeSessionFinishModal();
  submitToSheets(target, true, meta);
}

function buildPayloadForTarget(target, options = {}) {
  const requestedSchema = String((options && options.schemaVersion) || appState.remoteSchemaVersion || SCHEMA_PL40.version);
  const useV3 = requestedSchema.startsWith('3.');
  const meta = sanitizeSessionMeta(options && options.sessionMeta);

  if (target === 'hipertrofia') {
    const completedSets = appState.sets.filter(s => s.completed);
    if (completedSets.length === 0) {
      return { error: 'Marque pelo menos 1 Set como concluído (✓) antes de finalizar o treino.' };
    }
    const dateISO = document.getElementById('workoutDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);

    if (useV3) {
      const spec = SCHEMA_PL40.tables.hipertrofia;
      const sessionId = generateUUIDv4();
      const hipRows = completedSets.map((s, idx) => {
        const w = Number(s.weight) || 0;
        const r = Number(s.reps) || 0;
        const rirVal = (s.rir !== null && s.rir !== undefined && s.rir !== '' && Number.isFinite(Number(s.rir)))
          ? Number(s.rir)
          : '';
        const ton = w * r;
        const rm = Number(estimate1RM(w, r, rirVal === '' ? 0 : rirVal).toFixed(1));
        return [
          generateUUIDv4(),
          dateBR,
          sessionId,
          `Série ${idx + 1} (Set ${s.biset})`,
          s.machine,
          w,
          r,
          rirVal,
          ton,
          rm
        ];
      });
      const sessRow = [
        sessionId,
        dateBR,
        'forca',
        meta.durationMin !== null ? meta.durationMin : '',
        meta.srpe !== null ? meta.srpe : '',
        meta.load !== null ? meta.load : '',
        meta.notes
      ];
      const tsv = hipRows.map(r => r.map(v => String(v).replace('.', ',')).join('\t')).join('\n');
      return {
        target: 'hipertrofia',
        schemaVersion: SCHEMA_PL40.version,
        requestId: buildRequestId(),
        sessionId,
        sheet: spec.sheet,
        startCol: spec.startCol,
        count: hipRows.length,
        rows: { hipertrofia: hipRows, sessoes: [sessRow] },
        tsv
      };
    }

    const v2Spec = SCHEMA_PL40.legacyV2.tables.hipertrofia;
    const rows = completedSets.map((s, idx) => {
      const w = Number(s.weight) || 0;
      const r = Number(s.reps) || 0;
      const ton = w * r;
      const rm = Number(estimate1RM(w, r, s.rir).toFixed(1));
      return [
        dateBR,
        `Série ${idx + 1} (Set ${s.biset})`,
        s.machine,
        w,
        r,
        ton,
        rm
      ];
    });
    const tsv = rows.map(r => r.map(v => String(v).replace('.', ',')).join('\t')).join('\n');
    return {
      target: 'hipertrofia',
      schemaVersion: SCHEMA_PL40.legacyV2.version,
      requestId: buildRequestId(),
      sheet: v2Spec.sheet,
      startCol: v2Spec.startCol,
      count: rows.length,
      rows,
      tsv
    };
  }

  if (target === '4x4') {
    const dateISO = document.getElementById('hiitDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const speedTiro = parseFloat(document.getElementById('hiitSpeedTiro')?.value);
    const speedDesc = parseFloat(document.getElementById('hiitSpeedDesc')?.value);
    const fcMedia = parseInt(document.getElementById('hiitFcMedia')?.value, 10);
    const fcFinal = parseInt(document.getElementById('hiitFcFinal')?.value, 10);
    const hrr60 = parseInt(document.getElementById('hiitHrr60')?.value, 10);
    const notes = (document.getElementById('hiitNotes')?.value || '').trim();

    if (!Number.isFinite(speedTiro) || speedTiro <= 0 || !Number.isFinite(fcFinal) || fcFinal <= 0) {
      return { error: 'Preencha velocidade dos tiros e FC Final antes de finalizar o 4x4.' };
    }

    if (useV3) {
      const spec = SCHEMA_PL40.tables.hiit4x4;
      const rowId = generateUUIDv4();
      const sessionId = generateUUIDv4();
      const ble = (options && options.bleMeta) || (appState.liveBleTelemetry && appState.liveBleTelemetry.hiit) || null;
      const hrSource = (ble && ble.hrSource === 'ble') ? 'ble' : 'manual';
      const hrrFonte = (ble && ble.hrr60Fonte === 'ble') ? 'ble' : 'manual';
      const fcPicoVal = (ble && Number.isFinite(Number(ble.fcPico)) && Number(ble.fcPico) > 0) ? Math.round(Number(ble.fcPico)) : '';
      const peaksStr = (ble && ble.intervalPeaks) ? String(ble.intervalPeaks) : '';
      const above85Val = (ble && Number.isFinite(Number(ble.timeAbove85s)) && Number(ble.timeAbove85s) >= 0) ? Math.round(Number(ble.timeAbove85s)) : '';
      const hiitRow = [
        rowId,
        dateBR,
        sessionId,
        speedTiro,
        Number.isFinite(speedDesc) && speedDesc > 0 ? speedDesc : '',
        Number.isFinite(fcMedia) && fcMedia > 0 ? fcMedia : '',
        fcPicoVal,
        fcFinal,
        Number.isFinite(hrr60) && hrr60 > 0 ? hrr60 : '',
        hrrFonte,
        (ble && ble.hrr60Protocolo) || 'ativo',
        peaksStr,
        above85Val,
        hrSource,
        notes
      ];
      const sessRow = [
        sessionId,
        dateBR,
        'hiit',
        meta.durationMin !== null ? meta.durationMin : '',
        meta.srpe !== null ? meta.srpe : '',
        meta.load !== null ? meta.load : '',
        meta.notes || notes
      ];
      const tsv = hiitRow.map(v => String(v).replace('.', ',')).join('\t');
      return {
        target: 'hiit4x4',
        schemaVersion: SCHEMA_PL40.version,
        requestId: buildRequestId(),
        primaryRowId: rowId,
        sessionId,
        sheet: spec.sheet,
        startCol: spec.startCol,
        count: 1,
        rows: { hiit4x4: [hiitRow], sessoes: [sessRow] },
        tsv
      };
    }

    const v2Spec = SCHEMA_PL40.legacyV2.tables.hiit4x4;
    const row = [
      dateBR,
      speedTiro,
      Number.isFinite(speedDesc) && speedDesc > 0 ? speedDesc : '',
      Number.isFinite(fcMedia) && fcMedia > 0 ? fcMedia : '',
      fcFinal,
      Number.isFinite(hrr60) && hrr60 > 0 ? hrr60 : '',
      notes
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'hiit4x4',
      schemaVersion: SCHEMA_PL40.legacyV2.version,
      requestId: buildRequestId(),
      sheet: v2Spec.sheet,
      startCol: v2Spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  if (target === 'z2') {
    const dateISO = document.getElementById('z2Date')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const dist = parseFloat(document.getElementById('z2Dist')?.value);
    const speed = parseFloat(document.getElementById('z2Speed')?.value);
    const fcMedia = parseInt(document.getElementById('z2Fc')?.value, 10);
    const rawFcMax = (document.getElementById('z2FcMax')?.value || '').trim();
    const parsedFcMax = rawFcMax !== '' ? parseInt(rawFcMax, 10) : NaN;
    const fcMax = !isNaN(parsedFcMax) && parsedFcMax > 0 ? parsedFcMax : '';
    const rawFc1 = (document.getElementById('z2FcFirstHalf')?.value || '').trim();
    const rawFc2 = (document.getElementById('z2FcSecondHalf')?.value || '').trim();
    const fc1 = rawFc1 !== '' && Number.isFinite(parseInt(rawFc1, 10)) && parseInt(rawFc1, 10) > 0 ? parseInt(rawFc1, 10) : '';
    const fc2 = rawFc2 !== '' && Number.isFinite(parseInt(rawFc2, 10)) && parseInt(rawFc2, 10) > 0 ? parseInt(rawFc2, 10) : '';
    const driftObj = (fc1 !== '' && fc2 !== '' && typeof computeCardiacDrift === 'function')
      ? computeCardiacDrift(fc1, fc2)
      : { available: false, driftPct: null };
    const notes = (document.getElementById('z2Notes')?.value || '').trim();

    if (!Number.isFinite(dist) || dist <= 0 || !Number.isFinite(speed) || speed <= 0 || !Number.isFinite(fcMedia) || fcMedia <= 0) {
      return { error: 'Preencha distância, velocidade e FC Média antes de finalizar a Zona 2.' };
    }
    const metrics = computeZone2Metrics(dist, speed);

    if (useV3) {
      const spec = SCHEMA_PL40.tables.zona2;
      const rowId = generateUUIDv4();
      const sessionId = generateUUIDv4();
      const ble = (options && options.bleMeta) || (appState.liveBleTelemetry && appState.liveBleTelemetry.z2) || null;
      const hrSource = (ble && ble.hrSource === 'ble') ? 'ble' : 'manual';
      const inZoneSec = (ble && Number.isFinite(Number(ble.timeInZoneSec)) && Number(ble.timeInZoneSec) >= 0) ? Math.round(Number(ble.timeInZoneSec)) : '';
      const z2Row = [
        rowId,
        dateBR,
        sessionId,
        dist,
        metrics.timeMin,
        speed,
        fcMedia,
        fc1,
        fc2,
        driftObj.available ? driftObj.driftPct : '',
        fcMax,
        inZoneSec,
        hrSource,
        notes
      ];
      const sessDur = meta.durationMin !== null ? meta.durationMin : (metrics.timeMin > 0 ? Math.round(metrics.timeMin) : '');
      const sessLoad = (sessDur !== '' && meta.srpe !== null) ? Math.round(Number(sessDur) * meta.srpe) : '';
      const sessRow = [
        sessionId,
        dateBR,
        'z2',
        sessDur,
        meta.srpe !== null ? meta.srpe : '',
        sessLoad,
        meta.notes || notes
      ];
      const tsv = z2Row.map(v => String(v).replace('.', ',')).join('\t');
      return {
        target: 'zona2',
        schemaVersion: SCHEMA_PL40.version,
        requestId: buildRequestId(),
        primaryRowId: rowId,
        sessionId,
        sheet: spec.sheet,
        startCol: spec.startCol,
        count: 1,
        rows: { zona2: [z2Row], sessoes: [sessRow] },
        tsv
      };
    }

    const v2Spec = SCHEMA_PL40.legacyV2.tables.zona2;
    const row = [
      dateBR,
      dist,
      metrics.timeMin,
      metrics.paceStr,
      fcMedia,
      fcMax,
      notes
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'zona2',
      schemaVersion: SCHEMA_PL40.legacyV2.version,
      requestId: buildRequestId(),
      sheet: v2Spec.sheet,
      startCol: v2Spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  if (target === 'impedancia') {
    const dateISO = document.getElementById('bioDate')?.value || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const w = parseFloat(document.getElementById('bioWeight')?.value);
    const bmi = parseFloat(document.getElementById('bioBmi')?.value);
    const fat = parseFloat(document.getElementById('bioFat')?.value);
    const mus = parseFloat(document.getElementById('bioMuscle')?.value);
    const rm = parseInt(document.getElementById('bioRm')?.value, 10);
    const age = parseInt(document.getElementById('bioAge')?.value, 10);
    const visc = parseInt(document.getElementById('bioVisceral')?.value, 10);

    if (!Number.isFinite(w) || w <= 0) {
      return { error: 'Preencha ao menos o Peso (kg) antes de registrar a impedância.' };
    }

    if (useV3) {
      const spec = SCHEMA_PL40.tables.impedancia;
      const rowId = generateUUIDv4();
      const bioRow = [
        rowId,
        dateBR,
        w,
        Number.isFinite(bmi) ? bmi : '',
        Number.isFinite(fat) ? fat : '',
        Number.isFinite(mus) ? mus : '',
        Number.isFinite(rm) ? rm : '',
        Number.isFinite(age) ? age : '',
        Number.isFinite(visc) ? visc : ''
      ];
      const tsv = bioRow.map(v => String(v).replace('.', ',')).join('\t');
      return {
        target: 'impedancia',
        schemaVersion: SCHEMA_PL40.version,
        requestId: buildRequestId(),
        primaryRowId: rowId,
        sheet: spec.sheet,
        startCol: spec.startCol,
        count: 1,
        rows: { impedancia: [bioRow] },
        tsv
      };
    }

    const v2Spec = SCHEMA_PL40.legacyV2.tables.impedancia;
    const row = [
      dateBR,
      w,
      Number.isFinite(bmi) ? bmi : '',
      Number.isFinite(fat) ? fat : '',
      Number.isFinite(mus) ? mus : '',
      Number.isFinite(rm) ? rm : '',
      Number.isFinite(age) ? age : '',
      Number.isFinite(visc) ? visc : ''
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'impedancia',
      schemaVersion: SCHEMA_PL40.legacyV2.version,
      requestId: buildRequestId(),
      sheet: v2Spec.sheet,
      startCol: v2Spec.startCol,
      count: 1,
      rows: [row],
      tsv
    };
  }

  if (target === 'prontidao') {
    const draft = (options && options.readinessDraft)
      || (typeof collectMorningReadinessDraft === 'function' ? collectMorningReadinessDraft() : null);
    if (!draft) return { error: 'Preencha ao menos um indicador de prontidão matinal.' };
    const dateISO = draft.dateISO || getLocalISODate();
    const dateBR = formatDateBR(dateISO);
    const hasAny = [draft.restingHr, draft.rmssd, draft.sleepHours, draft.sleepQuality, draft.soreness, draft.energy]
      .some(v => v !== null && v !== undefined && Number.isFinite(Number(v)));
    if (!hasAny) return { error: 'Informe RMSSD, FC repouso, sono, dor ou energia antes de salvar.' };
    const spec = SCHEMA_PL40.tables.prontidao;
    const rowId = generateUUIDv4();
    const row = [
      rowId,
      dateBR,
      draft.restingHr !== null ? Math.round(draft.restingHr) : '',
      draft.rmssd !== null ? Number(draft.rmssd.toFixed(1)) : '',
      draft.sleepHours !== null ? Number(draft.sleepHours.toFixed(1)) : '',
      draft.sleepQuality !== null ? Math.round(draft.sleepQuality) : '',
      draft.soreness !== null ? Math.round(draft.soreness) : '',
      draft.energy !== null ? Math.round(draft.energy) : ''
    ];
    const tsv = row.map(v => String(v).replace('.', ',')).join('\t');
    return {
      target: 'prontidao',
      schemaVersion: SCHEMA_PL40.version,
      requestId: buildRequestId(),
      primaryRowId: rowId,
      readinessRecord: { id: rowId, dateISO, ...draft },
      sheet: spec.sheet,
      startCol: spec.startCol,
      count: 1,
      rows: { prontidao: [row] },
      tsv
    };
  }

  return { error: 'Destino desconhecido.' };
}
