import assert from "node:assert/strict"
import { describe, test } from "vitest"
import { Cause, Console, Effect, Exit, Option } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"

import { makeApiClient } from "../src/api-client.js"
import type { ApiClient, ApiClientConfig } from "../src/types/index.js"
import type { CliError } from "../src/utils/cli-error.js"

interface RecordedRequest {
	readonly method: string
	readonly url: string
	readonly headers: Record<string, string>
	readonly body: string | null
}

interface ScriptedResponse {
	readonly status?: number
	readonly body?: unknown
}

type Handler = (request: RecordedRequest) => ScriptedResponse

const decodeBody = (
	body: { readonly _tag: string }
): string | null => {
	if (body._tag === "Uint8Array") {
		const uint8 = body as unknown as {
			readonly body: Uint8Array
			readonly text?: string | undefined
		}
		return uint8.text ?? new TextDecoder().decode(uint8.body)
	}
	return null
}

const baseConfig: ApiClientConfig = {
	baseUrl: "https://example.edu",
	authPath: "/auth",
	apiPath: "api",
	key: "secret-key"
}

const setup = (handler: Handler, config: Partial<ApiClientConfig> = {}) => {
	const requests: Array<RecordedRequest> = []
	const logs: Array<string> = []

	const http = HttpClient.make((request, url) =>
		Effect.sync(() => {
			const recorded: RecordedRequest = {
				method: request.method,
				url: String(url),
				headers: { ...request.headers },
				body: decodeBody(request.body)
			}
			requests.push(recorded)
			const scripted = handler(recorded)
			const status = scripted.status ?? 200
			const text =
				typeof scripted.body === "string"
					? scripted.body
					: JSON.stringify(scripted.body ?? null)
			return HttpClientResponse.fromWeb(
				request,
				new Response(status === 204 ? null : text, { status })
			)
		})
	)

	const testConsole: Console.Console = Object.assign(Object.create(console), {
		log: (...args: ReadonlyArray<unknown>) => {
			logs.push(args.map(String).join(" "))
		}
	})

	const build = <A>(f: (client: ApiClient) => Effect.Effect<A, CliError>) =>
		Effect.gen(function* () {
			const client = yield* makeApiClient({ ...baseConfig, ...config })
			return yield* f(client)
		}).pipe(
			Effect.provideService(HttpClient.HttpClient, http),
			Effect.provideService(Console.Console, testConsole)
		)

	return {
		requests,
		logs,
		run: <A>(f: (client: ApiClient) => Effect.Effect<A, CliError>) =>
			Effect.runPromise(build(f)),
		runExit: <A>(f: (client: ApiClient) => Effect.Effect<A, CliError>) =>
			Effect.runPromiseExit(build(f))
	}
}

const withAuth = (
	handler: (request: RecordedRequest) => ScriptedResponse | undefined
): Handler => (request) =>
	request.url.includes("?expirationMinutes=10")
		? { status: 200, body: { token: "tok-123" } }
		: (handler(request) ?? { status: 200, body: null })

const failureMessage = (exit: Exit.Exit<unknown, CliError>): string => {
	assert.ok(Exit.isFailure(exit), "expected failure")
	const failure = Cause.findErrorOption(exit.cause)
	assert.ok(Option.isSome(failure), "expected a typed CliError failure")
	return failure.value.message
}

