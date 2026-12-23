import { fixed } from './format';

export const CURRENT_METHOD_ID = 'builtin-window_quantile_2d';
export const DEFAULT_VISIBLE_METHOD_IDS = [
  'builtin-window_quantile_2d',
  'builtin-sma_7d',
  'builtin-intraday_quantile',
] as const;

const DEFAULT_ORDER = new Map<string, number>(
  DEFAULT_VISIBLE_METHOD_IDS.map((id, index) => [id, index]),
);

/** Places the default featured methods first in canonical order, keeping others in their original order. */
export function orderVisibleMethods<T extends { id: string }>(methods: T[]): T[] {
  return [...methods].sort((a, b) => {
    const ai = DEFAULT_ORDER.get(a.id);
    const bi = DEFAULT_ORDER.get(b.id);
    if (ai != null && bi != null) return ai - bi;
    if (ai != null) return -1;
    if (bi != null) return 1;
    return 0;
  });
}
export const WINDOW_DAYS = [1, 3, 7, 14, 28, 56] as const;
export type WindowDays = (typeof WINDOW_DAYS)[number];

export const LABEL_NAMES = ['Cheap', 'Average', 'Expensive'] as const;
export const LABEL_COLORS = [
  'var(--color-q-green)',
  'var(--color-q-yellow)',
  'var(--color-q-red)',
] as const;

/** Fixed per-method identity colours (never blue / grey / orange, which denote the three labels). */
export const METHOD_COLORS = [
  '#9085e9',
  '#3fc28a',
  '#d55181',
  '#e3c04a',
  '#f06a5f',
  '#2ab7a9',
  '#c39bd3',
  '#b07d48',
] as const;

export function methodColor(colorIndex: number | undefined): string {
  const idx = colorIndex ?? 0;
  return METHOD_COLORS[((idx % METHOD_COLORS.length) + METHOD_COLORS.length) % METHOD_COLORS.length];
}

export const NORDICS = [
  'FI',
  'SE_1',
  'SE_2',
  'SE_3',
  'SE_4',
  'NO_1',
  'NO_2',
  'NO_3',
  'NO_4',
  'NO_5',
  'DK_1',
  'DK_2',
] as const;

export const IBERIA = ['ES', 'PT'] as const;

export const HARD_REGIONS = [
  {
    name: 'Nordics',
    groups: [
      { country: 'Norway', zones: ['NO_1', 'NO_2', 'NO_3', 'NO_4', 'NO_5'] },
      { country: 'Sweden', zones: ['SE_1', 'SE_2', 'SE_3', 'SE_4'] },
      { country: 'Finland', zones: ['FI'] },
    ],
  },
] as const;

export const LAB_ZONE_NAMES: Record<string, string> = {
  AT: 'Austria',
  BE: 'Belgium',
  BG: 'Bulgaria',
  CH: 'Switzerland',
  CZ: 'Czechia',
  DE_LU: 'Germany & Luxembourg',
  DK_1: 'Denmark West',
  DK_2: 'Denmark East',
  FR: 'France',
  GR: 'Greece',
  HR: 'Croatia',
  HU: 'Hungary',
  IE_SEM: 'Ireland & Northern Ireland',
  IT_NORD: 'Italy North',
  IT_SUD: 'Italy South',
  NL: 'Netherlands',
  PL: 'Poland',
  RO: 'Romania',
  SI: 'Slovenia',
  SK: 'Slovakia',
  ES: 'Spain',
  PT: 'Portugal',
  EE: 'Estonia',
  LT: 'Lithuania',
  LV: 'Latvia',
  FI: 'Finland',
  NO_1: 'Norway Southeast',
  NO_2: 'Norway Southwest',
  NO_3: 'Norway Central',
  NO_4: 'Norway North',
  NO_5: 'Norway West',
  SE_1: 'Sweden North',
  SE_2: 'Sweden North-Central',
  SE_3: 'Sweden South-Central',
  SE_4: 'Sweden South',
};

