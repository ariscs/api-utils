# PUT Method for api-utils-cli — Design

Date: 2026-12-17
Status: Approved

## Intent and why

The target API only accepts PUT for updates. The CLI can create (POST),
read (GET, POST_DETAIL_TABLE header lookups), and delete (DELETE_BY_ID,
DELETE_ALL), but has no way to update an existing record. This adds a
`PUT` Method that PUTs a single object or a bulk array, taking the `id`
for the URL from each object itself.

## Goals

- New `PUT` Method, selectable by `--method PUT` and by the interactive
  method prompt.
- Body resolution mirrors POST exactly: one-line JSON prompt, or
  `--body-file`; a single object is one PUT, a JSON array of objects is a
  bulk PUT (sequential, one request per item).
- URL per item: `PUT {baseUrl}/{apiPath}/{endpoint}/{id}` where `id` is
  the object's `id` field, `encodeURIComponent`-escaped. The body is sent
  unchanged, including the `id` field.
- Headers mirror POST: Bearer auth, `accept: application/json`,
  `content-type: application/json`. `--api-version` is ignored, as for POST.
- Per-item report and progress logging, and a failure summary at the end
  of a bulk run carrying index, identifier, item, and response body —
  the same shape as batch POST failures.
- 401 handling mirrors POST: re-authenticate and retry once per request.
- `--body-file` is accepted for PUT; the flag guard's error message names
  all three body-taking Methods.

## Missing or unusable id

A usable `id` is a non-empty string or a number, read from the object's
literal `id` field. Anything else (absent, empty string, boolean, null,
nested value) is unusable.

- Single PUT: fails with a `CliError` before any request is sent, with a
  message stating the body must be a JSON object with a usable `id`.
- Bulk PUT: the item is skipped — no request sent — and recorded in the
  failure summary with a reason (no usable id); the remaining items
  continue. HTTP failures behave the same way, per batch-POST philosophy.
- An empty array bulk sends nothing and completes successfully, as POST
  batch does.

## Non-goals and anti-goals

- No PATCH and no GraphQL (deferred; GraphQL may be brainstormed later
  as a separate capability).
- No prompted separate id (unlike DELETE_BY_ID): the id comes from the
  object, for single and bulk alike.
- No configurable id-field flag; `id` is hardcoded. Revisit only if a
  table turns out to key on another field.
- No stripping of `id` from the request body, no failure report file,
  no confirmation prompt (POST has none; only DELETE_ALL does).
- Anti-goal: touching POST behaviour. POST paths, messages, and tests
  stay as they are.

## Constraints

- Mirror the existing POST seams: `classify`/`readBodyFile` body handling,
  `doPost`-style 401 retry, sequential batch loop, identifier extraction
  (`id`, `guid`, `code`, `name`, `externalId`) for failure entries.
- Codebase style: Effect generators, `CliError` failures, messages
  centralised in `src/utils/messages.ts`, types centralised in
  `src/types/index.ts`.
- HTTP failures are logged, never raised; handled runs still exit 0 with
  the failure summary in stdout, consistent with every other Method.

## Approaches considered

- **A. Mirror POST as a new `put` method (picked).** New
  `src/methods/put/` handler and body resolver, `put`/`putBatch` on the
  API client beside `post`/`postBatch`, PUT-worded messages beside the
  POST ones. Smallest risk; duplication is acceptable at this size.
- **B. Shared write engine.** Refactor POST and PUT onto one
  verb-parameterised path. Less duplication, but touches working POST
  code, tests, and docs — bigger diff, rejected for now.
- **C. Prompted-id PUT.** Prompt for the id like DELETE_BY_ID, then the
  body. Dropped: does not meet the id-in-object requirement, especially
  for bulk.

## How it is built (touch points)

- `src/types/index.ts`: add `"PUT"` to `Method`; add `put` and
  `putBatch` to `ApiClient`; add batch outcome/failure types mirroring
  the POST ones, with a way to record no-request failures (missing id).
- `src/api-client.ts`: `doPut` mirroring `doPost` (request with JSON
  body, 401 re-auth retry once); `put` extracts the id and fails before
  any request when unusable; `putBatch` loops sequentially, builds the
  per-item URL from the item's id, skips-and-records unusable ids,
  collects HTTP failures, and returns the outcome.
- `src/methods/put/handler.ts` and `body.ts`: mirror the POST pair —
  resolve the body (prompt or file), classify single vs batch, dispatch
  to `client.put` or `client.putBatch`, print the failure summary and
  completion line for batch.
- `src/functions/run-api-command.ts`: prompt choice for PUT, `--body-file`
  guard extended to PUT, explicit PUT dispatch before the POST fallback.
- `src/index.ts`: `"PUT"` in the `--method` literals and description.
- `src/utils/messages.ts`: PUT posting/report/batch/completion messages
  mirroring the POST wording; POST messages unchanged.
- Tests: `test/api-client.test.ts` gains a `put` suite — single PUT URL
  (including encoded id), method, headers, and body; missing-id single
  sends nothing and fails; batch PUTs each item to its own id URL in
  order; batch continues past an HTTP failure; missing-id batch item is
  skipped, reported, and sends no request; 401 retries once.
- Docs: add a PUT guide under `apps/api-utils-docs` mirroring the POST
  guide, and update every place that enumerates the Methods (CLI
  reference, glossaries, README) — find them by searching for
  `DELETE_BY_ID`.

## Left to the builder

- Exact failure-entry representation for no-request (missing id) items
  and exact message/error wording, following the POST precedents.
- Whether `putBatch` reads a fresh token per item instead of capturing
  one before the loop (POST batch's known stale-token quirk); either is
  acceptable if tests pin the chosen behaviour.
- Prompt choice label/emoji for PUT in the method select.
