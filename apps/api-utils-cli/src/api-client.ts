import { Console, Effect, Option, Ref, Result } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

import type {
	ApiClient,
	ApiClientConfig,
	BatchPostFailure,
	BatchPutFailure,
	BatchPutOutcome,
	SkippedRecord
} from "./types/index.js"
import { CliError } from "./utils/cli-error.js"
import { type JsonObject, type JsonValue } from "./utils/json.js"
import { messages } from "./utils/messages.js"

type DeleteCandidate = {
	readonly id: string
	readonly record: Record<string, unknown>
}

const normalizePathPart = (value: string) => value.replace(/^\/+|\/+$/g, "")

const safeParseJson = (text: string): unknown => {
	try {
		return JSON.parse(text)
	} catch {
		return text
	}
}

const extractRecordIdentifier = (item: JsonValue): string => {
	if (typeof item !== "object" || item === null || Array.isArray(item)) {
		return "no-id"
	}

	const record = item as Record<string, unknown>
	for (const key of ["id", "guid", "code", "name", "externalId"]) {
		const value = record[key]
		if (
			typeof value === "string" ||
			typeof value === "number" ||
			typeof value === "bigint"
		) {
			return `${key}=${String(value)}`
		}
	}

	return "no-id"
}

const candidateArrays = (body: unknown): ReadonlyArray<unknown> => [
	body,
	typeof body === "object" && body !== null
		? (body as Record<string, unknown>).items
		: undefined,
	typeof body === "object" && body !== null
		? (body as Record<string, unknown>).data
		: undefined,
	typeof body === "object" && body !== null
		? (body as Record<string, unknown>).results
		: undefined,
	typeof body === "object" && body !== null
		? (body as Record<string, unknown>).records
		: undefined
]

const isPlainRecord = (item: unknown): item is Record<string, unknown> =>
	typeof item === "object" && item !== null && !Array.isArray(item)

const extractRecordObjects = (body: unknown): ReadonlyArray<JsonObject> => {
	for (const candidate of candidateArrays(body)) {
		if (!Array.isArray(candidate)) {
			continue
		}
		const objects = candidate.filter(isPlainRecord)
		if (objects.length > 0) {
			return objects as ReadonlyArray<JsonObject>
		}
	}
	return []
}

const usableId = (item: JsonValue): string | null => {
	if (!isPlainRecord(item)) {
		return null
	}
	const id = (item as Record<string, unknown>)["id"]
	if (typeof id === "string" && id.length > 0) {
		return id
	}
	if (typeof id === "number") {
		return String(id)
	}
	return null
}

const extractDeleteCandidates = (body: unknown): ReadonlyArray<DeleteCandidate> => {
	for (const candidate of candidateArrays(body)) {
		if (!Array.isArray(candidate)) {
			continue
		}

		const found = candidate.flatMap((item) => {
			if (typeof item !== "object" || item === null || Array.isArray(item)) {
				return []
			}

			const record = item as Record<string, unknown>
			const rawId = record.id
			if (
				typeof rawId !== "string" &&
				typeof rawId !== "number" &&
				typeof rawId !== "bigint"
			) {
				return []
			}

			return [{ id: String(rawId), record }]
		})

		if (found.length > 0) {
			return found
		}
	}

	return []
}

const extractToken = (payload: unknown): string | null => {
	if (typeof payload === "string" && payload.length > 0) return payload
	if (payload && typeof payload === "object") {
		const candidate = payload as Record<string, unknown>
		const fields = ["token", "access_token", "accessToken", "jwt", "bearer"]
		for (const field of fields) {
			const value = candidate[field]
			if (typeof value === "string" && value.length > 0) return value
		}
	}
	return null
}

const makeVersionedMediaType = (version: string) =>
	`application/vnd.hedtech.integration.v${version}+json`

