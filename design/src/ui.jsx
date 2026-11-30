// The parts every screen shares: the app's bars, the trace, the evidence, the region marks, the seal.
import { useState } from "react";
import { incident, org, regions, series } from "./data";

export const go = (to) => (window.location.hash = to);

/* ---------- small type and marks ---------- */

export const Label = ({ children, className = "" }) => <p className={`label ${className}`}>{children}</p>;
export const Mono = ({ children, className = "" }) => <span className={`mono ${className}`}>{children}</span>;

const MARK = {
  up: ["Up", "bg-ink", "text-ink"],
  down: ["Down", "bg-down", "text-down"],
  slow: ["Slow", "bg-warn-mark", "text-warn"],
  late: ["Late", "bg-warn-mark", "text-warn"],
  paused: ["Paused", "bg-line-2", "text-muted"],
  open: ["Open", "bg-down", "text-down"],
  resolved: ["Resolved", "bg-ink", "text-ink"],
};
/** A state is a small square and a word: never colour alone. */
export function Mark({ s, word, className = "" }) {
  const [w, bg, fg] = MARK[s] ?? MARK.up;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-[560] ${fg} ${className}`}>
      <span aria-hidden className={`inline-block size-2 ${bg} ${s === "down" || s === "open" ? "pulse" : ""}`} />
      {word ?? w}
    </span>
  );
}

export function Icon({ d, className = "" }) {
  // always 16 px unless a size is given: an svg with no size would fall back to 300 px wide
  const sized = /(^|\s)size-/.test(className) ? className : `size-4 ${className}`;
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={`shrink-0 ${sized}`} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
export const I = {
  arrow: "M2.5 8h11M9 3.5 13.5 8 9 12.5",
  out: "M5 11 11 5M6 5h5v5",
  down: "M8 2.5v11M3.5 9 8 13.5 12.5 9",
  check: "M3 8.5 6.5 12 13 4.5",
  x: "M4 4l8 8M12 4l-8 8",
  plus: "M8 3v10M3 8h10",
  search: "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM14 14l-3.5-3.5",
  bell: "M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3L4 11ZM6.5 14h3",
  lock: "M4.5 7.5h7v6h-7zM6 7.5V5a2 2 0 0 1 4 0v2.5",
  menu: "M2.5 4.5h11M2.5 8h11M2.5 11.5h11",
  play: "M5 3.5v9l7-4.5-7-4.5Z",
  pause: "M5.5 3.5v9M10.5 3.5v9",
  copy: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
  globe: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM2 8h12M8 2c2 2.2 2 9.8 0 12M8 2c-2 2.2-2 9.8 0 12",
  phone: "M5 2h6v12H5zM7.5 12h1",
  link: "M7 9a2.5 2.5 0 0 0 3.5 0l2-2a2.5 2.5 0 0 0-3.5-3.5L8 4.5M9 7a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 7 12.5L8 11.5",
  seal: "M8 1.5l1.6 1.2 2-.2.6 1.9 1.6 1.2-.7 1.9.7 1.9-1.6 1.2-.6 1.9-2-.2L8 13.5l-1.6-1.2-2 .2-.6-1.9-1.6-1.2.7-1.9-.7-1.9 1.6-1.2.6-1.9 2 .2ZM5.8 7.5l1.5 1.5 2.9-3",
};

/* ---------- the trace: response time over the last day, gaps hatched ---------- */

export function Trace({ seed = 1, out = [], height = 40, base = 220, className = "", ink = "#0f1115", grid = true, axis = false }) {
  const pts = series(seed, 120, base, base * 0.28);
  const max = Math.max(...pts) * 1.08;
  const d = pts.map((v, i) => `${i === 0 ? "M" : "L"}${((i / (pts.length - 1)) * 100).toFixed(2)},${(100 - (v / max) * 100).toFixed(2)}`).join(" ");
  return (
    <div className={`relative ${grid ? "graph-paper" : ""} ${className}`} style={{ height, backgroundSize: grid ? "16px 16px" : undefined }}>
      {out.map(([a, b, kind], i) => (
        <span key={i} aria-hidden className={`absolute inset-y-0 ${kind === "down" ? "hatch-down" : "hatch-warn"}`} style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />
      ))}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" role="img" aria-label="Response time over the last 24 hours">
        <path d={d} fill="none" stroke={ink} strokeWidth="1.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {out.filter(([, b, k]) => k === "down" && b >= 1).map((_, i) => <circle key={i} cx="99.4" cy="96" r="1.6" fill="#c22a1c" vectorEffect="non-scaling-stroke" />)}
      </svg>
      {axis && (
        <div className="absolute inset-x-0 -bottom-5 flex justify-between mono text-[10.5px] text-muted">
          <span>10:00 yesterday</span><span>16:00</span><span>22:00</span><span>04:00</span><span>now</span>
        </div>
      )}
    </div>
  );
}

/* ---------- where the time went, for one check ---------- */

export function Waterfall({ rows, total, className = "" }) {
  const sum = rows.reduce((s, r) => s + r[1], 0);
  let at = 0;
  return (
    <div className={className}>
      <div className="grid gap-1.5">
        {rows.map(([name, ms, bad]) => {
          const left = (at / sum) * 100;
          at += ms;
          return (
            <div key={name} className="grid grid-cols-[84px_minmax(0,1fr)_78px] items-center gap-3">
              <span className="text-[13px] text-ink-2">{name}</span>
              <span className="relative h-3 bg-grid">
                <span className={`absolute inset-y-0 ${bad ? "bg-down" : "bg-ink"}`} style={{ left: `${left}%`, width: `${Math.max(0.8, (ms / sum) * 100)}%` }} />
              </span>
              <Mono className={`text-right ${bad ? "text-down" : ""}`}>{ms.toLocaleString("en-US")} ms</Mono>
            </div>
          );
        })}
      </div>
      {total && <p className="mt-2 text-right mono text-muted">total {total}</p>}
    </div>
  );
}

/* ---------- which regions agree ---------- */

export function Regions({ fail = [], slow = [], compact = false }) {
  return (
    <ul className={`flex flex-wrap ${compact ? "gap-1" : "gap-x-4 gap-y-2"}`} aria-label="Results by region">
      {regions.map((r) => {
        const bad = fail.includes(r.code);
        const warn = slow.includes(r.code);
        return compact ? (
          <li key={r.code} title={`${r.city}: ${bad ? "failing" : warn ? "slow" : "answering"}`} className={`mono text-[10.5px] px-1 leading-[18px] border ${bad ? "border-down text-down" : warn ? "border-warn-mark text-warn" : "border-line text-muted"}`}>{r.code}</li>
        ) : (
          <li key={r.code} className="flex items-center gap-1.5 text-[13px]">
            <span aria-hidden className={`inline-block size-2 ${bad ? "bg-down" : warn ? "bg-warn-mark" : "bg-ink"}`} />
            <span className={bad ? "text-down font-[560]" : ""}>{r.city}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** The probe cities on a quiet dot map: no country shapes, only where Beacon looks from. */
export function RegionMap({ fail = [], slow = [], className = "" }) {
  return (
    <div className={`relative aspect-[2/1] graph-paper ${className}`} style={{ backgroundSize: "20px 20px" }} role="img" aria-label="Map of the regions Beacon checks from">
      {regions.map((r) => {
        const bad = fail.includes(r.code);
        const warn = slow.includes(r.code);
        return (
          <span key={r.code} className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center" style={{ left: `${r.x}%`, top: `${r.y}%` }}>
            <span className={`block size-2.5 ${bad ? "bg-down pulse" : warn ? "bg-warn-mark" : "bg-ink"}`} />
            <span className={`mono text-[10px] mt-0.5 ${bad ? "text-down" : "text-muted"}`}>{r.code}</span>
          </span>
        );
      })}
    </div>
  );
}

/* ---------- the seal of a history nobody can rewrite ---------- */

export function Seal({ n = incident.seal.n, hash = incident.seal.hash, className = "" }) {
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-ink-2 ${className}`}>
      <Icon d={I.seal} className="size-4 text-ink" />
      <span className="font-[560] text-ink">Sealed</span>
      <Mono className="text-muted">entry {n.toLocaleString("en-US")} · {hash}</Mono>
    </span>
  );
}

