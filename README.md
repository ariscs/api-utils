## ApiUtilsCli User Guide

Command-line tool for authenticated API calls across CA, US, EU environments.

## Overview

Use this CLI to:

- Authenticate against target environment using API key from `.env`
- Run `GET` requests
- Run `POST` requests with JSON body (single object or array batch) — pasted at the prompt, or loaded from a file with `--body-file`
- Run `POST_DETAIL_TABLE`: resolve each detail row's header by match mappings, fill its header reference field with the header `id`, batch-post the completed rows, and write any unresolved rows to a mismatch report file
- Delete one record by id
- Delete all records from test table with double confirmation

Built with Effect v4 (`effect`, `@effect/platform-node`).

## Workspace

This repo is a Yarn workspaces monorepo. The only application for now is `apps/api-utils-cli` (`api-utils-cli`); a documentation site app is planned for later. Root scripts delegate to that workspace.

## Prerequisites

- Node.js 24 (see `.nvmrc`; Effect v4 requires Node ≥22.19)
- Yarn 4 (via Corepack; see `packageManager` in `package.json`)
- Valid API key and base URLs for each environment

## Install

```bash
yarn install
```

## Configure `.env`

Create `.env` in the app folder, `apps/api-utils-cli/.env`:

```env
CA=https://your-ca-base-url
US=https://your-us-base-url
EU=https://your-eu-base-url
KEY=your-api-key

# Optional (defaults shown)
AUTH=/auth
API=api
```

Required keys:

- `CA`, `US`, `EU`: base URLs
- `KEY`: bearer key used to fetch auth token

Optional keys:

- `AUTH`: auth path appended to base URL (default `/auth`)
- `API`: API root segment (default `api`)

## Run CLI

```bash
yarn run cli
```

This builds TypeScript, then runs compiled CLI.

Wizard shortcut:

```bash
yarn run wizard
```

Same flow, starts with interactive prompts.

## Command Options

Executable command name: `api-utils-cli`

```bash
node apps/api-utils-cli/dist/index.js --env <CA|US|EU> --method <GET|POST|PUT|POST_DETAIL_TABLE|DELETE_BY_ID|DELETE_ALL> [--endpoint <path>] [--api-version <version>] [--body-file <path>] [--header-endpoint <path>] [--match-mappings <mappings>] [--header-reference-field <field>] [--report-file <path>]
```

When run via the root `yarn run cli` scripts, relative paths (`.env`, `--body-file`, `--report-file`) resolve against the app folder, `apps/api-utils-cli/`. A direct `node` invocation resolves relative paths against your current directory.

Options:

- `--env`, `-e`: target env (`CA`, `US`, `EU`)
- `--method`, `-m`: action (`GET`, `POST`, `PUT`, `POST_DETAIL_TABLE`, `DELETE_BY_ID`, `DELETE_ALL`)
- `--endpoint`, `-p`: sub-endpoint after `/api` (or custom `API` value); for `POST_DETAIL_TABLE` this is the detail endpoint rows are posted to
- `--api-version`, `-V`: optional version used for `GET` vendor media type headers (for `POST_DETAIL_TABLE`, applied to the internal header lookups only)
- `--body-file`: path to a JSON file used as the `POST` or `PUT` body (POST/PUT only for those plain methods; without it, the body is prompted for). For `PUT`, each object's `id` field builds its URL (`/api/{endpoint}/{id}`) For `POST_DETAIL_TABLE` the file is mandatory input (prompted path if the flag is missing) and must contain a JSON array
- `--header-endpoint`: header table sub-endpoint read by `POST_DETAIL_TABLE` (`POST_DETAIL_TABLE` only)
- `--match-mappings`: comma-separated `detailField=headerField` pairs used to identify each row's Header; a bare field name means the same name on both sides. One matching pair of surrounding single or double quotes around the whole value, an entry, or any field name is stripped; unbalanced or internal quotes are invalid (`POST_DETAIL_TABLE` only)
- `--header-reference-field`: Detail field filled with the matched Header's `id` (same quote stripping applies; `POST_DETAIL_TABLE` only)
- `--report-file`: path of the mismatch report written for unresolved detail rows (default `./post-detail-table-misses.json`; `POST_DETAIL_TABLE` only)

If required value missing, CLI prompts interactively.

## How Request URLs Are Built

Path normalization removes leading/trailing `/`.

- Auth URL: `{BASE_URL}{AUTH}?expirationMinutes=10`
- API URL: `{BASE_URL}/{API}/{ENDPOINT}`