export const makeApiClient = (
	config: ApiClientConfig
): Effect.Effect<ApiClient, never, HttpClient.HttpClient> =>
	Effect.gen(function* () {
		const http = yield* HttpClient.HttpClient
		const tokenRef = yield* Ref.make<Option.Option<string>>(Option.none())

		const baseUrl = config.baseUrl.replace(/\/+$/, "")
		const authPath = `/${normalizePathPart(config.authPath)}`
		const apiPath = normalizePathPart(config.apiPath)

		const collectionUrl = (
			endpoint: string
		): Effect.Effect<string, CliError> =>
			Effect.gen(function* () {
				const normalized = normalizePathPart(endpoint)
				if (normalized.length === 0) {
					return yield* Effect.fail(
						new CliError({ message: "Endpoint must not be empty" })
					)
				}
				return `${baseUrl}/${apiPath}/${normalized}`
			})

		const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

		const versionedHeaders = (
			token: string,
			version: Option.Option<string>
		): Record<string, string> =>
			Option.match(version, {
				onNone: () => ({ ...bearer(token), accept: "application/json" }),
				onSome: (value) => {
					const mediaType = makeVersionedMediaType(normalizePathPart(value))
					return {
						...bearer(token),
						accept: mediaType,
						"content-type": mediaType
					}
				}
			})

		const requestJson = (
			url: string,
			request: HttpClientRequest.HttpClientRequest
		): Effect.Effect<
			{ readonly status: number; readonly ok: boolean; readonly body: unknown },
			CliError
		> =>
			Effect.gen(function* () {
				const response = yield* http.execute(request).pipe(
					Effect.mapError(
						(error) =>
							new CliError({ message: `Request failed for ${url}: ${String(error)}` })
					)
				)
				const text = yield* response.text.pipe(
					Effect.mapError(
						(error) =>
							new CliError({ message: `Request failed for ${url}: ${String(error)}` })
					)
				)
				return {
					status: response.status,
					ok: response.status >= 200 && response.status < 300,
					body: text.length > 0 ? safeParseJson(text) : null
				}
			})

		const requireToken = (): Effect.Effect<string, CliError> =>
			Effect.gen(function* () {
				const token = yield* Ref.get(tokenRef)
				return yield* Option.match(token, {
					onNone: () => Effect.fail(new CliError({ message: "Not authenticated" })),
					onSome: (value) => Effect.succeed(value)
				})
			})

		const authenticate: ApiClient["authenticate"] = Effect.gen(function* () {
			const url = `${baseUrl}${authPath}?expirationMinutes=10`
			const result = yield* requestJson(
				url,
				HttpClientRequest.post(url, {
					headers: bearer(config.key)
				})
			)
			if (!result.ok) {
				return yield* Effect.fail(
					new CliError({
						message: `Auth failed with status ${result.status}: ${JSON.stringify(result.body)}`
					})
				)
			}
			const token = extractToken(result.body)
			if (!token) {
				return yield* Effect.fail(
					new CliError({ message: "Auth response did not include a token" })
				)
			}
			yield* Ref.set(tokenRef, Option.some(token))
		})

		const get: ApiClient["get"] = (endpoint, version) =>
			Effect.gen(function* () {
				const url = yield* collectionUrl(endpoint)
				const token = yield* requireToken()
				yield* Console.log(messages.fetching(url))
				const result = yield* requestJson(
					url,
					HttpClientRequest.get(url, { headers: versionedHeaders(token, version) })
				)
				yield* Console.log(messages.getReport(url, result.status, result.body))
			})

		const getByCriteria: ApiClient["getByCriteria"] = (
			endpoint,
			criteria,
			version
		) =>
			Effect.gen(function* () {
				const url = yield* collectionUrl(endpoint)
				const firstToken = yield* requireToken()
				const criteriaUrl = `${url}?criteria=${encodeURIComponent(JSON.stringify(criteria))}`
				const requestFor = (token: string) =>
					HttpClientRequest.get(criteriaUrl, {
						headers: versionedHeaders(token, version)
					})
				let result = yield* requestJson(criteriaUrl, requestFor(firstToken))
				if (result.status === 401) {
					yield* authenticate
					const freshToken = yield* requireToken()
					result = yield* requestJson(criteriaUrl, requestFor(freshToken))
				}
				if (!result.ok) {
					return yield* Effect.fail(
						new CliError({
							message: `Failed to load headers for criteria lookup. Status ${result.status}: ${JSON.stringify(result.body)}`
						})
					)
				}
				return extractRecordObjects(result.body)
			})

		const doPost = (url: string, token: string, body: JsonValue) =>
			Effect.gen(function* () {
				const requestFor = (requestToken: string) =>
					HttpClientRequest.post(url, {
						headers: {
							...bearer(requestToken),
							accept: "application/json",
							"content-type": "application/json"
						}
					}).pipe(HttpClientRequest.bodyJsonUnsafe(body))
				let result = yield* requestJson(url, requestFor(token))
				if (result.status === 401) {
					yield* authenticate
					const freshToken = yield* requireToken()
					result = yield* requestJson(url, requestFor(freshToken))
				}
				return result
			})

		const doPut = (url: string, token: string, body: JsonValue) =>
			Effect.gen(function* () {
				const requestFor = (requestToken: string) =>
					HttpClientRequest.make("PUT")(url, {
						headers: {
							...bearer(requestToken),
							accept: "application/json",
							"content-type": "application/json"
						}
					}).pipe(HttpClientRequest.bodyJsonUnsafe(body))
				let result = yield* requestJson(url, requestFor(token))
				if (result.status === 401) {
					yield* authenticate
					const freshToken = yield* requireToken()
					result = yield* requestJson(url, requestFor(freshToken))
				}
				return result
			})

		const post: ApiClient["post"] = (endpoint, body) =>
			Effect.gen(function* () {
				const url = yield* collectionUrl(endpoint)
				const token = yield* requireToken()
				yield* Console.log(messages.posting(url))
				const result = yield* doPost(url, token, body)
				yield* Console.log(messages.postReport(url, result.status, result.body))
			})

		const postBatch: ApiClient["postBatch"] = (endpoint, items) =>
			Effect.gen(function* () {
				const url = yield* collectionUrl(endpoint)
				const token = yield* requireToken()
				yield* Console.log(messages.batchPosting(items.length, url))

				const failures: Array<BatchPostFailure> = []

				for (const [index, item] of items.entries()) {
					const result = yield* doPost(url, token, item)
					yield* Console.log(messages.postReport(url, result.status, result.body))

					if (!result.ok) {
						failures.push({
							index: index + 1,
							status: result.status,
							identifier: extractRecordIdentifier(item),
							item,
							responseBody: result.body
						})
						yield* Console.log(
							messages.batchItemFailed(index + 1, items.length, result.status)
						)
						continue
					}

					yield* Console.log(messages.batchItemDone(index + 1, items.length))
				}

				return { failures, total: items.length }
			})

		const put: ApiClient["put"] = (endpoint, body) =>
			Effect.gen(function* () {
				const collection = yield* collectionUrl(endpoint)
				const token = yield* requireToken()
				const id = usableId(body)
				if (id === null) {
					return yield* Effect.fail(
						new CliError({
							message:
								'PUT body must be a JSON object with a usable "id" field'
						})
					)
				}
				const url = `${collection}/${encodeURIComponent(id)}`
				yield* Console.log(messages.putting(url))
				const result = yield* doPut(url, token, body)
				yield* Console.log(messages.putReport(url, result.status, result.body))
			})

		const putBatch: ApiClient["putBatch"] = (endpoint, items) =>
			Effect.gen(function* () {
				const collection = yield* collectionUrl(endpoint)
				yield* Console.log(messages.batchPutting(items.length, collection))

				const failures: Array<BatchPutFailure> = []

				for (const [index, item] of items.entries()) {
					const token = yield* requireToken()
					const id = usableId(item)
					if (id === null) {
						failures.push({
							index: index + 1,
							status: 0,
							identifier: extractRecordIdentifier(item),
							item,
							responseBody: null,
							reason: "no usable id"
						})
						yield* Console.log(
							messages.batchItemSkipped(index + 1, items.length, "no usable id")
						)
						continue
					}

					const url = `${collection}/${encodeURIComponent(id)}`
					const result = yield* doPut(url, token, item)
					yield* Console.log(messages.putReport(url, result.status, result.body))

					if (!result.ok) {
						failures.push({
							index: index + 1,
							status: result.status,
							identifier: extractRecordIdentifier(item),
							item,
							responseBody: result.body
						})
						yield* Console.log(
							messages.batchItemFailed(index + 1, items.length, result.status)
						)
						continue
					}

					yield* Console.log(messages.batchItemDone(index + 1, items.length))
				}

				const outcome: BatchPutOutcome = { failures, total: items.length }
				return outcome
			})

		const deleteById: ApiClient["deleteById"] = (endpoint, id) =>
			Effect.gen(function* () {
				const url = yield* collectionUrl(endpoint)
				const token = yield* requireToken()
				const deleteUrl = `${url}/${encodeURIComponent(id)}`
				yield* Console.log(messages.deleteByIdStarting(url, id))
				const result = yield* requestJson(
					deleteUrl,
					HttpClientRequest.make("DELETE")(deleteUrl, {
						headers: { ...bearer(token), accept: "application/json" }
					})
				)
				yield* Console.log(
					messages.deleteByIdReport(deleteUrl, result.status, result.body)
				)
			})

		const deleteAll: ApiClient["deleteAll"] = (endpoint) =>
			Effect.gen(function* () {
				const collection = yield* collectionUrl(endpoint)
				const token = yield* requireToken()
				yield* Console.log(messages.deleteAllStarting(collection))

				const result = yield* requestJson(
					collection,
					HttpClientRequest.get(collection, {
						headers: versionedHeaders(token, Option.none())
					})
				)
				if (!result.ok) {
					return yield* Effect.fail(
						new CliError({
							message: `Failed to load records for delete-all. Status ${result.status}: ${JSON.stringify(result.body)}`
						})
					)
				}

				const candidates = extractDeleteCandidates(result.body)
				if (candidates.length === 0) {
					return { deleted: 0, skipped: [] }
				}

				const skipped: Array<SkippedRecord> = []
				let successful = 0

				for (const [index, candidate] of candidates.entries()) {
					yield* Console.log(
						messages.deleteAllProgress(index + 1, candidates.length, candidate.id)
					)

					const deleteUrl = `${collection}/${encodeURIComponent(candidate.id)}`
					const deleteResult = yield* Effect.result(
						requestJson(
							deleteUrl,
							HttpClientRequest.make("DELETE")(deleteUrl, {
								headers: { ...bearer(token), accept: "application/json" }
							})
						)
					)

					if (Result.isFailure(deleteResult)) {
						skipped.push({
							...candidate.record,
							reason: deleteResult.failure.message
						})
						yield* Console.log(
							messages.deleteAllItemSkipped(candidate.id, deleteResult.failure.message)
						)
						continue
					}

					const response = deleteResult.success
					if (!response.ok) {
						const reason = `HTTP ${response.status}`
						skipped.push({
							...candidate.record,
							reason,
							response: response.body
						})
						yield* Console.log(
							messages.deleteAllItemSkipped(candidate.id, reason)
						)
						continue
					}

					successful += 1
					yield* Console.log(
						messages.deleteAllItemDeleted(candidate.id, response.status)
					)
				}

				return { deleted: successful, skipped }
			})

		return {
			authenticate,
			get,
			getByCriteria,
			post,
			postBatch,
			put,
			putBatch,
			deleteById,
			deleteAll
		}
	})