describe("authenticate", () => {
	test("extracts token and sends it on later requests", async () => {
		const { requests, run } = setup(
			withAuth(() => ({ status: 200, body: { ok: true } }))
		)

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.get("students", Option.none())
			})
		)

		assert.equal(requests[0]?.method, "POST")
		assert.equal(
			requests[0]?.url,
			"https://example.edu/auth?expirationMinutes=10"
		)
		assert.equal(requests[0]?.headers["authorization"], "Bearer secret-key")
		assert.equal(requests[1]?.headers["authorization"], "Bearer tok-123")
	})

	test("accepts every documented token field", async () => {
		for (const field of ["access_token", "accessToken", "jwt", "bearer"]) {
			const { requests, run } = setup((request) =>
				request.url.includes("?expirationMinutes=10")
					? { status: 200, body: { [field]: `tok-${field}` } }
					: { status: 200, body: null }
			)

			await run((client) =>
				Effect.gen(function* () {
					yield* client.authenticate
					yield* client.get("students", Option.none())
				})
			)

			assert.equal(
				requests[1]?.headers["authorization"],
				`Bearer tok-${field}`,
				`field ${field}`
			)
		}
	})

	test("accepts a bare string token payload", async () => {
		const { requests, run } = setup((request) =>
			request.url.includes("?expirationMinutes=10")
				? { status: 200, body: "raw-token" }
				: { status: 200, body: null }
		)

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.get("students", Option.none())
			})
		)

		assert.equal(requests[1]?.headers["authorization"], "Bearer raw-token")
	})

	test("fails when the auth response has no token", async () => {
		const { runExit } = setup(() => ({ status: 200, body: { nope: 1 } }))
		const exit = await runExit((client) => client.authenticate)
		assert.equal(
			failureMessage(exit),
			"Auth response did not include a token"
		)
	})

	test("fails with status on non-2xx auth response", async () => {
		const { runExit } = setup(() => ({ status: 401, body: { error: "denied" } }))
		const exit = await runExit((client) => client.authenticate)
		assert.equal(
			failureMessage(exit),
			'Auth failed with status 401: {"error":"denied"}'
		)
	})
})

describe("get", () => {
	test("sends no vendor media headers without a version", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 200, body: [] })))

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.get("students", Option.none())
			})
		)

		assert.equal(requests[1]?.method, "GET")
		assert.equal(requests[1]?.url, "https://example.edu/api/students")
		assert.equal(requests[1]?.headers["accept"], "application/json")
		assert.equal(requests[1]?.headers["content-type"], undefined)
	})

	test("sends vendor media headers with a normalized version", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 200, body: [] })))

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.get("students", Option.some("/16/"))
			})
		)

		const media = "application/vnd.hedtech.integration.v16+json"
		assert.equal(requests[1]?.headers["accept"], media)
		assert.equal(requests[1]?.headers["content-type"], media)
	})

	test("normalizes slashes on the endpoint", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 200, body: [] })))

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.get("/students/", Option.none())
			})
		)

		assert.equal(requests[1]?.url, "https://example.edu/api/students")
	})
})

