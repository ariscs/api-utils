---
title: Troubleshooting and known limitations
description: Symptom-by-symptom fixes, plus the known limitations of current ApiUtilsCli behavior documented in one place.
---

Each entry below is also documented in situ on the relevant guide/reference
page; this page is the symptom-first index. Behavior described here is the
code's actual behavior, verified against `apps/api-utils-cli/src`.

## Symptoms and fixes

### `❌ Error: Unable to read .env file: ...`

`.env` is resolved relative to the **current working directory**, not the
executable. Run from `apps/api-utils-cli` (e.g. via `yarn cli` / `yarn wizard`
from the repo root, which execute in the workspace), or place `.env` where
you invoke `node dist/index.js` from. See
[Configuration](../../start-here/configuration/).

### `❌ Error: No URL defined for environment "CA" in .env` (or US/EU)

The key matching your selected **Environment** is missing or empty. Only the
selected Environment's URL is required — but that one must exist. Keys are
case-sensitive (`CA`, not `ca`).

### `❌ Error: Missing KEY in .env`

`KEY` is always required, for every Environment. This fails before the Method
prompt (`.env` loads right after the Environment is chosen).

### `❌ Error: Auth failed with status ...` / `Auth response did not include a token`

Check `KEY`, the base URL, and `AUTH` in `.env`. Auth is
`POST {baseUrl}{authPath}?expirationMinutes=10` with `Bearer {KEY}`. A
successful auth response must carry a token in the payload itself or in
`token`, `access_token`, `accessToken`, `jwt`, or `bearer` — see
[How it works](../../reference/how-it-works/#authentication).

### `❌ Error: Endpoint must not be empty` — after "Auth successful"

You passed an empty flag value (e.g. `--endpoint ""`), which counts as
*provided* and skips the prompt, then fails when the URL is built. Pass a
real sub-endpoint or omit the flag to be prompted.

### `❌ Error: --body-file is only supported for POST, PUT and POST_DETAIL_TABLE (got ...)` (and the `POST_DETAIL_TABLE`-only variants)

Flag/Method mismatch, caught before auth. `--body-file` only works with
`POST`/`PUT`/`POST_DETAIL_TABLE`; `--header-endpoint`, `--match-mappings`,
`--header-reference-field`, and `--report-file` only with
`POST_DETAIL_TABLE`. See [CLI flags](../../reference/cli/#compatibility-guards).

### My pasted JSON at the POST prompt keeps failing

The prompt reads **one line**. Pretty-printed multi-line JSON is consumed
line by line and never parses. Put the body in a file and use `--body-file`.

### `❌ Error: Array body: each element must be a plain JSON object`

A batch array contained a scalar, `null`, or nested array. Every element
must be a JSON object. Applies to `POST` prompt/file input and to the
`POST_DETAIL_TABLE` detail file.

### My script "succeeded" but nothing was deleted/posted

Check the output, not the exit code: handled runs — including errors,
cancelled `DELETE_ALL`, failed batch items, and `POST_DETAIL_TABLE` misses —
exit `0`. Look for `❌ Error:`, `Status:` lines, `⚠️ Failed records:`, and
the Miss report. See [Output and errors](../../reference/output-and-errors/).

### A `401` on GET/DELETE comes back as a logged status, not a retry

By design: only POST and `POST_DETAIL_TABLE` header lookups retry once after
re-authentication. Re-run the command (fresh auth) for GET/DELETE Methods.

### `POST_DETAIL_TABLE` posted nothing and there is no miss report

If Header lookups fail (non-`2xx` after retry) the run aborts before any
POST **and writes no Miss report** — the `❌ Error: Failed to load headers...`
line is the whole story. Fix the Header endpoint/auth and re-run.

### Stale `post-detail-table-misses.json` from an earlier run

Clean runs neither create nor delete the report file. Delete it yourself, or
pass a fresh `--report-file` path, when you need to be sure the file on disk
belongs to the current run.

## Known limitations

Documented behavior of the current code — not aspirations. Fixing any of
these is a separate change to `apps/api-utils-cli`.

1. **Exit code is `0` for handled errors.** `CliError`s are caught and logged
   (`❌ Error: ...` on stderr); no `process.exitCode` is set. Automation must
   parse output.
2. **Non-`2xx` statuses are silently "successful"** for `GET`, single `POST`,
   `DELETE_BY_ID`, batch items, and per-record `DELETE_ALL` deletes — logged
   only. Auth, the `DELETE_ALL` load, and Header lookups are fatal.
3. **Hardcoded `/api/` in wording.** Endpoint prompts and the `DELETE_ALL`
   final confirmation say `/api` even with a custom `API` in `.env`. URLs use
   the configured value; only the text is wrong.
4. **GET headers README/code mismatch.** Without `--api-version`, GET sends
   `accept: application/json` in addition to the bearer header. (The CLI
   README's claim otherwise is the stale one.)
5. **Asymmetric validation.** Invalid `--match-mappings` /
   `--header-reference-field` *flag* values are fatal; the same input at a
   *prompt* re-asks. Invalid JSON at the POST prompt re-asks, but a
   non-object array element from that same prompt is fatal.
6. **Empty-string flags bypass prompts** (`--endpoint ""`, etc.) and fail
   later (post-auth); present-but-empty `AUTH=`/`API=` in `.env` are kept
   instead of replaced by defaults.
7. **Stale miss report persists** after clean `POST_DETAIL_TABLE` runs (see
   above).
8. **Stale-token batch quirk.** Batch POST captures the token once before the
   loop; after a mid-batch re-authentication, later items still try the old
   token first and depend on the one-time `401` retry.
9. **`DELETE_ALL` "skipped" excludes missing-id records.** Records without a
   usable `id` are ignored in both counts; only failed DELETEs are skipped.
10. **Prompt wording vs glossary.** `🧭 HTTP method:` and the `DELETE-ALL`
    list label use terms the [Glossary](../glossary/) says to avoid; flag
    values (`DELETE_ALL`) are authoritative.
11. **Envelope first-non-empty-wins.** Only the first envelope source
    (body, `items`, `data`, `results`, `records`) yielding records is used;
    records without usable ids inside it still suppress later envelopes.
12. **No test coverage of orchestration.** `index.ts` flag parsing,
    `run-api-command.ts` ordering/guards, and the handler wiring are not
    covered by the Vitest suite (config, prompting, API client, and body /
    detail-table logic are). Docs were verified against source directly.
