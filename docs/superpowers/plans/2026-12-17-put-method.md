# PUT Method Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `PUT` Method to api-utils-cli that updates one record or a bulk array, taking each object's `id` field to build the per-item URL.

**Architecture:** Mirror POST (approved Approach A): a new `src/methods/put/` handler + body resolver reusing `classify`/`readBodyFile`, and `put`/`putBatch` on the API client beside `post`/`postBatch` with a `doPut` mirroring `doPost` (401 re-auth retry once). POST code, messages, and tests stay untouched.

**Tech Stack:** TypeScript (ESM, `.js` import suffixes, tab indentation), effect 4.2.1 (`Effect.gen`, `HttpClientRequest.make("PUT")`), vitest 5.1.2. Package manager: Yarn 4 (`yarn.lock` at repo root; run from `apps/api-utils-cli`). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-put-method-design.md`

## Global Constraints

- Method literal is exactly `"PUT"`; prompt title wording is the builder's choice (Task 3 suggests one).
- URL per item: `{baseUrl}/{apiPath}/{endpoint}/{encodeURIComponent(id)}`; body sent unchanged, including `id`.
- Usable `id`: non-empty string or number, from the literal `id` field only (not `guid`/`code`/etc.).
- Headers: Bearer auth, `accept: application/json`, `content-type: application/json`; `--api-version` ignored for PUT, as for POST.
- Single PUT with no usable id: `CliError` before any non-auth request, message exactly:
  `PUT body must be a JSON object with a usable "id" field`
- Bulk missing-id failure entry: `status: 0`, `responseBody: null`, `reason: "no usable id"`, `identifier` from the existing `extractRecordIdentifier`. HTTP-failure entries carry no `reason`.
- Http failures are logged, never raised; handled runs exit 0 (existing `runApiCommand` catch). POST behaviour, messages, and tests unchanged.
- Match surrounding style: tabs, double quotes, `.js`-suffixed imports, centralised types in `src/types/index.ts` and copy in `src/utils/messages.ts`.

## Review Focus

1. Bulk array mixing valid items with a missing-id item: valid items still PUT in order, bad item reported, no request sent for it. → Task 1 test.
2. Single non-object body (scalar via prompt/file classifies as `single`) or object without usable id: error before any PUT request. → Task 1 test.
3. Ids needing escaping (`"a/b"`) and numeric `0`: URL segment is `a%2Fb` / `0`; both are usable ids. → Task 1 test.
4. Token expires mid-bulk (401 on an item): that item re-auths and retries once; later items use the fresh token without another 401 round-trip (`putBatch` reads the token per item — deliberate deviation from `postBatch`'s captured-token quirk, new code only). → Task 1 test.
5. Empty bulk array `[]`: no PUT requests, outcome `{ total: 0, failures: [] }`, completion line only. → Task 1 test; Task 2 handler mirrors POST here.

---

### Task 1: API client `put` / `putBatch`

**Files:**
- Modify: `apps/api-utils-cli/src/types/index.ts` (`ApiClient` interface after `postBatch`; new outcome types beside `BatchPostOutcome`)
- Modify: `apps/api-utils-cli/src/api-client.ts` (new `doPut`, `put`, `putBatch`; returned object gains both)
- Test: `apps/api-utils-cli/test/api-client.test.ts` (new `describe("put", …)` after `describe("post", …)`; reuse existing `setup`/`withAuth`/`failureMessage` helpers)

**Interfaces:**
- Consumes: `collectionUrl(endpoint)`, `requireToken()`, `authenticate`, `extractRecordIdentifier(item)`. This task also adds the PUT message keys to `src/utils/messages.ts` (exact block in Step 4) so it compiles standalone.
- Produces:
  ```ts
  readonly put: (endpoint: string, body: JsonValue) => Effect.Effect<void, CliError>
  readonly putBatch: (endpoint: string, items: ReadonlyArray<JsonValue>) => Effect.Effect<BatchPutOutcome, CliError>

  export interface BatchPutOutcome {
    readonly failures: ReadonlyArray<BatchPutFailure>
    readonly total: number
  }
  export interface BatchPutFailure {
    readonly index: number        // 1-based
    readonly status: number       // 0 when no request was sent (missing id)
    readonly identifier: string   // extractRecordIdentifier(item)
    readonly item: JsonValue
    readonly responseBody: unknown // null for missing-id entries
    readonly reason?: string       // "no usable id" for missing-id entries only
  }
  ```

- [ ] **Step 1: Write the failing tests**

Add to `test/api-client.test.ts` (assertions use the existing `setup`/`withAuth` helpers; `requests[0]` is always the auth POST):

```ts
describe("put", () => {
	test("puts a single object to /{endpoint}/{id} with the object unchanged as body", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 200, body: { id: 42 } })))
		await run((client) => Effect.gen(function* () {
			yield* client.authenticate
			yield* client.put("students", { id: 42, name: "New" })
		}))
		assert.equal(requests[1]?.method, "PUT")
		assert.equal(requests[1]?.url, "https://example.edu/api/students/42")
		assert.equal(requests[1]?.headers["accept"], "application/json")
		assert.equal(requests[1]?.headers["content-type"], "application/json")
		assert.equal(requests[1]?.headers["authorization"], "Bearer tok-123")
		assert.deepEqual(JSON.parse(requests[1]?.body ?? ""), { id: 42, name: "New" })
	})

	test("encodes string ids and accepts numeric 0", async () => {
		// PUT {id:"a/b"} -> /students/a%2Fb ; PUT {id:0} -> /students/0
	})

	test("fails before sending when the single body has no usable id", async () => {
		// client.put("students", { name: "NoId" }) and client.put("students", "scalar")
		// both: failureMessage === 'PUT body must be a JSON object with a usable "id" field'
		// and requests.length === 1 (auth only)
	})

	test("putBatch PUTs each item to its own id URL in order and continues past failures", async () => {
		// items [{id:1},{id:2},{id:3}], middle returns 500:
		// PUT urls [/1, /2, /3]; outcome.total 3; one failure {index:2, status:500, identifier:"id=2"}, no reason
	})

	test("putBatch skips items with no usable id, reports them, and sends no request for them", async () => {
		// items [{id:1},{name:"x"},{id:""},{id:2}]:
		// only /1 and /2 requested; failures length 2, indexes 2 and 3,
		// each {status:0, responseBody:null, reason:"no usable id", identifier:"no-id"}
	})

	test("putBatch re-authenticates and retries an item once after a 401, later items use the fresh token", async () => {
		// scripted handler: first PUT -> 401; auth endpoint returns tok-1 then tok-2;
		// item 1 retried with tok-2 succeeds; item 2 sent directly with tok-2 (no second 401)
	})

	test("empty batch sends nothing and returns an empty outcome", async () => {
		// putBatch("students", []) -> outcome {total:0, failures:[]}, no PUT requests
	})
})
```

Fill the three sketched tests with the same `setup`/`withAuth` patterns used by the `postBatch` tests directly above them.

- [ ] **Step 2: Run tests to verify they fail**

Run (from `apps/api-utils-cli`): `yarn vitest run test/api-client.test.ts -t "put"`
Expected: FAIL — `put`/`putBatch` do not exist on `ApiClient` (typecheck/test compile error).

- [ ] **Step 3: Add the types**

In `src/types/index.ts`: add `put` and `putBatch` to `ApiClient` (after `postBatch`, before `deleteById`), and `BatchPutOutcome`/`BatchPutFailure` beside `BatchPostOutcome`/`BatchPostFailure`, exactly as in Interfaces.

- [ ] **Step 4: Implement in `src/api-client.ts`**

Mirror the POST trio, changing only verb and URL:

- `doPut(url, token, body)`: same shape as `doPost`, with `HttpClientRequest.make("PUT")(url, { headers: bearer+accept+content-type application/json }).pipe(HttpClientRequest.bodyJsonUnsafe(body))` and the same 401 re-auth retry once. (If `doPost` is generalised to take a verb instead of duplicating, POST behaviour and its tests must pass unchanged — duplication is acceptable and safer.)
- Usable-id extraction (private helper): item must be a plain record and `item.id` a non-empty string or a number; return `String(id)` or `null`. Reuse the `isPlainRecord` helper already in the file.
- `put(endpoint, body)`: `requireToken()` first (so unauthenticated use still fails with "Not authenticated" before anything, matching POST), then extract id; on `null` fail with the exact CliError message from Global Constraints; PUT to `` `${collection}/${encodeURIComponent(id)}` ``; log `messages.putting(url)` before and `messages.putReport(url, status, body)` after.
- `putBatch(endpoint, items)`: log `messages.batchPutting(items.length, url)`; per item, in order: read a fresh token via `requireToken()` (see Review Focus 4); extract id — on `null`, push `{ index, status: 0, identifier: extractRecordIdentifier(item), item, responseBody: null, reason: "no usable id" }`, log the skip (Task 3 message `batchItemSkipped`, added here), and continue without a request; otherwise `doPut` to the item URL, log `messages.putReport`, then on non-2xx push a failure entry (no `reason`) and log `messages.batchItemFailed`, on 2xx log `messages.batchItemDone`. Return `{ failures, total: items.length }`.
- Add both to the returned client object.

Task 3 message keys needed here — add them now in `src/utils/messages.ts` (POST keys untouched):

```ts
putBodyPrompt: "🧾 PUT body (valid JSON): ",
putting: (url: string) => `📤 Putting to ${url}...`,
putReport: (url: string, status: number, body: unknown) =>
	`\n📤 PUT ${url}\nStatus: ${status}\n${JSON.stringify(body, null, 2)}`,
