---
title: Match mappings
description: The --match-mappings grammar, criteria building, resolution outcomes, and the miss report shape for POST_DETAIL_TABLE.
---

A **Match mapping** pairs one **Detail** field with the corresponding
**Header** field whose equal values identify the **Header** a **Detail**
references. This page is the complete grammar and semantics used by
`POST_DETAIL_TABLE`; see the [guide](../../guides/post-detail-table/) for an
end-to-end example.

## Grammar

`--match-mappings` is a comma-separated list of entries:

```text
detailField=headerField, otherDetailField=otherHeaderField
code, term            # bare names: both sides equal
"code=code, term=term"  # one matching quote pair may wrap the whole value
```

Rules (`parseMatchMappings` in `src/methods/post-detail-table/detail-table.ts`):

- Split on `,`, trim each entry, drop empties. No entries at all →
  invalid: `no match mappings provided`.
- Entry forms:
  - `detailField=headerField` — spaces around `=` are trimmed.
  - a bare name — means `detailField=headerField` with both sides equal.
  - Anything else (empty side, more than one `=`) → invalid:
    `invalid match mapping "{token}": expected detailField=headerField or a single field name`.
- Quoting: one matching surrounding quote pair (`"` or `'`) may wrap the
  whole value, a whole entry, or an individual field name. Field names are
  sanitized (`sanitizeFieldName`): trim, strip one matching pair, then the
  name must be non-empty and contain **no** `"`/`'` anywhere. Unbalanced or
  residual quotes are invalid.
- Exact duplicate mappings are silently deduplicated.
- Two mappings targeting the same `headerField` → invalid:
  `duplicate header field "{headerField}" in match mappings`.
  One `detailField` **may** map to several different `headerField`s.

`--header-reference-field` uses the same field-name sanitization; invalid →
`invalid header reference field "{raw}": expected a single field name`.

Invalid flag values are fatal immediately; invalid prompt answers print
`⚠️ {reason}` and re-ask. See the
[guide](../../guides/post-detail-table/#inputs) for why.

## Building criteria

For each Detail row, one criteria object is built:

- For each mapping, the Detail field must exist on the row
  (`Object.hasOwn`) — otherwise the row is ineligible:
  `missing detail field "{field}"`.
- The value must be a scalar (`string`, `number`, or `boolean`). `null`,
  objects, and arrays make the row ineligible:
  `detail field "{field}" is not a scalar value`.
- Criteria are keyed by **Header** field name, values taken verbatim
  (type preserved: `101` ≠ `"101"`).
- Rows are deduplicated for lookup purposes by `JSON.stringify(criteria)`;
  insertion order is preserved, and each distinct criteria triggers exactly
  one Header query.

## Resolution outcomes

After fetching, returned Header records are **verified locally**: a record
matches only if every criteria field is strictly `===` to the criteria value
(type- and case-sensitive; a missing field never matches). Each row then gets
exactly one outcome:

| Outcome | `reason` in the Miss report | `criteria` | `candidateIds` |
| :-- | :-- | :-- | :-- |
| Ineligible criteria (missing/non-scalar field) | the build reason above | — | — |
| 0 verified records | `no matching header` | ✓ | — |
| More than 1 verified record | `multiple matching headers ({n})` | ✓ | ✓ (each verified record's usable id, or `null`) |
| Exactly 1, but its `id` unusable (not a non-empty string or a number) | `matched header has no id` | ✓ | `[null]` |
| Reference field already holds a different non-empty value | `header reference field "{field}" already has a conflicting value` | ✓ | `[{headerId}]` |
| Resolved | — (posted) | — | — |

"Non-empty" for an existing reference-field value means other than absent,
`null`, or `""`. Holding the correct id is fine and posts unchanged. A
resolved row is `{...detail, [headerReferenceField]: headerId}` — a shallow
copy, id verbatim with its type preserved.

## The Miss report

Written to `--report-file` (default `./post-detail-table-misses.json`)
**before any POST**, only when at least one row failed. Format: a JSON array
pretty-printed with two-space indent plus a trailing newline. The parent
directory must exist; an unwritable path is fatal
(`❌ Error: Unable to write detail miss report "{path}": ...`) and nothing is
posted.

Each entry is a `DetailResolutionFailure`:

```json
{
  "index": 2,
  "detail": { "student": "s-2", "code": "ZZ", "term": "2026FA", "amount": 50 },
  "reason": "no matching header",
  "criteria": { "code": "ZZ", "term": "2026FA" },
  "candidateIds": [77]
}
```

- `index` — 1-based position of the row in the input file.
- `detail` — the original row, unmodified.
- `reason` — one of the outcome strings above.
- `criteria` / `candidateIds` — present only when the outcome carries them
  (omitted entirely when undefined, never written as `null` placeholders).

On a clean run the report is not created **and not deleted** — a stale file
from a previous run remains. HTTP POST failures after resolution are *not*
added to the Miss report; they appear only in the batch failure summary.

## Header lookup request

`GET {baseUrl}/{apiPath}/{headerEndpoint}?criteria={encodeURIComponent(JSON.stringify(criteria))}`
— for example
`GET https://…/api/headers?criteria=%7B%22code%22%3A%22A1%22%7D`.
`--api-version` applies to these lookups only; `--endpoint` POSTs always use
plain `application/json`.
