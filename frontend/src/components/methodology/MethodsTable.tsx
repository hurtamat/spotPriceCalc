import { useEffect, useMemo, useRef, useState } from 'react';
import type { LabMethodSummary } from '../../api/methodology';
import {
  IBERIA,
  LABEL_COLORS,
  NORDICS,
  methodColor,
  pct,
  regionStuck,
} from '../../lib/methodology';
import { ExplainBox, MethodDot, SharesBar, StatusBadge } from './LabPrimitives';

export function MethodsTable({
  methods,
  selected,
  onToggleMethod,
  onToggleMany,
  onOpenMethod,
}: {
  methods: LabMethodSummary[];
  selected: string[];
  onToggleMethod: (id: string, checked: boolean) => void;
  onToggleMany: (ids: string[], checked: boolean) => void;
  onOpenMethod: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const allRef = useRef<HTMLInputElement>(null);

  const ordered = useMemo(
    () =>
      [...methods].sort((a, b) =>
        a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }),
      ),
    [methods],
  );

  const trimmed = query.trim().toLowerCase();
  const matching = useMemo(
    () =>
      ordered.filter(
        (m) => !trimmed || `${m.name} ${m.method ?? ''}`.toLowerCase().includes(trimmed),
      ),
    [ordered, trimmed],
  );

  const finishedMatching = useMemo(
    () => matching.filter((m) => m.status === 'finished'),
    [matching],
  );
  const checkedCount = finishedMatching.filter((m) => selected.includes(m.id)).length;
  const allChecked = finishedMatching.length > 0 && checkedCount === finishedMatching.length;
  const someChecked = checkedCount > 0 && checkedCount < finishedMatching.length;

  useEffect(() => {
    if (allRef.current) {
      allRef.current.indeterminate = someChecked;
    }
  }, [someChecked]);

  return (
    <div className="sb-card sb-lab-card sb-lab-mcard">
      <h2 className="sb-h4 sb-lab-card-title">Methods</h2>

      {ordered.length === 0 ? (
        <div className="sb-lab-empty">Starting the built-in methods…</div>
      ) : (
        <div className="sb-lab-mtable">
          <div className="sb-lab-msearch">
            <input
              type="search"
              className="sb-lab-search-input"
              placeholder="Search methods…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
            <span className="sb-lab-muted sb-lab-small">
              {trimmed ? `${matching.length} of ${ordered.length}` : `${ordered.length} methods`}
            </span>
          </div>

          <div className="sb-lab-tablewrap sb-lab-mscroll">
            <table className="sb-lab-table">
              <thead>
                <tr>
                  <th>
                    <label
                      className="sb-lab-mcheck sb-lab-mall"
                      title="Tick or untick every method in the list (only those matching the search)"
                    >
                      <input
                        ref={allRef}
                        type="checkbox"
                        checked={allChecked}
                        disabled={finishedMatching.length === 0}
                        onChange={(e) =>
                          onToggleMany(
                            finishedMatching.map((m) => m.id),
                            e.target.checked,
                          )
                        }
                      />
                      All · method
                    </label>
                  </th>
                  <th>Cheap · Avg · Exp</th>
                  <th
                    className="sb-lab-num"
                    title="Days with ≥ 75 % of hours in one class, all zones"
                  >
                    Stuck days
                  </th>
                  <th className="sb-lab-num">Nordics</th>
                  <th className="sb-lab-num">Iberia</th>
                  <th
                    className="sb-lab-num"
                    title="Share expensive in the 7 days after an upward switch (cheap after a downward one); 30 % = no bias"
                  >
                    After a switch
                  </th>
                </tr>
              </thead>
              <tbody>
                {matching.map((m) => {
                  const fin = m.status === 'finished';
                  const o = m.overall;
                  const ev = m.events;
                  const color = methodColor(m.color);
                  const checked = selected.includes(m.id);

                  return (
                    <tr key={m.id}>
                      <td>
                        <label className="sb-lab-mcheck">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!fin}
                            onChange={(e) => onToggleMethod(m.id, e.target.checked)}
                          />
                          <MethodDot color={color} />
                          <b>{m.name}</b>
                        </label>
                        {m.method && (
                          <div className="sb-lab-muted sb-lab-small sb-lab-mindent">{m.method}</div>
                        )}
                        <div className="sb-lab-mindent">
                          <a
                            className="sb-lab-small sb-text-link"
                            href={`/methodology/method/${encodeURIComponent(m.id)}`}
                            onClick={(e) => {
                              e.preventDefault();
                              onOpenMethod(m.id);
                            }}
                          >
                            Details{m.builtin ? ' · built-in' : ''}
                          </a>
                        </div>
                      </td>
                      <td>
                        {fin && o ? (
                          <>
                            <SharesBar
                              share={o.share}
                              colors={LABEL_COLORS}
                              title={`cheap ${pct(o.share[0])} · average ${pct(o.share[1])} · expensive ${pct(o.share[2])}`}
                            />
                            <div className="sb-lab-muted sb-lab-small">
                              {o.share.map((v) => pct(v)).join(' · ')}
                            </div>
                          </>
                        ) : (
                          <>
                            <StatusBadge status={m.status} />
                            {m.status === 'running' && (
                              <div className="sb-lab-hint">
                                {m.progress?.zone ?? ''} {m.progress?.done ?? 0}/
                                {m.progress?.total ?? '…'}
                              </div>
                            )}
                            {m.error && (
                              <div className="sb-lab-err">{m.error.slice(0, 160)}</div>
                            )}
                          </>
                        )}
                      </td>
                      <td className="sb-lab-num">
                        {fin && o ? pct(o.stuck_high + o.stuck_low) : '–'}
                      </td>
                      <td className="sb-lab-num">{fin ? pct(regionStuck(m.zones, NORDICS)) : '–'}</td>
                      <td className="sb-lab-num">{fin ? pct(regionStuck(m.zones, IBERIA)) : '–'}</td>
                      <td className="sb-lab-num">
                        {fin && ev?.post_up != null ? pct(ev.post_up) : '–'}
                        <div className="sb-lab-muted sb-lab-small">
                          {fin && ev?.post_down != null ? `${pct(ev.post_down)} cheap` : ''}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {matching.length === 0 && (
              <div className="sb-lab-empty">No method matches the search.</div>
            )}
          </div>
        </div>
      )}

      <ExplainBox>
        <dl className="sb-lab-dl">
          <dt>Tick boxes</dt>
          <dd>
            Tick the methods to compare in the charts below. Every method has a fixed colour. The
            box next to &quot;All&quot; ticks or unticks every method in the list (only those
            matching the search).
          </dd>
          <dt>Cheap · Avg · Exp</dt>
          <dd>
            Share of all labelled hours (all zones) in each class. A method built on 0.3 / 0.7
            quantiles gives about 30 / 40 / 30 %.
          </dd>
          <dt>Stuck days</dt>
          <dd>
            Share of days on which at least 75 % of the hours carry the same label: a day that is
            almost all &quot;expensive&quot; or all &quot;cheap&quot;, so the label says nothing
            about which hours of that day to use. Shown for all zones, the Nordics (FI, SE, NO, DK)
            and Iberia (ES, PT). Lower = the labels keep their meaning within the day.
          </dd>
          <dt>After a switch</dt>
          <dd>
            Average share of hours labelled expensive in the 7 days after the price level jumps up
            (and cheap after it drops). 30 % = the method is not thrown off by the jump; 80 % = it
            labels almost everything expensive for a week.
          </dd>
        </dl>
      </ExplainBox>
    </div>
  );
}
