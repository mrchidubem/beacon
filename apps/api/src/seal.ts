// The sealed history. Each entry's hash covers the entry and the hash before it, so changing or removing
// any entry breaks every hash after it. verifyChain is the same check a customer's browser runs.
//
// Since version 2 each entry has a public part and a private part. The public part is what a status page may
// show: an incident's number, when, how long, and the words a person published. The private part (monitor
// names, error text, who acknowledged, who was paged) is committed to by a salted hash, so the public can
// verify the whole chain without seeing it, and members, who get the private part and its salt, verify both.
import { createHash, randomBytes } from "node:crypto";
import { lockOrg, type Q } from "./kernel.js";

export const GENESIS = "0".repeat(64);

/** JSON with keys in a fixed order, so the same content always hashes the same. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** What each kind of entry may show the public. Anything not listed stays private. */
const PUBLIC_FIELDS: Record<string, string[]> = {
  "page.created": ["title"],
  "incident.opened": ["incident"],
  "incident.escalated": ["incident", "step"],
  "incident.acknowledged": ["incident"],
  "status.published": ["incident", "body"],
  "incident.resolved": ["incident", "minutes"],
  "maintenance.planned": ["title", "notice", "starts_at", "ends_at"],
  "maintenance.cancelled": ["title"],
  "postmortem.published": ["incident", "summary", "cause"],
};

export function split(kind: string, body: Record<string, unknown>) {
  const keys = PUBLIC_FIELDS[kind] ?? [];
  const pub: Record<string, unknown> = {};
  const priv: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) (keys.includes(k) ? pub : priv)[k] = v;
  return { pub, priv };
}

/**
 * An entry as a reader receives it. `body` is everything the reader may see, ready to show.
 * Version 2 entries also carry `public`, `private_hash` and, for members only, `private` and `salt`.
 */
export type SealEntry = {
  v: number;
  seq: number;
  at: string;
  kind: string;
  body: Record<string, unknown>;
  public?: Record<string, unknown>;
  private?: Record<string, unknown>;
  salt?: string;
  private_hash?: string;
  prev_hash: string;
  hash: string;
};

export const privateHash = (salt: string, priv: unknown) => sha256(`${salt}\n${canonical(priv)}`);
const hashV1 = (e: { prev_hash: string; seq: number; at: string; kind: string; body: unknown }) => sha256(`${e.prev_hash}\n${e.seq}\n${e.at}\n${e.kind}\n${canonical(e.body)}`);
const hashV2 = (e: { prev_hash: string; seq: number; at: string; kind: string; public?: unknown; private_hash?: string }) =>
  sha256(`${e.prev_hash}\n${e.seq}\n${e.at}\n${e.kind}\nv2\n${canonical(e.public ?? {})}\n${e.private_hash}`);

/** Appends one entry. Runs inside the caller's transaction; entries for one organisation are written one at a time. */
export async function appendSeal(q: Q, orgId: string, kind: string, body: Record<string, unknown>, at = new Date()) {
  await lockOrg(q, orgId);
  const last = (await q.query("select seq, hash from seal_log where org_id=$1 order by seq desc limit 1", [orgId])).rows[0];
  const { pub, priv } = split(kind, body);
  const salt = randomBytes(16).toString("base64url");
  const entry = { seq: last ? last.seq + 1 : 1, at: at.toISOString(), kind, public: pub, private_hash: privateHash(salt, priv), prev_hash: last ? last.hash : GENESIS };
  const hash = hashV2(entry);
  const incident = typeof body.incident === "number" ? body.incident : null;
  await q.query(
    "insert into seal_log (org_id, seq, at, kind, v, public, body, salt, private_hash, incident, prev_hash, hash) values ($1,$2,$3,$4,2,$5,$6,$7,$8,$9,$10,$11)",
    [orgId, entry.seq, entry.at, kind, JSON.stringify(pub), JSON.stringify(priv), salt, entry.private_hash, incident, entry.prev_hash, hash]);
  return { ...entry, hash };
}

/** One stored row, as a member (`full`) or the public sees it. */
export function asEntry(r: Record<string, any>, full: boolean): SealEntry {
  const at = new Date(r.at).toISOString();
  if (r.v !== 2) return { v: 1, seq: r.seq, at, kind: r.kind, body: r.body, prev_hash: r.prev_hash, hash: r.hash };
  const base = { v: 2, seq: r.seq, at, kind: r.kind, public: r.public ?? {}, private_hash: r.private_hash, prev_hash: r.prev_hash, hash: r.hash };
  return full ? { ...base, private: r.body, salt: r.salt, body: { ...r.body, ...r.public } } : { ...base, body: r.public ?? {} };
}

/** The whole history: everything for members, the public parts for everyone else. */
export async function readSeal(q: Q, orgId: string, full = true): Promise<SealEntry[]> {
  const rows = (await q.query("select seq, at, kind, v, body, public, salt, private_hash, prev_hash, hash from seal_log where org_id=$1 order by seq", [orgId])).rows;
  return rows.map((r) => asEntry(r, full));
}

/**
 * Checks every link of the chain. Returns how many entries matched, and the first that didn't.
 * Where an entry's private part is given (members), it is checked against its commitment too.
 */
export function verifyChain(entries: SealEntry[]): { ok: boolean; checked: number; brokenAt: number | null } {
  let prev = GENESIS;
  for (const [i, e] of entries.entries()) {
    const linked = e.seq === i + 1 && e.prev_hash === prev;
    const own = e.v === 2
      ? hashV2(e) === e.hash && (e.private === undefined || privateHash(e.salt ?? "", e.private) === e.private_hash)
      : hashV1(e) === e.hash;
    if (!linked || !own) return { ok: false, checked: i, brokenAt: e.seq };
    prev = e.hash;
  }
  return { ok: true, checked: entries.length, brokenAt: null };
}
