import { useEffect, useMemo, useRef, useState } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { SeriesStats } from '../types/telemetry';

export interface SeriesConfig {
  key: string;
  label: string;
  unit: string;
  color: string;
  fillAlpha?: number;
  decimals?: number;
  scale?: string;
  values: (number | null)[];
  stats: SeriesStats;
}

export interface ThresholdLine {
  value: number;
  label: string;
  color: string;
}

interface TimeSeriesPanelProps {
  title: string;
  subtitle?: string;
  timestamps: number[];
  series: SeriesConfig[];
  thresholds?: ThresholdLine[];
  height?: number;
  yUnit?: string;
  syncKey?: string;
}

const syncPool = new Map<string, uPlot.SyncPubSub>();
function getSync(key: string): uPlot.SyncPubSub {
  let s = syncPool.get(key);
  if (!s) {
    s = uPlot.sync(key);
    syncPool.set(key, s);
  }
  return s;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function fmt(val: number | null, decimals = 0): string {
  if (val === null || !Number.isFinite(val)) return '--';
  return decimals === 0 ? Math.round(val).toString() : val.toFixed(decimals);
}

export function TimeSeriesPanel({
  title,
  subtitle,
  timestamps,
  series,
  thresholds,
  height = 210,
  yUnit = '',
  syncKey = 'victory-telemetry',
}: TimeSeriesPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const thresholdsRef = useRef<ThresholdLine[] | undefined>(thresholds);
  thresholdsRef.current = thresholds;
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});

  const seriesSignature = useMemo(
    () => series.map((s) => `${s.key}:${s.color}:${s.scale ?? 'y'}`).join('|'),
    [series]
  );

  // Build uPlot instance
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = Math.max(240, el.clientWidth);
    const sync = getSync(syncKey);

    const uSeries: uPlot.Series[] = [
      { label: 'Time' },
      ...series.map((s) => ({
        label: s.label,
        stroke: s.color,
        width: 2,
        scale: s.scale ?? 'y',
        spanGaps: true,
        points: { show: false },
        fill: (u: uPlot) => {
          const alpha = s.fillAlpha ?? 0.14;
          if (alpha <= 0) return 'transparent';
          const grad = u.ctx.createLinearGradient(0, u.bbox.top, 0, u.bbox.top + u.bbox.height);
          grad.addColorStop(0, hexToRgba(s.color, alpha));
          grad.addColorStop(1, hexToRgba(s.color, 0.0));
          return grad;
        },
      })),
    ];

    const opts: uPlot.Options = {
      width,
      height,
      cursor: {
        sync: { key: sync.key },
        drag: { x: false, y: false },
        points: {
          size: 7,
          width: 2,
        },
      },
      legend: { show: false },
      scales: {
        x: { time: true },
        y: {
          auto: true,
          range: (_u, min, max) => {
            if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 100];
            if (min === max) return [Math.max(0, min - 10), max + 10];
            const pad = (max - min) * 0.12;
            return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)];
          },
        },
      },
      axes: [
        {
          stroke: '#8e96a4',
          font: '11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          grid: { stroke: 'rgba(204, 204, 220, 0.07)', width: 1 },
          ticks: { stroke: 'rgba(204, 204, 220, 0.12)', width: 1 },
        },
        {
          stroke: '#8e96a4',
          size: 54,
          font: '11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          grid: { stroke: 'rgba(204, 204, 220, 0.07)', width: 1 },
          ticks: { stroke: 'rgba(204, 204, 220, 0.12)', width: 1 },
          values: (_u, vals) => vals.map((v) => `${Math.round(v)}${yUnit ? ` ${yUnit}` : ''}`),
        },
      ],
      series: uSeries,
      hooks: {
        draw: [
          (u: uPlot) => {
            const lines = thresholdsRef.current;
            if (!lines || lines.length === 0) return;
            const { ctx, bbox } = u;
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1;
            ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';

            for (const line of lines) {
              const yPos = u.valToPos(line.value, 'y', true);
              if (yPos < bbox.top || yPos > bbox.top + bbox.height) continue;

              ctx.strokeStyle = hexToRgba(line.color, 0.55);
              ctx.beginPath();
              ctx.moveTo(bbox.left, yPos);
              ctx.lineTo(bbox.left + bbox.width, yPos);
              ctx.stroke();

              ctx.fillStyle = hexToRgba(line.color, 0.85);
              ctx.fillText(line.label, bbox.left + bbox.width - 6, yPos - 3);
            }
            ctx.restore();
          },
        ],
      },
    };

    const initialData: uPlot.AlignedData = [
      timestamps,
      ...series.map((s) => s.values),
    ];

    const plot = new uPlot(opts, initialData, el);
    plotRef.current = plot;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0 && plotRef.current) {
          plotRef.current.setSize({ width: w, height });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesSignature, height, yUnit, syncKey]);

  // Push new telemetry data without recreating uPlot
  useEffect(() => {
    const plot = plotRef.current;
    if (!plot) return;
    const aligned: uPlot.AlignedData = [
      timestamps,
      ...series.map((s) => s.values),
    ];
    plot.setData(aligned);
  }, [timestamps, series]);

  // Toggle series visibility
  const toggleSeries = (index: number, key: string) => {
    const plot = plotRef.current;
    setHiddenKeys((prev) => {
      const nextHidden = !prev[key];
      if (plot) {
        plot.setSeries(index + 1, { show: !nextHidden });
      }
      return { ...prev, [key]: nextHidden };
    });
  };

  return (
    <div className="grafana-panel chart-panel">
      <div className="panel-header">
        <div className="panel-title">
          <span>{title}</span>
          {subtitle && <span className="panel-subtitle">{subtitle}</span>}
        </div>
      </div>

      <div className="chart-body">
        <div ref={containerRef} className="uplot-container" />
        {timestamps.length === 0 && (
          <div className="chart-empty">
            No telemetry yet — connect JetBlack Victory or start Simulator
          </div>
        )}
      </div>

      <div className="grafana-legend">
        <table>
          <thead>
            <tr>
              <th>Series</th>
              <th>Last</th>
              <th>Min</th>
              <th>Avg</th>
              <th>Max</th>
            </tr>
          </thead>
          <tbody>
            {series.map((s, idx) => {
              const isHidden = !!hiddenKeys[s.key];
              return (
                <tr
                  key={s.key}
                  className={isHidden ? 'legend-row hidden' : 'legend-row'}
                  onClick={() => toggleSeries(idx, s.key)}
                >
                  <td>
                    <span
                      className="legend-swatch"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="legend-label">{s.label}</span>
                  </td>
                  <td className="mono">
                    {fmt(s.stats.current, s.decimals)} {s.unit}
                  </td>
                  <td className="mono">{fmt(s.stats.min, s.decimals)}</td>
                  <td className="mono">{fmt(s.stats.avg, s.decimals)}</td>
                  <td className="mono">{fmt(s.stats.max, s.decimals)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
