---
title: CLI flags
description: Every ApiUtilsCli flag and Effect CLI built-in — aliases, choices, prompt fallbacks, and compatibility guards.
---

There is exactly **one command**, `api-utils-cli` (version `1.0.0`). The six
**Methods** are values of `--method`, not subcommands. Every app flag is
optional: a missing value is prompted for inside the handler, with the two
exceptions noted below.

Full usage line:

```bash
node apps/api-utils-cli/dist/index.js --env <CA|US|EU> --method <GET|POST|PUT|POST_DETAIL_TABLE|DELETE_BY_ID|DELETE_ALL> \
  [--endpoint <path>] [--api-version <version>] [--body-file <path>] \
  [--header-endpoint <path>] [--match-mappings <mappings>] \
  [--header-reference-field <field>] [--report-file <path>]
```

## App flags

| Flag | Alias | Type / choices | Description (from `--help`) | Prompt if omitted |
| :-- | :-- | :-- | :-- | :-- |
| `--env` | `-e` | `CA` \| `US` \| `EU` | Target environment (CA \| US \| EU) | Selection `🌍 Choose environment:` |
| `--method` | `-m` | `GET`, `POST`, `PUT`, `POST_DETAIL_TABLE`, `DELETE_ALL`, `DELETE_BY_ID` | Action to run (…) | Selection `🧭 HTTP method:` |
| `--endpoint` | `-p` | string | API sub-endpoint appended after /api | `🛣️  API sub-endpoint (after /api): ` |
| `--api-version` | `-V` | string | Optional API version used for Hedtech vendor media type headers on GET | **Never** — no version headers |
| `--body-file` | — | string | Path to JSON file used as the POST or PUT body | `🧾 POST body (valid JSON): ` (POST) / `🧾 PUT body (valid JSON): ` (PUT) / `🧾 Body JSON file path: ` (POST_DETAIL_TABLE) |
| `--header-endpoint` | — | string | Header table API sub-endpoint read by POST_DETAIL_TABLE | `🛣️  Header API sub-endpoint (after /api): ` |
| `--match-mappings` | — | string | Comma-separated detailField=headerField mappings (POST_DETAIL_TABLE only) | `🔗 Match mappings (detailField=headerField, …): ` |
| `--header-reference-field` | — | string | Detail field filled with the matched header id (POST_DETAIL_TABLE only) | `🆔 Header reference field: ` |
| `--report-file` | — | string | Path of the POST_DETAIL_TABLE mismatch report (default ./post-detail-table-misses.json) | **Never** — `./post-detail-table-misses.json` |

Notes:

- `-V` (capital) is `--api-version`; `-v` (lowercase) is the built-in
  `--version`.
- Invalid `--env`/`--method` literals are rejected by flag parsing before
  the handler runs.
- `--endpoint ""` (empty string) counts as *provided*: it skips the prompt
  and later fails post-auth with `❌ Error: Endpoint must not be empty`.
  Same pattern for other empty flag values — they bypass prompts by design
  of `Option` presence, not by value.
- `DELETE_BY_ID`'s record id has **no flag at all** — it is always prompted:
  `🆔 Record id to delete: ` (after auth).

### Selection prompts

`🌍 Choose environment:` offers `Canada (CA)`, `United States (US)`,
`Europe (EU)`. `🧭 HTTP method:` offers:

```text
📥 GET  - Retrieve data
📤 POST - Send data
✏️  PUT  - Update existing data
🔗 POST DETAIL TABLE - Fill header reference, then post details
🗑️  DELETE BY ID - Delete one record by id
🗑️  DELETE-ALL - Delete every record from a test table
```

(The list renders the last one with a hyphen, `DELETE-ALL`; the flag value is
`DELETE_ALL`.)

## Compatibility guards

Checked before authentication, first violation reported, in this order:

- `--body-file` with a Method other than `POST`/`PUT`/`POST_DETAIL_TABLE` →
  `❌ Error: --body-file is only supported for POST, PUT and POST_DETAIL_TABLE (got {method})`
- Any of `--header-endpoint`, `--match-mappings`, `--header-reference-field`,
  `--report-file` (checked in that order) with a Method other than
  `POST_DETAIL_TABLE` →
  `❌ Error: --{flag} is only supported for POST_DETAIL_TABLE (got {method})`

## Built-in flags (Effect CLI)

Provided by the underlying framework, not defined by ApiUtilsCli:

| Flag | Purpose |
| :-- | :-- |
| `--help`, `-h` | Print help for the command |
| `--version`, `-v` | Print `api-utils-cli` version `1.0.0` |
| `--wizard` | Start wizard mode for a command (what `yarn wizard` runs) |
| `--completions <bash\|zsh\|fish\|powershell\|sh\|pwsh>` | Emit shell completions |
| `--log-level <...>` | Set the Effect log level |

## Prompt behavior (all prompts)

- Line prompts trim input and read through the terminal service.
- Empty answers print `⚠️ Value cannot be empty.` and re-ask (this includes
  the JSON and confirmation prompts).
- JSON prompt: `JSON.parse` failure prints `⚠️ Invalid JSON, try again.` and
  re-asks. **Single line only** — multi-line bodies belong in `--body-file`.
- Confirmations accept `yes`/`y`/`no`/`n` (trimmed, case-insensitive);
  anything else prints `⚠️ Please answer yes or no.` and re-asks.
- Read failures → `❌ Error: Failed to read input: ...`.

For the exact prompt strings per Method, see the individual
[guides](../../guides/get/). For what happens when things go wrong, see
[Output and errors](../output-and-errors/).
