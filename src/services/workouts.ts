export type WorkoutDifficulty = 'Easy' | 'Moderate' | 'Hard' | 'Very Hard';
export type WorkoutCategory = 'imlp' | 'general';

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
  category: WorkoutCategory;
  difficulty: WorkoutDifficulty;
  tempo: string;
  totalMinutes: number;
  coachNote?: string;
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
  // === IMLP 5-HOUR GOAL WORKOUTS ===
  {
    id: 'imlp-ftp-test',
    name: 'IMLP 20m FTP Benchmark',
    category: 'imlp',
    difficulty: 'Very Hard',
    tempo: 'Assessment',
    totalMinutes: 45,
    coachNote: 'Multiply your 20m peak average watts by 0.95 to update your FTP.',
    intervals: [
      { name: 'Warmup', durationSec: 480, ftpPercent: 0.58, targetCadence: 88 },
      { name: 'Opener 1', durationSec: 60, ftpPercent: 1.1, targetCadence: 98 },
      { name: 'Spin', durationSec: 60, ftpPercent: 0.52, targetCadence: 85 },
      { name: 'Opener 2', durationSec: 60, ftpPercent: 1.15, targetCadence: 100 },
      { name: 'Easy', durationSec: 180, ftpPercent: 0.52, targetCadence: 85 },
      { name: '5m Blowout', durationSec: 300, ftpPercent: 1.08, targetCadence: 95 },
      { name: 'Recovery', durationSec: 360, ftpPercent: 0.5, targetCadence: 82 },
      { name: '20m FTP Test Effort', durationSec: 1200, ftpPercent: 1.05, targetCadence: 92 },
    ],
  },
  {
    id: 'imlp-90m-base',
    name: 'IMLP 90m Winter Z2 + Cadence',
    category: 'imlp',
    difficulty: 'Moderate',
    tempo: 'Aerobic Base',
    totalMinutes: 90,
    coachNote: 'Builds fat-adapted 5hr durability with 98 RPM cadence Efficiency drills every 15m.',
    intervals: [
      { name: 'Warmup', durationSec: 480, ftpPercent: 0.56, targetCadence: 86 },
      { name: 'Z2 Block 1', durationSec: 900, ftpPercent: 0.68, targetCadence: 88 },
      { name: 'Fast Spin 1 (98 RPM)', durationSec: 120, ftpPercent: 0.73, targetCadence: 98 },
      { name: 'Z2 Block 2', durationSec: 900, ftpPercent: 0.69, targetCadence: 88 },
      { name: 'Fast Spin 2 (98 RPM)', durationSec: 120, ftpPercent: 0.73, targetCadence: 98 },
      { name: 'Z2 Block 3', durationSec: 900, ftpPercent: 0.7, targetCadence: 89 },
      { name: 'Fast Spin 3 (98 RPM)', durationSec: 120, ftpPercent: 0.74, targetCadence: 98 },
      { name: 'Z2 Block 4', durationSec: 1440, ftpPercent: 0.7, targetCadence: 89 },
      { name: 'Cooldown', durationSec: 420, ftpPercent: 0.5, targetCadence: 82 },
    ],
  },
  {
    id: 'imlp-ss-3x15',
    name: 'IMLP Aero Sweet Spot 3x15',
    category: 'imlp',
    difficulty: 'Hard',
    tempo: 'Sweet Spot',
    totalMinutes: 65,
    coachNote: '45m at 88–90% FTP in aero posture—bridges winter base into 2x20 threshold.',
    intervals: [
      { name: 'Warmup', durationSec: 480, ftpPercent: 0.58, targetCadence: 88 },
      { name: 'Aero Sweet Spot 1 (15m)', durationSec: 900, ftpPercent: 0.88, targetCadence: 90 },
      { name: 'Recovery', durationSec: 240, ftpPercent: 0.54, targetCadence: 84 },
      { name: 'Aero Sweet Spot 2 (15m)', durationSec: 900, ftpPercent: 0.89, targetCadence: 90 },
      { name: 'Recovery', durationSec: 240, ftpPercent: 0.54, targetCadence: 84 },
      { name: 'Aero Sweet Spot 3 (15m)', durationSec: 900, ftpPercent: 0.9, targetCadence: 91 },
      { name: 'Cooldown', durationSec: 240, ftpPercent: 0.5, targetCadence: 82 },
    ],
  },
  {
    id: 'imlp-aero-lock',
    name: 'IMLP Jay Flats Aero Lock 3x18',
    category: 'imlp',
    difficulty: 'Moderate',
    tempo: 'Aero Race Pace',
    totalMinutes: 75,
    coachNote: 'Stay locked in aero TT bars at 90 RPM for all 18m blocks—free speed toward 22.4 mph.',
    intervals: [
      { name: 'Warmup', durationSec: 480, ftpPercent: 0.58, targetCadence: 86 },
      { name: 'Aero Block 1 (TT Bars)', durationSec: 1080, ftpPercent: 0.74, targetCadence: 90 },
      { name: 'Sit Up & Fuel', durationSec: 240, ftpPercent: 0.56, targetCadence: 84 },
      { name: 'Aero Block 2 (TT Bars)', durationSec: 1080, ftpPercent: 0.75, targetCadence: 90 },
      { name: 'Sit Up & Fuel', durationSec: 240, ftpPercent: 0.56, targetCadence: 84 },
      { name: 'Aero Block 3 (TT Bars)', durationSec: 1080, ftpPercent: 0.76, targetCadence: 91 },
      { name: 'Cooldown', durationSec: 300, ftpPercent: 0.5, targetCadence: 80 },
    ],
  },
  {
    id: 'imlp-three-bears',
    name: 'IMLP Three Bears Over-Unders',
    category: 'imlp',
    difficulty: 'Hard',
    tempo: 'Hill Pacing',
    totalMinutes: 60,
    coachNote: 'Simulates Mama, Baby & Papa Bear climbs capped at 86-90% FTP without spiking VI.',
    intervals: [
      { name: 'Warmup', durationSec: 480, ftpPercent: 0.6, targetCadence: 88 },
      { name: 'Wilmington Approach', durationSec: 300, ftpPercent: 0.75, targetCadence: 90 },
      { name: 'Mama Bear Climb', durationSec: 240, ftpPercent: 0.86, targetCadence: 78 },
      { name: 'Crest Settle', durationSec: 120, ftpPercent: 0.73, targetCadence: 88 },
      { name: 'Baby Bear Climb', durationSec: 240, ftpPercent: 0.88, targetCadence: 78 },
      { name: 'Crest Settle', durationSec: 120, ftpPercent: 0.73, targetCadence: 88 },
      { name: 'Papa Bear Climb', durationSec: 300, ftpPercent: 0.9, targetCadence: 76 },
      { name: 'Town Spin Recovery', durationSec: 240, ftpPercent: 0.55, targetCadence: 85 },
      { name: 'Loop 2: Mama Bear', durationSec: 240, ftpPercent: 0.86, targetCadence: 78 },
      { name: 'Crest Settle', durationSec: 120, ftpPercent: 0.74, targetCadence: 88 },
      { name: 'Loop 2: Baby Bear', durationSec: 240, ftpPercent: 0.88, targetCadence: 78 },
      { name: 'Crest Settle', durationSec: 120, ftpPercent: 0.74, targetCadence: 88 },
      { name: 'Loop 2: Papa Bear', durationSec: 300, ftpPercent: 0.91, targetCadence: 76 },
      { name: 'Into T2 Aero Push', durationSec: 240, ftpPercent: 0.76, targetCadence: 92 },
      { name: 'Cooldown', durationSec: 300, ftpPercent: 0.5, targetCadence: 82 },
    ],
  },
  {
    id: 'imlp-torque',
    name: 'IMLP Notch Low-Cadence Torque 4x8',
    category: 'imlp',
    difficulty: 'Hard',
    tempo: 'Climb Strength',
    totalMinutes: 55,
    coachNote: 'Ride the 8m efforts seated at 64 RPM to build muscular endurance for 7,100 ft of climbing.',
    intervals: [
      { name: 'Warmup', durationSec: 480, ftpPercent: 0.58, targetCadence: 88 },
      { name: 'Torque 1 (64 RPM)', durationSec: 480, ftpPercent: 0.85, targetCadence: 64 },
      { name: 'High-RPM Spin', durationSec: 180, ftpPercent: 0.55, targetCadence: 94 },
      { name: 'Torque 2 (64 RPM)', durationSec: 480, ftpPercent: 0.85, targetCadence: 64 },
      { name: 'High-RPM Spin', durationSec: 180, ftpPercent: 0.55, targetCadence: 94 },
      { name: 'Torque 3 (64 RPM)', durationSec: 480, ftpPercent: 0.87, targetCadence: 64 },
      { name: 'High-RPM Spin', durationSec: 180, ftpPercent: 0.55, targetCadence: 94 },
      { name: 'Torque 4 (64 RPM)', durationSec: 480, ftpPercent: 0.87, targetCadence: 64 },
      { name: 'Cooldown', durationSec: 360, ftpPercent: 0.5, targetCadence: 84 },
    ],
  },
  {
    id: 'imlp-2x20-ftp',
    name: 'IMLP 5hr FTP Builder 2x20',
    category: 'imlp',
    difficulty: 'Hard',
    tempo: 'Threshold',
    totalMinutes: 65,
    coachNote: 'Raises your FTP ceiling so 22.4 mph watts sit comfortably at 0.73–0.74 IF.',
    intervals: [
      { name: 'Warmup', durationSec: 600, ftpPercent: 0.6, targetCadence: 88 },
      { name: 'Threshold 1 (20m)', durationSec: 1200, ftpPercent: 0.97, targetCadence: 92 },
      { name: 'Active Recovery', durationSec: 300, ftpPercent: 0.54, targetCadence: 84 },
      { name: 'Threshold 2 (20m)', durationSec: 1200, ftpPercent: 0.98, targetCadence: 92 },
      { name: 'Cooldown', durationSec: 600, ftpPercent: 0.5, targetCadence: 82 },
    ],
  },
  {
    id: 'imlp-vo2-ceiling',
    name: 'IMLP VO2 Ceiling Booster 5x3m',
    category: 'imlp',
    difficulty: 'Very Hard',
    tempo: 'VO2 Max',
    totalMinutes: 50,
    coachNote: 'Pulls up your aerobic ceiling ahead of threshold & race-specific blocks.',
    intervals: [
      { name: 'Warmup', durationSec: 600, ftpPercent: 0.6, targetCadence: 90 },
      { name: 'VO2 1', durationSec: 180, ftpPercent: 1.13, targetCadence: 98 },
      { name: 'Recovery', durationSec: 180, ftpPercent: 0.52, targetCadence: 84 },
      { name: 'VO2 2', durationSec: 180, ftpPercent: 1.13, targetCadence: 98 },
      { name: 'Recovery', durationSec: 180, ftpPercent: 0.52, targetCadence: 84 },
      { name: 'VO2 3', durationSec: 180, ftpPercent: 1.14, targetCadence: 98 },
      { name: 'Recovery', durationSec: 180, ftpPercent: 0.52, targetCadence: 84 },
      { name: 'VO2 4', durationSec: 180, ftpPercent: 1.15, targetCadence: 100 },
      { name: 'Recovery', durationSec: 180, ftpPercent: 0.52, targetCadence: 84 },
      { name: 'VO2 5', durationSec: 180, ftpPercent: 1.15, targetCadence: 100 },
      { name: 'Cooldown', durationSec: 600, ftpPercent: 0.5, targetCadence: 82 },
    ],
  },
  {
    id: 'imlp-2hr-rehearsal',
    name: 'IMLP 2hr Loop Dress Rehearsal',
    category: 'imlp',
    difficulty: 'Hard',
    tempo: '5hr Race Sim',
    totalMinutes: 120,
    coachNote: 'Full 1-loop pacing & fueling rehearsal (target 85-90g carbs/hr, VI <= 1.05).',
    intervals: [
      { name: 'Lake Placid Rollout', durationSec: 480, ftpPercent: 0.62, targetCadence: 88 },
      { name: 'Cascade Pass Climb', durationSec: 480, ftpPercent: 0.82, targetCadence: 82 },
      { name: 'Keene Descent Tuck', durationSec: 480, ftpPercent: 0.58, targetCadence: 92 },
      { name: 'Jay Aero Flats', durationSec: 1200, ftpPercent: 0.74, targetCadence: 90 },
      { name: 'Au Sable Turn & Fuel', durationSec: 600, ftpPercent: 0.72, targetCadence: 88 },
      { name: 'Haselton Rd Rollers', durationSec: 900, ftpPercent: 0.78, targetCadence: 86 },
      { name: 'Wilmington Notch Climb', durationSec: 900, ftpPercent: 0.84, targetCadence: 80 },
      { name: 'Mama & Baby Bear', durationSec: 900, ftpPercent: 0.86, targetCadence: 78 },
      { name: 'Papa Bear Summit', durationSec: 480, ftpPercent: 0.89, targetCadence: 76 },
      { name: 'Lake Placid Aero Finish', durationSec: 480, ftpPercent: 0.75, targetCadence: 90 },
      { name: 'T2 Spin Out Legs', durationSec: 300, ftpPercent: 0.55, targetCadence: 94 },
    ],
  },

  // === GENERAL TRAINING PRESETS ===
  {
    id: 'quick-spin',
    name: 'Quick Spin',
    category: 'general',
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
    category: 'general',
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
    category: 'general',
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
    category: 'general',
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
    category: 'general',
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
    category: 'general',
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
