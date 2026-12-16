import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Droplets,
  Flame,
  MapPin,
  Mountain,
  Play,
  Square,
  Timer,
  Upload,
} from 'lucide-react';
import type { TrainingLoadMetrics } from '../services/cyclingAnalytics';
import {
  getCourseStateAtDistance,
  parseGpxCourse,
  type CourseProfile,
} from '../services/imlpCourses';
import { ImlpTrainingPlanPanel } from './ImlpTrainingPlanPanel';

interface ImlpRaceTabProps {
  courses: CourseProfile[];
  selectedCourseId: string;
  onSelectCourse: (id: string) => void;
  onImportCourse: (course: CourseProfile) => void;
  courseSimActive: boolean;
  courseControlMode: 'sim' | 'erg';
  onChangeCourseControlMode: (mode: 'sim' | 'erg') => void;
  courseErgWatts: number | null;
  onStartCourseSim: () => void;
  onStopCourseSim: () => void;
  isConnected: boolean;
  distanceMiles: number;
  speedMph: number | null;
  ftp: number;
  weightKg: number;
  analytics: TrainingLoadMetrics;
  targetRaceIf: number;
  onChangeTargetRaceIf: (v: number) => void;
  powerCapPct: number;
  onChangePowerCapPct: (v: number) => void;
  sessionElapsedSec: number;
  totalCarbsG: number;
  totalBottles: number;
  onLogCarbs: (grams?: number) => void;
  onLogBottle: () => void;
  onResetFueling: () => void;
  onLoadPlannedWorkout: (workoutId: string) => void;
  onLoadPlannedCourse: (courseId: string, mode: 'sim' | 'erg') => void;
}

function fmtSplit(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours) || hours <= 0 || hours > 24) return '--';
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function fmtMmSs(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function playBeep(freq = 660): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore if audio context is blocked
  }
}

