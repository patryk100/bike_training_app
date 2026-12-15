import type { PartialTelemetry } from '../types/telemetry';

/**
 * Realistic smart-trainer telemetry simulator (1 Hz)
 * Cycles through warmup, sweet-spot intervals, sprint surges, and recovery.
 */
export class TelemetrySimulator {
  private timer: number | null = null;
  private tick = 0;
  private currentHr = 118;
  private currentSpeed = 28;
  private ergTargetWatts: number | null = null;
  private ergTargetCadence: number | null = null;

  setErgTarget(watts: number | null, cadence: number | null = null): void {
    this.ergTargetWatts = watts;
    this.ergTargetCadence = cadence;
  }

  start(onTelemetry: (data: PartialTelemetry) => void): void {
    this.stop();
    this.tick = 0;
    this.currentHr = 118;
    this.currentSpeed = 28;

    const emit = () => {
      const t = this.tick++;
      // 90-second structured interval cycle
      const phase = t % 90;

      let targetPower = 185;
      let targetCadence = 86;

      if (this.ergTargetWatts !== null) {
        targetPower = this.ergTargetWatts;
        targetCadence = this.ergTargetCadence ?? 90;
      } else if (phase < 20) {
        // Endurance base
        targetPower = 185 + Math.sin(t * 0.25) * 12;
        targetCadence = 86 + Math.sin(t * 0.18) * 3;
      } else if (phase < 45) {
        // Sweet-spot climb
        targetPower = 265 + Math.sin(t * 0.35) * 18;
        targetCadence = 92 + Math.cos(t * 0.22) * 4;
      } else if (phase < 58) {
        // VO2 / Sprint surge
        targetPower = 385 + Math.sin(t * 0.6) * 35;
        targetCadence = 104 + Math.sin(t * 0.4) * 5;
      } else {
        // Recovery spin
        targetPower = 140 + Math.sin(t * 0.2) * 10;
        targetCadence = 80 + Math.cos(t * 0.15) * 3;
      }

      const noise = () => (Math.random() - 0.5) * 2;
      const power = Math.max(0, Math.round(targetPower + noise() * 9));
      const cadence = Math.max(0, Math.round((targetCadence + noise() * 1.8) * 10) / 10);

      // Heart rate lags behind power output realistically
      const targetHr = 98 + power * 0.23;
      this.currentHr += (targetHr - this.currentHr) * 0.06 + noise() * 0.6;
      const heartRate = Math.round(Math.min(198, Math.max(60, this.currentHr)));

      // Speed correlates with power (cube-root aero drag approximation)
      const targetSpeed = 12 + Math.cbrt(power) * 4.1;
      this.currentSpeed += (targetSpeed - this.currentSpeed) * 0.15;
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
