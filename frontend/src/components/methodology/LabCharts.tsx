import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { fmtCompact, niceTicks, pct } from '../../lib/methodology';

function useContainerWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(640);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const update = () => {
      const next = Math.max(node.clientWidth, 280);
      setWidth((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    };

    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }

    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}

function buildLinePath(
  values: (number | null)[],
  xAt: (index: number) => number,
  yAt: (value: number) => number,
): string {
  let d = '';
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v == null) continue;
    const cmd = d && values[i - 1] != null ? 'L' : 'M';
    d += `${cmd}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`;
  }
  return d;
}

export interface HourLineSeries {
  values: (number | null)[];
  color: string;
  dash?: string;
  width?: number;
  opacity?: number;
}

export interface HourBarSeries {
  values: (number | null)[];
  colors: (string | null)[];
}

export function HourSeriesChart({
  timestamps,
  yDomain,
  bars,
  lines,
  marks,
  height = 170,
  hoverIndex,
  onHover,
  onLeave,
}: {
  timestamps: string[];
  yDomain: [number, number];
  bars?: HourBarSeries;
  lines?: HourLineSeries[];
  marks?: number[];
  height?: number;
  hoverIndex: number | null;
  onHover: (index: number, clientX: number, clientY: number) => void;
  onLeave: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const width = useContainerWidth(hostRef);

  const margin = { l: 48, r: 12, t: 8, b: 22 };
  const x0 = margin.l;
  const x1 = width - margin.r;
  const y0 = height - margin.b;
  const y1 = margin.t;
  const n = timestamps.length;
  const band = (x1 - x0) / Math.max(1, n);
  const xc = (i: number) => x0 + band * (i + 0.5);

  const { ticks, lo, hi } = useMemo(
    () => niceTicks(yDomain[0], yDomain[1]),
    [yDomain],
  );
  const yAt = (v: number) => y0 - ((v - lo) / (hi - lo)) * (y0 - y1);

  const dayTicks = useMemo(() => {
    const idxs = timestamps
      .map((s, i) => (s.endsWith('00:00') ? i : -1))
      .filter((i) => i >= 0);
    const every = Math.max(1, Math.ceil(idxs.length / Math.max(1, Math.floor((x1 - x0) / 64))));
    return idxs.map((i, k) => {
      const label =
        k % every === 0
          ? new Date(`${timestamps[i].slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', {
              weekday: 'short',
              day: '2-digit',
              month: 'short',
              timeZone: 'UTC',
            })
          : null;
      return { index: i, label };
    });
  }, [timestamps, x0, x1]);

  const hourTicks = useMemo(() => {
    if (n > 80) return [];
    const step = band * 3 >= 40 ? 3 : 6;
    const out: { index: number; label: string }[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const s = timestamps[i];
      const h = Number(s.slice(11, 13));
      if (h === 0 || h % step !== 0 || s.slice(14, 16) !== '00') continue;
      out.push({ index: i, label: s.slice(11, 16) });
    }
    return out;
  }, [timestamps, n, band]);

  const barPaths = useMemo(() => {
    if (!bars) return [];
    const gap = band >= 4 ? Math.min(2, band * 0.25) : 0;
    const bw = Math.max(0.6, band - gap);
    const yZero = y0 - ((Math.max(yDomain[0], Math.min(0, yDomain[1])) - lo) / (hi - lo)) * (y0 - y1);
    const groups = new Map<string, string[]>();

    for (let i = 0; i < bars.values.length; i++) {
      const v = bars.values[i];
      if (v == null) continue;
      const color = bars.colors[i] ?? 'var(--color-divider)';
      const yVal = y0 - ((v - lo) / (hi - lo)) * (y0 - y1);
      const top = Math.min(yVal, yZero);
      const h = Math.max(0.8, Math.abs(yVal - yZero));
      const d = `M${(x0 + band * i + gap / 2).toFixed(2)},${top.toFixed(1)}h${bw.toFixed(2)}v${h.toFixed(1)}h${(-bw).toFixed(2)}Z`;
      const list = groups.get(color);
      if (list) list.push(d);
      else groups.set(color, [d]);
    }
    return Array.from(groups.entries()).map(([color, ds]) => ({ color, d: ds.join('') }));
  }, [bars, band, lo, hi, x0, y0, y1, yDomain]);

  const linePaths = useMemo(
    () =>
      (lines ?? []).map((line) => ({
        ...line,
        d: buildLinePath(
          line.values,
          (i) => x0 + band * (i + 0.5),
          (v) => y0 - ((v - lo) / (hi - lo)) * (y0 - y1),
        ),
      })),
    [lines, band, lo, hi, x0, y0, y1],
  );

  const handleMove = (e: MouseEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg || n === 0) return;
    const box = svg.getBoundingClientRect();
    const px = (e.clientX - box.left) * (width / box.width);
    const index = Math.max(0, Math.min(n - 1, Math.floor((px - x0) / band)));
    onHover(index, e.clientX, e.clientY);
  };

  return (
    <div ref={hostRef} className="sb-lab-chart-host">
      <svg className="sb-lab-chart" viewBox={`0 0 ${width} ${height}`} width={width} height={height}>
        {ticks.map((t) => (
          <g key={t}>
            <line
              className={t === 0 ? 'sb-lab-axisl' : 'sb-lab-gridl'}
              x1={x0}
              x2={x1}
              y1={yAt(t)}
              y2={yAt(t)}
            />
            <text x={x0 - 8} y={yAt(t) + 4} textAnchor="end">
              {fmtCompact(t)}
            </text>
          </g>
        ))}

        {dayTicks.map((dt) => (
          <g key={dt.index}>
            <line
              className="sb-lab-gridl"
              x1={x0 + band * dt.index}
              x2={x0 + band * dt.index}
              y1={y1}
              y2={y0}
            />
            {dt.label && (
              <text x={x0 + band * dt.index + 3} y={y0 + 15}>
                {dt.label}
              </text>
            )}
          </g>
        ))}

        {hourTicks.map((ht) => (
          <text
            key={ht.index}
            className="sb-lab-hour-tick"
            x={x0 + band * ht.index}
            y={y0 + 15}
            textAnchor="middle"
          >
            {ht.label}
          </text>
        ))}

        {(marks ?? []).map((idx) => (
          <line
            key={idx}
            className="sb-lab-mark"
            x1={x0 + band * idx}
            x2={x0 + band * idx}
            y1={y1}
            y2={y0}
          />
        ))}

        {barPaths.map((bp) => (
          <path key={bp.color} d={bp.d} fill={bp.color} />
        ))}

        {linePaths.map((lp, i) => (
          <path
            key={i}
            d={lp.d}
            fill="none"
            stroke={lp.color}
            strokeWidth={lp.width ?? 2}
            strokeLinejoin="round"
            strokeDasharray={lp.dash || undefined}
            opacity={lp.opacity ?? 1}
          />
        ))}

        {hoverIndex != null && hoverIndex >= 0 && hoverIndex < n && (
          <line
            className="sb-lab-cross"
            x1={xc(hoverIndex)}
            x2={xc(hoverIndex)}
            y1={y1}
            y2={y0}
          />
        )}

        <rect
          x={x0}
          y={y1}
          width={Math.max(0, x1 - x0)}
          height={Math.max(0, y0 - y1)}
          fill="transparent"
          onMouseMove={handleMove}
          onMouseLeave={onLeave}
        />
      </svg>
    </div>
  );
}

export interface EventSeries {
  id: string;
  name: string;
  color: string;
  values: number[];
}

export function TrendEventChart({
  xs,
  series,
  height = 250,
  refLine = 0.3,
  onHover,
  onLeave,
}: {
  xs: number[];
  series: EventSeries[];
  height?: number;
  refLine?: number;
  onHover: (
    index: number,
    head: string,
    rows: { color: string; label: string; value: string }[],
    clientX: number,
    clientY: number,
  ) => void;
  onLeave: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const width = useContainerWidth(hostRef);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const margin = { l: 44, r: 12, t: 10, b: 26 };
  const x0 = margin.l;
  const x1 = width - margin.r;
  const y0 = height - margin.b;
  const y1 = margin.t;

  const { ticks, lo, hi } = useMemo(() => niceTicks(0, 1), []);
  const xAt = (i: number) => x0 + (i / Math.max(1, xs.length - 1)) * (x1 - x0);
  const yAt = (v: number) => y0 - ((v - lo) / (hi - lo)) * (y0 - y1);
  const switchIdx = xs.indexOf(0);

  const handleMove = (e: MouseEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg || xs.length === 0) return;
    const box = svg.getBoundingClientRect();
    const px = (e.clientX - box.left) * (width / box.width);
    const ratio = (px - x0) / Math.max(1, x1 - x0);
    const i = Math.max(0, Math.min(xs.length - 1, Math.round(ratio * (xs.length - 1))));
    setHoverIdx(i);
    const d = xs[i];
    const head = d === 0 ? 'Day of the switch' : `Day ${d > 0 ? `+${d}` : d}`;
    const rows = series.map((s) => ({
      color: s.color,
      label: s.name,
      value: pct(s.values[i]),
    }));
    onHover(i, head, rows, e.clientX, e.clientY);
  };

  const handleLeave = () => {
    setHoverIdx(null);
    onLeave();
  };

  return (
    <div ref={hostRef} className="sb-lab-chart-host">
      <svg className="sb-lab-chart" viewBox={`0 0 ${width} ${height}`} width={width} height={height}>
        {ticks.map((t) => (
          <g key={t}>
            <line
              className={t === 0 ? 'sb-lab-axisl' : 'sb-lab-gridl'}
              x1={x0}
              x2={x1}
              y1={yAt(t)}
              y2={yAt(t)}
            />
            <text x={x0 - 8} y={yAt(t) + 4} textAnchor="end">
              {`${Math.round(t * 100)}%`}
            </text>
          </g>
        ))}

        {xs.map((d, i) =>
          d % 7 === 0 ? (
            <text key={d} x={xAt(i)} y={y0 + 16} textAnchor="middle">
              {d === 0 ? 'switch' : `${d > 0 ? '+' : ''}${d} d`}
            </text>
          ) : null,
        )}

        {switchIdx >= 0 && (
          <line
            className="sb-lab-mark"
            x1={xAt(switchIdx)}
            x2={xAt(switchIdx)}
            y1={y1}
            y2={y0}
          />
        )}

        <line
          className="sb-lab-ref-line"
          x1={x0}
          x2={x1}
          y1={yAt(refLine)}
          y2={yAt(refLine)}
        />
        <text x={x0 + 4} y={yAt(refLine) - 5}>
          30 % = no bias
        </text>

        {series.map((s) => (
          <path
            key={s.id}
            d={buildLinePath(s.values, xAt, yAt)}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}

        {hoverIdx != null && (
          <>
            <line
              className="sb-lab-cross-ev"
              x1={xAt(hoverIdx)}
              x2={xAt(hoverIdx)}
              y1={y1}
              y2={y0}
            />
            {series.map((s) => (
              <circle
                key={s.id}
                className="sb-lab-dot-ring"
                cx={xAt(hoverIdx)}
                cy={yAt(s.values[hoverIdx])}
                r={4}
                fill={s.color}
              />
            ))}
          </>
        )}

        <rect
          x={x0}
          y={y1}
          width={Math.max(0, x1 - x0)}
          height={Math.max(0, y0 - y1)}
          fill="transparent"
          onMouseMove={handleMove}
          onMouseLeave={handleLeave}
        />
      </svg>
    </div>
  );
}
