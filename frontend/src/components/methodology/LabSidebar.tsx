import type { LabMethodSummary } from '../../api/methodology';
import {
  CURRENT_METHOD_ID,
  HARD_REGIONS,
  IBERIA,
  LABEL_COLORS,
  NORDICS,
  labZoneName,
  methodColor,
  pct,
  regionStuck,
} from '../../lib/methodology';
import { MethodDot, SharesBar, StatusBadge } from './LabPrimitives';

export function LabSidebar({
  methods,
  availableZones,
  onSelectZone,
  onOpenOverview,
}: {
  methods: LabMethodSummary[];
  availableZones: string[];
  onSelectZone: (zone: string) => void;
  onOpenOverview: () => void;
}) {
  const current = methods.find((m) => m.id === CURRENT_METHOD_ID);
  const availSet = new Set(availableZones);

  return (
    <div className="sb-lab-stack">
      <div className="sb-card sb-lab-card">
        <div className="sb-lab-live-head">
          <h2 className="sb-h4">Currently using</h2>
          <span className="sb-lab-live">
            <i aria-hidden="true" />
            Live
          </span>
        </div>

        {!current ? (
          <div className="sb-lab-empty">Method not found.</div>
        ) : (
          <>
            <div className="sb-lab-cur-name">
              <MethodDot color={methodColor(current.color)} large />
              <span>{current.name}</span>
            </div>
            {current.method && (
              <div className="sb-lab-muted sb-lab-small">{current.method}</div>
            )}

            {current.status === 'finished' && current.overall ? (
              <>
                <div className="sb-lab-cur-shares">
                  <SharesBar
                    share={current.overall.share}
                    colors={LABEL_COLORS}
                    title={`cheap ${pct(current.overall.share[0])} · average ${pct(current.overall.share[1])} · expensive ${pct(current.overall.share[2])}`}
                    wide
                  />
                  <div className="sb-lab-muted sb-lab-small">
                    {pct(current.overall.share[0])} cheap · {pct(current.overall.share[1])} average
                    · {pct(current.overall.share[2])} expensive
                  </div>
                </div>
                <div className="sb-lab-cstats">
                  <div className="sb-lab-cstat">
                    <div className="sb-lab-cstat-v">
                      {pct(current.overall.stuck_high + current.overall.stuck_low)}
                    </div>
                    <div className="sb-lab-cstat-l">stuck days</div>
                  </div>
                  <div className="sb-lab-cstat">
                    <div className="sb-lab-cstat-v">{pct(regionStuck(current.zones, NORDICS))}</div>
                    <div className="sb-lab-cstat-l">Nordics</div>
                  </div>
                  <div className="sb-lab-cstat">
                    <div className="sb-lab-cstat-v">{pct(regionStuck(current.zones, IBERIA))}</div>
                    <div className="sb-lab-cstat-l">Iberia</div>
                  </div>
                  <div className="sb-lab-cstat">
                    <div className="sb-lab-cstat-v">{pct(current.events?.post_up)}</div>
                    <div className="sb-lab-cstat-l">after a switch</div>
                  </div>
                </div>
              </>
            ) : (
              <div className="sb-lab-cur-shares">
                <StatusBadge status={current.status} />
              </div>
            )}
          </>
        )}

        <a
          className="sb-lab-btn-overview"
          href="/methodology/overview"
          onClick={(e) => {
            e.preventDefault();
            onOpenOverview();
          }}
        >
          Detailed overview
        </a>
      </div>

      <div className="sb-card sb-lab-card">
        <h2 className="sb-h4 sb-lab-card-title">Most complicated regions</h2>
        {HARD_REGIONS.map((region) => (
          <div key={region.name} className="sb-lab-region-block">
            <div className="sb-lab-region-name">{region.name}</div>
            {region.groups.map((group) => (
              <div key={group.country} className="sb-lab-country">
                <div className="sb-lab-country-name">{group.country}</div>
                <div className="sb-lab-zchips">
                  {group.zones
                    .filter((z) => availSet.has(z))
                    .map((z) => (
                      <button
                        key={z}
                        type="button"
                        className="sb-lab-zchip"
                        title={`Open ${labZoneName(z)} in the explorer`}
                        onClick={() => onSelectZone(z)}
                      >
                        <b>{z}</b> {labZoneName(z).replace(/^(Norway|Sweden) /, '')}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        ))}
        <div className="sb-lab-hint">
          Hydro-dominated zones where the price level jumps for days at a time, so a slow baseline
          labels whole days one colour. Click a zone to open it in the explorer.
        </div>
      </div>

      <div className="sb-card sb-lab-card">
        <h2 className="sb-h4 sb-lab-card-title">What is next?</h2>
        <div className="sb-lab-next-item">
          <span className="sb-lab-next-ico" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <div>
            <b>Forecast dashboard and traffic light</b>
            <p>
              We are preparing a forecast dashboard and a traffic light based on the 1-day-ahead
              price forecast: every hour of tomorrow gets its cheap / average / expensive light
              before the day-ahead prices are published.
            </p>
          </div>
        </div>
        <span className="sb-lab-chip sb-lab-chip-warm">
          <b>In preparation</b>
        </span>
      </div>
    </div>
  );
}
