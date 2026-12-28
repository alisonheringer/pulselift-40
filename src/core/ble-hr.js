// @ts-check
// PulseLift 40 - Web Bluetooth Heart Rate Service (0x180D / 0x2A37) Controller (Onda 9.1)

const BLE_HR_SERVICE_UUID = 'heart_rate';
const BLE_HR_MEASUREMENT_UUID = 'heart_rate_measurement';
const BLE_RECONNECT_BASE_MS = 1000;
const BLE_RECONNECT_MAX_MS = 16000;
const BLE_RECONNECT_MAX_ATTEMPTS = 5;

/**
 * Feature-detects Web Bluetooth support (Android Chrome / Chromium desktop).
 * @param {any} [navObj]
 * @returns {boolean}
 */
function isWebBluetoothSupported(navObj) {
  const nav = navObj !== undefined
    ? navObj
    : (typeof navigator !== 'undefined' ? navigator : null);
  return Boolean(nav && nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function');
}

/**
 * Pure Bluetooth GATT Heart Rate Measurement (0x2A37) parser.
 * Spec:
 * - Bit 0 (0x01): HR format (0 = uint8, 1 = uint16 LE)
 * - Bits 1-2 (0x06): Sensor Contact status (bit 2 = supported, bit 1 = detected)
 * - Bit 3 (0x08): Energy Expended present (uint16 LE, kJ)
 * - Bit 4 (0x10): RR-Interval(s) present (one or more uint16 LE in 1/1024 s)
 * @param {DataView | ArrayBuffer | Uint8Array} rawValue
 * @returns {{ bpm: number, flags: number, isUint16: boolean, sensorContactSupported: boolean, sensorContactDetected: boolean, energyExpendedKj: number | null, rrIntervalsMs: number[] } | null}
 */
function parseHeartRateMeasurement(rawValue) {
  if (!rawValue) return null;
  let view = null;
  if (rawValue instanceof DataView) {
    view = rawValue;
  } else if (rawValue instanceof ArrayBuffer) {
    view = new DataView(rawValue);
  } else if (ArrayBuffer.isView(rawValue)) {
    view = new DataView(rawValue.buffer, rawValue.byteOffset, rawValue.byteLength);
  }
  if (!view || view.byteLength < 2) return null;

  const flags = view.getUint8(0);
  const isUint16 = (flags & 0x01) !== 0;
  const sensorContactSupported = (flags & 0x04) !== 0;
  const sensorContactDetected = sensorContactSupported && ((flags & 0x02) !== 0);
  const hasEnergyExpended = (flags & 0x08) !== 0;
  const hasRrIntervals = (flags & 0x10) !== 0;

  let offset = 1;
  let bpm = 0;
  if (isUint16) {
    if (offset + 2 > view.byteLength) return null;
    bpm = view.getUint16(offset, true);
    offset += 2;
  } else {
    bpm = view.getUint8(offset);
    offset += 1;
  }

  let energyExpendedKj = null;
  if (hasEnergyExpended) {
    if (offset + 2 <= view.byteLength) {
      energyExpendedKj = view.getUint16(offset, true);
      offset += 2;
    } else {
      offset = view.byteLength;
    }
  }

  /** @type {number[]} */
  const rrIntervalsMs = [];
  if (hasRrIntervals) {
    while (offset + 2 <= view.byteLength) {
      const rrRaw = view.getUint16(offset, true);
      offset += 2;
      if (rrRaw > 0) {
        rrIntervalsMs.push(Number(((rrRaw / 1024) * 1000).toFixed(2)));
      }
    }
  }

  return {
    bpm,
    flags,
    isUint16,
    sensorContactSupported,
    sensorContactDetected,
    energyExpendedKj,
    rrIntervalsMs
  };
}

/**
 * Computes bounded exponential backoff delay for GATT reconnection.
 * @param {number} attempt Zero-based attempt number
 * @returns {number}
 */
function computeBleReconnectDelayMs(attempt) {
  const safeAttempt = Math.max(0, Math.floor(Number(attempt) || 0));
  return Math.min(BLE_RECONNECT_MAX_MS, BLE_RECONNECT_BASE_MS * Math.pow(2, safeAttempt));
}

/**
 * Creates a Web Bluetooth Heart Rate Monitor controller with bounded exponential backoff reconnection.
 * Uses setTimeout exclusively (never setInterval).
 * @param {{ onMeasurement?: (m: any) => void, onStatusChange?: (status: string, info?: any) => void, onError?: (err: any) => void, navigatorRef?: any }} [callbacks]
 */
function createBleHrController(callbacks) {
  const cb = callbacks || {};
  /** @type {any} */
  let device = null;
  /** @type {any} */
  let characteristic = null;
  let status = 'idle';
  let manualDisconnect = false;
  let reconnectAttempt = 0;
  /** @type {any} */
  let reconnectTimer = null;

  const setStatus = (/** @type {string} */ nextStatus, /** @type {Record<string, any>} */ info = {}) => {
    status = nextStatus;
    if (typeof cb.onStatusChange === 'function') {
      cb.onStatusChange(nextStatus, info);
    }
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const handleCharacteristicValueChanged = (/** @type {any} */ event) => {
    const val = event && event.target ? event.target.value : null;
    const parsed = parseHeartRateMeasurement(val);
    if (!parsed) return;
    if (typeof cb.onMeasurement === 'function') {
      cb.onMeasurement({
        ...parsed,
        ts: Date.now(),
        deviceName: (device && device.name) || 'Cinta FC'
      });
    }
  };

  const attachNotifications = async (/** @type {any} */ targetDevice) => {
    const server = await targetDevice.gatt.connect();
    const service = await server.getPrimaryService(BLE_HR_SERVICE_UUID);
    const hrChar = await service.getCharacteristic(BLE_HR_MEASUREMENT_UUID);
    if (characteristic && typeof characteristic.removeEventListener === 'function') {
      try {
        characteristic.removeEventListener('characteristicvaluechanged', handleCharacteristicValueChanged);
      } catch (e) {}
    }
    characteristic = hrChar;
    characteristic.addEventListener('characteristicvaluechanged', handleCharacteristicValueChanged);
    await characteristic.startNotifications();
    reconnectAttempt = 0;
    setStatus('connected', { deviceName: targetDevice.name || 'Cinta FC' });
  };

  const scheduleReconnect = () => {
    if (manualDisconnect || !device) return;
    if (reconnectAttempt >= BLE_RECONNECT_MAX_ATTEMPTS) {
      setStatus('disconnected', { reason: 'max_retries', deviceName: device.name || 'Cinta FC' });
      return;
    }
    const delayMs = computeBleReconnectDelayMs(reconnectAttempt);
    reconnectAttempt += 1;
    setStatus('reconnecting', {
      attempt: reconnectAttempt,
      maxAttempts: BLE_RECONNECT_MAX_ATTEMPTS,
      delayMs,
      deviceName: device.name || 'Cinta FC'
    });
    clearReconnectTimer();
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (manualDisconnect || !device) return;
      try {
        await attachNotifications(device);
      } catch (err) {
        if (typeof cb.onError === 'function') cb.onError(err);
        scheduleReconnect();
      }
    }, delayMs);
  };

  const handleDisconnected = () => {
    if (manualDisconnect) {
      setStatus('disconnected', { reason: 'manual' });
      return;
    }
    scheduleReconnect();
  };

  const connect = async () => {
    const nav = cb.navigatorRef !== undefined ? cb.navigatorRef : (typeof navigator !== 'undefined' ? navigator : null);
    if (!isWebBluetoothSupported(nav)) {
      const err = new Error('Web Bluetooth indisponível neste navegador.');
      if (typeof cb.onError === 'function') cb.onError(err);
      setStatus('unsupported');
      return false;
    }
    manualDisconnect = false;
    clearReconnectTimer();
    setStatus('connecting');
    try {
      const selectedDevice = await nav.bluetooth.requestDevice({
        filters: [{ services: [BLE_HR_SERVICE_UUID] }]
      });
      if (device && device !== selectedDevice && typeof device.removeEventListener === 'function') {
        try { device.removeEventListener('gattserverdisconnected', handleDisconnected); } catch (e) {}
      }
      device = selectedDevice;
      if (device && typeof device.addEventListener === 'function') {
        device.addEventListener('gattserverdisconnected', handleDisconnected);
      }
      await attachNotifications(device);
      return true;
    } catch (err) {
      setStatus('idle');
      if (typeof cb.onError === 'function') cb.onError(err);
      return false;
    }
  };

  const disconnect = async () => {
    manualDisconnect = true;
    clearReconnectTimer();
    try {
      if (characteristic) {
        if (typeof characteristic.removeEventListener === 'function') {
          characteristic.removeEventListener('characteristicvaluechanged', handleCharacteristicValueChanged);
        }
        if (typeof characteristic.stopNotifications === 'function') {
          await characteristic.stopNotifications().catch(() => {});
        }
      }
    } catch (e) {}
    characteristic = null;
    try {
      if (device) {
        if (typeof device.removeEventListener === 'function') {
          device.removeEventListener('gattserverdisconnected', handleDisconnected);
        }
        if (device.gatt && device.gatt.connected && typeof device.gatt.disconnect === 'function') {
          device.gatt.disconnect();
        }
      }
    } catch (e) {}
    setStatus('disconnected', { reason: 'manual' });
  };

  const getState = () => ({
    status,
    connected: status === 'connected',
    deviceName: (device && device.name) || '',
    reconnectAttempt
  });

  return { connect, disconnect, getState };
}
