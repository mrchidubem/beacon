// Multi-step API checks: requests in order, where a value read from one answer is used by the next.
// Includes instant cURL import, Checkly-grade structured assertions (JSONPath, headers, latency, regex),
// and built-in dynamic variables ({{$uuid}}, {{$timestamp}}, {{$isoDate}}, {{$randomInt}}).
import { useState } from "react";
import { ms } from "./format";
import { api, ApiError, navigate, useAction } from "./lib";
import { Block, Field, I, Icon, Label, Mark, Mono, Problem, toast } from "./ui";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"];
const INTERVALS = [[60, "1 minute"], [300, "5 minutes"], [900, "15 minutes"], [3600, "1 hour"]];
const TIMEOUTS = [[10000, "10 seconds"], [15000, "15 seconds"], [30000, "30 seconds"]];
const SOURCES = [
  ["json", "JSON path"],
  ["header", "Header"],
  ["latency", "Latency (ms)"],
  ["status", "HTTP status"],
  ["body", "Raw body"],
];
const OPS = [
  ["equals", "equals"],
  ["not_equals", "not equals"],
  ["contains", "contains"],
  ["not_contains", "not contains"],
  ["lt", "< less than"],
  ["gt", "> greater than"],
  ["exists", "exists"],
  ["matches", "matches regex"],
];
const BUILTINS = ["{{$uuid}}", "{{$timestamp}}", "{{$isoDate}}", "{{$randomInt}}"];

const blank = (n, url = "https://") => ({
  name: n === 1 ? "Sign in" : `Step ${n}`,
  method: n === 1 ? "POST" : "GET",
  url,
  headers: [],
  body: "",
  expect_status: "200",
  contains: "",
  assertions: [],
  extract: [],
});

const toForm = (s) => ({
  name: s.name,
  method: s.method,
  url: s.url,
  body: s.body ?? "",
  expect_status: String(s.expect_status ?? 200),
  contains: s.contains ?? "",
  headers: Object.entries(s.headers ?? {}).map(([k, v]) => ({ k, v })),
  assertions: (s.assertions ?? []).map((a) => ({
    source: a.source ?? "json",
    target: a.target ?? "",
    op: a.op ?? "equals",
    value: a.value ?? "",
  })),
  extract: Object.entries(s.extract ?? {}).map(([k, v]) => ({ k, v })),
});

const toApi = (s) => ({
  name: s.name.trim() || "Step",
  method: s.method,
  url: s.url.trim(),
  headers: Object.fromEntries(s.headers.filter((h) => h.k.trim()).map((h) => [h.k.trim(), h.v])),
  body: ["GET", "HEAD"].includes(s.method) || !s.body.trim() ? null : s.body,
  expect_status: Number(s.expect_status) || 200,
  contains: s.contains.trim() || null,
  assertions: (s.assertions ?? [])
    .filter((a) => (a.source === "json" || a.source === "header" ? a.target.trim() : true) && (a.op === "exists" || a.value.trim()))
    .map((a) => ({
      source: a.source,
      ...(a.target.trim() ? { target: a.target.trim() } : {}),
      op: a.op,
      ...(a.op !== "exists" ? { value: a.value } : {}),
    })),
  extract: Object.fromEntries(s.extract.filter((x) => x.k.trim() && x.v.trim()).map((x) => [x.k.trim(), x.v.trim()])),
});

const keptBefore = (steps, i) => steps.slice(0, i).flatMap((s) => s.extract.filter((x) => x.k.trim()).map((x) => x.k.trim()));

const EXAMPLE = (url) => [
  {
    ...blank(1, `${url}/login`),
    body: '{"email":"monitor@yourshop.com","password":"…","trace":"{{$uuid}}"}',
    assertions: [{ source: "header", target: "content-type", op: "contains", value: "application/json" }],
    extract: [{ k: "token", v: "$.data.token" }],
  },
  {
    ...blank(2, `${url}/orders`),
    name: "List orders",
    headers: [{ k: "Authorization", v: "Bearer {{token}}" }],
    assertions: [{ source: "json", target: "$.items[0].id", op: "exists", value: "" }],
    extract: [{ k: "order", v: "$.items[0].id" }],
  },
  {
    ...blank(3, `${url}/orders/{{order}}`),
    name: "Verify newest order",
    headers: [{ k: "Authorization", v: "Bearer {{token}}" }],
    assertions: [{ source: "json", target: "$.status", op: "equals", value: "paid" }],
  },
];