describe("getByCriteria", () => {
	test("encodes criteria as the sole query parameter and returns enveloped records", async () => {
		const records = [
			{ id: 42, termCode: "2026FA", courseCode: "MATH101" },
			{ id: 7, termCode: "2026FA", courseCode: "BIO100" }
		]
		const { requests, run } = setup(
			withAuth(() => ({ status: 200, body: { data: records } }))
		)

		const result = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.getByCriteria(
					"terms",
					{ termCode: "2026FA", courseCode: "MATH101" },
					Option.none()
				)
			})
		)

		const criteria = { termCode: "2026FA", courseCode: "MATH101" }
		assert.equal(requests[1]?.method, "GET")
		assert.equal(
			requests[1]?.url,
			`https://example.edu/api/terms?criteria=${encodeURIComponent(JSON.stringify(criteria))}`
		)
		assert.equal(requests[1]?.headers["accept"], "application/json")
		assert.deepEqual(result, records)
	})

	test("sends vendor media headers with a version and accepts a top-level array", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 200, body: [{ id: 1 }] })))

		const result = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.getByCriteria(
					"terms",
					{ termCode: "2026FA" },
					Option.some("16")
				)
			})
		)

		const media = "application/vnd.hedtech.integration.v16+json"
		assert.equal(requests[1]?.headers["accept"], media)
		assert.equal(requests[1]?.headers["content-type"], media)
		assert.deepEqual(result, [{ id: 1 }])
	})

	test("empty items array does not mask a populated data array", async () => {
		const { run } = setup(
			withAuth(() => ({
				status: 200,
				body: { items: [], data: [{ id: 9 }] }
			}))
		)

		const result = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.getByCriteria(
					"terms",
					{ termCode: "2026FA" },
					Option.none()
				)
			})
		)

		assert.deepEqual(result, [{ id: 9 }])
	})

	test("bare object body yields no records", async () => {
		const { run } = setup(withAuth(() => ({ status: 200, body: { id: 1 } })))

		const result = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.getByCriteria(
					"terms",
					{ termCode: "2026FA" },
					Option.none()
				)
			})
		)

		assert.deepEqual(result, [])
	})

	test("fails with status on non-2xx response", async () => {
		const { runExit } = setup(
			withAuth(() => ({ status: 500, body: { error: "down" } }))
		)

		const exit = await runExit((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.getByCriteria(
					"terms",
					{ termCode: "2026FA" },
					Option.none()
				)
			})
		)

		assert.equal(
			failureMessage(exit),
			'Failed to load headers for criteria lookup. Status 500: {"error":"down"}'
		)
	})

	test("re-authenticates and retries once after a 401", async () => {
		let criteriaAttempts = 0
		const { requests, run } = setup(
			withAuth((request) => {
				if (request.url.includes("/api/terms?criteria=")) {
					criteriaAttempts++
					return criteriaAttempts === 1
						? { status: 401, body: { error: "expired" } }
						: { status: 200, body: [{ id: 42, termCode: "2026FA" }] }
				}
				return { status: 200, body: null }
			})
		)

		const result = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.getByCriteria(
					"terms",
					{ termCode: "2026FA" },
					Option.none()
				)
			})
		)

		assert.deepEqual(result, [{ id: 42, termCode: "2026FA" }])
		assert.equal(criteriaAttempts, 2)
		assert.equal(
			requests.filter((r) => r.url.includes("?expirationMinutes=10")).length,
			2
		)
		assert.equal(requests[1]?.url, requests[3]?.url)
	})

	test("fails when the retried criteria request is still 401", async () => {
		let criteriaAttempts = 0
		const { runExit } = setup(
			withAuth((request) => {
				if (request.url.includes("/api/terms?criteria=")) {
					criteriaAttempts++
					return { status: 401, body: { error: "down" } }
				}
				return { status: 200, body: null }
			})
		)

		const exit = await runExit((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.getByCriteria(
					"terms",
					{ termCode: "2026FA" },
					Option.none()
				)
			})
		)

		assert.equal(criteriaAttempts, 2)
		assert.equal(
			failureMessage(exit),
			'Failed to load headers for criteria lookup. Status 401: {"error":"down"}'
		)
	})
})

