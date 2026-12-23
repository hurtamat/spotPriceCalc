import { pad2 } from '../lib/format';

/** Single base URL for all Price levels lab static JSON files. Override with VITE_METHODOLOGY_DATA_BASE_URL (e.g. Azure Blob later). */
export const METHODOLOGY_DATA_BASE = (
  import.meta.env.VITE_METHODOLOGY_DATA_BASE_URL ?? '/methodology-data'
).replace(/\/+$/, '');

export interface LabSwitch {
  day: string;
  dir: 'up' | 'down';
  score: number;
  jump: number;
}

export interface LabZoneMeta {
  zone: string;
  tz: string;
  start: string;
  end: string;
  switches: LabSwitch[];
}

export interface LabMeta {
  zones: LabZoneMeta[];
  switch_min_score?: number;
  stuck_share?: number;
}

export interface LabZoneMetrics {
  hours: number;
  coverage?: number;
  share: [number, number, number];
  days_with_low_and_high: number;
  changes_per_day: number;
  stuck_high: number | null;
  stuck_low: number | null;
  mean_price?: [number, number, number];
  seconds?: number;
}

export interface LabEvents {
  up: number[];
  down: number[];
  n_up: number;
  n_down: number;
  days: number[];
  post_up: number | null;
  post_down: number | null;
}

export interface LabOverall {
  hours: number;
  share: [number, number, number];
  days_with_low_and_high: number;
  changes_per_day: number;
  stuck_high: number;
  stuck_low: number;
}

export interface LabMethodSummary {
  id: string;
  name: string;
  builtin?: boolean;
  order?: number;
  color?: number;
  submitted?: string;
  sha256?: string;
  method?: string;
  description?: string;
  status: string;
  error?: string | null;
  progress?: { zone?: string; done?: number; total?: number };
  overall?: LabOverall;
  events?: LabEvents;
  lines?: string[];
  elapsed_s?: number;
  zones?: Record<string, LabZoneMetrics>;
}

export interface LabMethodDetail extends LabMethodSummary {
  code?: string;
  traceback?: string | null;
  log?: string;
  analysis?: {
    warnings?: string[];
  };
}

export interface LabStretch {
  start: string;
  end: string;
  days: number;
  cls: 'high' | 'low';
}

export interface LabWindowMethod {
  label: number[];
  lines: Record<string, (number | null)[]>;
}

export interface LabWindow {
  zone: string;
  tz: string;
  start: string;
  days: number;
  t: string[];
  price: (number | null)[];
  methods: Record<string, LabWindowMethod>;
}

type RawLine =
  | { kind: 'h'; data: (number | null)[] }
  | { kind: 'd'; data: (number | null)[] }
  | { kind: 'o'; of: string; c: number };

interface RawZonePayload {
  zone: string;
  tz: string;
  t0: number;
  n: number;
  scale: number;
  lineScale?: number;
  price: (number | null)[];
  days: [string, number][];
  tzTrans: [number, number][];
  methods: Record<string, { label: string; lines: Record<string, RawLine> }>;
}

interface DecodedZone {
  zone: string;
  tz: string;
  t0: number;
  n: number;
  days: [string, number][];
  tzTrans: [number, number][];
  dayIndex: Map<string, number>;
  priceV: (number | null)[];
  methods: Record<string, { label: string; lines: Record<string, (number | null)[]> }>;
}

const jsonCache = new Map<string, Promise<unknown>>();
const zoneCache = new Map<string, Promise<DecodedZone>>();

function fetchCachedJson<T>(relativePath: string): Promise<T> {
  if (!jsonCache.has(relativePath)) {
    const promise = fetch(`${METHODOLOGY_DATA_BASE}/${relativePath}`).then((r) => {
      if (!r.ok) throw new Error(`${relativePath}: ${r.status} ${r.statusText}`);
      return r.json() as Promise<unknown>;
    });
    promise.catch(() => jsonCache.delete(relativePath));
    jsonCache.set(relativePath, promise);
  }
  return jsonCache.get(relativePath) as Promise<T>;
}

function undelta(arr: (number | null)[], scale: number): (number | null)[] {
  let last = 0;
  return arr.map((d) => {
    if (d == null) return null;
    last += d;
    return last / scale;
  });
}

