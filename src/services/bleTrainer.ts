import type { PartialTelemetry } from '../types/telemetry';
import {
  parseCyclingPower,
  parseHeartRate,
  parseIndoorBikeData,
  type CrankState,
} from './bleParser';

const FTMS_SERVICE = 0x1826;
const FTMS_INDOOR_BIKE_DATA = 0x2ad2;
const FTMS_RESISTANCE_RANGE = 0x2ad6;
const FTMS_CONTROL_POINT = 0x2ad9;

const CPS_SERVICE = 0x1818;
const CPS_MEASUREMENT = 0x2a63;

const HR_SERVICE = 0x180d;
const HR_MEASUREMENT = 0x2a37;

export interface BleCallbacks {
  onTelemetry: (data: PartialTelemetry) => void;
  onTrainerDisconnect: () => void;
  onHrDisconnect: () => void;
}

export class BleTrainerManager {
  private trainerDevice: BluetoothDevice | null = null;
  private hrDevice: BluetoothDevice | null = null;
  private ftmsControlChar: BluetoothRemoteGATTCharacteristic | null = null;
  private crankState: CrankState = { lastRevs: null, lastTime: null };
  private writeInFlight = false;
  private pendingControlBuf: ArrayBuffer | null = null;
  private resistanceMin = 0;
  private resistanceMax = 100;
  private useSimFallback = false;

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  async connectTrainer(callbacks: BleCallbacks): Promise<string> {
    if (!BleTrainerManager.isSupported()) {
      throw new Error(
        'Web Bluetooth is not supported in this browser. Please use Chrome, Edge, or Opera.'
      );
    }

    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [FTMS_SERVICE] }, { services: [CPS_SERVICE] }],
      optionalServices: [FTMS_SERVICE, CPS_SERVICE, HR_SERVICE],
    });

    this.trainerDevice = device;
    this.crankState = { lastRevs: null, lastTime: null };

    device.addEventListener('gattserverdisconnected', () => {
      callbacks.onTrainerDisconnect();
    });

    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error('Failed to connect to GATT server on trainer.');
    }

    let subscribedAny = false;

    // Prefer FTMS (Indoor Bike Data) — JetBlack Victory broadcasts Power, Cadence, Speed, and bridged HR here
    try {
      const ftms = await server.getPrimaryService(FTMS_SERVICE);
      const indoorBikeChar = await ftms.getCharacteristic(FTMS_INDOOR_BIKE_DATA);
      indoorBikeChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
        const value = (ev.target as BluetoothRemoteGATTCharacteristic).value;
        if (value) {
          callbacks.onTelemetry(parseIndoorBikeData(value));
        }
      });
      await indoorBikeChar.startNotifications();
      subscribedAny = true;

      // Read Supported Resistance Level Range (0x2AD6) if available
      try {
        const rangeChar = await ftms.getCharacteristic(FTMS_RESISTANCE_RANGE);
        const rangeVal = await rangeChar.readValue();
        if (rangeVal.byteLength >= 4) {
          // FTMS spec: sint16 min, sint16 max, uint16 increment (in 0.1 units).
          // Note: FTMS 0x04 takes a 1-byte uint8 (0..255). Some trainers report 0..1000 (inc 10)
          // meaning 0..100 integer steps, while others report 0..100 or 0..200 directly.
          const minRaw = rangeVal.getInt16(0, true);
          const maxRaw = rangeVal.getInt16(2, true);
          const incRaw = rangeVal.byteLength >= 6 ? rangeVal.getUint16(4, true) : 1;
          if (maxRaw > minRaw) {
            if (maxRaw > 255 && incRaw >= 10) {
              this.resistanceMin = Math.max(0, Math.round(minRaw / incRaw));
              this.resistanceMax = Math.min(255, Math.round(maxRaw / incRaw));
            } else if (maxRaw > 255) {
              this.resistanceMin = Math.max(0, Math.round(minRaw / 10));
              this.resistanceMax = Math.min(255, Math.round(maxRaw / 10));
            } else {
              this.resistanceMin = Math.max(0, minRaw);
              this.resistanceMax = Math.min(255, maxRaw);
            }
          }
        }
      } catch {
        this.resistanceMin = 0;
        this.resistanceMax = 100;
      }

      // Also acquire FTMS Control Point (0x2AD9) for virtual shifting & ERG control
      try {
        const cp = await ftms.getCharacteristic(FTMS_CONTROL_POINT);
        cp.addEventListener('characteristicvaluechanged', (ev: Event) => {
          const val = (ev.target as BluetoothRemoteGATTCharacteristic).value;
          if (!val || val.byteLength < 3) return;
          const respCode = val.getUint8(0);
          const reqOp = val.getUint8(1);
          const result = val.getUint8(2);
          if (respCode === 0x80 && result !== 0x01) {
            console.warn(
              `[FTMS] Op 0x${reqOp.toString(16)} failed with result 0x${result.toString(16)}`
            );
            // 0x05 = Control Not Permitted -> re-request control automatically
            if (result === 0x05 && reqOp !== 0x00) {
              void this.reacquireControl();
              return;
            }
            // If Set Target Resistance (0x04) is not supported, fall back to SIM Grade (0x11)
            if (reqOp === 0x04 && (result === 0x02 || result === 0x03)) {
              this.useSimFallback = true;
            }
          }
        });
        await cp.startNotifications();
        this.ftmsControlChar = cp;
        this.useSimFallback = false;
        await this.writeControlRaw(new Uint8Array([0x00]).buffer); // Request Control
        await new Promise((r) => setTimeout(r, 120));
        await this.writeControlRaw(new Uint8Array([0x07]).buffer); // Start / Resume
        await new Promise((r) => setTimeout(r, 120));
      } catch {
        this.ftmsControlChar = null;
      }
    } catch {
      // Fall back to Cycling Power Service if FTMS isn't exposed
    }

    // Also subscribe to Cycling Power Service if FTMS wasn't available
    if (!subscribedAny) {
      try {
        const cps = await server.getPrimaryService(CPS_SERVICE);
        const powerChar = await cps.getCharacteristic(CPS_MEASUREMENT);
        powerChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
          const value = (ev.target as BluetoothRemoteGATTCharacteristic).value;
          if (value) {
            callbacks.onTelemetry(parseCyclingPower(value, this.crankState));
          }
        });
        await powerChar.startNotifications();
        subscribedAny = true;
      } catch {
        // Handled below
      }
    }

    if (!subscribedAny) {
      throw new Error(
        'Connected to device, but neither FTMS (0x1826) nor Cycling Power (0x1818) could be subscribed.'
      );
    }

    return device.name || 'JetBlack Victory';
  }

  async connectHeartRate(callbacks: BleCallbacks): Promise<string> {
    if (!BleTrainerManager.isSupported()) {
      throw new Error('Web Bluetooth is not supported in this browser.');
    }

    const device = await navigator.bluetooth.requestDevice({
      filters: [
        { services: [HR_SERVICE] },
        { namePrefix: 'fenix' },
        { namePrefix: 'Fenix' },
        { namePrefix: 'Garmin' },
        { namePrefix: 'Forerunner' },
        { namePrefix: 'epix' },
      ],
      optionalServices: [HR_SERVICE],
    });

    this.hrDevice = device;
    device.addEventListener('gattserverdisconnected', () => {
      callbacks.onHrDisconnect();
    });

    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error('Failed to connect to Heart Rate monitor.');
    }

    const hrService = await server.getPrimaryService(HR_SERVICE);
    const hrChar = await hrService.getCharacteristic(HR_MEASUREMENT);
    hrChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
      const value = (ev.target as BluetoothRemoteGATTCharacteristic).value;
      if (value) {
        callbacks.onTelemetry(parseHeartRate(value));
      }
    });
    await hrChar.startNotifications();

    return device.name || 'Heart Rate Monitor';
  }

  private async reacquireControl(): Promise<void> {
    if (!this.ftmsControlChar) return;
    try {
      await this.writeControlRaw(new Uint8Array([0x00]).buffer);
      await new Promise((r) => setTimeout(r, 100));
      await this.writeControlRaw(new Uint8Array([0x07]).buffer);
    } catch {
      // Ignore if disconnected
    }
  }

  private async writeControlRaw(buf: ArrayBuffer): Promise<void> {
    if (!this.ftmsControlChar) return;
    if (typeof this.ftmsControlChar.writeValueWithResponse === 'function') {
      await this.ftmsControlChar.writeValueWithResponse(buf);
    } else {
      await this.ftmsControlChar.writeValue(buf);
    }
  }

  /**
   * Serialized GATT write queue with latest-value coalescing so rapid
   * virtual shifting never drops the final gear due to GATT busy errors.
   */
  private async enqueueControlWrite(buf: ArrayBuffer): Promise<void> {
    if (!this.ftmsControlChar) return;
    if (this.writeInFlight) {
      this.pendingControlBuf = buf;
      return;
    }

    this.writeInFlight = true;
    let next: ArrayBuffer | null = buf;
    try {
      while (next && this.ftmsControlChar) {
        const current = next;
        this.pendingControlBuf = null;
        try {
          await this.writeControlRaw(current);
        } catch {
          // Retry once after brief pause if trainer GATT was briefly busy
          await new Promise((r) => setTimeout(r, 60));
          try {
            await this.writeControlRaw(current);
          } catch {
            // Give up on this packet and proceed to any newer pending packet
          }
        }
        next = this.pendingControlBuf;
      }
    } finally {
      this.writeInFlight = false;
    }
  }

  /**
   * Apply virtual gear (1..24) to the JetBlack Victory.
   * Uses FTMS Set Target Resistance Level (opcode 0x04, uint8) across the trainer's
   * supported resistance range for immediate, unmistakable resistance changes, with
   * automatic fallback to FTMS Indoor Bike Simulation (0x11) if 0x04 is unsupported.
   */
  async setVirtualGear(gear: number): Promise<void> {
    if (!this.ftmsControlChar) return;
    const clamped = Math.max(1, Math.min(24, Math.round(gear)));

    if (!this.useSimFallback) {
      const fraction = (clamped - 1) / 23; // 0.0 at Gear 1 -> 1.0 at Gear 24
      const span = Math.max(10, this.resistanceMax - this.resistanceMin);
      const level = Math.round(this.resistanceMin + fraction * span);
      const buf = new ArrayBuffer(2);
      const view = new DataView(buf);
      view.setUint8(0, 0x04); // Set Target Resistance Level
      view.setUint8(1, Math.max(0, Math.min(255, level)));
      await this.enqueueControlWrite(buf);
      return;
    }

    const gradePercent = (clamped - 5) * 0.5; // Gear 1 = -2.0%, Gear 5 = 0.0%, Gear 24 = +9.5%
    const gradeRaw = Math.round(gradePercent * 100); // FTMS resolution: 0.01% (sint16 LE)

    const buf = new ArrayBuffer(7);
    const view = new DataView(buf);
    view.setUint8(0, 0x11); // Set Indoor Bike Simulation Parameters
    view.setInt16(1, 0, true); // Wind speed: 0 m/s
    view.setInt16(3, gradeRaw, true); // Grade in 0.01%
    view.setUint8(5, 40); // Crr = 0.0040
    view.setUint8(6, 51); // Cw = 0.51 kg/m

    await this.enqueueControlWrite(buf);
  }

  /**
   * Set FTMS Indoor Bike Simulation Grade (opcode 0x11) directly
   * for course simulations (e.g., IMLP loop / GPX elevation profile).
   */
  async setSimulationGrade(gradePercent: number): Promise<void> {
    if (!this.ftmsControlChar) return;
    const clamped = Math.max(-10, Math.min(15, gradePercent));
    const gradeRaw = Math.round(clamped * 100); // FTMS resolution: 0.01% (sint16 LE)

    const buf = new ArrayBuffer(7);
    const view = new DataView(buf);
    view.setUint8(0, 0x11); // Set Indoor Bike Simulation Parameters
    view.setInt16(1, 0, true); // Wind speed: 0 m/s
    view.setInt16(3, gradeRaw, true); // Grade in 0.01%
    view.setUint8(5, 40); // Crr = 0.0040
    view.setUint8(6, 51); // Cw = 0.51 kg/m

    await this.enqueueControlWrite(buf);
  }

  /**
   * Set FTMS ERG target power (opcode 0x05, sint16 LE in Watts)
   * for structured workout presets.
   */
  async setTargetPower(watts: number): Promise<void> {
    if (!this.ftmsControlChar) return;
    const clamped = Math.max(30, Math.min(1500, Math.round(watts)));
    const buf = new ArrayBuffer(3);
    const view = new DataView(buf);
    view.setUint8(0, 0x05); // Set Target Power
    view.setInt16(1, clamped, true);

    await this.enqueueControlWrite(buf);
  }

  disconnect(): void {
    if (this.trainerDevice?.gatt?.connected) {
      this.trainerDevice.gatt.disconnect();
    }
    if (this.hrDevice?.gatt?.connected) {
      this.hrDevice.gatt.disconnect();
    }
    this.trainerDevice = null;
    this.hrDevice = null;
    this.ftmsControlChar = null;
    this.writeInFlight = false;
    this.pendingControlBuf = null;
  }
}
