import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bluetooth,
  BluetoothOff,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Download,
  Gamepad2,
  Gauge,
  Heart,
  HelpCircle,
  Mountain,
  Palette,
  Pause,
  Play,
  Radio,
  RotateCw,
  Route,
  SkipForward,
  Trash2,
  Zap,
} from 'lucide-react';
import { AnalyticsPanels } from './components/AnalyticsPanels';
import { HelpDialog } from './components/HelpDialog';
import { ImlpRaceTab } from './components/ImlpRaceTab';
import { StatPanel } from './components/StatPanel';
import { TimeSeriesPanel } from './components/TimeSeriesPanel';
import { useTelemetryStream } from './hooks/useTelemetryStream';
import {
  BUILTIN_COURSES,
  getCourseStateAtDistance,
  type CourseProfile,
} from './services/imlpCourses';
import type { ExportFormat } from './services/sessionExport';
import { WORKOUT_PRESETS, zoneColor } from './services/workouts';
import type { TimeWindowSeconds } from './types/telemetry';

const TIME_WINDOWS: { label: string; value: TimeWindowSeconds }[] = [
  { label: 'Last 1m', value: 60 },
  { label: 'Last 5m', value: 300 },
  { label: 'Last 15m', value: 900 },
  { label: 'Last 30m', value: 1800 },
];

type ThemeId = 'grafana' | 'carbon' | 'midnight' | 'nordic' | 'forest';

const THEMES: { id: ThemeId; label: string }[] = [
  { id: 'grafana', label: 'Grafana' },
  { id: 'carbon', label: 'Carbon' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'nordic', label: 'Nordic' },
  { id: 'forest', label: 'Forest' },
];

