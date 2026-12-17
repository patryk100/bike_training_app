import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BleTrainerManager } from '../services/bleTrainer';
import {
  createEmptyAnalytics,
  CyclingAnalyticsTracker,
  type TrainingLoadMetrics,
} from '../services/cyclingAnalytics';
import {
  downloadSessionByFormat,
  type ExportFormat,
  type RecordedSample,
} from '../services/sessionExport';
import { TelemetrySimulator } from '../services/simulator';
import { stepVirtualSpeedKmh } from '../services/speedPhysics';
import {
  getActiveInterval,
  WORKOUT_PRESETS,
  type WorkoutPreset,
} from '../services/workouts';
import { ZwiftClickManager, type ZwiftCockpitButton } from '../services/zwiftClick';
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
  const [ergBiasWatts, setErgBiasWatts] = useState<number>(0);
  const [exportFormat, setExportFormat] = useState<ExportFormat>(() => {
    const saved = localStorage.getItem('victory_export_format');
    return saved === 'fit' || saved === 'tcx' || saved === 'csv' ? saved : 'fit';
  });
  const [cockpitToast, setCockpitToast] = useState<string | null>(null);
  const [totalCarbsG, setTotalCarbsG] = useState<number>(0);
  const [totalBottles, setTotalBottles] = useState<number>(0);
  const [ftpTestResult, setFtpTestResult] = useState<{
    estimatedFtp: number;
    peak1mWatts: number;
    deltaWatts: number;
  } | null>(null);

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
  const pausedAtMsRef = useRef<number | null>(null);
  const lastErgWattsRef = useRef<number | null>(null);
  const controlContextRef = useRef<'free' | 'workout-erg' | 'course-sim' | 'course-erg'>('free');
  const courseGradeRef = useRef<number>(0);
  const analyticsRef = useRef<CyclingAnalyticsTracker | null>(null);
  if (!analyticsRef.current) analyticsRef.current = new CyclingAnalyticsTracker();
  const ftpRef = useRef(ftp);
  ftpRef.current = ftp;
  const weightKgRef = useRef(weightKg);
  weightKgRef.current = weightKg;
  const ergBiasWattsRef = useRef(ergBiasWatts);
  ergBiasWattsRef.current = ergBiasWatts;
  const exportFormatRef = useRef(exportFormat);
  exportFormatRef.current = exportFormat;
  const activeWorkoutRef = useRef(activeWorkout);
  activeWorkoutRef.current = activeWorkout;
  const workoutElapsedSecRef = useRef(workoutElapsedSec);
  workoutElapsedSecRef.current = workoutElapsedSec;
  const courseErgBaseWattsRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const realHrConnectedRef = useRef(false);
  const modeRef = useRef<ConnectionMode>(mode);
  modeRef.current = mode;

  const showToast = useCallback((msg: string) => {
    setCockpitToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setCockpitToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    localStorage.setItem('victory_export_format', exportFormat);
  }, [exportFormat]);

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

  // Track sample rate (Hz), virtual speed inertia, distance integration, and session-wide maxes
  const packetTimestampsRef = useRef<number[]>([]);
  const lastSampleMsRef = useRef<number | null>(null);
  const virtualSpeedKmhRef = useRef<number>(0);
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

  const setPaused = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setIsPaused((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (resolved === prev) return prev;
      const now = Date.now();
      if (resolved) {
        pausedAtMsRef.current = now;
        lastSampleMsRef.current = null;
        analyticsRef.current?.notifyPaused();
      } else if (pausedAtMsRef.current !== null) {
        const pausedDuration = now - pausedAtMsRef.current;
        if (sessionStartMsRef.current !== null) {
          sessionStartMsRef.current += pausedDuration;
        }
        if (workoutStartMsRef.current !== null) {
          workoutStartMsRef.current += pausedDuration;
        }
        pausedAtMsRef.current = null;
        lastSampleMsRef.current = null;
      }
      isPausedRef.current = resolved;
      return resolved;
    });
  }, []);

  const syncTrainerForGear = useCallback((gear: number) => {
    simRef.current?.setVirtualGear(gear);
    const ctx = controlContextRef.current;
    if (ctx === 'free') {
      simRef.current?.setSimGrade((gear - 5) * 0.5);
      void bleRef.current?.setVirtualGear(gear);
    } else if (ctx === 'course-sim') {
      // Act as a 24-speed drivetrain ratio offset around neutral Gear 12 without exiting SIM mode
      const feltGrade = courseGradeRef.current + (gear - 12) * 0.35;
      simRef.current?.setSimGrade(feltGrade);
      void bleRef.current?.setSimulationGrade(feltGrade);
    }
    // In 'workout-erg' or 'course-erg', do not send 0x04/0x11 so ERG target power isn't cancelled
  }, []);

  const applyGear = useCallback(
    (nextGear: number) => {
      const clamped = Math.max(1, Math.min(24, nextGear));
      virtualGearRef.current = clamped;
      setVirtualGear(clamped);
      syncTrainerForGear(clamped);
    },
    [syncTrainerForGear]
  );

  const shiftUp = useCallback(() => {
    const next = Math.min(24, virtualGearRef.current + 1);
    if (next === virtualGearRef.current) return;
    virtualGearRef.current = next;
    setVirtualGear(next);
    syncTrainerForGear(next);
  }, [syncTrainerForGear]);

  const shiftDown = useCallback(() => {
    const next = Math.max(1, virtualGearRef.current - 1);
    if (next === virtualGearRef.current) return;
    virtualGearRef.current = next;
    setVirtualGear(next);
    syncTrainerForGear(next);
  }, [syncTrainerForGear]);

  const ingestTelemetry = useCallback((partial: PartialTelemetry) => {
    if (partial.heartRate !== undefined) {
      // Don't let simulator fake HR overwrite a real paired Garmin watch / HR strap
      if (partial.source !== 'sim' || !realHrConnectedRef.current) {
        latestRef.current.heartRate = partial.heartRate;
        const prevHr = sessionMaxRef.current.heartRate;
        if (prevHr === null || partial.heartRate > prevHr) {
          sessionMaxRef.current.heartRate = partial.heartRate;
        }
      }
    }

    // Standalone HR strap / Garmin watch packets:
    // When trainer/sim is running, only update latest/max HR so 1Hz power analytics aren't double-counted;
    // when trainer is disconnected, emit an HR sample so you can verify your watch live off the bike!
    if (partial.source === 'hr') {
      if (modeRef.current === 'disconnected' && !isPausedRef.current) {
        const nowHr = Date.now() / 1000;
        setSamples((prev) => {
          const trimmed =
            prev.length >= MAX_BUFFER_SIZE ? prev.slice(prev.length - MAX_BUFFER_SIZE + 1) : prev;
          return [
            ...trimmed,
            {
              timestamp: nowHr,
              power: null,
              cadence: null,
              speed: null,
              heartRate: latestRef.current.heartRate,
            },
          ];
        });
      }
      return;
    }

    if (partial.power !== undefined) latestRef.current.power = partial.power;
    if (partial.cadence !== undefined) latestRef.current.cadence = partial.cadence;

    const nowMs = Date.now();
    packetTimestampsRef.current.push(nowMs);
    const cutoffMs = nowMs - 5000;
    while (packetTimestampsRef.current.length > 0 && packetTimestampsRef.current[0] < cutoffMs) {
      packetTimestampsRef.current.shift();
    }
    setHz(Math.round((packetTimestampsRef.current.length / 5) * 10) / 10);

    if (isPausedRef.current) return;

    const dtSec =
      lastSampleMsRef.current !== null ? (nowMs - lastSampleMsRef.current) / 1000 : 1;

    // Determine road grade (%) for speed physics vs climbing elevation:
    // - Course Sim (IMLP / Ottawa / GPX): actual course road grade %
    // - Free-Ride / Structured ERG Workout: flat road (0%) for speed so Virtual Gear 1..24
    //   behaves like shifting gears on flat pavement (30W @ 90 RPM in Gear 1 = ~9 mph, not 18 mph!)
    const ctx = controlContextRef.current;
    const speedGradePct =
      ctx === 'course-sim' || ctx === 'course-erg' ? courseGradeRef.current : 0;
    const elevationGradePct =
      ctx === 'course-sim' || ctx === 'course-erg'
        ? courseGradeRef.current
        : ctx === 'workout-erg'
          ? 0
          : Math.max(0, (virtualGearRef.current - 12) * 0.5);

    // Always compute physics-based virtual ground speed from Power + Weight + Road Grade
    // rather than raw FTMS flywheel speed (which spins at ~18 mph at 30W when brake is 0% in Gear 1)
    const computedSpeedKmh = stepVirtualSpeedKmh(
      virtualSpeedKmhRef.current,
      latestRef.current.power,
      speedGradePct,
      weightKgRef.current,
      dtSec
    );
    virtualSpeedKmhRef.current = computedSpeedKmh;
    latestRef.current.speed = computedSpeedKmh;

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

    // Integrate distance directly from physics-based ground speed
    let nextDistanceMeters = distanceMetersRef.current;
    let addedMeters = 0;
    if (lastSampleMsRef.current !== null && dtSec > 0 && dtSec < 10 && computedSpeedKmh > 0.3) {
      addedMeters = (computedSpeedKmh / 3.6) * dtSec;
    }

    if (addedMeters > 0) {
      nextDistanceMeters += addedMeters;
      distanceMetersRef.current = nextDistanceMeters;
      setDistanceMeters(nextDistanceMeters);

      // Accumulate positive elevation gain from active road/climbing grade
      if (elevationGradePct > 0) {
        const addedElevation = addedMeters * (elevationGradePct / 100);
        elevationMetersRef.current += addedElevation;
        setElevationMeters(elevationMetersRef.current);
      }
    }
    lastSampleMsRef.current = nowMs;

    // Update cycling analytics (wall-clock 1Hz bucketed)
    const nextAnalytics = analyticsRef.current!.ingest(
      latestRef.current.power,
      dtSec,
      ftpRef.current,
      weightKgRef.current,
      nowMs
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
    realHrConnectedRef.current = false;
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
    if (!realHrConnectedRef.current) {
      setHrDeviceName('BLE HR Bridge (Simulated)');
    }
    simRef.current?.setVirtualGear(virtualGearRef.current);
    simRef.current?.setSimGrade((virtualGearRef.current - 5) * 0.5);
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
          realHrConnectedRef.current = false;
          setHrDeviceName(null);
        },
      });
      realHrConnectedRef.current = true;
      setHrDeviceName(name);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes('User cancelled')) {
        setError(message);
      }
    }
  }, [ingestTelemetry]);

  const logCarbs = useCallback(
    (grams = 25) => {
      setTotalCarbsG((prev) => {
        const next = prev + grams;
        showToast(`+${grams}g Carbs logged (${next}g total)`);
        return next;
      });
    },
    [showToast]
  );

  const logBottle = useCallback(() => {
    setTotalBottles((prev) => {
      const next = prev + 1;
      showToast(`+1 Bottle logged (${next} total)`);
      return next;
    });
  }, [showToast]);

  const resetFueling = useCallback(() => {
    setTotalCarbsG(0);
    setTotalBottles(0);
  }, []);

  const nudgeErgBias = useCallback(
    (deltaWatts: number) => {
      const nextBias = Math.max(-100, Math.min(150, ergBiasWattsRef.current + deltaWatts));
      ergBiasWattsRef.current = nextBias;
      setErgBiasWatts(nextBias);

      const ctx = controlContextRef.current;
      let baseW: number | null = null;
      if (ctx === 'workout-erg' && activeWorkoutRef.current) {
        baseW = getActiveInterval(
          activeWorkoutRef.current,
          workoutElapsedSecRef.current,
          ftpRef.current
        ).targetWatts;
      } else if (ctx === 'course-erg') {
        baseW = courseErgBaseWattsRef.current;
      }

      if (baseW !== null) {
        const effectiveW = Math.max(30, baseW + nextBias);
        lastErgWattsRef.current = effectiveW;
        void bleRef.current?.setTargetPower(effectiveW);
        simRef.current?.setErgTarget(effectiveW, null);
        const sign = nextBias >= 0 ? `+${nextBias}` : `${nextBias}`;
        showToast(`ERG Bias ${sign} W → ${effectiveW} W`);
      } else {
        const sign = nextBias >= 0 ? `+${nextBias}` : `${nextBias}`;
        showToast(`ERG Bias ${sign} W`);
      }
    },
    [showToast]
  );

  const skipWorkoutInterval = useCallback(() => {
    const wk = activeWorkoutRef.current;
    if (!wk || workoutStartMsRef.current === null) return;
    const info = getActiveInterval(wk, workoutElapsedSecRef.current, ftpRef.current);
    if (info.finished) return;
    const skipMs = Math.max(1, info.intervalRemainingSec) * 1000;
    workoutStartMsRef.current -= skipMs;
    const nextElapsed = Math.floor((Date.now() - workoutStartMsRef.current) / 1000);
    workoutElapsedSecRef.current = nextElapsed;
    setWorkoutElapsedSec(nextElapsed);
    const nextInfo = getActiveInterval(wk, nextElapsed, ftpRef.current);
    showToast(
      nextInfo.finished
        ? 'Final interval skipped'
        : `Skipped → ${nextInfo.interval.name} (${nextInfo.targetWatts + ergBiasWattsRef.current} W)`
    );
  }, [showToast]);

  const extendWorkoutInterval = useCallback(
    (extraSec = 60) => {
      const wk = activeWorkoutRef.current;
      if (!wk) return;
      const info = getActiveInterval(wk, workoutElapsedSecRef.current, ftpRef.current);
      if (info.finished) return;
      const updatedIntervals = wk.intervals.map((it, idx) =>
        idx === info.index ? { ...it, durationSec: it.durationSec + extraSec } : it
      );
      const updatedWorkout: WorkoutPreset = { ...wk, intervals: updatedIntervals };
      activeWorkoutRef.current = updatedWorkout;
      setActiveWorkout(updatedWorkout);
      showToast(`Extended ${info.interval.name} +${extraSec}s`);
    },
    [showToast]
  );

  const handleCockpitButton = useCallback(
    (btn: ZwiftCockpitButton) => {
      const ctx = controlContextRef.current;
      const inErg = ctx === 'workout-erg' || ctx === 'course-erg';

      // Right face buttons always control fueling & pause in any mode
      if (btn === 'btn_a') {
        logCarbs(25);
        return;
      }
      if (btn === 'btn_b') {
        logBottle();
        return;
      }
      if (btn === 'btn_z' || btn === 'btn_y') {
        setPaused((p) => {
          showToast(!p ? 'Stream Paused' : 'Stream Resumed');
          return !p;
        });
        return;
      }

      // Left D-Pad: context-aware between ERG mode and SIM / Free-Ride
      if (inErg) {
        if (btn === 'dpad_up') {
          nudgeErgBias(5);
        } else if (btn === 'dpad_down') {
          nudgeErgBias(-5);
        } else if (btn === 'dpad_right') {
          if (ctx === 'workout-erg') skipWorkoutInterval();
          else logCarbs(25);
        } else if (btn === 'dpad_left') {
          if (ctx === 'workout-erg') extendWorkoutInterval(60);
          else logBottle();
        }
      } else {
        if (btn === 'dpad_up') {
          logCarbs(25);
        } else if (btn === 'dpad_down') {
          logBottle();
        } else if (btn === 'dpad_left' || btn === 'dpad_right') {
          setPaused((p) => {
            showToast(!p ? 'Stream Paused' : 'Stream Resumed');
            return !p;
          });
        }
      }
    },
    [extendWorkoutInterval, logBottle, logCarbs, nudgeErgBias, setPaused, showToast, skipWorkoutInterval]
  );

  const connectZwiftClick = useCallback(async () => {
    try {
      setError(null);
      const manager = new ZwiftClickManager();
      const name = await manager.connect({
        onShiftUp: shiftUp,
        onShiftDown: shiftDown,
        onCockpitButton: handleCockpitButton,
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
  }, [handleCockpitButton, shiftDown, shiftUp]);

  const clearSamples = useCallback(() => {
    setSamples([]);
    setDistanceMeters(0);
    distanceMetersRef.current = 0;
    setElevationMeters(0);
    elevationMetersRef.current = 0;
    virtualSpeedKmhRef.current = 0;
    lastSampleMsRef.current = null;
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
    virtualSpeedKmhRef.current = 0;
    lastSampleMsRef.current = null;
    sessionMaxRef.current = { power: null, cadence: null, speed: null, heartRate: null };
    analyticsRef.current?.reset();
    setAnalytics(createEmptyAnalytics());
    sessionSamplesRef.current = [];
    sessionStartMsRef.current = Date.now();
    pausedAtMsRef.current = null;
    setSessionElapsedSec(0);
    setIsPaused(false);
    isPausedRef.current = false;
    setIsRecording(true);
  }, []);

  const completeSession = useCallback(() => {
    setIsRecording(false);
    setActiveWorkout(null);
    workoutStartMsRef.current = null;
    pausedAtMsRef.current = null;
    lastErgWattsRef.current = null;
    controlContextRef.current = 'free';
    courseGradeRef.current = 0;
    simRef.current?.setErgTarget(null, null);
    simRef.current?.setSimGrade((virtualGearRef.current - 5) * 0.5);
    void bleRef.current?.setVirtualGear(virtualGearRef.current);
    const startedAt = sessionStartMsRef.current
      ? new Date(sessionStartMsRef.current)
      : new Date();
    if (sessionSamplesRef.current.length > 0) {
      downloadSessionByFormat(exportFormatRef.current, sessionSamplesRef.current, startedAt);
    }
    sessionStartMsRef.current = null;
  }, []);

  const startWorkout = useCallback(
    (presetId?: string) => {
      const id = presetId ?? selectedWorkoutId;
      const preset = WORKOUT_PRESETS.find((w) => w.id === id);
      if (!preset) return;
      controlContextRef.current = 'workout-erg';
      courseGradeRef.current = 0;
      ergBiasWattsRef.current = 0;
      setErgBiasWatts(0);
      setFtpTestResult(null);
      simRef.current?.setSimGrade(0);
      setSelectedWorkoutId(preset.id);
      setActiveWorkout(preset);
      setWorkoutElapsedSec(0);
      workoutStartMsRef.current = Date.now();
      lastErgWattsRef.current = null;
      startSession();
    },
    [selectedWorkoutId, startSession]
  );

  const finishFtpTest = useCallback(() => {
    const peak1m =
      analytics.peaks.best1m ??
      analytics.peaks.best5s ??
      (analytics.power3s !== null ? Math.round(analytics.power3s) : 0);
    const estimatedFtp = Math.max(80, Math.min(500, Math.round(peak1m * 0.75)));
    setFtpTestResult({
      estimatedFtp,
      peak1mWatts: Math.round(peak1m),
      deltaWatts: estimatedFtp - ftpRef.current,
    });
    // Drop into easy spin & stop the ramp
    setActiveWorkout(null);
    workoutStartMsRef.current = null;
    lastErgWattsRef.current = null;
    controlContextRef.current = 'free';
    simRef.current?.setErgTarget(null, null);
    void bleRef.current?.setVirtualGear(4);
    showToast(`FTP Test Complete: Estimated FTP ${estimatedFtp} W`);
  }, [analytics.peaks.best1m, analytics.peaks.best5s, analytics.power3s, showToast]);

  const applyFtpTestResult = useCallback(() => {
    if (!ftpTestResult) return;
    setFtp(ftpTestResult.estimatedFtp);
    showToast(`FTP updated to ${ftpTestResult.estimatedFtp} W`);
    setFtpTestResult(null);
  }, [ftpTestResult, showToast]);

  const dismissFtpTestResult = useCallback(() => {
    setFtpTestResult(null);
  }, []);

  const stopWorkout = useCallback(() => {
    setActiveWorkout(null);
    workoutStartMsRef.current = null;
    lastErgWattsRef.current = null;
    ergBiasWattsRef.current = 0;
    setErgBiasWatts(0);
    if (controlContextRef.current === 'workout-erg') {
      controlContextRef.current = 'free';
      simRef.current?.setSimGrade((virtualGearRef.current - 5) * 0.5);
      void bleRef.current?.setVirtualGear(virtualGearRef.current);
    }
    simRef.current?.setErgTarget(null, null);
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
    const biasedWatts = Math.max(30, workoutInfo.targetWatts + ergBiasWatts);
    if (lastErgWattsRef.current !== biasedWatts) {
      lastErgWattsRef.current = biasedWatts;
      void bleRef.current?.setTargetPower(biasedWatts);
      simRef.current?.setErgTarget(
        biasedWatts,
        workoutInfo.interval.targetCadence ?? null
      );
    }
  }, [activeWorkout, workoutInfo, ergBiasWatts, completeSession]);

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

  const setCourseControlState = useCallback(
    (
      active: boolean,
      courseMode: 'sim' | 'erg',
      courseGradePct: number,
      ergWatts: number | null
    ) => {
      if (!active) {
        courseGradeRef.current = 0;
        if (controlContextRef.current === 'course-sim' || controlContextRef.current === 'course-erg') {
          controlContextRef.current = 'free';
          simRef.current?.setErgTarget(null, null);
          simRef.current?.setSimGrade((virtualGearRef.current - 5) * 0.5);
          void bleRef.current?.setVirtualGear(virtualGearRef.current);
        }
        return;
      }

      courseGradeRef.current = courseGradePct;
      if (courseMode === 'erg' && ergWatts !== null) {
        controlContextRef.current = 'course-erg';
        courseErgBaseWattsRef.current = ergWatts;
        const biasedCourseWatts = Math.max(30, ergWatts + ergBiasWattsRef.current);
        simRef.current?.setSimGrade(courseGradePct);
        simRef.current?.setErgTarget(biasedCourseWatts, null);
        void bleRef.current?.setTargetPower(biasedCourseWatts);
      } else {
        controlContextRef.current = 'course-sim';
        courseErgBaseWattsRef.current = null;
        simRef.current?.setErgTarget(null, null);
        const feltGrade = courseGradePct + (virtualGearRef.current - 12) * 0.35;
        simRef.current?.setSimGrade(feltGrade);
        void bleRef.current?.setSimulationGrade(feltGrade);
      }
    },
    []
  );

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
    setCourseControlState,
    isPaused,
    setIsPaused: setPaused,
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
    disconnect: stopAll,
    clearSamples,
    bleSupported: BleTrainerManager.isSupported(),
  };
}
