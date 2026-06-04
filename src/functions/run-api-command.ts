import { Console, Effect, Option } from "effect"

import { loadEnvFile } from "../utils/env.js"
import { CliError } from "../utils/cli-error.js"
import {
	auth,
	deleteByIdWithReporting,
	deleteAllWithReporting,
	doGet,
	postArraySequentially,
	postWithReporting
} from "../utils/http.js"
import {
	askForConfirmation,
	askLineJson,
	askLineNonEmpty
} from "../utils/input.js"
import { messages } from "../utils/messages.js"
import { normalizePathPart, toJson } from "../utils/json.js"

export interface RunApiCommandOptions {
	readonly env: "CA" | "US" | "EU"
	readonly endpoint: Option.Option<string>
	readonly method: "GET" | "POST" | "DELETE_ALL" | "DELETE_BY_ID"
	readonly apiVersion: Option.Option<string>
}

export const runApiCommand = ({
	env,
	endpoint: endpointOption,
	method,
	apiVersion
}: RunApiCommandOptions) =>
	Effect.gen(function* () {
		const envVars = yield* loadEnvFile

		const baseUrl = envVars[env]
		if (!baseUrl) {
			return yield* Effect.fail(
				new CliError({
					message: `No URL defined for environment "${env}" in .env`
				})
			)
		}

		const authPath = envVars.AUTH ?? "/auth"
		const apiPath = normalizePathPart(envVars.API ?? "api")
		const key = envVars.KEY

		if (!key) {
			return yield* Effect.fail(new CliError({ message: "Missing KEY in .env" }))
		}

		if (method === "DELETE_ALL") {
			const deleteConfirmed = yield* askForConfirmation(
				messages.deleteAllFirstConfirmation
			)
			if (!deleteConfirmed) {
				yield* Console.log(messages.deleteAllCancelled)
				return
			}
		}

		const endpointRaw = yield* Option.match(endpointOption, {
			onNone: () => askLineNonEmpty(messages.endpointPrompt),
			onSome: (value) => Effect.succeed(value)
		})
		const endpoint = normalizePathPart(endpointRaw)

		yield* Console.log(messages.authenticating(baseUrl))
		const token = yield* auth(baseUrl, authPath, key)
		yield* Console.log(messages.authSuccess)

		if (method === "GET") {
			const version = yield* Option.match(apiVersion, {
				onNone: () => Effect.succeed(Option.none<string>()),
				onSome: (value) => Effect.succeed(Option.some(normalizePathPart(value)))
			})
			const getUrl = `${baseUrl}/${apiPath}/${endpoint}`
			yield* Console.log(messages.fetching(getUrl))
			yield* doGet(getUrl, token, version)
			return
		}

		if (method === "DELETE_ALL") {
			const endpointConfirmed = yield* askForConfirmation(
				messages.deleteAllEndpointConfirmation(endpoint)
			)
			if (!endpointConfirmed) {
				yield* Console.log(messages.deleteAllCancelled)
				return
			}

			const collectionUrl = `${baseUrl}/${apiPath}/${endpoint}`
			yield* Console.log(messages.deleteAllStarting(collectionUrl))
			yield* deleteAllWithReporting(collectionUrl, token)
			return
		}

		if (method === "DELETE_BY_ID") {
			const id = yield* askLineNonEmpty(messages.deleteByIdPrompt)
			const collectionUrl = `${baseUrl}/${apiPath}/${endpoint}`
			yield* Console.log(messages.deleteByIdStarting(collectionUrl, id))
			yield* deleteByIdWithReporting(collectionUrl, token, id)
			return
		}

		const postUrl = `${baseUrl}/${apiPath}/${endpoint}`
		const rawBody = yield* askLineJson(messages.bodyPrompt)

		const parsedBody = yield* Effect.try({
			try: () => toJson(rawBody),
			catch: (error) =>
				new CliError({ message: `Invalid JSON body: ${String(error)}` })
		})

		if (Array.isArray(parsedBody)) {
			const allObjects = parsedBody.every(
				(item) =>
					typeof item === "object" && item !== null && !Array.isArray(item)
			)
			if (!allObjects) {
				return yield* Effect.fail(
					new CliError({
						message: "Array body: each element must be a plain JSON object"
					})
				)
			}
			yield* Console.log(messages.batchPosting(parsedBody.length, postUrl))
			yield* postArraySequentially(postUrl, token, parsedBody)
			yield* Console.log(messages.postComplete)
			return
		}

		yield* Console.log(messages.posting(postUrl))
		yield* postWithReporting(postUrl, token, parsedBody)
	}).pipe(
		Effect.catchTag("CliError", (error) => Console.error(messages.error(error.message)))
	)