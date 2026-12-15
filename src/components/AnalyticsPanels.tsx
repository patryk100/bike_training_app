import { HelpCircle } from 'lucide-react';
import type { TrainingLoadMetrics } from '../services/cyclingAnalytics';

interface AnalyticsPanelsProps {
  analytics: TrainingLoadMetrics;
  weightKg: number;
}

const LOAD_HINTS = {
  NP: 'Normalized Power — weighted average power accounting for surges and variability.',
  IF: 'Intensity Factor — ratio of Normalized Power to your FTP (1.00 = all-out 1hr threshold).',
  TSS: 'Training Stress Score — overall workout load combining intensity and duration (100 = 1hr at FTP).',
  WORK: 'Total mechanical energy expended in kilojoules (roughly equal to kcal burned).',
};

function fmtMinSec(totalSec: number): string {
  const s = Math.round(totalSec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function AnalyticsPanels({ analytics, weightKg }: AnalyticsPanelsProps) {
  const totalZoneSec = analytics.zones.reduce((acc, z) => acc + z.seconds, 0);

  const peakEntries: { label: string; watts: number | null }[] = [
    { label: '5s', watts: analytics.peaks.best5s },
    { label: '1m', watts: analytics.peaks.best1m },
    { label: '5m', watts: analytics.peaks.best5m },
    { label: '20m', watts: analytics.peaks.best20m },
  ];

  return (
    <section className="analytics-grid">
      {/* Training Load Panel */}
      <div className="grafana-panel analytics-panel">
        <div className="panel-header">
          <div className="panel-title">
            <span>Training Load</span>
          </div>
        </div>
        <div className="load-grid">
          <div className="load-cell">
            <span className="load-label">
              NP
              <span className="hint-trigger" tabIndex={0} aria-label={LOAD_HINTS.NP}>
                <HelpCircle size={11} />
                <span className="hint-bubble" role="tooltip">{LOAD_HINTS.NP}</span>
              </span>
            </span>
            <span className="load-val mono" style={{ color: '#ff9830' }}>
              {analytics.np !== null ? `${Math.round(analytics.np)} W` : '--'}
            </span>
          </div>
          <div className="load-cell">
            <span className="load-label">
              IF
              <span className="hint-trigger" tabIndex={0} aria-label={LOAD_HINTS.IF}>
                <HelpCircle size={11} />
                <span className="hint-bubble" role="tooltip">{LOAD_HINTS.IF}</span>
              </span>
            </span>
            <span className="load-val mono" style={{ color: '#5794f2' }}>
              {analytics.intensityFactor !== null
                ? analytics.intensityFactor.toFixed(2)
                : '--'}
            </span>
          </div>
          <div className="load-cell">
            <span className="load-label">
              TSS
              <span className="hint-trigger" tabIndex={0} aria-label={LOAD_HINTS.TSS}>
                <HelpCircle size={11} />
                <span className="hint-bubble" role="tooltip">{LOAD_HINTS.TSS}</span>
              </span>
            </span>
            <span className="load-val mono" style={{ color: '#f2495c' }}>
              {analytics.tss.toFixed(1)}
            </span>
          </div>
          <div className="load-cell">
            <span className="load-label">
              WORK
              <span className="hint-trigger" tabIndex={0} aria-label={LOAD_HINTS.WORK}>
                <HelpCircle size={11} />
                <span className="hint-bubble" role="tooltip">{LOAD_HINTS.WORK}</span>
              </span>
            </span>
            <span className="load-val mono" style={{ color: '#73bf69' }}>
              {Math.round(analytics.kilojoules)} kJ
            </span>
          </div>
        </div>
      </div>

      {/* Time in Power Zones Panel */}
      <div className="grafana-panel analytics-panel">
        <div className="panel-header">
          <div className="panel-title">
            <span>Time in Power Zones</span>
          </div>
        </div>
        <div className="zones-list">
          {analytics.zones.map((z) => {
            const pct = totalZoneSec > 0 ? (z.seconds / totalZoneSec) * 100 : 0;
            return (
              <div key={z.id} className="zone-row">
                <span className="zone-tag" style={{ color: z.color }}>
                  {z.id}
                </span>
                <div className="zone-bar-track">
                  <div
                    className="zone-bar-fill"
                    style={{ width: `${pct}%`, backgroundColor: z.color }}
                  />
                </div>
                <span className="zone-time mono">{fmtMinSec(z.seconds)}</span>
                <span className="zone-pct mono">{Math.round(pct)}%</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Session Peak Power Curve Panel */}
      <div className="grafana-panel analytics-panel">
        <div className="panel-header">
          <div className="panel-title">
            <span>Session Peak Power</span>
          </div>
        </div>
        <div className="peaks-grid">
          {peakEntries.map((p) => {
            const wkg =
              p.watts !== null && weightKg > 0 ? (p.watts / weightKg).toFixed(2) : null;
            return (
              <div key={p.label} className="peak-cell">
                <span className="peak-dur">{p.label}</span>
                <span className="peak-watts mono">
                  {p.watts !== null ? `${p.watts} W` : '--'}
                </span>
                <span className="peak-wkg mono">{wkg ? `${wkg} W/kg` : '--'}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
