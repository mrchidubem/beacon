// The Chidubem World Book, inside Beacon: the book's own words, unchanged, World 1 to World 22 (or in the book's own
// order, one request from start to end). Under each check, where it happens for real in Beacon, Ajo and Kyrier, with the
// code as it is today. A drawer runs JavaScript safely and sends real requests to Beacon, to try what the book says.
// Only platform admins can open it; the server checks that on every file.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, navigate } from "./lib";
import { App, I, Icon, Label, Loading, Mono, Problem, useOrg } from "./ui";
import { openTool, RequestPanel, ToolsMenu, ToolWindow } from "./s-tools";

const ORDER_KEY = "beacon:book-order";
const readOrder = () => { try { return localStorage.getItem(ORDER_KEY) ?? "book"; } catch { return "book"; } };
const saveOrder = (v) => { try { localStorage.setItem(ORDER_KEY, v); } catch { /* private window */ } };
const REST = ["zero", "tools", "project", "words"];
/** World 1 to 22, then the parts around them; or the book's own order. */
const ordered = (index, how) => (how === "book" ? index.bookOrder : [...index.parts.filter((p) => p.world).sort((a, b) => a.world - b.world).map((p) => p.id), ...REST]);
const PROJECT = { beacon: ["Beacon", "text-brand"], ajo: ["Ajo", "text-[#6ee7b7]"], kyrier: ["Kyrier", "text-[#93c5fd]"], anywhere: ["Anywhere", "text-ink"] };

let indexCache = null;
const partCache = new Map();
// parts already loaded, readable at once: moving to one of them shows it in the same frame, with no loading flash
const partReady = new Map();
const loadPart = (id) => {
  if (!partCache.has(id)) partCache.set(id, api.get(`/v1/book/${id}.json`).then((d) => (partReady.set(id, d), d)).catch((e) => { partCache.delete(id); throw e; }));
  return partCache.get(id);
};
function useIndex() {
  const [s, set] = useState({ data: indexCache, error: null });
  useEffect(() => {
    if (indexCache) return;
    api.get("/v1/book/index.json").then((d) => set({ data: (indexCache = d), error: null }), (e) => set({ data: null, error: e }));
  }, []);
  return s;
}

/** The book's own stylesheet (made by the builder from the book file), added to the page once. */
let cssAsked = false;
function useBookLook() {
  useEffect(() => {
    if (cssAsked) return;
    cssAsked = true;
    api.get("/v1/book/front.json").then((f) => {
      if (!f.css || document.getElementById("wbk-css")) return;
      const el = document.createElement("style");
      el.id = "wbk-css";
      el.textContent = f.css;
      document.head.appendChild(el);
    }, () => { cssAsked = false; });
  }, []);
}

let storiesCache = null;
const loadStories = () => (storiesCache ??= api.get("/v1/book/stories.json").catch((e) => { storiesCache = null; throw e; }));
/** check id → the story steps that pass through it */
const storiesByCheck = (s) => {
  const by = {};
  for (const st of s.stories) st.steps.forEach((step, i) => (step.checks ?? []).forEach((c) => (by[c] ??= []).push({ id: st.id, title: st.title, n: i + 1 })));
  return by;
};

/** `code` and **bold** in a link's words, nothing else. */
function Words({ text }) {
  return String(text).split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith("`") ? <code key={i}>{x.slice(1, -1)}</code> : x.startsWith("**") ? <strong key={i}>{x.slice(2, -2)}</strong> : x));
}

/* ---------- the contents ---------- */

/** "How to read this book": the reader's guide, folded away until it's opened (it stays open once you've opened it). */
const HOW = [
  ["The road", "The worlds in the book's own order (22, 20, 5, 2 … 1), numbered 1 to 26. The lit station is where you are."],
  ["A check", "The book's own words, untouched. Under each of its 7 steps, rows headed In Beacon, In Ajo and In Kyrier show that step in each project. Each world's 8 stages have a box too."],
  ["The buttons", "Open the code shows the real file with a note on each line. Open the command says what to type and where. Run this request sends it to Beacon from the page."],
  ["Getting around", "Search with / or the box on the right; j and k move between checks. Links to other worlds open in a preview, so you stay put; Back returns you."],
  ["Tools (bottom right)", "One window over the page, with a Universal, Beacon, Ajo or Kyrier switch: the database, the queues, Redis, caching, a request, the checkers, the settings and the live log."],
  ["The practice labs", "The database is a real PostgreSQL in your browser: practice shop tables plus Beacon's, Ajo's and Kyrier's tables built from their real migrations. Click a table, double-click a cell to change it, or run any SQL. Redis and the queue are practice copies you can type into. Nothing touches a real product; Reset starts fresh."],
  ["Try it", "Runs JavaScript in a sandbox that can't reach anything."],
];
function HowToRead() {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem("beacon:book-how") !== "closed"; } catch { return true; } });
  const toggle = (e) => { const o = e.currentTarget.open; setOpen(o); try { localStorage.setItem("beacon:book-how", o ? "open" : "closed"); } catch { /* private window */ } };
  return (
    <details open={open} onToggle={toggle} className="sheet mb-8 p-5" style={{ fontFamily: '"Comic Sans MS", "Comic Sans", "Comic Neue", cursive' }}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
        <span><span className="block text-[12px] font-[650] uppercase tracking-wide text-brand">How to read this book</span><span className="block text-[15px] font-bold italic text-ink">The road, the checks, the buttons, Tools and the practice labs</span></span>
        <span className="text-[13px] text-muted">{open ? "Hide" : "Show"}</span>
      </summary>
      <dl className="mt-4 grid gap-x-8 gap-y-3 md:grid-cols-2">
        {HOW.map(([k, v]) => <div key={k}><dt className="text-[13.5px] font-bold italic text-ink">{k}</dt><dd className="mt-0.5 text-[13.5px] leading-[1.6] text-ink-2">{v}</dd></div>)}
      </dl>
    </details>
  );
}