describe("post", () => {
	test("posts a single JSON body", async () => {
		const { requests, run } = setup(
			withAuth(() => ({ status: 201, body: { id: 1 } }))
		)

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.post("students", { code: "D001", name: "Demo" })
			})
		)

		assert.equal(requests[1]?.method, "POST")
		assert.equal(requests[1]?.url, "https://example.edu/api/students")
		assert.equal(requests[1]?.headers["accept"], "application/json")
		assert.deepEqual(JSON.parse(requests[1]?.body ?? ""), {
			code: "D001",
			name: "Demo"
		})
	})

	test("postBatch is sequential and continues past failures", async () => {
		const { requests, logs, run } = setup(
			withAuth((request) => {
				const body = JSON.parse(request.body ?? "{}") as { code?: string }
				return body.code === "B"
					? { status: 500, body: { error: "boom" } }
					: { status: 201, body: { id: body.code } }
			})
		)

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.postBatch("students", [
					{ code: "A" },
					{ code: "B" },
					{ code: "C" }
				])
			})
		)

		const posts = requests.slice(1)
		assert.equal(posts.length, 3)
		assert.deepEqual(
			posts.map((r) => (JSON.parse(r.body ?? "{}") as { code: string }).code),
			["A", "B", "C"]
		)
		assert.ok(
			logs.some((line) => line.includes("Failed (status 500)")),
			"batch failure logged"
		)
		assert.equal(outcome.total, 3)
		assert.equal(outcome.failures.length, 1)
		assert.equal(outcome.failures[0]?.index, 2)
		assert.equal(outcome.failures[0]?.status, 500)
		assert.equal(outcome.failures[0]?.identifier, "code=B")
	})

	test("postBatch re-authenticates and retries an item once after a 401", async () => {
		let postAttempts = 0
		const { requests, run } = setup(
			withAuth((request) => {
				if (request.method === "POST") {
					postAttempts++
					return postAttempts === 1
						? { status: 401, body: { error: "expired" } }
						: { status: 201, body: { id: 1 } }
				}
				return { status: 200, body: null }
			})
		)

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.postBatch("students", [{ code: "A" }, { code: "B" }])
			})
		)

		assert.equal(outcome.total, 2)
		assert.deepEqual(outcome.failures, [])
		assert.equal(postAttempts, 3)
		assert.equal(
			requests.filter((r) => r.url.includes("?expirationMinutes=10")).length,
			2
		)
	})
})

