// @ts-check
// PulseLift 40 - Zero-CDN Garmin FIT Binary Decoder & Telemetry Classifier (Synapse Engine 3.2)

const GARMIN_FIT_EPOCH_OFFSET_SEC = 631065600; // 1989-12-31T00:00:00Z

/** @type {Record<number, [number, number, number, number | null]>} */
const FIT_BASE_TYPES = {
  0x00: [1, 0, 0, 0xFF],
  0x01: [1, 1, 0, 0x7F],
  0x02: [1, 0, 0, 0xFF],
  0x83: [2, 1, 0, 0x7FFF],
  0x84: [2, 0, 0, 0xFFFF],
  0x85: [4, 1, 0, 0x7FFFFFFF],
  0x86: [4, 0, 0, 0xFFFFFFFF],
  0x88: [4, 1, 1, 0xFFFFFFFF],
  0x89: [8, 1, 1, null],
  0x0A: [1, 0, 0, 0],
  0x8B: [2, 0, 0, 0],
  0x8C: [4, 0, 0, 0],
  0x0D: [1, 0, 0, 0xFF]
};

/**
 * Converts a Garmin FIT timestamp (seconds since 1989-12-31T00:00:00Z) to local ISO datetime & date.
 * @param {number | null | undefined} fitTs
 * @param {number} [tzOffsetMin=-180]
 * @returns {{ dateTimeISO: string, dateISO: string, timeHHMM: string, hour: number, minute: number } | null}
 */
function fitTimestampToLocalParts(fitTs, tzOffsetMin = -180) {
  const ts = Number(fitTs);
  if (!Number.isFinite(ts) || ts < 100000000) return null;
  const dt = new Date((ts + GARMIN_FIT_EPOCH_OFFSET_SEC + tzOffsetMin * 60) * 1000);
  if (Number.isNaN(dt.getTime())) return null;
  const p2 = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const h = dt.getUTCHours(), m = dt.getUTCMinutes();
  const dateISO = `${dt.getUTCFullYear()}-${p2(dt.getUTCMonth() + 1)}-${p2(dt.getUTCDate())}`;
  const timeHHMM = `${p2(h)}:${p2(m)}`;
  return { dateTimeISO: `${dateISO} ${timeHHMM}:${p2(dt.getUTCSeconds())}`, dateISO, timeHHMM, hour: h, minute: m };
}

/**
 * @param {DataView} view @param {Uint8Array} bytes @param {number} off @param {number} sz @param {number} bt @param {boolean} le
 * @returns {number | string | number[] | null}
 */
function decodeFitFieldValue_(view, bytes, off, sz, bt, le) {
  if (off + sz > bytes.length || sz <= 0) return null;
  const low = bt & 0x1F;
  if (bt === 0x07 || low === 7) {
    let end = off;
    while (end < off + sz && bytes[end] !== 0) end++;
    if (end <= off) return null;
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes.subarray(off, end)).trim() || null;
    let out = '';
    for (let i = off; i < end; i++) out += String.fromCharCode(bytes[i]);
    return out.trim() || null;
  }
  let sp = FIT_BASE_TYPES[bt];
  if (!sp) {
    for (const k of Object.keys(FIT_BASE_TYPES)) {
      if ((Number(k) & 0x1F) === low) { sp = FIT_BASE_TYPES[Number(k)]; break; }
    }
  }
  if (!sp || sz < sp[0] || (sz % sp[0]) !== 0) return null;
  const [eSz, sg, fl, inv] = sp;
  const cnt = sz / eSz;
  /** @type {Array<number | null>} */
  const out = [];
  for (let i = 0; i < cnt; i++) {
    const pos = off + i * eSz;
    /** @type {number | null} */
    let val = null;
    if (eSz === 1) {
      const r = view.getUint8(pos);
      if (r !== inv) val = sg ? view.getInt8(pos) : r;
    } else if (eSz === 2) {
      const r = view.getUint16(pos, le);
      if (r !== inv) val = sg ? view.getInt16(pos, le) : r;
    } else if (eSz === 4) {
      const r = view.getUint32(pos, le);
      if (r !== inv) {
        if (fl) { const f = view.getFloat32(pos, le); val = Number.isFinite(f) ? f : null; }
        else val = sg ? view.getInt32(pos, le) : r;
      }
    } else if (eSz === 8 && fl) {
      const f = view.getFloat64(pos, le);
      val = Number.isFinite(f) ? f : null;
    }
    out.push(val);
  }
  if (out.every(v => v === null)) return null;
  return cnt === 1 ? out[0] : out.filter((/** @type {number | null} */ v) => v !== null).map(Number);
}

