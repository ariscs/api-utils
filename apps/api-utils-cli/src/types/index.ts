import type { Effect, FileSystem, Option, Path } from "effect"
import type { Prompt } from "effect/cli"

import type { CliError } from "../utils/cli-error.js"
import type { JsonObject, JsonValue } from "../utils/json.js"

// config.ts

export type TargetEnvironment = "CA" | "US" | "EU"

/**
 * The validated settings for one target Environment.
 */
export interface Configuration {
	readonly baseUrl: string
	readonly authPath: string
	readonly apiPath: string
	readonly key: string
}

// body.ts

export type PostBody =
	| { readonly kind: "single"; readonly body: JsonValue }
	| { readonly kind: "batch"; readonly items: ReadonlyArray<JsonObject> }

// prompting.ts

export interface Prompter {
	readonly runSelect: <A>(
		prompt: Prompt.Prompt<A>
	) => Effect.Effect<A, CliError, FileSystem.FileSystem | Path.Path>
	readonly askLineNonEmpty: (
		question: string
	) => Effect.Effect<string, CliError>
	readonly askJsonValue: (
		question: string
	) => Effect.Effect<JsonValue, CliError>
	readonly askForConfirmation: (
		question: string
	) => Effect.Effect<boolean, CliError>
}

// api-client.ts

export interface ApiClientConfig {
	readonly baseUrl: string
	readonly authPath: string
	readonly apiPath: string
	readonly key: string
}

export interface ApiClient {
	readonly authenticate: Effect.Effect<void, CliError>
	readonly get: (
		endpoint: string,
		version: Option.Option<string>
	) => Effect.Effect<void, CliError>
	readonly getByCriteria: (
		endpoint: string,
		criteria: JsonObject,
		version: Option.Option<string>
	) => Effect.Effect<ReadonlyArray<JsonObject>, CliError>
	readonly post: (
		endpoint: string,
		body: JsonValue
	) => Effect.Effect<void, CliError>
	readonly postBatch: (
		endpoint: string,
		items: ReadonlyArray<JsonValue>
	) => Effect.Effect<BatchPostOutcome, CliError>
	readonly put: (
		endpoint: string,
		body: JsonValue
	) => Effect.Effect<void, CliError>
	readonly putBatch: (
		endpoint: string,
		items: ReadonlyArray<JsonValue>
	) => Effect.Effect<BatchPutOutcome, CliError>
	readonly deleteById: (
		endpoint: string,
		id: string
	) => Effect.Effect<void, CliError>
	readonly deleteAll: (
		endpoint: string
	) => Effect.Effect<DeleteAllOutcome, CliError>
}

export interface BatchPostOutcome {
	readonly failures: ReadonlyArray<BatchPostFailure>
	readonly total: number
}

export type SkippedRecord = Record<string, unknown> & {
	readonly reason: string
	readonly response?: unknown
}

export interface DeleteAllOutcome {
	readonly deleted: number
	readonly skipped: ReadonlyArray<SkippedRecord>
}

export interface BatchPostFailure {
	readonly index: number
	readonly status: number
	readonly identifier: string
	readonly item: JsonValue
	readonly responseBody: unknown
}

export interface BatchPutOutcome {
	readonly failures: ReadonlyArray<BatchPutFailure>
	readonly total: number
}

export interface BatchPutFailure {
	readonly index: number
	readonly status: number
	readonly identifier: string
	readonly item: JsonValue
	readonly responseBody: unknown
	readonly reason?: string
}

// functions/run-api-command.ts

export type Method =
	| "GET"
	| "POST"
	| "PUT"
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

// methods/post-detail-table/detail-table.ts

export type DetailCriteria = JsonObject

export interface MatchMapping {
	readonly detailField: string
	readonly headerField: string
}

export type MatchMappingParse =
	| { readonly kind: "ok"; readonly mappings: ReadonlyArray<MatchMapping> }
	| { readonly kind: "invalid"; readonly reason: string }

export type CriteriaBuild =
	| { readonly kind: "ok"; readonly criteria: DetailCriteria; readonly key: string }
	| { readonly kind: "ineligible"; readonly reason: string }

export interface DetailResolutionFailure {
	readonly index: number
	readonly detail: JsonObject
	readonly reason: string
	readonly criteria?: DetailCriteria
	readonly candidateIds?: ReadonlyArray<JsonValue>
}

export interface DetailTableResolution {
	readonly completed: ReadonlyArray<JsonObject>
	readonly failures: ReadonlyArray<DetailResolutionFailure>
}

// methods/post-detail-table/handler.ts

export interface PostDetailTableInputs {
	readonly headerEndpoint: string
	readonly matchMappings: ReadonlyArray<MatchMapping>
	readonly headerReferenceField: string
	readonly detailBodyFile: string
	readonly reportFilePath: string
}

export interface ResolvePostDetailTableInputsOptions {
	readonly headerEndpoint: Option.Option<string>
	readonly matchMappings: Option.Option<string>
	readonly headerReferenceField: Option.Option<string>
	readonly bodyFile: Option.Option<string>
	readonly reportFile: Option.Option<string>
}