export function ApiForm({ id, m, live, policies, components, base, slug, regionsBlock, initialCurlStep = null }) {
  const [steps, setSteps] = useState(() =>
    initialCurlStep ? [initialCurlStep] : m?.steps?.length ? m.steps.map(toForm) : [blank(1)],
  );
  const [curlText, setCurlText] = useState("");
  const [curlOpen, setCurlOpen] = useState(false);
  const [f, setF] = useState(() => ({
    name: m?.name ?? "",
    interval_seconds: m?.interval_seconds ?? 300,
    timeout_ms: m?.timeout_ms ?? 15000,
    max_latency_ms: m?.max_latency_ms ? String(m.max_latency_ms) : "",
    component: m?.component ?? "",
    regions: m?.regions ?? live.map((r) => r.region),
    policy_id: m?.policy_id ?? "",
  }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const edit = (i, patch) => setSteps((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i, by) =>
    setSteps((all) => {
      const next = [...all];
      const [s] = next.splice(i, 1);
      next.splice(i + by, 0, s);
      return next;
    });
  const [tested, setTested] = useState(null);

  const importCurl = useAction(async () => {
    const { parsed } = await api.post(`/v1/orgs/${slug}/curl/parse`, { command: curlText });
    let stepName = `${parsed.method} request`;
    try {
      const u = new URL(parsed.url);
      stepName = `${parsed.method} ${u.pathname === "/" ? u.hostname : u.pathname.slice(0, 36)}`;
    } catch {}
    const imported = {
      name: stepName,
      method: parsed.method,
      url: parsed.url,
      headers: Object.entries(parsed.headers ?? {}).map(([k, v]) => ({ k, v })),
      body: parsed.body ?? "",
      expect_status: "200",
      contains: "",
      assertions: [],
      extract: [],
    };
    setSteps((all) =>
      all.length === 1 && !all[0].url.replace(/^https?:\/\/$/, "") ? [imported] : [...all, imported].slice(0, 10),
    );
    if (!f.name.trim()) {
      try {
        setF((x) => ({ ...x, name: new URL(parsed.url).hostname }));
      } catch {}
    }
    setCurlText("");
    setCurlOpen(false);
    toast("Imported step from cURL.");
  });

  const body = () => ({
    name: f.name.trim() || steps[0]?.name || "API journey",
    steps: steps.map(toApi),
    interval_seconds: Number(f.interval_seconds),
    timeout_ms: Number(f.timeout_ms),
    max_latency_ms: f.max_latency_ms ? Number(f.max_latency_ms) : null,
    component: f.component.trim() || null,
    regions: f.regions,
    policy_id: f.policy_id || null,
  });
  const test = useAction(async () => setTested((await api.post(`/v1/orgs/${slug}/api-checks/test`, body())).result));
  const save = useAction(async () => {
    const out = id ? await api.put(`/v1/orgs/${slug}/api-checks/${id}`, body()) : await api.post(`/v1/orgs/${slug}/api-checks`, body());
    toast(id ? "Saved. The next run uses these steps." : "Watching. The first run arrives within a minute.");
    navigate(`${base}/monitors/${out.monitor.id}`);
  });
  const errs = [save.error, test.error].filter((e) => e instanceof ApiError);
  const err = (k) => errs.map((e) => e.about(k)).find(Boolean);
  const loose = errs.flatMap((e) => e.errors).filter((x) => x.path === "steps" || /^steps\.\d+$/.test(x.path));
  const first = steps[0]?.url.match(/^https?:\/\/[^/]+/)?.[0];

  return (
    <form className="min-w-0 flex-[999_1_520px] grid gap-8 content-start" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
      <Block
        title="The steps"
        aside={
          <button type="button" className="btn btn-line btn-sm" onClick={() => setCurlOpen((v) => !v)}>
            {curlOpen ? "Hide cURL import" : "Paste cURL"}
          </button>
        }
      >
        {curlOpen && (
          <div className="mt-4 rounded-[10px] border border-brand/30 bg-[var(--brand-tint)] p-4 rise">
            <Label className="text-brand!">Instant cURL Import</Label>
            <p className="mt-1 text-[13px] text-ink-2">
              Paste any <Mono>curl</Mono> command from Chrome DevTools, Postman, or your API docs to populate method, URL, headers, and body automatically.
            </p>
            <textarea
              className="field field-mono mt-2.5 min-h-[78px]"
              placeholder={`curl -X POST 'https://api.example.com/v1/checkout' -H 'Authorization: Bearer ...' -d '{"id":"{{$uuid}}"}'`}
              value={curlText}
              onChange={(e) => setCurlText(e.target.value)}
              spellCheck={false}
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-sm" disabled={importCurl.busy || !curlText.trim()} onClick={() => importCurl.run()}>
                {importCurl.busy ? "Parsing…" : "Fill step from cURL"}
              </button>
              <Problem error={importCurl.error} />
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
          <span>Dynamic variables available in any step:</span>
          {BUILTINS.map((b) => (
            <span key={b} className="mono rounded bg-grid px-1.5 py-0.5 text-ink-2 ring-1 ring-inset ring-line">{b}</span>
          ))}
        </div>

        <ol className="grid gap-4 pt-4">
          {steps.map((s, i) => {
            const can = keptBefore(steps, i);
            const ran = tested?.steps?.[i];
            const p = `steps.${i}`;
            return (
              <li key={i} className={`rounded-[10px] border bg-raise/60 p-4 ${ran && !ran.ok ? "border-down/60" : "border-line"}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="mono grid size-7 shrink-0 place-items-center rounded-full border border-line bg-sheet text-[12px]">{i + 1}</span>
                    <input className="field min-w-0 max-w-[260px] py-1.5 text-[14.5px] font-[580]" aria-label={`Step ${i + 1}: name`} value={s.name} onChange={(e) => edit(i, { name: e.target.value })} />
                    {ran && <Mark s={ran.ok ? "up" : "down"} word={`${ran.status ?? "no answer"} · ${ms(ran.ms)}${ran.assertions_passed ? ` · ${ran.assertions_passed}✓` : ""}`} />}
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move step ${i + 1} up`}><Icon d="M8 13V3M3.5 7.5 8 3l4.5 4.5" /></button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label={`Move step ${i + 1} down`}><Icon d={I.down} /></button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSteps((all) => all.filter((_, j) => j !== i))} disabled={steps.length === 1} aria-label={`Remove step ${i + 1}`}><Icon d={I.x} /></button>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-[110px_minmax(0,1fr)]">
                  <Field label="Method"><select className="field" value={s.method} onChange={(e) => edit(i, { method: e.target.value })}>{METHODS.map((x) => <option key={x}>{x}</option>)}</select></Field>
                  <Field label="URL" error={err(`${p}.url`)} hint={i > 0 && can.length ? `Extracted: ${can.map((v) => `{{${v}}}`).join(", ")}` : undefined}>
                    <input className="field field-mono" value={s.url} onChange={(e) => edit(i, { url: e.target.value })} required inputMode="url" autoComplete="off" spellCheck={false} placeholder={i === 0 ? "https://api.yourshop.com/login" : `${first ?? "https://api.yourshop.com"}/orders/{{order}}`} />
                  </Field>
                </div>

                <div className="mt-4 grid gap-2">
                  <Label>Headers</Label>
                  {s.headers.map((h, j) => (
                    <div key={j} className="grid gap-2 grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_auto]">
                      <input className="field field-mono py-1.5" aria-label="Header name" placeholder="Authorization" value={h.k} onChange={(e) => edit(i, { headers: s.headers.map((x, y) => (y === j ? { ...x, k: e.target.value } : x)) })} />
                      <input className="field field-mono py-1.5" aria-label="Header value" placeholder={can.length ? `Bearer {{${can[0]}}}` : "Bearer …"} value={h.v} onChange={(e) => edit(i, { headers: s.headers.map((x, y) => (y === j ? { ...x, v: e.target.value } : x)) })} />
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove this header" onClick={() => edit(i, { headers: s.headers.filter((_, y) => y !== j) })}><Icon d={I.x} /></button>
                    </div>
                  ))}
                  <button type="button" className="btn btn-line btn-sm justify-self-start" onClick={() => edit(i, { headers: [...s.headers, { k: "", v: "" }] })}><Icon d={I.plus} />Add a header</button>
                  {err(`${p}.headers`) && <p className="text-[12.5px] text-down" role="alert">{err(`${p}.headers`)}</p>}
                </div>

                {!["GET", "HEAD"].includes(s.method) && (
                  <Field label="Body (optional)" hint="JSON is sent as application/json unless you set Content-Type yourself" error={err(`${p}.body`)} className="mt-4">
                    <textarea className="field field-mono min-h-[76px]" spellCheck={false} value={s.body} onChange={(e) => edit(i, { body: e.target.value })} placeholder='{"email":"monitor@yourshop.com","trace":"{{$uuid}}"}' />
                  </Field>
                )}

                <div className="mt-4 grid gap-4 sm:grid-cols-[110px_minmax(0,1fr)]">
                  <Field label="Status is" error={err(`${p}.expect_status`)}><input className="field field-mono" inputMode="numeric" value={s.expect_status} onChange={(e) => edit(i, { expect_status: e.target.value })} /></Field>
                  <Field label="The answer contains (optional)" error={err(`${p}.contains`)}><input className="field" value={s.contains} onChange={(e) => edit(i, { contains: e.target.value })} placeholder="healthy" /></Field>
                </div>

                {/* Rich Structured Assertions (JSONPath, Header, Latency, Regex) */}
                <div className="mt-4 grid gap-2">
                  <Label>Structured assertions (JSONPath, Header, Latency, Regex)</Label>
                  {(s.assertions ?? []).map((a, j) => {
                    const needsTarget = a.source === "json" || a.source === "header";
                    const needsValue = a.op !== "exists";
                    return (
                      <div key={j} className="grid gap-2 sm:grid-cols-[135px_minmax(0,1fr)_135px_minmax(0,1fr)_auto] items-center">
                        <select
                          className="field py-1.5 text-[13px]"
                          aria-label="Assertion source"
                          value={a.source}
                          onChange={(e) => edit(i, { assertions: s.assertions.map((z, y) => (y === j ? { ...z, source: e.target.value, target: e.target.value === "json" ? "$.ok" : e.target.value === "header" ? "content-type" : "" } : z)) })}
                        >
                          {SOURCES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                        </select>
                        {needsTarget ? (
                          <input
                            className="field field-mono py-1.5"
                            aria-label="JSON path or header name"
                            placeholder={a.source === "json" ? "$.data.ok" : "content-type"}
                            value={a.target}
                            onChange={(e) => edit(i, { assertions: s.assertions.map((z, y) => (y === j ? { ...z, target: e.target.value } : z)) })}
                          />
                        ) : (
                          <span className="mono px-2 text-[12px] text-muted">{a.source === "latency" ? "response ms" : a.source}</span>
                        )}
                        <select
                          className="field py-1.5 text-[13px]"
                          aria-label="Assertion operator"
                          value={a.op}
                          onChange={(e) => edit(i, { assertions: s.assertions.map((z, y) => (y === j ? { ...z, op: e.target.value } : z)) })}
                        >
                          {OPS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                        </select>
                        {needsValue ? (
                          <input
                            className="field field-mono py-1.5"
                            aria-label="Expected value"
                            placeholder={a.source === "latency" ? "500" : a.op === "matches" ? "^ORD-\\d+$" : "true"}
                            value={a.value}
                            onChange={(e) => edit(i, { assertions: s.assertions.map((z, y) => (y === j ? { ...z, value: e.target.value } : z)) })}
                          />
                        ) : (
                          <span className="mono px-2 text-[12px] text-muted">non-null</span>
                        )}
                        <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove assertion" onClick={() => edit(i, { assertions: s.assertions.filter((_, y) => y !== j) })}><Icon d={I.x} /></button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    className="btn btn-line btn-sm justify-self-start"
                    onClick={() => edit(i, { assertions: [...(s.assertions ?? []), { source: "json", target: "$.ok", op: "equals", value: "true" }] })}
                  >
                    <Icon d={I.plus} />Add assertion
                  </button>
                </div>

                <div className="mt-4 grid gap-2">
                  <Label>Keep for later steps</Label>
                  {s.extract.map((x, j) => (
                    <div key={j} className="grid gap-2 grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_auto] items-center">
                      <input className="field field-mono py-1.5" aria-label="Value name" placeholder="token" value={x.k} onChange={(e) => edit(i, { extract: s.extract.map((z, y) => (y === j ? { ...z, k: e.target.value } : z)) })} />
                      <input className="field field-mono py-1.5" aria-label="Where it is in the answer" placeholder="$.data.token" value={x.v} onChange={(e) => edit(i, { extract: s.extract.map((z, y) => (y === j ? { ...z, v: e.target.value } : z)) })} />
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="Stop keeping this value" onClick={() => edit(i, { extract: s.extract.filter((_, y) => y !== j) })}><Icon d={I.x} /></button>
                    </div>
                  ))}
                  <button type="button" className="btn btn-line btn-sm justify-self-start" onClick={() => edit(i, { extract: [...s.extract, { k: "", v: "$." }] })}><Icon d={I.plus} />Keep a value from the answer</button>
                  {err(`${p}.extract`) && <p className="text-[12.5px] text-down" role="alert">{err(`${p}.extract`)}</p>}
                  {s.extract.length > 0 && <p className="text-[12.5px] text-muted">Read from the JSON answer: <Mono>$.data.token</Mono>, <Mono>$.items[0].id</Mono>. Later steps use it as <Mono>{`{{${s.extract[0].k.trim() || "token"}}}`}</Mono>.</p>}
                </div>

                {ran?.sample != null && (
                  <details className="mt-4" open={!ran.ok}>
                    <summary className="cursor-pointer text-[13px] text-muted">What it answered{ran.kept?.length ? ` · kept ${ran.kept.join(", ")}` : ""}</summary>
                    <pre className="mono mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all border border-line p-3 text-[12px] leading-[1.55] text-ink-2">{ran.sample || "(empty)"}</pre>
                  </details>
                )}
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-line btn-sm" onClick={() => setSteps((all) => [...all, blank(all.length + 1, first ? `${first}/` : "https://")])} disabled={steps.length >= 10}><Icon d={I.plus} />Add a step</button>
          {steps.length === 1 && !steps[0].url.replace(/^https?:\/\/$/, "") && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSteps(EXAMPLE("https://api.yourshop.com"))}>Start from an example: sign in, list, verify</button>}
        </div>
        {loose.map((x) => <p key={x.path + x.message} className="mt-2 text-[13px] text-down" role="alert">{x.message}</p>)}
      </Block>

      <Block title="How it runs">
        <div className="grid gap-4 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Name" error={err("name")} hint="Shown on the board and in alerts"><input className="field" value={f.name} onChange={set("name")} placeholder="Checkout journey" /></Field>
          <Field label="Run every"><select className="field" value={f.interval_seconds} onChange={set("interval_seconds")}>{INTERVALS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
          <Field label="All steps within"><select className="field" value={f.timeout_ms} onChange={set("timeout_ms")}>{TIMEOUTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
          <Field label="Slow above (ms, optional)" error={err("max_latency_ms")}><input className="field field-mono" inputMode="numeric" value={f.max_latency_ms} onChange={set("max_latency_ms")} placeholder="3000" /></Field>
        </div>
        <p className="mt-3 text-[13px] text-muted">Headers and bodies can hold credentials, so Beacon stores the steps AES-GCM encrypted, and only admins can read them back.</p>
      </Block>

      {regionsBlock(f.regions, (regions) => setF((x) => ({ ...x, regions })), err("regions"))}

      <div className="grid gap-8 sm:grid-cols-2">
        <Block title="When it fails">
          <Field label="Escalation policy" className="pt-4" hint={policies.length ? "Who is told, and who next if nobody answers" : "None yet: make one in Settings, Escalation"}><select className="field" value={f.policy_id} onChange={set("policy_id")}><option value="">None: tell the organisation's channels only</option>{policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        </Block>
        <Block title="On the status page">
          <Field label="Show it as" className="pt-4" hint="Monitors with the same name share one line"><input className="field" list="api-components" value={f.component} onChange={set("component")} placeholder={f.name || "Checkout"} /></Field>
          <datalist id="api-components">{components.map((c) => <option key={c} value={c} />)}</datalist>
        </Block>
      </div>

      <div className="grid gap-3 border-t border-line pt-5">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-line" onClick={() => test.run()} disabled={test.busy}><Icon d={I.play} />{test.busy ? "Running the steps…" : "Run the steps now"}</button>
          <button className="btn" disabled={save.busy || !f.regions.length}>{save.busy ? "Saving…" : id ? "Save changes" : "Save and start watching"}</button>
          {id && <a href={`${base}/monitors/${id}`} className="btn btn-ghost">Cancel</a>}
        </div>
        {tested && <p className="rise text-[13.5px]" role="status"><Mark s={tested.ok ? "up" : "down"} word={tested.ok ? "All steps passed" : "Failed"} /> in <Mono>{ms(tested.latencyMs)}</Mono>{tested.error ? <span className="text-down"> · {tested.error}</span> : null}<span className="text-muted"> · run from Beacon's core, nothing saved</span></p>}
        <Problem error={[save.error, test.error].find((e) => e && !(e instanceof ApiError && e.errors.length))} />
      </div>
    </form>
  );
}

/** The steps on a monitor's page: what each does, and which one the last failure stopped at. */
export function ApiSteps({ m, last, tested }) {
  const failedAt = Number(/^Step (\d+) /.exec(last?.error ?? "")?.[1] ?? 0);
  return (
    <ol className="grid gap-px border border-line bg-line mt-4">
      {(m.steps ?? []).map((s, i) => {
        const ran = tested?.steps?.[i];
        const bad = ran ? !ran.ok : failedAt === i + 1;
        const skipped = !ran && failedAt && i + 1 > failedAt;
        return (
          <li key={i} className={`bg-sheet p-3 ${bad ? "outline-2 outline-down -outline-offset-2" : ""}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="flex items-baseline gap-3 min-w-0"><Mono className="text-muted">Step {i + 1}</Mono><span className="text-[14.5px] font-[580]">{s.name}</span></span>
              <Mono className={bad ? "text-down" : "text-muted"}>{ran ? `${ran.status ?? "no answer"} · ${ms(ran.ms)}` : bad ? "failed here" : skipped ? "not reached" : last ? "passed" : ""}</Mono>
            </div>
            {s.url && <p className="mt-1 mono text-[12.5px] text-ink-2 break-all">{s.method} {s.url}</p>}
            {s.url && (
              <p className="mt-0.5 text-[12.5px] text-muted">
                Expects {s.expect_status}{s.contains ? `, containing “${s.contains}”` : ""}
                {s.assertions?.length ? ` · ${s.assertions.length} assertion${s.assertions.length > 1 ? "s" : ""}` : ""}
                {Object.keys(s.extract ?? {}).length ? ` · keeps ${Object.keys(s.extract).join(", ")}` : ""}
                {Object.keys(s.headers ?? {}).length ? ` · ${Object.keys(s.headers).length} header${Object.keys(s.headers).length > 1 ? "s" : ""}` : ""}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
