import { Effect, FileSystem } from "effect"

import { classify, readBodyFile } from "../../body.js"
import { CliError } from "../../utils/cli-error.js"
import type { JsonObject } from "../../utils/json.js"
import type { DetailResolutionFailure } from "../../types/index.js"

export const readBatchBodyFile = (
	path: string
): Effect.Effect<ReadonlyArray<JsonObject>, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const parsed = yield* readBodyFile(path)
		const postBody = yield* classify(parsed)
		if (postBody.kind !== "batch") {
			return yield* Effect.fail(
				new CliError({
					message: `POST_DETAIL_TABLE body file "${path}" must contain a JSON array of detail objects`
				})
			)
		}
		return postBody.items
	})

export const writeDetailMissReport = (
	path: string,
	failures: ReadonlyArray<DetailResolutionFailure>
): Effect.Effect<void, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs
			.writeFileString(path, `${JSON.stringify(failures, null, 2)}\n`)
			.pipe(
				Effect.mapError(
					(error) =>
						new CliError({
							message: `Unable to write detail miss report "${path}": ${String(error)}`
						})
				)
			)
	})