Example:

- `US=https://example.edu`
- `AUTH=/auth`
- `API=api`
- endpoint input `students`

Result:

- Auth: `https://example.edu/auth?expirationMinutes=10`
- API: `https://example.edu/api/students`

## Workflow: GET

1. Choose env.
2. Choose `GET`.
3. Enter endpoint if not passed.
4. Optional `--api-version` modifies headers.

When `--api-version` exists, headers include:

- `accept: application/vnd.hedtech.integration.v{version}+json`
- `content-type: application/vnd.hedtech.integration.v{version}+json`

Without `--api-version`, only bearer auth header is sent.

Example:

```bash
yarn run cli --env US --method GET --endpoint students --api-version 16
```

## Workflow: POST

1. Choose env.
2. Choose `POST`.
3. Enter endpoint if not passed.
4. Provide the JSON body, one of two ways:
   - at the prompt (step 4 below), or
   - from a file with `--body-file` (no body prompt).

Body rules (same for both sources):

- Must be valid JSON.
- Object body: one `POST` request.
- Array body: sequential `POST` per item.
- Array items must be plain objects.

Batch mode prints per-item status plus failure summary with identifiers (`id`, `guid`, `code`, `name`, `externalId` when present).

### POST body at the prompt

The prompt reads a **single line** only, so it suits small one-line bodies. A multi-line/pretty-printed paste is consumed line by line and will not parse — use `--body-file` for those.

```bash
yarn run cli --env CA --method POST --endpoint students
```

Then paste one line at the `🧾 POST body` prompt, e.g.:

```json
{"name":"Demo Student","code":"D001"}
```

Invalid JSON at the prompt re-asks; an array containing a non-object fails immediately.

### POST body from a file (`--body-file`)

Recommended for large or formatted payloads. The file may span many lines; it is read after authentication and before any `POST` is sent. Paths are relative to the app folder (`apps/api-utils-cli/`) when run via the root `yarn run cli` scripts.

Sample single-object file, `payload.json`:

```json
{
  "name": "Demo Student",
  "code": "D001"
}
```

```bash
yarn run cli --env CA --method POST --endpoint students --body-file ./payload.json
```

Sample batch file, `payload.json`:

```json
[
  { "code": "A100", "name": "One" },
  { "code": "A101", "name": "Two" }
]
```

```bash
yarn run cli --env CA --method POST --endpoint students --body-file ./payload.json
```

Notes:

- `--body-file` is only supported for POST, PUT and POST_DETAIL_TABLE. With any other method the CLI fails before authenticating.
- File errors are terminal (no fallback to the prompt): fix the file and re-run.
  - Missing/unreadable: `Unable to read body file "<path>": ...`
  - Invalid or empty JSON: `Invalid JSON in body file "<path>": ...`
  - Array with a non-object item: `Array body: each element must be a plain JSON object`

## Workflow: POST DETAIL TABLE

Use this when each detail row must reference an existing Header record, and the Header reference field is not yet filled in the file.

Required inputs:

- `--endpoint`: detail endpoint the completed rows are posted to.
- `--header-endpoint`: header table endpoint read to resolve Headers.
- `--match-mappings`: comma-separated `detailField=headerField` pairs. The left name is read from each detail row; the right name is the corresponding field on the Header (used as the `criteria` key and for local re-verification). A bare field name (no `=`) means the same name on both sides. One matching pair of surrounding quotes around the whole value, an entry, or a field name is stripped.
- `--header-reference-field`: field on each detail row that receives the matched Header's `id`.
- `--body-file`: JSON file containing an **array** of detail objects. A single object is rejected; an empty array completes as a no-op. Missing flags are prompted for, in this order, before authentication.
- `--report-file` (optional): where unresolved rows are written. Default `./post-detail-table-misses.json`.

Worked example — detail file `body.json` (trimmed):

```json
[
  {
    "id": "00000000-0000-0000-0000-000000000000",
    "xregccrdMajrCode": "ENGL",
    "xregccrdId": "bdd81406-e001-4125-89f0-70cf538bfef2",
    "xregccrdProgram": "AS_ENGL_MA",
    "xregccrdCodeType": "CONCN",
    "xregccrdCodeStvmajr": "LIT",
    "xregccrdCodeProgram": "",
    "xregccrdHeaderId": ""
  },
  {
    "id": "00000000-0000-0000-0000-000000000000",
    "xregccrdMajrCode": "BSPM",
    "xregccrdId": "ddb5e128-dcf6-48d6-9dfd-5caac978363f",
    "xregccrdProgram": "BU_BSPM_BSB",
    "xregccrdCodeType": "FMAJR",
    "xregccrdCodeStvmajr": "ADIM",
    "xregccrdCodeProgram": "CA_ADIM_BA",
    "xregccrdHeaderId": ""
  }
]
```

