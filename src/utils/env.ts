import { Effect } from "effect"
import { readFile } from "node:fs/promises"

import { CliError } from "./cli-error.js"

export const parseDotEnv = (content: string): Record<string, string> => {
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

export const loadEnvFile = Effect.tryPromise({
	try: async () => {
		const raw = await readFile(".env", "utf8")
		return parseDotEnv(raw)
	},
	catch: (error) =>
		new CliError({ message: `Unable to read .env file: ${String(error)}` })
})