// Applies the migrations to the database in DATABASE_URL (use the direct connection, not Hyperdrive's).
import { fileURLToPath } from "node:url";
import { createPool, migrate } from "../src/kernel.js";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const db = createPool(url, 1);
await migrate(db, fileURLToPath(new URL("../migrations", import.meta.url)));
console.log("migrations applied");
await db.end();