The header table returns records like (other flag fields trimmed):

```json
[
  {
    "xregccrhMajrCode": "ENGL",
    "xregccrhProgram": "AS_ENGL_MA",
    "xregccrhAddConc": "Y",
    "xregccrhRequireConc": "Y",
    "id": "57d5ba69-f5b3-4d13-a3b0-ec704b8cbf9c"
  }
]
```

```bash
yarn run cli --env CA --method POST_DETAIL_TABLE --endpoint <detail-endpoint> --header-endpoint <header-endpoint> --match-mappings 'xregccrdMajrCode=xregccrhMajrCode,xregccrdProgram=xregccrhProgram' --header-reference-field xregccrdHeaderId --body-file ./body.json
```

**Shell quoting:** the single quotes around the `--match-mappings` value above are shell syntax — they keep the commas in one argument and are not part of the value the CLI receives. At the interactive prompt, enter the pairs with no surrounding quotes: `xregccrdMajrCode=xregccrhMajrCode,xregccrdProgram=xregccrhProgram`. (Quotes typed around the whole value or an entry by mistake are stripped; unbalanced quotes are invalid.)

For the first row, the header lookup is `GET {BASE_URL}/{API}/<header-endpoint>?criteria={"xregccrhMajrCode":"ENGL","xregccrhProgram":"AS_ENGL_MA"}` (URL-encoded on the wire). A single matching record's `id` — `57d5ba69-f5b3-4d13-a3b0-ec704b8cbf9c` above — is written into `xregccrdHeaderId`, and the completed row is posted to the detail endpoint.

Flow:

1. Authenticate, then read the body file (file errors behave exactly as for POST `--body-file`).
2. For each distinct combination of mapped values, `GET {header-endpoint}?criteria={...}` keyed by Header field names, values copied verbatim from the detail fields (`--api-version` stamps these internal GETs when given; POSTs keep plain `application/json`). Identical combinations share one sequential GET — large files typically have far fewer distinct combinations than rows.
3. Returned records are re-verified locally: a Header matches only when, for **every** mapping, its Header field is present and exactly equal to the detail row's mapped field (same type and value — no case-folding or coercion). Mapped detail values must be scalars (string, number, boolean).
4. Exactly **one** verified Header with a usable `id` must match each row. That `id` fills the header reference field: absent/`null`/`""` (as in the sample) is filled, an already-equal value is kept, and a different pre-filled value makes the row a mismatch.
5. **Misses:** unresolved rows (missing/non-scalar mapped field, no matching Header, multiple matching Headers, matched Header without `id`, or conflicting pre-filled reference) are **not posted**. They are written to the report file — before any POST, so an unwritable report path aborts with nothing posted — the file is overwritten on each run that has misses and is not created on a clean run, and stdout prints a one-line summary (miss count + path). If no row resolves, there is no POST phase. Many rows may resolve to the same Header.
6. Resolved rows are batch-posted sequentially to `--endpoint` with the same per-item reporting and failure summary as POST batch mode. HTTP failures during this POST phase are reported there, not in the mismatch report.

A miss report looks like (detail fields trimmed):

```json
[
  {
    "index": 2,
    "detail": { "xregccrdMajrCode": "ZZZZ", "xregccrdProgram": "ZZ_ZZZZ_BA", "xregccrdHeaderId": "" },
    "reason": "no matching header",
    "criteria": { "xregccrhMajrCode": "ZZZZ", "xregccrhProgram": "ZZ_ZZZZ_BA" }
  }
]
```

Each entry carries the 1-based `index`, the original `detail` row, the `reason`, the attempted `criteria` (when a lookup was made), and `candidateIds` for multiple/id-less/conflicting matches. To retry only the misses, extract their `detail` objects into a new body file and re-run — resolved rows are not in the report, so they are not re-posted.

Header lookup responses accept the same shapes as DELETE ALL: a top-level array, or an `items`, `data`, `results`, or `records` array. A failed header lookup (network error or non-2xx, after the 401 retry below) aborts the run before anything is posted and writes no report, since the miss set is incomplete.

