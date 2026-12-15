## Effect API CLI User Guide

Command-line tool for authenticated API calls across CA, US, EU environments.

## Overview

Use this CLI to:

- Authenticate against target environment using API key from `.env`
- Run `GET` requests
- Run `POST` requests with JSON body (single object or array batch) — pasted at the prompt, or loaded from a file with `--body-file`
- Delete one record by id
- Delete all records from test table with double confirmation

Built with Effect v4 (`effect`, `@effect/platform-node`).

## Prerequisites

- Node.js 24 (see `.nvmrc`; Effect v4 requires Node ≥22.19)
- Yarn 4 (via Corepack; see `packageManager` in `package.json`)
- Valid API key and base URLs for each environment

## Install

```bash
yarn install
```

## Configure `.env`

Create `.env` at project root:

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

Executable command name: `effect-api-cli`

```bash
node dist/index.js --env <CA|US|EU> --method <GET|POST|DELETE_BY_ID|DELETE_ALL> [--endpoint <path>] [--api-version <version>] [--body-file <path>]
```

Options:

- `--env`, `-e`: target env (`CA`, `US`, `EU`)
- `--method`, `-m`: action (`GET`, `POST`, `DELETE_BY_ID`, `DELETE_ALL`)
- `--endpoint`, `-p`: sub-endpoint after `/api` (or custom `API` value)
- `--api-version`, `-V`: optional version used only for `GET` vendor media type
- `--body-file`: path to a JSON file used as the `POST` body (POST only; without it, the body is prompted for)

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
yarn run cli -- --env US --method GET --endpoint students --api-version 16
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
yarn run cli -- --env CA --method POST --endpoint students
```

Then paste one line at the `🧾 POST body` prompt, e.g.:

```json
{"name":"Demo Student","code":"D001"}
```

Invalid JSON at the prompt re-asks; an array containing a non-object fails immediately.

### POST body from a file (`--body-file`)

Recommended for large or formatted payloads. The file may span many lines; it is read after authentication and before any `POST` is sent. Paths are relative to the directory you run the command from.

Sample single-object file, `payload.json`:

```json
{
  "name": "Demo Student",
  "code": "D001"
}
```

```bash
yarn run cli -- --env CA --method POST --endpoint students --body-file ./payload.json
```

Sample batch file, `payload.json`:

```json
[
  { "code": "A100", "name": "One" },
  { "code": "A101", "name": "Two" }
]
```

```bash
yarn run cli -- --env CA --method POST --endpoint students --body-file ./payload.json
```

Notes:

- `--body-file` is POST-only. With any other method the CLI fails before authenticating.
- File errors are terminal (no fallback to the prompt): fix the file and re-run.
  - Missing/unreadable: `Unable to read body file "<path>": ...`
  - Invalid or empty JSON: `Invalid JSON in body file "<path>": ...`
  - Array with a non-object item: `Array body: each element must be a plain JSON object`

## Workflow: DELETE by ID

1. Choose env.
2. Choose `DELETE_BY_ID`.
3. Enter endpoint.
4. Enter record id.

CLI sends:

- `DELETE {BASE_URL}/{API}/{ENDPOINT}/{id}`

Example:

```bash
yarn run cli -- --env CA --method DELETE_BY_ID --endpoint students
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
- `--body-file` used with a non-POST method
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

## Troubleshooting

`Unable to read .env file`:

- Confirm `.env` exists at project root.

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

- Confirm the path exists and is readable; relative paths resolve against the directory you run the command from.

`Invalid JSON in body file "<path>"`:

- Fix the file (strict JSON: double quotes, no trailing commas or comments; empty files count as invalid) and re-run. There is no prompt fallback for file errors.
- `--body-file` is read after authentication, so auth errors surface before file errors.

`--body-file is only supported for POST`:

- Remove `--body-file`, or use `--method POST`.
