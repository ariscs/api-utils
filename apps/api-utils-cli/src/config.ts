import { Effect, FileSystem } from "effect"

import type { Configuration, TargetEnvironment } from "./types/index.js"
import { CliError } from "./utils/cli-error.js"

const parseDotEnv = (content: string): Record<string, string> => {
	const values: Record<string, string> = {}
	for (const rawLine of content.split("\n")) {
		const line = rawLine.trim()
		if (!line || line.startsWith("#")) continue
		const index = line.indexOf("=")
		if (index <= 0) continue
		const key = line.slice(0, index).trim()
		const value = line.slice(index + 1).trim()
		values[key] = value
	}
	return values
}

export const loadConfig = (
	env: TargetEnvironment,
	path = ".env"
): Effect.Effect<Configuration, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const content = yield* fs.readFileString(path, "utf8").pipe(
			Effect.mapError(
				(error) =>
					new CliError({ message: `Unable to read .env file: ${String(error)}` })
			)
		)

		const values = parseDotEnv(content)

		const baseUrl = values[env]
		if (!baseUrl) {
			return yield* Effect.fail(
				new CliError({
					message: `No URL defined for environment "${env}" in .env`
				})
			)
		}

		const key = values.KEY
		if (!key) {
			return yield* Effect.fail(new CliError({ message: "Missing KEY in .env" }))
		}

		return {
			baseUrl,
			authPath: values.AUTH ?? "/auth",
			apiPath: values.API ?? "api",
			key
		}
	})
