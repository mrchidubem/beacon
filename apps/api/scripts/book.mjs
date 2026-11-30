// Brings The Chidubem World Book into Beacon, word for word, and joins each check to real code in Beacon, Ajo and
// Kyrier. The book's own builder makes the book (so not one word is retyped); this script only splits it into its parts
// and resolves the links in apps/api/book-links/ to the exact lines of code they point at. A link whose code can't be
// found stops the build: every snippet shown is the code as it is today.
//
// The book is private: the output goes to apps/web/public/book-data/ (ignored by git) and Beacon serves it only to
// platform admins. Run on the machine that has the book: node apps/api/scripts/book.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HOME = process.env.USERPROFILE ?? process.env.HOME;
const BOOK = process.env.WORLDBOOK_DIR ?? join(HOME, "Downloads", "Fransiunisoft", "Chidubem Design Kit", "world-book-content");
const ROOTS = {
  beacon: fileURLToPath(new URL("../../../", import.meta.url)),
  ajo: process.env.AJO_DIR ?? join(HOME, "my-world", "ajo"),
  // Kyrier is read from GitHub's latest dev, downloaded read-only (gh api repos/yuniqsolutions/kyrier-backend/tarball/dev);
  // set KYRIER_DIR to that folder. Without it, the local kyrier-backend folder (whatever branch it is on) is used.
  kyrier: process.env.KYRIER_DIR ?? join(HOME, "yuniq-technologies", "kyrier-backend"),
};
const LINKS = fileURLToPath(new URL("../book-links/", import.meta.url));
const OUT = fileURLToPath(new URL("../../web/public/book-data/", import.meta.url));

if (!existsSync(join(BOOK, "build.mjs"))) throw new Error(`The World Book's content isn't at ${BOOK}. Set WORLDBOOK_DIR.`);

// 1. the book, made by its own builder
const tmp = join(tmpdir(), `beacon-book-${Date.now()}.html`);
console.log(execFileSync(process.execPath, ["build.mjs", tmp], { cwd: BOOK, encoding: "utf8" }).trim());
const html = readFileSync(tmp, "utf8");
rmSync(tmp);

