export type WorkoutDifficulty = 'Easy' | 'Moderate' | 'Hard' | 'Very Hard';

export interface WorkoutInterval {
  name: string;
  durationSec: number;
  /** Fraction of FTP, e.g. 0.88 = 88% FTP */
  ftpPercent: number;
  targetCadence?: number;
}

export interface WorkoutPreset {
  id: string;
  name: string;
  difficulty: WorkoutDifficulty;
  tempo: string;
  totalMinutes: number;
  intervals: WorkoutInterval[];
}

export function zoneColor(ftpPercent: number): string {
  if (ftpPercent < 0.6) return '#6e7785'; // Z1 Recovery
  if (ftpPercent < 0.76) return '#5794f2'; // Z2 Endurance
  if (ftpPercent < 0.9) return '#73bf69'; // Z3 Tempo / Sweet Spot
  if (ftpPercent < 1.05) return '#ff9830'; // Z4 Threshold
  return '#f2495c'; // Z5 VO2 Max / Anaerobic
}

export const WORKOUT_PRESETS: WorkoutPreset[] = [
  {
    id: 'quick-spin',
    name: 'Quick Spin',
    difficulty: 'Easy',
    tempo: 'Recovery',
    totalMinutes: 15,
    intervals: [
      { name: 'Warmup', durationSec: 180, ftpPercent: 0.52, targetCadence: 85 },
      { name: 'Steady Z2', durationSec: 540, ftpPercent: 0.65, targetCadence: 88 },
      { name: 'Cooldown', durationSec: 180, ftpPercent: 0.48, targetCadence: 80 },
    ],
  },
  {
    id: 'tempo-builder',
    name: 'Tempo Builder',
    difficulty: 'Moderate',
    tempo: 'Tempo',
    totalMinutes: 30,
    intervals: [
      { name: 'Warmup', durationSec: 300, ftpPercent: 0.58, targetCadence: 86 },
      { name: 'Tempo 1', durationSec: 480, ftpPercent: 0.82, targetCadence: 90 },
      { name: 'Recovery', durationSec: 180, ftpPercent: 0.55, targetCadence: 82 },
      { name: 'Tempo 2', durationSec: 480, ftpPercent: 0.84, targetCadence: 90 },
      { name: 'Cooldown', durationSec: 360, ftpPercent: 0.5, targetCadence: 80 },
    ],
  },
  {
    id: 'sweet-spot',
    name: 'Sweet Spot 3x10',
    difficulty: 'Hard',
    tempo: 'Sweet Spot',
    totalMinutes: 45,
    intervals: [
      { name: 'Warmup', durationSec: 360, ftpPercent: 0.6, targetCadence: 88 },
      { name: 'Sweet Spot 1', durationSec: 600, ftpPercent: 0.9, targetCadence: 92 },
      { name: 'Recovery', durationSec: 180, ftpPercent: 0.55, targetCadence: 82 },
      { name: 'Sweet Spot 2', durationSec: 600, ftpPercent: 0.9, targetCadence: 92 },
      { name: 'Recovery', durationSec: 180, ftpPercent: 0.55, targetCadence: 82 },
      { name: 'Sweet Spot 3', durationSec: 600, ftpPercent: 0.92, targetCadence: 92 },
      { name: 'Cooldown', durationSec: 180, ftpPercent: 0.5, targetCadence: 80 },
    ],
  },
  {
    id: 'vo2-microbursts',
    name: 'VO2 Max 6x1m',
    difficulty: 'Very Hard',
    tempo: 'VO2 Max',
    totalMinutes: 25,
    intervals: [
      { name: 'Warmup', durationSec: 300, ftpPercent: 0.6, targetCadence: 88 },
      { name: 'VO2 #1', durationSec: 60, ftpPercent: 1.18, targetCadence: 100 },
      { name: 'Rest', durationSec: 90, ftpPercent: 0.52, targetCadence: 82 },
      { name: 'VO2 #2', durationSec: 60, ftpPercent: 1.18, targetCadence: 100 },
      { name: 'Rest', durationSec: 90, ftpPercent: 0.52, targetCadence: 82 },
      { name: 'VO2 #3', durationSec: 60, ftpPercent: 1.18, targetCadence: 100 },
      { name: 'Rest', durationSec: 90, ftpPercent: 0.52, targetCadence: 82 },
      { name: 'VO2 #4', durationSec: 60, ftpPercent: 1.2, targetCadence: 100 },
      { name: 'Rest', durationSec: 90, ftpPercent: 0.52, targetCadence: 82 },
      { name: 'VO2 #5', durationSec: 60, ftpPercent: 1.2, targetCadence: 100 },
      { name: 'Rest', durationSec: 90, ftpPercent: 0.52, targetCadence: 82 },
      { name: 'VO2 #6', durationSec: 60, ftpPercent: 1.22, targetCadence: 102 },
      { name: 'Cooldown', durationSec: 390, ftpPercent: 0.5, targetCadence: 80 },
    ],
  },
  {
    id: 'threshold-ramp',
    name: 'Threshold Ramp',
    difficulty: 'Hard',
    tempo: 'Threshold',
    totalMinutes: 40,
    intervals: [
      { name: 'Warmup', durationSec: 300, ftpPercent: 0.58, targetCadence: 86 },
      { name: 'Endurance', durationSec: 300, ftpPercent: 0.75, targetCadence: 88 },
      { name: 'Tempo', durationSec: 300, ftpPercent: 0.86, targetCadence: 90 },
      { name: 'Threshold 1', durationSec: 600, ftpPercent: 0.98, targetCadence: 93 },
      { name: 'Recovery', durationSec: 300, ftpPercent: 0.55, targetCadence: 82 },
      { name: 'Threshold 2', durationSec: 300, ftpPercent: 1.02, targetCadence: 94 },
      { name: 'Cooldown', durationSec: 300, ftpPercent: 0.5, targetCadence: 80 },
    ],
  },
  {
    id: 'zone-2-hour',
    name: '1hr Zone 2 Endurance',
    difficulty: 'Moderate',
    tempo: 'Zone 2',
    totalMinutes: 60,
    intervals: [
      { name: 'Warmup', durationSec: 300, ftpPercent: 0.55, targetCadence: 85 },
      { name: 'Zone 2 Steady', durationSec: 3000, ftpPercent: 0.68, targetCadence: 88 },
      { name: 'Cooldown', durationSec: 300, ftpPercent: 0.5, targetCadence: 80 },
    ],
  },
];

