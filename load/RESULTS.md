# Load test results

What was tested: the public status page's data (`/status/kola-foods/summary.json`), the thing an outage sends crowds
to. Measured from one laptop in Nigeria against the live Beacon on Cloudflare's free plan, 8 November 2026, with
`node load/status.node.mjs`. Kept moderate on purpose: the free plan allows 100,000 requests a day for everything.

Target (from `status.k6.js`): fewer than 1 in 100 requests fail, 95% answered within 800 ms.

| Run (UTC) | Version | Readers at once | Seconds | Requests | Per second | p50 | p95 | p99 | Failed |
|---|---|---|---|---|---|---|---|---|---|
| 06:27 | c333f227 | 10 | 20 | 745 | 36.8 | 210 ms | 616 ms | 936 ms | **17 (2.3%), all 500** |
| 06:30 | 551e9432 | 10 | 20 | 898 | 44.2 | 150 ms | 659 ms | 1,297 ms | 0 |
| 06:31 | 551e9432 | 20 | 20 | 2,015 | 99.0 | 143 ms | 649 ms | 917 ms | 0 |

## What the first run found

At 10 readers at once, 2.3% of requests failed with a 500: above the 1% target. Every request read the database
afresh. The exact error wasn't captured (the core answers a failure politely, so Cloudflare's error log had nothing),
and finding it would have meant loading the database harder, so the cause was removed instead.

## What changed

Each copy of the worker now keeps the public status data for 10 seconds and shares one database read among everyone
asking at the same moment (`apps/api/src/worker.ts`). Cloudflare's shared cache doesn't work on a workers.dev address,
so the copy lives in memory. A visitor sees a change at most 10 seconds late. Errors are never kept.

After it: 2,913 requests across two runs, none failed, p95 under 660 ms, including at twice the readers.

## Limits of this test

- One machine, one country, 20 readers at most, 20 seconds. It shows the free plan copes with a busy outage page for a
  small company; it says nothing about thousands of readers at once.
- The latency includes the trip from Nigeria to Cloudflare and back.
- The signed-in app and the checkers' traffic weren't load tested.
