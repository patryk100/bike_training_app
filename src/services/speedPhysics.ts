/**
 * Solve steady-state outdoor cycling speed (km/h) from rider power (W),
 * road grade (%), and rider mass (kg), balancing:
 *   P_wheel = (F_gravity + F_rolling + F_aero) * v
 *
 * Prevents inflated raw flywheel speed on direct-drive trainers (where spinning
 * 90 RPM in Virtual Gear 1 at 30 W otherwise spins the unweighted flywheel at ~18 mph).
 */
export function solveSteadySpeedKmh(
  powerWatts: number,
  gradePct: number,
  riderWeightKg: number
): number {
  const p = Math.max(0, powerWatts);
  // If rider stops pedaling on flat or uphill, target speed is 0
  if (p < 3 && gradePct >= -0.4) {
    return 0;
  }

  const totalMass = Math.max(40, riderWeightKg) + 9.0; // rider + bike/bottles/kit
  const g = 9.80665;
  const crr = 0.0042;
  const cda = 0.275; // aero road / triathlon hoods-to-aero blend
  const rho = 1.18;
  const effPower = p * 0.97; // 97% drivetrain efficiency

  const theta = Math.atan(gradePct / 100);
  const fGravity = totalMass * g * Math.sin(theta);
  const fRoll = totalMass * g * Math.cos(theta) * crr;

  let lo = 0;
  let hi = 25.0; // 90 km/h (56 mph) ceiling
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) * 0.5;
    const fAero = 0.5 * rho * cda * mid * mid;
    const wheelPower = (fGravity + fRoll + fAero) * mid;
    if (wheelPower > effPower) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  return ((lo + hi) * 0.5) * 3.6;
}

/**
 * Step virtual bike speed (km/h) forward by dtSec with realistic rider+bike
 * momentum smoothing (~3.5s inertia time constant) so speed accelerates and
 * coasts smoothly instead of jumping on 1-second power noise.
 */
export function stepVirtualSpeedKmh(
  prevSpeedKmh: number,
  powerWatts: number | null,
  gradePct: number,
  riderWeightKg: number,
  dtSec: number
): number {
  const safeDt = dtSec > 0 && dtSec < 10 ? dtSec : 1;
  const targetKmh = solveSteadySpeedKmh(powerWatts ?? 0, gradePct, riderWeightKg);

  // Coast down slightly faster when zero watts on flat/uphill, smooth inertia while pedaling
  const tau = (powerWatts ?? 0) < 5 && targetKmh === 0 ? 4.0 : 3.2;
  const alpha = 1 - Math.exp(-safeDt / tau);
  const nextKmh = prevSpeedKmh + (targetKmh - prevSpeedKmh) * alpha;

  if (targetKmh === 0 && nextKmh < 0.8) {
    return 0;
  }
  return Math.round(nextKmh * 10) / 10;
}
