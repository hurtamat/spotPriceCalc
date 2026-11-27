/* Price levels lab - vanilla JS, hand-drawn SVG charts (same look as the forecast UI). */
const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const tip = $("#tip");
const NS = "http://www.w3.org/2000/svg";
let META = null, METHODS = [], pollTimer = null;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const pct = (v, d = 0) => v == null || !isFinite(v) ? "–" : (v * 100).toFixed(d) + "%";
const fmtCompact = (v) => Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + "k" : String(Math.round(v * 100) / 100);
const LABEL_TXT = ["Cheap", "Average", "Expensive"];
const labelColors = () => [css("--cheap"), css("--average"), css("--expensive")];
/* method identity colours: fixed per method (assigned at upload), never blue / grey / orange (those are the labels) */
const M_COLORS = ["#9085e9", "#3fc28a", "#d55181", "#e3c04a", "#f06a5f", "#2ab7a9", "#c39bd3", "#b07d48"];
const mColor = (m) => M_COLORS[(m.color ?? 0) % M_COLORS.length];
const NORDICS = ["FI", "SE_1", "SE_2", "SE_3", "SE_4", "NO_1", "NO_2", "NO_3", "NO_4", "NO_5", "DK_1", "DK_2"];
const IBERIA = ["ES", "PT"];
const ZONE_NAMES = {
  AT: "Austria", BE: "Belgium", BG: "Bulgaria", CH: "Switzerland", CZ: "Czechia", DE_LU: "Germany & Luxembourg",
  DK_1: "Denmark West", DK_2: "Denmark East", FR: "France", GR: "Greece", HR: "Croatia", HU: "Hungary",
  IE_SEM: "Ireland & Northern Ireland", IT_NORD: "Italy North", IT_SUD: "Italy South", NL: "Netherlands", PL: "Poland",
  RO: "Romania", SI: "Slovenia", SK: "Slovakia", ES: "Spain", PT: "Portugal", EE: "Estonia", LT: "Lithuania", LV: "Latvia",
  FI: "Finland", NO_1: "Norway Southeast", NO_2: "Norway Southwest", NO_3: "Norway Central", NO_4: "Norway North",
  NO_5: "Norway West", SE_1: "Sweden North", SE_2: "Sweden North-Central", SE_3: "Sweden South-Central", SE_4: "Sweden South",
};
const zoneName = (z) => ZONE_NAMES[z] || z;
const statusBadge = (s) => `<span class="status ${esc(s)}"><i></i>${esc(s)}</span>`;
const descHtml = (text) => String(text || "").trim().split(/\n\s*\n/).map((p) => `<p>${esc(p.replace(/\s*\n\s*/g, " "))}</p>`).join("");

/* Static mode: a published snapshot (labels/export_static.py) has <meta name="lab-data" content="data/">
   and answers every API path from pre-computed files instead of labels/server.py. */
const STATIC = document.querySelector('meta[name="lab-data"]')?.content || null;
const staticCache = new Map();
const staticJson = (file) => {
  if (!staticCache.has(file)) {
    staticCache.set(file, fetch(STATIC + file).then((r) => {
      if (!r.ok) throw new Error(`${file}: ${r.status} ${r.statusText}`);
      return r.json();
    }));
  }
  return staticCache.get(file);
};
/* data/zones/<zone>.json.gz: gzip JSON, unpacked here (DecompressionStream) unless the server already did */
const zoneCache = new Map();
function staticZone(zone) {
  if (!zoneCache.has(zone)) {
    zoneCache.set(zone, (async () => {
      const r = await fetch(`${STATIC}zones/${encodeURIComponent(zone)}.json.gz`);
      if (!r.ok) throw new Error(`zone ${zone}: ${r.status} ${r.statusText}`);
      const buf = new Uint8Array(await r.arrayBuffer());
      let text;
      if (buf[0] === 0x1f && buf[1] === 0x8b) {
        const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
        text = await new Response(stream).text();
      } else text = new TextDecoder().decode(buf);
      const z = JSON.parse(text);
      const undelta = (a, sc) => { let last = 0; return a.map((d) => d == null ? null : (last += d) / sc); };
      const ls = z.lineScale || z.scale;
      z.priceV = undelta(z.price, z.scale);
      z.dayIndex = new Map(z.days.map(([d], i) => [d, i]));
      z.dayOf = new Int32Array(z.n);                       // local-day number of every hour
      z.days.forEach(([, st], i) => { const end = i + 1 < z.days.length ? z.days[i + 1][1] : z.n; z.dayOf.fill(i, st, end); });
      for (const m of Object.values(z.methods)) {
        const raw = m.lines;
        const decoded = {};
        for (const [k, l] of Object.entries(raw)) {          // hourly (delta-coded) and per-day lines first
          if (l.kind === "h") decoded[k] = undelta(l.data, ls);
          else if (l.kind === "d") decoded[k] = Array.from(z.dayOf, (di) => l.data[di] == null ? null : l.data[di] / ls);
        }
        for (const [k, l] of Object.entries(raw)) {          // then lines stored as baseline + fixed offset
          if (l.kind === "o") decoded[k] = (decoded[l.of] || []).map((v) => v == null ? null : v + l.c);
        }
        m.lines = Object.fromEntries(Object.keys(raw).map((k) => [k, decoded[k]]));
      }
      return z;
    })());
  }
  return zoneCache.get(zone);
}
const pad2 = (v) => String(v).padStart(2, "0");
async function staticWindow(q) {
  const z = await staticZone(q.get("zone"));
  const days = Math.max(1, Math.min(+q.get("days") || 14, 120));
  let i0 = z.dayIndex.get(q.get("start"));
  if (i0 == null) i0 = Math.max(0, z.days.findIndex(([d]) => d >= (q.get("start") || "")));
  if (i0 < 0) i0 = Math.max(0, z.days.length - days);
  const a = z.days[i0][1], b = i0 + days < z.days.length ? z.days[i0 + days][1] : z.n;
  const t = [];
  let ti = 0;
  for (let i = a; i < b; i++) {
    while (ti + 1 < z.tzTrans.length && z.tzTrans[ti + 1][0] <= i) ti++;
    const d = new Date(z.t0 + i * 3600e3 + z.tzTrans[ti][1] * 60e3);
    t.push(`${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`);
  }
  const out = { zone: z.zone, tz: z.tz, start: z.days[i0][0], days, t, price: z.priceV.slice(a, b), methods: {} };
  for (const mid of (q.get("m") || "").split(",").filter(Boolean)) {
    const m = z.methods[mid];
    if (!m) continue;
    const lab = [];
    for (let i = a; i < b; i++) { const c = m.label[i]; lab.push(c === "x" ? -1 : +c); }
    out.methods[mid] = { label: lab, lines: Object.fromEntries(Object.entries(m.lines).map(([k, v]) => [k, v.slice(a, b)])) };
  }
  return out;
}
async function staticApi(path, opts) {
  if (opts && opts.method && opts.method !== "GET") throw new Error("Not available in the published snapshot.");
  const u = new URL(path, location.origin), p = u.pathname, q = u.searchParams;
  if (p === "/api/meta") return staticJson("meta.json");
  if (p === "/api/methods") return staticJson("methods.json");
  if (p === "/api/stretches") return (await staticJson(`stretches/${q.get("m")}.json`))[q.get("zone")] || [];
  if (p === "/api/window") return staticWindow(q);
  const m = p.match(/^\/api\/methods\/([^/]+)$/);
  if (m) return staticJson(`method/${decodeURIComponent(m[1])}.json`);
  throw new Error(`Not available in the published snapshot: ${p}`);
}

