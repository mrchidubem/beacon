// Stands in for @node-rs/argon2 on Workers (see "alias" in wrangler.jsonc). The hashing itself runs in a Durable
// Object (src/hasher.ts): the free plan stops an ordinary request after about 10 ms of CPU, and argon2 in JavaScript
// needs far more, while a Durable Object request may use up to 30 s. Same settings and stored format as Node.

type Options = { memoryCost: number; timeCost: number; parallelism: number };
type Stub = { fetch(url: string, init: RequestInit): Promise<Response> };
export type Hashers = { idFromName(name: string): unknown; get(id: never): Stub };

let hashers: Hashers | undefined;
/** Called once by the Cloudflare door with its HASHER binding. */
export function useHashers(ns: Hashers) {
  hashers = ns;
}

// each object works on one password at a time, so the work is spread over a few
const SHARDS = 8;

async function ask<T>(op: "hash" | "verify", body: unknown): Promise<T> {
  if (!hashers) throw new Error("useHashers wasn't called");
  const stub = hashers.get(hashers.idFromName(`hasher-${Math.floor(Math.random() * SHARDS)}`) as never);
  const r = await stub.fetch(`https://hasher/${op}`, { method: "POST", body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`hasher answered ${r.status}`);
  return ((await r.json()) as { out: T }).out;
}

export const hash = (password: string, o: Options) => ask<string>("hash", { password, o });
export const verify = (stored: string, password: string) => ask<boolean>("verify", { stored, password });
