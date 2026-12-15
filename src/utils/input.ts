import { Console, Effect, Terminal } from "effect"

import { CliError } from "./cli-error.js"
import { messages } from "./messages.js"

// Reads go through the Terminal service (provided by NodeServices.layer at
// bootstrap) so stdin has a single owner alongside the CLI Prompt machinery.
// Owning node:readline here starved later prompts: each closed interface
// buffered/discarded stdin and left it ended, hanging the next question.
export const askLine = (
	question: string
): Effect.Effect<string, CliError, Terminal.Terminal> =>
	Effect.gen(function* () {
		const terminal = yield* Terminal.Terminal
		yield* terminal.display(question)
		const line = yield* terminal.readLine
		return line.trim()
	}).pipe(
		Effect.mapError(
			(error) => new CliError({ message: `Failed to read input: ${String(error)}` })
		)
	)

export const askLineNonEmpty = (
	question: string
): Effect.Effect<string, CliError, Terminal.Terminal> =>
	askLine(question).pipe(
		Effect.andThen((value) =>
			value.length > 0
				? Effect.succeed(value)
				: Console.log(messages.emptyValue).pipe(
						Effect.andThen(() => askLineNonEmpty(question))
					)
		)
	)

export const askLineJson = (
	question: string
): Effect.Effect<string, CliError, Terminal.Terminal> =>
	askLineNonEmpty(question).pipe(
		Effect.andThen((value) => {
			try {
				JSON.parse(value)
				return Effect.succeed(value)
			} catch {
				return Console.log(messages.invalidJson).pipe(
					Effect.andThen(() => askLineJson(question))
				)
			}
		})
	)

export const askForConfirmation = (
	question: string
): Effect.Effect<boolean, CliError, Terminal.Terminal> =>
	askLineNonEmpty(question).pipe(
		Effect.andThen((value) => {
			const normalizedValue = value.trim().toLowerCase()
			if (normalizedValue === "yes" || normalizedValue === "y") {
				return Effect.succeed(true)
			}
			if (normalizedValue === "no" || normalizedValue === "n") {
				return Effect.succeed(false)
			}
			return Console.log(messages.confirmationInvalid).pipe(
				Effect.andThen(() => askForConfirmation(question))
			)
		})
	)