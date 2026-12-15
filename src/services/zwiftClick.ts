const ZWIFT_SERVICE_V1 = '00000001-19ca-4651-86e5-fa29dcdd09d1';
const ZWIFT_SERVICE_V2 = '0000fc82-0000-1000-8000-00805f9b34fb';

const ZWIFT_ASYNC_CHAR = '00000002-19ca-4651-86e5-fa29dcdd09d1';
const ZWIFT_SYNC_RX_CHAR = '00000003-19ca-4651-86e5-fa29dcdd09d1';
const ZWIFT_SYNC_TX_CHAR = '00000004-19ca-4651-86e5-fa29dcdd09d1';

// "RideOn" ASCII bytes required to wake Zwift Click / Play controllers
const RIDE_ON_HANDSHAKE = new Uint8Array([0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e]);

export interface ZwiftClickCallbacks {
  onShiftUp: () => void;
  onShiftDown: () => void;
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

/**
 * Parse Zwift Click v1 (0x37) and Zwift Click v2 / Play (0x23) button payloads.
 * - 0x37 (Click v1): field 1 (0x08) = Plus (0=pressed, 1=released),
 *                    field 2 (0x10) = Minus (0=pressed, 1=released)
 * - 0x23 (Click v2 / Ride): field 1 (0x08) = active-low button bitmask
 *   where bit 0 (0x01) = Shift Up / Right, bit 1 (0x02) = Shift Down / Left
 */
function parseClickButtons(
  data: DataView
): { plusPressed: boolean; minusPressed: boolean } | null {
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
    return { plusPressed, minusPressed };
  }

  if (msgType === 0x23) {
    let i = 1;
    while (i < data.byteLength) {
      const tag = data.getUint8(i++);
      const { value, next } = readVarint(data, i);
      i = next;
      if (tag === 0x08) {
        // Active-low bitmask on Zwift Click v2 / Play / Ride controllers:
        // Bit 12 (0x1000) = Right Shift Up  (23 08 ff df ff ff 0f)
        // Bit 8  (0x0100) = Left Shift Down (23 08 ff fd ff ff 0f)
        const plusPressed = (value & 0x1000) === 0;
        const minusPressed = (value & 0x0100) === 0;
        return { plusPressed, minusPressed };
      }
    }
  }

  return null;
}

export class ZwiftClickManager {
  private device: BluetoothDevice | null = null;
  private lastPlus = false;
  private lastMinus = false;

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

    device.addEventListener('gattserverdisconnected', () => {
      callbacks.onDisconnect();
    });

    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error('Failed to connect to Zwift Click GATT server.');
    }

    // Try v1 service first, then v2 (0xFC82)
    let service: BluetoothRemoteGATTService;
    try {
      service = await server.getPrimaryService(ZWIFT_SERVICE_V1);
    } catch {
      service = await server.getPrimaryService(ZWIFT_SERVICE_V2);
    }

    const asyncChar = await service.getCharacteristic(ZWIFT_ASYNC_CHAR);
    const rxChar = await service.getCharacteristic(ZWIFT_SYNC_RX_CHAR);

    // Subscribe to sync TX indications BEFORE sending RideOn handshake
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

    // Subscribe to button notifications
    asyncChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
      const value = (ev.target as BluetoothRemoteGATTCharacteristic).value;
      if (!value) return;
      callbacks.onRawPacket?.(toHex(value));

      const state = parseClickButtons(value);
      if (!state) return;

      if (state.plusPressed && !this.lastPlus) {
        callbacks.onShiftUp();
      }
      if (state.minusPressed && !this.lastMinus) {
        callbacks.onShiftDown();
      }
      this.lastPlus = state.plusPressed;
      this.lastMinus = state.minusPressed;
    });
    await asyncChar.startNotifications();

    // Send "RideOn" handshake to start button event streaming
    if (rxChar.properties.writeWithoutResponse) {
      await rxChar.writeValueWithoutResponse(RIDE_ON_HANDSHAKE);
    } else {
      await rxChar.writeValue(RIDE_ON_HANDSHAKE);
    }

    return device.name || 'Zwift Click';
  }

  disconnect(): void {
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.device = null;
  }
}
