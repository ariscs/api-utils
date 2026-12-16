import { Console, Effect, Option } from "effect"

import type {
	ApiClient,
	DetailCriteria,
	MatchMapping,
	PostDetailTableInputs,
	Prompter,
	ResolvePostDetailTableInputsOptions
} from "../../types/index.js"
import { CliError } from "../../utils/cli-error.js"
import type { JsonObject } from "../../utils/json.js"
import { messages } from "../../utils/messages.js"
import { readBatchBodyFile, writeDetailMissReport } from "./body.js"
import {
	buildCriteria,
	matchesCriteria,
	parseMatchMappings,
	resolveDetailTable,
	sanitizeFieldName
} from "./detail-table.js"

const defaultDetailMissReportPath = "./post-detail-table-misses.json"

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

export const resolvePostDetailTableInputs = (
	prompter: Prompter,
	{
		headerEndpoint: headerEndpointOption,
		matchMappings: matchMappingsOption,
		headerReferenceField: headerReferenceFieldOption,
		bodyFile,
		reportFile: reportFileOption
	}: ResolvePostDetailTableInputsOptions
): Effect.Effect<PostDetailTableInputs, CliError> =>
	Effect.gen(function* () {
		const headerEndpoint = yield* Option.match(headerEndpointOption, {
			onNone: () => prompter.askLineNonEmpty(messages.headerEndpointPrompt),
			onSome: (value) => Effect.succeed(value)
		})
		const matchMappings = yield* resolveMatchMappings(
			prompter,
			matchMappingsOption
		)
		const headerReferenceField = yield* resolveHeaderReferenceField(
			prompter,
			headerReferenceFieldOption
		)
		const detailBodyFile = yield* Option.match(bodyFile, {
			onNone: () => prompter.askLineNonEmpty(messages.bodyFilePathPrompt),
			onSome: (value) => Effect.succeed(value)
		})
		const reportFilePath = yield* Option.match(reportFileOption, {
			onNone: () => Effect.succeed(defaultDetailMissReportPath),
			onSome: (value) => Effect.succeed(value)
		})
		return {
			headerEndpoint,
			matchMappings,
			headerReferenceField,
			detailBodyFile,
			reportFilePath
		}
	})

export const runPostDetailTable = (
	client: ApiClient,
	endpoint: string,
	apiVersion: Option.Option<string>,
	inputs: PostDetailTableInputs
) =>
	Effect.gen(function* () {
		const {
			headerEndpoint,
			matchMappings,
			headerReferenceField,
			detailBodyFile,
			reportFilePath
		} = inputs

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
	})
