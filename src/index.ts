import { Command, Options, Prompt } from "@effect/cli"
import { NodeContext, NodeRuntime } from "@effect/platform-node"
import { Effect } from "effect"
import { runApiCommand } from "./functions/run-api-command.js"
import { messages } from "./utils/messages.js"

// ---------------------------------------------------------------------------
// CLI options  (required ones carry interactive Prompt fallbacks)
// ---------------------------------------------------------------------------

const envOption = Options.choice("env", ["CA", "US", "EU"] as const).pipe(
	Options.withAlias("e"),
	Options.withDescription("Target environment (CA | US | EU)"),
	Options.withFallbackPrompt(
		Prompt.select({
			message: messages.envSelect,
			choices: [
				{ title: "Canada        (CA)", value: "CA" as const },
				{ title: "United States (US)", value: "US" as const },
				{ title: "Europe        (EU)", value: "EU" as const }
			]
		})
	)
)

const endpointOption = Options.text("endpoint").pipe(
	Options.withAlias("p"),
	Options.withDescription("API sub-endpoint appended after /api"),
	Options.optional
)

const methodOption = Options.choice(
	"method",
	["GET", "POST", "DELETE_ALL", "DELETE_BY_ID"] as const
).pipe(
	Options.withAlias("m"),
	Options.withDescription("HTTP method or destructive utility action"),
	Options.withFallbackPrompt(
		Prompt.select({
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
const apiVersionOption = Options.text("api-version").pipe(
	Options.withAlias("V"),
	Options.withDescription(
		"Optional API version used for Hedtech vendor media type headers on GET"
	),
	Options.optional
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

const cli = Command.run(command, {
	name: "Effect API CLI",
	version: "v1.0.0"
})

cli(process.argv).pipe(Effect.provide(NodeContext.layer), NodeRuntime.runMain)