function formatDuration(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export function App() {
  const {
    samples,
    stats,
    status,
    distanceKm,
    distanceMiles,
    elevationMeters,
    elevationFeet,
    virtualGear,
    shiftUp,
    shiftDown,
    setCourseControlState,
    isPaused,
    setIsPaused,
    isRecording,
    sessionElapsedSec,
    startSession,
    completeSession,
    ftp,
    setFtp,
    weightLbs,
    setWeightLbs,
    weightKg,
    analytics,
    selectedWorkoutId,
    setSelectedWorkoutId,
    activeWorkout,
    workoutElapsedSec,
    workoutInfo,
    ftpTestResult,
    finishFtpTest,
    applyFtpTestResult,
    dismissFtpTestResult,
    ergBiasWatts,
    nudgeErgBias,
    skipWorkoutInterval,
    extendWorkoutInterval,
    exportFormat,
    setExportFormat,
    cockpitToast,
    totalCarbsG,
    totalBottles,
    logCarbs,
    logBottle,
    resetFueling,
    startWorkout,
    stopWorkout,
    timeWindow,
    setTimeWindow,
    startSimulator,
    connectBleTrainer,
    connectBleHeartRate,
    connectZwiftClick,
    disconnect,
    clearSamples,
    bleSupported,
  } = useTelemetryStream();

  // Keyboard shortcuts for virtual shifting (ArrowUp/+ and ArrowDown/-)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') {
        e.preventDefault();
        shiftUp();
      } else if (e.key === 'ArrowDown' || e.key === '-') {
        e.preventDefault();
        shiftDown();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shiftUp, shiftDown]);

  const speedMph = stats.speed.current !== null ? stats.speed.current * 0.621371 : null;
  const speedKmh = stats.speed.current;
  const displayWorkout =
    activeWorkout ?? WORKOUT_PRESETS.find((w) => w.id === selectedWorkoutId) ?? WORKOUT_PRESETS[0];
  const displayTotalSec = displayWorkout.intervals.reduce((acc, it) => acc + it.durationSec, 0);

  const powerThresholds = useMemo(
    () => [
      { value: Math.round(ftp * 0.75), label: `Z2 (${Math.round(ftp * 0.75)}W)`, color: '#5794f2' },
      { value: Math.round(ftp * 0.9), label: `Tempo (${Math.round(ftp * 0.9)}W)`, color: '#73bf69' },
      { value: ftp, label: `FTP (${ftp}W)`, color: '#ff9830' },
    ],
    [ftp]
  );

  const helpDialogRef = useRef<HTMLDialogElement | null>(null);
  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = localStorage.getItem('victory_theme');
    return THEMES.some((t) => t.id === saved) ? (saved as ThemeId) : 'grafana';
  });
  const [showImlp, setShowImlp] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('victory_theme', theme);
  }, [theme]);
  const [courses, setCourses] = useState<CourseProfile[]>(BUILTIN_COURSES);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(BUILTIN_COURSES[0].id);
  const [courseSimActive, setCourseSimActive] = useState(false);
  const [courseControlMode, setCourseControlMode] = useState<'sim' | 'erg'>('sim');
  const [targetRaceIf, setTargetRaceIf] = useState(0.72);
  const [powerCapPct, setPowerCapPct] = useState(85);

  const selectedCourse =
    courses.find((c) => c.id === selectedCourseId) ?? courses[0];

  const courseLiveState = useMemo(
    () => getCourseStateAtDistance(selectedCourse, distanceMiles),
    [selectedCourse, distanceMiles]
  );

  // Compute terrain-adjusted ERG target watts when IMLP Course is in ERG mode:
  // Base = FTP * Target Race IF, scales up on climbs (capped at Climb Cap), eases on descents
  const courseErgWatts = useMemo(() => {
    const baseW = ftp * targetRaceIf;
    const capW = (ftp * powerCapPct) / 100;
    const minDescentW = ftp * 0.55;
    const grade = courseLiveState.currentGradePercent;
    if (grade > 0) {
      return Math.round(Math.min(capW, baseW + grade * (ftp * 0.03)));
    }
    if (grade < -1) {
      return Math.round(Math.max(minDescentW, baseW + grade * (ftp * 0.025)));
    }
    return Math.round(baseW);
  }, [ftp, targetRaceIf, powerCapPct, courseLiveState.currentGradePercent]);

  // Turn off Course Sim automatically if an ERG workout starts or trainer disconnects
  useEffect(() => {
    if (activeWorkout || status.mode === 'disconnected') {
      setCourseSimActive(false);
    }
  }, [activeWorkout, status.mode]);

  // Sync Course Sim state (grade for elevation/SIM or target watts for ERG) into telemetry engine
  useEffect(() => {
    setCourseControlState(
      courseSimActive,
      courseControlMode,
      courseLiveState.currentGradePercent,
      courseErgWatts
    );
  }, [
    courseSimActive,
    courseControlMode,
    courseLiveState.currentGradePercent,
    courseErgWatts,
    setCourseControlState,
  ]);

  const powerCapWatts = Math.round((ftp * powerCapPct) / 100);
  const isOverPowerCap =
    courseSimActive && analytics.power3s !== null && analytics.power3s > powerCapWatts;

  const currentZone = useMemo(() => {
    const p = analytics.power3s;
    if (p === null || ftp <= 0) return null;
    const ratio = p / ftp;
    if (ratio < 0.55) return { id: 'Z1', label: 'Recovery', color: '#6e7785' };
    if (ratio < 0.75) return { id: 'Z2', label: 'Endurance', color: '#5794f2' };
    if (ratio < 0.9) return { id: 'Z3', label: 'Tempo', color: '#73bf69' };
    if (ratio < 1.05) return { id: 'Z4', label: 'Threshold', color: '#ff9830' };
    return { id: 'Z5', label: 'VO2 Max', color: '#f2495c' };
  }, [analytics.power3s, ftp]);

  const trainerModeBadge = useMemo(() => {
    if (activeWorkout) return { mode: 'ERG' as const, detail: 'Workout' };
    if (courseSimActive) {
      return courseControlMode === 'erg'
        ? { mode: 'ERG' as const, detail: 'Course' }
        : { mode: 'SIM' as const, detail: 'Course' };
    }
    return { mode: 'SIM' as const, detail: 'Free Ride' };
  }, [activeWorkout, courseSimActive, courseControlMode]);

  const timestamps = useMemo(() => samples.map((s) => s.timestamp), [samples]);
  const powerVals = useMemo(() => samples.map((s) => s.power), [samples]);
  const cadenceVals = useMemo(() => samples.map((s) => s.cadence), [samples]);
  const speedVals = useMemo(() => samples.map((s) => s.speed), [samples]);
  const hrVals = useMemo(() => samples.map((s) => s.heartRate), [samples]);

  const isConnected = status.mode !== 'disconnected';

  return (
    <div className="app-shell">
      {/* Grafana-style Top Navigation / Control Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <Activity size={18} className="brand-icon" />
            <span className="brand-title">Victory Telemetry</span>
          </div>

          <button
            type="button"
            className={showImlp ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setShowImlp((v) => !v)}
            title="Toggle Ironman course sim (Lake Placid & Ottawa), 32-week plan, pacing & fueling"
          >
            <Mountain size={14} />
            <span>{showImlp ? 'Hide Race' : 'Ironman Race'}</span>
          </button>

          <div className={`status-pill status-${status.mode}`}>
            <span className="status-dot" />
            <span>
              {status.mode === 'ble'
                ? `BLE • ${status.trainerName}`
                : status.mode === 'simulator'
                  ? 'SIMULATOR'
                  : 'DISCONNECTED'}
            </span>
            {isConnected && status.hz > 0 && (
              <span className="status-hz">{status.hz.toFixed(1)} Hz</span>
            )}
          </div>

          <div
            className={`status-pill status-mode-${trainerModeBadge.mode.toLowerCase()}`}
            title={
              trainerModeBadge.mode === 'ERG'
                ? 'ERG Mode: Trainer holds target watts automatically'
                : 'SIM Mode: Resistance follows virtual gears or course grade'
            }
          >
            <span>{trainerModeBadge.mode}</span>
            <span className="status-hz">{trainerModeBadge.detail}</span>
          </div>

          {status.hrDeviceName && (
            <div className="status-pill status-hr">
              <Heart size={12} />
              <span>{status.hrDeviceName}</span>
            </div>
          )}

          {status.shifterNames.map((name, idx) => (
            <div key={`${name}-${idx}`} className="status-pill status-shifter">
              <Gamepad2 size={12} />
              <span>{name}</span>
            </div>
          ))}
        </div>

        <div className="topbar-right">
          {/* Time Window Selector */}
          <div className="control-group" role="group" aria-label="Time range">
            <Clock size={14} className="control-icon" />
            {TIME_WINDOWS.map((w) => (
              <button
                key={w.value}
                type="button"
                className={`btn-segment ${timeWindow === w.value ? 'active' : ''}`}
                onClick={() => setTimeWindow(w.value)}
              >
                {w.label}
              </button>
            ))}
          </div>

          {/* Session Recording & Export Format (.FIT / .TCX / .CSV) */}
          <div className="session-export-group">
            {!isRecording ? (
              <button
                type="button"
                className="btn-record"
                onClick={startSession}
                disabled={!isConnected}
                title={
                  isConnected
                    ? 'Start tracking a workout session'
                    : 'Connect trainer or start Simulator first'
                }
              >
                <Circle size={12} fill="currentColor" />
                <span>Start Session</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-recording"
                onClick={() => {
                  setCourseSimActive(false);
                  completeSession();
                }}
                title={`Complete workout and download .${exportFormat.toUpperCase()}`}
              >
                <span className="rec-dot" />
                <span className="mono">{formatDuration(sessionElapsedSec)}</span>
                <Download size={13} />
                <span>Complete</span>
              </button>
            )}
            <select
              className="export-format-select"
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
              aria-label="Workout export file format"
              title="Export format on Complete (.FIT & .TCX upload directly to Strava, Garmin & Intervals.icu)"
            >
              <option value="fit">.FIT</option>
              <option value="tcx">.TCX</option>
              <option value="csv">.CSV</option>
            </select>
          </div>

          {/* Stream Pause / Clear */}
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setIsPaused((p) => !p)}
            disabled={!isConnected}
            title={isPaused ? 'Resume live stream' : 'Pause live stream'}
          >
            {isPaused ? <Play size={14} /> : <Pause size={14} />}
            <span>{isPaused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={clearSamples}
            disabled={samples.length === 0}
            title="Clear chart buffer"
          >
            <Trash2 size={14} />
          </button>

          {/* Device Actions */}
          {(!status.hrDeviceName || status.hrDeviceName.includes('(Simulated)')) && (
            <button
              type="button"
              className="btn-secondary"
              onClick={connectBleHeartRate}
              disabled={!bleSupported}
              title="Pair Garmin Fenix watch (Broadcast HR mode) or BLE Heart Rate strap"
            >
              <Heart size={14} />
              <span>+ HR / Watch</span>
            </button>
          )}

          {status.shifterNames.length < 2 && (
            <button
              type="button"
              className="btn-secondary"
              onClick={connectZwiftClick}
              disabled={!bleSupported}
              title={
                bleSupported
                  ? 'Pair Zwift controller (Left or Right) for virtual shifting'
                  : 'Web Bluetooth requires Chrome, Edge, or Opera'
              }
            >
              <Gamepad2 size={14} />
              <span>
                {status.shifterNames.length === 0 ? '+ Zwift Click' : '+ 2nd Controller'}
              </span>
            </button>
          )}

          {!isConnected ? (
            <>
              <button
                type="button"
                className="btn-primary"
                onClick={connectBleTrainer}
                disabled={!bleSupported}
                title={
                  bleSupported
                    ? 'Pair JetBlack Victory over Web Bluetooth (FTMS / CPS)'
                    : 'Web Bluetooth requires Chrome, Edge, or Opera'
                }
              >
                <Bluetooth size={14} />
                <span>Connect Victory</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={startSimulator}
              >
                <Radio size={14} />
                <span>Simulate</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn-danger"
              onClick={disconnect}
            >
              <BluetoothOff size={14} />
              <span>Disconnect</span>
            </button>
          )}

          <label className="theme-picker" title="Switch color theme">
            <Palette size={13} className="control-icon" />
            <select
              className="export-format-select"
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeId)}
              aria-label="Color theme"
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="btn-ghost btn-icon"
            onClick={() => helpDialogRef.current?.showModal()}
            aria-label="Open help and controller guide"
            title="How everything works & Zwift controller shortcuts"
          >
            <HelpCircle size={15} />
          </button>
        </div>
      </header>

      {cockpitToast && (
        <div className="cockpit-toast" role="status" aria-live="polite">
          <Gamepad2 size={14} />
          <span>{cockpitToast}</span>
        </div>
      )}

      {status.error && (
        <div className="error-banner" role="alert">
          <strong>Connection error:</strong> {status.error}
        </div>
      )}

      {/* Main Grafana Dashboard Grid */}
      <main className="dashboard">
        {/* Top Controls Row: Workout Presets + Compact Gear Control */}
        <div className="top-controls-row">
          <section className="grafana-panel workout-panel">
          <div className="workout-top">
            <div className="workout-controls">
              <span className="shifter-label">WORKOUT</span>
              <select
                className="workout-select"
                value={displayWorkout.id}
                onChange={(e) => setSelectedWorkoutId(e.target.value)}
                disabled={!!activeWorkout}
                aria-label="Select workout preset"
              >
                <optgroup label="IMLP 5-Hr Goal Workouts">
                  {WORKOUT_PRESETS.filter((w) => w.category === 'imlp').map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.totalMinutes}m • {w.difficulty} • {w.tempo})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="General Workouts">
                  {WORKOUT_PRESETS.filter((w) => w.category === 'general').map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.totalMinutes}m • {w.difficulty} • {w.tempo})
                    </option>
                  ))}
                </optgroup>
              </select>

              <label className="ftp-field">
                <span>FTP</span>
                <input
                  type="number"
                  min={80}
                  max={500}
                  step={5}
                  value={ftp}
                  onChange={(e) => setFtp(Math.max(80, Math.min(500, Number(e.target.value) || 200)))}
                />
                <span>W</span>
              </label>

              <label className="ftp-field">
                <span>WT</span>
                <input
                  type="number"
                  min={70}
                  max={400}
                  step={1}
                  value={weightLbs}
                  onChange={(e) =>
                    setWeightLbs(Math.max(70, Math.min(400, Number(e.target.value) || 165)))
                  }
                />
                <span>lbs</span>
              </label>

              {!activeWorkout ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => startWorkout(displayWorkout.id)}
                  disabled={!isConnected}
                  title={isConnected ? 'Start ERG workout & record session' : 'Connect trainer or start Simulator first'}
                >
                  <Play size={13} />
                  <span>Start Workout</span>
                </button>
              ) : activeWorkout.isFtpTest ? (
                <button
                  type="button"
                  className="btn-record"
                  onClick={finishFtpTest}
                  title="Stop ramp at exhaustion and calculate your estimated FTP"
                >
                  <span>Finish &amp; Calc FTP</span>
                </button>
              ) : (
                <button type="button" className="btn-danger" onClick={stopWorkout}>
                  <span>Stop Workout</span>
                </button>
              )}
            </div>

            {activeWorkout && workoutInfo ? (
              <div className="workout-live">
                <span className="workout-interval-name">{workoutInfo.interval.name}</span>
                <span className="workout-target">
                  Target:{' '}
                  <strong>{Math.max(30, workoutInfo.targetWatts + ergBiasWatts)} W</strong>
                  {ergBiasWatts !== 0 && (
                    <span className="erg-bias-tag">
                      ({ergBiasWatts > 0 ? `+${ergBiasWatts}` : ergBiasWatts}W)
                    </span>
                  )}
                </span>
                <div className="erg-nudge-group">
                  <button
                    type="button"
                    className="btn-ghost btn-mini"
                    onClick={() => nudgeErgBias(-5)}
                    title="Nudge ERG -5 W (Zwift D-Pad Down)"
                  >
                    -5W
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-mini"
                    onClick={() => nudgeErgBias(5)}
                    title="Nudge ERG +5 W (Zwift D-Pad Up)"
                  >
                    +5W
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-mini"
                    onClick={() => extendWorkoutInterval(60)}
                    title="Extend current interval +60s (Zwift D-Pad Left)"
                  >
                    +1m
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-mini"
                    onClick={skipWorkoutInterval}
                    title="Skip to next interval (Zwift D-Pad Right)"
                  >
                    <SkipForward size={11} />
                  </button>
                </div>
                <span className="workout-timer mono">
                  {formatDuration(workoutInfo.intervalRemainingSec)} left
                </span>
                {activeWorkout.isFtpTest && analytics.peaks.best1m !== null && (
                  <span className="workout-target">
                    Est. FTP: <strong>{Math.round(analytics.peaks.best1m * 0.75)} W</strong>
                  </span>
                )}
              </div>
            ) : (
              displayWorkout.coachNote && (
                <span className="workout-coach-note">{displayWorkout.coachNote}</span>
              )
            )}
          </div>

          <div className="workout-profile" aria-label="Workout interval profile">
            {displayWorkout.intervals.map((it, idx) => {
              const widthPct = (it.durationSec / displayTotalSec) * 100;
              const heightPct = Math.min(100, Math.max(22, (it.ftpPercent / 1.25) * 100));
              const isCurrent = activeWorkout && workoutInfo?.index === idx;
              const blockWatts = it.fixedWatts ?? Math.round(it.ftpPercent * ftp);
              return (
                <div
                  key={`${it.name}-${idx}`}
                  className={`workout-block ${isCurrent ? 'current' : ''}`}
                  style={{
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    backgroundColor: zoneColor(it.ftpPercent),
                  }}
                  title={`${it.name}: ${blockWatts}W (${Math.round(it.durationSec / 60)}m)`}
                />
              );
            })}
            {activeWorkout && (
              <div
                className="workout-playhead"
                style={{
                  left: `${Math.min(100, (workoutElapsedSec / displayTotalSec) * 100)}%`,
                }}
              />
            )}
          </div>

          {ftpTestResult && (
            <div className="ftp-result-banner" role="status">
              <div className="ftp-result-info">
                <strong>FTP Test Complete:</strong>
                <span className="ftp-result-val mono">{ftpTestResult.estimatedFtp} W</span>
                <span className="mono">
                  ({(ftpTestResult.estimatedFtp / weightKg).toFixed(2)} W/kg)
                </span>
                <span className="ftp-result-meta">
                  Peak 1m: {ftpTestResult.peak1mWatts} W •{' '}
                  {ftpTestResult.deltaWatts >= 0
                    ? `+${ftpTestResult.deltaWatts} W`
                    : `${ftpTestResult.deltaWatts} W`}{' '}
                  vs previous
                </span>
              </div>
              <div className="ftp-result-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={applyFtpTestResult}
                >
                  Apply {ftpTestResult.estimatedFtp} W as FTP
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={dismissFtpTestResult}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </section>

          {/* Compact Virtual Shifting Control */}
          <section className="grafana-panel shifter-panel">
            <div className="shifter-top">
              <span className="shifter-label">GEAR</span>
              <div className="shifter-readout">
                <span className="shifter-gear-num">{virtualGear}</span>
                <span className="shifter-gear-max">/ 24</span>
              </div>
              <div className="shifter-controls">
                <button
                  type="button"
                  className="btn-secondary btn-icon"
                  onClick={shiftDown}
                  disabled={virtualGear <= 1}
                  title="Shift Down"
                >
                  <ChevronDown size={14} />
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-icon"
                  onClick={shiftUp}
                  disabled={virtualGear >= 24}
                  title="Shift Up"
                >
                  <ChevronUp size={14} />
                </button>
              </div>
            </div>

            <div className="shifter-cassette" aria-label={`Virtual gear ${virtualGear} of 24`}>
              {Array.from({ length: 24 }, (_, i) => {
                const g = i + 1;
                return (
                  <div
                    key={g}
                    className={`cassette-bar ${g === virtualGear ? 'active' : g < virtualGear ? 'filled' : ''}`}
                    style={{ height: `${28 + (g / 24) * 72}%` }}
                  />
                );
              })}
            </div>
          </section>
        </div>

        {/* Row 1: KPI Stat Panels */}
        <section className="stat-grid">
          <div className={`grafana-panel stat-panel ${isOverPowerCap ? 'panel-alert' : ''}`}>
            <div className="panel-header">
              <div className="panel-title">
                <span className="panel-icon" style={{ color: '#ff9830' }}>
                  <Zap size={15} />
                </span>
                <span>Power (3s)</span>
              </div>
              {currentZone && (
                <span
                  className="zone-pill"
                  style={{
                    color: currentZone.color,
                    borderColor: `${currentZone.color}66`,
                    backgroundColor: `${currentZone.color}1a`,
                  }}
                >
                  {currentZone.id} {currentZone.label}
                </span>
              )}
            </div>
            <div className="stat-body">
              <div className="stat-value-row">
                <span className="stat-value" style={{ color: '#ff9830' }}>
                  {analytics.power3s !== null ? Math.round(analytics.power3s) : '--'}
                </span>
                <span className="stat-unit">W</span>
              </div>
              <div className="stat-footer">
                <div className="stat-meta">
                  <span className="stat-meta-label">RAW</span>
                  <span className="stat-meta-val">
                    {stats.power.current !== null ? Math.round(stats.power.current) : '--'}
                  </span>
                </div>
                <div className="stat-meta">
                  <span className="stat-meta-label">W/KG</span>
                  <span className="stat-meta-val">
                    {analytics.wkg !== null ? analytics.wkg.toFixed(2) : '--'}
                  </span>
                </div>
                <div className="stat-meta">
                  <span className="stat-meta-label">MAX</span>
                  <span className="stat-meta-val">
                    {stats.power.max !== null ? Math.round(stats.power.max) : '--'}
                  </span>
                </div>
              </div>
            </div>
            <div className="stat-accent-bar" style={{ backgroundColor: '#ff9830' }} />
          </div>
          <StatPanel
            title="Cadence"
            unit="RPM"
            color="#5794f2"
            stats={stats.cadence}
            decimals={0}
            icon={<RotateCw size={15} />}
          />
          <div className="grafana-panel stat-panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="panel-icon" style={{ color: '#73bf69' }}>
                  <Gauge size={15} />
                </span>
                <span>Speed</span>
              </div>
            </div>
            <div className="stat-body">
              <div className="stat-value-row">
                <span className="stat-value" style={{ color: '#73bf69' }}>
                  {speedMph !== null ? speedMph.toFixed(1) : '--'}
                </span>
                <span className="stat-unit">mph</span>
              </div>
              <div className="stat-footer">
                <div className="stat-meta">
                  <span className="stat-meta-label">KM/H</span>
                  <span className="stat-meta-val">
                    {speedKmh !== null ? speedKmh.toFixed(1) : '--'}
                  </span>
                </div>
                <div className="stat-meta">
                  <span className="stat-meta-label">MAX</span>
                  <span className="stat-meta-val">
                    {stats.speed.max !== null ? (stats.speed.max * 0.621371).toFixed(1) : '--'}
                  </span>
                </div>
              </div>
            </div>
            <div className="stat-accent-bar" style={{ backgroundColor: '#73bf69' }} />
          </div>
          <StatPanel
            title="Heart Rate"
            unit="BPM"
            color="#f2495c"
            stats={stats.heartRate}
            decimals={0}
            icon={<Heart size={15} />}
          />
          <div className="grafana-panel stat-panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="panel-icon" style={{ color: '#299c46' }}>
                  <Route size={15} />
                </span>
                <span>Distance</span>
              </div>
            </div>
            <div className="stat-body">
              <div className="stat-value-row">
                <span className="stat-value" style={{ color: '#299c46' }}>
                  {distanceMiles.toFixed(2)}
                </span>
                <span className="stat-unit">mi</span>
              </div>
              <div className="stat-footer">
                <div className="stat-meta">
                  <span className="stat-meta-label">KM</span>
                  <span className="stat-meta-val">{distanceKm.toFixed(2)} km</span>
                </div>
              </div>
            </div>
            <div className="stat-accent-bar" style={{ backgroundColor: '#299c46' }} />
          </div>
          <div className="grafana-panel stat-panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="panel-icon" style={{ color: '#b877d9' }}>
                  <Mountain size={15} />
                </span>
                <span>Elevation</span>
              </div>
            </div>
            <div className="stat-body">
              <div className="stat-value-row">
                <span className="stat-value" style={{ color: '#b877d9' }}>
                  {Math.round(elevationFeet)}
                </span>
                <span className="stat-unit">ft</span>
              </div>
              <div className="stat-footer">
                <div className="stat-meta">
                  <span className="stat-meta-label">M</span>
                  <span className="stat-meta-val">{Math.round(elevationMeters)} m</span>
                </div>
              </div>
            </div>
            <div className="stat-accent-bar" style={{ backgroundColor: '#b877d9' }} />
          </div>
        </section>

        {/* Collapsible IMLP Race Section right below live KPI metrics */}
        {showImlp && (
          <ImlpRaceTab
            courses={courses}
            selectedCourseId={selectedCourseId}
            onSelectCourse={setSelectedCourseId}
            onImportCourse={(course) => {
              setCourses((prev) => [...prev, course]);
              setSelectedCourseId(course.id);
            }}
            courseSimActive={courseSimActive}
            courseControlMode={courseControlMode}
            onChangeCourseControlMode={setCourseControlMode}
            courseErgWatts={
              courseErgWatts !== null ? Math.max(30, courseErgWatts + ergBiasWatts) : null
            }
            onStartCourseSim={() => {
              stopWorkout();
              startSession();
              setCourseSimActive(true);
            }}
            onStopCourseSim={() => {
              setCourseSimActive(false);
            }}
            isConnected={isConnected}
            distanceMiles={distanceMiles}
            speedMph={speedMph}
            ftp={ftp}
            weightKg={weightKg}
            analytics={analytics}
            targetRaceIf={targetRaceIf}
            onChangeTargetRaceIf={setTargetRaceIf}
            powerCapPct={powerCapPct}
            onChangePowerCapPct={setPowerCapPct}
            sessionElapsedSec={sessionElapsedSec}
            totalCarbsG={totalCarbsG}
            totalBottles={totalBottles}
            onLogCarbs={logCarbs}
            onLogBottle={logBottle}
            onResetFueling={resetFueling}
            onLoadPlannedWorkout={(workoutId) => {
              setCourseSimActive(false);
              setSelectedWorkoutId(workoutId);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onLoadPlannedCourse={(courseId, mode) => {
              stopWorkout();
              setSelectedCourseId(courseId);
              setCourseControlMode(mode);
            }}
          />
        )}

        {/* Row 2: Training Load, Time-in-Zone, Peak Power Curve */}
        <AnalyticsPanels analytics={analytics} weightKg={weightKg} />

        {/* Row 3: Combined Overview Time-Series Panel */}
        <section className="panel-full">
          <TimeSeriesPanel
            title="Overview"
            timestamps={timestamps}
            height={250}
            series={[
              {
                key: 'power',
                label: 'Power',
                unit: 'W',
                color: '#ff9830',
                fillAlpha: 0.16,
                decimals: 0,
                values: powerVals,
                stats: stats.power,
              },
              {
                key: 'hr',
                label: 'Heart Rate',
                unit: 'BPM',
                color: '#f2495c',
                fillAlpha: 0.06,
                decimals: 0,
                values: hrVals,
                stats: stats.heartRate,
              },
              {
                key: 'cadence',
                label: 'Cadence',
                unit: 'RPM',
                color: '#5794f2',
                fillAlpha: 0.05,
                decimals: 0,
                values: cadenceVals,
                stats: stats.cadence,
              },
            ]}
          />
        </section>

        {/* Row 3: 2x2 Dedicated Metric Panels */}
        <section className="chart-grid">
          <TimeSeriesPanel
            title="Power"
            timestamps={timestamps}
            thresholds={powerThresholds}
            yUnit="W"
            series={[
              {
                key: 'power-single',
                label: 'Power',
                unit: 'W',
                color: '#ff9830',
                fillAlpha: 0.22,
                decimals: 0,
                values: powerVals,
                stats: stats.power,
              },
            ]}
          />

          <TimeSeriesPanel
            title="Heart Rate"
            timestamps={timestamps}
            yUnit="bpm"
            series={[
              {
                key: 'hr-single',
                label: 'Heart Rate',
                unit: 'BPM',
                color: '#f2495c',
                fillAlpha: 0.2,
                decimals: 0,
                values: hrVals,
                stats: stats.heartRate,
              },
            ]}
          />

          <TimeSeriesPanel
            title="Cadence"
            timestamps={timestamps}
            yUnit="rpm"
            series={[
              {
                key: 'cadence-single',
                label: 'Cadence',
                unit: 'RPM',
                color: '#5794f2',
                fillAlpha: 0.2,
                decimals: 1,
                values: cadenceVals,
                stats: stats.cadence,
              },
            ]}
          />

          <TimeSeriesPanel
            title="Speed"
            timestamps={timestamps}
            yUnit="km/h"
            series={[
              {
                key: 'speed-single',
                label: 'Speed',
                unit: 'km/h',
                color: '#73bf69',
                fillAlpha: 0.2,
                decimals: 1,
                values: speedVals,
                stats: stats.speed,
              },
            ]}
          />
        </section>
      </main>
      <HelpDialog dialogRef={helpDialogRef} />
    </div>
  );
}

export default App;