Long runs: the auth token is requested with a 10-minute lifetime, but on a 401 the CLI re-authenticates and retries that request once — this applies to header lookups and detail POSTs — so a large file does not need chunking just to fit the token lifetime. A second 401 behaves as usual (lookup: abort; POST: per-item batch failure).

## Workflow: DELETE by ID

1. Choose env.
2. Choose `DELETE_BY_ID`.
3. Enter endpoint.
4. Enter record id.

CLI sends:

- `DELETE {BASE_URL}/{API}/{ENDPOINT}/{id}`

Example:

```bash
yarn run cli --env CA --method DELETE_BY_ID --endpoint students
```

Then prompt asks for id.

## Workflow: DELETE ALL

Use only for test data.

Safety gates:

1. First yes/no confirmation before endpoint prompt.
2. Second yes/no confirmation after endpoint resolution.

Delete-all behavior:

1. `GET` collection URL.
2. Find records with `id` in:
	- top-level array
	- `items`, `data`, `results`, or `records` arrays
3. Delete records one by one via `DELETE {collection}/{id}`.
4. Report deleted count, skipped count, skipped object details.

If no records with `id` found, operation exits cleanly.

## Error Handling

CLI prints friendly errors with `❌ Error:` prefix.

Common errors:

- Missing `.env`
- Missing `KEY`
- Missing env URL (`CA`, `US`, `EU`)
- Invalid JSON body (prompt re-asks; `--body-file` content fails immediately)
- `Unable to read body file` / `Invalid JSON in body file` (`--body-file` path/content problems)
- `--body-file` used with a method other than POST or POST_DETAIL_TABLE
- `--header-endpoint`, `--match-mappings`, `--header-reference-field`, or `--report-file` used with a method other than POST_DETAIL_TABLE
- `POST_DETAIL_TABLE` body file containing a single object instead of an array, invalid/empty `--match-mappings`, or an unwritable `--report-file` path
- Auth response without token
- Non-2xx auth response

Token extraction accepts these auth response fields:

- `token`
- `access_token`
- `accessToken`
- `jwt`
- `bearer`

If auth payload itself is non-empty string, CLI uses it as token.

## Development

Build only:

```bash
yarn run build
```

Run built output directly:

```bash
yarn run start
```

Run tests (Vitest, Node runtime — no precompile step):

```bash
yarn run test
yarn run test:watch
```

Typecheck `src/` and `test/` (Vitest does not typecheck):

```bash
yarn run typecheck
```

## Troubleshooting

`Unable to read .env file`:

- Confirm `.env` exists at `apps/api-utils-cli/.env`.

`No URL defined for environment`:

- Add missing env key (`CA`, `US`, or `EU`).

`Missing KEY in .env`:

- Add `KEY=...`.

Auth fails with status code:

- Check base URL, `AUTH` path, key validity.
- Confirm API expects `authorization: Bearer <KEY>` for auth endpoint.

`Invalid JSON body`:

- Paste strict JSON (double quotes, no trailing commas).
- The prompt is single-line only — for multi-line or large bodies, save to a file and pass `--body-file`.

`Unable to read body file "<path>"`:

- Confirm the path exists and is readable; relative paths resolve against the app folder (`apps/api-utils-cli/`) when run via the root `yarn run cli` scripts.

`Invalid JSON in body file "<path>"`:

- Fix the file (strict JSON: double quotes, no trailing commas or comments; empty files count as invalid) and re-run. There is no prompt fallback for file errors.
- `--body-file` is read after authentication, so auth errors surface before file errors.

`--body-file is only supported for POST, PUT and POST_DETAIL_TABLE`:

- Remove `--body-file`, or use `--method POST`, `--method PUT`, or `--method POST_DETAIL_TABLE`.

`--header-endpoint is only supported for POST_DETAIL_TABLE` (same shape for `--match-mappings`, `--header-reference-field`, `--report-file`):

- Remove the flag, or use `--method POST_DETAIL_TABLE`.

`N detail object(s) could not be resolved; nothing was posted for them. Report written to <path>`:

- Resolved rows were still posted; only the listed rows were skipped. The report file lists each unresolved row with its reason (`no matching header`, `multiple matching headers (N)`, `matched header has no id`, a missing/non-scalar mapped field, or a conflicting pre-filled header reference field).
- Fix the body file (mapped values, reference field) or the header table, extract the `detail` objects from the report into a new body file, and re-run to post just the missed rows.

`Unable to write detail miss report "<path>"`:

- The report is written before any POST, so nothing was posted. Point `--report-file` at a writable path (parent directory must exist) and re-run.
