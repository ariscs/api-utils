import { Command, Flag, Prompt } from "effect/cli"
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect } from "effect"
import { runApiCommand } from "./functions/run-api-command.js"
import { messages } from "./utils/messages.js"

// ---------------------------------------------------------------------------
// CLI options  (required ones carry interactive Prompt fallbacks)
// ---------------------------------------------------------------------------

const envOption = Flag.Literals("env", ["CA", "US", "EU"] as const).pipe(
	Flag.withAlias("e"),
	Flag.withDescription("Target environment (CA | US | EU)"),
	Flag.withFallbackPrompt(
		Prompt.Select({
			message: messages.envSelect,
			choices: [
				{ title: "Canada        (CA)", value: "CA" as const },
				{ title: "United States (US)", value: "US" as const },
				{ title: "Europe        (EU)", value: "EU" as const }
			]
		})
	)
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
	Flag.withFallbackPrompt(
		Prompt.Select({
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
	)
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
		apiVersion: apiVersionOption
	},
	({ env, endpoint, method, apiVersion }) =>
		runApiCommand({ env, endpoint, method, apiVersion })
)

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

Command.run(command, { version: "1.0.0" }).pipe(
	Effect.provide(NodeServices.layer),
	NodeRuntime.runMain
)
