import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchLabMeta,
  fetchLabMethods,
  fetchLabStretches,
  type LabMeta,
  type LabMethodSummary,
} from '../../api/methodology';
import { ROUTES } from '../../config/site';
import {
  WINDOW_DAYS,
  addIsoDays,
  loadInitialLabView,
  orderVisibleMethods,
  saveLabView,
  type LabViewState,
  type WindowDays,
} from '../../lib/methodology';
import { Page } from '../Page';
import { ExplorerSection } from './ExplorerSection';
import { HoverTooltip, type TooltipState } from './LabPrimitives';
import { LabSidebar } from './LabSidebar';
import { MethodDetailView } from './MethodDetailView';
import { MethodsTable } from './MethodsTable';
import { OverviewView } from './OverviewView';
import { StuckHeatmapSection } from './StuckHeatmapSection';
import { TrendSwitchesSection } from './TrendSwitchesSection';

type LabSubRoute =
  | { kind: 'home' }
  | { kind: 'overview' }
  | { kind: 'method'; id: string };

function parseSubRoute(pathname: string, hash: string): LabSubRoute {
  const cleanPath = pathname.replace(/\/+$/, '');
  if (cleanPath === `${ROUTES.methodology}/overview`) return { kind: 'overview' };
  const methodMatch = cleanPath.match(/^\/methodology\/method\/(.+)$/);
  if (methodMatch) return { kind: 'method', id: decodeURIComponent(methodMatch[1]) };

  if (hash === '#/overview') return { kind: 'overview' };
  const hashMatch = hash.match(/^#\/method\/(.+)$/);
  if (hashMatch) return { kind: 'method', id: decodeURIComponent(hashMatch[1]) };

  return { kind: 'home' };
}

function pathForSubRoute(route: LabSubRoute): string {
  if (route.kind === 'overview') return `${ROUTES.methodology}/overview`;
  if (route.kind === 'method') return `${ROUTES.methodology}/method/${encodeURIComponent(route.id)}`;
  return ROUTES.methodology;
}

export function MethodologyPage({ initialPath }: { initialPath: string }) {
  const [subRoute, setSubRoute] = useState<LabSubRoute>(() =>
    parseSubRoute(initialPath, window.location.hash),
  );
  const [meta, setMeta] = useState<LabMeta | null>(null);
  const [methods, setMethods] = useState<LabMethodSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<LabViewState>(() => loadInitialLabView());
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const navigate = useCallback((next: LabSubRoute) => {
    setTooltip(null);
    setSubRoute(next);
    const nextUrl = pathForSubRoute(next);
    if (window.location.pathname !== nextUrl || window.location.hash) {
      window.history.pushState(null, '', nextUrl);
    }
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setTooltip(null);
      setSubRoute(parseSubRoute(window.location.pathname, window.location.hash));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (subRoute.kind === 'overview') {
      document.title = 'Detailed overview — Price levels lab — SpotSteer';
    } else if (subRoute.kind === 'method') {
      const match = methods.find((m) => m.id === subRoute.id);
      document.title = match
        ? `${match.name} — Price levels lab — SpotSteer`
        : 'Method details — Price levels lab — SpotSteer';
    } else {
      document.title = 'Price levels lab — SpotSteer';
    }
  }, [subRoute, methods]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchLabMeta(), fetchLabMethods()])
      .then(([m, list]) => {
        if (cancelled) return;
        setMeta(m);
        setMethods(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load Price levels lab data.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateView = useCallback((updater: (prev: LabViewState) => LabViewState) => {
    setView((prev) => {
      const next = updater(prev);
      saveLabView(next);
      return next;
    });
  }, []);

  const visibleMethods = useMemo(
    () =>
      orderVisibleMethods(
        methods.filter((m) => m.status === 'finished' && view.selected.includes(m.id)),
      ),
    [methods, view.selected],
  );

  const firstFinished = useMemo(() => methods.find((m) => m.status === 'finished'), [methods]);
  const availableZones = useMemo(() => meta?.zones.map((z) => z.zone) ?? [], [meta]);

  const scrollToExplorer = () => {
    requestAnimationFrame(() => {
      const el = document.getElementById('lab-explorer');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleSelectRegionZone = (zone: string) => {
    updateView((prev) => ({ ...prev, zone, start: null }));
    scrollToExplorer();
  };

  const handlePickHeatCell = async (zone: string, methodId: string) => {
    const stretches = await fetchLabStretches(methodId, zone).catch(() => []);
    if (stretches.length > 0) {
      const span = stretches[0].days;
      const days: WindowDays = WINDOW_DAYS.find((d) => d >= span + 6) ?? 56;
      const start = addIsoDays(stretches[0].start, -Math.round((days - span) / 2));
      updateView((prev) => ({ ...prev, zone, days, start }));
    } else {
      updateView((prev) => ({ ...prev, zone, start: null }));
    }
    scrollToExplorer();
  };

  return (
    <Page>
      <div className="sb-lab">
        {subRoute.kind === 'overview' ? (
          <OverviewView onBack={() => navigate({ kind: 'home' })} />
        ) : subRoute.kind === 'method' ? (
          <MethodDetailView methodId={subRoute.id} onBack={() => navigate({ kind: 'home' })} />
        ) : error ? (
          <div className="sb-card sb-lab-card">
            <div className="sb-lab-err">{error}</div>
          </div>
        ) : !meta ? (
          <div className="sb-lab-state">Loading Price levels lab…</div>
        ) : (
          <>
            <header className="sb-lab-hero">
              <h1 className="sb-h1">
                <span className="sb-accent">Cheap, average or expensive</span>: which hours really
                are?
              </h1>
              <p className="sb-lede">
                Built by the SpotSteer founders to compare statistical approaches to one question:
                which hours are relatively cheap, and which relatively expensive?
              </p>
              <div className="sb-lab-figures">
                <div>
                  <div className="sb-lab-fig-v">{methods.length}</div>
                  <div className="sb-lab-fig-l">methods</div>
                </div>
                <div>
                  <div className="sb-lab-fig-v">{meta.zones.length}</div>
                  <div className="sb-lab-fig-l">zones</div>
                </div>
                <div>
                  <div className="sb-lab-fig-v">
                    {firstFinished?.overall
                      ? `${(firstFinished.overall.hours / 1e6).toFixed(2)}M`
                      : '–'}
                  </div>
                  <div className="sb-lab-fig-l">hours labelled per method</div>
                </div>
                <div>
                  <div className="sb-lab-fig-v">
                    {firstFinished?.events
                      ? firstFinished.events.n_up + firstFinished.events.n_down
                      : '–'}
                  </div>
                  <div className="sb-lab-fig-l">trend switches studied</div>
                </div>
              </div>
            </header>

            <div className="sb-lab-top-grid">
              <MethodsTable
                methods={methods}
                selected={view.selected}
                onToggleMethod={(id, checked) =>
                  updateView((prev) => ({
                    ...prev,
                    selected: checked
                      ? [...new Set([...prev.selected, id])]
                      : prev.selected.filter((s) => s !== id),
                  }))
                }
                onToggleMany={(ids, checked) =>
                  updateView((prev) => ({
                    ...prev,
                    selected: checked
                      ? [...new Set([...prev.selected, ...ids])]
                      : prev.selected.filter((s) => !ids.includes(s)),
                  }))
                }
                onOpenMethod={(id) => navigate({ kind: 'method', id })}
              />

              <LabSidebar
                methods={methods}
                availableZones={availableZones}
                onSelectZone={handleSelectRegionZone}
                onOpenOverview={() => navigate({ kind: 'overview' })}
              />
            </div>

            <ExplorerSection
              zones={meta.zones}
              zone={view.zone}
              days={view.days}
              start={view.start}
              visibleMethods={visibleMethods}
              onChangeZone={(zone) => updateView((prev) => ({ ...prev, zone, start: null }))}
              onChangeDays={(days) => updateView((prev) => ({ ...prev, days }))}
              onChangeStart={(start) => updateView((prev) => ({ ...prev, start }))}
              onJumpWindow={(start, days) =>
                updateView((prev) => ({ ...prev, start, days: days ?? prev.days }))
              }
              onTooltip={setTooltip}
            />

            <TrendSwitchesSection visibleMethods={visibleMethods} onTooltip={setTooltip} />

            <StuckHeatmapSection
              zones={meta.zones}
              visibleMethods={visibleMethods}
              onPickCell={handlePickHeatCell}
            />

            <a className="sb-back" href={ROUTES.home}>
              Back to SpotSteer
            </a>
          </>
        )}

        <HoverTooltip tip={tooltip} onClear={() => setTooltip(null)} />
      </div>
    </Page>
  );
}
