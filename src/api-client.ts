import { Console, Effect, Option, Ref, Result } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

import { CliError } from "./utils/cli-error.js"
import { type JsonValue } from "./utils/json.js"
import { messages } from "./utils/messages.js"

export interface ApiClientConfig {
	readonly baseUrl: string
	readonly authPath: string
	readonly apiPath: string
	readonly key: string
}

export interface ApiClient {
	readonly authenticate: Effect.Effect<void, CliError>
	readonly get: (
		endpoint: string,
		version: Option.Option<string>
	) => Effect.Effect<void, CliError>
	readonly post: (
		endpoint: string,
		body: JsonValue
	) => Effect.Effect<void, CliError>
	readonly postBatch: (
		endpoint: string,
		items: ReadonlyArray<JsonValue>
	) => Effect.Effect<BatchPostOutcome, CliError>
	readonly deleteById: (
		endpoint: string,
		id: string
	) => Effect.Effect<void, CliError>
	readonly deleteAll: (
		endpoint: string
	) => Effect.Effect<DeleteAllOutcome, CliError>
}

export interface BatchPostOutcome {
	readonly failures: ReadonlyArray<BatchPostFailure>
	readonly total: number
}

export type SkippedRecord = Record<string, unknown> & {
	readonly reason: string
	readonly response?: unknown
}

export interface DeleteAllOutcome {
	readonly deleted: number
	readonly skipped: ReadonlyArray<SkippedRecord>
}

type DeleteCandidate = {
	readonly id: string
	readonly record: Record<string, unknown>
}

export interface BatchPostFailure {
	readonly index: number
	readonly status: number
	readonly identifier: string
	readonly item: JsonValue
	readonly responseBody: unknown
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

const extractDeleteCandidates = (body: unknown): ReadonlyArray<DeleteCandidate> => {
	const candidateArrays = [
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

	for (const candidate of candidateArrays) {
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
				const headers = Option.match(version, {
					onNone: () => bearer(token),
					onSome: (value) => {
						const mediaType = makeVersionedMediaType(normalizePathPart(value))
						return {
							...bearer(token),
							accept: mediaType,
							"content-type": mediaType
						}
					}
				})
				const result = yield* requestJson(
					url,
					HttpClientRequest.get(url, { headers })
				)
				yield* Console.log(messages.getReport(url, result.status, result.body))
			})

		const doPost = (url: string, token: string, body: JsonValue) =>
			requestJson(
				url,
				HttpClientRequest.post(url, {
					headers: {
						...bearer(token),
						accept: "application/json",
						"content-type": "application/json"
					}
				}).pipe(HttpClientRequest.bodyJsonUnsafe(body))
			)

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

		const deleteById: ApiClient["deleteById"] = (endpoint, id) =>
			Effect.gen(function* () {
				const url = yield* collectionUrl(endpoint)
				const token = yield* requireToken()
				const deleteUrl = `${url}/${encodeURIComponent(id)}`
				yield* Console.log(messages.deleteByIdStarting(url, id))
				const result = yield* requestJson(
					deleteUrl,
					HttpClientRequest.make("DELETE")(deleteUrl, { headers: bearer(token) })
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
					HttpClientRequest.get(collection, { headers: bearer(token) })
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
							HttpClientRequest.make("DELETE")(deleteUrl, { headers: bearer(token) })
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

		return { authenticate, get, post, postBatch, deleteById, deleteAll }
	})