/* ---------- forms ---------- */

export function Field({ label, hint, children, className = "" }) {
  return (
    <label className={`grid gap-1.5 ${className}`}>
      <span className="text-[13px] font-[560]">{label}</span>
      {children}
      {hint && <span className="text-[12.5px] text-muted">{hint}</span>}
    </label>
  );
}

export function Toggle({ label, note, on = false }) {
  const [v, set] = useState(on);
  return (
    <label className="flex items-start justify-between gap-6 py-3">
      <span className="min-w-0">
        <span className="block text-[14px] font-[540]">{label}</span>
        {note && <span className="block text-[13px] text-muted">{note}</span>}
      </span>
      <input type="checkbox" className="switch mt-0.5" checked={v} onChange={(e) => set(e.target.checked)} />
    </label>
  );
}

export function Tabs({ items, value, onChange, className = "" }) {
  return (
    <div role="tablist" className={`flex flex-wrap gap-x-5 md:gap-x-6 border-b border-line ${className}`}>
      {items.map((t) => (
        <button key={t} role="tab" aria-selected={value === t} className="tab" onClick={() => onChange(t)}>{t}</button>
      ))}
    </div>
  );
}

/* ---------- the wordmark ---------- */

export function Wordmark({ className = "", light = false }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg aria-hidden viewBox="0 0 20 20" className="size-5">
        <rect x="9" y="5" width="2" height="13" fill={light ? "#fff" : "#0f1115"} />
        <rect x="7" y="16.5" width="6" height="1.5" fill={light ? "#fff" : "#0f1115"} />
        <path d="M10 5 2 2.2M10 5l8-2.8" stroke="#c22a1c" strokeWidth="1.4" />
        <rect x="8.5" y="3.6" width="3" height="2.4" fill="#c22a1c" />
      </svg>
      <span className="h-sub text-[19px] tracking-[-0.03em]">beacon</span>
    </span>
  );
}