/**
 * Pure zero-dependency Garmin FIT binary parser (supports chained sub-files).
 * @param {ArrayBuffer | Uint8Array} input
 * @returns {GarminParsedFit}
 */
function parseGarminFitBuffer(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : (input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(0));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** @type {Array<Record<string, any>>} */
  const messages = [];
  let pos = 0;
  const totalLen = bytes.length;
  let validChains = 0;

  while (pos + 12 <= totalLen) {
    const hdrSize = bytes[pos];
    if ((hdrSize !== 12 && hdrSize !== 14) || pos + hdrSize > totalLen) break;
    const dataSize = view.getUint32(pos + 4, true);
    const isFitMagic = bytes[pos + 8] === 0x2E && bytes[pos + 9] === 0x46 && bytes[pos + 10] === 0x49 && bytes[pos + 11] === 0x54;
    if (!isFitMagic) break;

    validChains += 1;
    const dataStart = pos + hdrSize;
    const dataEnd = Math.min(totalLen, dataStart + dataSize);
    let p = dataStart;
    /** @type {Record<number, { le: boolean, g: number, f: Array<{ n: number, s: number, t: number }>, dv: number }>} */
    const defs = {};
    /** @type {number | null} */
    let lastTs = null;

    /** @param {{ le: boolean, g: number, f: Array<{ n: number, s: number, t: number }>, dv: number }} df @param {boolean} withTs */
    const readMsg = (df, withTs) => {
      /** @type {Record<string, any>} */
      const msg = { _mesg: df.g };
      if (withTs && lastTs !== null) msg['253'] = lastTs;
      for (let i = 0; i < df.f.length; i++) {
        const fld = df.f[i];
        if (p + fld.s > dataEnd) return false;
        const val = decodeFitFieldValue_(view, bytes, p, fld.s, fld.t, df.le);
        p += fld.s;
        if (val !== null) {
          msg[String(fld.n)] = val;
          if (fld.n === 253 && typeof val === 'number') lastTs = val;
        }
      }
      p = Math.min(dataEnd, p + df.dv);
      messages.push(msg);
      return true;
    };

    while (p < dataEnd) {
      const recHdr = bytes[p++];
      if ((recHdr & 0x80) !== 0) {
        const df = defs[(recHdr >> 5) & 0x03];
        if (!df) break;
        if (lastTs !== null) {
          /** @type {number} */
          const prev = lastTs;
          let nxt = (prev & ~0x1F) + (recHdr & 0x1F);
          if (nxt < prev) nxt += 0x20;
          lastTs = nxt;
        }
        if (!readMsg(df, true)) break;
      } else if ((recHdr & 0x40) !== 0) {
        const hasDev = (recHdr & 0x20) !== 0;
        const lNum = recHdr & 0x0F;
        if (p + 5 > dataEnd) break;
        const le = bytes[p + 1] !== 1;
        const g = view.getUint16(p + 2, le);
        const nf = bytes[p + 4];
        p += 5;
        /** @type {Array<{ n: number, s: number, t: number }>} */
        const f = [];
        for (let i = 0; i < nf; i++) {
          if (p + 3 > dataEnd) break;
          f.push({ n: bytes[p], s: bytes[p + 1], t: bytes[p + 2] });
          p += 3;
        }
        let dv = 0;
        if (hasDev && p < dataEnd) {
          const nd = bytes[p++];
          for (let i = 0; i < nd; i++) {
            if (p + 3 > dataEnd) break;
            dv += bytes[p + 1];
            p += 3;
          }
        }
        defs[lNum] = { le, g, f, dv };
      } else {
        const df = defs[recHdr & 0x0F];
        if (!df || !readMsg(df, false)) break;
      }
    }
    pos = dataEnd + 2;
  }

  return { ok: validChains > 0 && messages.length > 0, chainCount: validChains, messageCount: messages.length, messages };
}

/**
 * Formats compact Garmin strength telemetry tag for `Sessoes.Observacoes` (100% SCHEMA_PL40 v3 compatible).
 * Format: `[G:21:20|FC94/118|L4.5]` + optional `[GVO2:44.6]` on runs.
 * @param {{ timeHHMM?: string, avgHr?: number | null, maxHr?: number | null, garminLoad?: number | null }} meta
 * @returns {string}
 */
