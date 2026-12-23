import { useEffect, useMemo, useState } from 'react';
import {
  fetchLabStretches,
  fetchLabWindow,
  type LabMethodSummary,
  type LabStretch,
  type LabWindow,
  type LabZoneMeta,
} from '../../api/methodology';
import {
  IBERIA,
  LABEL_COLORS,
  LABEL_NAMES,
  NORDICS,
  WINDOW_DAYS,
  addIsoDays,
  computeWindowStats,
  labZoneName,
  methodColor,
  pct,
  type WindowDays,
} from '../../lib/methodology';
import { HourSeriesChart, type HourLineSeries } from './LabCharts';
import { ChartLegend, ExplainBox, MethodDot, type TooltipState } from './LabPrimitives';

const PRICE_LINE_COLOR = 'var(--color-text-dim)';
const THRESHOLD_LINE_COLOR = 'var(--color-text-dim)';

export function ExplorerSection({
  zones,
  zone,
  days,
  start,
  visibleMethods,
  onChangeZone,
  onChangeDays,
  onChangeStart,
  onJumpWindow,
  onTooltip,
}: {
  zones: LabZoneMeta[];
  zone: string;
  days: WindowDays;
  start: string | null;
  visibleMethods: LabMethodSummary[];
  onChangeZone: (zone: string) => void;
  onChangeDays: (days: WindowDays) => void;
  onChangeStart: (start: string) => void;
  onJumpWindow: (start: string, days?: WindowDays) => void;
  onTooltip: (tip: TooltipState | null) => void;
}) {
  const [stretches, setStretches] = useState<LabStretch[]>([]);
  const [win, setWin] = useState<LabWindow | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const zmeta = zones.find((z) => z.zone === zone) ?? zones[0];
  const effectiveStart =
    start && zmeta && start >= zmeta.start && start <= zmeta.end
      ? start
      : zmeta
        ? addIsoDays(zmeta.end, -days + 1)
        : '';

  const refMethod = visibleMethods[0];
  const refMethodId = refMethod?.id ?? null;
  const methodIdsKey = visibleMethods.map((m) => m.id).join(',');

  useEffect(() => {
    if (!zmeta || !refMethodId) {
      setStretches([]);
      return;
    }
    let cancelled = false;
    fetchLabStretches(refMethodId, zmeta.zone)
      .then((list) => {
        if (!cancelled) setStretches(list);
      })
      .catch(() => {
        if (!cancelled) setStretches([]);
      });
    return () => {
      cancelled = true;
    };
  }, [refMethodId, zmeta]);

  useEffect(() => {
    if (!zmeta || !effectiveStart || !methodIdsKey) {
      setWin(null);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchLabWindow(zmeta.zone, effectiveStart, days, methodIdsKey.split(','))
      .then((data) => {
        if (!cancelled) {
          setWin(data);
          setHoverIdx(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load window data.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [zmeta, effectiveStart, days, methodIdsKey]);

  const avail = useMemo(() => new Set(zones.map((z) => z.zone)), [zones]);
  const others = useMemo(
    () =>
      zones
        .map((z) => z.zone)
        .filter(
          (z) =>
            !(NORDICS as readonly string[]).includes(z) &&
            !(IBERIA as readonly string[]).includes(z),
        ),
    [zones],
  );

  const shown = useMemo(
    () => (win ? visibleMethods.filter((m) => win.methods[m.id] != null) : []),
    [win, visibleMethods],
  );

  const yDomain = useMemo<[number, number] | null>(() => {
    if (!win || shown.length === 0) return null;
    let min = Infinity;
    let max = -Infinity;
    const scan = (arr: (number | null)[]) => {
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i];
        if (v == null) continue;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    };
    scan(win.price);
    for (const m of shown) {
      const md = win.methods[m.id];
      for (const line of Object.values(md.lines)) scan(line);
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    return [Math.min(0, min), max];
  }, [win, shown]);

  const marks = useMemo(() => {
    if (!win || !zmeta) return [];
    return zmeta.switches
      .map((s) => win.t.indexOf(`${s.day} 00:00`))
      .filter((i) => i >= 0);
  }, [win, zmeta]);

  if (!zmeta) return null;

  const handleHover = (index: number, clientX: number, clientY: number) => {
    if (!win) return;
    setHoverIdx(index);
    const price = win.price[index];
    const rows = [
      {
        color: PRICE_LINE_COLOR,
        label: 'Price',
        value: price == null ? '–' : `${price.toFixed(2)} €/MWh`,
      },
    ];
    for (const m of shown) {
      const md = win.methods[m.id];
      const v = md.label[index];
      const baseVal = md.lines.baseline?.[index];
      const extra = baseVal != null ? ` · base ${baseVal.toFixed(1)}` : '';
      rows.push({
        color: methodColor(m.color),
        label: m.name,
        value: `${v >= 0 ? LABEL_NAMES[v] : '–'}${extra}`,
      });
    }
    onTooltip({ x: clientX, y: clientY, head: `${win.t[index]} ${zmeta.zone}`, rows });
  };

  const handleLeave = () => {
    setHoverIdx(null);
    onTooltip(null);
  };

  const overviewLines: HourLineSeries[] = win
    ? [
        { values: win.price, color: PRICE_LINE_COLOR, width: 1.2 },
        ...shown
          .filter((m) => win.methods[m.id].lines.baseline)
          .map((m) => ({
            values: win.methods[m.id].lines.baseline,
            color: methodColor(m.color),
            width: 2.2,
          })),
      ]
    : [];

  return (
    <section id="lab-explorer" className="sb-card sb-lab-card sb-lab-section-gap">
      <div className="sb-lab-explorer-head">
        <div>
          <h2 className="sb-h4">Explorer</h2>
          <div className="sb-lab-muted sb-lab-small">
            {labZoneName(zmeta.zone)} · local time ({zmeta.tz}) · data {zmeta.start} → {zmeta.end}
          </div>
        </div>
      </div>

      <div className="sb-lab-filters">
        <div>
          <label className="sb-lab-filter-label" htmlFor="lab-zsel">
            Zone
          </label>
          <select
            id="lab-zsel"
            className="sb-lab-select"
            value={zmeta.zone}
            onChange={(e) => onChangeZone(e.target.value)}
          >
            <optgroup label="Nordics">
              {NORDICS.filter((z) => avail.has(z)).map((z) => (
                <option key={z} value={z}>
                  {z} · {labZoneName(z)}
                </option>
              ))}
            </optgroup>
            <optgroup label="Iberia">
              {IBERIA.filter((z) => avail.has(z)).map((z) => (
                <option key={z} value={z}>
                  {z} · {labZoneName(z)}
                </option>
              ))}
            </optgroup>
            <optgroup label="Other zones">
              {others.map((z) => (
                <option key={z} value={z}>
                  {z} · {labZoneName(z)}
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div>
          <span className="sb-lab-filter-label">Window</span>
          <div className="sb-lab-seg" role="group" aria-label="Window length">
            {WINDOW_DAYS.map((d) => (
              <button
                key={d}
                type="button"
                data-active={d === days}
                aria-pressed={d === days}
                onClick={() => onChangeDays(d)}
              >
                {d} d
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="sb-lab-filter-label" htmlFor="lab-sdate">
            From
          </label>
          <div className="sb-lab-date-nav">
            <button
              type="button"
              className="sb-lab-btn"
              title="Back one window"
              onClick={() => onChangeStart(addIsoDays(effectiveStart, -days))}
            >
              ←
            </button>
            <input
              id="lab-sdate"
              type="date"
              className="sb-lab-date"
              value={effectiveStart}
              min={zmeta.start}
              max={zmeta.end}
              onChange={(e) => {
                if (e.target.value) onChangeStart(e.target.value);
              }}
            />
            <button
              type="button"
              className="sb-lab-btn"
              title="Forward one window"
              onClick={() => onChangeStart(addIsoDays(effectiveStart, days))}
            >
              →
            </button>
            <button
              type="button"
              className="sb-lab-btn"
              title="Latest data"
              onClick={() => onChangeStart(addIsoDays(zmeta.end, -days + 1))}
            >
              Latest
            </button>
          </div>
        </div>

        <div>
          <label className="sb-lab-filter-label" htmlFor="lab-jump">
            Jump to
          </label>
          <select
            id="lab-jump"
            className="sb-lab-select sb-lab-jump"
            defaultValue=""
            onChange={(e) => {
              const val = e.target.value;
              if (!val) return;
              const [day, rawSpan] = val.split('|');
              const span = Number(rawSpan);
              if (span > 0) {
                const targetDays = Math.max(7, Math.min(56, span + 8));
                const picked = WINDOW_DAYS.find((d) => d >= targetDays) ?? 56;
                onJumpWindow(addIsoDays(day, -Math.round((picked - span) / 2)), picked);
              } else {
                onJumpWindow(addIsoDays(day, -Math.round(days / 3)));
              }
              e.target.value = '';
            }}
          >
            <option value="">Choose a stretch or switch…</option>
            {refMethod && stretches.length > 0 && (
              <optgroup label={`Stuck stretches · ${refMethod.name}`}>
                {stretches.map((s) => (
                  <option key={`${s.start}-${s.end}-${s.cls}`} value={`${s.start}|${s.days}`}>
                    {s.days} days all {s.cls === 'high' ? 'expensive' : 'cheap'} · {s.start} →{' '}
                    {s.end}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Strongest trend switches">
              {zmeta.switches.map((s) => (
                <option key={`${s.day}-${s.dir}`} value={`${s.day}|0`}>
                  {s.dir === 'up' ? '▲ up' : '▼ down'} {s.jump > 0 ? `+${s.jump}` : s.jump} €/MWh ·{' '}
                  {s.day}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      {visibleMethods.length === 0 ? (
        <div className="sb-lab-empty">Tick at least one finished method above.</div>
      ) : error ? (
        <div className="sb-lab-err">{error}</div>
      ) : !win || !yDomain ? (
        <div className="sb-lab-empty">{loading ? 'Loading window…' : 'No prices in this window.'}</div>
      ) : (
        <div className="sb-lab-explorer-body" data-loading={loading || undefined}>
          <div className="sb-lab-panel-head">
            <span className="sb-lab-mname">Price and baselines</span>
          </div>
          <ChartLegend
            items={[
              { color: PRICE_LINE_COLOR, label: 'Hourly price', kind: 'line' },
              ...shown
                .filter((m) => win.methods[m.id].lines.baseline)
                .map((m) => ({
                  color: methodColor(m.color),
                  label: `${m.name} baseline`,
                  kind: 'line' as const,
                })),
            ]}
          />
          <HourSeriesChart
            timestamps={win.t}
            yDomain={yDomain}
            marks={marks}
            lines={overviewLines}
            height={200}
            hoverIndex={hoverIdx}
            onHover={handleHover}
            onLeave={handleLeave}
          />

          {shown.map((m) => {
            const md = win.methods[m.id];
            const stats = computeWindowStats(md.label, win.t);
            const lines: HourLineSeries[] = Object.entries(md.lines).map(([k, values]) => ({
              values,
              color: THRESHOLD_LINE_COLOR,
              width: k === 'baseline' ? 1.6 : 1.2,
              dash: k === 'baseline' ? undefined : k === 'lower' || k === 'upper' ? '5 4' : '1 3',
              opacity: 0.9,
            }));

            return (
              <div key={m.id}>
                <div className="sb-lab-panel-head">
                  <span className="sb-lab-mname">
                    <MethodDot color={methodColor(m.color)} />
                    {m.name}
                  </span>
                  <span className="sb-lab-wstats">
                    this window:{' '}
                    <b className="sb-lab-q-cheap">{pct(stats.share[0])}</b> cheap ·{' '}
                    <b>{pct(stats.share[1])}</b> average ·{' '}
                    <b className="sb-lab-q-exp">{pct(stats.share[2])}</b> expensive ·{' '}
                    <b>{stats.stuck}</b> of {stats.days} days stuck
                  </span>
                </div>
                <HourSeriesChart
                  timestamps={win.t}
                  yDomain={yDomain}
                  marks={marks}
                  bars={{
                    values: win.price,
                    colors: md.label.map((v) => (v >= 0 ? LABEL_COLORS[v] : null)),
                  }}
                  lines={lines}
                  height={150}
                  hoverIndex={hoverIdx}
                  onHover={handleHover}
                  onLeave={handleLeave}
                />
              </div>
            );
          })}

          <div className="sb-lab-legend-gap">
            <ChartLegend
              items={[
                { color: LABEL_COLORS[0], label: 'Cheap', kind: 'box' },
                { color: LABEL_COLORS[1], label: 'Average', kind: 'box' },
                { color: LABEL_COLORS[2], label: 'Expensive', kind: 'box' },
                { color: THRESHOLD_LINE_COLOR, label: 'baseline', kind: 'line' },
                { color: THRESHOLD_LINE_COLOR, label: 'thresholds', kind: 'dash' },
              ]}
            />
          </div>
        </div>
      )}

      <ExplainBox>
        <p>
          Each bar is one hour of the day-ahead price in the zone&apos;s local time, coloured by
          the method&apos;s label: <b className="sb-lab-q-cheap">cheap</b>,{' '}
          <b className="sb-lab-q-avg">average</b>, <b className="sb-lab-q-exp">expensive</b>. The
          top chart shows the price with every method&apos;s reference level (its <i>baseline</i>{' '}
          line). In each method&apos;s chart the solid line is its baseline and the dashed lines are
          its thresholds: above the upper one = expensive, below the lower one = cheap. Dashed
          vertical lines mark strong trend switches. Hover any chart to read all methods at that
          hour.
        </p>
        <p>
          <b>Jump to</b> lists the longest stuck stretches of the first ticked method (runs of days
          that are at least 75 % one label) and the strongest trend switches of the zone.
        </p>
      </ExplainBox>
    </section>
  );
}
