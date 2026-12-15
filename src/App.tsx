import { useEffect, useMemo } from 'react';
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
  Mountain,
  Pause,
  Play,
  Radio,
  RotateCw,
  Route,
  Trash2,
  Zap,
} from 'lucide-react';
import { AnalyticsPanels } from './components/AnalyticsPanels';
import { StatPanel } from './components/StatPanel';
import { TimeSeriesPanel } from './components/TimeSeriesPanel';
import { useTelemetryStream } from './hooks/useTelemetryStream';
import { WORKOUT_PRESETS, zoneColor } from './services/workouts';
import type { TimeWindowSeconds } from './types/telemetry';

const TIME_WINDOWS: { label: string; value: TimeWindowSeconds }[] = [
  { label: 'Last 1m', value: 60 },
  { label: 'Last 5m', value: 300 },
  { label: 'Last 15m', value: 900 },
  { label: 'Last 30m', value: 1800 },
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

          {status.hrDeviceName && status.mode === 'ble' && (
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

          {/* Session Recording */}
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
              onClick={completeSession}
              title="Complete workout and download CSV"
            >
              <span className="rec-dot" />
              <span className="mono">{formatDuration(sessionElapsedSec)}</span>
              <Download size={13} />
              <span>Complete</span>
            </button>
          )}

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
            <>
              {status.mode === 'ble' && !status.hrDeviceName && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={connectBleHeartRate}
                >
                  <Heart size={14} />
                  <span>+ HR Strap</span>
                </button>
              )}
              <button
                type="button"
                className="btn-danger"
                onClick={disconnect}
              >
                <BluetoothOff size={14} />
                <span>Disconnect</span>
              </button>
            </>
          )}
        </div>
      </header>

      {status.error && (
        <div className="error-banner" role="alert">
          <strong>Connection error:</strong> {status.error}
        </div>
      )}

      {/* Main Grafana Dashboard Grid */}
      <main className="dashboard">
        {/* Workout Presets Bar */}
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
                {WORKOUT_PRESETS.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.totalMinutes}m • {w.difficulty} • {w.tempo})
                  </option>
                ))}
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
              ) : (
                <button type="button" className="btn-danger" onClick={stopWorkout}>
                  <span>Stop Workout</span>
                </button>
              )}
            </div>

            {activeWorkout && workoutInfo && (
              <div className="workout-live">
                <span className="workout-interval-name">{workoutInfo.interval.name}</span>
                <span className="workout-target">
                  Target: <strong>{workoutInfo.targetWatts} W</strong>
                </span>
                <span className="workout-timer mono">
                  {formatDuration(workoutInfo.intervalRemainingSec)} left
                </span>
              </div>
            )}
          </div>

          <div className="workout-profile" aria-label="Workout interval profile">
            {displayWorkout.intervals.map((it, idx) => {
              const widthPct = (it.durationSec / displayTotalSec) * 100;
              const heightPct = Math.min(100, Math.max(22, (it.ftpPercent / 1.25) * 100));
              const isCurrent = activeWorkout && workoutInfo?.index === idx;
              return (
                <div
                  key={`${it.name}-${idx}`}
                  className={`workout-block ${isCurrent ? 'current' : ''}`}
                  style={{
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    backgroundColor: zoneColor(it.ftpPercent),
                  }}
                  title={`${it.name}: ${Math.round(it.ftpPercent * ftp)}W (${Math.round(it.durationSec / 60)}m)`}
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
        </section>

        {/* Virtual Shifting Bar */}
        <section className="grafana-panel shifter-panel">
          <div className="shifter-left">
            <span className="shifter-label">GEAR</span>
            <div className="shifter-readout">
              <span className="shifter-gear-num">{virtualGear}</span>
              <span className="shifter-gear-max">/ 24</span>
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

          <div className="shifter-controls">
            <button
              type="button"
              className="btn-secondary"
              onClick={shiftDown}
              disabled={virtualGear <= 1}
              title="Shift Down"
            >
              <ChevronDown size={15} />
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={shiftUp}
              disabled={virtualGear >= 24}
              title="Shift Up"
            >
              <ChevronUp size={15} />
            </button>
          </div>
        </section>

        {/* Row 1: KPI Stat Panels */}
        <section className="stat-grid">
          <div className="grafana-panel stat-panel">
            <div className="panel-header">
              <div className="panel-title">
                <span className="panel-icon" style={{ color: '#ff9830' }}>
                  <Zap size={15} />
                </span>
                <span>Power (3s)</span>
              </div>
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
    </div>
  );
}

export default App;