async function api(path, opts) {
  if (STATIC) return staticApi(path, opts);
  const r = await fetch(path, opts);
  const ct = r.headers.get("content-type") || "";
  const body = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw Object.assign(new Error(body.error || r.statusText), { body });
  return body;
}

/* ------------------------------------------------------------------ state (kept across reloads) */
const store = {
  get(k, d) { try { const v = localStorage.getItem("lab." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("lab." + k, JSON.stringify(v)); } catch {} },
};
const view = { zone: store.get("zone", "FI"), days: store.get("days", 14), start: store.get("start", null), hidden: store.get("hidden", []) };
const saveView = () => { for (const k of ["zone", "days", "start", "hidden"]) store.set(k, view[k]); };
const visible = () => METHODS.filter((m) => m.status === "finished" && !view.hidden.includes(m.id));

/* ------------------------------------------------------------------ tooltip + svg helpers */
function showTip(evt, head, rows) {
  tip.innerHTML = `<div class="h">${esc(head)}</div>` + rows.map(([c, l, v]) =>
    `<div class="r"><span>${c ? `<i style="background:${c}"></i>` : ""}${esc(l)}</span><b>${esc(v)}</b></div>`).join("");
  tip.hidden = false;
  const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
  let x = evt.clientX + pad, y = evt.clientY + pad;
  if (x + w > innerWidth - 8) x = evt.clientX - w - pad;
  if (y + h > innerHeight - 8) y = evt.clientY - h - pad;
  tip.style.left = x + "px"; tip.style.top = y + "px";
}
const hideTip = () => { tip.hidden = true; };
function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}
function niceTicks(lo, hi, n = 5) {
  if (lo === hi) hi = lo + 1;
  const span = hi - lo, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
  const t = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) t.push(Math.round(v * 1e6) / 1e6);
  return { ticks: t, lo: Math.min(lo, Math.floor(lo / step) * step), hi: Math.max(hi, Math.ceil(hi / step) * step) };
}
function svgFrame(host, height, m) {
  host.innerHTML = "";
  const W = Math.max(host.clientWidth, 280);
  const svg = el("svg", { class: "chart", viewBox: `0 0 ${W} ${height}`, width: W, height }, host);
  return { svg, W, H: height, x0: m.l, x1: W - m.r, y0: height - m.b, y1: m.t };
}
function yAxis(f, lo, hi, fmt = fmtCompact) {
  const { ticks, lo: L, hi: Hh } = niceTicks(lo, hi);
  const y = (v) => f.y0 - (v - L) / (Hh - L) * (f.y0 - f.y1);
  for (const t of ticks) {
    el("line", { class: t === 0 ? "axisl" : "gridl", x1: f.x0, x2: f.x1, y1: y(t), y2: y(t) }, f.svg);
    el("text", { x: f.x0 - 8, y: y(t) + 4, "text-anchor": "end" }, f.svg).textContent = fmt(t);
  }
  return y;
}
const linePath = (vals, x, y) => {
  let d = "";
  vals.forEach((v, i) => { if (v != null) d += (d && vals[i - 1] != null ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); });
  return d;
};
function legend(items) {
  return `<div class="legend">${items.map(([c, l, kind]) => `<span><i class="${kind === "box" ? "box" : ""}" style="background:${c}${kind === "dash" ? ";background:repeating-linear-gradient(90deg," + c + " 0 4px,transparent 4px 7px)" : ""}"></i>${esc(l)}</span>`).join("")}</div>`;
}

/* hourly time chart: optional coloured bars (price per hour) + lines. Returns a hover handle so several charts
   can share one crosshair. opts: {height, yDomain:[lo,hi], bars:{values, colors[]}, lines:[{values,color,dash,width}], marks:[i]} */
