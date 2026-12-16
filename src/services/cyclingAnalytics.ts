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
  avgPower: number | null;
  wkg: number | null;
  np: number | null;
  vi: number | null;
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
    avgPower: null,
    wkg: null,
    np: null,
    vi: null,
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
 * Wall-clock 1-Hz bucketed cycling analytics tracker.
 * Immune to variable BLE notification rates (e.g. 2–4 Hz FTMS packets):
 * - 3s rolling power & W/kg
 * - Coggan 30s Normalized Power (NP), VI, IF, TSS, kJ
 * - Time-in-Zone (Z1–Z5)
 * - Session Peak Power Curve (exact 5s, 1m, 5m, 20m windows)
 */
export class CyclingAnalyticsTracker {
  private secHistory: number[] = []; // Strictly 1 entry per elapsed active second
  private totalPowerSum = 0;
  private currentBucketSec: number | null = null;
  private bucketSum = 0;
  private bucketCount = 0;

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
  private lastMetrics: TrainingLoadMetrics = createEmptyAnalytics();

  reset(): void {
    this.secHistory = [];
    this.totalPowerSum = 0;
    this.currentBucketSec = null;
    this.bucketSum = 0;
    this.bucketCount = 0;
    this.rolling30Sum = 0;
    this.npFourthSum = 0;
    this.npFourthCount = 0;
    this.totalWorkJoules = 0;
    this.activeSeconds = 0;
    this.zoneSeconds = [0, 0, 0, 0, 0];
    this.peaks = { best5s: null, best1m: null, best5m: null, best20m: null };
    this.lastMetrics = createEmptyAnalytics();
  }

  private rollingMean(windowSec: number): number | null {
    const len = this.secHistory.length;
    if (len < windowSec) return null;
    let sum = 0;
    for (let i = len - windowSec; i < len; i++) {
      sum += this.secHistory[i];
    }
    return sum / windowSec;
  }

  private commitOneSecondSample(p: number): void {
    this.secHistory.push(p);
    this.totalPowerSum += p;

    this.rolling30Sum += p;
    const len = this.secHistory.length;
    if (len > 30) {
      this.rolling30Sum -= this.secHistory[len - 31];
    }
    if (len >= 30) {
      const avg30 = this.rolling30Sum / 30;
      this.npFourthSum += avg30 ** 4;
      this.npFourthCount += 1;
    }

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

  ingest(
    powerW: number | null,
    dtSec: number,
    ftp: number,
    weightKg: number,
    nowMs = Date.now()
  ): TrainingLoadMetrics {
    const safeDt = dtSec > 0 && dtSec < 10 ? dtSec : 1;

    if (powerW !== null && Number.isFinite(powerW)) {
      const p = Math.max(0, powerW);

      // Continuous work (J), active duration, and time-in-zone
      this.totalWorkJoules += p * safeDt;
      if (p > 5) {
        this.activeSeconds += safeDt;
      }

      const ratio = ftp > 0 ? p / ftp : 0;
      const zIdx =
        ratio < 0.55 ? 0 : ratio < 0.75 ? 1 : ratio < 0.9 ? 2 : ratio < 1.05 ? 3 : 4;
      this.zoneSeconds[zIdx] += safeDt;

      // 1-Hz wall-clock bucketing for rolling windows & peak power curve
      const wallSec = Math.floor(nowMs / 1000);
      if (this.currentBucketSec === null) {
        this.currentBucketSec = wallSec;
        this.bucketSum = p;
        this.bucketCount = 1;
      } else if (wallSec === this.currentBucketSec) {
        this.bucketSum += p;
        this.bucketCount += 1;
      } else {
        const finalizedAvg = this.bucketSum / Math.max(1, this.bucketCount);
        const gap = Math.min(5, Math.max(1, wallSec - this.currentBucketSec));
        for (let g = 0; g < gap; g++) {
          this.commitOneSecondSample(finalizedAvg);
        }
        this.currentBucketSec = wallSec;
        this.bucketSum = p;
        this.bucketCount = 1;
      }
    }

    // Live 3s rolling power includes current in-flight second + previous 2 finalized seconds
    const liveCurrentSec =
      this.bucketCount > 0 ? this.bucketSum / this.bucketCount : null;
    const histLen = this.secHistory.length;
    let power3s: number | null = liveCurrentSec;
    if (liveCurrentSec !== null && histLen > 0) {
      const take = Math.min(2, histLen);
      let sum = liveCurrentSec;
      for (let i = histLen - take; i < histLen; i++) {
        sum += this.secHistory[i];
      }
      power3s = sum / (1 + take);
    }

    const wkg = power3s !== null && weightKg > 0 ? power3s / weightKg : null;
    const avgPower =
      histLen > 0
        ? this.totalPowerSum / histLen
        : liveCurrentSec;
    const np =
      this.npFourthCount > 0 ? Math.pow(this.npFourthSum / this.npFourthCount, 0.25) : null;
    const vi = np !== null && avgPower !== null && avgPower > 10 ? np / avgPower : null;
    const intensityFactor = np !== null && ftp > 0 ? np / ftp : null;
    const tss =
      np !== null && intensityFactor !== null && ftp > 0
        ? ((this.activeSeconds * np * intensityFactor) / (ftp * 3600)) * 100
        : 0;

    this.lastMetrics = {
      power3s,
      avgPower,
      wkg,
      np,
      vi,
      intensityFactor,
      tss,
      kilojoules: this.totalWorkJoules / 1000,
      zones: ZONE_DEFS.map((z, i) => ({ ...z, seconds: this.zoneSeconds[i] })),
      peaks: { ...this.peaks },
    };
    return this.lastMetrics;
  }

  notifyPaused(): void {
    this.currentBucketSec = null;
    this.bucketSum = 0;
    this.bucketCount = 0;
  }
}
