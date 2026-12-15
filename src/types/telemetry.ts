export interface TelemetrySample {
  /** Unix timestamp in seconds (float, for uPlot) */
  timestamp: number;
  /** Instantaneous power in Watts */
  power: number | null;
  /** Cadence in RPM */
  cadence: number | null;
  /** Speed in km/h */
  speed: number | null;
  /** Heart rate in BPM */
  heartRate: number | null;
}

export interface PartialTelemetry {
  power?: number;
  cadence?: number;
  speed?: number;
  heartRate?: number;
  /** Cumulative distance in meters (if reported by FTMS) */
  distanceMeters?: number;
  source: 'ftms' | 'cps' | 'hr' | 'sim';
}

export type ConnectionMode = 'disconnected' | 'ble' | 'simulator';

export type TimeWindowSeconds = 60 | 300 | 900 | 1800;

export interface SeriesStats {
  current: number | null;
  min: number | null;
  max: number | null;
  avg: number | null;
}

export interface DeviceStatus {
  mode: ConnectionMode;
  trainerName: string | null;
  hrDeviceName: string | null;
  shifterNames: string[];
  error: string | null;
  sampleCount: number;
  hz: number;
}
