// The shared basics: the database, errors every route can raise, and the crypto Beacon relies on.
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

pg.types.setTypeParser(20, (v) => Number(v)); // bigint ids and counts fit in a Number here

export type Db = pg.Pool;
/** Anything that runs a query: the pool, or a transaction's client. */
export type Q = Pick<pg.PoolClient, "query">;
export const createPool = (url: string, max = 10): Db => {
  // every query gives up after 15 s and every new connection after 10 s, so one stuck query can't hold a request
  // forever (World 7, check 7.23). Measured on the client, so it works the same through Hyperdrive and on Node.
  const pool = new pg.Pool({ connectionString: url, max, query_timeout: 15_000, connectionTimeoutMillis: 10_000 });
  // an idle connection the database drops emits "error" on the pool; with nobody listening, Node would crash
  // the whole process (World 18, check 18.14). The pool replaces the connection; the next query just works.
  pool.on("error", (e) => console.error("database connection dropped:", e.message));
  return pool;
};

export async function tx<T>(db: Db, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Applies each migration not yet applied, in order, each in one transaction. */
export async function migrate(db: Db, dir: string) {
  await db.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await db.query("select name from schema_migrations")).rows.map((r) => r.name as string));
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    const sql = readFileSync(join(dir, file), "utf8");
    await tx(db, async (c) => {
      await c.query(sql);
      await c.query("insert into schema_migrations(name) values ($1)", [file]);
    });
  }
}

/** Serialises work per organisation inside a transaction: numbering incidents, appending to the sealed log. */
export const lockOrg = (q: Q, orgId: string) => q.query("select pg_advisory_xact_lock(hashtext($1))", [orgId]);

/* ---------- errors ---------- */

const TABLE = {
  VALIDATION: [422, "Check what you entered"],
  UNAUTHENTICATED: [401, "Please sign in"],
  BAD_CREDENTIALS: [401, "Wrong email or password"],
  CSRF: [403, "Refresh the page and try again"],
  FORBIDDEN: [403, "Your role can't do this"],
  NOT_FOUND: [404, "Not found"],
  EMAIL_TAKEN: [409, "That email can't be used"],
  SLUG_TAKEN: [409, "That address is taken"],
  ALREADY_DONE: [409, "This has already been dealt with"],
  UNSAFE_TARGET: [422, "Beacon can't check private or internal addresses"],
  RATE_LIMITED: [429, "Too many attempts. Wait a moment and try again."],
  TOO_LARGE: [413, "That's too large to send"],
  INTERNAL: [500, "Something went wrong"],
} as const satisfies Record<string, readonly [number, string]>;
export type ErrorCode = keyof typeof TABLE;

export class AppError extends Error {
  constructor(readonly code: ErrorCode, detail?: string) {
    super(detail ?? TABLE[code][1]);
  }
}
export const statusOf = (code: ErrorCode) => TABLE[code][0];
export const problem = (code: ErrorCode, detail?: string) => ({ code, status: TABLE[code][0], title: TABLE[code][1], detail: detail ?? TABLE[code][1] });

/* ---------- crypto ---------- */

export const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");
export const hmacHex = (secret: string, message: string) => createHmac("sha256", secret).update(message).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export function sameText(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Secrets at rest: AES-256-GCM with a key derived for this one purpose. Tampering makes unseal throw. */
export class Sealer {
  // #private: really hidden at runtime, unlike TypeScript's `private` (World 4, check 4.13)
  readonly #key: Buffer;
  readonly #links: Buffer;
  constructor(secret: string) {
    this.#key = Buffer.from(hkdfSync("sha256", secret, "", "beacon:secrets:v1", 32));
    this.#links = Buffer.from(hkdfSync("sha256", secret, "", "beacon:links:v1", 32));
  }
  /** A short signature for a link Beacon sends out (an Acknowledge link), with its own key. */
  sign(text: string) {
    return createHmac("sha256", this.#links).update(text).digest("base64url").slice(0, 32);
  }
  seal(plain: string) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.#key, iv);
    const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${ct.toString("base64url")}`;
  }
  unseal(sealed: string) {
    const [v, iv, tag, ct] = sealed.split(".");
    if (v !== "v1" || !iv || !tag || !ct) throw new Error("bad sealed value");
    const d = createDecipheriv("aes-256-gcm", this.#key, Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  }
}
