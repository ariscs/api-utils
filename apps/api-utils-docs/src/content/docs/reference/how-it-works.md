---
title: How it works
description: Execution order, authentication, URL building, and record-envelope extraction inside ApiUtilsCli.
---

## Execution order

Every invocation follows the same pipeline (`src/functions/run-api-command.ts`).
Knowing the order explains where prompts, errors, and side effects happen:

1. **Environment** — from `--env`, else the `🌍 Choose environment:` selection.
2. **Configuration load** — `.env` is read now (cwd-relative), *before* the
   Method prompt. A missing file/URL/`KEY` fails here.
3. **Method** — from `--method`, else the `🧭 HTTP method:` selection.
4. **Flag/Method compatibility guards** — `--body-file` and the
   `POST_DETAIL_TABLE`-only flags (see [CLI flags](../cli/#compatibility-guards)).
5. **`DELETE_ALL` only:** first confirmation prompt. "No" →
   `ℹ️ Delete-all operation cancelled.` and a clean return.
6. **Endpoint** — from `--endpoint`, else
   `🛣️  API sub-endpoint (after /api): `.
7. **`POST_DETAIL_TABLE` only:** resolve header endpoint → match mappings →
   header reference field → body file → report file (prompts/validation),
   still before auth.
8. **Authenticate** — log `🔐 Authenticating against {baseUrl}...`, obtain a
   token, log `✅ Auth successful.`
9. **Dispatch** to the Method handler. Method-specific prompts (POST body,
   delete id, `DELETE_ALL`'s second confirmation) happen here, **after** auth —
   so auth failures surface before you are asked for a body or an id.
10. Any `CliError` anywhere is caught at the top and printed as
    `❌ Error: {message}` on stderr (exit `0` — see
    [Output and errors](../output-and-errors/)).

## Authentication

The **API client** (`src/api-client.ts`) owns all HTTP. Authentication:

- `POST {baseUrl}{authPath}?expirationMinutes=10` with header
  `authorization: Bearer {KEY}` and no body. The token is requested with a
  fixed ten-minute expiration.
- Non-`2xx` → `❌ Error: Auth failed with status {status}: {body}`.
- Token extraction, first non-empty string wins, in this order: a bare
  non-empty string payload itself, then object fields `token`,
  `access_token`, `accessToken`, `jwt`, `bearer`. None found →
  `❌ Error: Auth response did not include a token`.
- The token is held in a reference for the process; any operation attempted
  before authentication fails with `Not authenticated`.
- Only `POST` and `POST_DETAIL_TABLE` header lookups re-authenticate on a
  `401` (once). See the [retry matrix](../output-and-errors/#401-retry-matrix).

Responses are read as text, then: empty → `null`; JSON-parseable → parsed
value; otherwise the raw string.

## URL building

- Base URL: trailing slashes stripped.
- Auth path: `/` + trimmed `AUTH` (leading/trailing `/` runs stripped).
- Collection URL: `{baseUrl}/{trimmed API}/{trimmed endpoint}`. An endpoint
  that trims to empty → `❌ Error: Endpoint must not be empty` (only detected
  when the first request is built — i.e. after auth).
- Ids in DELETE URLs and the `criteria` query parameter are
  `encodeURIComponent`-encoded.

Example: base `https://…`, `API` unset (`api`), endpoint `/headers/` →
`https://…/api/headers`.

## Record-envelope extraction

Where ApiUtilsCli needs records out of a response (`DELETE_ALL` candidates,
`POST_DETAIL_TABLE` header lookups), it tries candidate arrays in order:

1. the body itself
2. `body.items`
3. `body.data`
4. `body.results`
5. `body.records`

The **first candidate yielding at least one usable record wins**; empty
arrays fall through to the next candidate, and later envelopes are ignored.
Non-object entries inside the winning array are silently filtered out. For
`DELETE_ALL`, "usable" additionally requires an `id` of type string, number,
or bigint; records without one are ignored entirely (not counted as skipped).

## Prompting machinery

All line input goes through Effect's `Terminal` service (one owner for stdin
alongside the selection prompts). Two behaviors worth knowing:

- On a TTY, already-queued lines are drained before each prompt, so a stray
  Enter/arrow press from a previous selection list is not consumed as the
  next answer. On a pipe (non-TTY) no draining occurs — piped lines are data.
- Because the JSON prompt consumes one line at a time, multi-line JSON pasted
  at the prompt fails line by line and re-asks; use `--body-file`.

## Source map

| Concern | File |
| :-- | :-- |
| Flags + bootstrap | `apps/api-utils-cli/src/index.ts` |
| Orchestration (order above) | `src/functions/run-api-command.ts` |
| `.env` parsing/loading | `src/config.ts` |
| HTTP, auth, envelopes | `src/api-client.ts` |
| Prompt text | `src/utils/messages.ts` |
| Prompt loops | `src/prompting.ts` |
| POST body classification/files | `src/body.ts`, `src/methods/post/` |
| Match mappings/resolution | `src/methods/post-detail-table/` |
| Types | `src/types/index.ts` |
