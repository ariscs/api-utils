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
	"DELETE_ALL",
	"DELETE_BY_ID"
] as const).pipe(
	Flag.withAlias("m"),
	Flag.withDescription("HTTP method or destructive utility action"),
	Flag.optional
)

const bodyFileOption = Flag.String("body-file").pipe(
	Flag.withDescription("Path to JSON file used as the POST body"),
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
	"effect-api-cli",
	{
		env: envOption,
		endpoint: endpointOption,
		method: methodOption,
		apiVersion: apiVersionOption,
		bodyFile: bodyFileOption
	},
	({ env, endpoint, method, apiVersion, bodyFile }) =>
		runApiCommand({ env, endpoint, method, apiVersion, bodyFile })
)

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

Command.run(command, { version: "1.0.0" }).pipe(
	Effect.provide(NodeServices.layer),
	Effect.provide(NodeHttpClient.layerUndici),
	NodeRuntime.runMain
)
