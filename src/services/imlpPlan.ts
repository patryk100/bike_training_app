import { BUILTIN_COURSES } from './imlpCourses';

export interface Imlp5HrBenchmarks {
  /** Target average speed for 112 mi in 5:00:00 (22.4 mph) */
  targetSpeedMph: number;
  /** Physics-solved Normalized Power needed on IMLP for a 5:00 split */
  requiredRaceNp: number;
  requiredRaceWkg: number;
  /** FTP required to hold requiredRaceNp at targetRaceIf (e.g. 0.74) */
  goalFtp: number;
  goalFtpWkg: number;
  /** Gap between currentFtp and goalFtp (0 if already at/above goal) */
  ftpGapWatts: number;
  /** Projected IMLP 112-mi time in hours at currentFtp * targetRaceIf */
  projectedHoursAtCurrentFtp: number;
  /** Readiness percentage toward Goal FTP */
  readinessPct: number;
}

/**
 * Solve steady-state ground speed (m/s) for a rider at given power (W) and grade (%)
 * using cycling road physics tailored to Lake Placid (~1,800 ft altitude, TT bike):
 *   CdA = 0.235 m^2 (disciplined aero TT position)
 *   Crr = 0.0040 (fast race tires + latex/tubeless)
 *   rho = 1.16 kg/m^3 (Adirondacks summer air density)
 *   drivetrain = 0.97
 */
function solveSpeedMps(powerWatts: number, gradePct: number, riderKg: number): number {
  const totalMass = riderKg + 9.0; // bike + bottles + kit
  const g = 9.80665;
  const crr = 0.004;
  const cda = 0.235;
  const rho = 1.16;
  const effPower = Math.max(0, powerWatts) * 0.97;
  const theta = Math.atan(gradePct / 100);
  const fGravity = totalMass * g * Math.sin(theta);
  const fRoll = totalMass * g * Math.cos(theta) * crr;

  let lo = 1.5; // ~3.3 mph min
  let hi = 24.0; // ~53.7 mph max descent tuck
  for (let iter = 0; iter < 28; iter++) {
    const mid = (lo + hi) * 0.5;
    const fAero = 0.5 * rho * cda * mid * mid;
    const reqWheelPower = (fGravity + fRoll + fAero) * mid;
    if (reqWheelPower > effPower) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return (lo + hi) * 0.5;
}

/**
 * Simulate total time (hours) across the 112-mile IMLP course for a given base flat power (W),
 * modeling smart Ironman pacing (+10% power on climbs, -20% tuck/recovery on steep descents, VI ~ 1.04).
 */
function simulateImlpTimeHours(baseRaceWatts: number, riderKg: number): { hours: number; np: number } {
  const full112 = BUILTIN_COURSES[0]; // imlp-112
  const pts = full112.points;
  let totalSec = 0;
  let fourthSum = 0;

  for (let i = 1; i < pts.length; i++) {
    const dMiles = pts[i].distanceMiles - pts[i - 1].distanceMiles;
    if (dMiles <= 0) continue;
    const distMeters = dMiles * 1609.344;
    const grade = pts[i].gradePercent;

    let segPower = baseRaceWatts;
    if (grade >= 2.5) segPower = baseRaceWatts * 1.1;
    else if (grade > 0.5) segPower = baseRaceWatts * 1.05;
    else if (grade <= -3.0) segPower = baseRaceWatts * 0.65;
    else if (grade < -1.0) segPower = baseRaceWatts * 0.85;

    const vMps = solveSpeedMps(segPower, grade, riderKg);
    const segSec = distMeters / vMps;
    totalSec += segSec;
    fourthSum += segSec * Math.pow(segPower, 4);
  }

  const np = totalSec > 0 ? Math.pow(fourthSum / totalSec, 0.25) : baseRaceWatts;
  return { hours: totalSec / 3600, np };
}

export function calculateImlp5HrBenchmarks(
  weightKg: number,
  currentFtp: number,
  targetRaceIf: number
): Imlp5HrBenchmarks {
  const safeKg = Math.max(40, weightKg);
  const safeIf = Math.max(0.6, Math.min(0.88, targetRaceIf));

  let lo = 100;
  let hi = 450;
  let solvedNp = 230;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) * 0.5;
    const sim = simulateImlpTimeHours(mid, safeKg);
    solvedNp = sim.np;
    if (sim.hours > 5.0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const requiredRaceNp = Math.round(solvedNp);
  const goalFtp = Math.round(requiredRaceNp / safeIf);
  const currentRaceBaseWatts = currentFtp * safeIf * 0.965;
  const currentSim = simulateImlpTimeHours(currentRaceBaseWatts, safeKg);

  return {
    targetSpeedMph: 22.4,
    requiredRaceNp,
    requiredRaceWkg: requiredRaceNp / safeKg,
    goalFtp,
    goalFtpWkg: goalFtp / safeKg,
    ftpGapWatts: Math.max(0, goalFtp - currentFtp),
    projectedHoursAtCurrentFtp: currentSim.hours,
    readinessPct: Math.min(100, Math.round((currentFtp / Math.max(1, goalFtp)) * 100)),
  };
}

export interface PlannedSession {
  id: string;
  day: string;
  title: string;
  durationLabel: string;
  focus: string;
  workoutId?: string;
  courseId?: string;
  courseMode?: 'sim' | 'erg';
}

export type PlanPhase =
  | 'Phase 1: Winter Aerobic Base'
  | 'Phase 2: Strength & Sweet Spot'
  | 'Phase 3: VO2 & FTP Expansion'
  | 'Phase 4: Long Aero Durability'
  | 'Phase 5: IMLP Race Specificity'
  | 'Phase 6: Peak & Taper';

export interface TrainingWeek {
  week: number;
  phase: PlanPhase;
  summary: string;
  targetHours: string;
  sessions: PlannedSession[];
}

export const TOTAL_PLAN_WEEKS = 32;

/**
 * Given a target Race Date (YYYY-MM-DD, e.g. 2027-07-25 for late-July IMLP),
 * compute which week (1..32) corresponds to today and how many days/weeks remain.
 */
export function getRaceCountdownInfo(raceDateIso: string, now = new Date()): {
  currentPlanWeek: number;
  weeksOut: number;
  daysOut: number;
  weekDateRangeLabel: (weekNum: number) => string;
} {
  const [y, m, d] = raceDateIso.split('-').map(Number);
  const raceDay = new Date(y || 2027, (m || 7) - 1, d || 25, 12, 0, 0);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);

  const msPerDay = 86400 * 1000;
  const daysOut = Math.max(0, Math.round((raceDay.getTime() - today.getTime()) / msPerDay));
  const weeksOut = Math.ceil(daysOut / 7);
  // Week 32 ends on raceDay; Week 1 starts 32 weeks before raceDay
  const currentPlanWeek = Math.max(1, Math.min(TOTAL_PLAN_WEEKS, TOTAL_PLAN_WEEKS - weeksOut + 1));

  const fmtShort = (dt: Date) =>
    dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  const weekDateRangeLabel = (weekNum: number): string => {
    const weeksBeforeRace = TOTAL_PLAN_WEEKS - weekNum;
    const weekEnd = new Date(raceDay.getTime() - weeksBeforeRace * 7 * msPerDay);
    const weekStart = new Date(weekEnd.getTime() - 6 * msPerDay);
    return `${fmtShort(weekStart)} – ${fmtShort(weekEnd)}`;
  };

  return { currentPlanWeek, weeksOut, daysOut, weekDateRangeLabel };
}

