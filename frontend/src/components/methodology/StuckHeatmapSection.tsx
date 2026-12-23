import { useMemo } from 'react';
import type { LabMethodSummary, LabZoneMeta } from '../../api/methodology';
import { labZoneName, methodColor, pct, zoneRegion } from '../../lib/methodology';
import { ExplainBox, MethodDot } from './LabPrimitives';

function zoneStuckValue(m: LabMethodSummary | undefined, zone: string): number | null {
  const s = m?.zones?.[zone];
  if (!s || s.stuck_high == null || s.stuck_low == null) return null;
  return s.stuck_high + s.stuck_low;
}

export function StuckHeatmapSection({
  zones,
  visibleMethods,
  onPickCell,
}: {
  zones: LabZoneMeta[];
  visibleMethods: LabMethodSummary[];
  onPickCell: (zone: string, methodId: string) => void;
}) {
  const sortedZones = useMemo(() => {
    const first = visibleMethods[0];
    return zones
      .map((z) => z.zone)
      .sort((a, b) => (zoneStuckValue(first, b) ?? -1) - (zoneStuckValue(first, a) ?? -1));
  }, [zones, visibleMethods]);

  const maxVal = useMemo(() => {
    let max = 0.01;
    for (const z of sortedZones) {
      for (const m of visibleMethods) {
        const v = zoneStuckValue(m, z);
        if (v != null && v > max) max = v;
      }
    }
    return max;
  }, [sortedZones, visibleMethods]);

  return (
    <section className="sb-card sb-lab-card sb-lab-section-gap">
      <h2 className="sb-h4 sb-lab-card-title">Stuck days by zone</h2>

      {visibleMethods.length === 0 ? (
        <div className="sb-lab-empty">No finished methods ticked.</div>
      ) : (
        <div className="sb-lab-tablewrap sb-lab-stuck-scroll">
          <table className="sb-lab-table sb-lab-heat">
            <thead>
              <tr>
                <th className="sb-lab-zone-col">Zone</th>
                {visibleMethods.map((m) => (
                  <th key={m.id} className="sb-lab-num sb-lab-heat-head">
                    <span className="sb-lab-mname">
                      <MethodDot color={methodColor(m.color)} />
                      {m.name}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedZones.map((zone) => {
                const region = zoneRegion(zone);
                return (
                  <tr key={zone}>
                    <td className="sb-lab-zone-col">
                      <b>{zone}</b> {region && <span className="sb-lab-region">{region}</span>}
                      <div className="sb-lab-zname">{labZoneName(zone)}</div>
                    </td>
                    {visibleMethods.map((m) => {
                      const val = zoneStuckValue(m, zone);
                      if (val == null) {
                        return (
                          <td key={m.id} className="sb-lab-cell">
                            –
                          </td>
                        );
                      }
                      const level = Math.min(5, Math.floor((val / maxVal) * 5.999));
                      const s = m.zones![zone];
                      return (
                        <td
                          key={m.id}
                          className="sb-lab-cell sb-lab-cell-click"
                          data-heat={level}
                          title={`${m.name} · ${zone}: ${pct(s.stuck_high, 1)} of days all expensive, ${pct(s.stuck_low, 1)} all cheap`}
                          onClick={() => onPickCell(zone, m.id)}
                        >
                          {pct(val)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ExplainBox>
        <p>
          Share of days with at least 75 % of the hours in one class, per zone and method. Darker =
          more days on which the label is the same all day. Click a cell to open that zone in the
          explorer at its longest stuck stretch.
        </p>
      </ExplainBox>
    </section>
  );
}