batchPutting: (count: number, url: string) =>
	`\n📦 Batch putting ${count} item(s) to ${url}...`,
putComplete: "\n✅ All PUT operations finished.",
batchPutFailureSummary: (failed: number, total: number) =>
	`\n⚠️ Batch PUT finished with ${failed} failed record(s) out of ${total}.`,
batchItemSkipped: (index: number, total: number, reason: string) =>
	`⚠️ [${index}/${total}] Skipped: ${reason}`
```

- [ ] **Step 5: Run tests to verify they pass**

Run (from `apps/api-utils-cli`): `yarn vitest run test/api-client.test.ts`
Expected: PASS, including all pre-existing suites (POST untouched).

- [ ] **Step 6: Commit**

```bash
git add apps/api-utils-cli/src/types/index.ts apps/api-utils-cli/src/api-client.ts apps/api-utils-cli/src/utils/messages.ts apps/api-utils-cli/test/api-client.test.ts
git commit -m "feat(api-utils-cli): add put/putBatch to the API client"
```

### Task 2: `methods/put` handler and body resolver

**Files:**
- Create: `apps/api-utils-cli/src/methods/put/body.ts`
- Create: `apps/api-utils-cli/src/methods/put/handler.ts`
- Test: `apps/api-utils-cli/test/methods/put/body.test.ts` (adapted from `test/methods/post/body.test.ts`; reuse its `stubPrompter`, `dyingPrompter`, `writeBodyFile` patterns)

**Interfaces:**
- Consumes: Task 1's `client.put(endpoint, body)` and `client.putBatch(endpoint, items)`; existing `classify`/`readBodyFile` from `src/body.ts`; `PostBody` type (reused as-is — `classify` already returns it; no new body type).
- Produces:
  ```ts
  export const resolvePutBody = (
    prompter: Prompter,
    bodyFile: Option.Option<string>
  ): Effect.Effect<PostBody, CliError, FileSystem.FileSystem>

  export const runPut = (
    client: ApiClient,
    prompter: Prompter,
    endpoint: string,
    bodyFile: Option.Option<string>
  ) => Effect.Effect<void, CliError, FileSystem.FileSystem>
  ```

- [ ] **Step 1: Write the failing tests**

`test/methods/put/body.test.ts` — three tests, same helpers as the POST body test:

```ts
test("single object from prompt passes through as single", async () => {
	// stubPrompter({id: 42, name: "Demo"}), Option.none()
	// -> { kind: "single", body: { id: 42, name: "Demo" } }
})
test("array-of-objects file becomes a batch, without prompting", async () => {
	// dyingPrompter, Option.some(path to '[{"id":1},{"id":2}]')
	// -> { kind: "batch", items: [{id:1},{id:2}] }
})
test("invalid JSON file fails with the invalid-JSON message naming the path", async () => {
	// dyingPrompter, file "{not json"
	// -> startsWith `Invalid JSON in body file "${path}":`
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run (from `apps/api-utils-cli`): `yarn vitest run test/methods/put/body.test.ts`
Expected: FAIL — module `src/methods/put/body.js` does not exist.

- [ ] **Step 3: Implement `resolvePutBody` in `src/methods/put/body.ts`**

Copy `src/methods/post/body.ts` exactly, changing only: export name `resolvePostBody` → `resolvePutBody`, and prompt `messages.bodyPrompt` → `messages.putBodyPrompt` (Task 1). Everything else (`Option.match` on bodyFile, `readBodyFile`, `classify`) is identical.

- [ ] **Step 4: Implement `runPut` in `src/methods/put/handler.ts`**

Copy `src/methods/post/handler.ts`, changing only names/messages: `resolvePostBody` → `resolvePutBody`; batch branch calls `client.putBatch`, prints `messages.batchPutFailureSummary(failures.length, total)` and `messages.batchFailureDetails(failures)` when failures exist, then `messages.putComplete`; single branch calls `client.put(endpoint, postBody.body)`.

- [ ] **Step 5: Run tests to verify they pass**

Run (from `apps/api-utils-cli`): `yarn vitest run test/methods/put/body.test.ts && yarn typecheck`
Expected: PASS; typecheck passes (handler is not yet wired in, which is fine — nothing references it yet).

- [ ] **Step 6: Commit**

```bash
git add apps/api-utils-cli/src/methods/put/body.ts apps/api-utils-cli/src/methods/put/handler.ts apps/api-utils-cli/test/methods/put/body.test.ts
git commit -m "feat(api-utils-cli): add PUT handler and body resolver"
```

### Task 3: CLI wiring (flag, prompt, dispatch, guard)

**Files:**
- Modify: `apps/api-utils-cli/src/functions/run-api-command.ts`
- Modify: `apps/api-utils-cli/src/index.ts`
- Test: none new (no precedent for wiring unit tests; verified by typecheck, full suite, and `--help` output below)

**Interfaces:**
- Consumes: Task 2's `runPut(client, prompter, endpoint, bodyFile)`.
- Produces: `--method PUT` accepted; interactive prompt offers PUT; `--body-file` legal for PUT; PUT dispatches to `runPut`.

- [ ] **Step 1: Wire `src/index.ts`**

Add `"PUT"` to the method literals (after `"POST"`), extend the description to `(GET, POST, PUT, POST_DETAIL_TABLE, DELETE_ALL, DELETE_BY_ID)`, and change the body-file description to `Path to JSON file used as the POST or PUT body`.

- [ ] **Step 2: Wire `src/functions/run-api-command.ts`**

- Import `runPut` from `../methods/put/handler.js`.
- Method prompt: add a PUT choice after POST, e.g. `{ title: "📤 PUT - Update existing data", value: "PUT" as const }` (match the surrounding titles' padding loosely).
- Body-file guard: accept PUT alongside POST and POST_DETAIL_TABLE; error message exactly:
  `` `--body-file is only supported for POST, PUT and POST_DETAIL_TABLE (got ${method})` ``
- Dispatch: add an explicit block before the POST_DETAIL_TABLE block:

```ts
if (method === "PUT") {
	yield* runPut(client, prompter, endpoint, bodyFile)
	return
}
```

(The explicit branch matters: the current fall-through is `runPost`, which would otherwise swallow PUT.)

- [ ] **Step 3: Verify**

Run (from `apps/api-utils-cli`): `yarn typecheck && yarn test && yarn build && node dist/index.js --help`
Expected: typecheck and full test suite pass; `--help` output lists `PUT` among the method literals and shows the updated `--body-file` description. (No live-server PUT is exercised here; Task 1 tests pin the HTTP behaviour.)

- [ ] **Step 4: Commit**

```bash
git add apps/api-utils-cli/src/functions/run-api-command.ts apps/api-utils-cli/src/index.ts
git commit -m "feat(api-utils-cli): wire PUT into the CLI"
```

### Task 4: Documentation

**Files:**
- Create: `apps/api-utils-docs/src/content/docs/guides/put.md`
- Modify: `apps/api-utils-docs/astro.config.mjs` (sidebar Guides list, after POST)
- Modify: method enumerations — `apps/api-utils-docs/src/content/docs/index.mdx`, `reference/cli.md`, `reference/output-and-errors.md` (PUT report example, HTTP-status table row for PUT single/batch, exit-code table row, 401-retry matrix row `PUT` ✓), `concepts/glossary.md`, root `GLOSSARY.md`, root `README.md` (usage line and `--method` bullet). Re-run `grep DELETE_BY_ID` after editing and confirm every remaining hit is intentional.
- Test: docs build (below)

**Interfaces:**
- Consumes: Tasks 1–3 behaviour as shipped.
- Produces: a PUT guide mirroring `guides/post.md` structure (What it does / Inputs / HTTP behavior / Output / Errors and edge cases), adapted: id-from-object URL rule, usable-id definition, single-fails vs bulk skip-and-report, 401 retry, `--api-version` ignored.

- [ ] **Step 1: Write the guide and update the enumerations**

Model the page on `guides/post.md`, with the PUT-specific rules from the spec's Goals, Missing-id, and Non-goals sections. Sidebar entry: `{ label: 'PUT — Update data', slug: 'guides/put' }` after POST.

- [ ] **Step 2: Build the docs**

Run (from repo root): `yarn build:docs`
Expected: Astro build succeeds with `guides/put` included. If the build rewrites generated files under `apps/api-utils-docs/.astro/`, do not commit them (leave the tree as found; check `git status`).

- [ ] **Step 3: Commit**

```bash
git add apps/api-utils-docs/src/content/docs/guides/put.md apps/api-utils-docs/astro.config.mjs apps/api-utils-docs/src/content/docs/index.mdx apps/api-utils-docs/src/content/docs/reference/cli.md apps/api-utils-docs/src/content/docs/reference/output-and-errors.md apps/api-utils-docs/src/content/docs/concepts/glossary.md GLOSSARY.md README.md
git commit -m "docs(api-utils-cli): document the PUT method"
```
