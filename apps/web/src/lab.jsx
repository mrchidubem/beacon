// The practice lab: a real PostgreSQL (PGlite) running inside the reader's browser. It holds four sets of tables:
// Practice (simple shop tables), and Beacon's, Ajo's and Kyrier's tables created from their real migration files,
// each filled with practice rows that follow the tables' own rules. Look, edit a cell, run any SQL. Nothing here
// touches a real product; it's saved in this browser and Reset starts it fresh.
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

const SETS = [["practice", "Practice (universal)"], ["beacon", "Beacon"], ["ajo", "Ajo"], ["kyrier", "Kyrier"]];
const STORE = "idb://beacon-practice-lab-v3";

/** Simple shop tables anyone can understand, with rows: the universal place to practise. */
const PRACTICE = `
create schema if not exists practice;
set search_path to practice;
create table customers (id serial primary key, name text not null, email text not null unique, city text not null, joined_on date not null default current_date);
create table products (id serial primary key, name text not null, price_kobo bigint not null check (price_kobo > 0), in_stock int not null default 0 check (in_stock >= 0));
create table orders (id serial primary key, customer_id int not null references customers on delete cascade, status text not null default 'pending' check (status in ('pending','paid','shipped','cancelled')), created_at timestamptz not null default now());
create table order_items (order_id int not null references orders on delete cascade, product_id int not null references products, quantity int not null check (quantity > 0), primary key (order_id, product_id));
create index orders_customer on orders (customer_id);
insert into customers (name, email, city, joined_on) values
 ('Ada Obi','ada@example.com','Lagos','2026-01-04'),('Tunde Bakare','tunde@example.com','Ibadan','2026-02-11'),
 ('Chioma Eze','chioma@example.com','Enugu','2026-03-20'),('Femi Adeyemi','femi@example.com','Abuja','2026-05-02'),
 ('Blessing Okon','blessing@example.com','Calabar','2026-07-15');
insert into products (name, price_kobo, in_stock) values ('Rice, 5 kg',1240000,40),('Palm oil, 1 L',380000,25),('Garri, 2 kg',250000,60),('Tomato paste',90000,120),('Indomie, carton',780000,15);
insert into orders (customer_id, status, created_at) values (1,'paid',now()-interval '6 days'),(1,'shipped',now()-interval '3 days'),(2,'pending',now()-interval '1 day'),(3,'paid',now()-interval '2 days'),(4,'cancelled',now()-interval '5 days'),(5,'paid',now());
insert into order_items values (1,1,1),(1,2,2),(2,3,3),(3,5,1),(4,1,2),(4,4,6),(5,2,1),(6,3,1),(6,4,2);
`;

const EXAMPLES = {
  practice: ["select * from customers;", "select c.name, count(o.id) orders from customers c left join orders o on o.customer_id = c.id group by c.name order by 2 desc;", "select o.id, sum(p.price_kobo * i.quantity) / 100 as naira from orders o join order_items i on i.order_id = o.id join products p on p.id = i.product_id group by o.id;", "update products set in_stock = in_stock - 1 where id = 1 returning *;", "begin;\ndelete from orders;\nselect count(*) from orders;\nrollback;", "explain select * from orders where customer_id = 1;"],
  beacon: ["select name, url, state, interval_seconds from monitors;", "select status, count(*) from deliveries group by status;", "select number, title, status, opened_at from incidents order by opened_at desc;", "select region, count(*) from check_results group by region;", "select table_name from information_schema.tables where table_schema = 'beacon' order by 1;"],
  ajo: ["select name, contribution_minor / 100 as naira, frequency, status from circles;", "select c.name, count(m.user_id) members from circles c left join memberships m on m.circle_id = c.id group by c.name;", "select email, name from users;", "select status, count(*) from contributions group by status;", "select t.memo, a.kind, e.amount_minor / 100 as naira from ledger_entries e join ledger_transactions t on t.id = e.transaction_id join ledger_accounts a on a.id = e.account_id;", "-- the ledger refuses a one-sided entry: run this and read the error\ninsert into ledger_entries (transaction_id, account_id, amount_minor) select (select id from ledger_transactions limit 1), (select id from ledger_accounts limit 1), 100;"],
  kyrier: ["select table_name from information_schema.tables where table_schema = 'kyrier' order by 1;", "select * from users limit 5;"],
};

/* ---------- making the database ---------- */