export function labZoneName(zone: string): string {
  return LAB_ZONE_NAMES[zone] ?? zone;
}

export function zoneRegion(zone: string): string {
  if ((NORDICS as readonly string[]).includes(zone)) return 'Nordics';
  if ((IBERIA as readonly string[]).includes(zone)) return 'Iberia';
  return '';
}

export function pct(v: number | null | undefined, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return '–';
  return `${fixed(v * 100, digits)}%`;
}

export function fmtCompact(v: number): string {
  if (Math.abs(v) >= 1000) return `${fixed(v / 1000, 1)}k`;
  return String(Math.round(v * 100) / 100);
}

export function addIsoDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function regionStuck(
  zonesMap: Record<string, { stuck_high: number | null; stuck_low: number | null }> | undefined,
  zones: readonly string[],
): number | null {
  const vals: number[] = [];
  for (const z of zones) {
    const s = zonesMap?.[z];
    if (s && s.stuck_high != null && s.stuck_low != null) {
      vals.push(s.stuck_high + s.stuck_low);
    }
  }
  return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

export function niceTicks(
  lo: number,
  hi: number,
  count = 5,
): { ticks: number[]; lo: number; hi: number } {
  const safeHi = lo === hi ? lo + 1 : hi;
  const span = safeHi - lo;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= safeHi + 1e-9; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
  }
  return {
    ticks,
    lo: Math.min(lo, Math.floor(lo / step) * step),
    hi: Math.max(safeHi, Math.ceil(safeHi / step) * step),
  };
}

export interface WindowStats {
  share: [number, number, number];
  stuck: number;
  days: number;
}

export function computeWindowStats(labels: number[], timestamps: string[]): WindowStats {
  const valid = labels.filter((v) => v >= 0);
  const total = valid.length || 1;
  const dayCounts = new Map<string, [number, number, number]>();

  for (let i = 0; i < labels.length; i++) {
    const v = labels[i];
    if (v < 0 || v > 2) continue;
    const key = timestamps[i].slice(0, 10);
    let counts = dayCounts.get(key);
    if (!counts) {
      counts = [0, 0, 0];
      dayCounts.set(key, counts);
    }
    counts[v] += 1;
  }

  let stuck = 0;
  for (const counts of dayCounts.values()) {
    const sum = counts[0] + counts[1] + counts[2];
    if (sum >= 20 && (counts[0] / sum >= 0.75 || counts[2] / sum >= 0.75)) {
      stuck += 1;
    }
  }

  return {
    share: [
      valid.filter((v) => v === 0).length / total,
      valid.filter((v) => v === 1).length / total,
      valid.filter((v) => v === 2).length / total,
    ],
    stuck,
    days: dayCounts.size,
  };
}

export function splitParagraphs(text: string | undefined): string[] {
  return String(text ?? '')
    .trim()
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

export interface LabViewState {
  zone: string;
  days: WindowDays;
  start: string | null;
  selected: string[];
}

export const labStore = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(`lab.v2.${key}`);
      return raw == null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  },
  set<T>(key: string, value: T): void {
    try {
      localStorage.setItem(`lab.v2.${key}`, JSON.stringify(value));
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
  },
};

export function loadInitialLabView(): LabViewState {
  const storedDays = labStore.get<number>('days', 3);
  const days = (WINDOW_DAYS as readonly number[]).includes(storedDays)
    ? (storedDays as WindowDays)
    : 3;
  return {
    zone: labStore.get<string>('zone', 'FI'),
    days,
    start: labStore.get<string | null>('start', null),
    selected: labStore.get<string[]>('selected', [...DEFAULT_VISIBLE_METHOD_IDS]),
  };
}

export function saveLabView(view: LabViewState): void {
  labStore.set('zone', view.zone);
  labStore.set('days', view.days);
  labStore.set('start', view.start);
  labStore.set('selected', view.selected);
}