export interface ActiveIntervalInfo {
  index: number;
  interval: WorkoutInterval;
  targetWatts: number;
  intervalRemainingSec: number;
  totalDurationSec: number;
  totalRemainingSec: number;
  finished: boolean;
}

export function getActiveInterval(
  preset: WorkoutPreset,
  elapsedSec: number,
  ftp: number
): ActiveIntervalInfo {
  const totalDurationSec = preset.intervals.reduce((acc, it) => acc + it.durationSec, 0);
  let cursor = 0;

  for (let i = 0; i < preset.intervals.length; i++) {
    const it = preset.intervals[i];
    if (elapsedSec < cursor + it.durationSec) {
      return {
        index: i,
        interval: it,
        targetWatts: Math.round(it.ftpPercent * ftp),
        intervalRemainingSec: Math.max(0, Math.ceil(cursor + it.durationSec - elapsedSec)),
        totalDurationSec,
        totalRemainingSec: Math.max(0, Math.ceil(totalDurationSec - elapsedSec)),
        finished: false,
      };
    }
    cursor += it.durationSec;
  }

  const last = preset.intervals[preset.intervals.length - 1];
  return {
    index: preset.intervals.length - 1,
    interval: last,
    targetWatts: Math.round(last.ftpPercent * ftp),
    intervalRemainingSec: 0,
    totalDurationSec,
    totalRemainingSec: 0,
    finished: true,
  };
}
