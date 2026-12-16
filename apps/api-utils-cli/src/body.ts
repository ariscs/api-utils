import { Effect, FileSystem } from "effect"

import type { PostBody } from "./types/index.js"
import { CliError } from "./utils/cli-error.js"
import { toJson, type JsonObject, type JsonValue } from "./utils/json.js"

const isPlainObject = (item: JsonValue): item is JsonObject =>
	typeof item === "object" && item !== null && !Array.isArray(item)

export const classify = (
	parsed: JsonValue
): Effect.Effect<PostBody, CliError> => {
	if (!Array.isArray(parsed)) {
		return Effect.succeed({ kind: "single", body: parsed })
	}

	const items = parsed.filter(isPlainObject)
	if (items.length !== parsed.length) {
		return Effect.fail(
			new CliError({
				message: "Array body: each element must be a plain JSON object"
			})
		)
	}

	return Effect.succeed({ kind: "batch", items })
}

export const readBodyFile = (
	path: string
): Effect.Effect<JsonValue, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const content = yield* fs.readFileString(path, "utf8").pipe(
			Effect.mapError(
				(error) =>
					new CliError({
						message: `Unable to read body file "${path}": ${String(error)}`
					})
			)
		)
		try {
			return toJson(content)
		} catch (error) {
			return yield* Effect.fail(
				new CliError({
					message: `Invalid JSON in body file "${path}": ${String(error)}`
				})
			)
		}
	})
