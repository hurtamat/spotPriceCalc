import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Accordion } from '../Accordion';

export interface TooltipRow {
  color?: string;
  label: string;
  value: string;
}

export interface TooltipState {
  x: number;
  y: number;
  head: string;
  rows: TooltipRow[];
}

export interface LegendItem {
  color: string;
  label: string;
  kind: 'line' | 'box' | 'dash';
}

export function MethodDot({ color, large }: { color: string; large?: boolean }) {
  return (
    <span
      className={large ? 'sb-lab-mdot sb-lab-mdot-lg' : 'sb-lab-mdot'}
      style={{ background: color }}
      aria-hidden="true"
    />
  );
}

export function SharesBar({
  share,
  colors,
  title,
  wide,
}: {
  share: [number, number, number];
  colors: readonly [string, string, string];
  title: string;
  wide?: boolean;
}) {
  return (
    <div className={wide ? 'sb-lab-shares sb-lab-shares-wide' : 'sb-lab-shares'} title={title}>
      {share.map((v, i) => (
        <i key={i} style={{ width: `${v * 100}%`, background: colors[i] }} />
      ))}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className="sb-lab-status" data-status={status}>
      <i aria-hidden="true" />
      {status}
    </span>
  );
}

export function ChartLegend({ items }: { items: LegendItem[] }) {
  return (
    <div className="sb-lab-legend">
      {items.map((item) => {
        const swatchStyle =
          item.kind === 'dash'
            ? {
                background: `repeating-linear-gradient(90deg, ${item.color} 0 4px, transparent 4px 7px)`,
              }
            : { background: item.color };
        return (
          <span key={`${item.kind}-${item.label}`}>
            <i
              className={item.kind === 'box' ? 'sb-lab-legend-box' : undefined}
              style={swatchStyle}
              aria-hidden="true"
            />
            {item.label}
          </span>
        );
      })}
    </div>
  );
}

export function ExplainBox({ children }: { children: ReactNode }) {
  return (
    <div className="sb-lab-explain">
      <Accordion variant="lab" items={[{ q: 'How to read this', a: children }]} />
    </div>
  );
}

export function HoverTooltip({
  tip,
  onClear,
}: {
  tip: TooltipState | null;
  onClear: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useEffect(() => {
    const handleScroll = () => onClear();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [onClear]);

  useEffect(() => {
    if (!tip || !ref.current) return;
    const pad = 14;
    const w = ref.current.offsetWidth;
    const h = ref.current.offsetHeight;
    let left = tip.x + pad;
    let top = tip.y + pad;
    if (left + w > window.innerWidth - 8) left = tip.x - w - pad;
    if (top + h > window.innerHeight - 8) top = tip.y - h - pad;
    setPos({ left, top });
  }, [tip]);

  if (!tip) return null;

  return (
    <div ref={ref} className="sb-lab-tip" style={{ left: pos.left, top: pos.top }} role="tooltip">
      <div className="sb-lab-tip-head">{tip.head}</div>
      {tip.rows.map((row, idx) => (
        <div key={`${row.label}-${idx}`} className="sb-lab-tip-row">
          <span>
            {row.color && <i style={{ background: row.color }} aria-hidden="true" />}
            {row.label}
          </span>
          <b>{row.value}</b>
        </div>
      ))}
    </div>
  );
}
