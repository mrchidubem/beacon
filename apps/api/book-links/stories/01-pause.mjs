// A universal story: pressing a button that changes something, in any app, any runtime, any language.
// Worked example: pausing a monitor in Beacon. Each step: Anywhere (true for every app), Here (Beacon), the real code,
// and the same step on other platforms (written examples, labelled as such).
const B = (file, find, lines) => ({ project: "beacon", file, find, lines });
const A = (file, find, lines, says) => ({ project: "ajo", file: `apps/api/${file}`, find, lines, says });
const K = (file, find, lines, says) => ({ project: "kyrier", file: `kyrier-auth-service/${file}`, find, lines, says });
export default {
  id: "pause",
  kind: "story",
  title: "You press a button that changes something",
  who: "It happens in every app: Save, Like, Cancel order, Archive, Pause. The same eight steps run whatever the language or the platform. **Worked example:** Ada, an admin of Kola Foods, pauses a monitor in Beacon before upgrading a server.",
  steps: [
    {
      does: "You press the button.", screen: "",
      anywhere: "A click is an event (World 18). The page's code sends one request and changes the screen only when the answer comes back (10.11). While it waits, the button is disabled, so a double click can't send the change twice.",
      says: "Ada presses **Pause** on the monitor's page.",
      worlds: [18, 10, 9], checks: ["18.9", "10.11", "9.3"],
      code: [B("apps/web/src/s-monitors.jsx", "const pause = useAction(async (paused) => {", 5)],
      elsewhere: [
        { platform: "Plain JavaScript", code: `button.addEventListener("click", async () => {\n  button.disabled = true;\n  const r = await fetch(\`/api/items/\${id}\`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ paused: true }) });\n  button.disabled = false;\n  if (r.ok) label.textContent = "Paused";\n});` },
        { platform: "Swift (iOS)", code: `Button("Pause") {\n  Task {\n    busy = true; defer { busy = false }\n    var req = URLRequest(url: api.appendingPathComponent("items/\\(id)"))\n    req.httpMethod = "PATCH"\n    req.httpBody = try JSONEncoder().encode(["paused": true])\n    let (_, res) = try await URLSession.shared.data(for: req)\n    if (res as? HTTPURLResponse)?.statusCode == 200 { paused = true }\n  }\n}.disabled(busy)` },
        { platform: "Kotlin (Android)", code: `pauseButton.setOnClickListener {\n  pauseButton.isEnabled = false\n  lifecycleScope.launch {\n    val ok = api.patchItem(id, mapOf("paused" to true)).isSuccessful // Retrofit\n    pauseButton.isEnabled = true\n    if (ok) status.text = "Paused"\n  }\n}` },
      ],
    },
    {
      does: "The request leaves, carrying proof of who you are.",
      anywhere: "A web page sends its session cookie automatically (10.5). Because another site's form could also make the browser send that cookie, a change must carry a second proof that only your own page can add: a header or a token (13.16, CSRF). Mobile apps usually send a bearer token instead of a cookie.",
      says: "Beacon's pages add the header `x-beacon: 1`; the server refuses a change made with a cookie but without it.",
      worlds: [10, 11, 13], checks: ["10.6", "10.15", "11.5", "13.16"],
      code: [B("apps/web/src/lib.js", "async function call(method, path, body) {", 9)],
      elsewhere: [
        { platform: "Django", says: "Django's CSRF middleware wants the token from the `csrftoken` cookie echoed in a header.", code: `fetch(url, { method: "PATCH", headers: { "X-CSRFToken": getCookie("csrftoken") }, body })` },
        { platform: "Laravel", says: "Laravel puts the token in a meta tag; the page sends it back.", code: `<meta name="csrf-token" content="{{ csrf_token() }}">\n// then: headers: { "X-CSRF-TOKEN": document.querySelector('meta[name="csrf-token"]').content }` },
        { platform: "Ruby on Rails", code: `<%= csrf_meta_tags %>\n// then: headers: { "X-CSRF-Token": document.querySelector('meta[name="csrf-token"]').content }` },
        { platform: "Mobile app", says: "No cookie, so no CSRF: the app sends its own token, which another site can't.", code: `Authorization: Bearer <access token from sign-in>` },
      ],
    },
    {
      does: "The server's front door receives it.",
      anywhere: "Every backend has one entry point that receives requests: a server listening on a port (World 20, 21), or a platform that calls your function for each request (World 12). Everything after this is the same idea on every platform.",
      says: "Beacon runs on Cloudflare Workers: no server to start; Cloudflare calls `fetch(request, env, ctx)`. Each request gets its own database pool, closed after the answer with `ctx.waitUntil` (12.9).",
      worlds: [12, 20, 7], checks: ["12.3", "12.7", "12.9", "7.27"],
      code: [B("apps/api/src/worker.ts", "function withPool<T>(env: Env, ctx: Ctx", 10), A("src/worker.ts", "export default", 3, "Ajo has the same Cloudflare door.")],
      elsewhere: [
        { platform: "Node (Express)", code: `const app = express();\napp.use(express.json());\napp.listen(3000); // a process that keeps running (World 20)` },
        { platform: "Python (FastAPI)", code: `app = FastAPI()\n# run with: uvicorn main:app --port 8000` },
        { platform: "Go", code: `mux := http.NewServeMux()\nlog.Fatal(http.ListenAndServe(":8080", mux))` },
        { platform: "AWS Lambda", says: "Like Workers: no server; AWS calls your handler per request.", code: `export const handler = async (event) => ({ statusCode: 200, body: "ok" });` },
        { platform: "PHP (Laravel)", says: "PHP-FPM starts your app fresh for each request; `public/index.php` is the door.", code: `// routes/api.php\nRoute::patch('/items/{id}', [ItemController::class, 'update']);` },
      ],
    },
    {
      does: "The server finds out who is calling.",
      anywhere: "A middleware runs before every route (World 13). It turns the cookie or token into a person, or into nobody. A database should hold only a hash of a session token, never the token itself (7.19).",
      says: "Beacon hashes the session cookie and looks the hash up; a change without `x-beacon` stops here with 403.",
      worlds: [13, 7], checks: ["13.7", "13.11", "13.14", "7.19"],
      code: [B("apps/api/src/app.ts", 'app.use("*", async (c, next) => {', 20), K("src/middleware/service-token.guard.ts", "?.[1] ?? \"\"", 1, "Kyrier reads a bearer token the same way, for calls between its services.")],
      elsewhere: [
        { platform: "Node (Express)", code: `app.use(async (req, res, next) => {\n  const s = req.cookies.session && await sessions.findByHash(sha256(req.cookies.session));\n  req.user = s?.user ?? null;\n  next();\n});` },
        { platform: "Python (FastAPI)", code: `async def current_user(session: str | None = Cookie(None)):\n    s = await sessions.find_by_hash(sha256(session)) if session else None\n    if not s: raise HTTPException(401)\n    return s.user` },
        { platform: "Go", code: `func auth(next http.Handler) http.Handler {\n  return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {\n    c, err := r.Cookie("session")\n    if err != nil { http.Error(w, "sign in", 401); return }\n    ctx := context.WithValue(r.Context(), userKey, lookup(c.Value))\n    next.ServeHTTP(w, r.WithContext(ctx))\n  })\n}` },
      ],
    },
    {
      does: "It checks you may change this thing.",
      anywhere: "Being signed in isn't enough: the thing must belong to you (or your team), and your role must allow the change. Answer 404 to strangers, so the API doesn't even confirm the thing exists (7.18, 13.14).",
      says: "Beacon's `access()` checks Ada is an admin of the organisation in the address.",
      worlds: [13, 7], checks: ["7.18", "13.14"],
      code: [B("apps/api/src/app.ts", "async function access(c: Context<Env>, min: Role, scope?: string) {", 12)],
      elsewhere: [
        { platform: "Django", code: `item = get_object_or_404(Item, id=item_id, team__members=request.user)` },
        { platform: "Ruby on Rails", code: `item = current_team.items.find(params[:id]) # raises 404 for anyone else's id` },
        { platform: "Laravel", code: `$item = $request->user()->team->items()->findOrFail($id);\n$this->authorize('update', $item); // a Policy` },
      ],
    },
    {
      does: "It checks what you sent, and keeps only what you sent.",
      anywhere: "Types in your code vanish at runtime; what arrives is just text (1.2). Validate every body at the door (13.12). For a partial change (PATCH), change only the fields actually sent: defaults are for what is missing, and in a partial change almost everything is missing (3.5).",
      says: "**A real bug lived here.** Zod 4 fills in defaults even on a partial schema, so `{\"paused\": true}` came out of validation carrying regions, method and more, all reset, and the update wrote them all. The fix keeps only the keys the request really sent.",
      worlds: [1, 3, 13], checks: ["1.15", "3.5", "13.12"],
      code: [B("apps/api/src/app.ts", 'app.patch("/v1/orgs/:org/monitors/:id", async (c) => {', 11)],
      elsewhere: [
        { platform: "Python (Pydantic)", says: "The same trap and the same fix: `exclude_unset=True` drops every field the request didn't send.", code: `changes = body.model_dump(exclude_unset=True)\nfor k, v in changes.items(): setattr(item, k, v)` },
        { platform: "Laravel", code: `$data = $request->validate(['paused' => 'sometimes|boolean', 'name' => 'sometimes|string|max:120']);\n$item->update($data); // only the validated keys that were sent` },
        { platform: "Go", says: "Pointers tell \"not sent\" (nil) from \"sent as false\".", code: `var in struct{ Paused *bool \`json:"paused"\` }\njson.NewDecoder(r.Body).Decode(&in)\nif in.Paused != nil { item.Paused = *in.Paused }` },
      ],
    },
    {
      does: "One database statement makes the change.",
      anywhere: "Values travel as parameters, never glued into the SQL text (7.17). The statement itself is scoped to the owner (7.18). Ask for the changed row back in the same statement instead of reading it again (8.3).",
      says: "Beacon: `update monitors set … where id=$1 and org_id=$2 returning *`.",
      worlds: [7, 8], checks: ["7.17", "7.18", "8.3", "8.12"],
      code: [B("apps/api/src/app.ts", "const m = (await db.query(`update monitors set ${sets} where id=$1 and org_id=$2 returning *`", 2)],
      elsewhere: [
        { platform: "Python (psycopg)", code: `cur.execute("update items set paused = %s where id = %s and team_id = %s returning *", (True, item_id, team_id))` },
        { platform: "Go (pgx)", code: `row := db.QueryRow(ctx, "update items set paused = $1 where id = $2 and team_id = $3 returning id, paused", true, id, teamID)` },
        { platform: "PHP (PDO)", code: `$st = $pdo->prepare('update items set paused = ? where id = ? and team_id = ?');\n$st->execute([true, $id, $teamId]);` },
        { platform: "MongoDB", says: "No SQL, same rules: the owner is in the filter, and the changed document comes back.", code: `db.items.findOneAndUpdate({ _id: id, teamId }, { $set: { paused: true } }, { returnDocument: "after" })` },
      ],
    },
    {
      does: "The answer goes back, and the screen updates.",
      anywhere: "One response per request, with a status that tells the truth (11.12) and a Content-Type that matches the body (11.14). The page changes only now, when the answer says it worked (10.11).",
      says: "Ada sees “Paused. No checks until you resume it.”",
      worlds: [13, 11, 10], checks: ["13.13", "11.14", "11.12", "10.11"],
      elsewhere: [
        { platform: "Node (Express)", code: `res.status(200).json({ item });` },
        { platform: "Python (FastAPI)", code: `return {"item": item}  # FastAPI sends 200 and application/json` },
        { platform: "Go", code: `w.Header().Set("Content-Type", "application/json")\njson.NewEncoder(w).Encode(map[string]any{"item": item})` },
      ],
    },
    {
      does: "Whatever reads that value later sees the change.",
      anywhere: "Background workers read the new state on their next round. When several workers share a table, `for update skip locked` gives each row to exactly one of them (7.10, 15.16): a queue made from Postgres.",
      says: "The checkers in Paris and Atlanta ask for due checks every 30 seconds; the claim skips paused monitors, so nothing pages anyone during the upgrade.",
      worlds: [7, 15], checks: ["7.10", "15.16"],
      code: [B("apps/api/src/engine.ts", "export async function claimDue(db: Db, region: string, limit = 25) {", 13)],
      elsewhere: [
        { platform: "Any Postgres", code: `select id from jobs where not paused and due_at <= now()\norder by due_at limit 10\nfor update skip locked;` },
        { platform: "Redis (BullMQ)", says: "With a job queue instead, pausing means removing the repeatable job.", code: `await queue.removeRepeatableByKey(job.repeatJobKey);` },
      ],
    },
  ],
};