// 2. its parts, in the book's own order (one complete request), each with every id inside it
const strip = (s) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const parts = [...html.matchAll(/<section class="part" id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)].map(([, id, inner]) => {
  const eyebrow = strip(/<div class="part-eyebrow">([\s\S]*?)<\/div>/.exec(inner)?.[1] ?? "");
  const title = strip(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(inner)?.[1] ?? id);
  const checks = [...inner.matchAll(/<h4 id="c(\d+)-(\d+)">([\s\S]*?)<\/h4>/g)].map(([, w, n, t]) => [`${w}.${n}`, strip(t.replace(/<span class="tag">[\s\S]*?<\/span>/, ""))]);
  const sections = [...inner.matchAll(/<h3 id="([^"]+)">([\s\S]*?)<\/h3>/g)].map(([, sid, t]) => [sid, strip(t)]);
  const ids = [...inner.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const world = /^w(\d+)$/.exec(id)?.[1];
  return { id, world: world ? Number(world) : null, eyebrow, title, checks, sections, ids, html: inner };
});
if (parts.length < 26) throw new Error(`expected the book's 26 parts, found ${parts.length}`);
const masthead = /<header class="masthead"[\s\S]*?<\/header>/.exec(html)?.[0] ?? "";

// the book's own look, exactly: its stylesheet, kept to the book's box (.wbk) so it can't restyle Beacon, and its
// fonts served by Beacon itself (Beacon's security policy only loads fonts from its own address)
const FONTS = fileURLToPath(new URL("../../web/public/book-fonts/", import.meta.url));
mkdirSync(FONTS, { recursive: true });
async function localFont(url) {
  const name = url.split("/").pop().replace(/[^A-Za-z0-9._-]/g, "");
  const file = join(FONTS, name);
  if (!existsSync(file)) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`font ${url} answered ${r.status}`);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  return `/book-fonts/${name}`;
}
async function localUrls(css) {
  let out = css;
  for (const [, url] of css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)) out = out.replace(url, await localFont(url));
  return out;
}
// Google's stylesheet for the two text fonts, asked for as a modern browser so it lists woff2 files
const googleCss = /href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, "&");
const fontCss = googleCss ? await localUrls(await (await fetch(googleCss, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36" } })).text()) : "";
/** Every rule of the book's stylesheet, made to apply only inside `.wbk`. */
function scope(css, prefix = ".wbk") {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) break;
    const head = css.slice(i, open).trim();
    // the matching closing brace, counting nested ones
    let depth = 1, j = open + 1;
    while (j < css.length && depth) { if (css[j] === "{") depth++; else if (css[j] === "}") depth--; j++; }
    const body = css.slice(open + 1, j - 1);
    const clean = head.replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (/^@(media|supports)/.test(clean)) out += `${clean}{${scope(body, prefix)}}`;
    else if (clean.startsWith("@")) out += `${clean}{${body}}`; // @font-face, @keyframes: as they are
    else if (clean) out += `${clean.split(",").map((s) => {
      const t = s.trim();
      if (/^(:root|html|body)$/.test(t)) return prefix;
      if (/^(html|body)\s/.test(t)) return t.replace(/^(html|body)/, prefix);
      return `${prefix} ${t}`;
    }).join(", ")}{${body}}`;
    i = j;
  }
  return out;
}
const bookCss = fontCss + scope(await localUrls(/<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ""));
console.log(`book look: ${Math.round(bookCss.length / 1024)} KB of the book's own styles, fonts in apps/web/public/book-fonts`);
const colophon = /<footer class="colophon">[\s\S]*?<\/footer>/.exec(html)?.[0] ?? "";

// 3. the links: each one's code read from the file it names, today
const problems = [];
function snippet(project, file, find, lines = 8) {
  const path = join(ROOTS[project], file);
  if (!existsSync(path)) return problems.push(`${project}: ${file} doesn't exist`), null;
  const all = readFileSync(path, "utf8").replace(/\r\n/g, "\n").split("\n");
  const at = all.findIndex((l) => l.includes(find));
  if (at < 0) return problems.push(`${project}: “${find}” isn't in ${file}`), null;
  const code = all.slice(at, at + lines);
  // trim the shared indent so a snippet reads on its own
  const indent = Math.min(...code.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
  // the lines around it too, for the code viewer: 8 before and 8 after, with their real numbers
  const ctxFrom = Math.max(0, at - 8);
  const ctx = all.slice(ctxFrom, Math.min(all.length, at + code.length + 8));
  return { file, from: at + 1, to: at + code.length, code: code.map((l) => l.slice(indent)).join("\n").trimEnd(), ctxFrom: ctxFrom + 1, ctx };
}
const linkFiles = existsSync(LINKS) ? readdirSync(LINKS).filter((f) => /\.mjs$/.test(f)) : [];
const byPart = {};
let linked = 0;
for (const f of linkFiles) {
  const mod = (await import(pathToFileURL(join(LINKS, f)).href)).default;
  // a world told in full (the seven steps for each project) replaces its plain links, check by check
  const fullFile = join(LINKS, "full", f);
  if (existsSync(fullFile)) for (const [k, v] of Object.entries((await import(pathToFileURL(fullFile).href)).default)) (mod.checks ??= {})[k] = v;
  const part = parts.find((p) => p.id === mod.part);
  if (!part) { problems.push(`${f}: no part ${mod.part}`); continue; }
  const resolve = (items) => items.map((x) => (x.file ? { ...x, ...snippet(x.project, x.file, x.find, x.lines) } : x));
  const checks = {};
  for (const [key, items] of Object.entries(mod.checks ?? {})) {
    if (!part.checks.some(([id]) => id === key) && !part.sections.some(([id]) => id === key)) problems.push(`${f}: ${key} isn't in ${part.id}`);
    checks[key] = resolve(items);
    linked++;
  }
  byPart[part.id] = { checks, intro: mod.intro ? resolve(mod.intro) : [], extra: (mod.extra ?? []).map((e) => ({ ...e, items: resolve(e.items ?? []) })) };
}
// the stories: real journeys through Beacon, step by step, each step joined to its screens, worlds and code
const STORIES = join(LINKS, "stories");
const stories = [];
const allChecks = new Set(parts.flatMap((p) => p.checks.map(([id]) => id)));
if (existsSync(STORIES)) for (const f of readdirSync(STORIES).filter((x) => /\.mjs$/.test(x)).sort()) {
  const s = (await import(pathToFileURL(join(STORIES, f)).href)).default;
  for (const st of s.steps) for (const c of st.checks ?? []) if (!allChecks.has(c)) problems.push(`story ${s.id}: no check ${c}`);
  stories.push({ ...s, steps: s.steps.map((st) => ({ ...st, code: (st.code ?? []).map((x) => ({ ...x, ...snippet(x.project, x.file, x.find, x.lines) })) })) });
}
if (problems.length) {
  console.error(problems.join("\n"));
  throw new Error(`${problems.length} link problems: nothing written`);
}

// 4. written where only Beacon's gate can hand it out
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const anchors = {};
for (const p of parts) for (const id of p.ids) anchors[id] = p.id;
const index = {
  title: "The Chidubem World Book",
  built: new Date().toISOString(),
  bookOrder: parts.map((p) => p.id),
  parts: parts.map((p) => ({
    id: p.id, world: p.world, eyebrow: p.eyebrow, title: p.title, checks: p.checks.length,
    linked: Object.keys(byPart[p.id]?.checks ?? {}).filter((k) => /^\d+\.\d+$/.test(k)).length,
    sections: p.sections, checkTitles: p.checks,
    // every section and check heading in reading order, for the outline
    order: [...p.html.matchAll(/<h[34] id="([^"]+)"/g)].map((m) => m[1]),
  })),
  anchors,
  stories: stories.map((s) => ({ id: s.id, title: s.title, kind: s.kind, who: s.who, steps: s.steps.length })),
};
writeFileSync(join(OUT, "index.json"), JSON.stringify(index));
for (const p of parts) writeFileSync(join(OUT, `${p.id}.json`), JSON.stringify({ id: p.id, title: p.title, html: p.html, checks: p.checks, links: byPart[p.id] ?? { checks: {}, intro: [], extra: [] } }));
writeFileSync(join(OUT, "front.json"), JSON.stringify({ masthead, colophon, css: bookCss }));
// Beacon's real settings, for the tool window: names and plain values from its wrangler files (secrets are never
// in those files; their names are listed so you know what exists)
const readJsonc = (f) => JSON.parse(readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));
const settings = ["apps/api/wrangler.jsonc", "apps/probe/wrangler.jsonc"].map((f) => {
  const w = readJsonc(join(ROOTS.beacon, f));
  return {
    file: f, name: w.name, account: w.account_id, main: w.main, compatibility: [w.compatibility_date, ...(w.compatibility_flags ?? [])],
    vars: w.vars ?? {}, crons: w.triggers?.crons ?? [],
    bindings: [
      ...(w.hyperdrive ?? []).map((b) => [b.binding, "Hyperdrive (the database connection)", b.id]),
      ...(w.durable_objects?.bindings ?? []).map((b) => [b.name, "Durable Object", b.class_name]),
      ...(w.services ?? []).map((b) => [b.binding, "Service binding (a private line to another Worker)", b.service]),
      ...(w.assets?.binding ? [[w.assets.binding, "Static files (the web app, the book's files)", w.assets.directory]] : []),
      ...(w.version_metadata ? [[w.version_metadata.binding, "The running version", ""]] : []),
    ],
    workerFirst: w.assets?.run_worker_first ?? [],
    secrets: f.includes("probe") ? ["PROBE_TOKEN"] : ["SECRET", "PROBE_TOKEN", "RESEND_API_KEY"],
  };
});
writeFileSync(join(OUT, "settings.json"), JSON.stringify(settings));

// Ajo and Kyrier, from their own files: their tables (no rows: their databases aren't Beacon's to read), their
// settings files (checked: no secret values in them), Ajo's queue setup
const safeRead = (f) => (existsSync(f) ? readFileSync(f, "utf8").replace(/\r\n/g, "\n") : "");
const AJO_API = join(ROOTS.ajo, "apps", "api");
const ajoTables = [];
for (const f of existsSync(join(AJO_API, "migrations")) ? readdirSync(join(AJO_API, "migrations")).filter((x) => x.endsWith(".sql")).sort() : []) {
  for (const m of safeRead(join(AJO_API, "migrations", f)).matchAll(/create table (?:if not exists )?(\w+)\s*\(([\s\S]*?)\n\);/gi)) {
    const columns = m[2].split("\n").map((l) => l.trim().replace(/,$/, "")).filter((l) => /^[a-z_]+\s/.test(l) && !/^(primary|unique|check|constraint|foreign)\b/i.test(l)).map((l) => [l.split(/\s+/)[0], l.split(/\s+/).slice(1).join(" ").slice(0, 90)]);
    ajoTables.push({ name: m[1], file: f, columns });
  }
}
const kyrierSchema = safeRead(join(ROOTS.kyrier, "kyrier-auth-service", "src", "db", "schema.ts"));
const kyrierTables = [...kyrierSchema.matchAll(/pgTable\(\s*"(\w+)",\s*\{([\s\S]*?)\n\s*\}/g)].map((m) => ({
  name: m[1], file: "kyrier-auth-service/src/db/schema.ts",
  columns: [...m[2].matchAll(/^\s*(\w+):\s*(\w+)\("(\w+)"[^\n]*/gm)].map((c) => [c[3], c[2] + (/notNull\(\)/.test(c[0]) ? ", not null" : "") + (/primaryKey\(\)/.test(c[0]) ? ", primary key" : "")]),
}));
const ajoQueues = /export const QUEUES = \[([^\]]*)\]/.exec(safeRead(join(AJO_API, "src", "kernel", "ports.ts")))?.[1]?.match(/"([^"]+)"/g)?.map((x) => x.slice(1, -1)) ?? [];
writeFileSync(join(OUT, "projects.json"), JSON.stringify({
  ajo: { tables: ajoTables, queues: ajoQueues, settingsFile: "apps/api/wrangler.jsonc", settings: safeRead(join(AJO_API, "wrangler.jsonc")) },
  kyrier: { tables: kyrierTables, settingsFile: "kyrier-auth-service/wrangler.toml", settings: safeRead(join(ROOTS.kyrier, "kyrier-auth-service", "wrangler.toml")) },
}));
console.log(`projects: Ajo ${ajoTables.length} tables, ${ajoQueues.length} queues; Kyrier ${kyrierTables.length} tables`);

/** Kyrier's Drizzle tables as SQL: each column's Drizzle type mapped to PostgreSQL, with its not-null, primary-key
 *  and default rules. */
function kyrierSql() {
  const TYPE = { uuid: "uuid", text: "text", varchar: "varchar", timestamp: "timestamptz", boolean: "boolean", integer: "integer", bigint: "bigint", jsonb: "jsonb", json: "json", serial: "serial", inet: "inet", date: "date", smallint: "smallint", real: "real", numeric: "numeric", char: "char" };
  const tables = [...kyrierSchema.matchAll(/pgTable\(\s*"(\w+)",\s*\{([\s\S]*?)\n\s*\}/g)];
  return tables.map((m) => {
    const cols = [...m[2].matchAll(/^\s*(\w+):\s*(\w+)\("(\w+)"[^\n]*/gm)].map((c) => {
      const line = c[0];
      const type = TYPE[c[2]] ?? "text";
      const pk = /primaryKey\(\)/.test(line);
      const bool = /\.default\((true|false)\)/.exec(line);
      const num = /\.default\((\d+)\)/.exec(line);
      const def = /defaultRandom\(\)/.test(line) || (pk && type === "uuid") ? " default gen_random_uuid()"
        : /defaultNow\(\)/.test(line) ? " default now()"
        : bool ? ` default ${bool[1]}`
        : num ? ` default ${num[1]}` : "";
      return `  "${c[3]}" ${type}${pk ? " primary key" : ""}${/notNull\(\)/.test(line) && !pk ? " not null" : ""}${def}`;
    });
    return `create table if not exists "${m[1]}" (\n${cols.join(",\n")}\n);`;
  }).join("\n\n");
}

// the practice lab's seed: each project's real table-creation SQL, in order, run into its own schema in a database
// that lives in the reader's browser. Served only to platform admins (Ajo's and Kyrier's schemas aren't public).
const sqlFiles = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => [f, safeRead(join(dir, f))]) : []);
writeFileSync(join(OUT, "lab-seed.json"), JSON.stringify({
  beacon: sqlFiles(join(ROOTS.beacon, "apps", "api", "migrations")),
  ajo: sqlFiles(join(AJO_API, "migrations")),
  // Kyrier's base tables come from its Drizzle schema (TypeScript), so they're written out as SQL first; its relq SQL
  // file then adds to them, as it does in Kyrier itself
  kyrier: [["schema.ts (as SQL)", kyrierSql()], ...sqlFiles(join(ROOTS.kyrier, "kyrier-auth-service", "relq"))],
}));

// search: every check and every section's own words, as plain text, in the order the page shows them, so any word
// in the book can be found; each place also carries its Beacon, Ajo and Kyrier rows, so a word in those is found too
const plain = (h) => strip(h.replace(/<(br|\/p|\/td|\/th|\/li|\/h\d)>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const words = (v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(words) : v && typeof v === "object" ? Object.values(v).flatMap(words) : []);
const rowsText = (items = []) => {
  const by = {};
  for (const x of items) {
    if (!x?.project) continue;
    const t = words([x.card, x.says, x.file, x.label, x.title].filter(Boolean)).join(" ").replace(/[`*]/g, "").replace(/\s+/g, " ").trim();
    if (t) by[x.project] = ((by[x.project] ? by[x.project] + " " : "") + t).slice(0, 5000);
  }
  return Object.keys(by).length ? by : undefined;
};
const search = [];
for (const p of parts) {
  const here = (byPart[p.id] ?? { checks: {} }).checks;
  const found = [];
  for (const m of p.html.matchAll(/<div class="check" id="k(\d+-\d+)">([\s\S]*?)(?=<div class="check" id="k|<h3 id=|$)/g)) {
    const title = strip(/<h4[^>]*>([\s\S]*?)<\/h4>/.exec(m[2])?.[1]?.replace(/<span class="tag">[\s\S]*?<\/span>/, "") ?? "");
    found.push([m.index, [p.id, `c${m[1]}`, title, plain(m[2]).slice(0, 6000), rowsText(here[m[1].replace("-", ".")])]]);
  }
  for (const m of p.html.matchAll(/<h3 id="([^"]+)">([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3 id=|$)/g)) {
    const own = m[3].split('<div class="check"')[0];
    found.push([m.index, [p.id, m[1], strip(m[2]), plain(own).slice(0, 6000), rowsText(here[m[1]])]]);
  }
  for (const [, row] of found.sort((x, y) => x[0] - y[0])) search.push(row[4] ? row : row.slice(0, 4));
}
writeFileSync(join(OUT, "search.json"), JSON.stringify(search));
console.log(`search: ${search.length} places, ${Math.round(JSON.stringify(search).length / 1024)} KB`);
writeFileSync(join(OUT, "stories.json"), JSON.stringify({ stories, checkTitles: Object.fromEntries(parts.flatMap((p) => p.checks.map(([id, t]) => [id, [p.id, t]]))) }));
console.log(`stories: ${stories.length}, ${stories.reduce((n, s) => n + s.steps.length, 0)} steps`);
const checks = parts.reduce((n, p) => n + p.checks.length, 0);
console.log(`book-data: ${parts.length} parts, ${checks} checks, ${linked} linked to real code, ${Object.keys(anchors).length} anchors`);