describe("put", () => {
	test("puts a single object to /{endpoint}/{id} with the object unchanged as body", async () => {
		const { requests, run } = setup(
			withAuth(() => ({ status: 200, body: { id: 42 } }))
		)

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.put("students", { id: 42, name: "New" })
			})
		)

		assert.equal(requests[1]?.method, "PUT")
		assert.equal(requests[1]?.url, "https://example.edu/api/students/42")
		assert.equal(requests[1]?.headers["accept"], "application/json")
		assert.equal(requests[1]?.headers["content-type"], "application/json")
		assert.equal(requests[1]?.headers["authorization"], "Bearer tok-123")
		assert.deepEqual(JSON.parse(requests[1]?.body ?? ""), {
			id: 42,
			name: "New"
		})
	})

	test("encodes string ids and accepts numeric 0", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 200, body: null })))

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.put("students", { id: "a/b", name: "Slash" })
				yield* client.put("students", { id: 0, name: "Zero" })
			})
		)

		assert.equal(requests[1]?.url, "https://example.edu/api/students/a%2Fb")
		assert.equal(requests[2]?.url, "https://example.edu/api/students/0")
	})

	test("fails before sending when the single body has no usable id", async () => {
		for (const body of [{ name: "NoId" }, "scalar"] as const) {
			const { requests, runExit } = setup(
				withAuth(() => ({ status: 200, body: null }))
			)
			const exit = await runExit((client) =>
				Effect.gen(function* () {
					yield* client.authenticate
					return yield* client.put("students", body)
				})
			)
			assert.equal(
				failureMessage(exit),
				'PUT body must be a JSON object with a usable "id" field'
			)
			assert.equal(requests.length, 1, "only the auth request was sent")
		}
	})

	test("putBatch PUTs each item to its own id URL in order and continues past failures", async () => {
		const { requests, run } = setup(
			withAuth((request) => {
				const body = JSON.parse(request.body ?? "{}") as { id?: number }
				return body.id === 2
					? { status: 500, body: { error: "boom" } }
					: { status: 200, body: { id: body.id } }
			})
		)

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.putBatch("students", [{ id: 1 }, { id: 2 }, { id: 3 }])
			})
		)

		const puts = requests.filter((r) => r.method === "PUT")
		assert.deepEqual(
			puts.map((r) => r.url),
			[
				"https://example.edu/api/students/1",
				"https://example.edu/api/students/2",
				"https://example.edu/api/students/3"
			]
		)
		assert.equal(outcome.total, 3)
		assert.equal(outcome.failures.length, 1)
		assert.equal(outcome.failures[0]?.index, 2)
		assert.equal(outcome.failures[0]?.status, 500)
		assert.equal(outcome.failures[0]?.identifier, "id=2")
		assert.equal(outcome.failures[0]?.reason, undefined)
	})

	test("putBatch skips items with no usable id, reports them, and sends no request for them", async () => {
		const { requests, logs, run } = setup(
			withAuth(() => ({ status: 200, body: null }))
		)

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.putBatch("students", [
					{ id: 1 },
					{ name: "x" },
					{ id: "" },
					{ id: 2 }
				])
			})
		)

		const puts = requests.filter((r) => r.method === "PUT")
		assert.deepEqual(
			puts.map((r) => r.url),
			[
				"https://example.edu/api/students/1",
				"https://example.edu/api/students/2"
			]
		)
		assert.equal(outcome.total, 4)
		assert.equal(outcome.failures.length, 2)
		assert.deepEqual(
			outcome.failures.map((f) => f.index),
			[2, 3]
		)
		for (const failure of outcome.failures) {
			assert.equal(failure.status, 0)
			assert.equal(failure.responseBody, null)
			assert.equal(failure.reason, "no usable id")
		}
		// Identifier comes from extractRecordIdentifier (first of id/guid/code/name/
		// externalId): {name:"x"} -> "name=x"; empty-string id is still id-like -> "id=".
		assert.equal(outcome.failures[0]?.identifier, "name=x")
		assert.equal(outcome.failures[1]?.identifier, "id=")
		assert.ok(
			logs.some((line) => line.includes("Skipped: no usable id")),
			"skip logged"
		)
	})

	test("putBatch re-authenticates and retries an item once after a 401, later items use the fresh token", async () => {
		let authCount = 0
		const { requests, run } = setup((request) => {
			if (request.url.includes("?expirationMinutes=10")) {
				authCount++
				return { status: 200, body: { token: `tok-${authCount}` } }
			}
			return request.headers["authorization"] === "Bearer tok-1"
				? { status: 401, body: { error: "expired" } }
				: { status: 200, body: null }
		})

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.putBatch("students", [{ id: 1 }, { id: 2 }])
			})
		)

		const puts = requests.filter((r) => r.method === "PUT")
		assert.equal(outcome.total, 2)
		assert.deepEqual(outcome.failures, [])
		assert.equal(authCount, 2)
		assert.deepEqual(
			puts.map((r) => r.headers["authorization"]),
			["Bearer tok-1", "Bearer tok-2", "Bearer tok-2"]
		)
	})

	test("empty batch sends nothing and returns an empty outcome", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 200, body: null })))

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.putBatch("students", [])
			})
		)

		assert.deepEqual(outcome, { failures: [], total: 0 })
		assert.equal(requests.filter((r) => r.method === "PUT").length, 0)
	})
})

describe("deleteById", () => {
	test("deletes with an encoded id", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 204 })))

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.deleteById("students", "a/b")
			})
		)

		assert.equal(requests[1]?.method, "DELETE")
		assert.equal(
			requests[1]?.url,
			"https://example.edu/api/students/a%2Fb"
		)
		assert.equal(requests[1]?.headers["accept"], "application/json")
	})
})

