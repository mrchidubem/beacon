# Pausing a monitor quietly reset its other settings

**Date:** 8 November 2026 · **Severity:** major (silent loss of configuration) · **Status:** resolved, guarded by a test

## What happened

Pressing **Pause** or **Resume** on a monitor, or any other change that sent only some of a monitor's fields, also
reset the fields that weren't sent to their defaults. A monitor checked from three regions went back to one (Africa);
its status page name, its body check, its latency limit and its escalation policy were cleared. Nothing told the user.

## How it was found

While preparing the portfolio's Beacon chapter, the demo company's public status page showed a component called
"Checkout API" where "Checkout" had been set. Reading the monitors' rows showed every one of them reset to one region
and no component, after a single change to how often they were checked.

## Why it happened

The API validates a change with `MonitorIn.partial()`. The schema gives several fields defaults (regions, method,
expected status and others). Zod 4, unlike Zod 3, applies those defaults inside a partial schema, so a request that sent
only `{ "paused": true }` came out of validation carrying every defaulted field too, and the update wrote them all.

No test changed one field and then checked the others. The edit form always sends every field, so day-to-day editing
never showed it.

## What changed

- The change route now keeps only the fields that were actually sent (`apps/api/src/app.ts`, PATCH monitors).
- A test pauses a monitor, changes one field, and proves every other setting and its region schedule are untouched
  (`apps/api/test/core.test.ts`, "changing a monitor").
- The demo company's monitors were restored directly in the database.

## What we learned

A library's defaults are behaviour. When a partial update is built from a schema with defaults, the update must be
built from the request, not from the parsed result.

## Still to do

- Anyone who paused or resumed a monitor before version `f69cf8b9` should check its regions and settings.
