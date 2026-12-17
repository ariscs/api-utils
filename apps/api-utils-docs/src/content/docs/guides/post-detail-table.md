---
title: POST_DETAIL_TABLE — Post details with header references
description: For each Detail row, find its matching Header, fill the Header reference field, post the completed rows, and write unresolved rows to a miss report.
---

## What it does

`POST_DETAIL_TABLE` bridges two tables. You supply a JSON file of **Detail**
rows; for each row it finds the single **Header** that the row references,
copies that Header's `id` into a **Header reference field** on the row, and
posts the completed rows to the detail endpoint. Rows it cannot resolve are
**not** posted — they are written to a **Miss report** file before anything
is posted.

The [Match mappings reference](../../reference/match-mappings/) covers the
mapping grammar and every resolution outcome in detail; this page is the
end-to-end walkthrough.

## Worked example

Suppose Headers live at `headers` and Details at `details`. A Header looks
like:

```json
{ "id": 77, "code": "A1", "term": "2026FA" }
```

And your detail file `details.json` contains rows that reference a Header by
code and term:

```json
[
  { "student": "s-1", "code": "A1", "term": "2026FA", "amount": 100 },
  { "student": "s-2", "code": "ZZ", "term": "2026FA", "amount": 50 }
]
```

Run:

```bash
yarn cli -- --env CA --method POST_DETAIL_TABLE \
  --endpoint details \
  --header-endpoint headers \
  --match-mappings "code,term" \
  --header-reference-field headerId \
  --body-file ./details.json
```

`--match-mappings "code,term"` is the bare-name form: each name pairs a
Detail field with the Header field of the same name. Use `detailField=headerField`
pairs (e.g. `"detailCode=code,detailTerm=term"`) when the names differ.

What happens:

1. The first row's criteria `{ "code": "A1", "term": "2026FA" }` matches the
   Header above (verified locally, strict equality), so the completed row
   posted to `details` is
   `{ "student": "s-1", "code": "A1", "term": "2026FA", "amount": 100, "headerId": 77 }`.
   The id is copied verbatim, type preserved.
2. The second row matches no Header, so it is not posted. It lands in
   `./post-detail-table-misses.json` (the default `--report-file`):

   ```json
   [
     {
       "index": 2,
       "detail": { "student": "s-2", "code": "ZZ", "term": "2026FA", "amount": 50 },
       "reason": "no matching header",
       "criteria": { "code": "ZZ", "term": "2026FA" }
     }
   ]
   ```

## Inputs

```bash
yarn cli -- --env CA --method POST_DETAIL_TABLE \
  --endpoint details --header-endpoint headers \
  --match-mappings "code=code,term=term" \
  --header-reference-field headerId \
  --body-file ./details.json [--report-file ./misses.json] [--api-version {version}]
```

| Input | Flag | If omitted | Resolved |
| :-- | :-- | :-- | :-- |
| **Environment** | `--env` / `-e` | Selection prompt | before Method prompt |
| Sub-endpoint (detail target) | `--endpoint` / `-p` | Prompt `🛣️  API sub-endpoint (after /api): ` | before auth |
| Header endpoint | `--header-endpoint` | Prompt `🛣️  Header API sub-endpoint (after /api): ` | before auth |
| Match mappings | `--match-mappings` | Prompt loop `🔗 Match mappings (detailField=headerField, …): ` | before auth |
| Header reference field | `--header-reference-field` | Prompt loop `🆔 Header reference field: ` | before auth |
| Detail body file | `--body-file` | Prompt `🧾 Body JSON file path: ` | before auth |
| Miss report path | `--report-file` | **Never prompted** — default `./post-detail-table-misses.json` | before auth |
| API version | `--api-version` / `-V` | Never prompted | applies to header lookups only |

All of the Detail-table inputs are resolved in the order above, **before**
authentication. Invalid values behave asymmetrically:

- Given as a **flag**, an invalid `--match-mappings` or
  `--header-reference-field` is immediately fatal
  (`❌ Error: invalid match mapping "...": ...`).
- Typed at a **prompt**, the reason is printed as `⚠️ {reason}` and you are
  re-asked, until valid.

The body file itself is read after authentication (inside the handler);
read/parse errors are fatal then. It must contain a JSON **array of objects**:

- Non-array → `❌ Error: POST_DETAIL_TABLE body file "{path}" must contain a JSON array of detail objects`
- Non-object element → `❌ Error: Array body: each element must be a plain JSON object`
- Empty array `[]` → logs `✅ All POST operations finished.` and returns —
  no lookups, no report, no posts.

## Run flow and HTTP behavior

1. **Build criteria per row.** For each mapping, the Detail field must exist
   and be a scalar (`string`/`number`/`boolean`; `null`, object, and array are
   rejected). Criteria are keyed by **Header** field name and deduplicated by
   exact JSON — `101` and `"101"` are different criteria.
2. **Look up Headers.** One sequential
   `GET {header collection}?criteria={url-encoded JSON}` per distinct
   criteria, authenticated. `--api-version` applies here (vendor media-type
   headers, as in [GET](../get/)); the eventual POSTs stay plain
   `application/json`. A `401` triggers one re-authentication and retry.
   A non-`2xx` after that is fatal
   (`❌ Error: Failed to load headers for criteria lookup. Status {status}: {body}`)
   and aborts the whole run before any POST — and **no miss report is written**.
3. **Verify locally and resolve.** Returned records are filtered by strict
   (`===`, type- and case-sensitive) equality on every criteria field, then
   each row resolves to exactly one outcome (see
   [Match mappings](../../reference/match-mappings/#resolution-outcomes)).
4. **Write the miss report first.** If any row failed, the
   [Miss report](../../reference/match-mappings/#the-miss-report) is written
   (pretty JSON array + trailing newline; parent directory must exist)
   **before any POST**. A write failure is fatal and nothing is posted.
5. **Post completed rows.** With exactly the same sequential batch semantics
   and output as [POST](../post/) batch mode, ending with
   `✅ All POST operations finished.` HTTP POST failures are reported in the
   batch summary only — they are **not** added to the miss report.

Progress output looks like:

```text
🔗 Resolving header for 2 detail object(s) (2 distinct header queries)...
🔗 [1/2] code="A1", term="2026FA" -> 1 matching header(s)
🔗 [2/2] code="ZZ", term="2026FA" -> 0 matching header(s)

⚠️ 1 detail object(s) could not be resolved; nothing was posted for them. Report written to ./post-detail-table-misses.json.
📦 Batch posting 1 item(s) to https://your-ca-base-url.example.invalid/api/details...
...
✅ All POST operations finished.
```

## Errors and edge cases

- **Stale miss report:** on a clean run (no failures) the report file is
  neither created nor deleted. A leftover `./post-detail-table-misses.json`
  from a previous run stays on disk — do not mistake it for this run's output.
  See [known limitations](../../concepts/troubleshooting/).
- A row whose Header reference field already holds the **correct** id passes
  through unchanged; a **conflicting** non-empty value (anything other than
  absent/`null`/`""`) is a resolution failure, not an overwrite.
- The exit code is `0` in every handled path — misses, POST failures, and
  even fatal `CliError`s. Scripts must inspect output/the miss report, not
  `$?`. See [Output and errors](../../reference/output-and-errors/).
