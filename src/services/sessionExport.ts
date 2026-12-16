export type ExportFormat = 'fit' | 'tcx' | 'csv';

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

function makeTimestampSlug(startedAt: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${startedAt.getFullYear()}-${pad(startedAt.getMonth() + 1)}-${pad(
    startedAt.getDate()
  )}_${pad(startedAt.getHours())}-${pad(startedAt.getMinutes())}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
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
  triggerBlobDownload(blob, `victory-workout-${makeTimestampSlug(startedAt)}.csv`);
}

/**
 * Export Garmin Training Center XML (.tcx) with TPX Watts & Speed extensions.
 * Directly uploadable to Strava, Garmin Connect, TrainingPeaks, and Intervals.icu.
 */
export function downloadSessionTcx(samples: RecordedSample[], startedAt: Date): void {
  if (samples.length === 0) return;
  const last = samples[samples.length - 1];
  const totalTimeSec = Math.max(1, last.elapsedSec);
  const totalDistMeters = last.distanceKm * 1000;

  let powerSum = 0;
  let powerCount = 0;
  let maxPower = 0;
  let hrSum = 0;
  let hrCount = 0;
  let maxHr = 0;
  let totalJoules = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dt = i > 0 ? Math.max(0, Math.min(10, s.elapsedSec - samples[i - 1].elapsedSec)) : 1;
    if (s.power !== null && Number.isFinite(s.power)) {
      powerSum += s.power;
      powerCount++;
      if (s.power > maxPower) maxPower = s.power;
      totalJoules += s.power * dt;
    }
    if (s.heartRate !== null && Number.isFinite(s.heartRate) && s.heartRate > 0) {
      hrSum += s.heartRate;
      hrCount++;
      if (s.heartRate > maxHr) maxHr = s.heartRate;
    }
  }

  const calories = Math.round(totalJoules / 1000);
  const avgHrXml =
    hrCount > 0
      ? `<AverageHeartRateBpm><Value>${Math.round(hrSum / hrCount)}</Value></AverageHeartRateBpm>`
      : '';
  const maxHrXml =
    maxHr > 0 ? `<MaximumHeartRateBpm><Value>${Math.round(maxHr)}</Value></MaximumHeartRateBpm>` : '';
  const avgWattsXml =
    powerCount > 0 ? `<ns3:AvgWatts>${Math.round(powerSum / powerCount)}</ns3:AvgWatts>` : '';
  const maxWattsXml = maxPower > 0 ? `<ns3:MaxWatts>${Math.round(maxPower)}</ns3:MaxWatts>` : '';

  const trackpoints = samples
    .map((s) => {
      const distM = (s.distanceKm * 1000).toFixed(2);
      const altM = s.elevationMeters.toFixed(1);
      const hrXml =
        s.heartRate !== null && s.heartRate > 0
          ? `<HeartRateBpm><Value>${Math.round(s.heartRate)}</Value></HeartRateBpm>`
          : '';
      const cadXml =
        s.cadence !== null ? `<Cadence>${Math.round(s.cadence)}</Cadence>` : '';
      const speedMps = s.speedKmh !== null ? (s.speedKmh / 3.6).toFixed(2) : null;
      const watts = s.power !== null ? Math.round(s.power) : null;
      const extXml =
        speedMps !== null || watts !== null
          ? `<Extensions><ns3:TPX>${speedMps !== null ? `<ns3:Speed>${speedMps}</ns3:Speed>` : ''}${watts !== null ? `<ns3:Watts>${watts}</ns3:Watts>` : ''}</ns3:TPX></Extensions>`
          : '';
      return `          <Trackpoint><Time>${s.timestampIso}</Time><AltitudeMeters>${altM}</AltitudeMeters><DistanceMeters>${distM}</DistanceMeters>${hrXml}${cadXml}${extXml}</Trackpoint>`;
    })
    .join('\n');

  const startIso = startedAt.toISOString();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase
  xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"
  xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">
  <Activities>
    <Activity Sport="Biking">
      <Id>${startIso}</Id>
      <Lap StartTime="${startIso}">
        <TotalTimeSeconds>${totalTimeSec.toFixed(1)}</TotalTimeSeconds>
        <DistanceMeters>${totalDistMeters.toFixed(2)}</DistanceMeters>
        <Calories>${calories}</Calories>
        ${avgHrXml}
        ${maxHrXml}
        <Intensity>Active</Intensity>
        <TriggerMethod>Manual</TriggerMethod>
        <Track>
${trackpoints}
        </Track>
        <Extensions>
          <ns3:LX>${avgWattsXml}${maxWattsXml}</ns3:LX>
        </Extensions>
      </Lap>
    </Activity>
  </Activities>
