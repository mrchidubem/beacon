// World 8, the Query Result, in real projects.
const B = (file, find, lines, says) => ({ project: "beacon", file: `apps/api/${file}`, find, lines, says });
const K = (file, find, lines, says) => ({ project: "kyrier", file: `kyrier-auth-service/src/${file}`, find, lines, says });
const say = (project, says) => ({ project, says });

export default {
  part: "w8",
  intro: [say("anywhere", "What comes back from the database is plain data in your process's memory: an array of rows, each an object with the columns you asked for, in types the driver chose. Beacon uses `pg` directly, so you see the raw result; Kyrier uses Drizzle, which shapes rows for you.")],
  checks: {
    "8.1": [B("src/app.ts", "const rows = (await db.query(", 1, "Once a query returns, its rows live in Beacon's memory: changing them changes nothing in the database until another query writes.")],
    "8.2": [B("src/app.ts", 'const m = (await db.query("select * from monitors where id=$1 and org_id=$2", [uuid(c.req.param("id")), org.id])).rows[0];', 2, "`rows` is always an array, even for one row or none: `rows[0]` is the row or `undefined`, so Beacon checks before using it.")],
    "8.3": [B("src/app.ts", "const m = (await db.query(`update monitors set ${sets} where id=$1 and org_id=$2 returning *`", 1, "An `update` returns no rows unless you ask: `returning *` gives back the changed row in the same query."), B("src/app.ts", 'const r = await db.query("delete from subscribers where id=$1 and org_id=$2"', 2, "For a delete Beacon only needs `rowCount`: 0 means nothing matched, so it answers 404.")],
    "8.4": [B("src/app.ts", 'select id, email, confirmed_at, created_at from subscribers', 1, "Column names come back exactly as the database names them: `confirmed_at`, not `confirmedAt`. Beacon keeps snake_case from database to browser, so nothing needs renaming.")],
    "8.5": [B("src/app.ts", "`select i.*, m.name monitor_name, m.url monitor_url, p.name policy_name", 1, "Two tables with a `name` column: without `m.name monitor_name`, one would silently overwrite the other in the row object.")],
    "8.6": [B("src/app.ts", "order by m.created_at", 1, "Rows have no order unless you ask: without `order by`, the board could change order between refreshes.")],
    "8.7": [B("src/alerts.ts", "export const ackToken = (sealer: Sealer, deliveryId: number | string) =>", 1, "`pg` returns `bigint` columns as strings (a JavaScript number can't hold every bigint). A delivery's id may arrive as `\"42\"`, so the code accepts both.")],
    "8.8": [B("src/app.ts", "(select count(*)::int from check_results where monitor_id=$1 and checked_at >= date_trunc('day', now())) checks_today,", 1, "`count(*)` is a bigint, so it would arrive as the string `\"12\"`; `::int` makes it a number, so the page can add and compare it.")],
    "8.9": [B("migrations/008_watch.sql", "timestamptz", 1, "Beacon uses `timestamptz` everywhere, which `pg` returns as a real instant (a Date). A `timestamp` without time zone would be read as the server's local time and drift by hours.")],
    "8.10": [B("src/app.ts", "`select m.id, m.name, m.url, m.method, m.state, m.paused, m.interval_seconds", 1, "The board asks for the columns it shows, not `select *`: the sealed steps and other large or secret columns never leave the database for that screen.")],
    "8.11": [B("src/app.ts", "const shown = (m: Record<string, unknown>) => {", 4, "A row is mapped to what the API answers: the sealed column is removed, the steps are added only for admins."), K("db/schema.ts", "export", 1, "Kyrier's Drizzle schema maps rows to typed objects.")],
    "8.12": [B("src/app.ts", 'if (!m) throw new AppError("NOT_FOUND");', 1, "No row is a normal answer, not an error in the database: Beacon turns it into a 404 with its own words.")],
    "8.13": [say("beacon", "Not yet: Beacon doesn't log how many rows a query returned or how long it took. Expect it in `createPool` (a wrapper around `query`) when Beacon needs to find a slow screen; until then, Supabase's Query Performance page shows it (World 7, 7.26).")],
  },
};
