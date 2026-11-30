// "Is it us or them?": the services a customer depends on, read from their own public status pages.
// Most providers publish the same JSON (https://<page>/api/v2/status.json): an indicator and a description.
import type { Db } from "./kernel.js";
import { type Guard, guardedRequest, type Requester } from "./net.js";

const LEVEL: Record<string, "up" | "degraded" | "down"> = { none: "up", minor: "degraded", maintenance: "degraded", major: "down", critical: "down" };

export async function pollDependencies(db: Db, guard?: Guard, staleSeconds = 120, request: Requester = guardedRequest) {
  const due = (await db.query("select * from dependencies where checked_at is null or checked_at < now() - make_interval(secs => $1)", [staleSeconds])).rows;
  for (const d of due) {
    let status: "up" | "degraded" | "down" | "unknown" = "unknown";
    let description: string | null = null;
    try {
      const r = await request(d.status_url, { timeoutMs: 8000, guard, headers: { accept: "application/json" } });
      const j = JSON.parse(r.body) as { status?: { indicator?: string; description?: string } };
      status = LEVEL[j.status?.indicator ?? ""] ?? "unknown";
      description = j.status?.description ?? null;
    } catch {
      status = "unknown"; // their page not answering says nothing about their service
    }
    await db.query(
      `update dependencies set status=$2, description=$3, checked_at=now(),
       since = case when status = $2 then since else now() end where id=$1`, [d.id, status, description]);
  }
  return due.length;
}