export function ImlpRaceTab({
  courses,
  selectedCourseId,
  onSelectCourse,
  onImportCourse,
  courseSimActive,
  courseControlMode,
  onChangeCourseControlMode,
  courseErgWatts,
  onStartCourseSim,
  onStopCourseSim,
  isConnected,
  distanceMiles,
  speedMph,
  ftp,
  weightKg,
  analytics,
  targetRaceIf,
  onChangeTargetRaceIf,
  powerCapPct,
  onChangePowerCapPct,
  sessionElapsedSec,
  totalCarbsG,
  totalBottles,
  onLogCarbs,
  onLogBottle,
  onResetFueling,
  onLoadPlannedWorkout,
  onLoadPlannedCourse,
}: ImlpRaceTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [gpxError, setGpxError] = useState<string | null>(null);

  // Fueling & Hydration countdown timer state
  const [drinkIntervalMin, setDrinkIntervalMin] = useState(15);
  const [carbIntervalMin, setCarbIntervalMin] = useState(25);
  const [drinkRemainingSec, setDrinkRemainingSec] = useState(15 * 60);
  const [carbRemainingSec, setCarbRemainingSec] = useState(25 * 60);
  const [fuelTimerRunning, setFuelTimerRunning] = useState(false);
  const [fuelAlert, setFuelAlert] = useState<string | null>(null);

  const course = courses.find((c) => c.id === selectedCourseId) ?? courses[0];
  const live = useMemo(
    () => getCourseStateAtDistance(course, distanceMiles),
    [course, distanceMiles]
  );

  const powerCapWatts = Math.round((ftp * powerCapPct) / 100);
  const isOverCap = analytics.power3s !== null && analytics.power3s > powerCapWatts;

  const viStatus =
    analytics.vi === null
      ? 'neutral'
      : analytics.vi <= 1.05
        ? 'good'
        : analytics.vi <= 1.1
          ? 'warn'
          : 'bad';

  const split56Hr = speedMph && speedMph > 4 ? 56 / speedMph : null;
  const split112Hr = speedMph && speedMph > 4 ? 112 / speedMph : null;
  const carbsPerHour =
    sessionElapsedSec > 60 ? Math.round((totalCarbsG / sessionElapsedSec) * 3600) : null;

  // Tick fueling countdowns
  useEffect(() => {
    if (!fuelTimerRunning) return;
    const id = window.setInterval(() => {
      setDrinkRemainingSec((prev) => {
        if (prev <= 1) {
          playBeep(620);
          setFuelAlert('Hydration reminder — take a drink!');
          return drinkIntervalMin * 60;
        }
        return prev - 1;
      });
      setCarbRemainingSec((prev) => {
        if (prev <= 1) {
          playBeep(840);
          setFuelAlert('Fueling reminder — take 25g carbs / gel!');
          return carbIntervalMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [fuelTimerRunning, drinkIntervalMin, carbIntervalMin]);

  const handleGpxFile = async (file: File) => {
    try {
      setGpxError(null);
      if (file.size > 15 * 1024 * 1024) {
        throw new Error('GPX file is too large (max 15 MB).');
      }
      const text = await file.text();
      const parsed = parseGpxCourse(text, file.name);
      onImportCourse(parsed);
    } catch (err) {
      setGpxError(err instanceof Error ? err.message : 'Failed to parse GPX file.');
    }
  };

  // Build SVG elevation profile path
  const svgW = 900;
  const svgH = 160;
  const padX = 16;
  const padY = 18;
  const { areaPath, linePath, dotX, dotY, minEle, maxEle } = useMemo(() => {
    const pts = course.points;
    if (pts.length === 0) {
      return { areaPath: '', linePath: '', dotX: padX, dotY: svgH - padY, minEle: 0, maxEle: 100 };
    }
    let minE = Infinity;
    let maxE = -Infinity;
    for (const p of pts) {
      if (p.elevationFt < minE) minE = p.elevationFt;
      if (p.elevationFt > maxE) maxE = p.elevationFt;
    }
    const eleSpan = Math.max(100, maxE - minE);
    const totalMi = Math.max(0.1, course.totalMiles);

    const xOf = (mi: number) => padX + (mi / totalMi) * (svgW - padX * 2);
    const yOf = (ele: number) => svgH - padY - ((ele - minE) / eleSpan) * (svgH - padY * 2);

    const coords = pts.map((p) => `${xOf(p.distanceMiles).toFixed(1)},${yOf(p.elevationFt).toFixed(1)}`);
    const line = `M ${coords.join(' L ')}`;
    const area = `${line} L ${xOf(totalMi).toFixed(1)},${svgH - padY} L ${padX},${svgH - padY} Z`;

    const clampedMi = Math.max(0, Math.min(totalMi, distanceMiles));
    return {
      areaPath: area,
      linePath: line,
      dotX: xOf(clampedMi),
      dotY: yOf(live.currentElevationFt),
      minEle: Math.round(minE),
      maxEle: Math.round(maxE),
    };
  }, [course, distanceMiles, live.currentElevationFt]);

  return (
    <div className="imlp-stack">
      {/* 0. 5:00 IMLP Goal Benchmarks & 16-Week Structured Training Plan */}
      <ImlpTrainingPlanPanel
        ftp={ftp}
        weightKg={weightKg}
        targetRaceIf={targetRaceIf}
        onLoadWorkout={onLoadPlannedWorkout}
        onLoadCourse={onLoadPlannedCourse}
      />

      {/* 1. IMLP Course Simulation Panel */}
      <section className="grafana-panel imlp-course-panel">
        <div className="panel-header imlp-header">
          <div className="panel-title">
            <Mountain size={15} style={{ color: '#b877d9' }} />
            <span>Course Simulation</span>
            <span className="panel-subtitle">
              {course.totalMiles.toFixed(1)} mi • {course.totalClimbingFt.toLocaleString()} ft climbing
            </span>
          </div>

          <div className="imlp-course-actions">
            <select
              className="workout-select"
              value={course.id}
              onChange={(e) => onSelectCourse(e.target.value)}
              disabled={courseSimActive}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              ref={fileInputRef}
              type="file"
              accept=".gpx"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleGpxFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={courseSimActive}
              title="Import any .gpx elevation course"
            >
              <Upload size={13} />
              <span>Import GPX</span>
            </button>

            <div className="control-group" role="group" aria-label="Course trainer mode">
              <button
                type="button"
                className={`btn-segment ${courseControlMode === 'sim' ? 'active' : ''}`}
                onClick={() => onChangeCourseControlMode('sim')}
                title="SIM mode: trainer resistance follows road grade %"
              >
                SIM
              </button>
              <button
                type="button"
                className={`btn-segment ${courseControlMode === 'erg' ? 'active' : ''}`}
                onClick={() => onChangeCourseControlMode('erg')}
                title="ERG mode: trainer holds race-paced watts (scales up on climbs up to Climb Cap)"
              >
                ERG
              </button>
            </div>

            {!courseSimActive ? (
              <button
                type="button"
                className="btn-primary"
                onClick={onStartCourseSim}
                disabled={!isConnected}
                title={
                  isConnected
                    ? 'Drive trainer FTMS grade from this course elevation profile'
                    : 'Connect Victory or start Simulator first'
                }
              >
                <Play size={13} />
                <span>Start Course</span>
              </button>
            ) : (
              <button type="button" className="btn-danger" onClick={onStopCourseSim}>
                <Square size={12} />
                <span>Stop Course</span>
              </button>
            )}
          </div>
        </div>

        {gpxError && <div className="error-banner">{gpxError}</div>}

        <div className="course-svg-wrap">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="course-svg" preserveAspectRatio="none">
            <defs>
              <linearGradient id="eleGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#b877d9" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#b877d9" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill="url(#eleGrad)" />
            <path d={linePath} fill="none" stroke="#b877d9" strokeWidth="2.2" />
            <line
              x1={dotX}
              y1={padY}
              x2={dotX}
              y2={svgH - padY}
              stroke="rgba(255,255,255,0.3)"
              strokeDasharray="3 3"
            />
            <circle cx={dotX} cy={dotY} r="5.5" fill="#ff9830" stroke="#111217" strokeWidth="2" />
          </svg>
          <div className="course-ele-bounds mono">
            <span>Max {maxEle} ft</span>
            <span>Min {minEle} ft</span>
          </div>
        </div>

        <div className="course-stats-bar">
          <div className="course-stat">
            <span className="load-label">
              {courseControlMode === 'erg' ? 'ERG TARGET' : 'GRADE'}
            </span>
            {courseControlMode === 'erg' ? (
              <span className="course-stat-val mono" style={{ color: '#ff9830' }}>
                {courseErgWatts !== null ? `${courseErgWatts} W` : '--'}{' '}
                <span style={{ fontSize: 11, color: '#9fa7b3', marginLeft: 4 }}>
                  ({live.currentGradePercent >= 0 ? `+${live.currentGradePercent.toFixed(1)}` : live.currentGradePercent.toFixed(1)}%)
                </span>
              </span>
            ) : (
              <span
                className="course-stat-val mono"
                style={{
                  color:
                    live.currentGradePercent >= 4
                      ? '#f2495c'
                      : live.currentGradePercent > 0
                        ? '#ff9830'
                        : '#73bf69',
                }}
              >
                {live.currentGradePercent >= 0 ? `+${live.currentGradePercent.toFixed(1)}` : live.currentGradePercent.toFixed(1)}%
              </span>
            )}
          </div>
          <div className="course-stat">
            <span className="load-label">NEXT LANDMARK</span>
            <span className="course-stat-val">
              <MapPin size={12} style={{ marginRight: 4, color: '#5794f2' }} />
              {live.nextLandmark
                ? `${live.nextLandmark} (${live.milesToNextLandmark?.toFixed(1)} mi)`
                : 'Finish'}
            </span>
          </div>
          <div className="course-stat">
            <span className="load-label">REMAINING CLIMB</span>
            <span className="course-stat-val mono">
              {live.remainingClimbingFt.toLocaleString()} ft
            </span>
          </div>
          <div className="course-stat">
            <span className="load-label">PROGRESS</span>
            <span className="course-stat-val mono">
              {distanceMiles.toFixed(1)} / {course.totalMiles.toFixed(1)} mi ({Math.round(live.progressPercent)}%)
            </span>
          </div>
        </div>
      </section>

      {/* 2. Pacing Guardrails & Fueling Tracker */}
      <section className="imlp-bottom-grid">
        {/* Ironman Pacing Guardrails */}
        <div className={`grafana-panel ${isOverCap ? 'panel-alert' : ''}`}>
          <div className="panel-header">
            <div className="panel-title">
              <AlertTriangle size={15} style={{ color: isOverCap ? '#f2495c' : '#ff9830' }} />
              <span>Ironman Pacing Guardrails</span>
            </div>
            {isOverCap && (
              <span className="cap-alert-badge">
                OVER CAP ({Math.round(analytics.power3s ?? 0)}W &gt; {powerCapWatts}W)
              </span>
            )}
          </div>

          <div className="pacing-body">
            <div className="pacing-inputs">
              <label className="ftp-field">
                <span>Target IF</span>
                <input
                  type="number"
                  min={0.55}
                  max={0.95}
                  step={0.01}
                  value={targetRaceIf}
                  onChange={(e) =>
                    onChangeTargetRaceIf(Math.max(0.55, Math.min(0.95, Number(e.target.value) || 0.72)))
                  }
                />
              </label>
              <label className="ftp-field">
                <span>Climb Cap</span>
                <input
                  type="number"
                  min={65}
                  max={120}
                  step={1}
                  value={powerCapPct}
                  onChange={(e) =>
                    onChangePowerCapPct(Math.max(65, Math.min(120, Number(e.target.value) || 85)))
                  }
                />
                <span>% ({powerCapWatts}W)</span>
              </label>
            </div>

            <div className="pacing-metrics-grid">
              <div className="load-cell">
                <span className="load-label">VARIABILITY (VI)</span>
                <span className={`load-val mono vi-${viStatus}`}>
                  {analytics.vi !== null ? analytics.vi.toFixed(2) : '--'}
                </span>
                <span className="peak-wkg">Target &le; 1.05</span>
              </div>

              <div className="load-cell">
                <span className="load-label">RACE IF</span>
                <span className="load-val mono" style={{ color: '#5794f2' }}>
                  {analytics.intensityFactor !== null ? analytics.intensityFactor.toFixed(2) : '--'}
                </span>
                <span className="peak-wkg">Goal {targetRaceIf.toFixed(2)}</span>
              </div>

              <div className="load-cell">
                <span className="load-label">EST 56 MI</span>
                <span className="load-val mono">{fmtSplit(split56Hr)}</span>
                <span className="peak-wkg">1 Loop</span>
              </div>

              <div className="load-cell">
                <span className="load-label">EST 112 MI</span>
                <span className="load-val mono" style={{ color: '#73bf69' }}>
                  {fmtSplit(split112Hr)}
                </span>
                <span className="peak-wkg">Full Bike</span>
              </div>
            </div>
          </div>
        </div>

        {/* Fueling & Hydration Tracker */}
        <div className="grafana-panel">
          <div className="panel-header">
            <div className="panel-title">
              <Droplets size={15} style={{ color: '#5794f2' }} />
              <span>Fueling &amp; Hydration</span>
            </div>
            <button
              type="button"
              className={fuelTimerRunning ? 'btn-danger' : 'btn-secondary'}
              onClick={() => {
                if (!fuelTimerRunning) {
                  setDrinkRemainingSec(drinkIntervalMin * 60);
                  setCarbRemainingSec(carbIntervalMin * 60);
                  setFuelAlert(null);
                }
                setFuelTimerRunning((r) => !r);
              }}
            >
              <Timer size={13} />
              <span>{fuelTimerRunning ? 'Stop Timers' : 'Start Timers'}</span>
            </button>
          </div>

          <div className="pacing-body">
            {fuelAlert && (
              <div className="fuel-banner" onClick={() => setFuelAlert(null)}>
                <span>{fuelAlert}</span>
                <span className="fuel-dismiss">Dismiss</span>
              </div>
            )}

            <div className="pacing-inputs">
              <label className="ftp-field">
                <span>Drink</span>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={drinkIntervalMin}
                  onChange={(e) => {
                    const v = Math.max(5, Math.min(60, Number(e.target.value) || 15));
                    setDrinkIntervalMin(v);
                    setDrinkRemainingSec(v * 60);
                  }}
                />
                <span>min</span>
              </label>

              <label className="ftp-field">
                <span>Carbs</span>
                <input
                  type="number"
                  min={10}
                  max={60}
                  value={carbIntervalMin}
                  onChange={(e) => {
                    const v = Math.max(10, Math.min(60, Number(e.target.value) || 25));
                    setCarbIntervalMin(v);
                    setCarbRemainingSec(v * 60);
                  }}
                />
                <span>min</span>
              </label>
            </div>

            <div className="pacing-metrics-grid">
              <div className="load-cell">
                <span className="load-label">NEXT DRINK</span>
                <span className="load-val mono" style={{ color: '#5794f2' }}>
                  {fmtMmSs(drinkRemainingSec)}
                </span>
              </div>
              <div className="load-cell">
                <span className="load-label">NEXT GEL</span>
                <span className="load-val mono" style={{ color: '#ff9830' }}>
                  {fmtMmSs(carbRemainingSec)}
                </span>
              </div>
              <div className="load-cell">
                <span className="load-label">CARBS</span>
                <span className="load-val mono">{totalCarbsG} g</span>
                <span className="peak-wkg">{carbsPerHour !== null ? `${carbsPerHour} g/hr` : '--'}</span>
              </div>
              <div className="load-cell">
                <span className="load-label">BOTTLES</span>
                <span className="load-val mono">{totalBottles}</span>
              </div>
            </div>

            <div className="fuel-buttons">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onLogCarbs(25);
                  setCarbRemainingSec(carbIntervalMin * 60);
                  setFuelAlert(null);
                }}
              >
                <Flame size={13} style={{ color: '#ff9830' }} />
                <span>+25g Carbs</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onLogBottle();
                  setDrinkRemainingSec(drinkIntervalMin * 60);
                  setFuelAlert(null);
                }}
              >
                <Droplets size={13} style={{ color: '#5794f2' }} />
                <span>+1 Bottle</span>
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  onResetFueling();
                  setFuelAlert(null);
                }}
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
