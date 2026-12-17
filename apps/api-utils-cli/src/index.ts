import { Command, Flag } from "effect/cli"
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient"
import { Effect } from "effect"
import { runApiCommand } from "./functions/run-api-command.js"

// ---------------------------------------------------------------------------
// CLI options  (missing values are prompted for inside the handler)
// ---------------------------------------------------------------------------

const envOption = Flag.Literals("env", ["CA", "US", "EU"] as const).pipe(
	Flag.withAlias("e"),
	Flag.withDescription("Target environment (CA | US | EU)"),
	Flag.optional
)

const endpointOption = Flag.String("endpoint").pipe(
	Flag.withAlias("p"),
	Flag.withDescription("API sub-endpoint appended after /api"),
	Flag.optional
)

const methodOption = Flag.Literals("method", [
	"GET",
	"POST",
	"PUT",
	"POST_DETAIL_TABLE",
	"DELETE_ALL",
	"DELETE_BY_ID"
] as const).pipe(
	Flag.withAlias("m"),
	Flag.withDescription(
		"Action to run (GET, POST, PUT, POST_DETAIL_TABLE, DELETE_ALL, DELETE_BY_ID)"
	),
	Flag.optional
)

const bodyFileOption = Flag.String("body-file").pipe(
	Flag.withDescription("Path to JSON file used as the POST or PUT body"),
	Flag.optional
)

const headerEndpointOption = Flag.String("header-endpoint").pipe(
	Flag.withDescription(
		"Header table API sub-endpoint read by POST_DETAIL_TABLE"
	),
	Flag.optional
)

const matchMappingsOption = Flag.String("match-mappings").pipe(
	Flag.withDescription(
		"Comma-separated detailField=headerField mappings (POST_DETAIL_TABLE only)"
	),
	Flag.optional
)

const reportFileOption = Flag.String("report-file").pipe(
	Flag.withDescription(
		"Path of the POST_DETAIL_TABLE mismatch report (default ./post-detail-table-misses.json)"
	),
	Flag.optional
)

const headerReferenceFieldOption = Flag.String("header-reference-field").pipe(
	Flag.withDescription(
		"Detail field filled with the matched header id (POST_DETAIL_TABLE only)"
	),
	Flag.optional
)

// version is optional; when provided it is used to build the GET media type.
const apiVersionOption = Flag.String("api-version").pipe(
	Flag.withAlias("V"),
	Flag.withDescription(
		"Optional API version used for Hedtech vendor media type headers on GET"
	),
	Flag.optional
)

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

const command = Command.make(
	"api-utils-cli",
	{
		env: envOption,
		endpoint: endpointOption,
		method: methodOption,
		apiVersion: apiVersionOption,
		bodyFile: bodyFileOption,
		headerEndpoint: headerEndpointOption,
		matchMappings: matchMappingsOption,
		headerReferenceField: headerReferenceFieldOption,
		reportFile: reportFileOption
	},
	({ env, endpoint, method, apiVersion, bodyFile, headerEndpoint, matchMappings, headerReferenceField, reportFile }) =>
		runApiCommand({
			env,
			endpoint,
			method,
			apiVersion,
			bodyFile,
			headerEndpoint,
			matchMappings,
			headerReferenceField,
			reportFile
		})
)

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

Command.run(command, { version: "1.0.0" }).pipe(
	Effect.provide(NodeServices.layer),
	Effect.provide(NodeHttpClient.layerUndici),
	NodeRuntime.runMain
)
