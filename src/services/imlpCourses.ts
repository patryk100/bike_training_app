export interface CoursePoint {
  /** Cumulative distance in miles */
  distanceMiles: number;
  /** Elevation in feet */
  elevationFt: number;
  /** Grade in percent (e.g. 5.5 for +5.5%) */
  gradePercent: number;
  /** Optional landmark name */
  landmark?: string;
}

export interface CourseProfile {
  id: string;
  name: string;
  totalMiles: number;
  totalClimbingFt: number;
  points: CoursePoint[];
}

function buildCourse(
  id: string,
  name: string,
  rawPoints: { mi: number; eleFt: number; landmark?: string }[]
): CourseProfile {
  const points: CoursePoint[] = [];
  let totalClimbingFt = 0;

  for (let i = 0; i < rawPoints.length; i++) {
    const curr = rawPoints[i];
    let gradePercent = 0;
    if (i > 0) {
      const prev = rawPoints[i - 1];
      const dMiles = curr.mi - prev.mi;
      const dFt = curr.eleFt - prev.eleFt;
      if (dFt > 0) totalClimbingFt += dFt;
      if (dMiles > 0) {
        gradePercent = Math.max(-10, Math.min(15, (dFt / (dMiles * 5280)) * 100));
      }
    }
    points.push({
      distanceMiles: curr.mi,
      elevationFt: curr.eleFt,
      gradePercent: Math.round(gradePercent * 10) / 10,
      landmark: curr.landmark,
    });
  }

  return {
    id,
    name,
    totalMiles: rawPoints[rawPoints.length - 1]?.mi ?? 0,
    totalClimbingFt: Math.round(totalClimbingFt),
    points,
  };
}

const IMLP_LOOP_POINTS: { mi: number; eleFt: number; landmark?: string }[] = [
  { mi: 0.0, eleFt: 1860, landmark: 'Lake Placid Start' },
  { mi: 1.8, eleFt: 2080, landmark: 'Old Military Rd' },
  { mi: 3.5, eleFt: 1960 },
  { mi: 5.2, eleFt: 2210, landmark: 'Cascade Pass Top' },
  { mi: 9.5, eleFt: 1050, landmark: 'Keene Descent' },
  { mi: 12.0, eleFt: 850, landmark: 'Keene Valley' },
  { mi: 14.2, eleFt: 1020 },
  { mi: 16.0, eleFt: 790 },
  { mi: 18.0, eleFt: 960, landmark: 'Jay Rollers' },
  { mi: 20.5, eleFt: 710 },
  { mi: 22.8, eleFt: 890 },
  { mi: 25.0, eleFt: 620 },
  { mi: 27.0, eleFt: 560, landmark: 'Au Sable Forks' },
  { mi: 29.2, eleFt: 830, landmark: 'Haselton Rd' },
  { mi: 31.0, eleFt: 690 },
  { mi: 33.0, eleFt: 1010 },
  { mi: 34.8, eleFt: 840 },
  { mi: 37.0, eleFt: 1140, landmark: 'Wilmington' },
  { mi: 39.2, eleFt: 990 },
  { mi: 41.5, eleFt: 1390, landmark: 'Wilmington Notch' },
  { mi: 43.2, eleFt: 1240 },
  { mi: 45.2, eleFt: 1630, landmark: 'Mama Bear' },
  { mi: 46.8, eleFt: 1440 },
  { mi: 49.0, eleFt: 1820, landmark: 'Baby Bear' },
  { mi: 50.4, eleFt: 1620 },
  { mi: 53.2, eleFt: 2120, landmark: 'Papa Bear' },
  { mi: 54.8, eleFt: 1920 },
  { mi: 56.0, eleFt: 1860, landmark: 'Lake Placid' },
];

const IMLP_FULL_112_POINTS: { mi: number; eleFt: number; landmark?: string }[] = [
  ...IMLP_LOOP_POINTS.map((p, i) => ({
    ...p,
    landmark: i === IMLP_LOOP_POINTS.length - 1 ? 'Loop 1 Complete (56 mi)' : p.landmark,
  })),
  ...IMLP_LOOP_POINTS.slice(1).map((p, i) => ({
    mi: Math.round((p.mi + 56) * 10) / 10,
    eleFt: p.eleFt,
    landmark:
      i === IMLP_LOOP_POINTS.length - 2
        ? 'Lake Placid Finish (112 mi)'
        : p.landmark
          ? `Loop 2: ${p.landmark}`
          : undefined,
  })),
];

