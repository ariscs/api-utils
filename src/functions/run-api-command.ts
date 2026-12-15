import { Console, Effect, Option, Terminal } from "effect"
import { Prompt } from "effect/cli"

import { makeApiClient } from "../api-client.js"
import {
	readBatchBodyFile,
	resolvePostBody,
	writeDetailMissReport
} from "../body.js"
import { loadConfig, type TargetEnvironment } from "../config.js"
import {
	buildCriteria,
	matchesCriteria,
	parseMatchMappings,
	resolveDetailTable,
	sanitizeFieldName,
	type DetailCriteria,
	type MatchMapping
} from "../detail-table.js"
import { makePrompter, type Prompter } from "../prompting.js"
import { CliError } from "../utils/cli-error.js"
import type { JsonObject } from "../utils/json.js"
import { messages } from "../utils/messages.js"

const defaultDetailMissReportPath = "./post-detail-table-misses.json"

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

type Method =
	| "GET"
	| "POST"
	| "POST_DETAIL_TABLE"
	| "DELETE_ALL"
	| "DELETE_BY_ID"

export interface RunApiCommandOptions {
	readonly env: Option.Option<TargetEnvironment>
	readonly endpoint: Option.Option<string>
	readonly method: Option.Option<Method>
	readonly apiVersion: Option.Option<string>
	readonly bodyFile: Option.Option<string>
	readonly headerEndpoint: Option.Option<string>
	readonly matchMappings: Option.Option<string>
	readonly headerReferenceField: Option.Option<string>
	readonly reportFile: Option.Option<string>
}

const resolveMatchMappings = (
	prompter: Prompter,
	matchMappings: Option.Option<string>
): Effect.Effect<ReadonlyArray<MatchMapping>, CliError> =>
	Effect.gen(function* () {
		if (Option.isSome(matchMappings)) {
			const parsed = parseMatchMappings(matchMappings.value)
			if (parsed.kind === "invalid") {
				return yield* Effect.fail(new CliError({ message: parsed.reason }))
			}
			return parsed.mappings
		}
		let mappings: ReadonlyArray<MatchMapping> = []
		while (mappings.length === 0) {
			const raw = yield* prompter.askLineNonEmpty(messages.matchMappingsPrompt)
			const parsed = parseMatchMappings(raw)
			if (parsed.kind === "invalid") {
				yield* Console.log(messages.invalidInput(parsed.reason))
				continue
			}
			mappings = parsed.mappings
		}
		return mappings
	})

const resolveHeaderReferenceField = (
	prompter: Prompter,
	headerReferenceField: Option.Option<string>
): Effect.Effect<string, CliError> =>
	Effect.gen(function* () {
		if (Option.isSome(headerReferenceField)) {
			const name = sanitizeFieldName(headerReferenceField.value)
			if (name === null) {
				return yield* Effect.fail(
					new CliError({
						message: `invalid header reference field "${headerReferenceField.value}": expected a single field name`
					})
				)
			}
			return name
		}
		let name: string | null = null
		while (name === null) {
			const raw = yield* prompter.askLineNonEmpty(
				messages.headerReferenceFieldPrompt
			)
			name = sanitizeFieldName(raw)
			if (name === null) {
				yield* Console.log(
					messages.invalidInput(
						`invalid header reference field "${raw}": expected a single field name`
					)
				)
			}
		}
		return name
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
			method !== "POST_DETAIL_TABLE"
		) {
			return yield* Effect.fail(
				new CliError({
					message: `--body-file is only supported for POST and POST_DETAIL_TABLE (got ${method})`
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

		let headerEndpoint = ""
		let matchMappings: ReadonlyArray<MatchMapping> = []
		let headerReferenceField = ""
		let detailBodyFile = ""
		let reportFilePath = defaultDetailMissReportPath
		if (method === "POST_DETAIL_TABLE") {
			headerEndpoint = yield* Option.match(headerEndpointOption, {
				onNone: () => prompter.askLineNonEmpty(messages.headerEndpointPrompt),
				onSome: (value) => Effect.succeed(value)
			})
			matchMappings = yield* resolveMatchMappings(prompter, matchMappingsOption)
			headerReferenceField = yield* resolveHeaderReferenceField(
				prompter,
				headerReferenceFieldOption
			)
			detailBodyFile = yield* Option.match(bodyFile, {
				onNone: () => prompter.askLineNonEmpty(messages.bodyFilePathPrompt),
				onSome: (value) => Effect.succeed(value)
			})
			reportFilePath = yield* Option.match(reportFileOption, {
				onNone: () => Effect.succeed(defaultDetailMissReportPath),
				onSome: (value) => Effect.succeed(value)
			})
		}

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

		if (method === "POST_DETAIL_TABLE") {
			const details = yield* readBatchBodyFile(detailBodyFile)
			if (details.length === 0) {
				yield* Console.log(messages.postComplete)
				return
			}

			const distinct = new Map<string, DetailCriteria>()
			for (const detail of details) {
				const built = buildCriteria(detail, matchMappings)
				if (built.kind === "ok" && !distinct.has(built.key)) {
					distinct.set(built.key, built.criteria)
				}
			}

			yield* Console.log(
				messages.detailResolvingStart(details.length, distinct.size)
			)

			const candidatesByKey = new Map<
				string,
				ReadonlyArray<JsonObject>
			>()
			const distinctEntries = [...distinct.entries()]
			for (const [i, [key, criteria]] of distinctEntries.entries()) {
				const records = yield* client.getByCriteria(
					headerEndpoint,
					criteria,
					apiVersion
				)
				const matched = records.filter((record) =>
					matchesCriteria(record, criteria)
				).length
				const summary = Object.entries(criteria)
					.map(([field, value]) => `${field}=${JSON.stringify(value)}`)
					.join(", ")
				yield* Console.log(
					messages.detailLookupProgress(
						i + 1,
						distinctEntries.length,
						summary,
						matched
					)
				)
				candidatesByKey.set(key, records)
			}

			const resolution = resolveDetailTable(
				details,
				matchMappings,
				headerReferenceField,
				candidatesByKey
			)
			if (resolution.failures.length > 0) {
				yield* writeDetailMissReport(reportFilePath, resolution.failures)
				yield* Console.log(
					messages.detailMissSummary(
						resolution.failures.length,
						reportFilePath
					)
				)
			}

			if (resolution.completed.length > 0) {
				const outcome = yield* client.postBatch(endpoint, resolution.completed)
				if (outcome.failures.length > 0) {
					yield* Console.log(
						messages.batchFailureSummary(outcome.failures.length, outcome.total)
					)
					yield* Console.log(messages.batchFailureDetails(outcome.failures))
				}
				yield* Console.log(messages.postComplete)
			}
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
