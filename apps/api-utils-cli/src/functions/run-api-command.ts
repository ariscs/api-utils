import { Console, Effect, Option, Terminal } from "effect"
import { Prompt } from "effect/cli"

import { makeApiClient } from "../api-client.js"
import { loadConfig } from "../config.js"
import { runDeleteAll } from "../methods/delete-all/handler.js"
import { runDeleteById } from "../methods/delete-by-id/handler.js"
import { runGet } from "../methods/get/handler.js"
import { runPost } from "../methods/post/handler.js"
import { runPut } from "../methods/put/handler.js"
import {
	resolvePostDetailTableInputs,
	runPostDetailTable
} from "../methods/post-detail-table/handler.js"
import { makePrompter } from "../prompting.js"
import type {
	PostDetailTableInputs,
	RunApiCommandOptions
} from "../types/index.js"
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
		{ title: "✏️  PUT  - Update existing data", value: "PUT" as const },
		{
			title: "🔗 POST DETAIL TABLE - Fill header reference, then post details",
			value: "POST_DETAIL_TABLE" as const
		},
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

export const runApiCommand = ({
	env: envOption,
	endpoint: endpointOption,
	method: methodOption,
	apiVersion,
	bodyFile,
	headerEndpoint: headerEndpointOption,
	matchMappings: matchMappingsOption,
	headerReferenceField: headerReferenceFieldOption,
	reportFile: reportFileOption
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

		if (
			Option.isSome(bodyFile) &&
			method !== "POST" &&
			method !== "PUT" &&
			method !== "POST_DETAIL_TABLE"
		) {
			return yield* Effect.fail(
				new CliError({
					message: `--body-file is only supported for POST, PUT and POST_DETAIL_TABLE (got ${method})`
				})
			)
		}

		if (method !== "POST_DETAIL_TABLE") {
			const unsupportedFlags: ReadonlyArray<
				readonly [Option.Option<string>, string]
			> = [
				[headerEndpointOption, "header-endpoint"],
				[matchMappingsOption, "match-mappings"],
				[headerReferenceFieldOption, "header-reference-field"],
				[reportFileOption, "report-file"]
			]
			const unsupported = unsupportedFlags.find(([option]) =>
				Option.isSome(option)
			)
			if (unsupported) {
				return yield* Effect.fail(
					new CliError({
						message: `--${unsupported[1]} is only supported for POST_DETAIL_TABLE (got ${method})`
					})
				)
			}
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

		let detailInputs: PostDetailTableInputs | null = null
		if (method === "POST_DETAIL_TABLE") {
			detailInputs = yield* resolvePostDetailTableInputs(prompter, {
				headerEndpoint: headerEndpointOption,
				matchMappings: matchMappingsOption,
				headerReferenceField: headerReferenceFieldOption,
				bodyFile,
				reportFile: reportFileOption
			})
		}

		yield* Console.log(messages.authenticating(config.baseUrl))
		const client = yield* makeApiClient(config)
		yield* client.authenticate
		yield* Console.log(messages.authSuccess)

		if (method === "GET") {
			yield* runGet(client, endpoint, apiVersion)
			return
		}

		if (method === "DELETE_ALL") {
			yield* runDeleteAll(client, prompter, endpoint)
			return
		}

		if (method === "DELETE_BY_ID") {
			yield* runDeleteById(client, prompter, endpoint)
			return
		}

		if (method === "PUT") {
			yield* runPut(client, prompter, endpoint, bodyFile)
			return
		}

		if (method === "POST_DETAIL_TABLE" && detailInputs !== null) {
			yield* runPostDetailTable(client, endpoint, apiVersion, detailInputs)
			return
		}

		yield* runPost(client, prompter, endpoint, bodyFile)
	}).pipe(
		Effect.catchTag("CliError", (error) => Console.error(messages.error(error.message)))
	)