// IRONMAN Canada-Ottawa Parkway Loop (~40.7 mi per full loop; 2.75 loops = 112.0 mi)
// Fast, scenic closed parkways: Kichi Zibi Mikan -> Champlain Bridge -> Colonel By Drive (Rideau Canal)
// -> Hog's Back -> Sussex Dr / Embassy Row -> Sir George-Etienne Cartier Pkwy -> Orleans turnaround
const OTTAWA_LOOP_POINTS: { mi: number; eleFt: number; landmark?: string }[] = [
  { mi: 0.0, eleFt: 262, landmark: 'War Museum / T1 Start' },
  { mi: 3.5, eleFt: 210, landmark: 'Kichi Zibi Mikan (West)' },
  { mi: 7.0, eleFt: 245, landmark: 'Champlain Bridge Turn' },
  { mi: 10.5, eleFt: 198, landmark: 'Remic Beach Aero Flats' },
  { mi: 14.0, eleFt: 260, landmark: 'Downtown Crossing' },
  { mi: 17.5, eleFt: 225, landmark: 'Colonel By Dr (Rideau Canal)' },
  { mi: 20.5, eleFt: 315, landmark: "Hog's Back Rise & Turn" },
  { mi: 24.0, eleFt: 230, landmark: 'Canal Return North' },
  { mi: 26.8, eleFt: 298, landmark: 'Sussex Dr / Embassy Row' },
  { mi: 30.5, eleFt: 205, landmark: 'Cartier Pkwy (Ottawa River)' },
  { mi: 34.5, eleFt: 295, landmark: 'Orleans / St. Joseph Turn' },
  { mi: 38.0, eleFt: 215, landmark: 'Rockcliffe Aero Return' },
  { mi: 40.7, eleFt: 268, landmark: 'National Gallery / Loop End' },
];

function buildOttawa112Points(): { mi: number; eleFt: number; landmark?: string }[] {
  const pts: { mi: number; eleFt: number; landmark?: string }[] = [...OTTAWA_LOOP_POINTS];
  // Loop 2 (40.7 -> 81.4 mi)
  for (let i = 1; i < OTTAWA_LOOP_POINTS.length; i++) {
    const p = OTTAWA_LOOP_POINTS[i];
    pts.push({
      mi: Math.round((p.mi + 40.7) * 10) / 10,
      eleFt: p.eleFt,
      landmark: p.landmark ? `L2: ${p.landmark}` : undefined,
    });
  }
  // Final 0.75 Loop (81.4 -> 112.0 mi, finishing at T2 downtown)
  const partialCutoff = 30.6;
  for (let i = 1; i < OTTAWA_LOOP_POINTS.length; i++) {
    const p = OTTAWA_LOOP_POINTS[i];
    if (p.mi <= partialCutoff) {
      pts.push({
        mi: Math.round((p.mi + 81.4) * 10) / 10,
        eleFt: p.eleFt,
        landmark: p.landmark ? `L3: ${p.landmark}` : undefined,
      });
    }
  }
  pts.push({ mi: 112.0, eleFt: 275, landmark: 'Ottawa T2 Finish (112 mi)' });
  return pts;
}

export const BUILTIN_COURSES: CourseProfile[] = [
  buildCourse('imlp-112', 'IMLP Full 112-Mile (2 Loops)', IMLP_FULL_112_POINTS),
  buildCourse('imlp-56', 'IMLP 56-Mile Loop (1 Loop)', IMLP_LOOP_POINTS),
  buildCourse('imlp-bears', 'IMLP: The Three Bears (12 mi)', [
    { mi: 0.0, eleFt: 1020, landmark: 'Wilmington Start' },
    { mi: 2.0, eleFt: 1210, landmark: 'Wilmington Notch' },
    { mi: 4.0, eleFt: 1510, landmark: 'Mama Bear' },
    { mi: 5.2, eleFt: 1430 },
    { mi: 7.2, eleFt: 1700, landmark: 'Baby Bear' },
    { mi: 8.3, eleFt: 1620 },
    { mi: 10.8, eleFt: 2020, landmark: 'Papa Bear' },
    { mi: 12.0, eleFt: 1880, landmark: 'Lake Placid' },
  ]),
  buildCourse('im-ottawa-112', 'IM Ottawa Full 112-Mile (2.75 Loops)', buildOttawa112Points()),
  buildCourse('im-ottawa-loop', 'IM Ottawa Parkway Loop (40.7 mi)', OTTAWA_LOOP_POINTS),
];

export interface CourseLiveState {
  currentElevationFt: number;
  currentGradePercent: number;
  progressPercent: number;
  remainingClimbingFt: number;
  nextLandmark: string | null;
  milesToNextLandmark: number | null;
  completed: boolean;
}

