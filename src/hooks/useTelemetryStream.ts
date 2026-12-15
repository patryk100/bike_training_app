import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BleTrainerManager } from '../services/bleTrainer';
import {
  createEmptyAnalytics,
  CyclingAnalyticsTracker,
  type TrainingLoadMetrics,
} from '../services/cyclingAnalytics';
import { downloadSessionCsv, type RecordedSample } from '../services/sessionExport';
import { TelemetrySimulator } from '../services/simulator';
import {
  getActiveInterval,
  WORKOUT_PRESETS,
  type WorkoutPreset,
} from '../services/workouts';
import { ZwiftClickManager } from '../services/zwiftClick';
import type {
  ConnectionMode,
  DeviceStatus,
  PartialTelemetry,
  SeriesStats,
  TelemetrySample,
  TimeWindowSeconds,
} from '../types/telemetry';

const MAX_BUFFER_SIZE = 3600; // 1 hour at 1 Hz

function computeStats(values: (number | null)[]): SeriesStats {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let count = 0;
  let current: number | null = null;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
      count++;
      current = v;
    }
  }

  if (count === 0) {
    return { current: null, min: null, max: null, avg: null };
  }

  return {
    current,
    min,
    max,
    avg: sum / count,
  };
}

export function useTelemetryStream() {
  const [samples, setSamples] = useState<TelemetrySample[]>([]);
  const [mode, setMode] = useState<ConnectionMode>('disconnected');
  const [trainerName, setTrainerName] = useState<string | null>(null);
  const [hrDeviceName, setHrDeviceName] = useState<string | null>(null);
  const [shifterNames, setShifterNames] = useState<string[]>([]);
  const [lastShifterPacket, setLastShifterPacket] = useState<string | null>(null);
  const [virtualGear, setVirtualGear] = useState<number>(12);
  const [distanceMeters, setDistanceMeters] = useState<number>(0);
  const [elevationMeters, setElevationMeters] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [timeWindow, setTimeWindow] = useState<TimeWindowSeconds>(300);
  const [isRecording, setIsRecording] = useState(false);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [ftp, setFtp] = useState(() => {
    const saved = localStorage.getItem('victory_ftp');
    const n = saved ? Number(saved) : 200;
    return Number.isFinite(n) && n >= 80 && n <= 500 ? n : 200;
  });
  const [weightLbs, setWeightLbs] = useState(() => {
    const saved = localStorage.getItem('victory_weight_lbs');
    const n = saved ? Number(saved) : 165;
    return Number.isFinite(n) && n >= 70 && n <= 400 ? n : 165;
  });
  const weightKg = weightLbs * 0.45359237;
  const [analytics, setAnalytics] = useState<TrainingLoadMetrics>(() =>
    createEmptyAnalytics()
  );
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string>(WORKOUT_PRESETS[1].id);
  const [activeWorkout, setActiveWorkout] = useState<WorkoutPreset | null>(null);
  const [workoutElapsedSec, setWorkoutElapsedSec] = useState(0);

  const bleRef = useRef<BleTrainerManager | null>(null);
  const simRef = useRef<TelemetrySimulator | null>(null);
  const clickManagersRef = useRef<ZwiftClickManager[]>([]);
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const virtualGearRef = useRef(virtualGear);
  virtualGearRef.current = virtualGear;
  const distanceMetersRef = useRef(distanceMeters);
  distanceMetersRef.current = distanceMeters;
  const elevationMetersRef = useRef(elevationMeters);
  elevationMetersRef.current = elevationMeters;
  const sessionStartMsRef = useRef<number | null>(null);
  const sessionSamplesRef = useRef<RecordedSample[]>([]);
  const workoutStartMsRef = useRef<number | null>(null);
  const lastErgWattsRef = useRef<number | null>(null);
  const analyticsRef = useRef<CyclingAnalyticsTracker | null>(null);
  if (!analyticsRef.current) analyticsRef.current = new CyclingAnalyticsTracker();
  const ftpRef = useRef(ftp);
  ftpRef.current = ftp;
  const weightKgRef = useRef(weightKg);
  weightKgRef.current = weightKg;

  useEffect(() => {
    localStorage.setItem('victory_ftp', String(ftp));
  }, [ftp]);

  useEffect(() => {
    localStorage.setItem('victory_weight_lbs', String(weightLbs));
  }, [weightLbs]);

  // Latest known values so partial BLE packets (e.g. separate HR strap) merge cleanly
  const latestRef = useRef<{
    power: number | null;
    cadence: number | null;
    speed: number | null;
    heartRate: number | null;
  }>({
    power: null,
    cadence: null,
    speed: null,
    heartRate: null,
  });

  // Track sample rate (Hz), distance integration, and session-wide maxes
  const packetTimestampsRef = useRef<number[]>([]);
  const lastSampleMsRef = useRef<number | null>(null);
  const lastFtmsDistanceRef = useRef<number | null>(null);
  const sessionMaxRef = useRef<{
    power: number | null;
    cadence: number | null;
    speed: number | null;
    heartRate: number | null;
  }>({
    power: null,
    cadence: null,
    speed: null,
    heartRate: null,
  });
  const [hz, setHz] = useState(0);

  if (!bleRef.current) bleRef.current = new BleTrainerManager();
  if (!simRef.current) simRef.current = new TelemetrySimulator();

  const applyGear = useCallback((nextGear: number) => {
    const clamped = Math.max(1, Math.min(24, nextGear));
    virtualGearRef.current = clamped;
    setVirtualGear(clamped);
    void bleRef.current?.setVirtualGear(clamped);
  }, []);

  const shiftUp = useCallback(() => {
    const next = Math.min(24, virtualGearRef.current + 1);
    if (next === virtualGearRef.current) return;
    virtualGearRef.current = next;
    setVirtualGear(next);
    void bleRef.current?.setVirtualGear(next);
  }, []);

  const shiftDown = useCallback(() => {
    const next = Math.max(1, virtualGearRef.current - 1);
    if (next === virtualGearRef.current) return;
    virtualGearRef.current = next;
    setVirtualGear(next);
    void bleRef.current?.setVirtualGear(next);
  }, []);

  const ingestTelemetry = useCallback((partial: PartialTelemetry) => {
    if (partial.power !== undefined) latestRef.current.power = partial.power;
    if (partial.cadence !== undefined) latestRef.current.cadence = partial.cadence;
    if (partial.speed !== undefined) latestRef.current.speed = partial.speed;
    if (partial.heartRate !== undefined) latestRef.current.heartRate = partial.heartRate;

    const nowMs = Date.now();
    packetTimestampsRef.current.push(nowMs);
    const cutoffMs = nowMs - 5000;
    while (packetTimestampsRef.current.length > 0 && packetTimestampsRef.current[0] < cutoffMs) {
      packetTimestampsRef.current.shift();
    }
    setHz(Math.round((packetTimestampsRef.current.length / 5) * 10) / 10);

    if (isPausedRef.current) return;

    // Update session-wide peak maxes (persist for entire session until Clear / Start Session)
    const updateMax = (key: 'power' | 'cadence' | 'speed' | 'heartRate', val: number | null) => {
      if (val !== null && Number.isFinite(val)) {
        const prev = sessionMaxRef.current[key];
        if (prev === null || val > prev) {
          sessionMaxRef.current[key] = val;
        }
      }
    };
    updateMax('power', latestRef.current.power);
    updateMax('cadence', latestRef.current.cadence);
    updateMax('speed', latestRef.current.speed);
    updateMax('heartRate', latestRef.current.heartRate);

    // Update distance:
    // 1. Use FTMS Total Distance delta if the trainer actually increments it (> 0)
    // 2. Otherwise integrate FTMS Instantaneous Speed (km/h) over dt
    // 3. Fallback: estimate virtual flat-road speed from Power (W) if speed is 0/missing while pedaling
    let nextDistanceMeters = distanceMetersRef.current;
    let addedMeters = 0;

    if (partial.distanceMeters !== undefined && partial.distanceMeters > 0) {
      if (lastFtmsDistanceRef.current !== null) {
        const delta = partial.distanceMeters - lastFtmsDistanceRef.current;
        if (delta > 0 && delta < 500) {
          addedMeters = delta;
        }
      }
      lastFtmsDistanceRef.current = partial.distanceMeters;
    }

    if (addedMeters === 0 && lastSampleMsRef.current !== null) {
      const dtSec = (nowMs - lastSampleMsRef.current) / 1000;
      if (dtSec > 0 && dtSec < 10) {
        const speedKmh = latestRef.current.speed;
        const powerW = latestRef.current.power;
        if (speedKmh !== null && speedKmh > 0.5) {
          addedMeters = (speedKmh / 3.6) * dtSec;
        } else if (powerW !== null && powerW > 15) {
          const estSpeedKmh = 12 + Math.cbrt(powerW) * 4.1;
          addedMeters = (estSpeedKmh / 3.6) * dtSec;
        }
      }
    }

    const dtSec =
      lastSampleMsRef.current !== null ? (nowMs - lastSampleMsRef.current) / 1000 : 1;

    if (addedMeters > 0) {
      nextDistanceMeters += addedMeters;
      distanceMetersRef.current = nextDistanceMeters;
      setDistanceMeters(nextDistanceMeters);

      // Compute elevation gain from positive simulated grade ((gear - 5) * 0.5%)
      const gradePercent = (virtualGearRef.current - 5) * 0.5;
      if (gradePercent > 0) {
        const addedElevation = addedMeters * (gradePercent / 100);
        elevationMetersRef.current += addedElevation;
        setElevationMeters(elevationMetersRef.current);
      }
    }
    lastSampleMsRef.current = nowMs;

    // Update cycling analytics (3s power, W/kg, NP/IF/TSS/kJ, Zones, Peak Curve)
    const nextAnalytics = analyticsRef.current!.ingest(
      latestRef.current.power,
      dtSec,
      ftpRef.current,
      weightKgRef.current
    );
    setAnalytics(nextAnalytics);

    if (isRecordingRef.current && sessionStartMsRef.current !== null) {
      const speedKmh = latestRef.current.speed;
      sessionSamplesRef.current.push({
        timestampIso: new Date(nowMs).toISOString(),
        elapsedSec: (nowMs - sessionStartMsRef.current) / 1000,
        power: latestRef.current.power,
        cadence: latestRef.current.cadence,
        speedKmh,
        speedMph: speedKmh !== null ? speedKmh * 0.621371 : null,
        heartRate: latestRef.current.heartRate,
        distanceKm: nextDistanceMeters / 1000,
        distanceMiles: nextDistanceMeters / 1609.344,
        elevationMeters: elevationMetersRef.current,
        elevationFeet: elevationMetersRef.current * 3.28084,
        gear: virtualGearRef.current,
      });
    }

    const sample: TelemetrySample = {
      timestamp: nowMs / 1000,
      power: latestRef.current.power,
      cadence: latestRef.current.cadence,
      speed: latestRef.current.speed,
      heartRate: latestRef.current.heartRate,
    };

    setSamples((prev) => {
      const next = prev.length >= MAX_BUFFER_SIZE ? prev.slice(prev.length - MAX_BUFFER_SIZE + 1) : prev;
      return [...next, sample];
    });
  }, []);

  const stopAll = useCallback(() => {
    simRef.current?.stop();
    bleRef.current?.disconnect();
    clickManagersRef.current.forEach((m) => m.disconnect());
    clickManagersRef.current = [];
    setMode('disconnected');
    setTrainerName(null);
    setHrDeviceName(null);
    setShifterNames([]);
    setLastShifterPacket(null);
    setHz(0);
    packetTimestampsRef.current = [];
  }, []);

  const startSimulator = useCallback(() => {
    stopAll();
    setError(null);
    setMode('simulator');
    setTrainerName('JetBlack Victory (Simulated)');
    setHrDeviceName('BLE HR Bridge (Simulated)');
    simRef.current?.start(ingestTelemetry);
  }, [ingestTelemetry, stopAll]);

  const connectBleTrainer = useCallback(async () => {
    try {
      setError(null);
      simRef.current?.stop();
      const name = await bleRef.current!.connectTrainer({
        onTelemetry: ingestTelemetry,
        onTrainerDisconnect: () => {
          setMode('disconnected');
          setTrainerName(null);
          setHz(0);
        },
        onHrDisconnect: () => {
          setHrDeviceName(null);
        },
      });
      setMode('ble');
      setTrainerName(name);
      // Apply initial virtual gear so trainer enters SIM mode cleanly
      void bleRef.current?.setVirtualGear(virtualGearRef.current);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes('User cancelled')) {
        setError(message);
      }
    }
  }, [ingestTelemetry]);

  const connectBleHeartRate = useCallback(async () => {
    try {
      setError(null);
      const name = await bleRef.current!.connectHeartRate({
        onTelemetry: ingestTelemetry,
        onTrainerDisconnect: () => {
          setMode('disconnected');
          setTrainerName(null);
        },
        onHrDisconnect: () => {
          setHrDeviceName(null);
        },
      });
      setHrDeviceName(name);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes('User cancelled')) {
        setError(message);
      }
    }
  }, [ingestTelemetry]);

  const connectZwiftClick = useCallback(async () => {
    try {
      setError(null);
      const manager = new ZwiftClickManager();
      const name = await manager.connect({
        onShiftUp: shiftUp,
        onShiftDown: shiftDown,
        onRawPacket: (hex) => setLastShifterPacket(hex),
        onDisconnect: () => {
          clickManagersRef.current = clickManagersRef.current.filter((m) => m !== manager);
          setShifterNames((prev) => {
            const idx = prev.indexOf(name);
            if (idx === -1) return prev;
            const copy = [...prev];
            copy.splice(idx, 1);
            return copy;
          });
        },
      });
      clickManagersRef.current.push(manager);
      setShifterNames((prev) => [...prev, name]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes('User cancelled')) {
        setError(message);
      }
    }
  }, [shiftDown, shiftUp]);

  const clearSamples = useCallback(() => {
    setSamples([]);
    setDistanceMeters(0);
    distanceMetersRef.current = 0;
    setElevationMeters(0);
    elevationMetersRef.current = 0;
    lastSampleMsRef.current = null;
    lastFtmsDistanceRef.current = null;
    sessionMaxRef.current = { power: null, cadence: null, speed: null, heartRate: null };
    analyticsRef.current?.reset();
    setAnalytics(createEmptyAnalytics());
  }, []);

  const startSession = useCallback(() => {
    setSamples([]);
    setDistanceMeters(0);
    distanceMetersRef.current = 0;
    setElevationMeters(0);
    elevationMetersRef.current = 0;
    lastSampleMsRef.current = null;
    lastFtmsDistanceRef.current = null;
    sessionMaxRef.current = { power: null, cadence: null, speed: null, heartRate: null };
    analyticsRef.current?.reset();
    setAnalytics(createEmptyAnalytics());
    sessionSamplesRef.current = [];
    sessionStartMsRef.current = Date.now();
    setSessionElapsedSec(0);
    setIsPaused(false);
    setIsRecording(true);
  }, []);

  const completeSession = useCallback(() => {
    setIsRecording(false);
    setActiveWorkout(null);
    workoutStartMsRef.current = null;
    lastErgWattsRef.current = null;
    simRef.current?.setErgTarget(null, null);
    const startedAt = sessionStartMsRef.current
      ? new Date(sessionStartMsRef.current)
      : new Date();
    if (sessionSamplesRef.current.length > 0) {
      downloadSessionCsv(sessionSamplesRef.current, startedAt);
    }
    sessionStartMsRef.current = null;
  }, []);

  const startWorkout = useCallback(
    (presetId?: string) => {
      const id = presetId ?? selectedWorkoutId;
      const preset = WORKOUT_PRESETS.find((w) => w.id === id);
      if (!preset) return;
      setSelectedWorkoutId(preset.id);
      setActiveWorkout(preset);
      setWorkoutElapsedSec(0);
      workoutStartMsRef.current = Date.now();
      lastErgWattsRef.current = null;
      startSession();
    },
    [selectedWorkoutId, startSession]
  );

  const stopWorkout = useCallback(() => {
    setActiveWorkout(null);
    workoutStartMsRef.current = null;
    lastErgWattsRef.current = null;
    simRef.current?.setErgTarget(null, null);
    void bleRef.current?.setVirtualGear(virtualGearRef.current);
  }, []);

  // Tick elapsed workout timer while recording
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      if (!isPausedRef.current && sessionStartMsRef.current !== null) {
        setSessionElapsedSec(Math.floor((Date.now() - sessionStartMsRef.current) / 1000));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Tick structured workout & push ERG target watts on interval transitions
  const workoutInfo = useMemo(() => {
    if (!activeWorkout) return null;
    return getActiveInterval(activeWorkout, workoutElapsedSec, ftp);
  }, [activeWorkout, workoutElapsedSec, ftp]);

  useEffect(() => {
    if (!activeWorkout) return;
    const id = window.setInterval(() => {
      if (!isPausedRef.current && workoutStartMsRef.current !== null) {
        setWorkoutElapsedSec(Math.floor((Date.now() - workoutStartMsRef.current) / 1000));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [activeWorkout]);

  useEffect(() => {
    if (!activeWorkout || !workoutInfo) return;
    if (workoutInfo.finished) {
      completeSession();
      return;
    }
    if (lastErgWattsRef.current !== workoutInfo.targetWatts) {
      lastErgWattsRef.current = workoutInfo.targetWatts;
      void bleRef.current?.setTargetPower(workoutInfo.targetWatts);
      simRef.current?.setErgTarget(
        workoutInfo.targetWatts,
        workoutInfo.interval.targetCadence ?? null
      );
    }
  }, [activeWorkout, workoutInfo, completeSession]);

  useEffect(() => {
    return () => {
      simRef.current?.stop();
      bleRef.current?.disconnect();
      clickManagersRef.current.forEach((m) => m.disconnect());
    };
  }, []);

  // Filter samples to the selected Grafana time window
  const windowedSamples = useMemo(() => {
    if (samples.length === 0) return [];
    const latestTs = samples[samples.length - 1].timestamp;
    const minTs = latestTs - timeWindow;
    let startIdx = 0;
    while (startIdx < samples.length && samples[startIdx].timestamp < minTs) {
      startIdx++;
    }
    return samples.slice(startIdx);
  }, [samples, timeWindow]);

  const stats = useMemo(() => {
    const p = computeStats(windowedSamples.map((s) => s.power));
    const c = computeStats(windowedSamples.map((s) => s.cadence));
    const sp = computeStats(windowedSamples.map((s) => s.speed));
    const hr = computeStats(windowedSamples.map((s) => s.heartRate));
    return {
      power: { ...p, max: sessionMaxRef.current.power ?? p.max },
      cadence: { ...c, max: sessionMaxRef.current.cadence ?? c.max },
      speed: { ...sp, max: sessionMaxRef.current.speed ?? sp.max },
      heartRate: { ...hr, max: sessionMaxRef.current.heartRate ?? hr.max },
    };
  }, [windowedSamples]);

  const status: DeviceStatus = {
    mode,
    trainerName,
    hrDeviceName,
    shifterNames,
    error,
    sampleCount: samples.length,
    hz,
  };

  return {
    samples: windowedSamples,
    stats,
    status,
    distanceKm: distanceMeters / 1000,
    distanceMiles: distanceMeters / 1609.344,
    elevationMeters,
    elevationFeet: elevationMeters * 3.28084,
    lastShifterPacket,
    virtualGear,
    shiftUp,
    shiftDown,
    setVirtualGear: applyGear,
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
    disconnect: stopAll,
    clearSamples,
    bleSupported: BleTrainerManager.isSupported(),
  };
}