function hourChart(host, t, opts) {
  const f = svgFrame(host, opts.height || 170, { l: 48, r: 12, t: 8, b: 22 });
  const y = yAxis(f, opts.yDomain[0], opts.yDomain[1]);
  const n = t.length, band = (f.x1 - f.x0) / Math.max(1, n);
  const xc = (i) => f.x0 + band * (i + 0.5);
  // day ticks at local midnight
  const dayIdx = t.map((s, i) => s.endsWith("00:00") ? i : -1).filter((i) => i >= 0);
  const every = Math.ceil(dayIdx.length / Math.max(1, Math.floor((f.x1 - f.x0) / 64)));
  dayIdx.forEach((i, k) => {
    el("line", { class: "gridl", x1: f.x0 + band * i, x2: f.x0 + band * i, y1: f.y1, y2: f.y0 }, f.svg);
    if (k % every === 0) {
      const d = new Date(t[i].slice(0, 10) + "T12:00:00Z");
      el("text", { x: f.x0 + band * i + 3, y: f.y0 + 15 }, f.svg).textContent =
        d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
    }
  });
  // short windows: hour labels between the day labels (every 3 h for 1 day, every 6 h for up to 3 days)
  if (n <= 80) {
    const step = band * 3 >= 40 ? 3 : 6;
    t.forEach((s, i) => {
      const h = +s.slice(11, 13);
      if (h === 0 || h % step || s.slice(14, 16) !== "00") return;
      el("text", { x: f.x0 + band * i, y: f.y0 + 15, "text-anchor": "middle", style: "fill:var(--text-muted);opacity:.75" }, f.svg).textContent = s.slice(11, 16);
    });
  }
  for (const i of opts.marks || []) {
    el("line", { x1: f.x0 + band * i, x2: f.x0 + band * i, y1: f.y1, y2: f.y0, stroke: css("--text-muted"), "stroke-width": 1.2, "stroke-dasharray": "4 4" }, f.svg);
  }
  if (opts.bars) {
    const gap = band >= 4 ? Math.min(2, band * 0.25) : 0, bw = Math.max(0.6, band - gap);
    const y0 = y(Math.max(opts.yDomain[0], Math.min(0, opts.yDomain[1])));
    const groups = {};
    opts.bars.values.forEach((v, i) => {
      if (v == null) return;
      const c = opts.bars.colors[i] || css("--axis");
      const top = Math.min(y(v), y0), h = Math.max(0.8, Math.abs(y(v) - y0));
      (groups[c] = groups[c] || []).push(`M${(f.x0 + band * i + gap / 2).toFixed(2)},${top.toFixed(1)}h${bw.toFixed(2)}v${h.toFixed(1)}h${(-bw).toFixed(2)}Z`);
    });
    for (const [c, ds] of Object.entries(groups)) el("path", { d: ds.join(""), fill: c }, f.svg);
  }
  for (const l of opts.lines || []) {
    el("path", { d: linePath(l.values, xc, y), fill: "none", stroke: l.color, "stroke-width": l.width || 2,
      "stroke-linejoin": "round", "stroke-dasharray": l.dash || "", opacity: l.opacity ?? 1 }, f.svg);
  }
  const cross = el("line", { y1: f.y1, y2: f.y0, stroke: css("--text-secondary"), "stroke-width": 1, visibility: "hidden" }, f.svg);
  const hit = el("rect", { x: f.x0, y: f.y1, width: f.x1 - f.x0, height: f.y0 - f.y1, fill: "transparent" }, f.svg);
  const index = (e) => {
    const box = f.svg.getBoundingClientRect();
    const px = (e.clientX - box.left) * (f.W / box.width);
    return Math.max(0, Math.min(n - 1, Math.floor((px - f.x0) / band)));
  };
  return {
    hit, index,
    show(i) { cross.setAttribute("x1", xc(i)); cross.setAttribute("x2", xc(i)); cross.setAttribute("visibility", "visible"); },
    hide() { cross.setAttribute("visibility", "hidden"); },
  };
}
/* one crosshair + tooltip across several hour charts */
function syncHover(charts, tipFor) {
  for (const c of charts) {
    c.hit.addEventListener("mousemove", (e) => { const i = c.index(e); charts.forEach((o) => o.show(i)); const [h, rows] = tipFor(i); showTip(e, h, rows); });
    c.hit.addEventListener("mouseleave", () => { charts.forEach((o) => o.hide()); hideTip(); });
  }
}

