const ZWIFT_SERVICE_V1 = '00000001-19ca-4651-86e5-fa29dcdd09d1';
const ZWIFT_SERVICE_V2 = '0000fc82-0000-1000-8000-00805f9b34fb';

const ZWIFT_ASYNC_CHAR = '00000002-19ca-4651-86e5-fa29dcdd09d1';
const ZWIFT_SYNC_RX_CHAR = '00000003-19ca-4651-86e5-fa29dcdd09d1';
const ZWIFT_SYNC_TX_CHAR = '00000004-19ca-4651-86e5-fa29dcdd09d1';

// "RideOn" ASCII bytes required to wake Zwift Click / Play / Ride controllers
const RIDE_ON_HANDSHAKE = new Uint8Array([0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]);

export type ZwiftCockpitButton =
  | 'dpad_left'
  | 'dpad_up'
  | 'dpad_right'
  | 'dpad_down'
  | 'btn_a'
  | 'btn_b'
  | 'btn_z'
  | 'btn_y';

export interface ZwiftClickCallbacks {
  onShiftUp: () => void;
  onShiftDown: () => void;
  onCockpitButton?: (button: ZwiftCockpitButton) => void;
  onRawPacket?: (hex: string) => void;
  onDisconnect: () => void;
}

function toHex(data: DataView): string {
  const bytes: string[] = [];
  for (let i = 0; i < data.byteLength; i++) {
    bytes.push(data.getUint8(i).toString(16).padStart(2, '0'));
  }
  return bytes.join(' ');
}

function readVarint(data: DataView, start: number): { value: number; next: number } {
  let result = 0;
  let shift = 0;
  let i = start;
  while (i < data.byteLength) {
    const b = data.getUint8(i++);
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  return { value: result >>> 0, next: i };
}

interface ParsedButtonState {
  plusPressed: boolean;
  minusPressed: boolean;
  cockpitMask: number; // bitmask of ZwiftCockpitButton bits (active-high: 1 = pressed)
}

const COCKPIT_BITS: { mask: number; id: ZwiftCockpitButton }[] = [
  { mask: 0x0001, id: 'dpad_left' },
  { mask: 0x0002, id: 'dpad_up' },
  { mask: 0x0004, id: 'dpad_right' },
  { mask: 0x0008, id: 'dpad_down' },
  { mask: 0x0010, id: 'btn_a' },
  { mask: 0x0020, id: 'btn_b' },
  { mask: 0x0040, id: 'btn_z' },
  { mask: 0x0080, id: 'btn_y' },
];

/**
 * Parse Zwift Click v1 (0x37) and Zwift Click v2 / Play / Ride (0x23) payloads.
 * In 0x23 field 1 (tag 0x08), bits are active-low (0 = pressed):
 *   Bits 0..3 (0x0001..0x0008): Left D-Pad (Left, Up, Right, Down)
 *   Bits 4..7 (0x0010..0x0080): Right Face Buttons (A, B, Z, Y)
 *   Bit 8     (0x0100):         Left Shift Paddle (Down)
 *   Bit 12    (0x1000):         Right Shift Paddle (Up)
 */
function parseControllerState(data: DataView): ParsedButtonState | null {
  if (data.byteLength < 3) return null;
  const msgType = data.getUint8(0);

  if (msgType === 0x37) {
    let plusPressed = false;
    let minusPressed = false;
    let i = 1;
    while (i < data.byteLength) {
      const tag = data.getUint8(i++);
      const { value, next } = readVarint(data, i);
      i = next;
      if (tag === 0x08) plusPressed = value === 0;
      if (tag === 0x10) minusPressed = value === 0;
    }
    return { plusPressed, minusPressed, cockpitMask: 0 };
  }

  if (msgType === 0x23) {
    let i = 1;
    while (i < data.byteLength) {
      const tag = data.getUint8(i++);
      const { value, next } = readVarint(data, i);
      i = next;
      if (tag === 0x08) {
        const plusPressed = (value & 0x1000) === 0;
        const minusPressed = (value & 0x0100) === 0;
        const cockpitMask = (~value) & 0x00ff;
        return { plusPressed, minusPressed, cockpitMask };
      }
    }
  }

  return null;
}

export class ZwiftClickManager {
  private device: BluetoothDevice | null = null;
  private lastPlus = false;
  private lastMinus = false;
  private lastCockpitMask = 0;

  async connect(callbacks: ZwiftClickCallbacks): Promise<string> {
    if (typeof navigator === 'undefined' || !('bluetooth' in navigator)) {
      throw new Error('Web Bluetooth is not supported in this browser.');
    }

    const device = await navigator.bluetooth.requestDevice({
      filters: [
        { services: [ZWIFT_SERVICE_V1] },
        { services: [ZWIFT_SERVICE_V2] },
        { namePrefix: 'Zwift Click' },
        { namePrefix: 'Zwift' },
      ],
      optionalServices: [ZWIFT_SERVICE_V1, ZWIFT_SERVICE_V2],
    });

    this.device = device;
    this.lastPlus = false;
    this.lastMinus = false;
    this.lastCockpitMask = 0;

    device.addEventListener('gattserverdisconnected', () => {
      callbacks.onDisconnect();
    });

    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error('Failed to connect to Zwift controller GATT server.');
    }

    let service: BluetoothRemoteGATTService;
    try {
      service = await server.getPrimaryService(ZWIFT_SERVICE_V1);
    } catch {
      service = await server.getPrimaryService(ZWIFT_SERVICE_V2);
    }

    const asyncChar = await service.getCharacteristic(ZWIFT_ASYNC_CHAR);
    const rxChar = await service.getCharacteristic(ZWIFT_SYNC_RX_CHAR);

    try {
      const txChar = await service.getCharacteristic(ZWIFT_SYNC_TX_CHAR);
      txChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
        const value = (ev.target as BluetoothRemoteGATTCharacteristic).value;
        if (value) callbacks.onRawPacket?.(`TX: ${toHex(value)}`);
      });
      await txChar.startNotifications();
    } catch {
      // Optional on some firmware versions
    }

    asyncChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
      const value = (ev.target as BluetoothRemoteGATTCharacteristic).value;
      if (!value) return;
      callbacks.onRawPacket?.(toHex(value));

      const state = parseControllerState(value);
      if (!state) return;

      if (state.plusPressed && !this.lastPlus) {
        callbacks.onShiftUp();
      }
      if (state.minusPressed && !this.lastMinus) {
        callbacks.onShiftDown();
      }
      this.lastPlus = state.plusPressed;
      this.lastMinus = state.minusPressed;

      // Check rising edges on D-pad & right face buttons
      const newlyPressed = state.cockpitMask & ~this.lastCockpitMask;
      if (newlyPressed !== 0 && callbacks.onCockpitButton) {
        for (const btn of COCKPIT_BITS) {
          if ((newlyPressed & btn.mask) !== 0) {
            callbacks.onCockpitButton(btn.id);
          }
        }
      }
      this.lastCockpitMask = state.cockpitMask;
    });
    await asyncChar.startNotifications();

    if (rxChar.properties.writeWithoutResponse) {
      await rxChar.writeValueWithoutResponse(RIDE_ON_HANDSHAKE);
    } else {
      await rxChar.writeValue(RIDE_ON_HANDSHAKE);
    }

    return device.name || 'Zwift Controller';
  }

  disconnect(): void {
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.device = null;
  }
}