async function fetchDecodedZone(zone: string): Promise<DecodedZone> {
  const existing = zoneCache.get(zone);
  if (existing) return existing;

  const promise = (async () => {
    const res = await fetch(`${METHODOLOGY_DATA_BASE}/zones/${encodeURIComponent(zone)}.json.gz`);
    if (!res.ok) throw new Error(`zone ${zone}: ${res.status} ${res.statusText}`);
    const buf = new Uint8Array(await res.arrayBuffer());

    let text: string;
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
      const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
      text = await new Response(stream).text();
    } else {
      text = new TextDecoder().decode(buf);
    }

    const raw = JSON.parse(text) as RawZonePayload;
    const lineScale = raw.lineScale || raw.scale;
    const priceV = undelta(raw.price, raw.scale);
    const dayIndex = new Map(raw.days.map(([d], i) => [d, i]));
    const dayOf = new Int32Array(raw.n);
    raw.days.forEach(([, st], i) => {
      const end = i + 1 < raw.days.length ? raw.days[i + 1][1] : raw.n;
      dayOf.fill(i, st, end);
    });

    const methods: DecodedZone['methods'] = {};
    for (const [mid, m] of Object.entries(raw.methods)) {
      const decoded: Record<string, (number | null)[]> = {};
      for (const [k, line] of Object.entries(m.lines)) {
        if (line.kind === 'h') {
          decoded[k] = undelta(line.data, lineScale);
        } else if (line.kind === 'd') {
          decoded[k] = Array.from(dayOf, (di) => {
            const v = line.data[di];
            return v == null ? null : v / lineScale;
          });
        }
      }
      for (const [k, line] of Object.entries(m.lines)) {
        if (line.kind === 'o') {
          decoded[k] = (decoded[line.of] ?? []).map((v) => (v == null ? null : v + line.c));
        }
      }
      methods[mid] = {
        label: m.label,
        lines: Object.fromEntries(Object.keys(m.lines).map((k) => [k, decoded[k]])),
      };
    }

    return {
      zone: raw.zone,
      tz: raw.tz,
      t0: raw.t0,
      n: raw.n,
      days: raw.days,
      tzTrans: raw.tzTrans,
      dayIndex,
      priceV,
      methods,
    };
  })();

  promise.catch(() => zoneCache.delete(zone));
  zoneCache.set(zone, promise);
  return promise;
}

export function fetchLabMeta(): Promise<LabMeta> {
  return fetchCachedJson<LabMeta>('meta.json');
}

export function fetchLabMethods(): Promise<LabMethodSummary[]> {
  return fetchCachedJson<LabMethodSummary[]>('methods.json');
}

export function fetchLabMethodDetail(id: string): Promise<LabMethodDetail> {
  return fetchCachedJson<LabMethodDetail>(`method/${encodeURIComponent(id)}.json`);
}

export async function fetchLabStretches(methodId: string, zone: string): Promise<LabStretch[]> {
  const byZone = await fetchCachedJson<Record<string, LabStretch[]>>(
    `stretches/${encodeURIComponent(methodId)}.json`,
  );
  return byZone[zone] ?? [];
}

export async function fetchLabWindow(
  zone: string,
  start: string,
  days: number,
  methodIds: string[],
): Promise<LabWindow> {
  const z = await fetchDecodedZone(zone);
  const clampedDays = Math.max(1, Math.min(days || 14, 120));

  let i0 = z.dayIndex.get(start);
  if (i0 == null) i0 = Math.max(0, z.days.findIndex(([d]) => d >= start));
  if (i0 < 0) i0 = Math.max(0, z.days.length - clampedDays);

  const a = z.days[i0][1];
  const b = i0 + clampedDays < z.days.length ? z.days[i0 + clampedDays][1] : z.n;

  const t: string[] = [];
  let ti = 0;
  for (let i = a; i < b; i++) {
    while (ti + 1 < z.tzTrans.length && z.tzTrans[ti + 1][0] <= i) ti++;
    const d = new Date(z.t0 + i * 3600e3 + z.tzTrans[ti][1] * 60e3);
    t.push(
      `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`,
    );
  }

  const methods: Record<string, LabWindowMethod> = {};
  for (const mid of methodIds) {
    const m = z.methods[mid];
    if (!m) continue;
    const label: number[] = [];
    for (let i = a; i < b; i++) {
      const ch = m.label[i];
      label.push(ch === 'x' ? -1 : Number(ch));
    }
    methods[mid] = {
      label,
      lines: Object.fromEntries(Object.entries(m.lines).map(([k, v]) => [k, v.slice(a, b)])),
    };
  }

  return {
    zone: z.zone,
    tz: z.tz,
    start: z.days[i0][0],
    days: clampedDays,
    t,
    price: z.priceV.slice(a, b),
    methods,
  };
}
