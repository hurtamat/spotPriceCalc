import { useMemo } from 'react';
import type { LabMethodSummary } from '../../api/methodology';
import { methodColor } from '../../lib/methodology';
import { TrendEventChart } from './LabCharts';
import { ChartLegend, ExplainBox, type TooltipState } from './LabPrimitives';

export function TrendSwitchesSection({
  visibleMethods,
  onTooltip,
}: {
  visibleMethods: LabMethodSummary[];
  onTooltip: (tip: TooltipState | null) => void;
}) {
  const withEvents = useMemo(
    () => visibleMethods.filter((m) => (m.events?.up?.length ?? 0) > 0),
    [visibleMethods],
  );

  const firstEvents = withEvents[0]?.events;

  return (
    <section className="sb-card sb-lab-card sb-lab-section-gap">
      <h2 className="sb-h4 sb-lab-card-title">Reaction to trend switches</h2>

      {!firstEvents ? (
        <div className="sb-lab-empty">No finished methods ticked.</div>
      ) : (
        <>
          <ChartLegend
            items={withEvents.map((m) => ({
              color: methodColor(m.color),
              label: m.name,
              kind: 'line' as const,
            }))}
          />
          <div className="sb-lab-ev-grid">
            <div>
              <h3 className="sb-lab-ev-title">
                After an upward switch: share labelled expensive · {firstEvents.n_up} switches
              </h3>
              <TrendEventChart
                xs={firstEvents.days}
                series={withEvents.map((m) => ({
                  id: m.id,
                  name: m.name,
                  color: methodColor(m.color),
                  values: m.events!.up,
                }))}
                onHover={(_i, head, rows, x, y) => onTooltip({ x, y, head, rows })}
                onLeave={() => onTooltip(null)}
              />
            </div>
            <div>
              <h3 className="sb-lab-ev-title">
                After a downward switch: share labelled cheap · {firstEvents.n_down} switches
              </h3>
              <TrendEventChart
                xs={firstEvents.days}
                series={withEvents.map((m) => ({
                  id: m.id,
                  name: m.name,
                  color: methodColor(m.color),
                  values: m.events!.down,
                }))}
                onHover={(_i, head, rows, x, y) => onTooltip({ x, y, head, rows })}
                onLeave={() => onTooltip(null)}
              />
            </div>
          </div>
        </>
      )}

      <ExplainBox>
        <p>
          Every strong change of the price level in any zone (the mean of the next 7 days differs
          from the mean of the previous 7 days by at least 1.5 standard deviations of the
          zone&apos;s daily price) is lined up on its first day. The lines show, day by day, the
          share of hours a method labels <b>expensive</b> after an upward switch (left) and{' '}
          <b>cheap</b> after a downward switch (right), averaged over all such switches. A method
          that adapts to the new level drops back to 30 % quickly; a slow baseline stays high for
          days and then dips below 30 % once it has caught up.
        </p>
      </ExplainBox>
    </section>
  );
}
