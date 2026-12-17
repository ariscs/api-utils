---
title: DELETE_BY_ID — Delete one record
description: Delete a single record by id from an endpoint.
---

## What it does

`DELETE_BY_ID` deletes exactly one record: it authenticates, asks for the
record id, issues one `DELETE`, and prints the status and response body.

## Inputs

```bash
yarn cli -- --env CA --method DELETE_BY_ID --endpoint your-endpoint
```

| Input | Flag | If omitted |
| :-- | :-- | :-- |
| **Environment** | `--env` / `-e` | Selection prompt `🌍 Choose environment:` |
| **Method** | `--method` / `-m` (`DELETE_BY_ID`) | Selection prompt `🧭 HTTP method:` |
| Sub-endpoint | `--endpoint` / `-p` | Prompt `🛣️  API sub-endpoint (after /api): ` |
| Record id | — (no flag) | Prompt `🆔 Record id to delete: ` (see below) |

There is no `--id` flag: the id is always prompted for, and that prompt
happens **after** authentication. Empty input prints
`⚠️ Value cannot be empty.` and re-asks; the id is trimmed before use.

## HTTP behavior

- Request: `DELETE {baseUrl}/{apiPath}/{endpoint}/{id}` with the id
  URL-encoded (`encodeURIComponent`), headers
  `authorization: Bearer {token}` and `accept: application/json`.
- `--api-version` is ignored.
- **No 401 retry** — unlike POST, a `401` is simply logged.

## Output

```text
🔐  Authenticating against https://your-ca-base-url.example.invalid...
✅ Auth successful.

🗑️  Deleting record 42 from https://your-ca-base-url.example.invalid/api/your-endpoint/42...

🗑️ DELETE https://your-ca-base-url.example.invalid/api/your-endpoint/42
Status: 204
null
```

An empty response body is reported as `null`.

## Errors and edge cases

- **Any HTTP status is only logged, never raised** — including `404` for a
  wrong id. The process exits `0` regardless; check the `Status:` line.
- Network/read failures are `CliError`s:
  `❌ Error: Request failed for {url}: ...`.
- To delete *every* record instead, use
  [DELETE_ALL](../delete-all/) — but read its warnings first; it is guarded by
  two confirmations for a reason.

See [Output and errors](../../reference/output-and-errors/) for the full model.
