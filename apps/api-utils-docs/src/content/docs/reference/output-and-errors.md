---
title: Output and errors
description: Report formats, the CliError model, per-Method 401-retry behavior, and why the exit code is almost always 0.
---

## Output channels and formats

There are no tables and no machine-readable/JSON output mode. Everything is
emoji-prefixed human text: normal output to **stdout**, top-level errors to
**stderr**.

Per-request reports are two-space pretty JSON of the response body (raw text
if unparseable, `null` if empty):

```text
📥 GET {url}
Status: {status}
{body}

📤 POST {url}
Status: {status}
{body}

📤 PUT {url}
Status: {status}
{body}

🗑️ DELETE {url}
Status: {status}
{body}
```

Batch and delete-all failure details are pretty JSON under
`⚠️ Failed records:` / `⚠️ Skipped objects:`. The only file output is the
`POST_DETAIL_TABLE` [Miss report](../match-mappings/#the-miss-report).

Authentication brackets every run:

```text
🔐  Authenticating against {baseUrl}...
✅ Auth successful.
```

## Errors: the CliError model

All handled errors are a single tagged type, `CliError`, carrying a
`message`. The top level catches it and prints to stderr:

```text
❌ Error: {message}
```

Typical messages: `Unable to read .env file: ...`,
`No URL defined for environment "{env}" in .env`, `Missing KEY in .env`,
`Auth failed with status {status}: {body}`,
`Auth response did not include a token`, `Endpoint must not be empty`,
`Not authenticated`, `Request failed for {url}: ...`, plus the
flag-guard, body-file, and header-lookup messages documented on the
[guide](../../guides/get/) and [reference](../cli/) pages.

### HTTP status vs error — per Method

A non-`2xx` HTTP status is an **error only** in three places: authentication,
the `DELETE_ALL` initial load, and `POST_DETAIL_TABLE` header lookups.
Everywhere else it is merely logged with its body:

| Situation | Non-`2xx` behavior |
| :-- | :-- |
| Auth | Fatal `CliError` |
| `GET` | Logged (`Status:` line) |
| `POST` single / batch item | Logged; batch collects a failure entry and continues |
| `PUT` single | Logged; a body without a usable `id` is a fatal `CliError` before any request |
| `PUT` batch item | Logged; batch collects a failure entry and continues (missing-id items are skipped and recorded, no request sent) |
| `DELETE_BY_ID` | Logged |
| `DELETE_ALL` initial load | Fatal `CliError` |
| `DELETE_ALL` per-record delete | Record skipped with reason `HTTP {status}` |
| `POST_DETAIL_TABLE` header lookup | Fatal `CliError` (after 401 retry), aborts before any POST, no miss report |
| `POST_DETAIL_TABLE` POST phase | As POST batch; **not** added to the miss report |

## Exit codes — read this before scripting

**Handled runs exit `0`, including failures.** `CliError`s are caught inside
the command and logged; there is no `process.exit`/`process.exitCode` in the
CLI source. Verified behavior:

| Outcome | Exit code |
| :-- | :-- |
| Successful run | `0` |
| `--help` / `--version` | `0` |
| `CliError` (missing `.env`, bad flag combination, auth failure, …) | `0` |
| User cancels `DELETE_ALL` | `0` |
| Batch POST with failed items | `0` |
| Batch PUT with failed or skipped items | `0` |
| `POST_DETAIL_TABLE` with misses | `0` |

Only an unhandled defect (a bug, not a `CliError`) would propagate through
the runtime and produce a non-zero exit; none are part of the documented
surface.

**Practical consequence:** never gate scripts on `$?`. Gate on output —
look for `❌ Error:`, `⚠️ Batch POST finished with`, `⚠️ Skipped objects:`,
the `Status:` lines, or the Miss report file. This is a known limitation,
documented on the [troubleshooting page](../../concepts/troubleshooting/).

## 401 retry matrix

Re-authenticate and retry **once** on a `401`, or not:

| Request | Retries once on 401? |
| :-- | :-- |
| `POST` (single and each batch item) | ✓ |
| `PUT` (single and each batch item) | ✓ |
| `POST_DETAIL_TABLE` header lookups (`getByCriteria`) | ✓ |
| `GET` | ✗ |
| `DELETE_BY_ID` | ✗ |
| All of `DELETE_ALL` (load + deletes) | ✗ |

If the retry also returns `401`, normal per-Method handling applies (logged
status, batch failure entry, or fatal lookup error).

## Prompt-loop warnings

Not errors — printed to stdout, then the prompt repeats:

```text
⚠️ Value cannot be empty.
⚠️ Invalid JSON, try again.
⚠️ Please answer yes or no.
⚠️ {reason}        (invalid match mappings / header reference field at a prompt)
```
