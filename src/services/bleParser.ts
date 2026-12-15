import type { PartialTelemetry } from '../types/telemetry';

export interface CrankState {
  lastRevs: number | null;
  lastTime: number | null;
}

/**
 * Parse FTMS Indoor Bike Data characteristic (0x2AD2)
 * Spec: Bluetooth GATT Fitness Machine Service (0x1826)
 */
export function parseIndoorBikeData(data: DataView): PartialTelemetry {
  const result: PartialTelemetry = { source: 'ftms' };
  if (data.byteLength < 2) return result;

  const flags = data.getUint16(0, true);
  let offset = 2;

  // Bit 0: More Data (0 = Instantaneous Speed IS present)
  if ((flags & 0x0001) === 0 && offset + 2 <= data.byteLength) {
    result.speed = data.getUint16(offset, true) * 0.01;
    offset += 2;
  }

  // Bit 1: Average Speed present
  if ((flags & 0x0002) !== 0 && offset + 2 <= data.byteLength) {
    offset += 2;
  }

  // Bit 2: Instantaneous Cadence present (0.5 rpm resolution)
  if ((flags & 0x0004) !== 0 && offset + 2 <= data.byteLength) {
    result.cadence = data.getUint16(offset, true) * 0.5;
    offset += 2;
  }

  // Bit 3: Average Cadence present
  if ((flags & 0x0008) !== 0 && offset + 2 <= data.byteLength) {
    offset += 2;
  }

  // Bit 4: Total Distance present (uint24, meters)
  if ((flags & 0x0010) !== 0 && offset + 3 <= data.byteLength) {
    const b0 = data.getUint8(offset);
    const b1 = data.getUint8(offset + 1);
    const b2 = data.getUint8(offset + 2);
    result.distanceMeters = b0 | (b1 << 8) | (b2 << 16);
    offset += 3;
  }

  // Bit 5: Resistance Level present (sint16)
  if ((flags & 0x0020) !== 0 && offset + 2 <= data.byteLength) {
    offset += 2;
  }

  // Bit 6: Instantaneous Power present (sint16, watts)
  if ((flags & 0x0040) !== 0 && offset + 2 <= data.byteLength) {
    result.power = Math.max(0, data.getInt16(offset, true));
    offset += 2;
  }

  // Bit 7: Average Power present (sint16)
  if ((flags & 0x0080) !== 0 && offset + 2 <= data.byteLength) {
    offset += 2;
  }

  // Bit 8: Expended Energy present (total uint16 + per hour uint16 + per min uint8)
  if ((flags & 0x0100) !== 0 && offset + 5 <= data.byteLength) {
    offset += 5;
  }

  // Bit 9: Heart Rate present (uint8, bpm — bridged by JetBlack Victory)
  if ((flags & 0x0200) !== 0 && offset + 1 <= data.byteLength) {
    const hr = data.getUint8(offset);
    if (hr > 0) {
      result.heartRate = hr;
    }
    offset += 1;
  }

  return result;
}

/**
 * Parse Cycling Power Measurement characteristic (0x2A63)
 * Spec: Bluetooth GATT Cycling Power Service (0x1818)
 */
export function parseCyclingPower(
  data: DataView,
  crankState: CrankState
): PartialTelemetry {
  const result: PartialTelemetry = { source: 'cps' };
  if (data.byteLength < 4) return result;

  const flags = data.getUint16(0, true);
  result.power = Math.max(0, data.getInt16(2, true));
  let offset = 4;

  // Bit 0: Pedal Power Balance Present (uint8)
  if ((flags & 0x0001) !== 0) offset += 1;
  // Bit 2: Accumulated Torque Present (uint16)
  if ((flags & 0x0004) !== 0) offset += 2;
  // Bit 4: Wheel Revolution Data Present (uint32 + uint16)
  if ((flags & 0x0010) !== 0) offset += 6;

  // Bit 5: Crank Revolution Data Present (uint16 revs + uint16 last event time 1/1024s)
  if ((flags & 0x0020) !== 0 && offset + 4 <= data.byteLength) {
    const revs = data.getUint16(offset, true);
    const eventTime = data.getUint16(offset + 2, true);

    if (crankState.lastRevs !== null && crankState.lastTime !== null) {
      const deltaRevs = (revs - crankState.lastRevs + 65536) % 65536;
      const deltaTime = (eventTime - crankState.lastTime + 65536) % 65536;

      if (deltaTime > 0 && deltaRevs > 0) {
        const rpm = (deltaRevs / (deltaTime / 1024)) * 60;
        if (rpm > 0 && rpm < 220) {
          result.cadence = Math.round(rpm * 10) / 10;
        }
      } else if (deltaRevs === 0 && deltaTime > 0) {
        result.cadence = 0;
      }
    }

    crankState.lastRevs = revs;
    crankState.lastTime = eventTime;
  }

  return result;
}

/**
 * Parse Heart Rate Measurement characteristic (0x2A37)
 * Spec: Bluetooth GATT Heart Rate Service (0x180D)
 */
export function parseHeartRate(data: DataView): PartialTelemetry {
  const result: PartialTelemetry = { source: 'hr' };
  if (data.byteLength < 2) return result;

  const flags = data.getUint8(0);
  const isUint16 = (flags & 0x01) !== 0;

  if (isUint16 && data.byteLength >= 3) {
    result.heartRate = data.getUint16(1, true);
  } else {
    result.heartRate = data.getUint8(1);
  }

  return result;
}
