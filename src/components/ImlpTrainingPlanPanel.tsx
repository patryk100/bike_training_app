import { useEffect, useMemo, useState } from 'react';
import { Award, Calendar, CheckCircle2, Circle, Mountain, Target, Zap } from 'lucide-react';
import {
  calculateImlp5HrBenchmarks,
  getRaceCountdownInfo,
  IMLP_32_WEEK_PLAN,
  TOTAL_PLAN_WEEKS,
  type PlannedSession,
} from '../services/imlpPlan';

interface ImlpTrainingPlanPanelProps {
  ftp: number;
  weightKg: number;
  targetRaceIf: number;
  onLoadWorkout: (workoutId: string) => void;
  onLoadCourse: (courseId: string, mode: 'sim' | 'erg') => void;
}

function fmtHoursSplit(hours: number): string {
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

const STORAGE_RACE_DATE_KEY = 'victory_imlp_race_date';
const STORAGE_WEEK_KEY = 'victory_imlp_plan_week_32';
const STORAGE_DONE_KEY = 'victory_imlp_done_sessions_32';
// Ironman Lake Placid is held late July (defaulting to Sunday, July 25, 2027)
const DEFAULT_IMLP_DATE = '2027-07-25';

export function ImlpTrainingPlanPanel({
  ftp,
  weightKg,
  targetRaceIf,
  onLoadWorkout,
  onLoadCourse,
}: ImlpTrainingPlanPanelProps) {
  const [raceDate, setRaceDate] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_RACE_DATE_KEY);
    return saved && /^\d{4}-\d{2}-\d{2}$/.test(saved) ? saved : DEFAULT_IMLP_DATE;
  });

  const countdown = useMemo(() => getRaceCountdownInfo(raceDate), [raceDate]);

  const [selectedWeek, setSelectedWeek] = useState<number>(() => {
    const saved = Number(localStorage.getItem(STORAGE_WEEK_KEY));
    if (saved >= 1 && saved <= TOTAL_PLAN_WEEKS) return saved;
    const savedDate = localStorage.getItem(STORAGE_RACE_DATE_KEY);
    const validDate =
      savedDate && /^\d{4}-\d{2}-\d{2}$/.test(savedDate) ? savedDate : DEFAULT_IMLP_DATE;
    return getRaceCountdownInfo(validDate).currentPlanWeek;
  });

  const [completedIds, setCompletedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_DONE_KEY);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const safe: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && typeof v === 'boolean') {
          safe[k] = v;
        }
      }
      return safe;
    } catch {
      return {};
    }
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_RACE_DATE_KEY, raceDate);
  }, [raceDate]);

  useEffect(() => {
    localStorage.setItem(STORAGE_WEEK_KEY, String(selectedWeek));
  }, [selectedWeek]);

  useEffect(() => {
    localStorage.setItem(STORAGE_DONE_KEY, JSON.stringify(completedIds));
  }, [completedIds]);

  const benchmarks = useMemo(
    () => calculateImlp5HrBenchmarks(weightKg, ftp, targetRaceIf),
    [weightKg, ftp, targetRaceIf]
  );

  const weekPlan =
    IMLP_32_WEEK_PLAN.find((w) => w.week === selectedWeek) ?? IMLP_32_WEEK_PLAN[0];

  const totalSessions = IMLP_32_WEEK_PLAN.reduce((acc, w) => acc + w.sessions.length, 0);
  const doneCount = Object.values(completedIds).filter(Boolean).length;

  const toggleDone = (id: string) => {
    setCompletedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLoadSession = (s: PlannedSession) => {
    if (s.workoutId) {
      onLoadWorkout(s.workoutId);
    } else if (s.courseId) {
      onLoadCourse(s.courseId, s.courseMode ?? 'sim');
    }
  };

  return (
    <section className="grafana-panel imlp-plan-panel">
      <div className="panel-header imlp-header">
        <div className="panel-title">
          <Target size={15} style={{ color: '#ff9830' }} />
          <span>Road to 5:00 IMLP — 32-Week Plan (Dec → Late July)</span>
          <span className="panel-subtitle">
            {countdown.daysOut}d ({countdown.weeksOut}w) to Race • {doneCount}/{totalSessions} rides done
          </span>
        </div>

        <div className="imlp-course-actions">
          <label className="ftp-field" title="Ironman Lake Placid Race Date">
            <span>Race</span>
            <input
              type="date"
              className="race-date-input"
              value={raceDate}
              onChange={(e) => {
                if (!e.target.value) return;
                setRaceDate(e.target.value);
                setSelectedWeek(getRaceCountdownInfo(e.target.value).currentPlanWeek);
              }}
            />
          </label>

          {selectedWeek !== countdown.currentPlanWeek && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setSelectedWeek(countdown.currentPlanWeek)}
              title={`Jump to today's training week (Week ${countdown.currentPlanWeek})`}
            >
              This Week (W{countdown.currentPlanWeek})
            </button>
          )}

          <span className="phase-badge">{weekPlan.phase}</span>

          <select
            className="workout-select"
            value={selectedWeek}
            onChange={(e) => setSelectedWeek(Number(e.target.value))}
            aria-label="Select training week"
          >
            {IMLP_32_WEEK_PLAN.map((w) => (
              <option key={w.week} value={w.week}>
                W{w.week} ({countdown.weekDateRangeLabel(w.week)}) • {w.targetHours} —{' '}
                {w.phase.replace(/^Phase \d: /, '')}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Physics-Solved 5:00 IMLP Benchmarks */}
      <div className="plan-benchmarks-bar">
        <div className="load-cell">
          <span className="load-label">5:00 RACE NP NEEDED</span>
          <span className="load-val mono" style={{ color: '#ff9830' }}>
            {benchmarks.requiredRaceNp} W
          </span>
          <span className="peak-wkg">{benchmarks.requiredRaceWkg.toFixed(2)} W/kg • 22.4 mph</span>
        </div>

        <div className="load-cell">
          <span className="load-label">5:00 GOAL FTP (@ {targetRaceIf.toFixed(2)} IF)</span>
          <span className="load-val mono" style={{ color: '#5794f2' }}>
            {benchmarks.goalFtp} W
          </span>
          <span className="peak-wkg">
            {benchmarks.ftpGapWatts > 0
              ? `+${benchmarks.ftpGapWatts} W from current (${ftp} W)`
              : `Goal FTP reached! (${benchmarks.goalFtpWkg.toFixed(2)} W/kg)`}
          </span>
        </div>

        <div className="load-cell">
          <span className="load-label">CURRENT FTP PROJECTION</span>
          <span
            className="load-val mono"
            style={{
              color: benchmarks.projectedHoursAtCurrentFtp <= 5.05 ? '#73bf69' : '#e6e9ef',
            }}
          >
            {fmtHoursSplit(benchmarks.projectedHoursAtCurrentFtp)}
          </span>
          <span className="peak-wkg">
            At {Math.round(ftp * targetRaceIf)} W NP ({targetRaceIf.toFixed(2)} IF)
          </span>
        </div>

        <div className="load-cell">
          <span className="load-label">5:00 FTP READINESS</span>
          <span className="load-val mono" style={{ color: '#73bf69' }}>
            {benchmarks.readinessPct}%
          </span>
          <div className="zone-bar-track" style={{ marginTop: 4 }}>
            <div
              className="zone-bar-fill"
              style={{ width: `${benchmarks.readinessPct}%`, backgroundColor: '#73bf69' }}
            />
          </div>
        </div>
      </div>

      {/* Selected Week Overview & 4 Key Sessions */}
      <div className="plan-week-body">
        <div className="plan-week-summary">
          <div className="plan-week-title">
            <Calendar size={14} style={{ color: '#5794f2' }} />
            <strong>
              Week {weekPlan.week} ({countdown.weekDateRangeLabel(weekPlan.week)}):
            </strong>
            <span>{weekPlan.summary}</span>
          </div>
          <span className="plan-hours-pill">
            <Award size={12} />
            <span>Bike Volume: {weekPlan.targetHours}</span>
          </span>
        </div>

        <div className="plan-sessions-grid">
          {weekPlan.sessions.map((s) => {
            const isDone = !!completedIds[s.id];
            return (
              <div key={s.id} className={`plan-session-card ${isDone ? 'done' : ''}`}>
                <div className="plan-session-top">
                  <button
                    type="button"
                    className="plan-check-btn"
                    onClick={() => toggleDone(s.id)}
                    title={isDone ? 'Mark incomplete' : 'Mark completed'}
                  >
                    {isDone ? (
                      <CheckCircle2 size={15} style={{ color: '#73bf69' }} />
                    ) : (
                      <Circle size={15} />
                    )}
                    <span className="plan-day">{s.day}</span>
                  </button>
                  <span className="plan-dur mono">{s.durationLabel}</span>
                </div>

                <div className="plan-session-title">{s.title}</div>
                <div className="plan-session-focus">{s.focus}</div>

                <button
                  type="button"
                  className="btn-secondary plan-load-btn"
                  onClick={() => handleLoadSession(s)}
                >
                  {s.workoutId ? (
                    <>
                      <Zap size={12} style={{ color: '#ff9830' }} />
                      <span>Load ERG Workout</span>
                    </>
                  ) : (
                    <>
                      <Mountain size={12} style={{ color: '#b877d9' }} />
                      <span>Load Course ({(s.courseMode ?? 'sim').toUpperCase()})</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