export function BookHome() {
  const { base, me } = useOrg();
  const idx = useIndex();
  const [how, setHow] = useState(readOrder);
  if (!me.platform_admin) return <App title="Not found" lead="There's nothing here." />;
  if (!idx.data) return <App active="/book" title="The World Book">{idx.error ? <Problem error={idx.error} /> : <Loading />}</App>;
  const parts = new Map(idx.data.parts.map((p) => [p.id, p]));
  const list = ordered(idx.data, how).map((id) => parts.get(id));
  const checks = idx.data.parts.reduce((n, p) => n + p.checks, 0);
  const linked = idx.data.parts.reduce((n, p) => n + p.linked, 0);
  return (
    <App active="/book" title="The World Book" lead="Every world of the book in its own words. Under each check: where it happens for real, in Beacon, Ajo and Kyrier."
      actions={<div role="radiogroup" aria-label="Order" className="flex rounded-[10px] border border-line p-0.5 text-[13px]">
        {[["book", "The book's order"], ["number", "World 1 to 22"]].map(([v, t]) => (
          <button key={v} role="radio" aria-checked={how === v} onClick={() => { setHow(v); saveOrder(v); }} className={`rounded-[8px] px-3 py-1.5 ${how === v ? "bg-white/[0.08] font-[600] text-ink" : "text-muted"}`}>{t}</button>
        ))}
      </div>}>
      <HowToRead />
      {idx.data.stories?.length > 0 && (
        <section className="mb-8">
          <h2 className="h-sub text-[16px]">Stories: the book, happening in Beacon</h2>
          <p className="mt-1 text-[13px] text-muted">Real journeys through the product, step by step, each step joined to its screen, its worlds and its code.</p>
          <ol className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {idx.data.stories.map((s) => (
              <li key={s.id}><a href={`${base}/book/stories/${s.id}`} className="sheet flex h-full flex-col gap-1.5 p-4 hover:border-line-2">
                <span className="text-[12px] font-[700] uppercase tracking-wide text-brand">{s.kind === "map" ? "The platform" : "User story"}</span>
                <span className="text-[15.5px] font-[600] leading-snug">{s.title}</span>
                <span className="mt-auto text-[12.5px] text-muted">{s.steps} steps</span>
              </a></li>
            ))}
          </ol>
        </section>
      )}
      <p className="mb-5 text-[13px] text-muted"><Mono>{checks}</Mono> checks in the book · <Mono>{linked}</Mono> joined to real code so far · built {new Date(idx.data.built).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((p, i) => (
          <li key={p.id}>
            <a href={`${base}/book/${p.id}`} className="sheet flex h-full flex-col gap-2 p-4 transition-colors hover:border-line-2">
              <span className="flex items-baseline justify-between gap-3"><Mono className="text-muted">{p.world ? `World ${p.world}` : p.title.split(" · ")[0]}</Mono>{how === "book" && <Mono className="text-[11px] text-muted">{i + 1} of {list.length}</Mono>}</span>
              <span className="text-[15.5px] font-[600] leading-snug">{p.title.replace(/^(World \d+|0|T|P|G) · /, "")}</span>
              <span className="text-[12px] uppercase tracking-wide text-muted">{p.eyebrow}</span>
              {p.checks > 0 && (
                <span className="mt-auto pt-2">
                  <span className="flex justify-between text-[12px] text-muted"><span>{p.checks} checks</span><span>{p.linked ? `${p.linked} joined to real code` : "not joined yet"}</span></span>
                  <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/[0.06]"><span className="block h-full bg-gradient-to-r from-[#ffb35c] to-[#ff4f5e]" style={{ width: `${Math.round((p.linked / p.checks) * 100)}%` }} /></span>
                </span>
              )}
            </a>
          </li>
        ))}
      </ol>
    </App>
  );
}

/* ---------- one part ---------- */

function LinkItem({ x }) {
  const [name, tone] = PROJECT[x.project] ?? [x.project, "text-ink"];
  return (
    <div className="wb-link">
      <p className="flex flex-wrap items-baseline gap-x-2"><span className={`text-[12px] font-[700] uppercase tracking-wide ${tone}`}>{name}</span>{x.notYet ? <span className="text-[12px] font-[600] uppercase tracking-wide text-muted">not yet</span> : null}</p>
      {(x.notYet ?? x.says) ? <p className="mt-1 text-[14.5px] leading-[1.6]"><Words text={x.notYet ?? x.says} /></p> : null}
      {x.code && (
        <figure className="mt-2">
          <figcaption className="flex justify-between gap-3 text-[12px] text-muted"><Mono className="break-all">{x.file}:{x.from}{x.to > x.from ? `–${x.to}` : ""}</Mono></figcaption>
          <pre className="wb-pre"><code>{x.code}</code></pre>
        </figure>
      )}
    </div>
  );
}

/** One row of a card, the book's way: a bar with the step's name, then its words. */
const Bar = ({ children }) => <tr><th className="bar" colSpan={2}>{children}</th></tr>;
const Full = ({ children }) => <tr><td className="full" colSpan={2}>{children}</td></tr>;
const Row = ({ k, children }) => <tr><th scope="row">{k}</th><td>{children}</td></tr>;
const paras = (v) => [].concat(v ?? []).map((t, i) => <p key={i}><Words text={t} /></p>);

/** A project's own telling of a check, in the book's seven steps: what you know, the problem, the story, the tool,
 *  right, wrong, in your words. The real code sits with the story. */
function ProjectCard({ x }) {
  const c = x.card;
  return (
    <div className="min-w-0">
      <div className="table-wrap"><table className="data card"><colgroup><col className="lab" /><col /></colgroup><tbody>
        {c.know && <><Bar>1 · WHAT YOU KNOW</Bar><Full>{paras(c.know)}</Full></>}
        {c.problem && <><Bar>2 · THE PROBLEM</Bar><Full>{paras(c.problem)}</Full></>}
        {c.story && <><Bar>3 · THE STORY</Bar><Full>{paras(c.story)}</Full></>}
      </tbody></table></div>
      {c.steps?.length > 0 && (
        <div className="table-wrap"><table className="data"><thead><tr><th scope="col">Step</th><th scope="col">What happens</th><th scope="col">What you see</th></tr></thead>
          <tbody>{c.steps.map(([a, b], i) => <tr key={i}><th scope="row">{i + 1}</th><td><Words text={a} /></td><td><Words text={b} /></td></tr>)}</tbody></table></div>
      )}
      {x.code && (
        <figure className="code"><figcaption><span>THE REAL CODE · {x.file}:{x.from}{x.to > x.from ? `–${x.to}` : ""}</span></figcaption><pre><code>{x.code}</code></pre></figure>
      )}
      {c.tool && (
        <div className="table-wrap"><table className="data card"><colgroup><col className="lab" /><col /></colgroup><tbody>
          <Bar>4 · THE TOOL (RUN IT YOURSELF)</Bar>
          {c.tool.what && <Row k="WHAT IT IS">{paras(c.tool.what)}</Row>}
          {c.tool.where && <Row k="WHERE YOU TYPE IT">{paras(c.tool.where)}</Row>}
          {c.tool.type && <Row k="YOU TYPE"><pre className="wb-pre"><code>{c.tool.type}</code></pre></Row>}
          {c.tool.good && <Row k="RIGHT LOOKS LIKE"><pre className="wb-pre"><code>{c.tool.good}</code></pre></Row>}
          {c.tool.bad && <Row k="WRONG LOOKS LIKE"><pre className="wb-pre"><code>{c.tool.bad}</code></pre></Row>}
        </tbody></table></div>
      )}
      <div className="table-wrap"><table className="data card"><colgroup><col className="lab" /><col /></colgroup><tbody>
        {c.right && <><Bar>5 · RIGHT</Bar><Full>{paras(c.right)}</Full></>}
        {c.wrong && <><Bar>6 · WRONG</Bar><Full>{paras(c.wrong)}</Full></>}
        {c.words && <><Bar>7 · IN YOUR WORDS</Bar><Full>{paras(c.words)}</Full></>}
      </tbody></table></div>
    </div>
  );
}

/** The book's seven steps, as the book labels them. Steps 1-5 are bars inside its cards; 6 and 7 head their own tables. */
const STEPS = [["know", /^1 · /], ["problem", /^2 · /], ["story", /^3 · /], ["tool", /^4 · /], ["right", /^5 · /], ["wrong", /^6 · /], ["words", /^7 · /]];
const NAMES = { beacon: "In Beacon", ajo: "In Ajo", kyrier: "In Kyrier" };

/** The buttons a project's step carries: open the code, open the command, run the request, open a table or a queue. */
function StepButtons({ x, step }) {
  const c = x.card;
  const out = [];
  if (x.code && (step === "story" || step === "know")) out.push(["Open the code", () => openTool({ kind: "code", title: `${NAMES[x.project]} · ${x.file}`, x: { ...x, projectName: NAMES[x.project].replace("In ", ""), explain: c.explain, plain: c.plain } })]);
  if (step === "tool" && c.tool?.type) out.push(["Open the command", () => openTool({ kind: "command", title: NAMES[x.project], tool: c.tool })]);
  if (step === "tool" && c.tool?.request) out.push(["Run this request", () => openTool({ kind: "request", ...c.tool.request, auto: true })]);
  for (const o of c.open?.[step] ?? []) out.push([o.label, () => openTool({ project: x.project, ...o })]);
  if (!out.length) return null;
  return <p className="wbk-actions">{out.map(([label, fn]) => <button key={label} type="button" className="wbk-btn" onClick={fn}>{label}</button>)}</p>;
}

/** Beacon, Ajo and Kyrier for one step of one check, under the book's universal words for that step. */
function StepProjects({ items, step }) {
  const order = ["beacon", "ajo", "kyrier"];
  const rows = order.map((pr) => items.find((x) => x.project === pr)).filter(Boolean);
  return (
    <div className="wbk-projects">
      {rows.map((x) => {
        const c = x.card;
        const text = c ? c[step] : step === "know" ? (x.notYet ?? x.says) : null;
        if (!text && !(c && step === "tool" && c.tool)) return null;
        return (
          <div key={x.project} className="wbk-project">
            <p><b><i>{NAMES[x.project]}</i></b>{x.notYet && !c ? " · not yet" : ""}</p>
            {step === "tool" && c?.tool ? (
              <>
                {c.tool.what && <p><Words text={c.tool.what} /></p>}
                {c.tool.where && <p><b>Where you type it:</b> <Words text={c.tool.where} /></p>}
              </>
            ) : [].concat(text).map((t, i) => <p key={i}><Words text={t} /></p>)}
            {step === "story" && c?.steps?.length > 0 && (
              <table className="data"><thead><tr><th>Step</th><th>What happens</th><th>What you see</th></tr></thead>
                <tbody>{c.steps.map(([a, b2], i) => <tr key={i}><th>{i + 1}</th><td><Words text={a} /></td><td><Words text={b2} /></td></tr>)}</tbody></table>
            )}
            {c && <StepButtons x={x} step={step} />}
          </div>
        );
      })}
    </div>
  );
}

/** The projects as tabs when they're told in full; one at a time, so each reads like the book. */
function ProjectTabs({ items }) {
  const order = ["beacon", "ajo", "kyrier", "anywhere"];
  const list = [...items].sort((a, b) => order.indexOf(a.project) - order.indexOf(b.project));
  const [on, setOn] = useState(0);
  const x = list[on];
  return (
    <div className="mt-2">
      <div role="tablist" aria-label="Projects" className="flex flex-wrap gap-1">
        {list.map((it, i) => {
          const [name, tone] = PROJECT[it.project] ?? [it.project, "text-ink"];
          return <button key={i} role="tab" aria-selected={i === on} onClick={() => setOn(i)} className={`rounded-[8px] px-3 py-1.5 text-[12.5px] font-[700] uppercase tracking-wide ${i === on ? `bg-white/[0.08] ${tone}` : "text-muted hover:text-ink"}`}>{name}{it.notYet ? " · not yet" : ""}</button>;
        })}
      </div>
      <div className="mt-3">{x.card ? <ProjectCard x={x} /> : <LinkItem x={x} />}</div>
    </div>
  );
}

function Links({ title = "In real projects", items, stories, nav }) {
  const { base } = useOrg();
  if (!items?.length && !stories?.length && !nav) return null;
  const full = items?.some((x) => x.card);
  return (
    <section className="wb-links" aria-label={title}>
      {items?.length > 0 && <><Label>{title}</Label>{full ? <ProjectTabs items={items} /> : <div className="mt-2 grid gap-4">{items.map((x, i) => <LinkItem key={i} x={x} />)}</div>}</>}
      {nav && (
        <p className={`flex flex-wrap justify-between gap-2 text-[12.5px] ${items?.length ? "mt-4 border-t border-dashed border-line pt-3" : ""}`}>
          {nav.prev ? <a href={`#${nav.prev}`} className="underline underline-offset-2">← Previous check</a> : <span />}
          {nav.next && <a href={`#${nav.next}`} className="underline underline-offset-2">Next check →</a>}
        </p>
      )}
      {stories?.length > 0 && (
        <p className={`text-[13px] text-muted ${items?.length ? "mt-4 border-t border-dashed border-line pt-3" : ""}`}>
          <span className="font-[600] text-ink-2">Happens in: </span>
          {stories.map((s, i) => <span key={s.id + s.n}>{i ? " · " : ""}<a className="underline underline-offset-2" href={`${base}/book/stories/${s.id}#step-${s.n}`} onClick={(e) => { e.preventDefault(); peek({ story: s.id, n: s.n }); }}>{s.title}, step {s.n}</a></span>)}
        </p>
      )}
    </section>
  );
}

/** The same step on other platforms and languages: written examples, not code from a project, and labelled so. */
function Elsewhere({ items }) {
  const [on, setOn] = useState(0);
  const x = items[on];
  return (
    <div className="mt-3 min-w-0 rounded-[12px] border border-line p-3">
      <p className="text-[11.5px] font-[700] uppercase tracking-wide text-muted">On other platforms <span className="font-[500] normal-case tracking-normal">· written examples, not from a project</span></p>
      <div role="tablist" className="mt-2 flex flex-wrap gap-1">{items.map((it, i) => <button key={it.platform} role="tab" aria-selected={i === on} onClick={() => setOn(i)} className={`rounded-[7px] px-2.5 py-1 text-[12.5px] ${i === on ? "bg-white/[0.08] font-[600] text-ink" : "text-muted hover:text-ink"}`}>{it.platform}</button>)}</div>
      {x.says && <p className="mt-2 text-[14px] leading-[1.6] text-ink-2"><Words text={x.says} /></p>}
      {x.code && <pre className="wb-pre"><code>{x.code}</code></pre>}
    </div>
  );
}

/* ---------- a story: the book happening in Beacon, step by step ---------- */

/** One step of a story: what you do, true anywhere, here in Beacon, the checks it touches, the code, other platforms.
 *  The checks open in the preview window, so the story stays where it is. */
function StoryStep({ step, titles }) {
  const { base } = useOrg();
  return (
    <>
      <p className="text-[16px] font-[600] leading-snug text-ink"><Words text={step.does} /></p>
      {step.screen != null && <a href={`${base}${step.screen}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[13px] text-brand underline-offset-2 hover:underline">Open this screen in a new tab <Icon d={I.out} className="size-3.5" /></a>}
      {step.anywhere && <p className="mt-2 max-w-[75ch] text-[15px] leading-[1.65]"><span className="mr-2 text-[11.5px] font-[700] uppercase tracking-wide text-ink">Anywhere</span><Words text={step.anywhere} /></p>}
      {step.says && <p className="mt-2 max-w-[75ch] text-[15px] leading-[1.65] text-ink-2">{step.anywhere && <span className="mr-2 text-[11.5px] font-[700] uppercase tracking-wide text-brand">Here</span>}<Words text={step.says} /></p>}
      {step.checks?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {step.checks.map((c) => {
            const [pid, t] = titles[c] ?? [];
            return <button key={c} type="button" onClick={() => peek({ part: pid, id: `c${c.replace(".", "-")}` })} title={t} className="rounded-full px-2.5 py-1 text-left text-[12px] ring-1 ring-inset ring-line-2 hover:ring-brand"><span className="mono text-muted">{c}</span> {t?.split(" · ").slice(1).join(" · ")}</button>;
          })}
        </div>
      )}
      {step.code?.map((x, j) => <div key={j} className="mt-3 min-w-0"><LinkItem x={{ ...x, says: x.says ?? "" }} /></div>)}
      {step.elsewhere?.length > 0 && <Elsewhere items={step.elsewhere} />}
    </>
  );
}

/* ---------- the preview window: another check, section or story step, over the page you're reading ---------- */

/** Ask for a preview from anywhere: peek({ part, id }) for the book, peek({ story, n }) for a story step. */
export const peek = (target) => dispatchEvent(new CustomEvent("book:peek", { detail: target }));
const CHECK_ID = /^c\d+-\d+$/;

/** The book's HTML for one id: a check's whole box, a section up to the next section, or a part's first section. */
function cut(html, id, partId) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  if (CHECK_ID.test(id)) return root.querySelector(`#k${id.slice(1)}`)?.outerHTML ?? "";
  const start = id === partId ? root.querySelector("h3") : root.querySelector(`[id="${id}"]`);
  if (!start) return "";
  const head = id === partId ? (root.querySelector(".part-head")?.outerHTML ?? "") : "";
  let out = head + start.outerHTML;
  for (let n = start.nextElementSibling; n && n.tagName !== "H3"; n = n.nextElementSibling) out += n.outerHTML;
  return out;
}

export function Peek() {
  const { base } = useOrg();
  useBookLook();
  const [stack, setStack] = useState([]);
  const [shown, setShown] = useState(null);
  const target = stack.at(-1);
  useEffect(() => {
    const on = (e) => setStack((s) => [...s, e.detail]);
    addEventListener("book:peek", on);
    return () => removeEventListener("book:peek", on);
  }, []);
  useEffect(() => {
    if (!target) return setShown(null);
    let live = true;
    setShown(null);
    if (target.story) loadStories().then((s) => {
      const st = s.stories.find((x) => x.id === target.story);
      if (live) setShown({ kind: "story", st, step: st?.steps[target.n - 1], titles: s.checkTitles });
    });
    else loadPart(target.part).then((d) => {
      const key = CHECK_ID.test(target.id) ? target.id.slice(1).replace("-", ".") : target.id;
      if (live) setShown({ kind: "book", title: d.title, html: cut(d.html, target.id, target.part), links: d.links.checks[key] });
    });
    return () => { live = false; };
  }, [target]);
  useEffect(() => {
    if (!target) return;
    const key = (e) => { if (e.key === "Escape") setStack([]); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [target]);
  if (!target) return null;
  const close = () => setStack([]);
  const back = () => setStack((s) => s.slice(0, -1));
  const full = target.story ? `${base}/book/stories/${target.story}#step-${target.n}` : `${base}/book/${target.part}${target.id !== target.part ? `#${target.id}` : ""}`;
  // links inside the preview open in the preview too, with Back
  const inner = (e) => {
    const a = e.target.closest?.("a[href^='#']");
    if (!a || !indexCache) return;
    e.preventDefault();
    const id = a.getAttribute("href").slice(1);
    const where = indexCache.anchors[id];
    if (where) setStack((s) => [...s, { part: where, id }]);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/55 px-3 py-6 backdrop-blur-[2px] md:py-12" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label="Preview" className="theme-light wbk-paper rise w-full max-w-[880px] p-5 md:p-8" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div className="flex min-w-0 items-center gap-2">
            {stack.length > 1 && <button className="btn btn-ghost btn-sm" onClick={back}><Icon d="M13 8H3M7.5 3.5 3 8l4.5 4.5" />Back</button>}
            <span className="truncate text-[12.5px] text-muted">{shown?.kind === "story" ? `Story · ${shown.st?.title} · step ${target.n}` : shown?.title ?? "…"}</span>
          </div>
          <div className="flex items-center gap-2">
            <a href={full} onClick={close} className="btn btn-line btn-sm">Open it in the book <Icon d={I.arrow} /></a>
            <button className="btn btn-ghost btn-sm" onClick={close} aria-label="Close"><Icon d={I.x} /></button>
          </div>
        </div>
        {!shown ? <Loading /> : shown.kind === "story" ? (shown.step ? <StoryStep step={shown.step} titles={shown.titles} /> : <p>That step isn't there.</p>) : (
          <div onClick={inner}>
            <div className="wbk" dangerouslySetInnerHTML={{ __html: shown.html }} />
            {shown.links?.length > 0 && <Links items={shown.links} />}
          </div>
        )}
      </div>
    </div>
  );
}

export function BookStory({ story }) {
  const { base, me } = useOrg();
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => void loadStories().then(setS, setError), []);
  useEffect(() => { if (s && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, [s]);
  if (!me.platform_admin) return <App title="Not found" lead="There's nothing here." />;
  if (error) return <App active="/book" title="The World Book"><Problem error={error} /></App>;
  if (!s) return <App active="/book" title="The World Book"><Loading /></App>;
  const st = s.stories.find((x) => x.id === story);
  if (!st) return <App active="/book" title="No such story" />;
  const at = s.stories.indexOf(st);
  const next = s.stories[at + 1];
  return (
    <App active="/book" title={null}>
      <p className="pt-6 text-[13px] text-muted"><a href={`${base}/book`} className="underline underline-offset-2">The World Book</a> / {st.kind === "map" ? "The platform" : "Stories"}</p>
      <h1 className="h-title mt-2 text-[32px] leading-tight">{st.title}</h1>
      <p className="mt-2 max-w-[70ch] text-[15.5px] text-ink-2"><Words text={st.who} /></p>
      <ol className="relative mt-8 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 border-l border-line pl-6">
        {st.steps.map((step, i) => <li key={i} id={`step-${i + 1}`} className="relative min-w-0 scroll-mt-4"><span className="mono absolute -left-[37px] top-0 grid size-[26px] place-items-center rounded-full border border-line bg-sheet text-[12px]">{i + 1}</span><StoryStep step={step} titles={s.checkTitles} /></li>)}
      </ol>
      {next && <a href={`${base}/book/stories/${next.id}`} className="sheet mt-12 block p-4"><Label>Next story</Label><span className="mt-1 block font-[600]">{next.title}</span></a>}
      <Peek />
    </App>
  );
}

export function BookPart({ part }) {
  const { base, me } = useOrg();
  useBookLook();
  const idx = useIndex();
  const [data, setData] = useState(() => partReady.get(part) ?? null);
  const [error, setError] = useState(null);
  const [slots, setSlots] = useState([]);
  const [tryCode, setTryCode] = useState(null);
  // after any jump (a link to another check, a story, a search result) a Back button stays at hand
  const [jumped, setJumped] = useState(() => !!location.hash);
  useEffect(() => {
    const on = () => setJumped(true);
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const [storyMap, setStoryMap] = useState(() => null);
  useEffect(() => void loadStories().then((s) => setStoryMap(storiesByCheck(s)), () => setStoryMap({})), []);
  const body = useRef(null);
  useEffect(() => {
    let live = true;
    setData(partReady.get(part) ?? null);
    if (!location.hash) scrollTo({ top: 0 });
    loadPart(part).then((d) => live && setData(d), (e) => live && setError(e));
    return () => { live = false; };
  }, [part]);
  // the next part loads while you read this one, so moving on is instant
  useEffect(() => {
    if (!idx.data || !data) return;
    const list = ordered(idx.data, readOrder());
    const n = list[list.indexOf(part) + 1];
    if (n) loadPart(n).catch(() => {});
  }, [idx.data, data, part]);
  const [here, setHere] = useState(null);
  const [find, setFind] = useState(() => !!findCarry);
  // where you are: the last heading above the top of the screen
  useEffect(() => {
    const root = body.current;
    if (!root || !data) return;
    const heads = [...root.querySelectorAll("h3[id], h4[id]")];
    const on = () => {
      let cur = null;
      for (const h of heads) { if (h.getBoundingClientRect().top < 175) cur = h.id; else break; }
      setHere(cur);
    };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, [data]);
  // keys: j and k the next and previous check, [ and ] the previous and next world, / to search the book
  useEffect(() => {
    if (!idx.data || !data) return;
    const key = (e) => {
      if (e.target.closest?.("input, textarea, select, [contenteditable]") || e.ctrlKey || e.metaKey || e.altKey) return;
      const list = ordered(idx.data, readOrder());
      const at = list.indexOf(part);
      if (["[", "]", "j", "k"].includes(e.key)) e.preventDefault();
      if (e.key === "]" && list[at + 1]) navigate(`${base}/book/${list[at + 1]}`);
      else if (e.key === "[" && list[at - 1]) navigate(`${base}/book/${list[at - 1]}`);
      else if (e.key === "/") { e.preventDefault(); setFind(true); }
      else if (e.key === "j" || e.key === "k") {
        const heads = [...body.current.querySelectorAll("h4[id]")];
        const i = heads.findIndex((h) => h.getBoundingClientRect().top > 185);
        const to = e.key === "j" ? heads[i < 0 ? heads.length - 1 : i] : heads[Math.max(0, (i < 0 ? heads.length : i) - 2)];
        to?.scrollIntoView({ behavior: "smooth" });
      }
    };
    // capture: the book's keys come before the app's own shortcuts
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [idx.data, data, part, base]);

  // after the book's own HTML is in: a place under each joined check for its links, and a Try button on JavaScript
  useLayoutEffect(() => {
    const root = body.current;
    if (!root || !data) return;
    const made = [];
    const slot = (after, key, items, title) => {
      const el = document.createElement("div");
      after.insertAdjacentElement("afterend", el);
      made.push({ el, key, items, title });
    };
    // every check gets a place (its links, its stories, and the way to the checks before and after it);
    // a stage heading gets one when its stage is told for the projects
    const keys = new Set([...Object.keys(data.links.checks), ...data.checks.map(([id]) => id)]);
    for (const key of keys) {
      const at = root.querySelector(`#k${key.replace(".", "-")}`) ?? root.querySelector(`[id="${key}"]`);
      if (at) slot(at, key, data.links.checks[key] ?? [], /^w\d+-s\d$/.test(key) ? "This stage in real projects" : undefined);
    }
    // a check told in full: under each of the book's seven steps, that step in Beacon, Ajo and Kyrier
    for (const [key, items] of Object.entries(data.links.checks)) {
      if (!items.some((x) => x.card)) continue;
      const box = root.querySelector(`#k${key.replace(".", "-")}`);
      if (!box) continue;
      for (const [step, label] of STEPS) {
        const bar = [...box.querySelectorAll("th.bar")].find((th) => label.test(th.textContent.trim()));
        if (bar) {
          // the step's rows run until the next bar; the projects go after the last of them
          let row = bar.closest("tr");
          while (row.nextElementSibling && !row.nextElementSibling.querySelector("th.bar")) row = row.nextElementSibling;
          const tr = document.createElement("tr");
          const td = document.createElement("td");
          td.colSpan = 2;
          td.className = "full";
          tr.appendChild(td);
          row.insertAdjacentElement("afterend", tr);
          made.push({ el: td, key: `${key}:${step}`, items, step, holder: tr });
          continue;
        }
        const head = [...box.querySelectorAll("thead th")].find((th) => label.test(th.textContent.trim()));
        const wrap = head?.closest(".table-wrap") ?? head?.closest("table");
        if (wrap) {
          const el = document.createElement("div");
          wrap.insertAdjacentElement("afterend", el);
          made.push({ el, key: `${key}:${step}`, items, step });
        }
      }
    }
    if (data.links.intro?.length) {
      const h = root.querySelectorAll("h3")[1];
      if (h) { const el = document.createElement("div"); h.insertAdjacentElement("beforebegin", el); made.push({ el, key: "intro", items: data.links.intro, title: "This world in real projects" }); }
    }
    for (const fig of root.querySelectorAll("figure.code")) {
      const code = fig.querySelector("code")?.textContent ?? "";
      if (!/(=>|console\.|function |const |let |await |\.then\(|new Promise|class )/.test(code) || /^\s*(\$|curl |git |npm |npx |wrangler |docker |kubectl |psql |redis-cli )/m.test(code)) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "wb-try";
      b.textContent = "Try it";
      b.dataset.code = code;
      fig.querySelector("figcaption")?.appendChild(b);
    }
    setSlots(made);
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    return () => made.forEach((m) => (m.holder ?? m.el).remove());
  }, [data, storyMap]);

  if (!me.platform_admin) return <App title="Not found" lead="There's nothing here." />;
  if (error) return <App active="/book" title="The World Book"><Problem error={error} /></App>;
  if (!data || !idx.data) return <App active="/book" title={null}>{idx.data && <Lane index={idx.data} part={part} order={ordered(idx.data, readOrder())} />}<Loading /></App>;
  const list = ordered(idx.data, readOrder());
  const at = list.indexOf(part);
  const prev = list[at - 1] && idx.data.parts.find((p) => p.id === list[at - 1]);
  const next = list[at + 1] && idx.data.parts.find((p) => p.id === list[at + 1]);
  const ids = data.checks.map(([id]) => `c${id.replace(".", "-")}`);
  const navOf = (key) => {
    if (!/^\d+\.\d+$/.test(key)) return null;
    const i = ids.indexOf(`c${key.replace(".", "-")}`);
    return { prev: ids[i - 1], next: ids[i + 1] };
  };
  const go = (e) => {
    const t = e.target;
    if (t.classList?.contains("wb-try")) return setTryCode(t.dataset.code);
    const a = t.closest?.("a[href^='#']");
    if (!a) return;
    e.preventDefault();
    const id = a.getAttribute("href").slice(1);
    const where = idx.data.anchors[id];
    // a jump inside the book is a step in the browser's history, so Back returns to where you were
    if (where === part) { history.pushState(null, "", `#${id}`); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); setJumped(true); }
    else if (where) peek({ part: where, id });
  };
  return (
    <App active="/book" title={null}>
      <Lane index={idx.data} part={part} order={list} />
      <div className="flex items-center justify-between gap-3 pt-5">
        <p className="min-w-0 truncate text-[13px] text-muted"><a href={`${base}/book`} className="underline underline-offset-2">The World Book</a> / {data.title.split(" · ")[0]}</p>
        {!find && <button className="btn btn-ghost btn-sm xl:hidden" onClick={() => setFind(true)} aria-label="Search the book"><Icon d={I.search} />Search</button>}
      </div>
      <div className="flex items-start gap-10">
        <div className="min-w-0 flex-1">
          {find && <Find key={part} index={idx.data} order={list} body={body} part={part} ready={slots.length} onJump={() => setJumped(true)} onClose={() => setFind(false)} />}
          <div className="theme-light wbk-paper rise">
            <article key={part} className="wbk" ref={body} onClick={go} dangerouslySetInnerHTML={{ __html: data.html }} />
          </div>
          {slots.map((s) => createPortal(s.step ? <StepProjects items={s.items} step={s.step} /> : <Links items={s.items.filter((x) => !x.card)} title={s.title} stories={storyMap?.[s.key]} nav={navOf(s.key)} />, s.el, s.key))}
          {data.links.extra?.length > 0 && <h3 className="wb-extra-title">More from real projects</h3>}
          {data.links.extra?.map((e) => <section key={e.title} className="theme-light wbk-paper wbk mt-6"><h4>{e.title}</h4><p><Words text={e.says} /></p><Links items={e.items} /></section>)}
        </div>
        <Outline part={idx.data.parts.find((p) => p.id === part)} checks={data.checks} linked={data.links.checks} here={here} onFind={() => setFind(true)} />
      </div>
      <nav className="mt-12 grid gap-3 border-t border-line pt-6 sm:grid-cols-2" aria-label="Next and previous">
        {prev ? <a href={`${base}/book/${prev.id}`} className="sheet p-4"><Label>Before</Label><span className="mt-1 block font-[600]">{prev.title}</span></a> : <span />}
        {next && <a href={`${base}/book/${next.id}`} className="sheet p-4 sm:text-right"><Label>Next</Label><span className="mt-1 block font-[600]">{next.title}</span></a>}
      </nav>
      {jumped && <button className="btn fixed bottom-5 left-4 z-30 shadow-lg md:left-1/2 md:-translate-x-1/2" onClick={() => history.back()}><Icon d="M13 8H3M7.5 3.5 3 8l4.5 4.5" /><span className="md:hidden">Back</span><span className="hidden md:inline">Back to where you were</span></button>}
      <Playground code={tryCode} onUsed={() => setTryCode(null)} />
      <Peek />
      <ToolsMenu />
      <ToolWindow />
    </App>
  );
}

/* ---------- the lane: the whole book as one road, and where you are on it ---------- */

const PHASES = { "BEFORE ANY REQUEST": "Before any request", "ONE REQUEST": "One request", "AFTER THE RESPONSE": "After the response", EVERYWHERE: "Everywhere" };
const phaseOf = (p) => {
  const head = (p.eyebrow ?? "").split(" · ")[0].toUpperCase();
  return PHASES[head] ?? (p.id === "words" ? "Every word" : "Start");
};
/** A part's short name: "Git", "Process", "Start", "Tools"… */
const shortName = (p) => ({ zero: "Start", tools: "Tools", project: "Projects", words: "Words" }[p.id] ?? (p.title.split(" · ")[1] ?? p.title).split(":")[0].replace(/^The /, "").replace(/ World$/, "").replace("Worker Entry", "Worker").replace("Query Result", "Results"));

/** A strip of every part in reading order, grouped by where it sits in a request; the road behind you is lit. */
function Lane({ index, part, order }) {
  // in the book's order the road reads 1, 2, 3… to the end; in number order it shows the world numbers
  const numbered = readOrder() === "book";
  const { base } = useOrg();
  const [read, setRead] = useState(0);
  const box = useRef(null);
  const parts = order.map((id) => index.parts.find((p) => p.id === id)).filter(Boolean);
  const at = parts.findIndex((p) => p.id === part);
  const here = parts[at];
  const groups = [];
  parts.forEach((p, i) => {
    const ph = phaseOf(p);
    if (!groups.length || groups.at(-1).name !== ph) groups.push({ name: ph, items: [] });
    groups.at(-1).items.push({ p, i });
  });
  useEffect(() => {
    const on = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      setRead(max > 0 ? Math.min(1, scrollY / max) : 1);
    };
    on();
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, [part]);
  // keep the station you're on in view on a narrow screen
  useEffect(() => { box.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [part]);
  const linked = index.parts.reduce((n, p) => n + p.linked, 0);
  const checks = index.parts.reduce((n, p) => n + p.checks, 0);
  return (
    <nav aria-label="Where you are in the book" className="lane sticky top-[57px] z-30 -mx-4 border-b border-line px-4 md:-mx-8 md:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 pt-2.5 text-[12.5px]">
        <span className="min-w-0 truncate"><span className="font-[650] text-ink">{here ? `${numbered ? `${at + 1} of ${parts.length} · ` : ""}${here.world ? `World ${here.world} · ${shortName(here)}` : shortName(here)}` : ""}</span><span className="text-muted"> · {here ? phaseOf(here) : ""}{here?.eyebrow?.includes("STEP") ? ` · ${here.eyebrow.split(" · ").slice(1).join(" · ").toLowerCase()}` : ""}</span></span>
        <span className="mono text-[11.5px] text-muted">{numbered ? "the book's order: one request, start to end" : "world numbers"} · {linked}/{checks} joined</span>
      </div>
      <div ref={box} className="no-bar flex items-end gap-4 overflow-x-auto pb-2.5 pt-1.5">
        {groups.map((g) => (
          <div key={g.name + g.items[0].i} className="shrink-0">
            <p className="mb-1 text-[10px] font-[700] uppercase tracking-[.08em] text-muted">{g.name}</p>
            <ol className="flex items-center">
              {g.items.map(({ p, i }, k) => {
                const on = i === at;
                const done = i < at;
                return (
                  <li key={p.id} className="flex items-center">
                    {k > 0 && <span aria-hidden className={`mb-5 h-[2px] w-2 shrink-0 ${i <= at ? "bg-gradient-to-r from-[#ffb35c] to-[#ff4f5e]" : "bg-line-2"}`} />}
                    <a href={`${base}/book/${p.id}`} aria-current={on ? "step" : undefined} title={`${i + 1}. ${p.title}`} className="group flex w-[58px] shrink-0 flex-col items-center gap-1">
                      <span className={`mono grid place-items-center rounded-full text-[11px] font-[650] transition-all ${on ? "size-8 bg-gradient-to-br from-[#ffb35c] to-[#ff4f5e] text-[#1a0f05] shadow-[0_0_0_4px_rgb(255_120_80/.18)]" : done ? "size-6 bg-[#ff8a5c]/20 text-ink ring-1 ring-inset ring-[#ff8a5c]/50 group-hover:bg-[#ff8a5c]/30" : "size-6 text-muted ring-1 ring-inset ring-line-2 group-hover:text-ink group-hover:ring-ink-2"}`}>{numbered ? i + 1 : p.world ?? shortName(p)[0]}</span>
                      <span className={`w-full truncate text-center text-[10px] leading-tight ${on ? "font-[700] text-ink" : "text-muted"}`}>{shortName(p)}</span>
                    </a>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[2px]"><div className="h-full bg-gradient-to-r from-[#ffb35c] to-[#ff4f5e] transition-[width] duration-150" style={{ width: `${read * 100}%` }} /></div>
    </nav>
  );
}

/* ---------- moving around: the outline of this part, and search across the book ---------- */

/** Every section and check of this part, in the book's order, the one you're reading lit up. */
function Outline({ part, checks, linked, here, onFind }) {
  // a check sits under the last section heading before it: the book's headings and checks come in reading order
  const tree = useMemo(() => {
    const at = new Map(part.sections.map(([id], i) => [id, i]));
    const out = part.sections.map(([id, t]) => ({ id, t, checks: [] }));
    const order = part.order ?? [];
    let cur = -1;
    for (const id of order) {
      if (at.has(id)) cur = at.get(id);
      else if (cur >= 0) {
        const c = checks.find(([cid]) => `c${cid.replace(".", "-")}` === id);
        if (c) out[cur].checks.push({ id: c[0], t: c[1] });
      }
    }
    return out;
  }, [part, checks]);
  const box = useRef(null);
  useEffect(() => { box.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }); }, [here]);
  return (
    <aside className="sticky top-[160px] hidden max-h-[calc(100svh-176px)] w-[270px] shrink-0 overflow-y-auto pb-6 xl:block no-bar" ref={box} aria-label="In this part">
      <button className="field mb-3 flex items-center justify-between text-left text-[13px] text-muted" onClick={onFind}><span className="flex items-center gap-2"><Icon d={I.search} />Search the book</span><kbd className="mono text-[11px]">/</kbd></button>
      <ol className="grid gap-0.5 text-[12.5px]">
        {tree.map((s) => (
          <li key={s.id}>
            <a href={`#${s.id}`} aria-current={here === s.id ? "true" : undefined} className={`block rounded-[7px] px-2 py-1 font-[600] ${here === s.id ? "bg-white/[0.07] text-ink" : "text-ink-2 hover:text-ink"}`}>{s.t}</a>
            {s.checks.length > 0 && (
              <ol className="ml-2 border-l border-line pl-2">
                {s.checks.map((c) => {
                  const id = `c${c.id.replace(".", "-")}`;
                  return <li key={c.id}><a href={`#${id}`} aria-current={here === id ? "true" : undefined} className={`flex gap-1.5 rounded-[7px] px-2 py-0.5 ${here === id ? "bg-white/[0.07] text-ink" : "text-muted hover:text-ink"}`}><span aria-hidden className={`mt-[7px] size-1.5 shrink-0 rounded-full ${linked[c.id] ? "bg-brand" : "bg-white/15"}`} /><span className="min-w-0">{c.t}</span></a></li>;
                })}
              </ol>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[11.5px] leading-[1.7] text-muted"><span className="mr-1 inline-block size-1.5 rounded-full bg-brand align-middle" />joined to real code<br /><kbd>j</kbd> <kbd>k</kbd> next and previous check · <kbd>[</kbd> <kbd>]</kbd> worlds</p>
    </aside>
  );
}

let searchCache = null;
const loadSearch = () => (searchCache ??= api.get("/v1/book/search.json").catch((e) => { searchCache = null; throw e; }));

/** The words around the first match, with the match marked. */
function Snippet({ text, words }) {
  const low = text.toLowerCase();
  const at = Math.max(0, ...words.map((w) => low.indexOf(w)).filter((i) => i >= 0).slice(0, 1));
  const from = Math.max(0, at - 70);
  const piece = (from ? "… " : "") + text.slice(from, at + 150).replace(/^[\s.,;:·…|]+/, "") + (at + 150 < text.length ? "…" : "");
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return <span className="block text-[12.5px] leading-[1.5] text-muted">{piece.split(re).map((x, i) => (i % 2 ? <mark key={i} className="rounded-[3px] bg-[#ffb35c]/30 px-0.5 text-ink">{x}</mark> : x))}</span>;
}

/** Search every word of the book. A result opens in the preview window, so you stay where you are. */
/** Mark every place a word appears in a root, like a browser's own find. Returns the marks, in page order. */
function markAll(root, words) {
  const marks = [];
  if (!root || !words.length) return marks;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest("script, style, .wbk-find-skip") || !re.test(n.data) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  for (const n of nodes) {
    const parts = n.data.split(re);
    if (parts.length < 2) continue;
    const frag = document.createDocumentFragment();
    parts.forEach((piece, i) => {
      if (!piece) return;
      if (i % 2) { const m = document.createElement("mark"); m.className = "wbk-find"; m.textContent = piece; frag.appendChild(m); marks.push(m); }
      else frag.appendChild(document.createTextNode(piece));
    });
    n.replaceWith(frag);
  }
  return marks;
}
function unmarkAll(root) {
  if (!root) return;
  for (const m of root.querySelectorAll("mark.wbk-find")) { const t = document.createTextNode(m.textContent); m.replaceWith(t); t.parentNode?.normalize(); }
}

// a search kept while moving to another world, so the bar opens there with the same words, at the place you chose
let findCarry = null;
const PLACES = [["book", "Book"], ["beacon", "Beacon"], ["ajo", "Ajo"], ["kyrier", "Kyrier"]];

/** The book's search: type, and every world is searched at once, the Beacon, Ajo and Kyrier rows too. The places are
 *  listed by world, this one first, each a link straight to the spot; the words are lit on the page, and ↑ ↓ walk
 *  through them. It stays at the top while you read, and keeps your words when you move to another world. */
function Find({ index, order, body, part, ready, onJump, onClose }) {
  const { base } = useOrg();
  const [q, setQ] = useState(() => findCarry?.q ?? "");
  const target = useRef(findCarry?.target ?? null);
  const [list, setList] = useState(() => !findCarry);
  useEffect(() => { findCarry = null; }, []);
  const [at, setAt] = useState(0);
  const [count, setCount] = useState(0);
  const [all, setAll] = useState(null);
  const [wide, setWide] = useState({});
  const marks = useRef([]);
  const place = useRef(null);
  const lastWords = useRef(null);
  // the bar sits just under the road, whatever height the road has on this screen
  const [top, setTop] = useState(140);
  useEffect(() => {
    const lane = document.querySelector("nav.lane");
    if (!lane) return;
    const fit = () => setTop(Math.round(parseFloat(getComputedStyle(lane).top) + lane.offsetHeight + 8));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(lane);
    return () => ro.disconnect();
  }, []);
  useEffect(() => void loadSearch().then(setAll, () => setAll([])), []);
  const words = useMemo(() => q.trim().toLowerCase().split(/\s+/).filter((w) => w.length > 0), [q]);
  // the first lit word at or after a place on the page
  const firstAfter = (id) => {
    const el = document.getElementById(id);
    if (!el) return -1;
    return marks.current.findIndex((m) => el.contains(m) || el.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING);
  };
  // the page: light every match; start at the place you chose, or the first one
  useEffect(() => {
    const root = body.current;
    unmarkAll(root);
    marks.current = words.length ? markAll(root, words) : [];
    setCount(marks.current.length);
    // the same words lit again (more of the page has drawn): stay at the place you were, not back at the first
    const want = target.current ?? (lastWords.current === words ? place.current : null);
    lastWords.current = words;
    if (marks.current.length || !words.length) target.current = null;
    const i = want ? firstAfter(want) : 0;
    if (want && i < 0) document.getElementById(want)?.scrollIntoView({ block: "start" });
    setAt(Math.max(0, i));
    return () => unmarkAll(root);
    // ready: the project rows are drawn into the page after it loads; light them too
  }, [words, body, ready]);
  useEffect(() => {
    const m = marks.current;
    m.forEach((x, i) => x.classList.toggle("wbk-find-here", i === at));
    place.current = m[at]?.parentElement?.closest("[id]")?.id ?? null;
    m[at]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [at, count]);
  const step = (d) => count && setAt((i) => (i + d + count) % count);
  // the whole book: a place counts when every word is in it somewhere; it says where (the book's text, or a project's row)
  const hits = useMemo(() => {
    if (!all || words.length === 0) return [];
    const out = [];
    for (const [pid, id, title, text, rows = {}] of all) {
      const texts = { book: `${title} ${text}`.toLowerCase(), beacon: (rows.beacon ?? "").toLowerCase(), ajo: (rows.ajo ?? "").toLowerCase(), kyrier: (rows.kyrier ?? "").toLowerCase() };
      const joined = Object.values(texts).join(" ");
      if (!words.every((w) => joined.includes(w))) continue;
      const where = PLACES.filter(([k]) => words.some((w) => texts[k].includes(w)));
      const [k, label] = where[0];
      out.push({ pid, id, title, where, snip: k === "book" ? text : rows[k], label: k === "book" ? null : label });
    }
    return out;
  }, [all, words]);
  const groups = useMemo(() => {
    const ids = [part, ...order.filter((x) => x !== part), ...index.parts.map((p) => p.id).filter((x) => x !== part && !order.includes(x))];
    return ids.map((pid) => ({ pid, items: hits.filter((h) => h.pid === pid) })).filter((g) => g.items.length);
  }, [hits, order, part, index]);
  const nameOf = (pid) => {
    const p = index.parts.find((x) => x.id === pid);
    if (!p) return [pid, ""];
    // "World 12" and its short name; the parts without a number go by their own name ("Use It on Any Project")
    const [head, rest = ""] = p.title.split(" · ");
    return head.startsWith("World") ? [head, shortName(p)] : [rest.split(":")[0], ""];
  };
  const go = (h) => {
    setList(false);
    onJump();
    if (h.pid === part) {
      history.pushState(null, "", `#${h.id}`);
      const i = firstAfter(h.id);
      if (i >= 0) setAt(i);
      else document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    findCarry = { q, target: h.id };
    navigate(`${base}/book/${h.pid}#${h.id}`);
  };
  const keys = (e) => {
    if (e.key === "Escape") return onClose();
    if (e.key === "ArrowUp") { e.preventDefault(); return step(-1); }
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      if (count) step(e.shiftKey ? -1 : 1);
      else if (e.key === "Enter" && groups[0]) go(groups[0].items[0]);
    }
  };
  const parts = groups.length;
  const eye = "M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8ZM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z";
  return (
    <div className="wbk-find-skip sticky z-30 mb-3" style={{ top }} role="search" aria-label="Search the book">
      <div className="sheet overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 p-2">
          <Icon d={I.search} className="ml-1 size-4 shrink-0 text-muted" />
          <input autoFocus className="min-w-[10rem] flex-1 bg-transparent py-1.5 text-[14px] outline-none" placeholder="Search the whole book…" value={q} aria-label="Search the book"
            onChange={(e) => { setQ(e.target.value); setList(true); }} onKeyDown={keys} />
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {words.length > 0 && <span className="mono shrink-0 text-[12px] text-muted" title="Lit on this page">{count ? `${at + 1} of ${count} here` : "none here"}</span>}
            <button className="btn btn-ghost btn-sm" onClick={() => step(-1)} disabled={!count} aria-label="Previous match" title="Previous on this page (↑)"><Icon d="M4 10l4-4 4 4" /></button>
            <button className="btn btn-ghost btn-sm" onClick={() => step(1)} disabled={!count} aria-label="Next match" title="Next on this page (↓ or Enter)"><Icon d="M4 6l4 4 4-4" /></button>
            <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close search" title="Close (Esc)"><Icon d={I.x} /></button>
          </div>
        </div>
        {words.length > 0 && (
          <div className="border-t border-line">
            <button className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-[12.5px] text-muted hover:text-ink" onClick={() => setList((v) => !v)} aria-expanded={list}>
              <span>
                {!all ? "Searching the book…" : hits.length
                  ? <><b className="font-[620] text-ink">{hits.length}</b> {hits.length === 1 ? "place" : "places"} in <b className="font-[620] text-ink">{parts}</b> {parts === 1 ? "part" : "parts"} of the book</>
                  : "Nowhere in the book. Try fewer or shorter words."}
              </span>
              {hits.length > 0 && <span className="shrink-0">{list ? "Hide list" : "Show list"}</span>}
            </button>
            {list && hits.length > 0 && (
              <div className="max-h-[min(52vh,560px)] overflow-y-auto overscroll-contain border-t border-line">
                {groups.map((g) => {
                  const [head, short] = nameOf(g.pid);
                  const shown = wide[g.pid] ? g.items : g.items.slice(0, 5);
                  return (
                    <section key={g.pid} className="border-b border-line last:border-0">
                      <h3 className="sticky top-0 z-10 flex items-baseline gap-2 bg-sheet px-3.5 pt-2.5 pb-1.5 text-[12px]">
                        <span className="font-[650] text-ink">{head}</span>
                        {short && <span className="text-muted">{short}</span>}
                        {g.pid === part && <span className="rounded-full bg-brand/10 px-1.5 text-[10.5px] font-[600] text-brand">this page</span>}
                        <span className="mono ml-auto text-muted">{g.items.length}</span>
                      </h3>
                      <ul className="px-1.5 pb-1.5">
                        {shown.map((h) => (
                          <li key={h.id} className="group flex items-start gap-1">
                            <a href={`${base}/book/${h.pid}#${h.id}`} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); go(h); }}
                              className="min-w-0 flex-1 rounded-[8px] px-2 py-1.5 hover:bg-raise focus-visible:bg-raise">
                              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="text-[13.5px] font-[600] text-ink">{h.title}</span>
                                {h.where.map(([k, label]) => <span key={k} className="rounded-[5px] bg-raise px-1.5 text-[10.5px] font-[560] text-ink-2 ring-1 ring-inset ring-line">{label}</span>)}
                              </span>
                              <Snippet text={(h.label ? `In ${h.label}: ` : "") + h.snip} words={words} />
                            </a>
                            {h.pid !== part && <button className="btn btn-ghost btn-sm mt-1 opacity-60 group-hover:opacity-100" onClick={() => peek({ part: h.pid, id: h.id })} aria-label={`Preview ${h.title}`} title="Preview it here, without leaving this page"><Icon d={eye} /></button>}
                          </li>
                        ))}
                      </ul>
                      {g.items.length > 5 && <button className="mb-2 ml-3.5 text-[12px] text-muted underline underline-offset-2 hover:text-ink" onClick={() => setWide((w) => ({ ...w, [g.pid]: !w[g.pid] }))}>{wide[g.pid] ? "Show fewer" : `Show all ${g.items.length}`}</button>}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- trying it: JavaScript in a sealed frame, and real requests to Beacon ---------- */

const START = `// Anything you type runs in a sealed frame: it can't see Beacon, your cookies or this page.
const greet = (name) => \`hello, \${name}\`;
console.log(greet("world"));
await new Promise((r) => setTimeout(r, 300));
console.log("after 300 ms");`;

function Playground({ code, onUsed }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("js");
  const [src, setSrc] = useState(START);
  const [out, setOut] = useState([]);
  const [running, setRunning] = useState(false);
  const frame = useRef(null);
  const [frameKey, setFrameKey] = useState(0);
  useEffect(() => {
    if (code == null) return;
    setSrc(code);
    setTab("js");
    setOpen(true);
    setOut([]);
    onUsed();
  }, [code, onUsed]);
  useEffect(() => {
    const on = (e) => {
      if (e.source !== frame.current?.contentWindow || !e.data?.beacon) return;
      if (e.data.type === "done") setRunning(false);
      else setOut((o) => [...o, e.data]);
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, []);
  const run = () => {
    setOut([]);
    setRunning(true);
    frame.current?.contentWindow?.postMessage({ beacon: true, code: src }, "*");
    // a loop that never ends is stopped by throwing the frame away
    const was = frameKey;
    setTimeout(() => setRunning((r) => {
      if (r) { setFrameKey(was + 1); setOut((o) => [...o, { type: "error", text: "Stopped after 5 seconds." }]); }
      return false;
    }), 5000);
  };
  return (
    <>
      <button className="btn fixed bottom-5 right-5 z-30 shadow-lg xl:right-[310px]" onClick={() => setOpen((o) => !o)} aria-expanded={open}><Icon d={I.play} />{open ? "Close" : "Try it"}</button>
      <iframe key={frameKey} ref={frame} title="Sandbox" src="/play.html" sandbox="allow-scripts" className="hidden" />
      {open && (
        <aside className="fixed inset-x-0 bottom-0 z-20 max-h-[75svh] overflow-auto border-t border-line bg-sheet p-4 shadow-2xl md:inset-x-auto md:right-5 md:bottom-20 md:w-[520px] md:rounded-2xl md:border" aria-label="Try it">
          <div role="tablist" className="flex gap-1 text-[13px]">
            {[["js", "JavaScript"], ["req", "A request to Beacon"]].map(([v, t]) => <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={`rounded-[8px] px-3 py-1.5 ${tab === v ? "bg-white/[0.08] font-[600]" : "text-muted"}`}>{t}</button>)}
          </div>
          {tab === "js" ? (
            <div className="mt-3 grid gap-2">
              <textarea className="field field-mono min-h-[180px] text-[12.5px] leading-[1.55]" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} aria-label="Code" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); }} />
              <div className="flex items-center gap-3"><button className="btn btn-sm" onClick={run} disabled={running}><Icon d={I.play} />{running ? "Running…" : "Run"}</button><span className="text-[12px] text-muted">Ctrl Enter · <code>await</code> works at the top</span></div>
              <pre className="wb-pre min-h-[60px]" role="log" aria-label="Output">{out.length ? out.map((o, i) => <span key={i} className={o.type === "error" ? "text-down" : ""}>{o.text}{"\n"}</span>) : <span className="text-muted">Output appears here.</span>}</pre>
            </div>
          ) : <RequestPanel />}
        </aside>
      )}
    </>
  );
}

/** A real request from this page to Beacon, with your session, and everything that came back: what `curl -i` shows. */
function Requester() {
  const { org } = useOrg();
  const [method, setMethod] = useState("GET");
  const [path, setPath] = useState("/v1/me");
  const [body, setBody] = useState("");
  const [got, setGot] = useState(null);
  const examples = useMemo(() => [["GET", "/v1/me"], ["GET", `/v1/orgs/${org.slug}/monitors`], ["GET", `/status/${org.slug}/summary.json`], ["GET", "/v1/regions"], ["GET", "/v1/this-does-not-exist"]], [org.slug]);
  const send = async () => {
    const t0 = performance.now();
    try {
      const r = await fetch(path, { method, credentials: "same-origin", headers: { accept: "application/json", "x-beacon": "1", ...(body && method !== "GET" ? { "content-type": "application/json" } : {}) }, body: body && method !== "GET" ? body : undefined });
      const text = await r.text();
      let pretty = text;
      try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch { /* not JSON */ }
      setGot({ status: r.status, statusText: r.statusText, ms: Math.round(performance.now() - t0), headers: [...r.headers], body: pretty.slice(0, 20000) });
    } catch (e) {
      setGot({ status: 0, ms: Math.round(performance.now() - t0), headers: [], body: String(e.message) });
    }
  };
  return (
    <div className="mt-3 grid gap-2">
      <div className="flex flex-wrap gap-1">{examples.map(([m, p]) => <button key={p} className="btn btn-ghost btn-sm mono text-[11.5px]" onClick={() => { setMethod(m); setPath(p); }}>{m} {p}</button>)}</div>
      <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
        <select className="field" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Method">{["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => <option key={m}>{m}</option>)}</select>
        <input className="field field-mono" value={path} onChange={(e) => setPath(e.target.value)} aria-label="Path" spellCheck={false} />
      </div>
      {method !== "GET" && <textarea className="field field-mono min-h-[70px] text-[12.5px]" placeholder='{"name": "…"}' value={body} onChange={(e) => setBody(e.target.value)} aria-label="Body" />}
      <div className="flex items-center gap-3"><button className="btn btn-sm" onClick={send} disabled={!path.startsWith("/")}><Icon d={I.send} />Send</button><span className="text-[12px] text-muted">Only Beacon's own addresses, as you. Changes are real.</span></div>
      {got && (
        <pre className="wb-pre" role="log" aria-label="Answer">
          <span className={got.status >= 400 || !got.status ? "text-down" : "text-up"}>{`HTTP ${got.status} ${got.statusText ?? ""} · ${got.ms} ms`}</span>{"\n"}
          {got.headers.map(([k, v]) => <span key={k} className="text-muted">{`${k}: ${v}\n`}</span>)}{"\n"}{got.body}
        </pre>
      )}
    </div>
  );
}
