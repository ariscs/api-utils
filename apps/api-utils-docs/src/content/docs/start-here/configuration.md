---
title: Configuration
description: The .env file ApiUtilsCli reads — keys, required values, parser rules, and precedence with flags and prompts.
---

In glossary terms, **Configuration** is the validated settings for one
**Environment**: base URL, auth path, API path, and key. ApiUtilsCli builds it
from a `.env` file in the current working directory — there is no environment
variable override and no other config file.

## The `.env` file

Copy `apps/api-utils-cli/.env.example` to `.env` and fill in real values. The
parser (`parseDotEnv` in `apps/api-utils-cli/src/config.ts`) is deliberately
simple and hand-written:

- One `KEY=value` pair per line; the key is everything before the **first**
  `=`, the value is the remainder of the line (so `=` inside values is kept).
- Lines are trimmed; blank lines and lines starting with `#` are ignored, as
  are lines with no `=` (or `=` as the first character).
- Later duplicate keys overwrite earlier ones.
- No quote stripping, no inline-comment stripping, no `export ` prefix
  handling. Keys are case-sensitive.

## Keys

| Key | Required | Used as |
| :-- | :-- | :-- |
| `CA` | Only when the selected **Environment** is CA | Base URL for CA |
| `US` | Only when the selected **Environment** is US | Base URL for US |
| `EU` | Only when the selected **Environment** is EU | Base URL for EU |
| `KEY` | **Always** | Bearer key sent to the auth endpoint |
| `AUTH` | Optional, default `/auth` | Auth path appended to the base URL |
| `API` | Optional, default `api` | API root segment |

Example `.env` (placeholder values only):

```dotenv
CA=https://your-ca-base-url.example.invalid
US=https://your-us-base-url.example.invalid
EU=https://your-eu-base-url.example.invalid
KEY=your-api-key
#AUTH=/auth
#API=api
```

Rules and failure modes:

- Missing or empty URL for the selected Environment →
  `❌ Error: No URL defined for environment "CA" in .env` (with your code).
- Missing or empty `KEY` → `❌ Error: Missing KEY in .env`.
- Unreadable/missing `.env` file →
  `❌ Error: Unable to read .env file: ...`.
- `AUTH` and `API` fall back to their defaults only when the key is **absent**.
  A present-but-empty value (`AUTH=`) is kept as-is, not defaulted — see
  [Troubleshooting and known limitations](../../concepts/troubleshooting/).

Resulting URLs are assembled as:

- Auth: `POST {baseUrl}{authPath}?expirationMinutes=10` — e.g.
  `https://…/auth?expirationMinutes=10` with the default `AUTH`.
- Collection: `{baseUrl}/{apiPath}/{endpoint}` — e.g.
  `https://…/api/your-endpoint` with the default `API=api`.

Leading/trailing slashes on path parts are normalized away, and a trailing
slash on the base URL is stripped, so `API=/api/` and `API=api` produce the
same collection URL.

## Precedence: flag > prompt, `.env` underneath

Two different layers, do not confuse them:

1. **CLI inputs** (`--env`, `--method`, `--endpoint`, `POST_DETAIL_TABLE`
   inputs, `--body-file`): a flag value always wins; a missing flag falls back
   to an interactive prompt. `--api-version` and `--report-file` are the two
   exceptions that are never prompted — they fall back to their defaults
   (no version headers / `./post-detail-table-misses.json`).
2. **Configuration** (base URL, auth path, API path, key): comes **only** from
   `.env`. Shell environment variables are never read.

One consequence: `.env` is loaded after the Environment is known but **before**
the Method prompt, so a missing `KEY` fails before you are asked anything else.

:::note[Prompt text says "/api" regardless]
The endpoint prompts and the `DELETE_ALL` final confirmation say "after /api"
and print `/api/{endpoint}` even when you customized `API`. URL building itself
always uses the configured `API` value; only the wording is hardcoded. See
[known limitations](../../concepts/troubleshooting/).
:::