export const IMLP_32_WEEK_PLAN: TrainingWeek[] = [
  // === PHASE 1: WINTER AEROBIC BASE (Weeks 1–8, ~Dec–Feb) ===
  {
    week: 1,
    phase: 'Phase 1: Winter Aerobic Base',
    summary: 'Establish winter baseline FTP, dial bike fit, and start relaxed Zone 2 aerobic volume.',
    targetHours: '4.0 hrs',
    sessions: [
      { id: 'w1-tue', day: 'Tue', title: '20m FTP Benchmark Test', durationLabel: '45m', focus: 'Establish baseline winter FTP & 5hr gap', workoutId: 'imlp-ftp-test' },
      { id: 'w1-thu', day: 'Thu', title: 'Tempo Builder', durationLabel: '30m', focus: 'Intro aero bar intervals @ 82-84% FTP', workoutId: 'tempo-builder' },
      { id: 'w1-sat', day: 'Sat', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Steady 68% FTP, nasal breathing & smooth spin', workoutId: 'zone-2-hour' },
      { id: 'w1-sun', day: 'Sun', title: 'Three Bears Course Recon (ERG)', durationLabel: '40m', focus: 'Easy 0.70 IF spin over the 12mi Bears profile', courseId: 'imlp-bears', courseMode: 'erg' },
    ],
  },
  {
    week: 2,
    phase: 'Phase 1: Winter Aerobic Base',
    summary: 'Build aerobic mitochondrial density and high-cadence pedal efficiency.',
    targetHours: '4.5 hrs',
    sessions: [
      { id: 'w2-tue', day: 'Tue', title: 'Tempo Builder', durationLabel: '30m', focus: 'Relaxed shoulders in aero tuck', workoutId: 'tempo-builder' },
      { id: 'w2-thu', day: 'Thu', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Zero cardiac drift @ 88 RPM', workoutId: 'zone-2-hour' },
      { id: 'w2-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: '98 RPM neuromuscular drills every 15m', workoutId: 'imlp-90m-base' },
      { id: 'w2-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Back-to-back weekend aerobic durability', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 3,
    phase: 'Phase 1: Winter Aerobic Base',
    summary: 'Extend aero bar comfort and introduce Sweet Spot 3x10 progression.',
    targetHours: '5.0 hrs',
    sessions: [
      { id: 'w3-tue', day: 'Tue', title: 'Sweet Spot 3x10', durationLabel: '45m', focus: '90% FTP seated in TT position', workoutId: 'sweet-spot' },
      { id: 'w3-thu', day: 'Thu', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Smooth Z2 aerobic efficiency', workoutId: 'zone-2-hour' },
      { id: 'w3-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Steady hydration & cadence discipline', workoutId: 'imlp-90m-base' },
      { id: 'w3-sun', day: 'Sun', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: 'First 3x18m continuous TT tuck session', workoutId: 'imlp-aero-lock' },
    ],
  },
  {
    week: 4,
    phase: 'Phase 1: Winter Aerobic Base',
    summary: 'Mesocycle 1 recovery week (3:1 cycle) to absorb early winter base volume.',
    targetHours: '3.5 hrs',
    sessions: [
      { id: 'w4-tue', day: 'Tue', title: 'Tempo Builder', durationLabel: '30m', focus: 'Light aero rhythm, low RPE', workoutId: 'tempo-builder' },
      { id: 'w4-thu', day: 'Thu', title: 'Quick Spin', durationLabel: '15m', focus: 'Easy leg flush', workoutId: 'quick-spin' },
      { id: 'w4-sat', day: 'Sat', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Easy Z2 spin', workoutId: 'zone-2-hour' },
      { id: 'w4-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Finish week feeling refreshed', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 5,
    phase: 'Phase 1: Winter Aerobic Base',
    summary: 'Begin Mesocycle 2: introduce low-cadence torque and longer weekend Z2.',
    targetHours: '5.0 hrs',
    sessions: [
      { id: 'w5-tue', day: 'Tue', title: 'Notch Low-Cadence Torque 4x8', durationLabel: '55m', focus: '64 RPM glute/quad engagement, quiet upper body', workoutId: 'imlp-torque' },
      { id: 'w5-thu', day: 'Thu', title: 'Sweet Spot 3x10', durationLabel: '45m', focus: 'Aero bar efficiency @ 90% FTP', workoutId: 'sweet-spot' },
      { id: 'w5-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Aerobic fat oxidation builder', workoutId: 'imlp-90m-base' },
      { id: 'w5-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Steady Z2 spin (+ optional 15m brick run)', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 6,
    phase: 'Phase 1: Winter Aerobic Base',
    summary: 'Progress aero bar durability and ride The Three Bears in SIM mode.',
    targetHours: '5.5 hrs',
    sessions: [
      { id: 'w6-tue', day: 'Tue', title: 'Notch Low-Cadence Torque 4x8', durationLabel: '55m', focus: 'Smooth 360-degree torque @ 64 RPM', workoutId: 'imlp-torque' },
      { id: 'w6-thu', day: 'Thu', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: '54m total locked in aero bars', workoutId: 'imlp-aero-lock' },
      { id: 'w6-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Zero power surges, steady Z2', workoutId: 'imlp-90m-base' },
      { id: 'w6-sun', day: 'Sun', title: 'Three Bears Climb (SIM)', durationLabel: '45m', focus: 'Practice Zwift Click shifting across grade changes', courseId: 'imlp-bears', courseMode: 'sim' },
    ],
  },
  {
    week: 7,
    phase: 'Phase 1: Winter Aerobic Base',
    summary: 'Peak Winter Base week: step up to 3x15 Aero Sweet Spot and 2hr endurance.',
    targetHours: '6.0 hrs',
    sessions: [
      { id: 'w7-tue', day: 'Tue', title: 'Aero Sweet Spot 3x15', durationLabel: '65m', focus: '45m @ 88-90% FTP in TT tuck', workoutId: 'imlp-ss-3x15' },
      { id: 'w7-thu', day: 'Thu', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Easy aerobic recovery between hard days', workoutId: 'zone-2-hour' },
      { id: 'w7-sat', day: 'Sat', title: 'IMLP 2hr Loop Dress Rehearsal', durationLabel: '120m', focus: 'First 2-hour continuous winter ride + 60g carbs/hr', workoutId: 'imlp-2hr-rehearsal' },
      { id: 'w7-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Durable Z2 spin on day-2 legs', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 8,
    phase: 'Phase 1: Winter Aerobic Base',
    summary: 'End-of-Base recovery week prior to Phase 2 FTP re-test.',
    targetHours: '3.5 hrs',
    sessions: [
      { id: 'w8-tue', day: 'Tue', title: 'Tempo Builder', durationLabel: '30m', focus: 'Keep legs loose and snappy', workoutId: 'tempo-builder' },
      { id: 'w8-thu', day: 'Thu', title: 'Quick Spin', durationLabel: '15m', focus: 'Active recovery spin', workoutId: 'quick-spin' },
      { id: 'w8-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Relaxed aerobic cruise', workoutId: 'imlp-90m-base' },
      { id: 'w8-sun', day: 'Sun', title: 'Tempo Builder', durationLabel: '30m', focus: 'Prime legs for Week 9 FTP Test', workoutId: 'tempo-builder' },
    ],
  },

  // === PHASE 2: STRENGTH & SWEET SPOT DURABILITY (Weeks 9–14, ~Feb–Mar) ===
  {
    week: 9,
    phase: 'Phase 2: Strength & Sweet Spot',
    summary: 'Re-test FTP after 8 weeks of winter base and launch climbing torque + Sweet Spot.',
    targetHours: '5.5 hrs',
    sessions: [
      { id: 'w9-tue', day: 'Tue', title: '20m FTP Benchmark Test', durationLabel: '45m', focus: 'Measure winter base gains & update FTP', workoutId: 'imlp-ftp-test' },
      { id: 'w9-thu', day: 'Thu', title: 'Notch Low-Cadence Torque 4x8', durationLabel: '55m', focus: '64 RPM climbing strength at new FTP', workoutId: 'imlp-torque' },
      { id: 'w9-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Updated Zone 2 wattage, steady HR', workoutId: 'imlp-90m-base' },
      { id: 'w9-sun', day: 'Sun', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: 'Hold updated 74-76% FTP in aero', workoutId: 'imlp-aero-lock' },
    ],
  },
  {
    week: 10,
    phase: 'Phase 2: Strength & Sweet Spot',
    summary: 'Stack low-cadence climbing torque with 3x15 Sweet Spot and first 56-mi ERG loop.',
    targetHours: '6.5 hrs',
    sessions: [
      { id: 'w10-tue', day: 'Tue', title: 'Notch Low-Cadence Torque 4x8', durationLabel: '55m', focus: 'Build Wilmington Notch climbing resilience', workoutId: 'imlp-torque' },
      { id: 'w10-thu', day: 'Thu', title: 'Aero Sweet Spot 3x15', durationLabel: '65m', focus: '45m @ 88-90% FTP without breaking aero', workoutId: 'imlp-ss-3x15' },
      { id: 'w10-sat', day: 'Sat', title: 'IMLP 56-Mile Loop (ERG Paced)', durationLabel: '2h 35m', focus: '1 full loop @ 0.72 IF + 70g carbs/hr', courseId: 'imlp-56', courseMode: 'erg' },
      { id: 'w10-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Easy Z2 flush', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 11,
    phase: 'Phase 2: Strength & Sweet Spot',
    summary: 'Introduce Three Bears Over-Unders alongside 2hr loop durability.',
    targetHours: '6.5 hrs',
    sessions: [
      { id: 'w11-tue', day: 'Tue', title: 'Three Bears Over-Unders', durationLabel: '60m', focus: 'Settle at 73-74% FTP right over every hill crest', workoutId: 'imlp-three-bears' },
      { id: 'w11-thu', day: 'Thu', title: 'Aero Sweet Spot 3x15', durationLabel: '65m', focus: 'Muscular endurance in TT bars', workoutId: 'imlp-ss-3x15' },
      { id: 'w11-sat', day: 'Sat', title: 'IMLP 2hr Loop Dress Rehearsal', durationLabel: '120m', focus: 'Consistent pacing across simulated climbs', workoutId: 'imlp-2hr-rehearsal' },
      { id: 'w11-sun', day: 'Sun', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'High aerobic efficiency on tired legs', workoutId: 'imlp-90m-base' },
    ],
  },
  {
    week: 12,
    phase: 'Phase 2: Strength & Sweet Spot',
    summary: 'Mesocycle 3 recovery week (3:1 cycle).',
    targetHours: '4.0 hrs',
    sessions: [
      { id: 'w12-tue', day: 'Tue', title: 'Sweet Spot 3x10', durationLabel: '45m', focus: 'Moderate volume, crisp pedal stroke', workoutId: 'sweet-spot' },
      { id: 'w12-thu', day: 'Thu', title: 'Quick Spin', durationLabel: '15m', focus: 'Recovery spin', workoutId: 'quick-spin' },
      { id: 'w12-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Easy Z2 endurance', workoutId: 'imlp-90m-base' },
      { id: 'w12-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Fresh legs for threshold transition', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 13,
    phase: 'Phase 2: Strength & Sweet Spot',
    summary: 'Bridge from Sweet Spot 3x15 into full 2x20 Threshold blocks.',
    targetHours: '6.5 hrs',
    sessions: [
      { id: 'w13-tue', day: 'Tue', title: '5hr FTP Builder 2x20', durationLabel: '65m', focus: 'First 2x20m @ 97-98% FTP', workoutId: 'imlp-2x20-ftp' },
      { id: 'w13-thu', day: 'Thu', title: 'Notch Low-Cadence Torque 4x8', durationLabel: '55m', focus: 'Maintain low-RPM hill strength', workoutId: 'imlp-torque' },
      { id: 'w13-sat', day: 'Sat', title: 'IMLP 56-Mile Loop (SIM)', durationLabel: '2h 30m', focus: '1 loop SIM mode: target VI <= 1.05', courseId: 'imlp-56', courseMode: 'sim' },
      { id: 'w13-sun', day: 'Sun', title: '1hr Zone 2 Endurance (+ Brick)', durationLabel: '60m', focus: 'Transition straight into 25m easy run', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 14,
    phase: 'Phase 2: Strength & Sweet Spot',
    summary: 'Consolidate 2x20 threshold & aero lock ahead of Phase 3 VO2 ceiling block.',
    targetHours: '6.5 hrs',
    sessions: [
      { id: 'w14-tue', day: 'Tue', title: '5hr FTP Builder 2x20', durationLabel: '65m', focus: 'Hold aero posture for at least half of each 20m', workoutId: 'imlp-2x20-ftp' },
      { id: 'w14-thu', day: 'Thu', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: '75% FTP feels increasingly effortless', workoutId: 'imlp-aero-lock' },
      { id: 'w14-sat', day: 'Sat', title: 'IMLP 2hr Loop Dress Rehearsal', durationLabel: '120m', focus: 'Practice 75-80g carbs/hr fueling', workoutId: 'imlp-2hr-rehearsal' },
      { id: 'w14-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Aerobic flush', workoutId: 'zone-2-hour' },
    ],
  },

  // === PHASE 3: VO2 MAX & FTP CEILING EXPANSION (Weeks 15–20, ~Apr–May) ===
  {
    week: 15,
    phase: 'Phase 3: VO2 & FTP Expansion',
    summary: 'Spring VO2 Max push: pull up your aerobic ceiling 16–18 weeks out from Lake Placid.',
    targetHours: '6.5 hrs',
    sessions: [
      { id: 'w15-tue', day: 'Tue', title: 'VO2 Ceiling Booster 5x3m', durationLabel: '50m', focus: '113-115% FTP @ 98-100 RPM', workoutId: 'imlp-vo2-ceiling' },
      { id: 'w15-thu', day: 'Thu', title: 'Aero Sweet Spot 3x15', durationLabel: '65m', focus: 'Sub-threshold volume in TT bars', workoutId: 'imlp-ss-3x15' },
      { id: 'w15-sat', day: 'Sat', title: 'IMLP 56-Mile Loop (SIM)', durationLabel: '2h 30m', focus: 'Disciplined hill caps @ 85% FTP', courseId: 'imlp-56', courseMode: 'sim' },
      { id: 'w15-sun', day: 'Sun', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Steady Z2 volume', workoutId: 'imlp-90m-base' },
    ],
  },
  {
    week: 16,
    phase: 'Phase 3: VO2 & FTP Expansion',
    summary: 'Mesocycle 4 recovery week so you hit the mid-plan FTP test fresh.',
    targetHours: '4.0 hrs',
    sessions: [
      { id: 'w16-tue', day: 'Tue', title: 'VO2 Max 6x1m', durationLabel: '25m', focus: 'Short neuromuscular sharpener, low volume', workoutId: 'vo2-microbursts' },
      { id: 'w16-thu', day: 'Thu', title: 'Quick Spin', durationLabel: '15m', focus: 'Easy recovery spin', workoutId: 'quick-spin' },
      { id: 'w16-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Relaxed Z2 spin', workoutId: 'imlp-90m-base' },
      { id: 'w16-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Rested and ready for Week 17 FTP test', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 17,
    phase: 'Phase 3: VO2 & FTP Expansion',
    summary: 'Mid-plan FTP Benchmark + heavy threshold & VO2 pairing.',
    targetHours: '6.5 hrs',
    sessions: [
      { id: 'w17-tue', day: 'Tue', title: '20m FTP Benchmark Test', durationLabel: '45m', focus: 'Check progress toward your 5:00 Goal FTP!', workoutId: 'imlp-ftp-test' },
      { id: 'w17-thu', day: 'Thu', title: 'Aero Sweet Spot 3x15', durationLabel: '65m', focus: 'Dial into newly updated FTP zones', workoutId: 'imlp-ss-3x15' },
      { id: 'w17-sat', day: 'Sat', title: 'IMLP 2hr Loop Dress Rehearsal', durationLabel: '120m', focus: '80g carbs/hr + strict aero discipline', workoutId: 'imlp-2hr-rehearsal' },
      { id: 'w17-sun', day: 'Sun', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Aerobic base durability', workoutId: 'imlp-90m-base' },
    ],
  },
  {
    week: 18,
    phase: 'Phase 3: VO2 & FTP Expansion',
    summary: 'High-potency ceiling week: VO2 5x3m + 2x20 Threshold + 56-mi Loop.',
    targetHours: '7.5 hrs',
    sessions: [
      { id: 'w18-tue', day: 'Tue', title: 'VO2 Ceiling Booster 5x3m', durationLabel: '50m', focus: 'Strong, even power across all 5 intervals', workoutId: 'imlp-vo2-ceiling' },
      { id: 'w18-thu', day: 'Thu', title: '5hr FTP Builder 2x20', durationLabel: '65m', focus: '97-98% FTP sustained power', workoutId: 'imlp-2x20-ftp' },
      { id: 'w18-sat', day: 'Sat', title: 'IMLP 56-Mile Loop (SIM)', durationLabel: '2h 30m', focus: 'Aim for sub-2:35 loop @ VI <= 1.05', courseId: 'imlp-56', courseMode: 'sim' },
      { id: 'w18-sun', day: 'Sun', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Endurance volume (+ 30m brick run)', workoutId: 'imlp-90m-base' },
    ],
  },
  {
    week: 19,
    phase: 'Phase 3: VO2 & FTP Expansion',
    summary: 'Peak FTP Expansion week: VO2 + Three Bears Over-Unders + 3hr IMLP Sim.',
    targetHours: '8.0 hrs',
    sessions: [
      { id: 'w19-tue', day: 'Tue', title: 'VO2 Ceiling Booster 5x3m', durationLabel: '50m', focus: 'Final dedicated VO2 ceiling session', workoutId: 'imlp-vo2-ceiling' },
      { id: 'w19-thu', day: 'Thu', title: 'Three Bears Over-Unders', durationLabel: '60m', focus: 'Clear lactate at 74% FTP after 90% climbs', workoutId: 'imlp-three-bears' },
      { id: 'w19-sat', day: 'Sat', title: 'IMLP 112-Mi Course (3hr / ~68mi Block)', durationLabel: '3h 00m', focus: 'Ride Loop 1 + Keene Descent @ 0.73 IF', courseId: 'imlp-112', courseMode: 'sim' },
      { id: 'w19-sun', day: 'Sun', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: 'Hold aero form on fatigued legs', workoutId: 'imlp-aero-lock' },
    ],
  },
  {
    week: 20,
    phase: 'Phase 3: VO2 & FTP Expansion',
    summary: 'Mesocycle 5 recovery week before shifting into Long Aero & Race Specificity.',
    targetHours: '4.5 hrs',
    sessions: [
      { id: 'w20-tue', day: 'Tue', title: 'Threshold Ramp', durationLabel: '40m', focus: 'Touch threshold, low overall stress', workoutId: 'threshold-ramp' },
      { id: 'w20-thu', day: 'Thu', title: 'Quick Spin', durationLabel: '15m', focus: 'Active recovery', workoutId: 'quick-spin' },
      { id: 'w20-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Easy Z2 endurance', workoutId: 'imlp-90m-base' },
      { id: 'w20-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Absorb Phase 3 fitness gains', workoutId: 'zone-2-hour' },
    ],
  },

  // === PHASE 4: LONG AERO DURABILITY & GUT TRAINING (Weeks 21–26, ~May–Jun) ===
  {
    week: 21,
    phase: 'Phase 4: Long Aero Durability',
    summary: 'Convert your higher FTP ceiling into multi-hour 22.4 mph aero durability.',
    targetHours: '7.5 hrs',
    sessions: [
      { id: 'w21-tue', day: 'Tue', title: '5hr FTP Builder 2x20', durationLabel: '65m', focus: 'Maintain high threshold ceiling in aero', workoutId: 'imlp-2x20-ftp' },
      { id: 'w21-thu', day: 'Thu', title: 'Notch Low-Cadence Torque 4x8', durationLabel: '55m', focus: 'Seated torque for late-race climbs', workoutId: 'imlp-torque' },
      { id: 'w21-sat', day: 'Sat', title: 'IMLP 112-Mi Course (3.5hr / ~78mi)', durationLabel: '3h 30m', focus: '85g carbs/hr gut training + Drink timer every 15m', courseId: 'imlp-112', courseMode: 'sim' },
      { id: 'w21-sun', day: 'Sun', title: '90m Winter Z2 + Cadence (+ Brick)', durationLabel: '90m', focus: 'Steady Z2 into 35m marathon-pace brick run', workoutId: 'imlp-90m-base' },
    ],
  },
  {
    week: 22,
    phase: 'Phase 4: Long Aero Durability',
    summary: 'Extend time-in-aero and rehearse Loop-2 hill discipline.',
    targetHours: '8.0 hrs',
    sessions: [
      { id: 'w22-tue', day: 'Tue', title: 'Three Bears Over-Unders', durationLabel: '60m', focus: 'Zero surges > 90% FTP on Papa Bear', workoutId: 'imlp-three-bears' },
      { id: 'w22-thu', day: 'Thu', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: 'Neck & hip comfort in strict TT position', workoutId: 'imlp-aero-lock' },
      { id: 'w22-sat', day: 'Sat', title: 'IMLP 112-Mi Course (3h 45m / ~84mi)', durationLabel: '3h 45m', focus: '0.73 IF target, VI <= 1.05, 85-90g carbs/hr', courseId: 'imlp-112', courseMode: 'sim' },
      { id: 'w22-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Easy recovery spin', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 23,
    phase: 'Phase 4: Long Aero Durability',
    summary: '4-hour IMLP endurance milestone + Sweet Spot maintenance.',
    targetHours: '8.5 hrs',
    sessions: [
      { id: 'w23-tue', day: 'Tue', title: 'Aero Sweet Spot 3x15', durationLabel: '65m', focus: '88-90% FTP locked in TT bars', workoutId: 'imlp-ss-3x15' },
      { id: 'w23-thu', day: 'Thu', title: 'Three Bears Over-Unders', durationLabel: '60m', focus: 'Smooth cadence transitions 76 <-> 90 RPM', workoutId: 'imlp-three-bears' },
      { id: 'w23-sat', day: 'Sat', title: 'IMLP 112-Mi Course (4h 00m / ~90mi)', durationLabel: '4h 00m', focus: 'Full race-day bottle & gel setup @ 90g/hr', courseId: 'imlp-112', courseMode: 'sim' },
      { id: 'w23-sun', day: 'Sun', title: '1hr Zone 2 Endurance (+ Brick)', durationLabel: '60m', focus: 'Easy spin + 30m race-pace run off tired legs', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 24,
    phase: 'Phase 4: Long Aero Durability',
    summary: 'Mesocycle 6 recovery week prior to final FTP check & Peak Specificity.',
    targetHours: '4.5 hrs',
    sessions: [
      { id: 'w24-tue', day: 'Tue', title: 'Sweet Spot 3x10', durationLabel: '45m', focus: 'Keep rhythm sharp, low fatigue', workoutId: 'sweet-spot' },
      { id: 'w24-thu', day: 'Thu', title: 'Quick Spin', durationLabel: '15m', focus: 'Easy leg flush', workoutId: 'quick-spin' },
      { id: 'w24-sat', day: 'Sat', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Relaxed Z2 spin', workoutId: 'imlp-90m-base' },
      { id: 'w24-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Freshen up for final race-prep block', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 25,
    phase: 'Phase 4: Long Aero Durability',
    summary: 'Final Race-Block FTP Benchmark (7 weeks out) to lock in exact race-day watt targets.',
    targetHours: '7.5 hrs',
    sessions: [
      { id: 'w25-tue', day: 'Tue', title: '20m FTP Benchmark Test', durationLabel: '45m', focus: 'Lock in final Race FTP, Race IF & 85% Climb Cap', workoutId: 'imlp-ftp-test' },
      { id: 'w25-thu', day: 'Thu', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: 'Dial exact race-day flat watts in TT bars', workoutId: 'imlp-aero-lock' },
      { id: 'w25-sat', day: 'Sat', title: 'IMLP 56-Mile Loop (2h 30m Goal Pace)', durationLabel: '2h 30m', focus: 'Hit 22.4 mph loop split @ 0.73-0.74 IF', courseId: 'imlp-56', courseMode: 'sim' },
      { id: 'w25-sun', day: 'Sun', title: 'IMLP 2hr Loop Dress Rehearsal', durationLabel: '120m', focus: 'Back-to-back race-pace durability', workoutId: 'imlp-2hr-rehearsal' },
    ],
  },
  {
    week: 26,
    phase: 'Phase 4: Long Aero Durability',
    summary: 'Build toward Peak Specificity with 4.25-hour IMLP course ride.',
    targetHours: '8.5 hrs',
    sessions: [
      { id: 'w26-tue', day: 'Tue', title: '5hr FTP Builder 2x20', durationLabel: '65m', focus: 'Threshold maintenance in race kit', workoutId: 'imlp-2x20-ftp' },
      { id: 'w26-thu', day: 'Thu', title: 'Notch Low-Cadence Torque 4x8', durationLabel: '55m', focus: 'Keep climbing muscles bulletproof', workoutId: 'imlp-torque' },
      { id: 'w26-sat', day: 'Sat', title: 'IMLP 112-Mi Course (4h 15m / ~96mi)', durationLabel: '4h 15m', focus: 'Practice Loop-2 Wilmington & Mama Bear pacing', courseId: 'imlp-112', courseMode: 'sim' },
      { id: 'w26-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Recovery Z2 spin', workoutId: 'zone-2-hour' },
    ],
  },

  // === PHASE 5: PEAK IMLP RACE SPECIFICITY (Weeks 27–30, ~Jun–Mid Jul) ===
  {
    week: 27,
    phase: 'Phase 5: IMLP Race Specificity',
    summary: '5 weeks out: sharpen VI <= 1.05 hill discipline and high-speed aero efficiency.',
    targetHours: '8.5 hrs',
    sessions: [
      { id: 'w27-tue', day: 'Tue', title: 'Three Bears Over-Unders', durationLabel: '60m', focus: 'Cap Papa Bear strictly, push over the crest', workoutId: 'imlp-three-bears' },
      { id: 'w27-thu', day: 'Thu', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: 'Zero wasted watts on flat sections', workoutId: 'imlp-aero-lock' },
      { id: 'w27-sat', day: 'Sat', title: 'IMLP 112-Mi Course (4h 30m / ~101mi)', durationLabel: '4h 30m', focus: '90g carbs/hr + sodium plan + 30m brick run', courseId: 'imlp-112', courseMode: 'sim' },
      { id: 'w27-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Easy recovery spin', workoutId: 'zone-2-hour' },
    ],
  },
  {
    week: 28,
    phase: 'Phase 5: IMLP Race Specificity',
    summary: '4 weeks out: mini-freshener week ahead of your Full 5-Hour Dress Rehearsal.',
    targetHours: '6.0 hrs',
    sessions: [
      { id: 'w28-tue', day: 'Tue', title: 'Aero Sweet Spot 3x15', durationLabel: '65m', focus: 'Crisp aero watts, controlled breathing', workoutId: 'imlp-ss-3x15' },
      { id: 'w28-thu', day: 'Thu', title: 'Tempo Builder', durationLabel: '30m', focus: 'Moderate mid-week volume', workoutId: 'tempo-builder' },
      { id: 'w28-sat', day: 'Sat', title: 'IMLP 2hr Loop Dress Rehearsal', durationLabel: '120m', focus: 'Check every bolt, tire, helmet & bottle cage', workoutId: 'imlp-2hr-rehearsal' },
      { id: 'w28-sun', day: 'Sun', title: '90m Winter Z2 + Cadence', durationLabel: '90m', focus: 'Arrive at Week 29 energized', workoutId: 'imlp-90m-base' },
    ],
  },
  {
    week: 29,
    phase: 'Phase 5: IMLP Race Specificity',
    summary: '3 WEEKS OUT — PEAK DRESS REHEARSAL: Full 112-Mile / 5:00 IMLP Simulation!',
    targetHours: '9.5 hrs',
    sessions: [
      { id: 'w29-tue', day: 'Tue', title: '5hr FTP Builder 2x20', durationLabel: '65m', focus: 'Sharp threshold touch early in week', workoutId: 'imlp-2x20-ftp' },
      { id: 'w29-thu', day: 'Thu', title: 'Tempo Builder', durationLabel: '30m', focus: 'Light opener before Saturday key ride', workoutId: 'tempo-builder' },
      { id: 'w29-sat', day: 'Sat', title: 'IMLP Full 112-Mile 5:00 Dress Rehearsal', durationLabel: '5h 00m', focus: 'Full race kit & nutrition: 0.73 IF, 85% Cap, VI <= 1.05', courseId: 'imlp-112', courseMode: 'sim' },
      { id: 'w29-sun', day: 'Sun', title: 'Quick Spin Recovery', durationLabel: '15m', focus: 'Gentle blood-flow flush', workoutId: 'quick-spin' },
    ],
  },
  {
    week: 30,
    phase: 'Phase 5: IMLP Race Specificity',
    summary: '2.5 weeks out: absorb the 112-mile rehearsal and transition into race taper.',
    targetHours: '6.5 hrs',
    sessions: [
      { id: 'w30-tue', day: 'Tue', title: 'Three Bears Over-Unders', durationLabel: '60m', focus: 'Lock in muscle memory for Loop-2 Bears', workoutId: 'imlp-three-bears' },
      { id: 'w30-thu', day: 'Thu', title: 'Jay Flats Aero Lock 3x18', durationLabel: '75m', focus: 'Smooth, relaxed 22.4 mph posture', workoutId: 'imlp-aero-lock' },
      { id: 'w30-sat', day: 'Sat', title: 'IMLP 56-Mile Loop (ERG Paced)', durationLabel: '2h 30m', focus: 'Final 1-loop ride @ exact Race IF + 20m brick', courseId: 'imlp-56', courseMode: 'erg' },
      { id: 'w30-sun', day: 'Sun', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Easy Z2 spin—hard work is in the bank!', workoutId: 'zone-2-hour' },
    ],
  },

  // === PHASE 6: PEAK & TAPER (Weeks 31–32, ~Mid–Late Jul) ===
  {
    week: 31,
    phase: 'Phase 6: Peak & Taper',
    summary: '1 week out (55% volume): shed all deep fatigue while keeping race watts snappy.',
    targetHours: '3.5 hrs',
    sessions: [
      { id: 'w31-tue', day: 'Tue', title: 'Sweet Spot 3x10', durationLabel: '45m', focus: 'Crisp legs, stop feeling energized', workoutId: 'sweet-spot' },
      { id: 'w31-thu', day: 'Thu', title: 'Tempo Builder', durationLabel: '30m', focus: 'Race watts feel light and effortless', workoutId: 'tempo-builder' },
      { id: 'w31-sat', day: 'Sat', title: '1hr Zone 2 Endurance', durationLabel: '60m', focus: 'Final pre-travel bike & drivetrain check', workoutId: 'zone-2-hour' },
      { id: 'w31-sun', day: 'Sun', title: 'Three Bears Recon (ERG)', durationLabel: '35m', focus: 'Light 0.72 IF spin visualizing Loop 2', courseId: 'imlp-bears', courseMode: 'erg' },
    ],
  },
  {
    week: 32,
    phase: 'Phase 6: Peak & Taper',
    summary: 'IMLP RACE WEEK (Late July): Rest, carb load, check in at Mirror Lake, execute 5:00!',
    targetHours: '1.5 hrs + RACE',
    sessions: [
      { id: 'w32-tue', day: 'Tue', title: 'Tempo Builder (Short Opener)', durationLabel: '30m', focus: 'Keep neuromuscular tension sharp', workoutId: 'tempo-builder' },
      { id: 'w32-thu', day: 'Thu', title: 'Quick Spin (Lake Placid Shakeout)', durationLabel: '15m', focus: 'Verify shifting, tires & brakes after travel', workoutId: 'quick-spin' },
      { id: 'w32-sat', day: 'Sat', title: 'Quick Spin (10-15m Pre-Check-In)', durationLabel: '15m', focus: '2x30s race-watts wakeup before T1 check-in', workoutId: 'quick-spin' },
      { id: 'w32-sun', day: 'Sun', title: 'RACE DAY: IMLP 112-Mi Sub-5:00!', durationLabel: '5h 00m', focus: 'Hold 0.73-0.74 IF, cap climbs @ 85%, VI <= 1.05, 90g/hr!', courseId: 'imlp-112', courseMode: 'sim' },
    ],
  },
];