</TrainingCenterDatabase>
`;

  const blob = new Blob([xml], { type: 'application/vnd.garmin.tcx+xml;charset=utf-8;' });
  triggerBlobDownload(blob, `victory-workout-${makeTimestampSlug(startedAt)}.tcx`);
}

// Garmin FIT CRC-16 nibble lookup table
const FIT_CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
];

function fitCrc16(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    const byte = bytes[i];
    let tmp = FIT_CRC_TABLE[crc & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ FIT_CRC_TABLE[byte & 0xf];
    tmp = FIT_CRC_TABLE[crc & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ FIT_CRC_TABLE[(byte >> 4) & 0xf];
  }
  return crc & 0xffff;
}

// FIT Epoch: 1989-12-31T00:00:00Z
const FIT_EPOCH_OFFSET_SEC = 631065600;

function toFitTimestamp(dateMs: number): number {
  return Math.max(0, Math.round(dateMs / 1000) - FIT_EPOCH_OFFSET_SEC);
}

class ByteWriter {
  private buf: number[] = [];

  u8(v: number): void {
    this.buf.push(v & 0xff);
  }
  u16(v: number): void {
    this.buf.push(v & 0xff, (v >> 8) & 0xff);
  }
  u32(v: number): void {
    this.buf.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);
  }
  def(localNum: number, globalMsgNum: number, fields: [number, number, number][]): void {
    this.u8(0x40 | (localNum & 0x0f)); // Definition header
    this.u8(0); // Reserved
    this.u8(0); // Architecture: Little-Endian
    this.u16(globalMsgNum);
    this.u8(fields.length);
    for (const [fieldDefNum, size, baseType] of fields) {
      this.u8(fieldDefNum);
      this.u8(size);
      this.u8(baseType);
    }
  }
  toUint8Array(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

/**
 * Export native binary Garmin .FIT Activity file (Protocol v2.0).
 * Compatible with Strava, Garmin Connect, Intervals.icu, and TrainingPeaks.
 */
export function downloadSessionFit(samples: RecordedSample[], startedAt: Date): void {
  if (samples.length === 0) return;
  const w = new ByteWriter();

  const startMs = new Date(samples[0].timestampIso).getTime() || startedAt.getTime();
  const endMs = new Date(samples[samples.length - 1].timestampIso).getTime() || Date.now();
  const startFitTs = toFitTimestamp(startMs);
  const endFitTs = Math.max(startFitTs + 1, toFitTimestamp(endMs));

  const last = samples[samples.length - 1];
  const totalElapsedMs = Math.max(1000, Math.round(last.elapsedSec * 1000));
  const totalDistCm = Math.max(0, Math.round(last.distanceKm * 100000));
  const totalAscentM = Math.max(0, Math.min(65534, Math.round(last.elevationMeters)));

  let pSum = 0, pCnt = 0, pMax = 0, totalJ = 0;
  let hrSum = 0, hrCnt = 0, hrMax = 0;
  let cadSum = 0, cadCnt = 0, cadMax = 0;
  let spdSum = 0, spdCnt = 0, spdMax = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dt = i > 0 ? Math.max(0, Math.min(10, s.elapsedSec - samples[i - 1].elapsedSec)) : 1;
    if (s.power !== null && Number.isFinite(s.power)) {
      pSum += s.power;
      pCnt++;
      if (s.power > pMax) pMax = s.power;
      totalJ += s.power * dt;
    }
    if (s.heartRate !== null && s.heartRate > 0) {
      hrSum += s.heartRate;
      hrCnt++;
      if (s.heartRate > hrMax) hrMax = s.heartRate;
    }
    if (s.cadence !== null && Number.isFinite(s.cadence)) {
      cadSum += s.cadence;
      cadCnt++;
      if (s.cadence > cadMax) cadMax = s.cadence;
    }
    if (s.speedKmh !== null && Number.isFinite(s.speedKmh)) {
      const mps = s.speedKmh / 3.6;
      spdSum += mps;
      spdCnt++;
      if (mps > spdMax) spdMax = mps;
    }
  }

  // 1. file_id (global 0, local 0)
  w.def(0, 0, [
    [3, 4, 0x8c], // serial_number (uint32z)
    [4, 4, 0x86], // time_created (uint32)
    [1, 2, 0x84], // manufacturer (uint16)
    [2, 2, 0x84], // product (uint16)
    [0, 1, 0x00], // type (enum: 4 = activity)
  ]);
  w.u8(0); // Data local 0
  w.u32(12345678);
  w.u32(startFitTs);
  w.u16(255); // Development manufacturer
  w.u16(1);
  w.u8(4); // Activity

  // 2. event start (global 21, local 1)
  w.def(1, 21, [
    [253, 4, 0x86], // timestamp
    [0, 1, 0x00],   // event (0 = timer)
    [1, 1, 0x00],   // event_type (0 = start, 4 = stop_all)
  ]);
  w.u8(1);
  w.u32(startFitTs);
  w.u8(0);
  w.u8(0);

  // 3. record stream (global 20, local 2)
  w.def(2, 20, [
    [253, 4, 0x86], // timestamp (uint32)
    [5, 4, 0x86],   // distance (uint32, scale 100 -> cm)
    [2, 2, 0x84],   // altitude (uint16, scale 5, offset 500)
    [6, 2, 0x84],   // speed (uint16, scale 1000 -> mm/s)
    [7, 2, 0x84],   // power (uint16, watts)
    [3, 1, 0x02],   // heart_rate (uint8, bpm)
    [4, 1, 0x02],   // cadence (uint8, rpm)
  ]);

  let prevTs = startFitTs - 1;
  for (const s of samples) {
    const rawTs = toFitTimestamp(new Date(s.timestampIso).getTime());
    const fitTs = Math.max(prevTs + 1, rawTs);
    prevTs = fitTs;

    const distCm = Math.max(0, Math.round(s.distanceKm * 100000));
    const altScaled = Math.max(0, Math.min(65534, Math.round((s.elevationMeters + 500) * 5)));
    const spdMmS =
      s.speedKmh !== null && Number.isFinite(s.speedKmh)
        ? Math.max(0, Math.min(65534, Math.round((s.speedKmh / 3.6) * 1000)))
        : 0xffff;
    const pwr =
      s.power !== null && Number.isFinite(s.power)
        ? Math.max(0, Math.min(65534, Math.round(s.power)))
        : 0xffff;
    const hr =
      s.heartRate !== null && s.heartRate > 0
        ? Math.max(0, Math.min(254, Math.round(s.heartRate)))
        : 0xff;
    const cad =
      s.cadence !== null && Number.isFinite(s.cadence)
        ? Math.max(0, Math.min(254, Math.round(s.cadence)))
        : 0xff;

    w.u8(2);
    w.u32(fitTs);
    w.u32(distCm);
    w.u16(altScaled);
    w.u16(spdMmS);
    w.u16(pwr);
    w.u8(hr);
    w.u8(cad);
  }

  const finalTs = Math.max(prevTs, endFitTs);

  // 4. event stop_all (local 1)
  w.u8(1);
  w.u32(finalTs);
  w.u8(0);
  w.u8(4);

  const avgSpdScaled = spdCnt > 0 ? Math.min(65534, Math.round((spdSum / spdCnt) * 1000)) : 0xffff;
  const maxSpdScaled = spdCnt > 0 ? Math.min(65534, Math.round(spdMax * 1000)) : 0xffff;
  const avgPwr = pCnt > 0 ? Math.min(65534, Math.round(pSum / pCnt)) : 0xffff;
  const maxPwr = pCnt > 0 ? Math.min(65534, Math.round(pMax)) : 0xffff;
  const kcal = Math.min(65534, Math.round(totalJ / 1000));
  const avgHr = hrCnt > 0 ? Math.min(254, Math.round(hrSum / hrCnt)) : 0xff;
  const maxHrByte = hrCnt > 0 ? Math.min(254, Math.round(hrMax)) : 0xff;
  const avgCad = cadCnt > 0 ? Math.min(254, Math.round(cadSum / cadCnt)) : 0xff;
  const maxCadByte = cadCnt > 0 ? Math.min(254, Math.round(cadMax)) : 0xff;

  // 5. lap (global 19, local 3)
  w.def(3, 19, [
    [253, 4, 0x86], // timestamp
    [2, 4, 0x86],   // start_time
    [7, 4, 0x86],   // total_elapsed_time (ms)
    [8, 4, 0x86],   // total_timer_time (ms)
    [9, 4, 0x86],   // total_distance (cm)
    [11, 2, 0x84],  // total_calories
    [13, 2, 0x84],  // avg_speed
    [14, 2, 0x84],  // max_speed
    [19, 2, 0x84],  // avg_power
    [20, 2, 0x84],  // max_power
    [21, 2, 0x84],  // total_ascent (m)
    [15, 1, 0x02],  // avg_heart_rate
    [16, 1, 0x02],  // max_heart_rate
    [17, 1, 0x02],  // avg_cadence
    [18, 1, 0x02],  // max_cadence
    [25, 1, 0x00],  // sport (2 = cycling)
  ]);
  w.u8(3);
  w.u32(finalTs);
  w.u32(startFitTs);
  w.u32(totalElapsedMs);
  w.u32(totalElapsedMs);
  w.u32(totalDistCm);
  w.u16(kcal);
  w.u16(avgSpdScaled);
  w.u16(maxSpdScaled);
  w.u16(avgPwr);
  w.u16(maxPwr);
  w.u16(totalAscentM);
  w.u8(avgHr);
  w.u8(maxHrByte);
  w.u8(avgCad);
  w.u8(maxCadByte);
  w.u8(2);

  // 6. session (global 18, local 4)
  w.def(4, 18, [
    [253, 4, 0x86], // timestamp
    [2, 4, 0x86],   // start_time
    [7, 4, 0x86],   // total_elapsed_time (ms)
    [8, 4, 0x86],   // total_timer_time (ms)
    [9, 4, 0x86],   // total_distance (cm)
    [11, 2, 0x84],  // total_calories
    [14, 2, 0x84],  // avg_speed
    [15, 2, 0x84],  // max_speed
    [20, 2, 0x84],  // avg_power
    [21, 2, 0x84],  // max_power
    [22, 2, 0x84],  // total_ascent (m)
    [26, 2, 0x84],  // num_laps
    [16, 1, 0x02],  // avg_heart_rate
    [17, 1, 0x02],  // max_heart_rate
    [18, 1, 0x02],  // avg_cadence
    [19, 1, 0x02],  // max_cadence
    [5, 1, 0x00],   // sport (2 = cycling)
    [6, 1, 0x00],   // sub_sport (6 = indoor_cycling)
  ]);
  w.u8(4);
  w.u32(finalTs);
  w.u32(startFitTs);
  w.u32(totalElapsedMs);
  w.u32(totalElapsedMs);
  w.u32(totalDistCm);
  w.u16(kcal);
  w.u16(avgSpdScaled);
  w.u16(maxSpdScaled);
  w.u16(avgPwr);
  w.u16(maxPwr);
  w.u16(totalAscentM);
  w.u16(1);
  w.u8(avgHr);
  w.u8(maxHrByte);
  w.u8(avgCad);
  w.u8(maxCadByte);
  w.u8(2);
  w.u8(6);

  // 7. activity (global 34, local 5)
  w.def(5, 34, [
    [253, 4, 0x86], // timestamp
    [0, 4, 0x86],   // total_timer_time (ms)
    [1, 2, 0x84],   // num_sessions
    [2, 1, 0x00],   // type (0 = manual)
    [3, 1, 0x00],   // event (26 = activity)
    [4, 1, 0x00],   // event_type (1 = stop)
  ]);
  w.u8(5);
  w.u32(finalTs);
  w.u32(totalElapsedMs);
  w.u16(1);
  w.u8(0);
  w.u8(26);
  w.u8(1);

  const dataBytes = w.toUint8Array();
  const dataLen = dataBytes.length;

  // Assemble 14-byte header + data + 2-byte file CRC
  const full = new Uint8Array(14 + dataLen + 2);
  full[0] = 14; // Header size
  full[1] = 0x20; // Protocol v2.0
  full[2] = 0x54; // Profile 2132 LE
  full[3] = 0x08;
  full[4] = dataLen & 0xff;
  full[5] = (dataLen >> 8) & 0xff;
  full[6] = (dataLen >> 16) & 0xff;
  full[7] = (dataLen >>> 24) & 0xff;
  full[8] = 0x2e; // '.'
  full[9] = 0x46; // 'F'
  full[10] = 0x49; // 'I'
  full[11] = 0x54; // 'T'
  const hdrCrc = fitCrc16(full, 0, 12);
  full[12] = hdrCrc & 0xff;
  full[13] = (hdrCrc >> 8) & 0xff;

  full.set(dataBytes, 14);
  const fileCrc = fitCrc16(full, 0, 14 + dataLen);
  full[14 + dataLen] = fileCrc & 0xff;
  full[15 + dataLen] = (fileCrc >> 8) & 0xff;

  const blob = new Blob([full], { type: 'application/octet-stream' });
  triggerBlobDownload(blob, `victory-workout-${makeTimestampSlug(startedAt)}.fit`);
}

export function downloadSessionByFormat(
  format: ExportFormat,
  samples: RecordedSample[],
  startedAt: Date
): void {
  if (format === 'fit') {
    downloadSessionFit(samples, startedAt);
  } else if (format === 'tcx') {
    downloadSessionTcx(samples, startedAt);
  } else {
    downloadSessionCsv(samples, startedAt);
  }
}
