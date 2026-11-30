// A password set through one door must work through the other: the native argon2 (Node) and the JS one (Workers).
import { hash as nativeHash, verify as nativeVerify } from "@node-rs/argon2";
import { describe, expect, it } from "vitest";
import { hash as doHash, useHashers, verify as doVerify } from "../src/argon2-do.js";
import { hash as jsHash, verify as jsVerify } from "../src/argon2-js.js";
import { Hasher } from "../src/hasher.js";

const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };
describe("argon2 on both doors", () => {
  it("a hash from either one verifies with the other, and a wrong password fails on both", async () => {
    const fromNode = await nativeHash("correct horse battery", ARGON);
    const fromWorkers = await jsHash("correct horse battery", ARGON);
    expect(await jsVerify(fromNode, "correct horse battery")).toBe(true);
    expect(await nativeVerify(fromWorkers, "correct horse battery")).toBe(true);
    expect(await jsVerify(fromNode, "wrong")).toBe(false);
    expect(await nativeVerify(fromWorkers, "wrong")).toBe(false);
  });

  it("through the Hasher object (how Workers does it) the hash still matches Node's", async () => {
    const hasher = new Hasher();
    useHashers({ idFromName: (n) => n, get: () => ({ fetch: (url, init) => hasher.fetch(new Request(url, init)) }) });
    const viaObject = await doHash("correct horse battery", ARGON);
    expect(await nativeVerify(viaObject, "correct horse battery")).toBe(true);
    expect(await doVerify(await nativeHash("correct horse battery", ARGON), "correct horse battery")).toBe(true);
    expect(await doVerify(viaObject, "wrong")).toBe(false);
  });
});