function formatGarminStrengthNoteTag(meta) {
  if (!meta || typeof meta !== 'object') return '';
  const parts = [];
  if (meta.timeHHMM && /^\d{2}:\d{2}$/.test(meta.timeHHMM)) parts.push(meta.timeHHMM);
  const avg = Number(meta.avgHr);
  const max = Number(meta.maxHr);
  if (Number.isFinite(avg) && avg > 0) {
    parts.push(`FC${Math.round(avg)}${Number.isFinite(max) && max > 0 ? '/' + Math.round(max) : ''}`);
  }
  const load = Number(meta.garminLoad);
  if (Number.isFinite(load) && load > 0) {
    parts.push(`L${load.toFixed(1)}`);
  }
  return parts.length > 0 ? `[G:${parts.join('|')}]` : '';
}

/**
 * Parses `[G:21:20|FC94/118|L4.5]` from `Sessoes.Observacoes`.
 * @param {string | null | undefined} notes
 * @returns {{ hasGarminTag: boolean, timeHHMM: string | null, hour: number | null, minute: number | null, lateNightAlert: boolean, avgHr: number | null, maxHr: number | null, garminLoad: number | null }}
 */
function parseGarminStrengthNoteTag(notes) {
  const txt = String(notes || '');
  const m = txt.match(/\[G:([^\]]+)\]/i);
  if (!m) {
    return { hasGarminTag: false, timeHHMM: null, hour: null, minute: null, lateNightAlert: false, avgHr: null, maxHr: null, garminLoad: null };
  }
  const tokens = m[1].split('|').map(s => s.trim());
  /** @type {string | null} */
  let timeHHMM = null;
  /** @type {number | null} */
  let hour = null;
  /** @type {number | null} */
  let minute = null;
  /** @type {number | null} */
  let avgHr = null;
  /** @type {number | null} */
  let maxHr = null;
  /** @type {number | null} */
  let garminLoad = null;

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    const tm = tk.match(/^(\d{2}):(\d{2})$/);
    if (tm) {
      timeHHMM = tk;
      hour = parseInt(tm[1], 10);
      minute = parseInt(tm[2], 10);
      continue;
    }
    const hrm = tk.match(/^FC(\d{2,3})(?:\/(\d{2,3}))?$/i);
    if (hrm) {
      avgHr = parseInt(hrm[1], 10);
      if (hrm[2]) maxHr = parseInt(hrm[2], 10);
      continue;
    }
    const lm = tk.match(/^L(\d+(?:[.,]\d+)?)$/i);
    if (lm) {
      garminLoad = parseFloat(lm[1].replace(',', '.'));
    }
  }
  const lateNightAlert = hour !== null && minute !== null && (hour >= 21 || (hour === 20 && minute >= 30));
  return { hasGarminTag: true, timeHHMM, hour, minute, lateNightAlert, avgHr, maxHr, garminLoad };
}

/**
 * Parses `[GVO2:44.6]` Firstbeat VO2max tag from Cardio notes when present.
 * @param {string | null | undefined} notes
 * @returns {number | null}
 */
function parseGarminVo2FromNotes(notes) {
  const m = String(notes || '').match(/\[GVO2:(\d{2}(?:[.,]\d{1,2})?)\]/i);
  if (!m) return null;
  const val = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(val) && val >= 20 && val <= 90 ? Number(val.toFixed(2)) : null;
}

/**
 * Classifies a parsed Garmin FIT file into PulseLift 40 domain objects (`hiit4x4`, `zona2`, `forca`, `monitor`).
 * @param {GarminParsedFit} parsed
 * @param {Partial<UserProfile> | null} [profileInput]
 * @param {number} [tzOffsetMin=-180]
 * @returns {GarminClassifiedActivity}
 */
