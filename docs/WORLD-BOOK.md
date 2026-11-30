# The World Book in Beacon

The Chidubem World Book, inside Beacon, for platform admins only. Every check in the book's own words, and under each
of its 7 steps, what really happens in Beacon, Ajo and Kyrier.

## Reading it

1. Sign in at https://beacon-core.josephbeacon.workers.dev, then **Learn → World Book** in the sidebar.
2. **The road** at the top numbers the worlds 1 to 26 in the book's own order (22, 20, 5, 2, …, 1). The lit station
   is where you are. The book's home page can switch to "World 1 to 22" order instead.
3. **A check** is the book's text, untouched. Under each of its 7 steps (What you know, The problem, The story, The
   tool, Right, Wrong, In your words), rows headed *In Beacon*, *In Ajo* and *In Kyrier* show the same step in each project.
4. **The 8 stages** of each world (Machine … Seen and ended) each have a box with the three projects.
5. **Buttons under the rows:**
   - **Open the code:** the real file, the lines around it, and a plain-English note for each line.
   - **Open the command:** what to type, and where (which window, which folder).
   - **Run this request:** sends a request to Beacon from inside the page.
6. **Getting around:**
   - **Search** (`/`, the box on the right, or **Search** on a phone) searches every world at once, including the
     Beacon, Ajo and Kyrier rows. Places are listed by world, this one first, each with tags saying where the words
     are (Book, Beacon, Ajo, Kyrier). Click one to go straight there with the words lit; the eye opens it in the
     preview window instead. ↑ ↓ (or Enter) walk through the lit words on the page. The search stays open, with the
     same words, when you move to another world.
   - `j` / `k` move between checks.
   - Links to other worlds open in a preview window, so you stay where you are; **Back** returns you to where you were.
7. **Try it** (bottom right) runs JavaScript in a sandbox that can't reach anything.

## Tools (bottom right, on every book page)

One window over the page, with a **Universal / Beacon / Ajo / Kyrier** switch at the top.

- **The database:** a real PostgreSQL running in your browser, called the practice lab.
  - It has four sets of tables: Practice (a simple shop), plus Beacon's, Ajo's and Kyrier's, built from their real
    migration files and filled with practice rows that follow each table's rules.
  - Click a table to see its rows. Double-click a cell to change it. Use the SQL box to run any query (Ctrl+Enter).
  - It's saved in your browser only and touches no real product. **Reset** starts it fresh.
  - Under the Beacon switch, Beacon's real tables are shown too, read-only.
- **The queues:** a practice queue. Add jobs, run the worker, and switch on failures to watch retries wait longer each
  time. Each project's real queues are described underneath.
- **Redis:** a practice Redis that understands SET (with EX and NX), GET, DEL, INCR, EXPIRE, TTL, EXISTS, KEYS, SCAN and
  FLUSHALL. Keys with an expiry count down live. Each project starts with keys shaped like its real ones.
- **The other tools:** caching, making a request, the regional checkers, the settings, the live log and your browser's
  storage, each for the project you pick.

## Where it lives (for changing it)

| What | Where |
| --- | --- |
| The book's text (never edited here) | `Downloads\Fransiunisoft\Chidubem Design Kit\world-book-content` |
| Short per-project notes per check | `apps/api/book-links/wN.mjs` |
| The full 7-step cards and stage boxes | `apps/api/book-links/full/wN.mjs` (World 12 also uses `full/w12-more.mjs`) |
| Stories | `apps/api/book-links/stories/` |
| Builder | `apps/api/scripts/book.mjs` writes `apps/web/public/book-data/` (git-ignored: the book is private) |
| Screens | `apps/web/src/s-book.jsx` (the book), `s-tools.jsx` (the Tools window), `lab.jsx` + `lab.html` (practice database) |
| Served | `GET /v1/book/:file`, platform admins only |

**Code anchors.** A card points at code by file, a line it contains, and a line count. The builder fails if a line
can't be found, so a code change that moves a line shows up at the next build.

## Keeping it true (the standing rule)

When code changes in Beacon, Ajo or Kyrier, update the matching card whenever it states something that changed. That
includes a setting, a limit, a file name, or a "not yet" that is now done.

1. **Find the cards:** search `apps/api/book-links/` for the file or the fact.
2. **Kyrier facts come from GitHub's latest `dev`**, never from a local study copy. Download it read-only and build
   against it:

   ```bash
   gh api repos/yuniqsolutions/kyrier-backend/tarball/dev > kyrier-dev.tgz
   mkdir kyrier-dev && tar -xzf kyrier-dev.tgz -C kyrier-dev --strip-components=1
   cd apps/api && KYRIER_DIR=<path to kyrier-dev> node scripts/book.mjs
   ```

3. **The build must print `OK: 448 of 448 checks explained`**, with every anchor found.
4. **Check in the browser** that every check still shows Beacon, Ajo and Kyrier under all 7 steps.
5. **Deploy once**, to account 8bf27179 (josephbeacon), from `apps/api`:

   ```bash
   XDG_CONFIG_HOME="$HOME/.cf-beacon" npx wrangler deploy
   ```

## Known gaps the cards point out (8 Nov 2026)

- **Kyrier `dev`:**
  - its ZeptoMail, Resend and OAuth calls have no time limit;
  - an unknown path answers plain text, not its error format;
  - it has no `.gitattributes`.
- **Ajo:**
  - no git remote;
  - its rate counter is INCR then EXPIRE, two steps;
  - its adapters keep keys in TypeScript-private fields.
- **Beacon:**
  - not in git yet;
  - no error tracker;
  - the book builder deletes the old files before writing the new ones.
