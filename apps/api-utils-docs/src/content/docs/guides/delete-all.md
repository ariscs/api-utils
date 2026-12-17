---
title: DELETE_ALL — Delete every record
description: Delete every record in a test table, guarded by two confirmations, with per-record skip reporting.
---

## What it does

`DELETE_ALL` empties a table intended for testing only: it lists the
collection, then deletes each record that has a usable `id`, one by one,
collecting the ones it could not delete as "skipped".

:::danger[Test tables only]
This Method removes **every** record from the endpoint you name. It exists
for cleaning test tables. There is no undo and no dry run.
:::

## Inputs

```bash
yarn cli -- --env CA --method DELETE_ALL --endpoint your-test-endpoint
```

| Input | Flag | If omitted |
| :-- | :-- | :-- |
| **Environment** | `--env` / `-e` | Selection prompt `🌍 Choose environment:` |
| **Method** | `--method` / `-m` (`DELETE_ALL`) | Selection prompt `🧭 HTTP method:` |
| Sub-endpoint | `--endpoint` / `-p` | Prompt `🛣️  API sub-endpoint (after /api): ` |

Documentation note: the interactive list labels this Method `DELETE-ALL`
(hyphen) while the flag value is `DELETE_ALL` (underscore). Use the
underscore form on the command line.

### Two confirmations

1. **Before** the endpoint is even resolved and before authentication:

   ```text
   ⚠️  DELETE-ALL will remove every record from a table intended for testing only. Type yes to continue or no to cancel:
   ```

   Answering no prints `ℹ️ Delete-all operation cancelled.` and exits cleanly.
2. **After** authentication, inside the handler, before any request:

   ```text
   ⚠️  Final confirmation: delete every record from /api/{endpoint}? Type yes to continue or no to cancel:
   ```

   Again, no cancels cleanly.

Confirmations accept `yes`/`y` and `no`/`n` (trimmed, case-insensitive);
anything else prints `⚠️ Please answer yes or no.` and re-asks. Empty input
prints `⚠️ Value cannot be empty.` and re-asks.

:::note[Hardcoded "/api/" wording]
The final confirmation hardcodes `/api/{endpoint}` even when `API` is
customized in `.env`. The requests themselves use the configured API path;
only this sentence is hardcoded. See
[known limitations](../../concepts/troubleshooting/).
:::

## HTTP behavior

1. `GET {collection}` with `authorization` + `accept: application/json`
   (`--api-version` is ignored here). A non-`2xx` response is fatal:
   `❌ Error: Failed to load records for delete-all. Status {status}: {body}`.
2. Records are extracted from the response envelope (see
   [How it works](../../reference/how-it-works/)): the first of body itself,
   `items`, `data`, `results`, `records` that yields usable records wins.
3. Candidates are records whose `id` is a string, number, or bigint
   (converted with `String(rawId)`). Records without a usable `id` are
   **silently ignored** — not counted as deleted or skipped.
4. `DELETE {collection}/{id}` per candidate, **sequentially**, id URL-encoded.
   A per-item request error or non-`2xx` marks that record skipped
   (`reason` = error message, or `` HTTP {status} `` with the response body)
   and the run continues.

There is **no 401 retry** anywhere in this Method.

## Output

```text
🗑️  Loading records from https://your-ca-base-url.example.invalid/api/your-test-endpoint before deleting them one by one...
🗑️  [1/2] DELETE 7
✅  Deleted record 7 (status 204)
🗑️  [2/2] DELETE 9
⚠️ Skipped record 9: HTTP 500

🧾 Delete-all complete. Successful deletions: 1. Skipped: 1.

⚠️ Skipped objects:
[ { "id": 9, "...": "...", "reason": "HTTP 500", "response": {…} } ]
```

If no record has a usable `id`, instead:

```text
ℹ️ No records with an id field were found to delete.
```

Skipped entries are the original record plus `reason`, and `response` when
the failure was an HTTP status. "Skipped" counts only failed DELETEs —
records ignored for lack of an `id` appear in neither count.

## Errors and edge cases

- Cancelling at either confirmation is a clean, successful exit (`0`), not
  an error.
- HTTP failures on individual deletes never abort the run; the summary at
  the end is your signal. The process still exits `0`.
- A failed initial load (non-`2xx`) and network failures during it are the
  only fatal paths, reported as `❌ Error: ...` — still exit `0`. See
  [Output and errors](../../reference/output-and-errors/).
