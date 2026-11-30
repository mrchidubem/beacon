// World 8 (query results in code) told in full for each project. Kyrier facts from GitHub's latest dev.
const card = (project, c, code) => ({ project, card: c, ...(code ?? {}) });
const at = (file, find, lines) => ({ file, find, lines });
const say = (project, says) => ({ project, says });

const B_API = "Git Bash, in `C:/Users/dubicventures/my-world/beacon/apps/api`";
const A_API = "Git Bash, in `C:/Users/dubicventures/my-world/ajo/apps/api`";
const K_DIR = "Git Bash, in your Kyrier copy on the latest `dev` (`git switch dev && git pull` first), folder `kyrier-auth-service`";
const LAB_B = "The World Book: Tools → The database → Beacon (practice copy)";
const LAB_A = "The World Book: Tools → The database → Ajo (practice copy)";
const LAB_K = "The World Book: Tools → The database → Kyrier (practice copy)";
const LAB_P = "The World Book: Tools → The database → Practice (universal)";

const FULL = {
  "w8-s1": [
    say("beacon", "**Machine.** `pg` returns rows into the isolate's (or process's) memory; changing them changes nothing in the database."),
    say("ajo", "**Machine.** The same, through its repositories."),
    say("kyrier", "**Machine.** Its ORM (Drizzle, moving to Relq) returns typed objects into memory."),
  ],
  "w8-s2": [
    say("beacon", "**Exists.** `rows` is always an array; `rows[0]` is the row or `undefined`, checked before use."),
    say("ajo", "**Exists.** Repositories return one object or `null`."),
    say("kyrier", "**Exists.** Repositories return one record or nothing, checked by services."),
  ],
  "w8-s3": [
    say("beacon", "**Pointer.** Column names come back exactly as stored (snake_case), and stay so to the browser."),
    say("ajo", "**Pointer.** Same snake_case rows, mapped by repositories."),
    say("kyrier", "**Pointer.** The ORM maps columns to camelCase fields."),
  ],
  "w8-s4": [
    say("beacon", "**Order.** `order by` everywhere a list is shown."),
    say("ajo", "**Order.** Lists ordered by position or time."),
    say("kyrier", "**Order.** Lists ordered explicitly."),
  ],
  "w8-s5": [
    say("beacon", "**State.** bigint arrives as text; `count(*)::int` makes counts numbers; `timestamptz` arrives as a Date."),
    say("ajo", "**State.** Kobo amounts are bigints: converted with care."),
    say("kyrier", "**State.** Types come from its schema."),
  ],
  "w8-s6": [
    say("beacon", "**Protected.** Screens select only the columns they show; sealed columns never leave the database for them."),
    say("ajo", "**Protected.** Responses are shaped by schemas."),
    say("kyrier", "**Protected.** Password hashes never reach a response."),
  ],
  "w8-s7": [
    say("beacon", "**Fails safely.** No row is a 404 with Beacon's words, not a crash."),
    say("ajo", "**Fails safely.** Missing records answer `NOT_FOUND`."),
    say("kyrier", "**Fails safely.** Missing records become typed errors."),
  ],
  "w8-s8": [
    say("beacon", "**Seen and ended.** Not yet: row counts and query times aren't logged; Supabase's Query Performance shows them."),
    say("ajo", "**Seen and ended.** Request durations are counted."),
    say("kyrier", "**Seen and ended.** Its logger records each request."),
  ],

  "8.1": [
    card("beacon", { know: "Once a query returns, its rows live in Beacon's memory: changing them changes nothing in the database until another query writes.", problem: "Thinking a changed object saves itself.", story: "Every change is an explicit `update`.", tool: { what: "Change a row in memory vs in the table (lab).", where: LAB_P, type: "select * from products where id = 1;   -- then double-click a cell to UPDATE it for real", good: "the table changes only when an UPDATE runs", bad: "(expecting edits in code to save)" }, right: "Write explicitly.", wrong: "Expect magic saves.", words: "Beacon's rows are copies until it writes.", plain: "Rows copied into memory.", explain: [["const rows = (await db.query(", "rows are plain objects now."]] }, at("apps/api/src/app.ts", "const rows = (await db.query(", 1)),
    card("ajo", { key: 0, know: "Ajo's repositories return plain objects; saving is a separate call.", problem: "Same.", story: "Same.", tool: { what: "Find save methods.", where: A_API, type: "grep -rn \"async save\\|async update\" src/modules | head -3", good: "(explicit save/update methods)", bad: "(objects that save themselves)" }, right: "Explicit writes.", wrong: "Implicit.", words: "Ajo writes explicitly." }),
    card("kyrier", { key: 0, know: "Kyrier's repositories write with explicit insert/update calls.", problem: "Same.", story: "Same.", tool: { what: "Find updates.", where: K_DIR, type: "grep -rn \"\\.update(\" src/modules/auth/repositories | head -3", good: "(explicit updates)", bad: "(implicit saves)" }, right: "Explicit.", wrong: "Implicit.", words: "Kyrier writes explicitly." }),
  ],
  "8.2": [
    card("beacon", { know: "`rows` is always an array, even for one row or none: `rows[0]` is the row or `undefined`, so Beacon checks before using it.", problem: "Treating `rows` as the row.", story: "Every single-row read is followed by a check.", tool: { what: "Ask for a missing row (lab).", where: LAB_B, type: "select * from monitors where id = gen_random_uuid();", good: "0 rows", bad: "(code reading rows.name)" }, right: "rows[0], then check.", wrong: "rows.name.", words: "Beacon checks the first row exists.", plain: "One row, or none.", explain: [["const m = (await db.query(\"select * from monitors where id=$", "…rows[0], then checked."]] }, at("apps/api/src/app.ts", "const m = (await db.query(\"select * from monitors where id=$", 1)),
    card("ajo", { key: 0, know: "Ajo's repositories return the first row or `null`.", problem: "Same.", story: "Same.", tool: { what: "Find the pattern.", where: A_API, type: "grep -rn \"rows\\[0\\] ?? null\" src | head -3", good: "return rows[0] ?? null;", bad: "return rows;" }, right: "First or null.", wrong: "The array.", words: "Ajo returns a row or null." }),
    card("kyrier", { key: 0, know: "Kyrier's ORM queries return arrays; repositories take `[0]`.", problem: "Same.", story: "Same.", tool: { what: "Find it.", where: K_DIR, type: "grep -rn \"\\[0\\]\" src/modules/auth/repositories | head -3", good: "const [row] = await … ; return row ?? null;", bad: "(the array returned as a record)" }, right: "First or null.", wrong: "Array.", words: "Kyrier takes the first row." }),
  ],
  "8.3": [
    card("beacon", { know: "An `update` returns no rows unless you ask: `returning *` gives back the changed row in the same query. For a delete Beacon only needs `rowCount`: 0 means nothing matched, so it answers 404.", problem: "Expecting rows from a write.", story: "One round trip instead of update-then-select.", tool: { what: "See RETURNING (lab).", where: LAB_P, type: "update products set in_stock = in_stock - 1 where id = 1 returning *;", good: "1 row: the product with its new stock", bad: "UPDATE 1   (no row without returning)" }, right: "`returning` when you need the row; `rowCount` otherwise.", wrong: "A second select.", words: "Beacon gets the changed row back in one query.", plain: "Update and return.", explain: [["const m = (await db.query(`update monitors set ${sets} where", "…returning *: the new row comes back."]] }, at("apps/api/src/app.ts", "const m = (await db.query(`update monitors set ${sets} where", 1)),
    card("ajo", { key: 0, know: "Ajo uses `returning` on inserts it needs back.", problem: "Same.", story: "Same.", tool: { what: "Find it.", where: A_API, type: "grep -rn \"returning \" src | head -3", good: "… returning * …", bad: "(insert then select)" }, right: "Returning.", wrong: "Two queries.", words: "Ajo gets inserted rows back at once." }),
    card("kyrier", { key: 0, know: "Kyrier's ORM uses `.returning()`.", problem: "Same.", story: "Same.", tool: { what: "Find it.", where: K_DIR, type: "grep -rn \"\\.returning(\" src | head -3", good: ".returning()", bad: "(insert then select)" }, right: "Returning.", wrong: "Two queries.", words: "Kyrier gets written rows back at once." }),
  ],
  "8.4": [
    card("beacon", { know: "Column names come back exactly as the database names them: `confirmed_at`, not `confirmedAt`. Beacon keeps snake_case from database to browser, so nothing needs renaming.", problem: "Reading `row.confirmedAt` gives undefined.", story: "One naming style end to end.", tool: { what: "See names come back (lab).", where: LAB_B, type: "select id, email, confirmed_at from subscribers limit 1;", good: "columns: id, email, confirmed_at", bad: "(code reading confirmedAt)" }, right: "One style end to end, or map once.", wrong: "Mixed.", words: "Beacon keeps database names all the way.", plain: "snake_case names.", explain: [["select id, email, confirmed_at, created_at from subscribers", "These exact names reach the page."]] }, at("apps/api/src/app.ts", "select id, email, confirmed_at, created_at from subscribers", 1)),
    card("ajo", { key: 0, know: "Ajo keeps snake_case in rows (`contribution_minor`).", problem: "Same.", story: "Same.", tool: { what: "See (lab).", where: LAB_A, type: "select contribution_minor from circles limit 1;", good: "contribution_minor", bad: "(contributionMinor undefined)" }, right: "Consistent.", wrong: "Mixed.", words: "Ajo keeps database names." }),
    card("kyrier", { key: 0, know: "Kyrier's schema maps snake_case columns to camelCase fields once, in the schema.", problem: "Same.", story: "Same.", tool: { what: "See a mapping.", where: K_DIR, type: "grep -n \"_at\\\")\" src/db/schema.ts | head -3", good: "createdAt: timestamp(\"created_at\" …", bad: "(mapping in many places)" }, right: "Map once.", wrong: "Everywhere.", words: "Kyrier maps names once, in its schema." }),
  ],
  "8.5": [
    card("beacon", { know: "Two tables with a `name` column: without `m.name monitor_name`, one would silently overwrite the other in the row object.", problem: "Joined rows lose same-named columns.", story: "Incidents join monitors.", tool: { what: "See the overwrite (lab).", where: LAB_P, type: "select c.name, p.name from orders o join customers c on c.id = o.customer_id join order_items i on i.order_id = o.id join products p on p.id = i.product_id limit 1;", good: "two columns both called name: in code, one would win", bad: "(no alias)" }, right: "Alias same-named columns.", wrong: "Leave them.", words: "Beacon renames joined columns that clash.", plain: "Aliased columns.", explain: [["`select i.*, m.name monitor_name, m.url monitor_url, p.name ", "m.name becomes monitor_name."]] }, at("apps/api/src/app.ts", "`select i.*, m.name monitor_name, m.url monitor_url, p.name ", 1)),
    card("ajo", { key: 0, know: "Ajo aliases joined names (`c.name as circle_name`).", problem: "Same.", story: "Same.", tool: { what: "Find aliases.", where: A_API, type: "grep -rn \" as [a-z_]*name\" src | head -3", good: "… c.name as circle_name …", bad: "(joins with clashing names)" }, right: "Alias.", wrong: "Clash.", words: "Ajo aliases clashing names." }),
    card("kyrier", { key: 0, know: "Kyrier's ORM selects named fields, avoiding clashes.", problem: "Same.", story: "Same.", tool: { what: "Find joins.", where: K_DIR, type: "grep -rn \"innerJoin\\|leftJoin\" src | head -3", good: "(explicit select objects)", bad: "(select * on joins)" }, right: "Named fields.", wrong: "*.", words: "Kyrier names the fields it joins." }),
  ],
  "8.6": [
    card("beacon", { know: "Rows have no order unless you ask: without `order by`, the board could change order between refreshes.", problem: "Lists that jump around.", story: "Monitors by creation time.", tool: { what: "See order by (lab).", where: LAB_P, type: "select name from customers order by joined_on;", good: "the same order every time", bad: "(no order by: any order)" }, right: "Always `order by` for lists.", wrong: "Rely on luck.", words: "Beacon orders every list.", plain: "A stable order.", explain: [["order by m.created_at", "The board keeps its order."]] }, at("apps/api/src/app.ts", "order by m.created_at", 1)),
    card("ajo", { key: 0, know: "Ajo orders members by payout position.", problem: "Same.", story: "Same.", tool: { what: "See (lab).", where: LAB_A, type: "select user_id, payout_position from memberships order by payout_position;", good: "1, 2, 3…", bad: "(random order)" }, right: "Ordered.", wrong: "Unordered.", words: "Ajo orders its lists." }),
    card("kyrier", { key: 0, know: "Kyrier orders lists (sessions by time).", problem: "Same.", story: "Same.", tool: { what: "Find orderBy.", where: K_DIR, type: "grep -rn \"orderBy\" src | head -3", good: ".orderBy(…)", bad: "(lists without order)" }, right: "Ordered.", wrong: "Unordered.", words: "Kyrier orders its lists." }),
  ],
  "8.7": [
    card("beacon", { know: "`pg` returns `bigint` columns as strings (a JavaScript number can't hold every bigint). A delivery's id may arrive as `\"42\"`, so the code accepts both.", problem: "`\"42\" === 42` is false.", story: "The Acknowledge token accepts either.", tool: { what: "See bigint's size limit.", where: "Git Bash, anywhere", type: "node -e \"console.log(Number.MAX_SAFE_INTEGER, 9007199254740993)\"", good: "9007199254740991 9007199254740992   ← the last digit changed", bad: "(bigints as numbers)" }, right: "Expect strings for bigint.", wrong: "Assume numbers.", words: "Beacon expects bigints as text.", plain: "Accept both.", explain: [["export const ackToken = (sealer: Sealer, deliveryId: number ", "number | string: the id may come either way."]] }, at("apps/api/src/alerts.ts", "export const ackToken = (sealer: Sealer, deliveryId: number ", 1)),
    card("ajo", { know: "Ajo's kobo amounts are `bigint`: `pg` returns them as text unless converted.", problem: "Adding `\"500000\" + 1` gives `\"5000001\"`.", story: "Amounts are converted with care before arithmetic.", tool: { what: "See it (lab).", where: LAB_A, type: "select pg_typeof(contribution_minor) from circles limit 1;", good: "bigint", bad: "(arithmetic on text)" }, right: "Convert bigints deliberately.", wrong: "Add text.", words: "Ajo's money arrives as text from pg." }),
    card("kyrier", { key: 0, key2: 0, know: "Kyrier's ids are UUID strings; no bigint arithmetic.", problem: "Same.", story: "Same.", tool: { what: "See types (lab).", where: LAB_K, type: "select data_type, count(*) from information_schema.columns where table_schema='kyrier' group by 1;", good: "uuid, text, timestamptz, …", bad: "(bigint ids used as numbers)" }, right: "Strings for ids.", wrong: "Numbers.", words: "Kyrier's ids are strings." }),
  ],
  "8.8": [
    card("beacon", { know: "`count(*)` is a bigint, so it would arrive as the string `\"12\"`; `::int` makes it a number, so the page can add and compare it.", problem: "`\"12\" > \"9\"` is false (text comparison).", story: "Every count in Beacon is cast.", tool: { what: "See the type (lab).", where: LAB_P, type: "select pg_typeof(count(*)), pg_typeof(count(*)::int) from orders;", good: "bigint | integer", bad: "(comparing text counts)" }, right: "`::int`.", wrong: "Raw count.", words: "Beacon's counts are numbers.", plain: "A count as a number.", explain: [["(select count(*)::int from check_results where monitor_id=$1", "::int: a JavaScript number."]] }, at("apps/api/src/app.ts", "(select count(*)::int from check_results where monitor_id=$1", 1)),
    card("ajo", { key: 0, know: "Ajo casts counts the same way.", problem: "Same.", story: "Same.", tool: { what: "Find casts.", where: A_API, type: "grep -rn \"count(\\*)::int\" src | head -3", good: "count(*)::int", bad: "count(*) used as a number" }, right: "Cast.", wrong: "Raw.", words: "Ajo's counts are numbers." }),
    card("kyrier", { key: 0, know: "Kyrier's ORM count helpers return numbers.", problem: "Same.", story: "Same.", tool: { what: "Find counts.", where: K_DIR, type: "grep -rn \"count(\" src/modules | head -3", good: "(numeric counts)", bad: "(text counts)" }, right: "Numbers.", wrong: "Text.", words: "Kyrier's counts are numbers." }),
  ],
  "8.9": [
    card("beacon", { know: "Beacon uses `timestamptz` everywhere, which `pg` returns as a real instant (a Date). A `timestamp` without time zone would be read as the server's local time and drift by hours.", problem: "Times off by hours between machines.", story: "World 7, 7.16.", tool: { what: "Count zoneless columns (lab).", where: LAB_B, type: "select count(*) from information_schema.columns where table_schema='beacon' and data_type='timestamp without time zone';", good: "0", bad: "more" }, right: "timestamptz.", wrong: "timestamp.", words: "Beacon's times are instants.", plain: "With zone.", explain: [["timestamptz", "Read back as a Date at the right instant."]] }, at("apps/api/migrations/008_watch.sql", "timestamptz", 1)),
    card("ajo", { key: 0, know: "Ajo: `timestamptz` too.", problem: "Same.", story: "Same.", tool: { what: "Same (lab).", where: LAB_A, type: "select count(*) from information_schema.columns where table_schema='ajo' and data_type='timestamp without time zone';", good: "0", bad: "more" }, right: "timestamptz.", wrong: "timestamp.", words: "Ajo's times are instants." }),
    card("kyrier", { key: 0, know: "Kyrier: timestamps with zone.", problem: "Same.", story: "Same.", tool: { what: "Same (lab).", where: LAB_K, type: "select count(*) from information_schema.columns where table_schema='kyrier' and data_type='timestamp without time zone';", good: "0", bad: "more" }, right: "With zone.", wrong: "Without.", words: "Kyrier's times are instants." }),
  ],
  "8.10": [
    card("beacon", { know: "The board asks for the columns it shows, not `select *`: the sealed steps and other large or secret columns never leave the database for that screen.", problem: "`select *` sends secrets and big columns everywhere.", story: "Detail screens ask for more, admins only for steps.", tool: { what: "See the difference (lab).", where: LAB_B, type: "select id, name, url, state from monitors limit 2;", good: "just the shown columns", bad: "(select * on a list screen)" }, right: "Name your columns.", wrong: "`select *` everywhere.", words: "Beacon's list screens fetch only what they show.", plain: "Only shown columns.", explain: [["`select m.id, m.name, m.url, m.method, m.state, m.paused, m.", "No sealed steps here."]] }, at("apps/api/src/app.ts", "`select m.id, m.name, m.url, m.method, m.state, m.paused, m.", 1)),
    card("ajo", { key: 0, know: "Ajo's list queries name their columns.", problem: "Same.", story: "Same.", tool: { what: "Count select *.", where: A_API, type: "grep -rn \"select \\*\" src | wc -l", good: "few, never for lists with secrets", bad: "many" }, right: "Named.", wrong: "*.", words: "Ajo names its columns." }),
    card("kyrier", { key: 0, know: "Kyrier's user queries never select the password hash for responses.", problem: "Same.", story: "Same.", tool: { what: "Find selects with the hash.", where: K_DIR, type: "grep -rn \"passwordHash\" src/modules/auth/repositories | head", good: "(only where checking a password)", bad: "(in profile reads)" }, right: "Only when needed.", wrong: "Always.", words: "Kyrier fetches the password hash only to check it." }),
  ],
  "8.11": [
    card("beacon", { know: "A row is mapped to what the API answers: the sealed column is removed, the steps are added only for admins.", problem: "Rows sent as they are leak columns.", story: "`shown` is the one mapping.", tool: { what: "Read it.", where: B_API, type: "grep -n -A6 \"const shown =\" src/app.ts", good: "… delete copy.steps_sealed … (steps for admins only)", bad: "c.json(row)" }, right: "Map rows to answers.", wrong: "Send rows.", words: "Beacon maps every row before sending it.", plain: "Row → answer.", explain: [["const shown = (m: Record<string, unknown>) => {", "Removes what the browser mustn't see."]] }, at("apps/api/src/app.ts", "const shown = (m: Record<string, unknown>) => {", 3)),
    card("ajo", { key: 0, know: "Ajo's response schemas shape every answer.", problem: "Same.", story: "Same.", tool: { what: "See declared responses.", where: "Git Bash, anywhere", type: "curl -s https://ajo.josephokafor.workers.dev/openapi.json | head -c 300", good: "{\"openapi\":…}", bad: "(undeclared fields)" }, right: "Shaped.", wrong: "Raw.", words: "Ajo shapes its answers." }),
    card("kyrier", { know: "Kyrier's Drizzle schema maps rows to typed objects.", problem: "Same.", story: "Responses are built from those objects.", tool: { what: "See the schema's exports.", where: K_DIR, type: "grep -n \"^export\" src/db/schema.ts | head", good: "export const users = pgTable(…) …", bad: "(untyped rows)" }, right: "Typed mapping.", wrong: "Raw rows.", words: "Kyrier maps rows to typed objects.", plain: "Typed tables.", explain: [["export", "Each table is described once, with its types."]] }, at("kyrier-auth-service/src/db/schema.ts", "export", 1)),
  ],
  "8.12": [
    card("beacon", { know: "No row is a normal answer, not an error in the database: Beacon turns it into a 404 with its own words.", problem: "Treating “not found” as a crash.", story: "`AppError(\"NOT_FOUND\")`.", tool: { what: "Ask for a missing monitor.", where: "The World Book: Tools → Make a request → Beacon", type: "GET /v1/orgs/preview/monitors/00000000-0000-0000-0000-000000000000", good: "404 NOT_FOUND", bad: "500" }, right: "404.", wrong: "500.", words: "Beacon answers 404 for missing rows.", plain: "Missing: 404.", explain: [["if (!m) throw new AppError(\"NOT_FOUND\");", "A normal answer."]] }, at("apps/api/src/app.ts", "if (!m) throw new AppError(\"NOT_FOUND\");", 1)),
    card("ajo", { key: 0, know: "Ajo answers `NOT_FOUND` for missing records.", problem: "Same.", story: "Same.", tool: { what: "Ask for a missing circle.", where: "Git Bash, anywhere", type: "curl -s https://ajo.josephokafor.workers.dev/api/v1/circles/00000000-0000-0000-0000-000000000000", good: "{\"error\":{…}}   (401 or 404)", bad: "500" }, right: "404.", wrong: "500.", words: "Ajo answers 404 for missing records." }),
    card("kyrier", { key: 0, know: "Kyrier throws typed not-found errors (e.g. `SESSION_NOT_FOUND`).", problem: "Same.", story: "Same.", tool: { what: "See the documented error.", where: K_DIR, type: "grep -n \"SESSION_NOT_FOUND\" src/docs/openapi.ts | head -1", good: "notFound: err(\"SESSION_NOT_FOUND\", \"Sign in to continue.\"),", bad: "(500s)" }, right: "Typed not-found.", wrong: "500.", words: "Kyrier answers missing things clearly." }),
  ],
  "8.13": [
    card("beacon", { key: 0, know: "Not yet: Beacon doesn't log how many rows a query returned or how long it took.", problem: "A slow screen is hard to trace to its query.", story: "Expect a wrapper around `query` in `createPool`; until then, Supabase's Query Performance page shows it (World 7, 7.26).", tool: { what: "Use Supabase's page.", where: "supabase.com → your project → Database → Query Performance", type: "(sort by total time)", good: "the slowest queries, with calls and times", bad: "(nothing: pg_stat_statements off)" }, right: "Log size and time.", wrong: "Guess.", words: "Beacon's query timing lives in Supabase for now." }),
    card("ajo", { key: 0, know: "Ajo counts request durations; per-query logging isn't set up.", problem: "Same.", story: "Same.", tool: { what: "See request metrics.", where: "Git Bash, anywhere", type: "curl -s https://ajo.josephokafor.workers.dev/metrics | head", good: "counts and durations", bad: "(none)" }, right: "Measure.", wrong: "Guess.", words: "Ajo measures requests, not yet queries." }),
    card("kyrier", { key: 0, know: "Kyrier's 5-second statement timeout catches the worst queries; per-query logging isn't set up.", problem: "Same.", story: "Same.", tool: { what: "Read the timeout.", where: K_DIR, type: "grep -n \"STATEMENT_TIMEOUT_MS\" src/db/client.ts", good: "const STATEMENT_TIMEOUT_MS = 5_000;", bad: "(none)" }, right: "Limit and measure.", wrong: "Neither.", words: "Kyrier limits slow queries." }),
  ],
};
for (const items of Object.values(FULL)) for (const x of items) if (x.card) { delete x.card.key; delete x.card.key2; }
export default FULL;
