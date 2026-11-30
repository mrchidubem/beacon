// The Durable Object that hashes and checks passwords for the Cloudflare door (see argon2-do.ts for why).
// It keeps nothing: a password comes in, a hash or a yes/no goes out.
import { hash, verify } from "./argon2-js.js";

type Body = { password: string; o?: { memoryCost: number; timeCost: number; parallelism: number }; stored?: string };

export class Hasher {
  async fetch(request: Request) {
    const op = new URL(request.url).pathname;
    const b = (await request.json()) as Body;
    if (op === "/hash" && b.o) return Response.json({ out: await hash(b.password, b.o) });
    if (op === "/verify" && typeof b.stored === "string") return Response.json({ out: await verify(b.stored, b.password) });
    return new Response("not found", { status: 404 });
  }
}
