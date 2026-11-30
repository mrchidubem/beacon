import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";
import { createPool, migrate } from "../src/kernel.js";

// A real PostgreSQL for the whole run. CI can give one through TEST_DATABASE_URL; a laptop starts its own.
export default async function setup() {
  let url = process.env.TEST_DATABASE_URL;
  let stop = async () => {};
  if (!url) {
    const dir = mkdtempSync(join(tmpdir(), "beacon-test-pg-"));
    const port = 55000 + Math.floor(Math.random() * 900);
    const pg = new EmbeddedPostgres({ databaseDir: dir, user: "beacon", password: "beacon", port, persistent: false, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {}, onError: () => {} });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase("beacon_test");
    url = `postgres://beacon:beacon@localhost:${port}/beacon_test`;
    stop = async () => {
      await pg.stop();
      rmSync(dir, { recursive: true, force: true });
    };
  }
  const db = createPool(url);
  await migrate(db, fileURLToPath(new URL("../migrations", import.meta.url)));
  await db.end();
  process.env.TEST_DATABASE_URL = url;
  return stop;
}
