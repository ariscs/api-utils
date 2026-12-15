import { Console, Effect, Option, Result } from "effect"

import { CliError } from "./cli-error.js"
import { safeParseJson, type JsonValue } from "./json.js"
import { messages } from "./messages.js"

type DeleteCandidate = {
	readonly id: string
	readonly record: Record<string, unknown>
}

type BatchPostFailure = {
	readonly index: number
	readonly status: number
	readonly identifier: string
	readonly item: JsonValue
	readonly responseBody: unknown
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

		return candidate.flatMap((item) => {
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
	}

	return []
}

export const requestJson = (
	url: string,
	options?: RequestInit
): Effect.Effect<
	{ readonly status: number; readonly ok: boolean; readonly body: unknown },
	CliError
> =>
	Effect.tryPromise({
		try: async () => {
			const response = await fetch(url, options)
			const text = await response.text()
			const body = text.length > 0 ? safeParseJson(text) : null
			return { status: response.status, ok: response.ok, body }
		},
		catch: (error) =>
			new CliError({ message: `Request failed for ${url}: ${String(error)}` })
	})

export const extractToken = (payload: unknown): string | null => {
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

export const auth = (baseUrl: string, authPath: string, key: string) =>
	requestJson(`${baseUrl}${authPath}?expirationMinutes=10`, {
		method: "POST",
		headers: { authorization: `Bearer ${key}` }
	}).pipe(
		Effect.andThen((result) => {
			if (!result.ok) {
				return Effect.fail(
					new CliError({
						message: `Auth failed with status ${result.status}: ${JSON.stringify(result.body)}`
					})
				)
			}
			const token = extractToken(result.body)
			return token
				? Effect.succeed(token)
				: Effect.fail(
						new CliError({ message: "Auth response did not include a token" })
					)
		})
	)

const makeVersionedMediaType = (version: string) =>
	`application/vnd.hedtech.integration.v${version}+json`

export const doGet = (
	url: string,
	token: string,
	version: Option.Option<string>
) =>
	requestJson(url, {
		method: "GET",
		headers: Option.match(version, {
			onNone: () => ({ authorization: `Bearer ${token}` }),
			onSome: (value) => {
				const mediaType = makeVersionedMediaType(value)
				return {
					authorization: `Bearer ${token}`,
					accept: mediaType,
					"content-type": mediaType
				}
			}
		})
	}).pipe(
		Effect.andThen((result) =>
			Console.log(messages.getReport(url, result.status, result.body))
		)
	)

export const doPost = (url: string, token: string, body: JsonValue) =>
	requestJson(url, {
		method: "POST",
		headers: {
			authorization: `Bearer ${token}`,
			accept: "application/json",
			"content-type": "application/json"
		},
		body: JSON.stringify(body)
	})

export const postWithReporting = (url: string, token: string, body: JsonValue) =>
	doPost(url, token, body).pipe(
		Effect.andThen((result) =>
			Console.log(messages.postReport(url, result.status, result.body))
		)
	)

export const postArraySequentially = (
	url: string,
	token: string,
	items: ReadonlyArray<JsonValue>
) =>
	Effect.gen(function* () {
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

		if (failures.length > 0) {
			yield* Console.log(messages.batchFailureSummary(failures.length, items.length))
			yield* Console.log(messages.batchFailureDetails(failures))
		}
	})

export const deleteByIdWithReporting = (
	collectionUrl: string,
	token: string,
	id: string
) => {
	const deleteUrl = `${collectionUrl}/${encodeURIComponent(id)}`
	return requestJson(deleteUrl, {
		method: "DELETE",
		headers: { authorization: `Bearer ${token}` }
	}).pipe(
		Effect.andThen((result) =>
			Console.log(messages.deleteByIdReport(deleteUrl, result.status, result.body))
		)
	)
}

export const deleteAllWithReporting = (collectionUrl: string, token: string) =>
	requestJson(collectionUrl, {
		method: "GET",
		headers: { authorization: `Bearer ${token}` }
	}).pipe(
		Effect.andThen((result) => {
			if (!result.ok) {
				return Effect.fail(
					new CliError({
						message: `Failed to load records for delete-all. Status ${result.status}: ${JSON.stringify(result.body)}`
					})
				)
			}

			const candidates = extractDeleteCandidates(result.body)
			if (candidates.length === 0) {
				return Console.log(messages.deleteAllNoRecords)
			}

			return Effect.gen(function* () {
				const skipped: Array<Record<string, unknown>> = []
				let successful = 0

				for (const [index, candidate] of candidates.entries()) {
					yield* Console.log(
						messages.deleteAllProgress(index + 1, candidates.length, candidate.id)
					)

					const deleteResult = yield* Effect.result(
						requestJson(`${collectionUrl}/${encodeURIComponent(candidate.id)}`, {
							method: "DELETE",
							headers: { authorization: `Bearer ${token}` }
						})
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

				yield* Console.log(
					messages.deleteAllSummary(successful, skipped.length)
				)
				if (skipped.length > 0) {
					yield* Console.log(messages.deleteAllSkippedList(skipped))
				}
			})
		})
	)