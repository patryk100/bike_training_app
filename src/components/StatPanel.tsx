import type { ReactNode } from 'react';
import type { SeriesStats } from '../types/telemetry';

interface StatPanelProps {
  title: string;
  unit: string;
  color: string;
  stats: SeriesStats;
  decimals?: number;
  icon: ReactNode;
}

function fmt(val: number | null, decimals: number): string {
  if (val === null || !Number.isFinite(val)) return '--';
  return decimals === 0 ? Math.round(val).toString() : val.toFixed(decimals);
}

export function StatPanel({
  title,
  unit,
  color,
  stats,
  decimals = 0,
  icon,
}: StatPanelProps) {
  return (
    <div className="grafana-panel stat-panel">
      <div className="panel-header">
        <div className="panel-title">
          <span className="panel-icon" style={{ color }}>
            {icon}
          </span>
          <span>{title}</span>
        </div>
      </div>

      <div className="stat-body">
        <div className="stat-value-row">
          <span className="stat-value" style={{ color }}>
            {fmt(stats.current, decimals)}
          </span>
          <span className="stat-unit">{unit}</span>
        </div>

        <div className="stat-footer">
          <div className="stat-meta">
            <span className="stat-meta-label">MIN</span>
            <span className="stat-meta-val">{fmt(stats.min, decimals)}</span>
          </div>
          <div className="stat-meta">
            <span className="stat-meta-label">AVG</span>
            <span className="stat-meta-val">{fmt(stats.avg, decimals)}</span>
          </div>
          <div className="stat-meta">
            <span className="stat-meta-label">MAX</span>
            <span className="stat-meta-val">{fmt(stats.max, decimals)}</span>
          </div>
        </div>
      </div>
      <div className="stat-accent-bar" style={{ backgroundColor: color }} />
    </div>
  );
}
