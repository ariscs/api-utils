---
title: PUT — Update data
description: Update a single record, or a batch of records, by PUT — the id for each URL is taken from the object itself.
---

## What it does

`PUT` updates existing records on one endpoint in the selected
**Environment**. Each object's `id` field builds its own request URL:
`PUT {baseUrl}/{apiPath}/{endpoint}/{id}`. The body is classified by shape,
exactly as for `POST`:

- a non-array JSON value is a **single** update — one request, to the URL
  built from that object's `id`;
- an array whose every element is a plain JSON object is a **batch** —
  one sequential request per element, each to its own item's URL,
  failures collected without aborting.

A **usable id** is the object's literal `id` field holding a non-empty
string or a number. The id is escaped with `encodeURIComponent` in the
URL, and the body is sent unchanged, `id` included.

There is no field-level schema beyond the id rule: any other fields are
accepted as given, validated only as described here.

## Inputs

```bash
yarn cli -- --env CA --method PUT --endpoint your-endpoint --body-file ./body.json
```

| Input | Flag | If omitted |
| :-- | :-- | :-- |
| **Environment** | `--env` / `-e` | Selection prompt `🌍 Choose environment:` |
| **Method** | `--method` / `-m` (`PUT`) | Selection prompt `🧭 HTTP method:` |
| Sub-endpoint | `--endpoint` / `-p` | Prompt `🛣️  API sub-endpoint (after /api): ` |
| Body | `--body-file {path}` | Prompt `🧾 PUT body (valid JSON): ` (single line) |

Execution order matters: the body is resolved **after** authentication, so
auth errors surface before you are asked for a body or before the file is read.

### Prompt vs file

- At the prompt, input is **one line**: invalid JSON prints
  `⚠️ Invalid JSON, try again.` and re-asks. A multi-line paste is consumed
  line by line and fails to parse — use `--body-file` for anything multi-line,
  which bulk updates normally need.
- With `--body-file`, the file is read once, after auth. Read errors →
  `❌ Error: Unable to read body file "{path}": ...`; parse errors (including
  an empty file) → `❌ Error: Invalid JSON in body file "{path}": ...`.
  File mode is terminal: no prompt fallback.
- Shape errors are terminal in both modes: an array containing a non-object
  element (scalar, `null`, nested array) →
  `❌ Error: Array body: each element must be a plain JSON object`.

## HTTP behavior

- Request: `PUT {baseUrl}/{apiPath}/{endpoint}/{id}` per item, where `id`
  comes from that item's own `id` field. Headers
  `authorization: Bearer {token}`, `accept: application/json`,
  `content-type: application/json`.
- `--api-version` is **ignored** for PUTs — plain `application/json` is
  always sent, as for POST.
- **401 retry:** single and batch PUTs re-authenticate and retry **once**
  on a `401`. A batch reads a fresh token for each item, so after a
  mid-batch re-authentication later items use the new token directly.

## Output

Single update — putting line, then the report only (no completion line):

```text
📤 Putting to https://your-ca-base-url.example.invalid/api/your-endpoint/42...

📤 PUT https://your-ca-base-url.example.invalid/api/your-endpoint/42
Status: 200
{ "id": 42 }
```

Batch — per-item reports and progress, then a failure summary if any item
failed or was skipped, then the completion line:

```text
📦 Batch putting 3 item(s) to https://your-ca-base-url.example.invalid/api/your-endpoint...

📤 PUT https://…/api/your-endpoint/1
Status: 200
{ "id": 1 }
✅ [1/3] Done

📤 PUT https://…/api/your-endpoint/2
Status: 422
{ "error": "invalid" }
❌ [2/3] Failed (status 422)

⚠️ [3/3] Skipped: no usable id

...

⚠️ Batch PUT finished with 2 failed record(s) out of 3.

⚠️ Failed records:
[ { "index": 2, "status": 422, "identifier": "id=2", "item": {…}, "responseBody": {…} },
  { "index": 3, "status": 0, "identifier": "no-id", "item": {…}, "responseBody": null, "reason": "no usable id" } ]

✅ All PUT operations finished.
```

Failure entries carry `index` (1-based), `status`, `identifier`, the original
`item`, and `responseBody`. The identifier is the first present of `id`,
`guid`, `code`, `name`, `externalId` (string/number/bigint), formatted
`{key}={value}`, or `"no-id"`. Entries for items that were skipped for a
missing id carry `status: 0`, `responseBody: null`, and
`reason: "no usable id"` instead of a response.

## Errors and edge cases

- **Single PUT without a usable id fails before any request:**
  `❌ Error: PUT body must be a JSON object with a usable "id" field`.
  This covers a non-object single body (scalar, `null`, nested array)
  as well as an object whose `id` is absent, empty, or the wrong type.
- **Bulk items without a usable id are skipped, not fatal.** No request
  is sent for that item; it is logged as skipped, recorded in the failure
  summary, and the rest of the batch continues.
- **HTTP failures never abort a batch and never become errors.** Every
  remaining item is attempted in order; non-`2xx` results are logged and
  collected.
- The process still exits `0` even if every item fails or is skipped —
  check the `Failed records:` output. See [Output and errors](../../reference/output-and-errors/).
- An empty array body (`[]`) is a valid batch of zero items: it logs the
  batch line and `✅ All PUT operations finished.` and puts nothing.
- `--body-file` with any Method other than `POST`/`PUT`/`POST_DETAIL_TABLE` →
  `❌ Error: --body-file is only supported for POST, PUT and POST_DETAIL_TABLE (got {method})`.
