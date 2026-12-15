export interface RecordedSample {
  timestampIso: string;
  elapsedSec: number;
  power: number | null;
  cadence: number | null;
  speedKmh: number | null;
  speedMph: number | null;
  heartRate: number | null;
  distanceKm: number;
  distanceMiles: number;
  elevationMeters: number;
  elevationFeet: number;
  gear: number;
}

function formatNum(val: number | null, decimals = 1): string {
  if (val === null || !Number.isFinite(val)) return '';
  return decimals === 0 ? Math.round(val).toString() : val.toFixed(decimals);
}

export function downloadSessionCsv(samples: RecordedSample[], startedAt: Date): void {
  const header = [
    'timestamp_iso',
    'elapsed_sec',
    'power_w',
    'cadence_rpm',
    'speed_kmh',
    'speed_mph',
    'heart_rate_bpm',
    'distance_km',
    'distance_mi',
    'elevation_m',
    'elevation_ft',
    'gear',
  ].join(',');

  const rows = samples.map((s) =>
    [
      s.timestampIso,
      s.elapsedSec.toFixed(1),
      formatNum(s.power, 0),
      formatNum(s.cadence, 1),
      formatNum(s.speedKmh, 2),
      formatNum(s.speedMph, 2),
      formatNum(s.heartRate, 0),
      s.distanceKm.toFixed(4),
      s.distanceMiles.toFixed(4),
      s.elevationMeters.toFixed(1),
      s.elevationFeet.toFixed(1),
      s.gear.toString(),
    ].join(',')
  );

  const csvContent = [header, ...rows].join('\n') + '\n';
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${startedAt.getFullYear()}-${pad(startedAt.getMonth() + 1)}-${pad(
    startedAt.getDate()
  )}_${pad(startedAt.getHours())}-${pad(startedAt.getMinutes())}`;

  const link = document.createElement('a');
  link.href = url;
  link.download = `victory-workout-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
