import { Effect, FileSystem, Option } from "effect"

import type { Prompter } from "./prompting.js"
import { CliError } from "./utils/cli-error.js"
import { toJson, type JsonObject, type JsonValue } from "./utils/json.js"
import { messages } from "./utils/messages.js"

export type PostBody =
	| { readonly kind: "single"; readonly body: JsonValue }
	| { readonly kind: "batch"; readonly items: ReadonlyArray<JsonObject> }

const isPlainObject = (item: JsonValue): item is JsonObject =>
	typeof item === "object" && item !== null && !Array.isArray(item)

const classify = (parsed: JsonValue): Effect.Effect<PostBody, CliError> => {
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

const readBodyFile = (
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

export const resolvePostBody = (
	prompter: Prompter,
	bodyFile: Option.Option<string>
): Effect.Effect<PostBody, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const parsed = yield* Option.match(bodyFile, {
			onNone: () => prompter.askJsonValue(messages.bodyPrompt),
			onSome: (path) => readBodyFile(path)
		})
		return yield* classify(parsed)
	})
