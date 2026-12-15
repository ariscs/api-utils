## Effect API CLI User Guide

Command-line tool for authenticated API calls across CA, US, EU environments.

## Overview

Use this CLI to:

- Authenticate against target environment using API key from `.env`
- Run `GET` requests
- Run `POST` requests with JSON body (single object or array batch)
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
node dist/index.js --env <CA|US|EU> --method <GET|POST|DELETE_BY_ID|DELETE_ALL> [--endpoint <path>] [--api-version <version>]
```

Options:

- `--env`, `-e`: target env (`CA`, `US`, `EU`)
- `--method`, `-m`: action (`GET`, `POST`, `DELETE_BY_ID`, `DELETE_ALL`)
- `--endpoint`, `-p`: sub-endpoint after `/api` (or custom `API` value)
- `--api-version`, `-V`: optional version used only for `GET` vendor media type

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
4. Enter JSON body in prompt.

Body rules:

- Must be valid JSON.
- Object body: one `POST` request.
- Array body: sequential `POST` per item.
- Array items must be plain objects.

Example single object:

```json
{"name":"Demo Student","code":"D001"}
```

Example array batch:

```json
[{"code":"A100","name":"One"},{"code":"A101","name":"Two"}]
```

Batch mode prints per-item status plus failure summary with identifiers (`id`, `guid`, `code`, `name`, `externalId` when present).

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
- Invalid JSON body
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