/* small multi-line chart over a numeric x (trend-switch study) */
function eventChart(host, xs, series, { height = 250, ref = 0.3 } = {}) {
  const f = svgFrame(host, height, { l: 44, r: 12, t: 10, b: 26 });
  const y = yAxis(f, 0, 1, (v) => Math.round(v * 100) + "%");
  const x = (i) => f.x0 + i / (xs.length - 1) * (f.x1 - f.x0);
  xs.forEach((d, i) => { if (d % 7 === 0) {
    el("text", { x: x(i), y: f.y0 + 16, "text-anchor": "middle" }, f.svg).textContent = d === 0 ? "switch" : (d > 0 ? "+" : "") + d + " d";
  } });
  el("line", { x1: x(xs.indexOf(0)), x2: x(xs.indexOf(0)), y1: f.y1, y2: f.y0, stroke: css("--text-muted"), "stroke-dasharray": "4 4" }, f.svg);
  el("line", { x1: f.x0, x2: f.x1, y1: y(ref), y2: y(ref), stroke: css("--text-muted"), "stroke-dasharray": "2 4" }, f.svg);
  el("text", { x: f.x0 + 4, y: y(ref) - 5 }, f.svg).textContent = "30 % = no bias";
  for (const s of series) {
    el("path", { d: linePath(s.values, x, y), fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round" }, f.svg);
  }
  const cross = el("line", { y1: f.y1, y2: f.y0, stroke: css("--axis"), visibility: "hidden" }, f.svg);
  const dots = series.map((s) => el("circle", { r: 4, fill: s.color, stroke: css("--surface-1"), "stroke-width": 2, visibility: "hidden" }, f.svg));
  const hit = el("rect", { x: f.x0, y: f.y1, width: f.x1 - f.x0, height: f.y0 - f.y1, fill: "transparent" }, f.svg);
  hit.addEventListener("mousemove", (e) => {
    const box = f.svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(xs.length - 1, Math.round(((e.clientX - box.left) * (f.W / box.width) - f.x0) / (f.x1 - f.x0) * (xs.length - 1))));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    series.forEach((s, j) => { dots[j].setAttribute("cx", x(i)); dots[j].setAttribute("cy", y(s.values[i])); dots[j].setAttribute("visibility", "visible"); });
    showTip(e, xs[i] === 0 ? "Day of the switch" : `Day ${xs[i] > 0 ? "+" : ""}${xs[i]}`, series.map((s) => [s.color, s.name, pct(s.values[i])]));
  });
  hit.addEventListener("mouseleave", () => { hideTip(); cross.setAttribute("visibility", "hidden"); dots.forEach((d) => d.setAttribute("visibility", "hidden")); });
}

/* ------------------------------------------------------------------ explanations */
const EXPLAIN = {
  methods: `<dl>
    <dt>Tick boxes</dt><dd>Tick the methods to compare in the charts below. Every method has a fixed colour. The box next to "All" ticks or unticks every method in the list (only those matching the search).</dd>
    <dt>Cheap · Avg · Exp</dt><dd>Share of all labelled hours (all zones) in each class. A method built on 0.3 / 0.7 quantiles gives about 30 / 40 / 30 %.</dd>
    <dt>Stuck days</dt><dd>Share of days on which at least 75 % of the hours carry the same label: a day that is almost all "expensive" or all "cheap", so the label says nothing about which hours of that day to use. Shown for all zones, the Nordics (FI, SE, NO, DK) and Iberia (ES, PT). Lower = the labels keep their meaning within the day.</dd>
    <dt>After a switch</dt><dd>Average share of hours labelled expensive in the 7 days after the price level jumps up (and cheap after it drops). 30 % = the method is not thrown off by the jump; 80 % = it labels almost everything expensive for a week.</dd>
  </dl>`,
  explorer: `<p>Each bar is one hour of the day-ahead price in the zone's local time, coloured by the method's label: <b style="color:var(--cheap)">cheap</b>, <b style="color:var(--average)">average</b>, <b style="color:var(--expensive)">expensive</b>.
    The top chart shows the price with every method's reference level (its <i>baseline</i> line). In each method's chart the solid line is its baseline and the dashed lines are its thresholds: above the upper one = expensive, below the lower one = cheap.
    Dashed vertical lines mark strong trend switches. Hover any chart to read all methods at that hour.</p>
    <p><b>Jump to</b> lists the longest stuck stretches of the first ticked method (runs of days that are at least 75 % one label) and the strongest trend switches of the zone.</p>`,
  events: `<p>Every strong change of the price level in any zone (the mean of the next 7 days differs from the mean of the previous 7 days by at least 1.5 standard deviations of the zone's daily price) is lined up on its first day. The lines show, day by day, the share of hours a method labels <b>expensive</b> after an upward switch (left) and <b>cheap</b> after a downward switch (right), averaged over all such switches.
    A method that adapts to the new level drops back to 30 % quickly; a slow baseline stays high for days and then dips below 30 % once it has caught up.</p>`,
  stuck: `<p>Share of days with at least 75 % of the hours in one class, per zone and method. Darker = more days on which the label is the same all day. Click a cell to open that zone in the explorer at its longest stuck stretch.</p>`,
};
const explain = (key) => `<details class="explain"><summary>How to read this</summary><div>${EXPLAIN[key]}</div></details>`;

/* ------------------------------------------------------------------ home */
function regionStuck(m, zones) {
  const v = zones.map((z) => m.zones?.[z]).filter((s) => s && s.stuck_high != null).map((s) => s.stuck_high + s.stuck_low);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

async function renderHome() {
  app.innerHTML = `
  <section class="hero">
    <h1><span class="hl">Cheap, average or expensive</span>: which hours really are?</h1>
    <p>Built by the SpotSteer founders to compare statistical approaches to one question: which hours are relatively cheap, and which relatively expensive?</p>
    <div class="figures" id="figures">
      <div><div class="v">–</div><div class="l">methods</div></div>
      <div><div class="v">–</div><div class="l">zones</div></div>
      <div><div class="v">–</div><div class="l">hours labelled per method</div></div>
      <div><div class="v">–</div><div class="l">trend switches studied</div></div>
    </div>
  </section>
  <div class="grid2 home-top">
    <div class="card mcard"><h2>Methods</h2><div class="tablewrap" id="mtable"></div>${explain("methods")}</div>
    <div class="stack"><div class="card" id="current"></div><div class="card" id="regions"></div>
      <div class="card next"><h2>What is next?</h2>
        <div class="next-item"><span class="next-ico" aria-hidden="true"><i></i><i></i><i></i></span>
          <div><b>Forecast dashboard and traffic light</b>
          <p>We are preparing a forecast dashboard and a traffic light based on the 1-day-ahead price forecast: every hour of tomorrow gets its cheap / average / expensive light before the day-ahead prices are published.</p></div></div>
        <span class="chip warm"><b>In preparation</b></span></div></div>
  </div>
  <div class="card" style="margin-top:22px" id="explorer"></div>
  <div class="card" style="margin-top:22px"><h2>Reaction to trend switches</h2><div id="events"></div>${explain("events")}</div>
  <div class="card" style="margin-top:22px"><h2>Stuck days by zone</h2><div class="tablewrap stuck-scroll" id="stuck"></div>${explain("stuck")}</div>`;
  drawRegions();
  await refreshMethods(true);
}

/* ------------------------------------------------------------------ live method + hard regions */
const CURRENT_METHOD = "builtin-window_quantile_2d";   // the method the live SpotSteer app uses now
const HARD_REGIONS = [{ name: "Nordics", groups: [
  { country: "Norway", zones: ["NO_1", "NO_2", "NO_3", "NO_4", "NO_5"] },
  { country: "Sweden", zones: ["SE_1", "SE_2", "SE_3", "SE_4"] },
  { country: "Finland", zones: ["FI"] }] }];

function openZone(zone) {
  view.zone = zone; view.start = null; saveView();
  const go = () => { const ex = $("#explorer"); if (ex) window.scrollTo({ top: ex.getBoundingClientRect().top + scrollY - 70 }); };
  go();                                                      // jump now, and again once the charts have their final height
  drawExplorer().then(go);
}

function drawCurrent() {
  const host = $("#current");
  if (!host) return;
  const m = METHODS.find((x) => x.id === CURRENT_METHOD);
  const head = `<div class="live-head"><h2 style="margin:0">Currently using</h2><span class="live"><i></i>Live</span></div>`;
  if (!m) { host.innerHTML = head + `<div class="empty">Method not found.</div>`; return; }
  const fin = m.status === "finished", o = m.overall || {}, ev = m.events || {};
  const stat = (v, l) => `<div class="cstat"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const html = `${head}
    <div class="cur-name"><span class="mdot" style="background:${mColor(m)}"></span>${esc(m.name)}</div>
    <div class="muted small">${esc(m.method || "")}</div>
    ${fin ? `<div style="margin-top:12px">${sharesBar(o.share)}<div class="muted small">${pct(o.share[0])} cheap · ${pct(o.share[1])} average · ${pct(o.share[2])} expensive</div></div>
      <div class="cstats">${stat(pct(o.stuck_high + o.stuck_low), "stuck days")}${stat(pct(regionStuck(m, NORDICS)), "Nordics")}${stat(pct(regionStuck(m, IBERIA)), "Iberia")}${stat(pct(ev.post_up), "after a switch")}</div>`
      : `<div style="margin-top:12px">${statusBadge(m.status)}</div>`}
    <a class="btn-overview" href="#/overview">Detailed overview</a>`;
  if (host.dataset.html === html) return;                    // unchanged: don't replace the button under the user's cursor
  host.dataset.html = html;
  host.innerHTML = html;
}

function drawRegions() {
  const host = $("#regions");
  if (!host) return;
  const avail = new Set(META.zones.map((z) => z.zone));
  host.innerHTML = `<h2>Most complicated regions</h2>
    ${HARD_REGIONS.map((r) => `<div class="region-block"><div class="region-name">${esc(r.name)}</div>
      ${r.groups.map((g) => `<div class="country"><div class="country-name">${esc(g.country)}</div><div class="zchips">
        ${g.zones.filter((z) => avail.has(z)).map((z) => `<button class="zchip" data-z="${z}" title="Open ${esc(zoneName(z))} in the explorer"><b>${z}</b> ${esc(zoneName(z).replace(/^(Norway|Sweden) /, ""))}</button>`).join("")}
      </div></div>`).join("")}</div>`).join("")}
    <div class="hint">Hydro-dominated zones where the price level jumps for days at a time, so a slow baseline labels whole days one colour. Click a zone to open it in the explorer.</div>`;
  host.querySelectorAll(".zchip").forEach((b) => b.onclick = () => openZone(b.dataset.z));
}

async function refreshMethods(full) {
  const prev = METHODS.filter((m) => m.status === "finished").map((m) => m.id + m.elapsed_s).join();
  METHODS = await api("/api/methods");
  const now = METHODS.filter((m) => m.status === "finished").map((m) => m.id + m.elapsed_s).join();
  drawMethods();
  drawCurrent();
  const fin = METHODS.find((m) => m.status === "finished");
  const figs = [METHODS.length, META.zones.length, fin ? (fin.overall.hours / 1e6).toFixed(2) + "M" : "–",
    fin ? fin.events.n_up + fin.events.n_down : "–"];
  $("#figures")?.querySelectorAll(".v").forEach((v, i) => { v.textContent = figs[i]; });
  if (full || prev !== now) { drawExplorer(); drawEvents(); drawStuck(); }
  clearTimeout(pollTimer);
  if (METHODS.some((m) => m.status === "running" || m.status === "queued")) pollTimer = setTimeout(() => refreshMethods(false), 1500);
}

function sharesBar(s) {
  const c = labelColors();
  return `<div class="shares" title="cheap ${pct(s[0])} · average ${pct(s[1])} · expensive ${pct(s[2])}">${s.map((v, i) => `<i style="width:${v * 100}%;background:${c[i]}"></i>`).join("")}</div>`;
}
let mQuery = "";                                           // methods search text, kept across redraws
const methodText = (m) => `${m.name} ${m.method || ""}`.toLowerCase();

function drawMethods() {
  const ordered = [...METHODS].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
  const rows = ordered.map((m) => {
    const o = m.overall, ev = m.events, fin = m.status === "finished";
    const p = m.progress || {};
    return `<tr data-row="${esc(m.id)}">
      <td><label class="mcheck"><input type="checkbox" data-m="${esc(m.id)}" ${!view.hidden.includes(m.id) ? "checked" : ""} ${fin ? "" : "disabled"}>
        <span class="mdot" style="background:${mColor(m)}"></span><b>${esc(m.name)}</b></label>
        <div class="muted small" style="margin:2px 0 0 23px">${esc(m.method || "")}</div>
        <div style="margin-left:23px"><a class="small" href="#/method/${encodeURIComponent(m.id)}">Details${m.builtin ? " · built-in" : ""}</a></div></td>
      <td>${fin ? `${sharesBar(o.share)}<div class="muted small">${o.share.map((v) => pct(v)).join(" · ")}</div>` : statusBadge(m.status) +
        (m.status === "running" ? `<div class="hint">${esc(p.zone || "")} ${p.done || 0}/${p.total || "…"}</div>` : "") +
        (m.error ? `<div class="err">${esc(m.error).slice(0, 160)}</div>` : "")}</td>
      <td class="num">${fin ? pct(o.stuck_high + o.stuck_low) : "–"}</td>
      <td class="num">${fin ? pct(regionStuck(m, NORDICS)) : "–"}</td>
      <td class="num">${fin ? pct(regionStuck(m, IBERIA)) : "–"}</td>
      <td class="num">${fin && ev.post_up != null ? pct(ev.post_up) : "–"}<div class="muted small">${fin && ev.post_down != null ? pct(ev.post_down) + " cheap" : ""}</div></td>
    </tr>`;
  }).join("");
  const keepScroll = $("#mscroll")?.scrollTop || 0;
  const hadFocus = document.activeElement?.id === "msearch";
  $("#mtable").innerHTML = METHODS.length ? `
    <div class="msearch"><input type="search" id="msearch" placeholder="Search methods…" value="${esc(mQuery)}" autocomplete="off"><span class="muted small" id="mcount"></span></div>
    <div class="mscroll" id="mscroll"><table><thead><tr>
      <th><label class="mcheck mall" title="Tick or untick every method in the list (only the ones matching the search)"><input type="checkbox" id="mall">All · method</label></th><th>Cheap · Avg · Exp</th>
      <th class="num" title="Days with ≥ 75 % of hours in one class, all zones">Stuck days</th><th class="num">Nordics</th><th class="num">Iberia</th>
      <th class="num" title="Share expensive in the 7 days after an upward switch (cheap after a downward one); 30 % = no bias">After a switch</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="empty" id="mnone" hidden>No method matches the search.</div></div>`
    : `<div class="empty">Starting the built-in methods…</div>`;
  const box = $("#mscroll");
  if (!box) return;
  // the box fills the Methods card, which is stretched to the height of the right column (CSS); the rest scrolls

  const all = $("#mall"), search = $("#msearch");
  const matching = () => ordered.filter((m) => !mQuery || methodText(m).includes(mQuery.toLowerCase()));
  const syncAll = () => {                                    // header checkbox: on / off / partly on
    const ms = matching().filter((m) => m.status === "finished");
    const on = ms.filter((m) => !view.hidden.includes(m.id)).length;
    all.checked = ms.length > 0 && on === ms.length;
    all.indeterminate = on > 0 && on < ms.length;
    all.disabled = ms.length === 0;
  };
  const applySearch = () => {
    const ids = new Set(matching().map((m) => m.id));
    box.querySelectorAll("tbody tr[data-row]").forEach((tr) => { tr.hidden = !ids.has(tr.dataset.row); });
    $("#mnone").hidden = ids.size > 0;
    $("#mcount").textContent = mQuery ? `${ids.size} of ${ordered.length}` : `${ordered.length} methods`;
    syncAll();
  };
  applySearch();
  box.scrollTop = keepScroll;
  if (hadFocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }

  search.oninput = () => { mQuery = search.value.trim(); applySearch(); box.scrollTop = 0; };
  const changed = () => { saveView(); syncAll(); drawExplorer(); drawEvents(); drawStuck(); };
  all.onchange = () => {
    const ids = matching().filter((m) => m.status === "finished").map((m) => m.id);
    view.hidden = all.checked ? view.hidden.filter((h) => !ids.includes(h)) : [...new Set([...view.hidden, ...ids])];
    box.querySelectorAll("input[data-m]").forEach((cb) => { if (ids.includes(cb.dataset.m)) cb.checked = all.checked; });
    changed();
  };
  box.querySelectorAll("input[data-m]").forEach((cb) => cb.onchange = () => {
    const id = cb.dataset.m;
    view.hidden = cb.checked ? view.hidden.filter((h) => h !== id) : [...view.hidden, id];
    changed();
  });
}

/* ------------------------------------------------------------------ explorer */
const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let explorerToken = 0;

async function drawExplorer() {
  const host = $("#explorer");
  if (!host) return;
  const zmeta = META.zones.find((z) => z.zone === view.zone) || META.zones[0];
  view.zone = zmeta.zone;
  if (!view.start || view.start < zmeta.start || view.start > zmeta.end) view.start = addDays(zmeta.end, -view.days + 1);
  saveView();
  const ms = visible();
  const ref = ms[0];
  const stretches = ref ? await api(`/api/stretches?zone=${encodeURIComponent(view.zone)}&m=${encodeURIComponent(ref.id)}`) : [];
  const zopts = (label, list) => `<optgroup label="${label}">${list.map((z) => `<option value="${z}" ${z === view.zone ? "selected" : ""}>${z} · ${esc(zoneName(z))}</option>`).join("")}</optgroup>`;
  const others = META.zones.map((z) => z.zone).filter((z) => !NORDICS.includes(z) && !IBERIA.includes(z));
  const avail = META.zones.map((z) => z.zone);
  host.innerHTML = `
    <div class="filters" style="justify-content:space-between;margin-bottom:6px"><div><h2 style="margin:0">Explorer</h2>
      <div class="muted small">${esc(zoneName(view.zone))} · local time (${esc(zmeta.tz)}) · data ${esc(zmeta.start)} → ${esc(zmeta.end)}</div></div></div>
    <div class="filters">
      <div><label for="zsel">Zone</label><select id="zsel">${zopts("Nordics", NORDICS.filter((z) => avail.includes(z)))}${zopts("Iberia", IBERIA.filter((z) => avail.includes(z)))}${zopts("Other zones", others)}</select></div>
      <div><label>Window</label><div class="seg" id="dseg">${[1, 3, 7, 14, 28, 56].map((d) => `<button data-d="${d}" class="${d === view.days ? "on" : ""}">${d} d</button>`).join("")}</div></div>
      <div><label for="sdate">From</label><div style="display:flex;gap:6px"><button class="navbtn" id="prev" title="Back one window">←</button>
        <input type="date" id="sdate" value="${view.start}" min="${zmeta.start}" max="${zmeta.end}"><button class="navbtn" id="next" title="Forward one window">→</button>
        <button class="navbtn" id="latest" title="Latest data">Latest</button></div></div>
      <div><label for="jump">Jump to</label><select id="jump" class="jump"><option value="">Choose a stretch or switch…</option>
        ${stretches.length ? `<optgroup label="Stuck stretches · ${esc(ref.name)}">${stretches.map((s) => `<option value="${s.start}|${s.days}">${s.days} days all ${s.cls === "high" ? "expensive" : "cheap"} · ${s.start} → ${s.end}</option>`).join("")}</optgroup>` : ""}
        <optgroup label="Strongest trend switches">${zmeta.switches.map((s) => `<option value="${s.day}|0">${s.dir === "up" ? "▲ up" : "▼ down"} ${s.jump > 0 ? "+" : ""}${s.jump} €/MWh · ${s.day}</option>`).join("")}</optgroup></select></div>
    </div>
    <div id="xbody">${ms.length ? "" : `<div class="empty">Tick at least one finished method above.</div>`}</div>
    ${explain("explorer")}`;
  const go = (start, days) => { view.start = start; if (days) view.days = days; saveView(); drawExplorer(); };
  $("#zsel").onchange = (e) => { view.zone = e.target.value; view.start = null; saveView(); drawExplorer(); };
  host.querySelectorAll("#dseg button").forEach((b) => b.onclick = () => { view.days = +b.dataset.d; saveView(); drawExplorer(); });
  $("#sdate").onchange = (e) => e.target.value && go(e.target.value);
  $("#prev").onclick = () => go(addDays(view.start, -view.days));
  $("#next").onclick = () => go(addDays(view.start, view.days));
  $("#latest").onclick = () => go(addDays(zmeta.end, -view.days + 1));
  $("#jump").onchange = (e) => {
    if (!e.target.value) return;
    const [day, n] = e.target.value.split("|");
    const span = +n;
    if (span) { const days = Math.max(7, Math.min(56, span + 8)); go(addDays(day, -Math.round((days - span) / 2)), [1, 3, 7, 14, 28, 56].find((d) => d >= days) || 56); }
    else go(addDays(day, -Math.round(view.days / 3)));
  };
  if (!ms.length) return;
  const token = ++explorerToken;
  const d = await api(`/api/window?zone=${encodeURIComponent(view.zone)}&start=${view.start}&days=${view.days}&m=${ms.map((m) => encodeURIComponent(m.id)).join(",")}`);
  if (token !== explorerToken) return;
  drawWindow(d, ms, zmeta);
}

function drawWindow(d, ms, zmeta) {
  const body = $("#xbody");
  const lc = labelColors();
  const shown = ms.filter((m) => d.methods[m.id]);
  // one y-scale for every chart of the window
  const vals = [...d.price];
  shown.forEach((m) => Object.values(d.methods[m.id].lines).forEach((l) => vals.push(...l)));
  const fin = vals.filter((v) => v != null);
  if (!fin.length) { body.innerHTML = `<div class="empty">No prices in this window.</div>`; return; }
  const yDomain = [Math.min(0, ...fin), Math.max(...fin)];
  const marks = zmeta.switches.map((s) => d.t.indexOf(s.day + " 00:00")).filter((i) => i >= 0);
  const winStats = (lab) => {
    const ok = lab.filter((v) => v >= 0), n = ok.length || 1;
    const days = {};
    lab.forEach((v, i) => { if (v < 0) return; const k = d.t[i].slice(0, 10); (days[k] = days[k] || [0, 0, 0])[v]++; });
    const stuck = Object.values(days).filter((c) => { const s = c[0] + c[1] + c[2]; return s >= 20 && (c[0] / s >= 0.75 || c[2] / s >= 0.75); }).length;
    return { share: [0, 1, 2].map((k) => ok.filter((v) => v === k).length / n), stuck, days: Object.keys(days).length };
  };
  body.innerHTML = `<div class="panel-head"><span class="mname">Price and baselines</span></div>
    ${legend([[css("--price-line"), "Hourly price", "line"], ...shown.filter((m) => d.methods[m.id].lines.baseline).map((m) => [mColor(m), m.name + " baseline", "line"])])}
    <div id="ch-over"></div>
    ${shown.map((m) => { const s = winStats(d.methods[m.id].label); return `<div class="panel-head"><span class="mname"><span class="mdot" style="background:${mColor(m)}"></span>${esc(m.name)}</span>
      <span class="wstats">this window: <b style="color:var(--cheap)">${pct(s.share[0])}</b> cheap · <b>${pct(s.share[1])}</b> average · <b style="color:var(--expensive)">${pct(s.share[2])}</b> expensive · <b>${s.stuck}</b> of ${s.days} days stuck</span></div>
      <div id="ch-${CSS.escape(m.id)}"></div>`; }).join("")}
    ${legend([[lc[0], "Cheap", "box"], [lc[1], "Average", "box"], [lc[2], "Expensive", "box"], [css("--text-secondary"), "baseline", "line"], [css("--text-secondary"), "thresholds", "dash"]])}`;
  const charts = [];
  charts.push(hourChart($("#ch-over"), d.t, { height: 200, yDomain, marks,
    lines: [{ values: d.price, color: css("--price-line"), width: 1.2 },
      ...shown.filter((m) => d.methods[m.id].lines.baseline).map((m) => ({ values: d.methods[m.id].lines.baseline, color: mColor(m), width: 2.2 }))] }));
  for (const m of shown) {
    const md = d.methods[m.id];
    const lines = Object.entries(md.lines).map(([k, v]) => ({ values: v, color: css("--text-secondary"),
      width: k === "baseline" ? 1.6 : 1.2, dash: k === "baseline" ? "" : k === "lower" || k === "upper" ? "5 4" : "1 3", opacity: 0.9 }));
    charts.push(hourChart($("#ch-" + CSS.escape(m.id)), d.t, { height: 150, yDomain, marks,
      bars: { values: d.price, colors: md.label.map((v) => v >= 0 ? lc[v] : null) }, lines }));
  }
  syncHover(charts, (i) => {
    const rows = [[css("--price-line"), "Price", d.price[i] == null ? "–" : d.price[i].toFixed(2) + " €/MWh"]];
    for (const m of shown) {
      const md = d.methods[m.id], v = md.label[i];
      const extra = md.lines.baseline && md.lines.baseline[i] != null ? ` · base ${md.lines.baseline[i].toFixed(1)}` : "";
      rows.push([mColor(m), m.name, (v >= 0 ? LABEL_TXT[v] : "–") + extra]);
    }
    return [d.t[i] + " " + zmeta.zone, rows];
  });
}

/* ------------------------------------------------------------------ trend switches + stuck table */
function drawEvents() {
  const host = $("#events");
  if (!host) return;
  const ms = visible().filter((m) => m.events?.up?.length);
  if (!ms.length) { host.innerHTML = `<div class="empty">No finished methods ticked.</div>`; return; }
  const ev = ms[0].events;
  host.innerHTML = `${legend(ms.map((m) => [mColor(m), m.name, "line"]))}<div class="ev-grid">
    <div><h3>After an upward switch: share labelled expensive · ${ev.n_up} switches</h3><div id="ev-up"></div></div>
    <div><h3>After a downward switch: share labelled cheap · ${ev.n_down} switches</h3><div id="ev-down"></div></div></div>`;
  eventChart($("#ev-up"), ev.days, ms.map((m) => ({ name: m.name, color: mColor(m), values: m.events.up })));
  eventChart($("#ev-down"), ev.days, ms.map((m) => ({ name: m.name, color: mColor(m), values: m.events.down })));
}

function drawStuck() {
  const host = $("#stuck");
  if (!host) return;
  const ms = visible();
  if (!ms.length) { host.innerHTML = `<div class="empty">No finished methods ticked.</div>`; return; }
  const v = (m, z) => { const s = m.zones?.[z]; return s && s.stuck_high != null ? s.stuck_high + s.stuck_low : null; };
  const zones = META.zones.map((z) => z.zone).sort((a, b) => (v(ms[0], b) ?? -1) - (v(ms[0], a) ?? -1));
  const max = Math.max(0.01, ...zones.flatMap((z) => ms.map((m) => v(m, z) ?? 0)));
  const seq = ["--seq-0", "--seq-1", "--seq-2", "--seq-3", "--seq-4", "--seq-5"].map(css);
  const cell = (m, z) => {
    const x = v(m, z);
    if (x == null) return `<td class="cell">–</td>`;
    const k = Math.min(5, Math.floor(x / max * 5.999));
    const s = m.zones[z];
    return `<td class="cell" data-z="${z}" data-m="${esc(m.id)}" style="background:${seq[k]};color:${k >= 4 ? "var(--bg-deep)" : "var(--text-primary)"}" title="${esc(m.name)} · ${z}: ${pct(s.stuck_high, 1)} of days all expensive, ${pct(s.stuck_low, 1)} all cheap">${pct(x)}</td>`;
  };
  const region = (z) => NORDICS.includes(z) ? "Nordics" : IBERIA.includes(z) ? "Iberia" : "";
  host.innerHTML = `<table class="heat"><thead><tr><th class="zone-col">Zone</th>${ms.map((m) => `<th class="num"><span class="mname"><span class="mdot" style="background:${mColor(m)}"></span>${esc(m.name)}</span></th>`).join("")}</tr></thead>
    <tbody>${zones.map((z) => `<tr><td class="zone-col"><b>${z}</b> <span class="region">${region(z)}</span><div class="zname">${esc(zoneName(z))}</div></td>${ms.map((m) => cell(m, z)).join("")}</tr>`).join("")}</tbody></table>`;
  host.querySelectorAll("td.cell[data-z]").forEach((td) => td.onclick = async () => {
    const st = await api(`/api/stretches?zone=${td.dataset.z}&m=${encodeURIComponent(td.dataset.m)}`);
    view.zone = td.dataset.z;
    if (st.length) { const days = [7, 14, 28, 56].find((d) => d >= st[0].days + 6) || 56; view.days = days; view.start = addDays(st[0].start, -Math.round((days - st[0].days) / 2)); }
    else view.start = null;
    saveView(); await drawExplorer(); $("#explorer").scrollIntoView({ behavior: "smooth" });
  });
}

/* ------------------------------------------------------------------ method detail */
async function renderMethod(id) {
  const m = await api(`/api/methods/${encodeURIComponent(id)}`);
  const live = m.status === "running" || m.status === "queued";
  app.innerHTML = `<a href="#/" class="back">← All methods</a>
    <div class="runhead"><div><h1><span class="mdot" style="background:${mColor(m)};width:18px;height:18px;margin-right:12px;vertical-align:middle"></span>${esc(m.name)}</h1>
      <div class="meta">${statusBadge(m.status)}${m.builtin ? `<span class="chip">built-in</span>` : ""}<span class="chip">${esc(m.submitted?.replace("T", " "))}</span>${m.elapsed_s != null ? `<span class="chip">${m.elapsed_s} s for all zones</span>` : ""}</div>
      <div class="muted mono" style="margin-top:8px">${esc(m.id)} · sha ${esc(m.sha256)}</div></div>
      ${STATIC ? "" : `<div style="display:flex;gap:8px"><button id="rerun" ${live ? "disabled" : ""}>Run again</button>${m.builtin ? "" : `<button id="del">Delete</button>`}</div>`}</div>
    ${m.traceback ? `<div class="card" style="margin-top:16px"><h2 style="color:var(--critical)">The method failed${m.progress?.zone ? " on " + esc(m.progress.zone) : ""}</h2><pre class="code">${esc(m.traceback)}</pre></div>` : ""}
    <div class="card how" style="margin-top:22px"><h2>How it works</h2><div class="lede">${esc(m.method)}</div>
      ${m.description ? `<div class="desc">${descHtml(m.description)}</div>` : `<div class="hint">No DESCRIPTION text in this method's code.</div>`}
      ${m.analysis?.warnings?.length ? `<div class="warn">${m.analysis.warnings.map(esc).join("<br>")}</div>` : ""}
      <details style="margin-top:12px" open><summary>Code</summary><pre class="code" style="margin-top:8px">${esc(m.code)}</pre></details>
      ${m.log ? `<details style="margin-top:12px"><summary>Run log</summary><pre class="code" style="margin-top:8px">${esc(m.log)}</pre></details>` : ""}</div>`;
  if ($("#rerun")) $("#rerun").onclick = async () => { await api(`/api/methods/${encodeURIComponent(id)}/rerun`, { method: "POST" }); route(); };
  if ($("#del")) $("#del").onclick = async () => {
    if (!confirm(`Delete "${m.name}" and its results?`)) return;
    await api(`/api/methods/${encodeURIComponent(id)}`, { method: "DELETE" });
    view.hidden = view.hidden.filter((h) => h !== id); saveView();
    location.hash = "#/";
  };
  if (live) pollTimer = setTimeout(route, 1500);
}

/* ------------------------------------------------------------------ detailed overview (a PDF will go here) */
function renderOverview() {
  app.innerHTML = `<div class="overview-page">
    <a href="#/" class="btn-back">← Back</a>
    <div class="overview-empty">
      <div class="soon-text">In preparation</div>
      <div class="soon-dots" aria-hidden="true"><i></i><i></i><i></i></div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ router */
async function route() {
  clearTimeout(pollTimer); hideTip();
  const m = location.hash.match(/^#\/method\/(.+)$/);
  try {
    if (location.hash === "#/overview") renderOverview();
    else if (m) await renderMethod(decodeURIComponent(m[1]));
    else await renderHome();
  } catch (e) {
    app.innerHTML = `<div class="card"><div class="err">${esc(e.message)}</div><a href="#/">Back</a></div>`;
  }
}
let lastW = innerWidth;
addEventListener("resize", () => { if (Math.abs(innerWidth - lastW) > 40 && $("#mtable")) { lastW = innerWidth; drawMethods(); drawExplorer(); drawEvents(); } });
addEventListener("hashchange", route);
addEventListener("scroll", hideTip, { passive: true });

(async () => {
  META = await api("/api/meta");
  route();
})();
