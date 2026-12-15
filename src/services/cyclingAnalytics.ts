export interface ZoneBucket {
  id: 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5';
  label: string;
  range: string;
  color: string;
  seconds: number;
}

export interface PeakPowerCurve {
  best5s: number | null;
  best1m: number | null;
  best5m: number | null;
  best20m: number | null;
}

export interface TrainingLoadMetrics {
  power3s: number | null;
  wkg: number | null;
  np: number | null;
  intensityFactor: number | null;
  tss: number;
  kilojoules: number;
  zones: ZoneBucket[];
  peaks: PeakPowerCurve;
}

const ZONE_DEFS: Omit<ZoneBucket, 'seconds'>[] = [
  { id: 'Z1', label: 'Recovery', range: '<55%', color: '#6e7785' },
  { id: 'Z2', label: 'Endurance', range: '55–75%', color: '#5794f2' },
  { id: 'Z3', label: 'Tempo', range: '75–90%', color: '#73bf69' },
  { id: 'Z4', label: 'Threshold', range: '90–105%', color: '#ff9830' },
  { id: 'Z5', label: 'VO2 Max', range: '>105%', color: '#f2495c' },
];

export function createEmptyAnalytics(): TrainingLoadMetrics {
  return {
    power3s: null,
    wkg: null,
    np: null,
    intensityFactor: null,
    tss: 0,
    kilojoules: 0,
    zones: ZONE_DEFS.map((z) => ({ ...z, seconds: 0 })),
    peaks: {
      best5s: null,
      best1m: null,
      best5m: null,
      best20m: null,
    },
  };
}

/**
 * Stateful real-time cycling analytics tracker:
 * - 3s rolling power & W/kg
 * - Coggan Normalized Power (NP), IF, TSS, kJ
 * - Time-in-Zone (Z1–Z5)
 * - Session Peak Power Curve (5s, 1m, 5m, 20m)
 */
export class CyclingAnalyticsTracker {
  private powerHistory: number[] = []; // ~1 Hz samples
  private rolling30Sum = 0;
  private npFourthSum = 0;
  private npFourthCount = 0;
  private totalWorkJoules = 0;
  private activeSeconds = 0;
  private zoneSeconds: number[] = [0, 0, 0, 0, 0];
  private peaks: PeakPowerCurve = {
    best5s: null,
    best1m: null,
    best5m: null,
    best20m: null,
  };

  reset(): void {
    this.powerHistory = [];
    this.rolling30Sum = 0;
    this.npFourthSum = 0;
    this.npFourthCount = 0;
    this.totalWorkJoules = 0;
    this.activeSeconds = 0;
    this.zoneSeconds = [0, 0, 0, 0, 0];
    this.peaks = { best5s: null, best1m: null, best5m: null, best20m: null };
  }

  private rollingMean(windowSize: number): number | null {
    const len = this.powerHistory.length;
    if (len < windowSize) return null;
    let sum = 0;
    for (let i = len - windowSize; i < len; i++) {
      sum += this.powerHistory[i];
    }
    return sum / windowSize;
  }

  ingest(powerW: number | null, dtSec: number, ftp: number, weightKg: number): TrainingLoadMetrics {
    const safeDt = dtSec > 0 && dtSec < 10 ? dtSec : 1;

    if (powerW !== null && Number.isFinite(powerW)) {
      const p = Math.max(0, powerW);
      this.powerHistory.push(p);

      // Energy & active time
      this.totalWorkJoules += p * safeDt;
      if (p > 5) {
        this.activeSeconds += safeDt;
      }

      // Time-in-Zone
      const ratio = ftp > 0 ? p / ftp : 0;
      const zIdx =
        ratio < 0.55 ? 0 : ratio < 0.75 ? 1 : ratio < 0.9 ? 2 : ratio < 1.05 ? 3 : 4;
      this.zoneSeconds[zIdx] += safeDt;

      // 30s rolling average for Normalized Power (NP)
      this.rolling30Sum += p;
      const len = this.powerHistory.length;
      if (len > 30) {
        this.rolling30Sum -= this.powerHistory[len - 31];
      }
      if (len >= 30) {
        const avg30 = this.rolling30Sum / 30;
        this.npFourthSum += avg30 ** 4;
        this.npFourthCount += 1;
      }

      // Peak Power Curve (5s, 1m, 5m, 20m)
      const checkPeak = (key: keyof PeakPowerCurve, win: number) => {
        const m = this.rollingMean(win);
        if (m !== null && (this.peaks[key] === null || m > this.peaks[key]!)) {
          this.peaks[key] = Math.round(m);
        }
      };
      checkPeak('best5s', 5);
      checkPeak('best1m', 60);
      checkPeak('best5m', 300);
      checkPeak('best20m', 1200);
    }

    const len = this.powerHistory.length;
    let power3s: number | null = null;
    if (len > 0) {
      const n = Math.min(3, len);
      let s = 0;
      for (let i = len - n; i < len; i++) s += this.powerHistory[i];
      power3s = s / n;
    }

    const wkg = power3s !== null && weightKg > 0 ? power3s / weightKg : null;
    const np =
      this.npFourthCount > 0 ? Math.pow(this.npFourthSum / this.npFourthCount, 0.25) : null;
    const intensityFactor = np !== null && ftp > 0 ? np / ftp : null;
    const tss =
      np !== null && intensityFactor !== null && ftp > 0
        ? ((this.activeSeconds * np * intensityFactor) / (ftp * 3600)) * 100
        : 0;

    return {
      power3s,
      wkg,
      np,
      intensityFactor,
      tss,
      kilojoules: this.totalWorkJoules / 1000,
      zones: ZONE_DEFS.map((z, i) => ({ ...z, seconds: this.zoneSeconds[i] })),
      peaks: { ...this.peaks },
    };
  }
}
