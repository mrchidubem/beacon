# Two in three sign-ins failed with error 1102

**Date:** 7 November 2026 · **Severity:** major (most people couldn't sign up or sign in) · **Status:** resolved

## What happened

After beacon-core moved onto Cloudflare Workers, about two in three sign-ups and sign-ins answered with Cloudflare's
error 1102 instead of signing the person in. The rest worked, so it looked intermittent.

## Why it happened

Passwords are hashed with argon2id at OWASP's settings (19 MiB, 2 passes). Workers can't load the native argon2
module, so a pure-JavaScript version ran inside the request. On the Workers free plan a request may use only a few
milliseconds of CPU; hashing needs far more. Cloudflare allows short bursts, which is why some requests got through.
The core also hashed a dummy password when it started, spending the budget before any real work.

## What changed

- Password hashing runs in a Durable Object (`Hasher`, `apps/api/src/hasher.ts`): a Durable Object request may use
  far more CPU, and the request only waits for the answer. Same algorithm, same settings, same stored format.
- The dummy hash is a fixed hash of a random password that was thrown away, so start-up does no hashing at all.
- A test proves a hash made through the Durable Object verifies with the native module, and the reverse.
- Measured after the change: 25 sign-ups and 25 sign-ins in a row, none failed.

## What we learned

On the free plan, CPU time per request is the constraint to design for. The fix kept the protection exactly as strong;
weakening the hash to fit the limit was rejected.
