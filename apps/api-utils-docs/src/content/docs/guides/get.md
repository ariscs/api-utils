---
title: GET — Retrieve data
description: Fetch a collection from the target Environment and print the status and body.
---

## What it does

`GET` retrieves data from one endpoint in the selected **Environment** and
prints the HTTP status and the response body. It is the simplest **Method**:
authenticate, fetch, report. Its handler is a pure pass-through — nothing is
transformed, filtered, or saved.

> Terminology: ApiUtilsCli calls this a **Method**, not an "HTTP method" —
> see the [Glossary](../../concepts/glossary/). (The interactive prompt is
> labelled `🧭 HTTP method:`; that wording is the prompt's, not the docs'.)

## Inputs

```bash
yarn cli -- --env CA --method GET --endpoint your-endpoint
```

| Input | Flag | If omitted |
| :-- | :-- | :-- |
| **Environment** | `--env` / `-e` (`CA`, `US`, `EU`) | Selection prompt `🌍 Choose environment:` |
| **Method** | `--method` / `-m` (`GET`) | Selection prompt `🧭 HTTP method:` |
| Sub-endpoint | `--endpoint` / `-p` | Prompt `🛣️  API sub-endpoint (after /api): ` (re-asks while empty) |
| API version | `--api-version` / `-V` | Never prompted; no version headers are sent |

Invalid `--env`/`--method` literals are rejected by flag parsing before
anything runs. Unsupported flags for this Method (`--body-file`,
`--header-endpoint`, `--match-mappings`, `--header-reference-field`,
`--report-file`) are an error — see [CLI flags](../../reference/cli/).

## HTTP behavior

- Request: `GET {baseUrl}/{apiPath}/{endpoint}` — e.g.
  `GET https://…/api/your-endpoint`.
- Headers:
  - Without `--api-version`: `authorization: Bearer {token}` and
    `accept: application/json`.
  - With `--api-version 2`: `authorization`, plus both `accept` and
    `content-type` set to `application/vnd.hedtech.integration.v2+json`
    (the version string has leading/trailing slashes stripped).
- **No 401 retry.** `GET` never re-authenticates; an expired token surfaces
  as a logged `401` report, not a failure.

:::note
The CLI's own README once claimed that without `--api-version` "only bearer
auth header is sent". The code (and its tests) also send
`accept: application/json`. This page documents the code.
:::

## Output

```text
🔐  Authenticating against https://your-ca-base-url.example.invalid...
✅ Auth successful.

📥 Fetching https://your-ca-base-url.example.invalid/api/your-endpoint...

📥 GET https://your-ca-base-url.example.invalid/api/your-endpoint
Status: 200
[
  { "id": 1, "name": "example" }
]
```

The body is pretty-printed JSON with two-space indent when it parses as JSON,
raw text when it does not, and `null` when the response body is empty.

## Errors and edge cases

- **Any HTTP status is only logged, never raised.** A `404` or `500` prints
  its status and body exactly like a `200`, and the process still exits `0`.
  Check the `Status:` line — there is no other signal.
- `--endpoint ""` is accepted as a flag value, skips the prompt, and then
  fails after authentication with `❌ Error: Endpoint must not be empty`.
- Network/read failures are `CliError`s:
  `❌ Error: Request failed for {url}: ...`.

See [Output and errors](../../reference/output-and-errors/) for the full error
and exit-code model.
