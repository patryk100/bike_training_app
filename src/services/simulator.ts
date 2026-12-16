import type { PartialTelemetry } from '../types/telemetry';
import { solveSteadySpeedKmh } from './speedPhysics';

/**
 * Realistic smart-trainer telemetry simulator (1 Hz)
 * Responds dynamically to ERG target watts, virtual gear (1..24), and simulated course grade.
 */
export class TelemetrySimulator {
  private timer: number | null = null;
  private tick = 0;
  private currentHr = 118;
  private currentSpeed = 28;
  private ergTargetWatts: number | null = null;
  private ergTargetCadence: number | null = null;
  private virtualGear = 12;
  private simGradePercent = 0;

  setErgTarget(watts: number | null, cadence: number | null = null): void {
    this.ergTargetWatts = watts;
    this.ergTargetCadence = cadence;
  }

  setVirtualGear(gear: number): void {
    this.virtualGear = Math.max(1, Math.min(24, Math.round(gear)));
  }

  setSimGrade(gradePercent: number): void {
    this.simGradePercent = gradePercent;
  }

  start(onTelemetry: (data: PartialTelemetry) => void): void {
    this.stop();
    this.tick = 0;
    this.currentHr = 118;
    this.currentSpeed = 28;

    const emit = () => {
      const t = this.tick++;
      const phase = t % 90;

      let targetPower = 185;
      let targetCadence = 86;

      if (this.ergTargetWatts !== null) {
        targetPower = this.ergTargetWatts;
        targetCadence = this.ergTargetCadence ?? 90;
      } else {
        if (phase < 20) {
          targetPower = 185 + Math.sin(t * 0.25) * 10;
          targetCadence = 88 + Math.sin(t * 0.18) * 3;
        } else if (phase < 45) {
          targetPower = 240 + Math.sin(t * 0.35) * 15;
          targetCadence = 91 + Math.cos(t * 0.22) * 3;
        } else if (phase < 58) {
          targetPower = 330 + Math.sin(t * 0.6) * 25;
          targetCadence = 98 + Math.sin(t * 0.4) * 4;
        } else {
          targetPower = 150 + Math.sin(t * 0.2) * 10;
          targetCadence = 82 + Math.cos(t * 0.15) * 3;
        }
        // Apply virtual gear effect (Gear 1 = ~45W light spin, Gear 12 = neutral, Gear 24 = heavy push)
        const gearScale = 0.25 + ((this.virtualGear - 1) / 23) * 1.5;
        targetPower = Math.max(25, targetPower * gearScale);
      }

      const noise = () => (Math.random() - 0.5) * 2;
      const power = Math.max(0, Math.round(targetPower + noise() * 5));
      const cadence = Math.max(0, Math.round((targetCadence + noise() * 1.6) * 10) / 10);

      // Heart rate lags behind power output realistically
      const targetHr = 98 + power * 0.23;
      this.currentHr += (targetHr - this.currentHr) * 0.06 + noise() * 0.5;
      const heartRate = Math.round(Math.min(198, Math.max(60, this.currentHr)));

      // Speed uses Newtonian power/grade physics
      const targetSpeed = solveSteadySpeedKmh(power, this.simGradePercent, 75);
      this.currentSpeed += (targetSpeed - this.currentSpeed) * 0.22;
      const speed = Math.round(this.currentSpeed * 10) / 10;

      onTelemetry({
        power,
        cadence,
        speed,
        heartRate,
        source: 'sim',
      });
    };

    emit();
    this.timer = window.setInterval(emit, 1000);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }
}
