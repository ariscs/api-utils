---
title: POST — Send data
description: Post a single JSON body, or a batch of objects, to an endpoint — from a prompt or a file.
---

## What it does

`POST` sends a JSON body to one endpoint in the selected **Environment**.
The body is classified by shape:

- a non-array JSON value (object, string, number, boolean, `null`) is a
  **single** post — one request;
- an array whose every element is a plain JSON object is a **batch** —
  one sequential request per element, failures collected without aborting.

There is no field-level schema: any JSON shape is accepted (subject to the
array rule above), validated only as described here.

## Inputs

```bash
yarn cli -- --env CA --method POST --endpoint your-endpoint --body-file ./body.json
```

| Input | Flag | If omitted |
| :-- | :-- | :-- |
| **Environment** | `--env` / `-e` | Selection prompt `🌍 Choose environment:` |
| **Method** | `--method` / `-m` (`POST`) | Selection prompt `🧭 HTTP method:` |
| Sub-endpoint | `--endpoint` / `-p` | Prompt `🛣️  API sub-endpoint (after /api): ` |
| Body | `--body-file {path}` | Prompt `🧾 POST body (valid JSON): ` (single line) |

Execution order matters: the body is resolved **after** authentication, so
auth errors surface before you are asked for a body or before the file is read.

### Prompt vs file

- At the prompt, input is **one line**: invalid JSON prints
  `⚠️ Invalid JSON, try again.` and re-asks. A multi-line paste is consumed
  line by line and fails to parse — use `--body-file` for anything multi-line.
- With `--body-file`, the file is read once, after auth. Read errors →
  `❌ Error: Unable to read body file "{path}": ...`; parse errors (including
  an empty file) → `❌ Error: Invalid JSON in body file "{path}": ...`.
  File mode is terminal: no prompt fallback.
- Shape errors are terminal in both modes: an array containing a non-object
  element (scalar, `null`, nested array) →
  `❌ Error: Array body: each element must be a plain JSON object`.

## HTTP behavior

- Request: `POST {baseUrl}/{apiPath}/{endpoint}` per item, headers
  `authorization: Bearer {token}`, `accept: application/json`,
  `content-type: application/json`.
- `--api-version` is **ignored** for POSTs — plain `application/json` is
  always sent. The versioned vendor media type applies only to `GET` (and to
  `POST_DETAIL_TABLE` header lookups).
- **401 retry:** single and batch POSTs re-authenticate and retry **once** on
  a `401`. (Known quirk: a batch captures the token once before the loop, so
  items after a mid-batch re-authentication still try the stale token first
  and rely on this retry. See
  [known limitations](../../concepts/troubleshooting/).)

## Output

Single post — posting line, then the report only (no completion line):

```text
📤 Posting to https://your-ca-base-url.example.invalid/api/your-endpoint...

📤 POST https://your-ca-base-url.example.invalid/api/your-endpoint
Status: 201
{ "id": 42 }
```

Batch — per-item reports and progress, then a failure summary if any item
failed, then the completion line:

```text
📦 Batch posting 3 item(s) to https://your-ca-base-url.example.invalid/api/your-endpoint...

📤 POST https://…/api/your-endpoint
Status: 201
{ "id": 1 }
✅ [1/3] Done

📤 POST https://…/api/your-endpoint
Status: 422
{ "error": "invalid" }
❌ [2/3] Failed (status 422)

...

⚠️ Batch POST finished with 1 failed record(s) out of 3.

⚠️ Failed records:
[ { "index": 2, "status": 422, "identifier": "id=…", "item": {…}, "responseBody": {…} } ]

✅ All POST operations finished.
```

Failure entries carry `index` (1-based), `status`, `identifier`, the original
`item`, and `responseBody`. The identifier is the first present of `id`,
`guid`, `code`, `name`, `externalId` (string/number/bigint), formatted
`{key}={value}`, or `"no-id"`.

## Errors and edge cases

- **HTTP failures never abort a batch and never become errors.** Every item
  is attempted in order; non-`2xx` results are logged and collected.
- The process still exits `0` even if every item fails — check the
  `Failed records:` output. See [Output and errors](../../reference/output-and-errors/).
- An empty array body (`[]`) is a valid batch of zero items: it logs the
  batch line and `✅ All POST operations finished.` and posts nothing.
- `--body-file` with any Method other than `POST`/`PUT`/`POST_DETAIL_TABLE` →
  `❌ Error: --body-file is only supported for POST, PUT and POST_DETAIL_TABLE (got {method})`.