function classifyGarminActivity(parsed, profileInput = null, tzOffsetMin = -180) {
  if (!parsed || !parsed.ok || !Array.isArray(parsed.messages)) {
    return { kind: 'unknown', dateISO: '', startTimeHHMM: null };
  }
  const zones = typeof computeKarvonenZones === 'function'
    ? computeKarvonenZones(profileInput)
    : { restingHr: 51, maxHr: 192, z2Min: 136, z2Max: 150, hiitMin: 163, hiitCeiling90: 173 };

  const msgs = parsed.messages;
  const sessions = msgs.filter(m => m._mesg === 18);
  const m211List = msgs.filter(m => m._mesg === 211);
  const m273List = msgs.filter(m => m._mesg === 273);

  // Monitor / Sleep file (no session message 18)
  if (sessions.length === 0) {
    if (m211List.length > 0) {
      const last211 = m211List[m211List.length - 1];
      const parts = fitTimestampToLocalParts(last211['253'], tzOffsetMin);
      const rhrDaily = Number(last211['0']);
      const rhr7d = Number(last211['1']);
      return {
        kind: 'monitor',
        dateISO: parts ? parts.dateISO : '',
        startTimeHHMM: parts ? parts.timeHHMM : null,
        restingHrDaily: Number.isFinite(rhrDaily) && rhrDaily > 30 ? rhrDaily : null,
        restingHr7d: Number.isFinite(rhr7d) && rhr7d > 30 ? rhr7d : null
      };
    }
    if (m273List.length > 0) {
      const m275 = msgs.filter(m => m._mesg === 275);
      const m276 = msgs.filter(m => m._mesg === 276);
      const startTs = Number(m273List[0]['253']);
      const endTs = m276.length > 0 ? Number(m276[m276.length - 1]['253']) : NaN;
      const parts = fitTimestampToLocalParts(Number.isFinite(endTs) ? endTs : startTs, tzOffsetMin);
      const offWristMin = m275.filter(m => Number(m['0']) === 0).length;
      const totalSpanH = (Number.isFinite(startTs) && Number.isFinite(endTs) && endTs > startTs)
        ? Number(((endTs - startTs) / 3600).toFixed(2))
        : null;
      return {
        kind: 'sleep',
        dateISO: parts ? parts.dateISO : '',
        startTimeHHMM: parts ? parts.timeHHMM : null,
        sleepWindowHours: (totalSpanH !== null && totalSpanH <= 14 && offWristMin < 60) ? totalSpanH : null
      };
    }
    return { kind: 'unknown', dateISO: '', startTimeHHMM: null };
  }

  const sess = sessions[0];
  const sportId = Number(sess['5']);
  const startTs = Number(sess['2'] || sess['253']);
  const startParts = fitTimestampToLocalParts(startTs, tzOffsetMin);
  const dateISO = startParts ? startParts.dateISO : '';
  const startTimeHHMM = startParts ? startParts.timeHHMM : null;
  const lateNightAlert = Boolean(startParts && (startParts.hour >= 21 || (startParts.hour === 20 && startParts.minute >= 30)));

  const timerSec = (Number(sess['8']) || 0) / 1000;
  const durationMin = timerSec > 0 ? Number((timerSec / 60).toFixed(2)) : 0;
  const distKm = ((Number(sess['9']) || 0) / 100) / 1000;
  const rawSpd = sess['124'] !== undefined ? Number(sess['124']) : Number(sess['14']);
  const avgSpeedKmh = Number.isFinite(rawSpd) && rawSpd > 0
    ? Number(((rawSpd / 1000) * 3.6).toFixed(2))
    : (timerSec > 0 && distKm > 0 ? Number(((distKm / (timerSec / 3600))).toFixed(2)) : 0);
  const avgHr = Number.isFinite(Number(sess['16'])) ? Math.round(Number(sess['16'])) : null;
  const maxHr = Number.isFinite(Number(sess['17'])) ? Math.round(Number(sess['17'])) : null;
  const calories = Number.isFinite(Number(sess['11'])) ? Math.round(Number(sess['11'])) : null;

  const m140List = msgs.filter(m => m._mesg === 140);
  const m79List = msgs.filter(m => m._mesg === 79);
  const m140 = m140List.length > 0 ? m140List[0] : null;
  const m79 = m79List.length > 0 ? m79List[0] : null;

  const garminLoad = (m140 && Number.isFinite(Number(m140['2'])) && Number(m140['2']) > 0)
    ? Number((Number(m140['2']) / 65536).toFixed(1))
    : null;
  let garminVo2Max = null;
  if (m140 && Number.isFinite(Number(m140['7'])) && Number(m140['7']) > 0) {
    garminVo2Max = Number(((Number(m140['7']) / 65536) * 3.5).toFixed(2));
  } else if (m79 && Number.isFinite(Number(m79['0'])) && Number(m79['0']) > 0) {
    garminVo2Max = Number(((Number(m79['0']) / 1024) * 3.5).toFixed(2));
  }

  // Non-running sessions -> Strength Training ('Outros' / Musculacao)
  if (sportId !== 1) {
    const noteTag = formatGarminStrengthNoteTag({ timeHHMM: startTimeHHMM || undefined, avgHr, maxHr, garminLoad });
    return {
      kind: 'forca',
      dateISO,
      startTimeHHMM,
      lateNightAlert,
      durationMin: Math.round(durationMin),
      durationExactMin: durationMin,
      avgHr,
      maxHr,
      calories,
      garminLoad,
      noteTag
    };
  }

  // Running sessions: extract 1 Hz HR/cadence/GPS records and laps
  const recs = msgs.filter(m => m._mesg === 20);
  const laps = msgs.filter(m => m._mesg === 19);
  const wkts = msgs.filter(m => m._mesg === 26);
  const workoutName = wkts.length > 0 && typeof wkts[0]['8'] === 'string' ? String(wkts[0]['8']).trim() : '';

  /** @type {Array<{ ts: number, hr: number }>} */
  const hrSeries = [];
  /** @type {number[]} */
  const cadences = [];
  let hasGps = false;

  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r['0'] !== undefined && r['1'] !== undefined) hasGps = true;
    const rts = Number(r['253']);
    const rhr = Number(r['3']);
    if (Number.isFinite(rts) && Number.isFinite(rhr) && rhr > 25 && rhr < 245) {
      hrSeries.push({ ts: rts, hr: rhr });
    }
    const rcad = Number(r['4']);
    if (Number.isFinite(rcad) && rcad > 0) {
      cadences.push(rcad < 120 ? rcad * 2 : rcad);
    }
  }
  hrSeries.sort((a, b) => a.ts - b.ts);
  const avgCadenceSpm = cadences.length > 0
    ? Number((cadences.reduce((a, b) => a + b, 0) / cadences.length).toFixed(1))
    : null;

  let timeInZ2Sec = 0;
  let timeAbove85Sec = 0;
  for (let i = 0; i < hrSeries.length; i++) {
    const bpm = hrSeries[i].hr;
    const dt = i < hrSeries.length - 1 ? Math.min(5, Math.max(0, hrSeries[i + 1].ts - hrSeries[i].ts)) : 1;
    if (bpm >= zones.z2Min && bpm <= zones.z2Max) timeInZ2Sec += dt;
    if (bpm >= zones.hiitMin) timeAbove85Sec += dt;
  }

  // Detect 4x4 Norwegian Interval structure: L2, L4, L6, L8 ~ 240s + L9 recovery
  const lapDurs = laps.map(lp => (Number(lp['8']) || 0) / 1000);
  const has4x4Laps = laps.length >= 9
    && lapDurs[1] >= 200 && lapDurs[1] <= 275
    && lapDurs[3] >= 200 && lapDurs[3] <= 275
    && lapDurs[5] >= 200 && lapDurs[5] <= 275
    && lapDurs[7] >= 200 && lapDurs[7] <= 275;
  const is4x4 = /4\s*x\s*4/i.test(workoutName) || has4x4Laps;

  if (is4x4 && laps.length >= 8) {
    const tiroIdx = [1, 3, 5, 7];
    const peaks = tiroIdx
      .map(idx => Number(laps[idx] && laps[idx]['16']))
      .filter(v => Number.isFinite(v) && v > 0)
      .map(v => Math.round(v));
    const tiroSpeeds = tiroIdx.map(idx => {
      const lp = laps[idx];
      const sp = lp && (lp['110'] !== undefined ? Number(lp['110']) : Number(lp['13']));
      return Number.isFinite(sp) && sp > 0 ? ((sp / 1000) * 3.6) : 0;
    }).filter(v => v > 0);
    const speedTiroWatch = tiroSpeeds.length > 0
      ? Number((tiroSpeeds.reduce((a, b) => a + b, 0) / tiroSpeeds.length).toFixed(1))
      : avgSpeedKmh;

    const recLap = laps[8] || laps[2] || null;
    const recSpdRaw = recLap ? (recLap['110'] !== undefined ? Number(recLap['110']) : Number(recLap['13'])) : NaN;
    const speedDescWatch = Number.isFinite(recSpdRaw) && recSpdRaw >= 0
      ? Number(((recSpdRaw / 1000) * 3.6).toFixed(1))
      : null;
    /** @type {'ativo' | 'passivo'} */
    const protocolo = (speedDescWatch !== null && speedDescWatch < 4.5) ? 'passivo' : 'ativo';

    const tEndTiro4 = Number(laps[7]['253']);
    let fcFinal = peaks.length > 0 ? peaks[peaks.length - 1] : maxHr;
    /** @type {number | null} */
    let hrr60 = null;
    if (Number.isFinite(tEndTiro4) && hrSeries.length > 0) {
      const endWindow = hrSeries.filter(p => p.ts >= tEndTiro4 - 15 && p.ts <= tEndTiro4 + 2);
      if (endWindow.length > 0) {
        fcFinal = Math.round(Math.max(...endWindow.map(p => p.hr)));
      }
      const target60 = tEndTiro4 + 60;
      let bestDist = 999;
      for (let i = 0; i < hrSeries.length; i++) {
        const d = Math.abs(hrSeries[i].ts - target60);
        if (d <= 5 && d < bestDist) {
          bestDist = d;
          hrr60 = Math.round(hrSeries[i].hr);
        }
      }
    }
    const dropBpm = (fcFinal !== null && hrr60 !== null) ? Math.max(0, fcFinal - hrr60) : null;
    const vo2Tag = garminVo2Max !== null ? ` [GVO2:${garminVo2Max.toFixed(1)}]` : '';

    return {
      kind: 'hiit4x4',
      dateISO,
      startTimeHHMM,
      lateNightAlert,
      durationMin: Math.round(durationMin),
      hasGps,
      treadmillSpeedNeedsManual: !hasGps,
      speedTiroWatch,
      speedDescWatch,
      avgHr,
      maxHr,
      fcFinal,
      hrr60,
      dropBpm,
      protocolo,
      intervalPeaks: peaks.join('|'),
      timeAbove85Sec: Math.round(timeAbove85Sec),
      garminVo2Max,
      garminLoad,
      noteTag: `${hasGps ? '[Rua] ' : ''}Garmin 4x4${vo2Tag}`.trim()
    };
  }

  // Continuous Run (Zona 2 vs Threshold/Zona 3-4)
  /** @type {number | null} */
  let fcFirstHalf = null;
  /** @type {number | null} */
  let fcSecondHalf = null;
  /** @type {number | null} */
  let driftPct = null;
  if (hrSeries.length >= 20) {
    const t0 = hrSeries[0].ts;
    const t1 = hrSeries[hrSeries.length - 1].ts;
    const steady = (t1 - t0) >= 900 ? hrSeries.filter(p => p.ts >= t0 + 180) : hrSeries;
    const pool = steady.length >= 16 ? steady : hrSeries;
    const midTs = (pool[0].ts + pool[pool.length - 1].ts) / 2;
    const h1 = pool.filter(p => p.ts <= midTs);
    const h2 = pool.filter(p => p.ts > midTs);
    if (h1.length > 0 && h2.length > 0) {
      fcFirstHalf = Math.round(h1.reduce((a, p) => a + p.hr, 0) / h1.length);
      fcSecondHalf = Math.round(h2.reduce((a, p) => a + p.hr, 0) / h2.length);
      if (fcFirstHalf > 0) {
        driftPct = Number((((fcSecondHalf - fcFirstHalf) / fcFirstHalf) * 100).toFixed(2));
      }
    }
  }
  const isThresholdRun = avgHr !== null && avgHr > (zones.z2Max + 5);
  const vo2Tag = garminVo2Max !== null ? ` [GVO2:${garminVo2Max.toFixed(1)}]` : '';

  return {
    kind: 'zona2',
    dateISO,
    startTimeHHMM,
    lateNightAlert,
    durationMin: Number(durationMin.toFixed(2)),
    distKm: Number(distKm.toFixed(2)),
    speedKmh: Number(avgSpeedKmh.toFixed(1)),
    hasGps,
    avgHr,
    maxHr,
    fcFirstHalf,
    fcSecondHalf,
    driftPct,
    timeInZoneSec: Math.round(timeInZ2Sec),
    avgCadenceSpm,
    garminVo2Max,
    garminLoad,
    isThresholdRun,
    noteTag: `${hasGps ? '[Rua] Corrida Garmin' : 'Esteira 1% Garmin'}${vo2Tag}`.trim()
  };
}
