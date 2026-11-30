// The World Book: it exists only for platform admins, and only where Beacon was built with it.
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { client, db, localOnly, sealer, signup } from "./world.js";

afterAll(() => db.end());
const files: Record<string, string> = { "index.json": '{"parts":[]}', "w1.json": '{"id":"w1"}' };
const withBook = createApp({ db, sealer, guard: localOnly, secureCookies: false, bookFile: async (n) => files[n] ?? null });

describe("the World Book", () => {
  it("is invisible to everyone but platform admins, and serves only its own files", async () => {
    const o = await signup();
    const c = client(withBook);
    await c.post("/v1/signin", { email: o.email, password: "correct horse battery" });
    expect((await c.get("/v1/book/index.json")).status).toBe(404); // an owner of an organisation isn't enough
    expect((await client(withBook).get("/v1/book/index.json")).status).toBe(401); // nor is nobody
    expect((await c.get("/v1/me")).body.platform_admin).toBe(false);

    await db.query("update users set platform_admin=true where email=$1", [o.email]);
    expect((await c.get("/v1/me")).body.platform_admin).toBe(true);
    expect(await c.get("/v1/book/index.json")).toMatchObject({ status: 200, body: { parts: [] } });
    expect((await c.get("/v1/book/w1.json")).body).toEqual({ id: "w1" });
    expect((await c.get("/v1/book/w99.json")).status).toBe(404);
    expect((await c.get("/v1/book/..%2F..%2Fpackage.json")).status).toBe(404);

    // a Beacon built without the book says so, to its admins only
    const bare = client();
    await bare.post("/v1/signin", { email: o.email, password: "correct horse battery" });
    const r = await bare.get("/v1/book/index.json");
    expect(r.status).toBe(404);
    expect(r.body.detail).toContain("without the World Book");
  });
});

describe("Look inside", () => {
  it("shows tables and queues to platform admins only, rows only from your own organisation, never a secret", async () => {
    const o = await signup();
    const c = client(withBook);
    await c.post("/v1/signin", { email: o.email, password: "correct horse battery" });
    expect((await c.get("/v1/book-inside")).status).toBe(404);
    await db.query("update users set platform_admin=true where email=$1", [o.email]);
    const all = (await c.get("/v1/book-inside")).body;
    const monitors = all.tables.find((t: { name: string }) => t.name === "monitors");
    expect(monitors.columns.find((col: { name: string }) => col.name === "steps_sealed").secret).toBe(true);
    expect(all.queues).toEqual(expect.any(Array));
    await c.post(`/v1/orgs/${o.org}/api-keys`, { name: "ci", scopes: ["changes"] });
    const keys = (await c.get(`/v1/book-inside/api_keys?org=${o.org}`)).body.rows;
    expect(keys).toHaveLength(1);
    expect(keys[0].key_hash).toBe("••• hidden");
    const other = await signup("Other", "Other Org");
    expect((await c.get(`/v1/book-inside/api_keys?org=${other.org}`)).status).toBe(404); // not a member
    expect((await c.get("/v1/book-inside/users")).body.rows).toEqual([]); // not per organisation: no rows
    expect((await c.get("/v1/book-inside/no_such_table")).status).toBe(404);
  });
});

describe("the book's request tool", () => {
  it("fetches public addresses for platform admins only, and refuses private ones", async () => {
    const o = await signup();
    const c = client(withBook);
    await c.post("/v1/signin", { email: o.email, password: "correct horse battery" });
    expect((await c.post("/v1/book-fetch", { url: "http://10.0.0.5/" })).status).toBe(404); // not an admin: it doesn't exist
    await db.query("update users set platform_admin=true where email=$1", [o.email]);
    const r = (await c.post("/v1/book-fetch", { url: "http://10.0.0.5/" })).body;
    expect(r.status).toBe(0);
    expect(r.body).toContain("private or internal");
  });
});