/* ---------- the app's chrome ---------- */

const NAV = [
  ["board", "Board"],
  ["incidents", "Incidents"],
  ["changes", "What changed"],
  ["oncall", "On-call"],
  ["status-pages", "Status pages"],
  ["reports", "Reports"],
  ["team", "Settings"],
];
const SETTINGS = [
  ["team", "Team and access"],
  ["channels", "Alert channels"],
  ["escalation", "Escalation"],
  ["maintenance", "Maintenance"],
  ["developers", "API and developers"],
  ["billing", "Plan and billing"],
  ["audit", "Audit log"],
  ["account", "Your account"],
];
const BOARD = [
  ["board", "Monitors"],
  ["journey", "Journeys"],
  ["heartbeats", "Heartbeats"],
  ["dependencies", "Dependencies"],
];

function TopBar({ active }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-sheet/95 backdrop-blur-[2px]">
      <div className="wrap flex h-14 items-center gap-6">
        <a href="#board" className="shrink-0"><Wordmark /></a>
        <span className="hidden md:inline text-muted">/</span>
        <span className="hidden md:inline text-[14px] font-[560]">{org.name}</span>
        <nav aria-label="Main" className="hidden xl:flex items-center gap-5 ml-2">
          {NAV.map(([id, name]) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? "page" : undefined} className={`text-[14px] ${active === id ? "font-[600] text-ink" : "text-ink-2 hover:text-ink"}`}>{name}</a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <a href="#incident" className="inline-flex items-center gap-2 border border-down px-2.5 py-1 text-[13px] font-[580] text-down">
            <span className="size-2 bg-down pulse" aria-hidden />1 incident · 6 min
          </a>
          <span className="hidden lg:inline text-[13px] text-muted">On call <span className="text-ink font-[560]">Ada Obi</span></span>
          <button className="hidden md:inline-flex btn btn-line btn-sm text-muted" aria-label="Search"><Icon d={I.search} />Search<Mono className="text-muted">Ctrl K</Mono></button>
          <button className="xl:hidden btn btn-line btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}</button>
        </div>
      </div>
      {open && (
        <nav aria-label="Main" className="xl:hidden border-t border-line bg-sheet rise">
          <div className="wrap grid grid-cols-2 gap-x-6 py-2 sm:grid-cols-4">
            {[...NAV, ...BOARD.slice(1), ...SETTINGS.slice(1)].map(([id, name]) => (
              <a key={id + name} href={`#${id}`} onClick={() => setOpen(false)} className={`py-2.5 text-[15px] border-b border-line ${active === id ? "font-[600]" : "text-ink-2"}`}>{name}</a>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}

function SubNav({ items, active, label }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-5 md:gap-x-6 border-b border-line">
      {items.map(([id, name]) => (
        <a key={id} href={`#${id}`} aria-current={active === id ? "page" : undefined} className="tab">{name}</a>
      ))}
    </nav>
  );
}

/** One app screen: the bars, an optional section nav, a title row, the content. */
export function App({ active, section, sub, title, lead, actions, children }) {
  const top = section === "settings" ? "team" : section === "board" ? "board" : active;
  return (
    <div className="min-h-svh">
      <TopBar active={top} />
      <main className="wrap pb-20">
        {section === "board" && <div className="pt-3"><SubNav items={BOARD} active={sub ?? active} label="Monitors" /></div>}
        {section === "settings" && <div className="pt-3"><SubNav items={SETTINGS} active={sub ?? active} label="Settings" /></div>}
        {(title || actions) && (
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pt-7 pb-6">
            <div className="min-w-0 max-w-[760px]">
              {title && <h1 className="h-title text-[30px] md:text-[34px]">{title}</h1>}
              {lead && <p className="mt-2 text-[15px] text-ink-2">{lead}</p>}
            </div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

/** A titled block on the page: a label row, then its content. */
export function Block({ title, aside, children, className = "" }) {
  return (
    <section className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
        <h2 className="h-sub text-[16px]">{title}</h2>
        {aside && <div className="text-[13px] text-muted">{aside}</div>}
      </div>
      {children}
    </section>
  );
}