export function getCourseStateAtDistance(
  course: CourseProfile,
  distanceMiles: number
): CourseLiveState {
  const pts = course.points;
  if (pts.length === 0) {
    return {
      currentElevationFt: 0,
      currentGradePercent: 0,
      progressPercent: 0,
      remainingClimbingFt: 0,
      nextLandmark: null,
      milesToNextLandmark: null,
      completed: false,
    };
  }

  const clampedMi = Math.max(0, Math.min(course.totalMiles, distanceMiles));
  const completed = distanceMiles >= course.totalMiles && course.totalMiles > 0;

  let segIdx = 0;
  for (let i = 1; i < pts.length; i++) {
    if (clampedMi <= pts[i].distanceMiles) {
      segIdx = i;
      break;
    }
    segIdx = i;
  }

  const p0 = pts[Math.max(0, segIdx - 1)];
  const p1 = pts[segIdx];
  const segSpan = p1.distanceMiles - p0.distanceMiles;
  const frac = segSpan > 0 ? (clampedMi - p0.distanceMiles) / segSpan : 0;
  const currentElevationFt = p0.elevationFt + (p1.elevationFt - p0.elevationFt) * frac;
  const currentGradePercent = p1.gradePercent;

  // Remaining climbing from current position to end
  let remainingClimbingFt = 0;
  if (p1.elevationFt > currentElevationFt) {
    remainingClimbingFt += p1.elevationFt - currentElevationFt;
  }
  for (let i = segIdx + 1; i < pts.length; i++) {
    const diff = pts[i].elevationFt - pts[i - 1].elevationFt;
    if (diff > 0) remainingClimbingFt += diff;
  }

  // Next landmark ahead
  let nextLandmark: string | null = null;
  let milesToNextLandmark: number | null = null;
  for (let i = segIdx; i < pts.length; i++) {
    if (pts[i].landmark && pts[i].distanceMiles > clampedMi + 0.02) {
      nextLandmark = pts[i].landmark!;
      milesToNextLandmark = pts[i].distanceMiles - clampedMi;
      break;
    }
  }

  return {
    currentElevationFt: Math.round(currentElevationFt),
    currentGradePercent,
    progressPercent: course.totalMiles > 0 ? (clampedMi / course.totalMiles) * 100 : 0,
    remainingClimbingFt: Math.round(remainingClimbingFt),
    nextLandmark,
    milesToNextLandmark,
    completed,
  };
}

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.7613;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const MAX_GPX_TEXT_BYTES = 15 * 1024 * 1024; // 15 MB ceiling
const MAX_GPX_TRACKPOINTS = 100_000;

/**
 * Safely parse a standard GPX file into a downsampled CourseProfile (~150 points max)
 * for smooth SVG rendering and FTMS grade simulation.
 */
export function parseGpxCourse(xmlText: string, fileName: string): CourseProfile {
  if (xmlText.length > MAX_GPX_TEXT_BYTES) {
    throw new Error('GPX file is too large (max 15 MB).');
  }
  // Reject DOCTYPE / ENTITY declarations to prevent XML entity expansion attacks
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xmlText)) {
    throw new Error('Invalid GPX file: XML DOCTYPE/ENTITY declarations are not allowed.');
  }

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Malformed GPX XML file.');
  }

  const trkpts = doc.querySelectorAll('trkpt');
  if (trkpts.length < 2) {
    throw new Error('GPX file does not contain enough trackpoints.');
  }
  if (trkpts.length > MAX_GPX_TRACKPOINTS) {
    throw new Error(`GPX file exceeds ${MAX_GPX_TRACKPOINTS.toLocaleString()} trackpoints.`);
  }

  const raw: { mi: number; eleFt: number }[] = [];
  let cumMiles = 0;
  let prevLat: number | null = null;
  let prevLon: number | null = null;

  for (let idx = 0; idx < trkpts.length; idx++) {
    const pt = trkpts[idx];
    const lat = Number(pt.getAttribute('lat'));
    const lon = Number(pt.getAttribute('lon'));
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      continue;
    }

    const eleNode = pt.querySelector('ele');
    const parsedEle = eleNode ? Number(eleNode.textContent) : 0;
    const eleMeters =
      Number.isFinite(parsedEle) && parsedEle > -1500 && parsedEle < 30000 ? parsedEle : 0;

    if (prevLat !== null && prevLon !== null) {
      const stepMi = haversineMiles(prevLat, prevLon, lat, lon);
      if (Number.isFinite(stepMi) && stepMi >= 0 && stepMi < 50) {
        cumMiles += stepMi;
      }
    }
    prevLat = lat;
    prevLon = lon;
    raw.push({ mi: cumMiles, eleFt: eleMeters * 3.28084 });
  }

  if (raw.length < 2 || cumMiles <= 0.05) {
    throw new Error('GPX file did not contain valid geographic track coordinates.');
  }

  // Downsample to <= 160 points so grade is smooth and chart is fast
  const step = Math.max(1, Math.floor(raw.length / 150));
  const sampled: { mi: number; eleFt: number; landmark?: string }[] = [];
  for (let i = 0; i < raw.length; i += step) {
    sampled.push({ mi: raw[i].mi, eleFt: raw[i].eleFt });
  }
  const last = raw[raw.length - 1];
  if (sampled[sampled.length - 1].mi < last.mi) {
    sampled.push({ mi: last.mi, eleFt: last.eleFt });
  }
  if (sampled.length > 0) {
    sampled[0].landmark = 'Start';
    sampled[sampled.length - 1].landmark = 'Finish';
  }

  const cleanName =
    fileName
      .replace(/\.gpx$/i, '')
      .replace(/[^\w\s().-]/g, '')
      .trim()
      .slice(0, 64) || 'Imported GPX';
  return buildCourse(`gpx-${Date.now()}`, cleanName, sampled);
}
