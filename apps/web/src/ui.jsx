// Shared UI primitives, telemetry charts, world map, cryptographic seal badge, dual-theme controls,
// shimmer skeletons, collapsible desktop rail, 5-tab mobile bar, command palette, and workspace shell.
import { cloneElement, createContext, Fragment, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { city, regionName } from "./format";
import { api, clearApiCache, navigate, useBusy, useLoad, useLocation, useOnline } from "./lib";
import { regions as sampleRegions, series } from "./sample";
import world from "./world.json";

/* ---------- Typography & Semantic Status Marks ---------- */

export const Label = ({ children, className = "" }) => <p className={`label ${className}`}>{children}</p>;
export const Mono = ({ children, className = "" }) => <span className={`mono ${className}`}>{children}</span>;

const TONE = {
  up: "text-up bg-up/10 ring-up/25",
  down: "text-down bg-down/12 ring-down/35",
  warn: "text-warn bg-warn-mark/12 ring-warn-mark/30",
  muted: "text-muted bg-ink/[0.05] ring-line-2",
};
const MARK = {
  up: ["Up", "up"], down: ["Down", "down"], slow: ["Slow", "warn"], degraded: ["Degraded", "warn"], late: ["Late", "warn"],
  paused: ["Paused", "muted"], waiting: ["Waiting", "muted"], unknown: ["Unknown", "muted"], open: ["Open", "down"], resolved: ["Resolved", "up"],
};

/** Status pill with high-contrast dot + word (never color alone). */
export function Mark({ s, word, className = "" }) {
  const [w, tone] = MARK[s] ?? MARK.unknown;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2 py-[3.5px] text-[12px] font-[600] leading-none ring-1 ring-inset ${TONE[tone]} ${className}`}>
      <span aria-hidden className={`inline-block size-1.5 shrink-0 rounded-full bg-current ${tone === "down" ? "pulse" : ""}`} />
      {word ?? w}
    </span>
  );
}

export const monitorMark = (m) => (m.paused ? "paused" : m.state === "unknown" ? "waiting" : m.state);
export const depMark = (s) => (s === "degraded" ? "degraded" : s === "down" ? "down" : s === "up" ? "up" : "unknown");

export function Icon({ d, className = "" }) {
  const sized = /(^|\s)size-/.test(className) ? className : `size-4 ${className}`;
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={`shrink-0 ${sized}`} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export const I = {
  arrow: "M2.5 8h11M9 3.5 13.5 8 9 12.5",
  left: "M13.5 8h-11M7 3.5 2.5 8 7 12.5",
  out: "M5 11 11 5M6 5h5v5",
  down: "M8 2.5v11M3.5 9 8 13.5 12.5 9",
  check: "M3 8.5 6.5 12 13 4.5",
  x: "M4 4l8 8M12 4l-8 8",
  plus: "M8 3v10M3 8h10",
  search: "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM14 14l-3.5-3.5",
  bell: "M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3L4 11ZM6.5 14h3",
  lock: "M4.5 7.5h7v6h-7zM6 7.5V5a2 2 0 0 1 4 0v2.5",
  play: "M5 3.5v9l7-4.5-7-4.5Z",
  pause: "M5.5 3.5v9M10.5 3.5v9",
  copy: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
  globe: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM2 8h12M8 2c2 2.2 2 9.8 0 12M8 2c-2 2.2-2 9.8 0 12",
  seal: "M8 1.5l1.6 1.2 2-.2.6 1.9 1.6 1.2-.7 1.9.7 1.9-1.6 1.2-.6 1.9-2-.2L8 13.5l-1.6-1.2-2 .2-.6-1.9-1.6-1.2.7-1.9-.7-1.9 1.6-1.2.6-1.9 2 .2ZM5.8 7.5l1.5 1.5 2.9-3",
  grid: "M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5H9z",
  bolt: "M9 1.5 3.5 9h4l-1 5.5L12.5 7h-4l.5-5.5Z",
  list: "M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01",
  link: "M7 9a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5L8 4.5M9 7a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 7 12.5L8 11.5",
  heart: "M8 13.5S2.5 10 2.5 6.2A2.7 2.7 0 0 1 8 5a2.7 2.7 0 0 1 5.5 1.2C13.5 10 8 13.5 8 13.5Z",
  users: "M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM1.5 13.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M11 7a2 2 0 1 0 0-4M12.5 9.6c1.3.5 2 1.7 2 3.4",
  stairs: "M2 13.5h3.5V10H9V6.5h3.5V3H14",
  send: "M14 2 7 9M14 2l-4.5 12-2.5-5-5-2.5L14 2Z",
  badge: "M2.5 5.5h11v5h-11zM8 5.5v5",
  doc: "M4 1.5h5.5L12.5 4.5v10h-8.5zM9.5 1.5v3h3M6 8h4.5M6 11h4.5",
  chart: "M2.5 13.5h11M4.5 11V8M8 11V4.5M11.5 11V6.5",
  key: "M6.5 9.5a3 3 0 1 1 2-2l5 5v2h-2v-1.5h-1.5V11.5L8.5 8",
  wrench: "M10 2.5a3.5 3.5 0 0 0-3.2 4.9L2.5 11.7l1.8 1.8 4.3-4.3A3.5 3.5 0 0 0 13.5 6l-2 .5-1-1 .5-2Z",
  card: "M1.5 4h13v8.5h-13zM1.5 6.5h13",
  user: "M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2.5 14c.5-2.8 2.7-4.5 5.5-4.5s5 1.7 5.5 4.5",
  menu: "M2.5 4.5h11M2.5 8h11M2.5 11.5h11",
  pulse: "M1.5 8h3l1.5-4 3 8 1.5-4h4",
  sun: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 1.5v1.2M8 13.3v1.2M1.5 8h1.2M13.3 8h1.2M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9",
  moon: "M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5Z",
  screen: "M2 3h12v8H2zM6 14h4M8 11v3",
  alert: "M8 5.5v3.5M8 11.5h.01M8 1.8 14.6 13.5H1.4Z",
  sliders: "M2.5 4.5h11M2.5 8h11M2.5 11.5h11M5.5 3v3M10.5 6.5v3M6.5 10v3",
  collapse: "M10 4 6 8l4 4M3.5 3v10",
  expand: "M6 4l4 4-4 4M12.5 3v10",
};

/* ---------- Response Trace & Latency Waterfall ---------- */

export function Trace({ points = [], height = 40, className = "", ink = "var(--color-signal)", grid = true, axis = null, label = "Response time" }) {
  const gid = useId().replace(/:/g, "");
  const n = points.length;
  const vals = points.map((p) => p?.ms ?? null);
  const max = Math.max(1, ...vals.filter((v) => v != null)) * 1.12;
  const x = (i) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v) => 100 - (v / max) * 100;
  const segs = [];
  vals.forEach((v, i) => {
    if (v == null) return;
    const last = segs.at(-1);
    // Bridge minor empty time-bucket gaps (<= 8 buckets) unless a failure occurred between them,
    // so multi-hour sparklines render as a continuous telemetry trace rather than broken stubs.
    const prevIdx = last?.at(-1)[0];
    const failedBetween = prevIdx != null && points.slice(prevIdx + 1, i).some((p) => p?.fails);
    if (last && i - prevIdx <= 10 && !failedBetween) last.push([i, v]);
    else segs.push([[i, v]]);
  });
  const line = segs.map((s) => s.map(([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ")).join(" ");
  const area = segs.filter((s) => s.length > 1).map((s) => `M${x(s[0][0]).toFixed(2)},100 ${s.map(([i, v]) => `L${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ")} L${x(s.at(-1)[0]).toFixed(2)},100 Z`).join(" ");
  const empty = !vals.some((v) => v != null);
  const fullChart = height >= 60;
  return (
    <div className={`relative overflow-hidden rounded-[8px] ${grid && fullChart ? "graph-paper" : ""} ${className}`} style={{ height }}>
      {points.map((p, i) => (p?.fails ? <span key={i} aria-hidden className="absolute inset-y-0 hatch-down" style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }} /> : null))}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" role="img" aria-label={label}>
        <defs>
          <linearGradient id={`f${gid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: ink, stopOpacity: fullChart ? 0.14 : 0.1 }} /><stop offset="1" style={{ stopColor: ink, stopOpacity: 0 }} /></linearGradient>
        </defs>
        {fullChart && (
          <g aria-hidden stroke="currentColor" className="text-line" strokeDasharray="2 3" strokeWidth="1">
            <line x1="0" y1="28" x2="100" y2="28" vectorEffect="non-scaling-stroke" />
            <line x1="0" y1="64" x2="100" y2="64" vectorEffect="non-scaling-stroke" />
          </g>
        )}
        {area && <path d={area} fill={`url(#f${gid})`} />}
        <path d={line} fill="none" style={{ stroke: ink }} strokeWidth={fullChart ? 1.65 : 1.4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        {vals.filter((v) => v != null).length === 1 && vals.map((v, i) => (v != null ? <circle key={i} cx={x(i)} cy={y(v)} r="1.5" style={{ fill: ink }} vectorEffect="non-scaling-stroke" /> : null))}
      </svg>
      {empty && fullChart && <p className="absolute inset-0 grid place-items-center text-[13px] text-muted">No checks in this span yet</p>}
      {axis && (
        <div className="absolute inset-x-3 bottom-1.5 flex justify-between mono text-[10.5px] text-muted">
          {axis.map((a) => <span key={a}>{a}</span>)}
        </div>
      )}
    </div>
  );
}

export function SampleTrace({ seed = 1, out = [], height = 40, base = 220, className = "", ink = "var(--color-signal)", grid = true }) {
  const pts = series(seed, 120, base, base * 0.28);
  return <Trace points={pts.map((v, i) => ({ ms: Math.round(v), fails: out.some(([a, b, k]) => k === "down" && i / 120 >= a && i / 120 <= b) ? 1 : 0 }))} height={height} className={className} ink={ink} grid={grid} label="Sample response time" />;
}

export function Waterfall({ rows, total, className = "" }) {
  const sum = rows.reduce((s, r) => s + r[1], 0) || 1;
  let at = 0;
  return (
    <div className={className}>
      <div className="grid gap-2">
        {rows.map(([name, v, bad]) => {
          const left = (at / sum) * 100;
          at += v;
          return (
            <div key={name} className="grid grid-cols-[84px_minmax(0,1fr)_78px] items-center gap-3">
              <span className="text-[13px] text-ink-2">{name}</span>
              <span className="relative h-2 rounded-full bg-raise">
                <span className={`absolute inset-y-0 rounded-full ${bad ? "bg-down" : "bg-signal"}`} style={{ left: `${left}%`, width: `${Math.max(1.5, (v / sum) * 100)}%` }} />
              </span>
              <Mono className={`text-right ${bad ? "text-down" : ""}`}>{v.toLocaleString("en-US")} ms</Mono>
            </div>
          );
        })}
      </div>
      {total && <p className="mt-2 text-right mono text-muted">total {total}</p>}
    </div>
  );
}

/* ---------- Global Probe Map ---------- */

const DOTS = <g>{world.dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.3" />)}</g>;

function WorldMap({ items = [], className = "", label, dots = "text-white/[0.13]" }) {
  return (
    <svg viewBox={`0 0 ${world.width} ${world.height}`} className={`block w-full ${className}`} role="img" aria-label={label}>
      <g className={dots} fill="currentColor">{DOTS}</g>
      {items.map((p) => {
        const c = p.bad ? "var(--color-down)" : "var(--color-signal)";
        return (
          <g key={p.key}>
            <circle cx={p.x} cy={p.y} r="1" fill="none" style={{ stroke: c }} strokeWidth="0.3" className="ping" />
            <circle cx={p.x} cy={p.y} r="1.5" style={{ fill: c }} opacity="0.18" />
            <circle cx={p.x} cy={p.y} r="0.75" style={{ fill: c }} />
            {p.label && <text x={p.x + 1.4} y={p.y - 1} style={{ fill: c, fontFamily: "var(--font-mono)", fontSize: "1.7px", fontWeight: 600, letterSpacing: "0.02em" }}>{p.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function RegionMap({ items = [], className = "" }) {
  const placed = new Map();
  for (const r of items) {
    const pin = world.pins[r.colo] ?? world.pins[r.region];
    if (!pin) continue;
    const key = `${pin[0]},${pin[1]}`;
    const was = placed.get(key);
    placed.set(key, { key, x: pin[0], y: pin[1], label: r.colo ?? r.region, bad: (was?.bad ?? false) || r.bad, names: [...(was?.names ?? []), regionName(r.region)] });
  }
  const pts = [...placed.values()];
  return (
    <div className={`overflow-hidden rounded-[10px] border border-line bg-grid p-2 ${className}`}>
      <WorldMap items={pts} label={`Map: ${pts.map((p) => `${p.names.join(" and ")} in ${city(p.label) ?? p.label}${p.bad ? ", failing" : ""}`).join("; ") || "no regions yet"}`} />
    </div>
  );
}

export function SampleRegionMap({ fail = [], className = "", codes }) {
  const list = (codes ?? sampleRegions.map((r) => r.code)).filter((c) => world.pins[c]);
  return <WorldMap className={className} label="Sample map of checking cities" items={list.map((c) => ({ key: c, x: world.pins[c][0], y: world.pins[c][1], label: c, bad: fail.includes(c) }))} />;
}

export function LiveWorld({ regions = [], className = "" }) {
  const items = regions.map((r) => ({ region: r.region, colo: r.colo, bad: false }));
  const placed = new Map();
  for (const r of items) {
    const pin = world.pins[r.colo] ?? world.pins[r.region];
    if (pin) placed.set(`${pin}`, { key: `${pin}`, x: pin[0], y: pin[1], label: r.colo ?? r.region });
  }
  return <WorldMap className={className} items={[...placed.values()]} label={`Beacon is checking from ${[...placed.values()].map((p) => city(p.label)).join(", ") || "global regions"}`} />;
}

export function RegionList({ items = [] }) {
  if (!items.length) return <p className="pt-3 text-[13.5px] text-muted">No region has reported yet.</p>;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Results by region">
      {items.map((r) => <li key={r.region}><Mark s={r.bad ? "down" : "up"} word={`${regionName(r.region)}${r.colo ? ` · ${r.colo}` : ""}`} /></li>)}
    </ul>
  );
}

export function SampleRegions({ fail = [], compact = false }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Sample results by region">
      {sampleRegions.map((r) => {
        const bad = fail.includes(r.code);
        return <li key={r.code} className={`mono rounded-md px-1.5 text-[10.5px] leading-[20px] ring-1 ring-inset ${bad ? "text-down bg-down/10 ring-down/30" : "text-muted ring-line-2"}`}>{compact ? r.code : r.city}</li>;
      })}
    </ul>
  );
}

/* ---------- Cryptographic SHA-256 Seal Badge ---------- */

export function Seal({ n, hash, className = "" }) {
  if (!n) return null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[7px] bg-up/[0.08] px-2.5 py-1 text-[12px] ring-1 ring-inset ring-up/25 ${className}`}>
      <Icon d={I.seal} className="size-3.5 text-up" />
      <span className="font-[620] text-up">Sealed</span>
      <Mono className="text-muted">#{Number(n).toLocaleString("en-US")}{hash ? ` · ${hash}` : ""}</Mono>
    </span>
  );
}

/* ---------- Panels, Stats, Forms & Structured Shimmer Skeletons ---------- */

export function Block({ title, aside, children, className = "" }) {
  return (
    <section className={`sheet p-5 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-3">
        <h2 className="h-sub text-[15px] text-ink">{title}</h2>
        {aside && <div className="text-[13px] text-muted">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Stats({ items, className = "" }) {
  const odd = items.length % 2 === 1;
  return (
    <dl className={`sheet grid grid-cols-2 overflow-hidden sm:grid-flow-col sm:auto-cols-fr ${className}`}>
      {items.map(([k, v, tone], idx) => (
        <div
          key={k}
          className={`border-line px-4 py-3.5 sm:px-5 ${idx >= 2 ? "border-t sm:border-t-0" : ""} ${idx % 2 === 1 ? "border-l sm:border-l" : idx > 0 ? "sm:border-l" : ""} ${odd && idx === items.length - 1 ? "col-span-2 border-l-0 sm:col-span-1 sm:border-l" : ""}`}
        >
          <dt className="truncate text-[11.5px] font-[550] text-muted">{k}</dt>
          <dd className={`mt-1 text-[20px] sm:text-[22px] font-[670] leading-tight tracking-[-0.028em] tabular-nums ${tone === "down" ? "text-down" : tone === "up" ? "text-up" : tone === "warn" ? "text-warn" : "text-ink"}`}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Field({ label, hint, error, children, className = "" }) {
  const auto = useId();
  const id = children.props.id ?? auto;
  const note = error || hint ? `${id}-note` : undefined;
  return (
    <div className={`grid min-w-0 gap-1.5 content-start ${className}`}>
      <label htmlFor={id} className="text-[13px] font-[580] text-ink-2">{label}</label>
      {cloneElement(children, { id, "aria-describedby": note, "aria-invalid": error ? true : undefined })}
      {error ? <span id={note} className="text-[12.5px] text-down" role="alert">{error}</span> : hint && <span id={note} className="text-[12.5px] text-muted">{hint}</span>}
    </div>
  );
}

export function Toggle({ label, note, on = false, checked, onChange, disabled }) {
  const [v, set] = useState(on);
  const value = checked ?? v;
  return (
    <label className="flex items-start justify-between gap-6 py-3">
      <span className="min-w-0">
        <span className="block text-[14px] font-[560] text-ink">{label}</span>
        {note && <span className="block text-[13px] text-muted">{note}</span>}
      </span>
      <input type="checkbox" className="switch mt-0.5" checked={value} disabled={disabled} onChange={(e) => (onChange ? onChange(e.target.checked) : set(e.target.checked))} />
    </label>
  );
}

export function Tabs({ items, value, onChange, className = "" }) {
  return (
    <div role="tablist" className={`tabs ${className}`}>
      {items.map((t) => {
        const [key, name] = Array.isArray(t) ? t : [t, t];
        return <button key={key} type="button" role="tab" aria-selected={value === key} className="tab" onClick={() => onChange(key)}>{name}</button>;
      })}
    </div>
  );
}

/** Sub-navigation bar connecting related screens within one primary workspace pillar. */
export function HubTabs({ items, current, base, className = "" }) {
  return (
    <nav aria-label="Section navigation" className={`mb-6 hub-tabs ${className}`}>
      {items.map(([subPath, label, badge]) => {
        const on = current === subPath;
        return (
          <a key={subPath} href={`${base}${subPath}`} aria-current={on ? "page" : undefined} className="hub-tab">
            <span>{label}</span>
            {badge != null && badge > 0 && (
              <span className="mono rounded-full bg-down/15 px-1.5 py-0.5 text-[10.5px] font-[650] text-down">{badge}</span>
            )}
          </a>
        );
      })}
    </nav>
  );
}

export function Problem({ error, className = "" }) {
  if (!error) return null;
  const text = error.status === 0 || error.name === "TypeError" ? "Beacon can't be reached. Check your connection and try again." : error.message;
  return <p role="alert" className={`text-[13.5px] text-down ${className}`}>{text}</p>;
}

/** Architectural shimmer skeleton replacing raw text spinners on cold load. */
export function Loading({ what = "Loading", rows = 3, className = "" }) {
  return (
    <div role="status" aria-label={`${what}…`} className={`grid gap-3 py-2 ${className}`}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[58, 44, 66, 50].map((w, idx) => (
          <div key={idx} className="sheet px-4 py-3.5">
            <span className="skel block h-2.5" style={{ width: `${w}%` }} />
            <span className="skel mt-2.5 block h-5 w-16" />
          </div>
        ))}
      </div>
      <div className="sheet divide-y divide-line overflow-hidden">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 px-4 py-4">
            <div className="min-w-0 grow space-y-2">
              <span className="skel block h-3.5" style={{ width: `${38 + (idx % 3) * 14}%` }} />
              <span className="skel block h-2.5" style={{ width: `${55 + (idx % 2) * 15}%` }} />
            </div>
            <span className="skel hidden h-6 w-28 sm:block" />
            <span className="skel h-5 w-14 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Empty({ icon = I.list, title, children, action, card = false, className = "" }) {
  return (
    <div className={`flex flex-col items-center px-6 py-12 text-center rise ${card ? "sheet" : "rounded-[12px] border border-dashed border-line-2 bg-sheet/50"} ${className}`}>
      <span aria-hidden className="grid size-10 place-items-center rounded-[10px] bg-raise text-muted ring-1 ring-inset ring-line"><Icon d={icon} className="size-[18px]" /></span>
      <p className="mt-4 text-[15px] font-[630] tracking-[-0.01em] text-ink">{title}</p>
      {children && <p className="mt-1.5 max-w-[46ch] text-[13.5px] leading-[1.6] text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Coming({ children }) {
  return (
    <div className="mb-6 flex gap-3 rounded-[12px] border border-brand/25 bg-brand/[0.06] px-4 py-3 text-[14px]">
      <span className="mt-0.5 shrink-0 rounded-[5px] bg-brand/15 px-2 py-0.5 text-[11px] font-[650] uppercase tracking-wide text-brand">Note</span>
      <span className="text-ink-2">{children}</span>
    </div>
  );
}

/* ---------- Institutional Beacon Emblem & Wordmark ---------- */

export function Wordmark({ className = "", light = false, iconOnly = false }) {
  const gid = `bk${useId().replace(/:/g, "")}`;
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg aria-hidden viewBox="0 0 32 32" className="size-[26px] shrink-0">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2147a6" />
            <stop offset="1" stopColor="#0f255e" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8.5" fill={`url(#${gid})`} />
        <circle cx="16" cy="16" r="9.5" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="1.8" />
        <path d="M9.3 9.3a9.5 9.5 0 0 1 13.4 0" fill="none" stroke="#93c5fd" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="16" cy="16" r="5.2" fill="none" stroke="#ffffff" strokeWidth="2.2" />
        <circle cx="16" cy="16" r="2.1" fill="#34d399" />
      </svg>
      {!iconOnly && <span className={`text-[18.5px] font-[740] tracking-[-0.042em] ${light ? "text-white" : "text-ink"}`}>beacon</span>}
    </span>
  );
}

/* ---------- Dual-Theme Engine (Light Default + Obsidian Dark) ---------- */

const THEME_KEY = "beacon:theme";
const themeListeners = new Set();

export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "dark" || saved === "light" || saved === "system" ? saved : "light";
  } catch {
    return "light";
  }
}

export const isLight = (t = getTheme()) =>
  t === "light" || (t === "system" && matchMedia("(prefers-color-scheme: light)").matches);

export function applyDomTheme(t = getTheme()) {
  const light = isLight(t);
  const root = document.documentElement;
  root.dataset.theme = light ? "light" : "dark";
  root.classList.toggle("theme-light", light);
  root.classList.toggle("theme-dark", !light);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", light ? "#ffffff" : "#0b0e14");
}

export function setTheme(t) {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* private window */
  }
  applyDomTheme(t);
  themeListeners.forEach((l) => l(t));
}

export function useTheme() {
  const [t, set] = useState(getTheme);
  useEffect(() => {
    themeListeners.add(set);
    return () => themeListeners.delete(set);
  }, []);
  useLayoutEffect(() => {
    applyDomTheme(t);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyDomTheme(getTheme());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [t]);
  return t;
}

/** Segmented Light / Dark / Device selector for Settings & Sidebar. */
export function ThemeSwitch({ full = false }) {
  const t = useTheme();
  return (
    <div role="radiogroup" aria-label="Appearance" className="tabs shrink-0 flex-nowrap!">
      {[["light", "Light", I.sun], ["dark", "Dark", I.moon], ["system", "Device", I.screen]].map(([v, name, icon]) => (
        <button key={v} type="button" role="radio" aria-checked={t === v} title={name} className="tab flex items-center gap-1.5 px-2.5!" onClick={() => setTheme(v)}>
          <Icon d={icon} className="size-3.5" />{full && name}
        </button>
      ))}
    </div>
  );
}

/** Compact 1-click Light/Dark toggle button for top bars and public headers. */
export function ThemeToggle({ className = "" }) {
  const t = useTheme();
  const light = isLight(t);
  return (
    <button
      type="button"
      onClick={() => setTheme(light ? "dark" : "light")}
      aria-label={light ? "Switch to dark theme" : "Switch to light theme"}
      title={light ? "Switch to dark theme" : "Switch to light theme"}
      className={`inline-flex size-9 items-center justify-center rounded-[8px] border border-line bg-sheet text-ink-2 transition-colors hover:border-line-2 hover:bg-raise hover:text-ink ${className}`}
    >
      <Icon d={light ? I.moon : I.sun} className="size-4" />
    </button>
  );
}

/* ---------- Signed-In Workspace Context & ShellSkeleton ---------- */

const OrgContext = createContext(null);
export const useOrg = () => useContext(OrgContext);

let meCache = null;
export const forgetMe = () => {
  meCache = null;
  clearApiCache();
};

const MINI_KEY = "beacon:sidebar-mini";
const readMini = () => {
  try { return localStorage.getItem(MINI_KEY) === "1"; } catch { return false; }
};

export function ShellSkeleton() {
  const mini = readMini();
  return (
    <div className={`min-h-svh pb-[calc(64px+env(safe-area-inset-bottom))] md:pb-0 ${mini ? "lg:pl-[68px]" : "lg:pl-[236px]"}`}>
      <aside aria-hidden className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-sheet lg:flex ${mini ? "w-[68px]" : "w-[236px]"}`}>
        <div className="flex h-14 items-center px-4"><Wordmark iconOnly={mini} /></div>
        <div className="grid gap-3 px-4 pt-4">
          {[68, 54, 62, 58, 50, 46].map((w, idx) => (
            <div key={idx} className="flex items-center gap-3">
              <span className="skel size-5 rounded-[6px]" />
              {!mini && <span className="skel h-3.5" style={{ width: `${w}%` }} />}
            </div>
          ))}
        </div>
      </aside>
      <header aria-hidden className="shell-bar sticky top-0 z-30 border-b border-line">
        <div className="flex h-14 items-center gap-3 px-4 md:px-8">
          <span className="skel h-8 w-44 rounded-[8px]" />
          <span className="ml-auto flex items-center gap-2">
            <span className="skel h-8 w-24 rounded-full" />
            <span className="skel size-8 rounded-[8px]" />
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-4 pt-8 pb-20 md:px-8">
        <span className="skel mb-2 block h-7 w-48" />
        <span className="skel mb-7 block h-4 w-80 max-w-full" />
        <Loading rows={4} />
      </main>
    </div>
  );
}

const RANK = { viewer: 0, responder: 1, admin: 2, owner: 3 };

export function OrgShell({ slug, children, fallback }) {
  const path = useLocation();
  const [me, setMe] = useState(meCache);
  const [failed, setFailed] = useState(null);
  useEffect(() => {
    if (meCache) return;
    api.get("/v1/me").then(
      (m) => {
        meCache = m;
        setMe(m);
      },
      (e) => (e.status === 401 ? navigate(`/signin?next=${encodeURIComponent(path)}`, { replace: true }) : setFailed(e)),
    );
  }, [path]);
  const org = me?.orgs.find((o) => o.slug === slug);
  const incidents = useLoad(org ? `/v1/orgs/${slug}/incidents` : null, { every: 20_000 });
  if (failed) return <div className="wrap py-20"><Problem error={failed} /></div>;
  if (!me) return <ShellSkeleton />;
  if (!org) return fallback;
  const value = {
    me,
    org,
    base: `/o/${slug}`,
    can: (role) => RANK[org.role] >= RANK[role],
    incidents: incidents.data?.incidents ?? [],
    incidentsReady: !!incidents.data,
    reloadIncidents: incidents.reload,
  };
  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

/* ---------- Confirmation Modal ---------- */

const askListeners = new Set();
export const ask = (q) => new Promise((resolve) => {
  if (!askListeners.size) return resolve(window.confirm(q.title));
  askListeners.forEach((l) => l({ ...q, resolve }));
});
export function Confirms() {
  const [q, setQ] = useState(null);
  useEffect(() => {
    askListeners.add(setQ);
    return () => askListeners.delete(setQ);
  }, []);
  useEffect(() => {
    if (!q) return;
    const k = (e) => {
      if (e.key === "Escape") {
        q.resolve(false);
        setQ(null);
      }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [q]);
  if (!q) return null;
  const done = (v) => {
    q.resolve(v);
    setQ(null);
  };
  return (
    <div className="fixed inset-0 z-[96] grid place-items-center bg-black/55 px-4 backdrop-blur-[3px]" onMouseDown={(e) => e.target === e.currentTarget && done(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-body" className="sheet w-full max-w-[440px] p-6 rise">
        <div className="flex gap-4">
          {q.danger && <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-down/12 text-down ring-1 ring-inset ring-down/30"><Icon d={I.alert} /></span>}
          <div><h2 id="ask-title" className="h-sub text-[17px]">{q.title}</h2>{q.body && <p id="ask-body" className="mt-1.5 text-[14px] leading-[1.6] text-ink-2">{q.body}</p>}</div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={() => done(false)}>Cancel</button>
          <button type="button" autoFocus className={`btn ${q.danger ? "btn-red" : ""}`} onClick={() => done(true)}>{q.yes ?? "Confirm"}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 6-Pillar Navigation Architecture + Hub Sub-Route Mapping ---------- */

export const HUB_GROUPS = {
  monitors: [
    ["", "Board"],
    ["/journeys", "API Journeys"],
    ["/heartbeats", "Heartbeats"],
    ["/dependencies", "Dependencies"],
    ["/changes", "What Changed"],
  ],
  incidents: [
    ["/incidents", "Incidents"],
    ["/postmortems", "Postmortems"],
  ],
  oncall: [
    ["/oncall", "On-Call Rotas"],
    ["/settings/escalation", "Escalation"],
    ["/settings/channels", "Alert Channels"],
    ["/settings/deliveries", "Delivery Log"],
    ["/settings/emails", "Alert Studio"],
  ],
  status: [
    ["/status-pages", "Status Page"],
    ["/reports", "SLA Reports"],
    ["/embeds", "Badges & Data"],
    ["/settings/maintenance", "Maintenance"],
  ],
  settings: [
    ["/settings/team", "Team"],
    ["/settings/developers", "API Keys"],
    ["/settings/audit", "Audit Seal"],
    ["/settings/billing", "Plan & Usage"],
    ["/settings/account", "Account"],
  ],
};

// Primary 6 pillars shown in Desktop Sidebar & Mobile Navigation
const PRIMARY_PILLARS = [
  { key: "board", to: "", label: "Overview", icon: I.grid, match: [""] },
  { key: "journeys", to: "/journeys", label: "Checks & Flows", icon: I.pulse, match: ["/journeys", "/heartbeats", "/dependencies", "/changes", "/monitors"] },
  { key: "incidents", to: "/incidents", label: "Incidents", icon: I.bolt, match: ["/incidents", "/postmortems"] },
  { key: "oncall", to: "/oncall", label: "On-Call", icon: I.bell, match: ["/oncall", "/settings/escalation", "/settings/channels", "/settings/deliveries", "/settings/emails"] },
  { key: "status", to: "/status-pages", label: "Status & SLA", icon: I.globe, match: ["/status-pages", "/reports", "/embeds", "/settings/maintenance"] },
  { key: "settings", to: "/settings/team", label: "Settings", icon: I.sliders, match: ["/settings/team", "/settings/developers", "/settings/audit", "/settings/billing", "/settings/account"] },
];

// Full searchable destination directory for Command Bar (Ctrl+K) and Mobile Drawer
const ALL_DESTINATIONS = [
  ["", "Board (Overview)", I.grid],
  ["/journeys", "API Journeys", I.play],
  ["/heartbeats", "Heartbeats", I.heart],
  ["/dependencies", "Dependencies", I.link],
  ["/changes", "What Changed", I.list],
  ["/incidents", "Incidents", I.bolt],
  ["/postmortems", "Postmortems", I.doc],
  ["/oncall", "On-Call Schedules", I.users],
  ["/settings/escalation", "Escalation Policies", I.stairs],
  ["/settings/channels", "Alert Channels", I.bell],
  ["/settings/deliveries", "Delivery Log", I.send],
  ["/settings/emails", "Alert & Payload Studio", I.send],
  ["/status-pages", "Public Status Page", I.globe],
  ["/reports", "SLA & Uptime Reports", I.chart],
  ["/embeds", "Badges & JSON Feeds", I.badge],
  ["/settings/maintenance", "Planned Maintenance", I.wrench],
  ["/settings/team", "Team & Roles", I.users],
  ["/settings/developers", "API Keys & CI", I.key],
  ["/settings/audit", "Sealed Audit Log", I.seal],
  ["/settings/billing", "Plan & Usage Quotas", I.card],
  ["/settings/account", "Your Account", I.user],
];

function resolvePillar(subPath) {
  if (subPath === "" || subPath === "/") return "board";
  if (subPath.startsWith("/book")) return "book";
  for (const p of PRIMARY_PILLARS) {
    if (p.key === "board") continue;
    if (p.match.some((m) => subPath === m || subPath.startsWith(`${m}/`))) return p.key;
  }
  return "board";
}

function resolveBackLink(subPath, base) {
  if (subPath === "/monitors/new" || /^\/monitors\/[^/]+(\/edit)?$/.test(subPath)) return [base, "Overview"];
  if (/^\/incidents\/\d+\/(postmortem|page)$/.test(subPath)) {
    const incNo = subPath.split("/")[2];
    return [`${base}/incidents/${incNo}`, `INC-${incNo}`];
  }
  if (/^\/incidents\/\d+$/.test(subPath)) return [`${base}/incidents`, "Incidents"];
  return null;
}

const initials = (s = "") => s.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "B";

const OrgChip = ({ name }) => (
  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-raise text-[12px] font-[700] text-ink ring-1 ring-inset ring-line-2">{initials(name)}</span>
);

function OrgSwitcher({ mini = false, onGo }) {
  const { me, org } = useOrg();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const many = me.orgs.length > 1;
  useEffect(() => {
    if (!open) return;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    const key = (e) => e.key === "Escape" && setOpen(false);
    addEventListener("mousedown", away);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("mousedown", away);
      removeEventListener("keydown", key);
    };
  }, [open]);
  const go = (o) => {
    setOpen(false);
    if (o.slug !== org.slug) {
      onGo?.();
      navigate(`/o/${o.slug}`);
    }
  };
  if (mini) {
    return (
      <div className="flex justify-center">
        <button
          type="button"
          title={`${org.name} (${org.role})`}
          disabled={!many}
          onClick={() => many && setOpen(!open)}
          className="rounded-[9px] p-1 hover:bg-raise"
        >
          <OrgChip name={org.name} />
        </button>
      </div>
    );
  }
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup={many ? "menu" : undefined}
        aria-expanded={many ? open : undefined}
        disabled={!many}
        onClick={() => setOpen(!open)}
        className={`flex w-full items-center gap-2.5 rounded-[10px] border px-3 py-2 text-left transition-colors ${open ? "border-line-2 bg-raise" : "border-line bg-paper/60"} ${many ? "hover:border-line-2 hover:bg-raise" : "cursor-default"}`}
      >
        <OrgChip name={org.name} />
        <span className="min-w-0 grow">
          <span className="block truncate text-[13.5px] font-[630] text-ink">{org.name}</span>
          <span className="block text-[11.5px] capitalize text-muted">{me.demo ? "Demo viewer" : org.role}</span>
        </span>
        {many && <Icon d="M5 6.5 8 3.5l3 3M5 9.5l3 3 3-3" className="size-3.5 text-muted" />}
      </button>
      {open && (
        <div role="menu" aria-label="Your organisations" className="sheet absolute inset-x-0 top-[calc(100%+6px)] z-[60] p-1.5 rise">
          <p className="label px-2.5 pt-1.5 pb-1.5">Workspaces · {me.orgs.length}</p>
          {me.orgs.map((o) => {
            const here = o.slug === org.slug;
            return (
              <button
                key={o.slug}
                type="button"
                role="menuitemradio"
                aria-checked={here}
                onClick={() => go(o)}
                className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left outline-none transition-colors hover:bg-raise ${here ? "bg-raise/70" : ""}`}
              >
                <OrgChip name={o.name} />
                <span className="min-w-0 grow">
                  <span className="block truncate text-[13.5px] font-[600]">{o.name}</span>
                  <span className="block text-[11.5px] capitalize text-muted">{o.role}</span>
                </span>
                {here && <Icon d={I.check} className="size-4 text-brand" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Sidebar({ subPath, mini = false, onToggleMini, onGo, drawer = false }) {
  const { me, org, base, incidents } = useOrg();
  const live = useLoad("/v1/regions", { every: 60_000 });
  const regionCount = live.data?.regions.length;
  const openCount = incidents.filter((x) => x.status === "open").length;
  const activePillar = resolvePillar(subPath);
  const pillars = me.platform_admin
    ? [...PRIMARY_PILLARS, { key: "book", to: "/book", label: "World Book", icon: I.doc, match: ["/book"] }]
    : PRIMARY_PILLARS;

  return (
    <div className="flex h-full flex-col bg-sheet">
      <div className={`flex h-14 items-center justify-between border-b border-line ${mini ? "px-3 justify-center" : "px-4"}`}>
        <a href={base} onClick={onGo} aria-label="Beacon overview">
          <Wordmark iconOnly={mini} />
        </a>
        {!mini && onToggleMini && (
          <button
            type="button"
            onClick={onToggleMini}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="hidden lg:inline-flex size-7 items-center justify-center rounded-[7px] text-muted hover:bg-raise hover:text-ink"
          >
            <Icon d={I.collapse} className="size-3.5" />
          </button>
        )}
      </div>

      <div className={mini ? "px-2 pt-3" : "px-3 pt-3"}>
        <OrgSwitcher mini={mini} onGo={onGo} />
      </div>

      <nav aria-label="Workspace" className={`mt-3.5 grow overflow-y-auto pb-4 no-bar ${mini ? "px-2" : "px-3"}`}>
        <div className="grid gap-0.5">
          {pillars.map((p) => {
            const on = activePillar === p.key;
            return (
              <a
                key={p.key}
                href={base + p.to}
                onClick={onGo}
                title={mini ? p.label : undefined}
                aria-current={on ? "page" : undefined}
                className={`group relative flex items-center rounded-[8px] transition-colors ${
                  mini ? "h-9.5 justify-center px-0" : "gap-2.5 px-2.5 py-2 text-[13.5px]"
                } ${
                  on
                    ? "bg-[var(--brand-tint)] font-[630] text-brand"
                    : "font-[520] text-ink-2 hover:bg-raise hover:text-ink"
                }`}
              >
                <Icon d={p.icon} className={`size-[16px] ${on ? "text-brand" : "text-muted group-hover:text-ink"}`} />
                {!mini && <span className="grow truncate">{p.label}</span>}
                {p.key === "incidents" && openCount > 0 && !mini && (
                  <span className="mono rounded-full bg-down px-1.5 py-0.5 text-[10.5px] font-[700] text-white">{openCount}</span>
                )}
                {p.key === "incidents" && openCount > 0 && mini && (
                  <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-down" />
                )}
              </a>
            );
          })}
        </div>

        {/* Quick public status page link */}
        {!mini && (
          <div className="mt-5 border-t border-line pt-3.5">
            <a
              href={`/s/${org.slug}`}
              onClick={onGo}
              className="flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-[13px] font-[530] text-ink-2 transition-colors hover:bg-raise hover:text-ink"
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Icon d={I.globe} className="size-4 text-muted" />
                <span className="truncate">Live status page</span>
              </span>
              <Icon d={I.out} className="size-3.5 text-muted" />
            </a>
          </div>
        )}

        {/* On mobile drawer, also expose quick jump to sub-screens */}
        {drawer && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="label px-2.5 pb-2">Quick Jump</p>
            <div className="grid grid-cols-2 gap-1">
              {[
                ["/heartbeats", "Heartbeats"],
                ["/dependencies", "Dependencies"],
                ["/changes", "Changes"],
                ["/reports", "SLA Reports"],
                ["/settings/audit", "Audit Seal"],
                ["/settings/billing", "Plan & Usage"],
              ].map(([to, name]) => (
                <a key={to} href={base + to} onClick={onGo} className="rounded-[7px] px-2.5 py-1.5 text-[12.5px] text-ink-2 hover:bg-raise hover:text-ink">
                  {name}
                </a>
              ))}
            </div>
          </div>
        )}
      </nav>

      <div className="border-t border-line p-3">
        {mini ? (
          <div className="grid justify-items-center gap-2">
            {onToggleMini && (
              <button type="button" onClick={onToggleMini} aria-label="Expand sidebar" title="Expand sidebar" className="grid size-9 place-items-center rounded-[8px] text-muted hover:bg-raise hover:text-ink">
                <Icon d={I.expand} className="size-4" />
              </button>
            )}
            <a href={`${base}/settings/account`} title={me.name} className="grid size-8 place-items-center rounded-full bg-[var(--btn-bg)] text-[11.5px] font-[700] text-white">
              {initials(me.name)}
            </a>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 px-2 pb-2">
              <p className="flex min-w-0 items-center gap-2 whitespace-nowrap text-[12px] font-[540] text-muted">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-up" />
                {regionCount ? `${regionCount} region${regionCount > 1 ? "s" : ""} live` : "Core ready"}
              </p>
            </div>
            <a href={`${base}/settings/account`} onClick={onGo} className={`flex items-center gap-2.5 rounded-[9px] px-2 py-2 transition-colors hover:bg-raise ${subPath === "/settings/account" ? "bg-raise" : ""}`}>
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--btn-bg)] text-[11.5px] font-[700] text-white">{initials(me.name)}</span>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-[600] text-ink">{me.name}</span>
                <span className="block truncate text-[11.5px] text-muted">{me.email}</span>
              </span>
            </a>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- Command Palette (Ctrl+K) ---------- */

function CommandBar({ open, onClose }) {
  const { me, org, base, incidents, can } = useOrg();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const mons = useLoad(open ? `/v1/orgs/${org.slug}/monitors` : null);
  const input = useRef(null);
  useEffect(() => {
    if (open) {
      setQ("");
      setI(0);
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [open]);
  const items = useMemo(() => {
    const all = [
      ...(can("admin")
        ? [
            ["Actions", "New HTTP / Keyword monitor", `${base}/monitors/new`, I.plus],
            ["Actions", "New Multi-step API journey", `${base}/monitors/new?type=api`, I.play],
            ["Actions", "New DNS record check", `${base}/monitors/new?type=dns`, I.globe],
            ["Actions", "New TCP / TLS port check", `${base}/monitors/new?type=tcp`, I.pulse],
            ["Actions", "New Inbound alert webhook (Sentry / Grafana)", `${base}/monitors/new?type=inbound`, I.bolt],
            ["Actions", "New Heartbeat check", `${base}/monitors/new?type=heartbeat`, I.heart],
            ["Actions", "Invite teammate", `${base}/settings/team`, I.users],
          ]
        : []),
      ...incidents.filter((x) => x.status === "open").map((x) => ["Open incidents", `INC-${x.number} · ${x.title}`, `${base}/incidents/${x.number}`, I.bolt]),
      ...(mons.data?.monitors ?? []).map((m) => ["Monitors", m.name, `${base}/monitors/${m.id}`, I.pulse, m.dns ? `DNS ${m.dns.record_type} · ${m.dns.host}` : m.url]),
      ...ALL_DESTINATIONS.map(([id, name, icon]) => ["Navigate", name, base + id, icon]),
      ["Appearance", isLight() ? "Switch to dark theme" : "Switch to light theme", null, isLight() ? I.moon : I.sun, null, () => setTheme(isLight() ? "dark" : "light")],
      ["Public", "Open public status page", `/s/${org.slug}`, I.out],
      ...me.orgs.filter((o) => o.slug !== org.slug).map((o) => ["Workspaces", `Switch to ${o.name}`, `/o/${o.slug}`, I.users]),
    ];
    const words = q.toLowerCase().trim();
    return words ? all.filter(([g, name, , , extra]) => `${g} ${name} ${extra ?? ""}`.toLowerCase().includes(words)) : all;
  }, [q, mons.data, incidents, base, org.slug, can, me.orgs]);
  if (!open) return null;
  const go = (it) => {
    onClose();
    if (it[5]) it[5]();
    else navigate(it[2]);
  };
  const key = (e) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
    else if (e.key === "Enter" && items[i]) go(items[i]);
  };
  let last = null;
  return (
    <div className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-[3px] px-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Command bar" className="sheet mx-auto max-w-[620px] overflow-hidden rise" onKeyDown={key}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon d={I.search} className="size-4 text-muted" />
          <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder="Search monitors, incidents, hubs, or actions…" className="h-13 grow bg-transparent text-[14.5px] outline-none placeholder:text-muted" aria-label="Search" />
          <kbd className="mono rounded-md border border-line-2 px-1.5 py-0.5 text-[10.5px] text-muted">Esc</kbd>
        </div>
        <ul className="max-h-[52vh] overflow-y-auto p-2" role="listbox">
          {items.map((it, k) => {
            const head = it[0] !== last ? it[0] : null;
            last = it[0];
            return (
              <Fragment key={`${it[0]}${it[1]}${k}`}>
                {head && <li className="label px-3 pt-3 pb-1.5" role="presentation">{head}</li>}
                <li role="option" aria-selected={k === i}>
                  <button type="button" className={`flex w-full items-center gap-3 rounded-[8px] px-3 py-2.5 text-left text-[13.5px] ${k === i ? "bg-[var(--brand-tint)] font-[580] text-ink" : "text-ink-2"}`} onMouseEnter={() => setI(k)} onClick={() => go(it)}>
                    <Icon d={it[3]} className={`size-4 ${k === i ? "text-brand" : "text-muted"}`} />
                    <span className="min-w-0 grow truncate">{it[1]}</span>
                    {it[4] && <Mono className="hidden max-w-[42%] truncate text-muted sm:inline">{it[4]}</Mono>}
                    {k === i && <Icon d={I.arrow} className="size-3.5 text-brand" />}
                  </button>
                </li>
              </Fragment>
            );
          })}
          {!items.length && <li className="px-3 py-8 text-center text-[14px] text-muted">Nothing matches “{q}”.</li>}
        </ul>
        <p className="flex flex-wrap gap-x-4 border-t border-line bg-paper/50 px-4 py-2.5 text-[12px] text-muted">
          <span>↑ ↓ navigate · Enter select</span>
          <span>Press <kbd className="mono">?</kbd> for keyboard shortcuts</span>
        </p>
      </div>
    </div>
  );
}

/* ---------- Sticky Top Chrome & Contextual Mobile Back Bar ---------- */

const sinceShort = (t) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60_000));
  return m < 60 ? `${m}m` : m < 2880 ? `${Math.floor(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

function TopBar({ subPath, onMenu, onSearch }) {
  const { org, base, incidents } = useOrg();
  const live = incidents.filter((i) => i.status === "open").sort((a, b) => new Date(a.opened_at) - new Date(b.opened_at));
  const back = resolveBackLink(subPath, base);

  return (
    <header className="shell-bar sticky top-0 z-30 border-b border-line">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-2.5 px-4 md:px-8">
        {back ? (
          <a href={back[0]} className="inline-flex min-h-9 items-center gap-1.5 rounded-[7px] pr-2 text-[13.5px] font-[620] text-ink lg:hidden">
            <Icon d={I.left} className="size-4 text-brand" />
            <span>{back[1]}</span>
          </a>
        ) : (
          <>
            <button type="button" className="lg:hidden btn btn-ghost btn-sm -ml-2" onClick={onMenu} aria-label="Open the menu">
              <Icon d={I.menu} />
            </button>
            <a href={base} className="lg:hidden" aria-label="Beacon home">
              <Wordmark />
            </a>
          </>
        )}

        <button
          type="button"
          onClick={onSearch}
          className="hidden md:flex h-9 w-full max-w-[360px] items-center gap-2.5 rounded-[8px] border border-line bg-sheet px-3 text-[13px] text-muted transition-colors hover:border-line-2 hover:text-ink"
        >
          <Icon d={I.search} className="size-3.5" />
          <span className="grow text-left">Search monitors, incidents, or jump…</span>
          <kbd className="mono rounded border border-line px-1.5 py-0.5 text-[10.5px] text-muted">⌘K</kbd>
        </button>

        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={onSearch} className="md:hidden btn btn-ghost btn-sm" aria-label="Search">
            <Icon d={I.search} />
          </button>
          {live.length > 0 ? (
            <a href={`${base}/incidents/${live[0].number}`} className="inline-flex items-center gap-1.5 rounded-full bg-down/12 px-3 py-1 text-[12px] font-[630] text-down ring-1 ring-inset ring-down/30">
              <span className="size-1.5 rounded-full bg-down pulse" aria-hidden />
              <span>{live.length} incident{live.length > 1 ? "s" : ""}</span>
              <span className="hidden sm:inline text-down/80">· {sinceShort(live[0].opened_at)}</span>
            </a>
          ) : (
            <a
              href={`/s/${org.slug}`}
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-line bg-sheet px-2.5 text-[12.5px] font-[550] text-ink-2 transition-colors hover:border-line-2 hover:text-ink"
            >
              <span className="size-1.5 rounded-full bg-up" aria-hidden />
              <span>Status page</span>
              <Icon d={I.out} className="size-3 text-muted" />
            </a>
          )}
          <ThemeToggle className="size-8!" />
        </div>
      </div>
    </header>
  );
}

/* ---------- Native 5-Tab Mobile Bottom Bar (Ajo Parity) ---------- */

function MobileTabBar({ subPath }) {
  const { base, incidents } = useOrg();
  const activePillar = resolvePillar(subPath);
  const openCount = incidents.filter((x) => x.status === "open").length;
  const tabs = [
    ["board", "", "Overview", I.grid],
    ["journeys", "/journeys", "Checks", I.pulse],
    ["incidents", "/incidents", "Incidents", I.bolt],
    ["oncall", "/oncall", "On-Call", I.bell],
    ["settings", "/settings/team", "Settings", I.sliders],
  ];
  return (
    <nav aria-label="Mobile navigation" className="tabbar fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line pb-[env(safe-area-inset-bottom)] md:hidden">
      {tabs.map(([key, to, label, icon]) => {
        const on = activePillar === key || (key === "settings" && activePillar === "status");
        return (
          <a
            key={key}
            href={base + to}
            aria-current={on ? "page" : undefined}
            className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] transition-colors active:scale-95 ${
              on ? "font-[680] text-brand" : "font-[540] text-muted"
            }`}
          >
            <Icon d={icon} className="size-[19px]" />
            <span className="max-w-full truncate">{label}</span>
            {key === "incidents" && openCount > 0 && (
              <span aria-label={`${openCount} open`} className="mono absolute top-1.5 right-[24%] grid min-w-[16px] place-items-center rounded-full bg-down px-1 text-[9.5px] font-[700] leading-[15px] text-white">
                {openCount}
              </span>
            )}
          </a>
        );
      })}
    </nav>
  );
}

/* ---------- Keyboard Shortcuts Modal ---------- */

const GO = {
  b: ["", "Board"], j: ["/journeys", "API Journeys"], i: ["/incidents", "Incidents"], c: ["/changes", "What changed"],
  d: ["/dependencies", "Dependencies"], o: ["/oncall", "On-call"], e: ["/settings/escalation", "Escalation"],
  a: ["/settings/channels", "Alert channels"], s: ["/status-pages", "Status page"], r: ["/reports", "SLA reports"],
  t: ["/settings/team", "Team"], k: ["/settings/developers", "API keys"], l: ["/settings/audit", "Audit log"], y: ["/settings/account", "Your account"],
};

function Shortcuts({ onClose }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  const Key = ({ children }) => <kbd className="mono inline-grid min-w-[22px] place-items-center rounded-md border border-line-2 bg-raise px-1.5 py-0.5 text-[11px] text-ink">{children}</kbd>;
  return (
    <div className="fixed inset-0 z-[85] grid place-items-center bg-black/55 px-4 backdrop-blur-[3px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="sheet w-full max-w-[560px] p-6 rise">
        <div className="flex items-center justify-between"><h2 className="h-sub text-[17px]">Keyboard shortcuts</h2><button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><Icon d={I.x} /></button></div>
        <ul className="mt-4 grid gap-x-8 gap-y-2.5 text-[13.5px] sm:grid-cols-2">
          <li className="flex items-center justify-between gap-3"><span className="text-ink-2">Command bar</span><span className="flex gap-1"><Key>Ctrl</Key><Key>K</Key></span></li>
          <li className="flex items-center justify-between gap-3"><span className="text-ink-2">Quick search</span><Key>/</Key></li>
          <li className="flex items-center justify-between gap-3"><span className="text-ink-2">New monitor</span><Key>N</Key></li>
          <li className="flex items-center justify-between gap-3"><span className="text-ink-2">Shortcuts help</span><Key>?</Key></li>
          {Object.entries(GO).map(([k, [, name]]) => <li key={k} className="flex items-center justify-between gap-3"><span className="text-ink-2">{name}</span><span className="flex gap-1"><Key>G</Key><Key>{k.toUpperCase()}</Key></span></li>)}
        </ul>
      </div>
    </div>
  );
}

/* ---------- Toast Notifications ---------- */

const toastListeners = new Set();
export function toast(text, tone = "up") {
  const t = { id: `${Date.now()}${Math.random()}`, text, tone };
  toastListeners.forEach((l) => l(t));
}
export function copy(text) {
  navigator.clipboard?.writeText(text).then(() => toast("Copied"), () => toast("Couldn't copy: select it and copy by hand", "down"));
}
export function Toasts() {
  const [list, setList] = useState([]);
  useEffect(() => {
    const on = (t) => {
      setList((x) => [...x.slice(-2), t]);
      setTimeout(() => setList((x) => x.filter((y) => y.id !== t.id)), 3400);
    };
    toastListeners.add(on);
    return () => toastListeners.delete(on);
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[74px] md:bottom-5 z-[95] grid justify-items-center gap-2 sm:inset-x-auto sm:right-6 sm:justify-items-end">
      {list.map((t) => (
        <div key={t.id} className="sheet rise pointer-events-auto flex max-w-[420px] items-center gap-2.5 px-4 py-3 text-[13.5px] font-[550]" role="status">
          <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-full ${t.tone === "down" ? "bg-down/15 text-down" : "bg-up/15 text-up"}`}><Icon d={t.tone === "down" ? I.x : I.check} className="size-3" /></span>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ---------- Workspace Screen Frame ---------- */

export function App({ active = "", hub = null, title, lead, actions, children }) {
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [keys, setKeys] = useState(false);
  const [mini, setMini] = useState(readMini);
  const busy = useBusy();
  const online = useOnline();
  const loc = useLocation();
  const { me, base, can } = useOrg();

  useTheme();

  useEffect(() => {
    document.title = `${typeof title === "string" ? `${title} · ` : ""}Beacon`;
  }, [title]);

  const toggleMini = () => {
    setMini((m) => {
      const next = !m;
      try { localStorage.setItem(MINI_KEY, next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  };

  const cleanPath = loc.split("?")[0].replace(/\/+$/, "");
  const subPath = cleanPath.startsWith(base) ? cleanPath.slice(base.length) : active;
  const hubItems = hub ? HUB_GROUPS[hub] : null;

  useEffect(() => {
    let g = 0;
    const k = (e) => {
      if (e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((s) => !s);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      if (e.key === "?") return setKeys(true);
      if (e.key === "/") {
        e.preventDefault();
        return setSearch(true);
      }
      if (g && Date.now() - g < 1200) {
        g = 0;
        if (GO[e.key] !== undefined) {
          e.preventDefault();
          navigate(base + GO[e.key][0]);
        }
        return;
      }
      if (e.key === "g") g = Date.now();
      else if (e.key === "n" && can("admin")) navigate(`${base}/monitors/new`);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [base, can]);

  return (
    <div className={`min-h-svh pb-[calc(64px+env(safe-area-inset-bottom))] md:pb-0 transition-[padding] duration-150 ${mini ? "lg:pl-[68px]" : "lg:pl-[236px]"}`}>
      <div aria-hidden className={`top-progress ${busy ? "on" : ""}`} />

      <aside className={`fixed inset-y-0 left-0 z-40 hidden border-r border-line bg-sheet lg:block transition-[width] duration-150 ${mini ? "w-[68px]" : "w-[236px]"}`}>
        <Sidebar subPath={subPath} mini={mini} onToggleMini={toggleMini} />
      </aside>

      {menu && (
        <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 w-[284px] max-w-[85vw] border-r border-line bg-sheet rise">
            <Sidebar subPath={subPath} drawer onGo={() => setMenu(false)} />
          </aside>
        </div>
      )}

      <CommandBar open={search} onClose={() => setSearch(false)} />
      {keys && <Shortcuts onClose={() => setKeys(false)} />}

      <TopBar subPath={subPath} onMenu={() => setMenu(true)} onSearch={() => setSearch(true)} />

      {!online && (
        <div role="status" className="border-b border-warn-mark/30 bg-warn-mark/10 px-4 py-2 text-center text-[13px] font-[580] text-warn">
          Offline — showing cached workspace data. Beacon will sync automatically once your connection returns.
        </div>
      )}

      {me.demo && (
        <div role="region" aria-label="Demo workspace notice" className="border-b border-[var(--brand-line)] bg-[var(--brand-tint)]">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-[12.5px] md:px-8">
            <span className="text-ink-2">
              <strong className="font-[650] text-brand">Demo Workspace</strong>
              <span className="hidden sm:inline"> · Viewing Kola Foods in read-only mode — explore incidents, replay an outage, or verify the SHA-256 seal.</span>
              <span className="sm:hidden"> · Read-only Kola Foods</span>
            </span>
            <a href="/signup" className="font-[640] text-brand hover:underline">
              Start free →
            </a>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1280px] px-4 pb-16 md:px-8 md:pb-24">
        {(title || actions) && (
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pt-6 pb-5 md:pt-8 md:pb-6">
            <div className="min-w-0 max-w-[780px]">
              {title && <h1 className="h-title text-shine text-[25px] md:text-[31px]">{title}</h1>}
              {lead && <p className="mt-1.5 text-[14.5px] leading-[1.6] text-ink-2">{lead}</p>}
            </div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
        )}
        {hubItems && <HubTabs items={hubItems} current={active || subPath} base={base} />}
        <div className="page-in">{children}</div>
      </main>

      <MobileTabBar subPath={subPath} />
    </div>
  );
}