describe("deleteAll", () => {
	test("deletes every record with an id, skips records without", async () => {
		const { requests, run } = setup(
			withAuth((request) =>
				request.method === "GET"
					? {
							status: 200,
							body: [{ id: 1 }, { name: "no-id" }, { id: "2" }]
						}
					: { status: 204 }
			)
		)

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.deleteAll("students")
			})
		)

		const deletes = requests.filter((r) => r.method === "DELETE")
		assert.deepEqual(
			deletes.map((r) => r.url),
			[
				"https://example.edu/api/students/1",
				"https://example.edu/api/students/2"
			]
		)
		assert.equal(outcome.deleted, 2)
		assert.equal(outcome.skipped.length, 0)
		assert.equal(requests[1]?.headers["accept"], "application/json", "load GET")
		assert.equal(deletes[0]?.headers["accept"], "application/json", "delete")
	})

	test("no records yields an empty outcome and sends no deletes", async () => {
		const { requests, run } = setup(
			withAuth((request) =>
				request.method === "GET" ? { status: 200, body: [] } : { status: 204 }
			)
		)

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.deleteAll("students")
			})
		)

		assert.deepEqual(outcome, { deleted: 0, skipped: [] })
		assert.equal(requests.filter((r) => r.method === "DELETE").length, 0)
	})

	test("regression: empty items array does not mask a populated data array", async () => {
		const { requests, run } = setup(
			withAuth((request) =>
				request.method === "GET"
					? { status: 200, body: { items: [], data: [{ id: "9" }] } }
					: { status: 204 }
			)
		)

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.deleteAll("students")
			})
		)

		const deletes = requests.filter((r) => r.method === "DELETE")
		assert.deepEqual(
			deletes.map((r) => r.url),
			["https://example.edu/api/students/9"]
		)
	})

	test("skips records whose delete fails non-2xx", async () => {
		const { requests, run } = setup(
			withAuth((request) => {
				if (request.method === "GET") {
					return { status: 200, body: [{ id: "1" }, { id: "2" }] }
				}
				return request.url.endsWith("/1")
					? { status: 500, body: null }
					: { status: 204 }
			})
		)

		const outcome = await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				return yield* client.deleteAll("students")
			})
		)

		assert.equal(requests.filter((r) => r.method === "DELETE").length, 2)
		assert.equal(outcome.deleted, 1)
		assert.equal(outcome.skipped.length, 1)
		assert.equal(outcome.skipped[0]?.reason, "HTTP 500")
		assert.equal(outcome.skipped[0]?.["id"], "1")
	})

	test("fails when loading the collection fails", async () => {
		const { runExit } = setup(
			withAuth(() => ({ status: 500, body: { error: "down" } }))
		)
		const exit = await runExit((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.deleteAll("students")
			})
		)
		assert.equal(
			failureMessage(exit),
			'Failed to load records for delete-all. Status 500: {"error":"down"}'
		)
	})
})

describe("url joining", () => {
	test("tolerates trailing-slash base URL and unslashed auth path", async () => {
		const { requests, run } = setup(withAuth(() => ({ status: 200, body: [] })), {
			baseUrl: "https://example.edu/",
			authPath: "auth",
			apiPath: "/api/"
		})

		await run((client) =>
			Effect.gen(function* () {
				yield* client.authenticate
				yield* client.get("students", Option.none())
			})
		)

		assert.equal(
			requests[0]?.url,
			"https://example.edu/auth?expirationMinutes=10"
		)
		assert.equal(requests[1]?.url, "https://example.edu/api/students")
	})
})

describe("unauthenticated use", () => {
	test("operations fail before authenticate and send nothing", async () => {
		const { requests, runExit } = setup(withAuth(() => ({ status: 200, body: [] })))
		const exit = await runExit((client) => client.get("students", Option.none()))
		assert.equal(failureMessage(exit), "Not authenticated")
		assert.equal(requests.length, 0)
	})
})

describe("endpoint guard", () => {
	test("empty or all-slash endpoints fail before any request beyond auth", async () => {
		for (const endpoint of ["", "///"]) {
			const { requests, runExit } = setup(
				withAuth(() => ({ status: 200, body: [] }))
			)
			const exit = await runExit((client) =>
				Effect.gen(function* () {
					yield* client.authenticate
					yield* client.get(endpoint, Option.none())
				})
			)
			assert.equal(failureMessage(exit), "Endpoint must not be empty")
			assert.equal(requests.length, 1, "only the auth request was sent")
		}
	})
})
