import { stdin } from "node:process"

import {
	Console,
	Duration,
	Effect,
	FileSystem,
	Option,
	Path,
	Terminal
} from "effect"
import { Prompt } from "effect/cli"

import { CliError } from "./utils/cli-error.js"
import { toJson, type JsonValue } from "./utils/json.js"
import { messages } from "./utils/messages.js"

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

// Reads go through the Terminal service (provided by NodeServices.layer at
// bootstrap) so stdin has a single owner alongside the CLI Prompt machinery.
// Owning node:readline here starved later prompts: each closed interface
// buffered/discarded stdin and left it ended, hanging the next question.
//
// Terminal.readLine shares a queue with the readline interface that
// Prompt.Select drives (readInput), so Enter/arrow presses from an earlier
// selection sit in that queue as stale lines and would be consumed as bogus
// answers. Drain already-queued lines before every prompting operation.
// TTY only: Prompts (the source of stale lines) never run on pipes, and
// draining there would discard legitimately piped input.
export const makePrompter = (
	terminal: Terminal.Terminal,
	options?: { readonly isTTY?: boolean }
): Prompter => {
	const isTTY = options?.isTTY ?? stdin.isTTY ?? false

	const drainQueuedLines: Effect.Effect<void> = Effect.gen(function* () {
		if (!isTTY) return
		let drained: Option.Option<string>
		do {
			drained = yield* terminal.readLine.pipe(
				Effect.timeout(Duration.zero),
				Effect.option
			)
		} while (Option.isSome(drained))
	})

	const readFailure = (error: unknown) =>
		new CliError({ message: `Failed to read input: ${String(error)}` })

	const askLine = (question: string): Effect.Effect<string, CliError> =>
		Effect.gen(function* () {
			yield* drainQueuedLines
			yield* terminal.display(question)
			const line = yield* terminal.readLine
			return line.trim()
		}).pipe(Effect.mapError(readFailure))

	const askLineNonEmpty = (
		question: string
	): Effect.Effect<string, CliError> =>
		Effect.gen(function* () {
			const value = yield* askLine(question)
			if (value.length > 0) {
				return value
			}
			yield* Console.log(messages.emptyValue)
			return yield* askLineNonEmpty(question)
		})

	const askJsonValue = (
		question: string
	): Effect.Effect<JsonValue, CliError> =>
		Effect.gen(function* () {
			const value = yield* askLineNonEmpty(question)
			try {
				return toJson(value)
			} catch {
				yield* Console.log(messages.invalidJson)
				return yield* askJsonValue(question)
			}
		})

	const askForConfirmation = (
		question: string
	): Effect.Effect<boolean, CliError> =>
		Effect.gen(function* () {
			const value = yield* askLineNonEmpty(question)
			const normalizedValue = value.trim().toLowerCase()
			if (normalizedValue === "yes" || normalizedValue === "y") {
				return true
			}
			if (normalizedValue === "no" || normalizedValue === "n") {
				return false
			}
			yield* Console.log(messages.confirmationInvalid)
			return yield* askForConfirmation(question)
		})

	const runSelect: Prompter["runSelect"] = (prompt) =>
		Effect.gen(function* () {
			yield* drainQueuedLines
			return yield* Prompt.run(prompt).pipe(
				Effect.provideService(Terminal.Terminal, terminal)
			)
		}).pipe(Effect.mapError(readFailure))

	return { runSelect, askLineNonEmpty, askJsonValue, askForConfirmation }
}