/** Allowed values from a check constraint like (status = ANY (ARRAY['a'::text, 'b'::text])) or status IN ('a','b'). */
function allowedValues(def) {
  const out = {};
  for (const m of def.matchAll(/\(?\(?(\w+)\)?(?:::\w+)?\s*=\s*ANY\s*\(\(?ARRAY\[([^\]]+)\]/gi)) out[m[1]] = [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  for (const m of def.matchAll(/\(?(\w+)\)?\s+IN\s*\(([^)]+)\)/gi)) out[m[1]] = [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  return out;
}

/** Number limits from a check like (max_members >= 2) AND (max_members <= 50), or (amount > 0). */
function rangesOf(def) {
  const out = {};
  for (const m of def.matchAll(/\(?(\w+)\)?\s*(>=|>|<=|<|<>)\s*\(?(-?\d+)\)?/g)) {
    const [, col, op, num] = m;
    const n = Number(num);
    const r = (out[col] ??= {});
    if (op === ">=") r.min = n; else if (op === ">") r.min = n + 1;
    else if (op === "<=") r.max = n; else if (op === "<") r.max = n - 1;
    else r.not = n;
  }
  return out;
}

const NAMES = ["Ada Obi", "Tunde Bakare", "Chioma Eze"];
function valueFor(col, i, allowed, range) {
  const n = col.column_name;
  const t = col.udt_name;
  if (allowed?.length) return `'${allowed[i % allowed.length].replace(/'/g, "''")}'`;
  if (t === "uuid") return "gen_random_uuid()";
  if (/^(text|varchar|bpchar|citext|name)$/.test(t)) {
    if (/email/.test(n)) return `'person${i + 1}.${Math.random().toString(36).slice(2, 6)}@example.com'`;
    if (/name/.test(n)) return `'${NAMES[i % 3]}'`;
    if (/url|address/.test(n)) return `'https://example.com/${n}/${i + 1}'`;
    if (/hash|token|secret|sealed|salt/.test(n)) return `'practice-${n}-${i + 1}-${Math.random().toString(36).slice(2, 8)}'`;
    if (/slug/.test(n)) return `'practice-${i + 1}-${Math.random().toString(36).slice(2, 5)}'`;
    if (/ip/.test(n)) return "'127.0.0.1'";
    return `'${n.replace(/_/g, " ")} ${i + 1}'`;
  }
  if (/^int[248]$|^numeric$|^float[48]$/.test(t)) {
    let v = (i + 1) * 1000;
    if (range?.max != null) v = Math.min(range.max, (range.min ?? 1) + i);
    if (range?.min != null && v < range.min) v = range.min + i;
    if (range?.not === v) v += 1;
    return String(v);
  }
  if (t === "bool") return i % 2 ? "true" : "false";
  if (/^timestamptz?$/.test(t)) return `now() - interval '${i} days'`;
  if (t === "date") return `current_date - ${i}`;
  if (/^jsonb?$/.test(t)) return "'{}'";
  if (t.startsWith("_")) return "'{}'";
  if (t === "inet") return "'127.0.0.1'";
  if (t === "bytea") return "'\\x00'";
  if (t === "interval") return "interval '1 hour'";
  return null;
}

/** Three practice rows in every table of a schema, parents first, following each table's own rules. */
/** Rows a table's rules only accept in pairs, written by hand so the lab still shows them. */
const BY_HAND = {
  ajo: {
    ledger_entries: `begin;
insert into ajo.ledger_transactions (kind, reference, memo) values ('practice', 'practice-balanced-1', 'A practice contribution of 5,000 naira, both sides together');
insert into ajo.ledger_entries (transaction_id, account_id, amount_minor)
  select t.id, a.id, case a.kind when 'provider_clearing' then 500000 else -500000 end
  from ajo.ledger_transactions t, ajo.ledger_accounts a
  where t.reference = 'practice-balanced-1' and a.kind in ('provider_clearing', 'payout_clearing');
commit;`,
  },
};

async function fill(db, schema, log) {
  const tables = (await db.query("select table_name from information_schema.tables where table_schema=$1 and table_type='BASE TABLE'", [schema])).rows.map((r) => r.table_name);
  const fks = (await db.query(
    `select cl.relname as tbl, att.attname as col, pcl.relname as ref, patt.attname as refcol
     from pg_constraint c join pg_class cl on cl.oid=c.conrelid join pg_namespace ns on ns.oid=cl.relnamespace
     join pg_class pcl on pcl.oid=c.confrelid
     join lateral unnest(c.conkey) with ordinality k(attnum, ord) on true join pg_attribute att on att.attrelid=c.conrelid and att.attnum=k.attnum
     join lateral unnest(c.confkey) with ordinality fk(attnum, ord) on fk.ord=k.ord join pg_attribute patt on patt.attrelid=c.confrelid and patt.attnum=fk.attnum
     where c.contype='f' and ns.nspname=$1`, [schema])).rows;
  const checks = (await db.query(
    `select cl.relname as tbl, pg_get_constraintdef(c.oid) as def from pg_constraint c join pg_class cl on cl.oid=c.conrelid join pg_namespace ns on ns.oid=cl.relnamespace where c.contype='c' and ns.nspname=$1`, [schema])).rows;
  // parents before children
  const order = [];
  const seen = new Set();
  const visit = (t, path = new Set()) => {
    if (seen.has(t) || path.has(t)) return;
    path.add(t);
    for (const f of fks.filter((x) => x.tbl === t && x.ref !== t)) visit(f.ref, path);
    seen.add(t);
    order.push(t);
  };
  tables.forEach((t) => visit(t));
  for (const t of order) {
    const cols = (await db.query("select column_name, udt_name, is_nullable, column_default, is_identity, is_generated from information_schema.columns where table_schema=$1 and table_name=$2 order by ordinal_position", [schema, t])).rows;
    const have = (await db.query(`select count(*)::int n from "${schema}"."${t}"`)).rows[0].n;
    if (have) { log.push(`${schema}.${t}: ${have} rows its own migration file put there`); continue; }
    const allowed = {};
    const ranges = {};
    for (const c of checks.filter((x) => x.tbl === t)) { Object.assign(allowed, allowedValues(c.def)); Object.assign(ranges, rangesOf(c.def)); }
    let ok = 0;
    let why = "";
    for (let i = 0; i < 3; i++) {
      const names = [];
      const vals = [];
      for (const c of cols) {
        if (c.is_identity === "YES" || c.is_generated === "ALWAYS") continue;
        const fk = fks.find((f) => f.tbl === t && f.col === c.column_name);
        if (fk) { names.push(c.column_name); vals.push(`(select "${fk.refcol}" from "${schema}"."${fk.ref}" order by random() limit 1)`); continue; }
        if (c.column_default != null && !allowed[c.column_name]) continue;
        if (c.is_nullable === "YES" && !allowed[c.column_name]) continue;
        const v = valueFor(c, i, allowed[c.column_name], ranges[c.column_name]);
        if (v == null) continue;
        names.push(c.column_name);
        vals.push(v);
      }
      try {
        await db.exec(names.length ? `insert into "${schema}"."${t}" (${names.map((x) => `"${x}"`).join(", ")}) values (${vals.join(", ")})` : `insert into "${schema}"."${t}" default values`);
        ok++;
      } catch (e) { why = e.message; }
    }
    if (!ok && BY_HAND[schema]?.[t]) {
      try { await db.exec(BY_HAND[schema][t]); log.push(`${schema}.${t}: practice rows written by hand, because its rules only accept them together (${why.slice(0, 90)})`); continue; }
      catch (e) { await db.exec("rollback").catch(() => {}); why = e.message; }
    }
    log.push(ok ? `${schema}.${t}: ${ok} practice rows` : `${schema}.${t}: no practice rows (its rules refused them: ${why.slice(0, 120)}); add your own with SQL`);
  }
}

// one lab per page, however many times React asks for it
let labPromise = null;
const makeLab = (onStep) => (labPromise ??= buildLab(onStep));

async function buildLab(onStep) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = await PGlite.create(STORE);
  const done = (await db.query("select 1 from pg_namespace where nspname='lab_meta'")).rows.length;
  if (done) return { db, log: JSON.parse((await db.query("select log from lab_meta.state")).rows[0].log) };
  // a lab that stopped half-way (a closed tab) is cleared and made again from the start
  await db.exec("drop schema if exists practice cascade; drop schema if exists beacon cascade; drop schema if exists ajo cascade; drop schema if exists kyrier cascade;");
  const log = [];
  onStep("Creating the practice tables…");
  await db.exec(PRACTICE);
  const seed = await (await fetch("/v1/book/lab-seed.json", { credentials: "same-origin", headers: { "x-beacon": "1" } })).json();
  for (const project of ["beacon", "ajo", "kyrier"]) {
    onStep(`Creating ${project}'s tables from its real migration files…`);
    await db.exec(`create schema if not exists ${project}; set search_path to ${project};`);
    for (const [file, sql] of seed[project] ?? []) {
      const plain = sql.replace(/\bindex\s+concurrently\b/gi, "index");
      const note = plain === sql ? "" : " (without CONCURRENTLY: that only matters when other people are using the table)";
      try { await db.exec(plain); log.push(`${project}: ran ${file}${note}`); } catch (e) { log.push(`${project}: ${file} stopped: ${e.message.slice(0, 160)}`); }
    }
    onStep(`Adding practice rows to ${project}'s tables…`);
    await fill(db, project, log);
  }
  await db.exec("set search_path to public; create schema lab_meta; create table lab_meta.state (log text);");
  await db.query("insert into lab_meta.state values ($1)", [JSON.stringify(log)]);
  return { db, log };
}

/* ---------- the lab's screen ---------- */

const show = (v) => (v == null ? "null" : typeof v === "object" ? (v instanceof Date ? v.toISOString() : JSON.stringify(v)) : String(v));

function Grid({ fields, rows, onEdit, onDelete }) {
  const [editing, setEditing] = useState(null);
  if (!fields?.length) return <p className="text-[13px] text-muted">No columns.</p>;
  return (
    <div className="max-h-[48vh] overflow-auto rounded-[10px] border border-line">
      <table className="text-[12.5px]">
        <thead className="sticky top-0 bg-sheet"><tr>{onDelete && <th className="px-2" />}{fields.map((f) => <th key={f} className="mono whitespace-nowrap px-3 py-2 text-left font-[600] text-ink-2">{f}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              {onDelete && <td className="px-2"><button className="text-muted hover:text-down" title="Delete this row" onClick={() => onDelete(r)}>✕</button></td>}
              {fields.map((f) => (
                <td key={f} className="mono max-w-[280px] whitespace-nowrap px-3 py-1 text-ink" onDoubleClick={() => onEdit && setEditing({ i, f, v: show(r[f]) })}>
                  {editing && editing.i === i && editing.f === f ? (
                    <input autoFocus className="field field-mono py-0.5 text-[12px]" value={editing.v} onChange={(e) => setEditing({ ...editing, v: e.target.value })}
                      onKeyDown={async (e) => { if (e.key === "Escape") setEditing(null); if (e.key === "Enter") { await onEdit(r, f, editing.v); setEditing(null); } }} onBlur={() => setEditing(null)} />
                  ) : <span className="block truncate" title={show(r[f])}>{show(r[f])}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Lab() {
  const start = new URLSearchParams(location.search).get("p");
  const [set, setSet] = useState(SETS.some(([k]) => k === start) ? start : "practice");
  const [db, setDb] = useState(null);
  const [step, setStep] = useState("Starting PostgreSQL in your browser…");
  const [log, setLog] = useState([]);
  const [tables, setTables] = useState([]);
  const [tablesOf, setTablesOf] = useState(null);
  const [pick, setPick] = useState(null);
  const [view, setView] = useState(null);
  const [sql, setSql] = useState(EXAMPLES.practice[0]);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(null);
  const schema = set;

  useEffect(() => { makeLab(setStep).then(({ db, log }) => { setDb(db); setLog(log); }, (e) => setFailed(e.message)); }, []);
  const loadTables = async () => {
    if (!db) return;
    const r = await db.query(`select c.relname as name, c.reltuples::bigint as est from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname=$1 and c.relkind='r' order by 1`, [schema]);
    const counts = await Promise.all(r.rows.map(async (t) => [t.name, (await db.query(`select count(*)::int n from "${schema}"."${t.name}"`)).rows[0].n]));
    setTables(counts);
    setPick((p) => (counts.find(([n]) => n === p) ? p : counts[0]?.[0] ?? null));
    setTablesOf(schema);
  };
  useEffect(() => { loadTables(); setSql(EXAMPLES[schema][0]); setResult(null); }, [db, schema]);
  const loadView = async () => {
    if (!db || !pick || tablesOf !== schema || !tables.some(([n]) => n === pick)) return setView(null);
    const r = await db.query(`select ctid::text as __ctid, * from "${schema}"."${pick}" limit 100`);
    setView({ fields: r.fields.map((f) => f.name).filter((f) => f !== "__ctid"), rows: r.rows });
  };
  useEffect(() => { loadView(); }, [db, schema, pick, tablesOf]);

  const run = async () => {
    const t0 = performance.now();
    try {
      await db.exec(`set search_path to ${schema}, public`);
      const out = await db.exec(sql);
      const last = out[out.length - 1];
      setResult({ ok: true, ms: Math.round(performance.now() - t0), fields: last?.fields?.map((f) => f.name) ?? [], rows: last?.rows ?? [], affected: last?.affectedRows ?? 0, statements: out.length });
      loadTables(); loadView();
    } catch (e) { setResult({ ok: false, error: e.message, ms: Math.round(performance.now() - t0) }); }
  };
  const edit = async (row, col, value) => {
    try { await db.query(`update "${schema}"."${pick}" set "${col}" = $1 where ctid = $2::tid`, [value === "null" ? null : value, row.__ctid]); await loadView(); }
    catch (e) { alert(`Not saved: ${e.message}`); }
  };
  const remove = async (row) => {
    try { await db.query(`delete from "${schema}"."${pick}" where ctid = $1::tid`, [row.__ctid]); await loadView(); await loadTables(); }
    catch (e) { alert(`Not deleted: ${e.message}`); }
  };
  const reset = async () => {
    if (!confirm("Start the lab fresh? Every change you made here is thrown away.")) return;
    await db.close();
    indexedDB.deleteDatabase(`/pglite/${STORE.slice("idb://".length)}`);
    indexedDB.deleteDatabase("/pglite/beacon-practice-lab-v2");
    location.reload();
  };

  if (failed) return <div className="p-6 text-down">The lab couldn't start: {failed}</div>;
  if (!db) return <div className="grid min-h-[50vh] place-items-center p-6 text-[14px] text-muted">{step}<br />The first time takes a few seconds; after that it opens at once.</div>;
  return (
    <div className="grid gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex flex-wrap gap-1">{SETS.map(([k, name]) => <button key={k} role="tab" aria-selected={set === k} onClick={() => setSet(k)} className={`rounded-[8px] px-3 py-1.5 text-[13px] ${set === k ? "bg-white/[0.09] font-[650] text-ink" : "text-muted hover:text-ink"}`}>{name}</button>)}</div>
        <span className="flex items-center gap-3 text-[12px] text-muted">A real PostgreSQL in your browser · nothing here touches a real product<button className="btn btn-line btn-sm" onClick={reset}>Reset</button></span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[210px_minmax(0,1fr)]">
        <ul className="sheet max-h-[34vh] overflow-y-auto p-1.5 md:max-h-[62vh]" aria-label="Tables">
          {tables.map(([n, c]) => <li key={n}><button onClick={() => setPick(n)} className={`flex w-full justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12.5px] ${n === pick ? "bg-white/[0.08] font-[600] text-ink" : "text-ink-2"}`}><span className="mono truncate">{n}</span><span className="mono text-muted">{c}</span></button></li>)}
          {!tables.length && <li className="p-2 text-[12.5px] text-muted">No tables in this set.</li>}
        </ul>
        <div className="grid min-w-0 content-start gap-4">
          {view && <div><p className="mb-1 text-[12.5px] text-muted"><span className="mono text-ink">{schema}.{pick}</span> · first 100 rows · double-click a cell to change it, Enter to save · ✕ deletes a row</p><Grid fields={view.fields} rows={view.rows} onEdit={edit} onDelete={remove} /></div>}
          <div>
            <div className="mb-1 flex flex-wrap gap-1">{EXAMPLES[schema].map((x) => <button key={x} className="btn btn-ghost btn-sm mono max-w-[300px] justify-start overflow-hidden text-[11px]" title={x} onClick={() => setSql(x)}><span className="block min-w-0 truncate">{x.split("\n")[0]}</span></button>)}</div>
            <textarea className="field field-mono min-h-[110px] text-[12.5px]" spellCheck={false} value={sql} onChange={(e) => setSql(e.target.value)} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); }} aria-label="SQL" />
            <div className="mt-2 flex items-center gap-3"><button className="btn btn-sm" onClick={run}>Run</button><span className="text-[12px] text-muted">Ctrl Enter · runs in <span className="mono">{schema}</span> · <span className="mono">begin; … rollback;</span> undoes a try</span></div>
            {result && (result.ok ? (
              <div className="mt-3"><p className="mb-1 text-[12.5px] text-muted">{result.fields.length ? `${result.rows.length} rows` : `done: ${result.affected} rows changed`} · {result.ms} ms</p>{result.fields.length > 0 && <Grid fields={result.fields} rows={result.rows} />}</div>
            ) : <pre className="wb-pre mt-3 whitespace-pre-wrap text-down">{result.error}</pre>)}
          </div>
        </div>
      </div>
      <details className="text-[12px] text-muted"><summary className="cursor-pointer">How the lab was made ({log.length} steps)</summary><ul className="mt-1 grid gap-0.5">{log.map((l, i) => <li key={i} className="mono">{l}</li>)}</ul></details>
    </div>
  );
}

document.documentElement.classList.toggle("theme-light", (() => { try { return localStorage.getItem("beacon:theme") === "light"; } catch { return false; } })());
createRoot(document.getElementById("lab")).render(<StrictMode><Lab /></StrictMode>);
