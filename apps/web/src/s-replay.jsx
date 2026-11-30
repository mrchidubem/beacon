// Incident Replay modal: plays back the first minutes of an outage from recorded regional checks and the SHA-256 sealed timeline.
import { useEffect, useMemo, useRef, useState } from "react";
import { fiveAnswers } from "./answers";
import { city, clock, num, regionName } from "./format";
import { useLoad } from "./lib";
import { KIND } from "./s-oncall";
import { I, Icon, Label, Loading, Mono, RegionMap } from "./ui";

const TONE = {
  fail: ["bg-down", "text-down"], open: ["bg-down", "text-down"], page: ["bg-warn-mark", "text-warn"], alert: ["bg-muted", "text-ink-2"],
  ack: ["bg-up", "text-up"], told: ["bg-brand", "text-brand"], resolved: ["bg-up", "text-up"], pass: ["bg-up", "text-up"],
};

function film(inc, timeline, deliveries, checks) {
  const opened = new Date(inc.opened_at).getTime();
  const before = checks.filter((c) => new Date(c.checked_at).getTime() <= opened);
  let lastPass = -1;
  before.forEach((c, i) => c.ok && (lastPass = i));
  let lead = before.slice(lastPass + 1).filter((c) => !c.ok);
  if (!lead.length) lead = before.filter((c) => !c.ok).slice(-6);
  const seen = new Set();
  const ev = lead.slice(-9).map((c) => {
    const first = !seen.has(c.region);
    seen.add(c.region);
    return {
      at: c.checked_at, kind: "fail", region: c.region, colo: c.colo,
      title: `${city(c.colo) ?? regionName(c.region)}: ${c.status_code ?? "no answer"}${c.latency_ms != null ? ` in ${num(c.latency_ms)} ms` : ""}`,
      note: first && seen.size === 2 ? "A second region agrees. This is real." : first && seen.size > 2 ? "Another region agrees." : c.error,
    };
  });
  for (const e of timeline) {
    const b = e.body ?? {};
    if (e.kind === "incident.opened") ev.push({ at: e.at, kind: "open", title: "Incident opened", note: `${(b.regions ?? inc.regions).length} region${(b.regions ?? inc.regions).length === 1 ? "" : "s"} agree.${b.cause ? ` Likely cause: ${b.cause}.` : ""}` });
    else if (e.kind === "incident.escalated") ev.push({ at: e.at, kind: "page", title: `Escalation, step ${b.step}`, note: b.to?.length ? `Paged ${b.to.join(", ")}` : "Nobody had a contact set up" });
    else if (e.kind === "incident.acknowledged") ev.push({ at: e.at, kind: "ack", title: `Acknowledged${b.by ? ` by ${b.by}` : ""}`, note: b.via ? `From the ${KIND[b.via] ?? b.via} alert. Escalation stopped.` : "In Beacon. Escalation stopped." });
    else if (e.kind === "status.published") ev.push({ at: e.at, kind: "told", title: "Customers told", note: `“${b.body}”` });
    else if (e.kind === "incident.resolved") ev.push({ at: e.at, kind: "resolved", title: "Resolved", note: `After ${b.minutes} min` });
  }
  for (const x of deliveries) if (x.sent_at) ev.push({ at: x.sent_at, kind: "alert", title: `Alert to ${x.person ?? x.target}`, note: `${KIND[x.kind] ?? x.kind}, sent once` });
  if (inc.resolved_at) {
    const end = new Date(inc.resolved_at).getTime();
    checks.filter((c) => c.ok && new Date(c.checked_at).getTime() > opened && new Date(c.checked_at).getTime() <= end).slice(-2)
      .forEach((c) => ev.push({ at: c.checked_at, kind: "pass", region: c.region, colo: c.colo, title: `${city(c.colo) ?? regionName(c.region)}: ${c.status_code} again`, note: "Passing" }));
  }
  return ev.sort((a, b) => new Date(a.at) - new Date(b.at));
}

