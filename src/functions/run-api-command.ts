import { Console, Effect, Option, Terminal } from "effect"
import { Prompt } from "effect/cli"

import { makeApiClient } from "../api-client.js"
import { resolvePostBody } from "../body.js"
import { loadConfig, type TargetEnvironment } from "../config.js"
import { makePrompter } from "../prompting.js"
import { CliError } from "../utils/cli-error.js"
import { messages } from "../utils/messages.js"

const envPrompt = Prompt.Select({
	message: messages.envSelect,
	choices: [
		{ title: "Canada        (CA)", value: "CA" as const },
		{ title: "United States (US)", value: "US" as const },
		{ title: "Europe        (EU)", value: "EU" as const }
	]
})

const methodPrompt = Prompt.Select({
	message: messages.methodSelect,
	choices: [
		{ title: "📥 GET  - Retrieve data", value: "GET" as const },
		{ title: "📤 POST - Send data", value: "POST" as const },
		{
			title: "🗑️  DELETE BY ID - Delete one record by id",
			value: "DELETE_BY_ID" as const
		},
		{
			title: "🗑️  DELETE-ALL - Delete every record from a test table",
			value: "DELETE_ALL" as const
		}
	]
})

type Method = "GET" | "POST" | "DELETE_ALL" | "DELETE_BY_ID"

export interface RunApiCommandOptions {
	readonly env: Option.Option<TargetEnvironment>
	readonly endpoint: Option.Option<string>
	readonly method: Option.Option<Method>
	readonly apiVersion: Option.Option<string>
	readonly bodyFile: Option.Option<string>
}

export const runApiCommand = ({
	env: envOption,
	endpoint: endpointOption,
	method: methodOption,
	apiVersion,
	bodyFile
}: RunApiCommandOptions) =>
	Effect.gen(function* () {
		const terminal = yield* Terminal.Terminal
		const prompter = makePrompter(terminal)

		const env = yield* Option.match(envOption, {
			onNone: () => prompter.runSelect(envPrompt),
			onSome: (value) => Effect.succeed(value)
		})
		const config = yield* loadConfig(env)

		const method = yield* Option.match(methodOption, {
			onNone: () => prompter.runSelect(methodPrompt),
			onSome: (value) => Effect.succeed(value)
		})

		if (Option.isSome(bodyFile) && method !== "POST") {
			return yield* Effect.fail(
				new CliError({
					message: `--body-file is only supported for POST (got ${method})`
				})
			)
		}

		if (method === "DELETE_ALL") {
			const deleteConfirmed = yield* prompter.askForConfirmation(
				messages.deleteAllFirstConfirmation
			)
			if (!deleteConfirmed) {
				yield* Console.log(messages.deleteAllCancelled)
				return
			}
		}

		const endpoint = yield* Option.match(endpointOption, {
			onNone: () => prompter.askLineNonEmpty(messages.endpointPrompt),
			onSome: (value) => Effect.succeed(value)
		})

		yield* Console.log(messages.authenticating(config.baseUrl))
		const client = yield* makeApiClient(config)
		yield* client.authenticate
		yield* Console.log(messages.authSuccess)

		if (method === "GET") {
			yield* client.get(endpoint, apiVersion)
			return
		}

		if (method === "DELETE_ALL") {
			const endpointConfirmed = yield* prompter.askForConfirmation(
				messages.deleteAllEndpointConfirmation(endpoint)
			)
			if (!endpointConfirmed) {
				yield* Console.log(messages.deleteAllCancelled)
				return
			}

			const outcome = yield* client.deleteAll(endpoint)
			if (outcome.deleted === 0 && outcome.skipped.length === 0) {
				yield* Console.log(messages.deleteAllNoRecords)
			} else {
				yield* Console.log(
					messages.deleteAllSummary(outcome.deleted, outcome.skipped.length)
				)
				if (outcome.skipped.length > 0) {
					yield* Console.log(messages.deleteAllSkippedList(outcome.skipped))
				}
			}
			return
		}

		if (method === "DELETE_BY_ID") {
			const id = yield* prompter.askLineNonEmpty(messages.deleteByIdPrompt)
			yield* client.deleteById(endpoint, id)
			return
		}

		const postBody = yield* resolvePostBody(prompter, bodyFile)

		if (postBody.kind === "batch") {
			const outcome = yield* client.postBatch(endpoint, postBody.items)
			if (outcome.failures.length > 0) {
				yield* Console.log(
					messages.batchFailureSummary(outcome.failures.length, outcome.total)
				)
				yield* Console.log(messages.batchFailureDetails(outcome.failures))
			}
			yield* Console.log(messages.postComplete)
			return
		}

		yield* client.post(endpoint, postBody.body)
	}).pipe(
		Effect.catchTag("CliError", (error) => Console.error(messages.error(error.message)))
	)