const offset = (msVal) => {
  const s = Math.max(0, Math.round(msVal / 1000));
  return s < 3600 ? `+${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `+${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};

export function Replay({ slug, data, onClose }) {
  const { incident: inc, timeline, deliveries, updates } = data;
  const raw = useLoad(`/v1/orgs/${slug}/incidents/${inc.number}/replay`);
  const events = useMemo(() => (raw.data ? film(inc, timeline, deliveries, raw.data.checks) : []), [raw.data, inc, timeline, deliveries]);
  const [n, setN] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const feed = useRef(null);
  const reduce = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  useEffect(() => {
    if (reduce && events.length) {
      setN(events.length);
      setPlaying(false);
    }
  }, [reduce, events.length]);
  useEffect(() => {
    if (!playing || !events.length) return;
    if (n >= events.length) return setPlaying(false);
    const t = setTimeout(() => setN((x) => x + 1), (n === 0 ? 500 : 1100) / speed);
    return () => clearTimeout(t);
  }, [playing, n, events.length, speed]);
  useEffect(() => {
    feed.current?.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [n]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === " ") { e.preventDefault(); setPlaying((p) => (n >= events.length ? (setN(0), true) : !p)); }
      else if (e.key === "ArrowRight") { setPlaying(false); setN((x) => Math.min(events.length, x + 1)); }
      else if (e.key === "ArrowLeft") { setPlaying(false); setN((x) => Math.max(0, x - 1)); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose, n, events.length]);

  const shown = events.slice(0, n);
  const now = shown.at(-1);
  const t0 = events[0] ? new Date(events[0].at).getTime() : 0;
  const isOpen = shown.some((e) => e.kind === "open");
  const told = updates.filter((u) => now && new Date(u.posted_at) <= new Date(now.at));
  const answers = fiveAnswers(inc, told);
  const lit = [isOpen, isOpen, isOpen, isOpen, told.length > 0];
  const state = new Map();
  for (const r of inc.regions) state.set(r, { region: r, colo: null, bad: false, seen: false });
  for (const e of shown) {
    if (e.region) state.set(e.region, { region: e.region, colo: e.colo ?? state.get(e.region)?.colo ?? null, bad: e.kind === "fail", seen: true });
    if (e.kind === "resolved") for (const v of state.values()) v.bad = false;
  }
  const map = [...state.values()].filter((v) => v.seen || isOpen);
  const done = n >= events.length && events.length > 0;

  return (
    <div className="fixed inset-0 z-[90] overflow-y-auto bg-black/60 px-3 py-4 backdrop-blur-sm md:px-8 md:py-8" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Replay of incident ${inc.number}`} className="sheet mx-auto max-w-[1180px] p-5 md:p-7 rise">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Label className="text-brand!">Replay · INC-{inc.number}</Label>
            <h2 className="h-title mt-2 text-[24px] md:text-[30px]">{inc.title}</h2>
            <p className="mt-1 text-[13.5px] text-muted">Played back from the sealed history and recorded probe checks. Space plays or pauses; arrow keys step.</p>
          </div>
          <button type="button" className="btn btn-line btn-sm" onClick={onClose}><Icon d={I.x} />Close</button>
        </div>

        {!raw.data ? (
          <Loading what="Rewinding" rows={3} className="mt-6" />
        ) : !events.length ? (
          <p className="py-10 text-[14px] text-muted">Nothing was kept for this incident: its checks are older than 30 days.</p>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="button" className="btn" onClick={() => (done ? (setN(0), setPlaying(true)) : setPlaying(!playing))} aria-label={playing ? "Pause" : "Play"}>
                <Icon d={playing ? I.pause : I.play} />{done ? "Play again" : playing ? "Pause" : "Play"}
              </button>
              <div className="tabs">{[1, 2, 4].map((s) => <button key={s} type="button" className="tab" aria-selected={speed === s} onClick={() => setSpeed(s)}>{s}×</button>)}</div>
              <input type="range" min={0} max={events.length} value={n} onChange={(e) => { setPlaying(false); setN(Number(e.target.value)); }} aria-label="Position in the replay" className="min-w-[160px] grow accent-[var(--btn-bg)]" />
              <span className="mono text-[24px] font-[650] text-ink tabular-nums" aria-live="off">{now ? offset(new Date(now.at) - t0) : "+0:00"}</span>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
              <ol ref={feed} className="max-h-[56vh] min-h-[280px] overflow-y-auto rounded-[10px] border border-line bg-grid p-3" aria-live="polite">
                {!shown.length && <li className="grid h-[260px] place-items-center text-[14px] text-muted">Everything is quiet. Press play.</li>}
                {shown.map((e, i) => (
                  <li key={i} className={`grid grid-cols-[64px_12px_minmax(0,1fr)] gap-3 rounded-[8px] px-2.5 py-2.5 rise ${i === shown.length - 1 ? "bg-raise" : ""}`}>
                    <Mono className="pt-0.5 text-muted">{offset(new Date(e.at) - t0)}</Mono>
                    <span aria-hidden className={`mt-1.5 size-2 rounded-full ${TONE[e.kind][0]}`} />
                    <span className="min-w-0">
                      <span className={`block text-[14px] font-[620] ${TONE[e.kind][1]}`}>{e.title}</span>
                      {e.note && <span className="block break-words text-[13px] text-ink-2">{e.note}</span>}
                      <Mono className="text-[10.5px] text-muted">{clock(e.at)}</Mono>
                    </span>
                  </li>
                ))}
              </ol>

              <div className="grid content-start gap-4">
                <RegionMap items={map} />
                <dl className="grid gap-2.5 sm:grid-cols-2">
                  {answers.map(([q, a, detail], i) => (
                    <div key={q} className={`rounded-[10px] border p-3.5 transition-all duration-300 ${lit[i] ? "border-brand/40 bg-[var(--brand-tint)]" : "border-line bg-sheet opacity-55"} ${i === 4 ? "sm:col-span-2" : ""}`}>
                      <dt className="label">{q}</dt>
                      <dd className="mt-1 text-[14.5px] font-[630] text-ink">{lit[i] ? a : "…"}</dd>
                      {lit[i] && <dd className="mt-0.5 text-[12.5px] text-ink-2 break-words">{detail}</dd>}
                    </div>
                  ))}
                </dl>
                {done && (
                  <p className="rounded-[10px] bg-up/[0.08] px-4 py-3 text-[13.5px] text-ink-2 ring-1 ring-inset ring-up/25 rise">
                    From the first failure to {inc.acknowledged_at ? "an answer" : "now"}:{" "}
                    <span className="font-[650] text-ink">{offset((inc.acknowledged_at ? new Date(inc.acknowledged_at) : new Date(events.at(-1).at)) - t0).slice(1)}</span>
                    {inc.acknowledged_at ? "." : ", and nobody has acknowledged it yet."}
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
