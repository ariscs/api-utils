import { Console, Effect } from "effect"
import * as Readline from "node:readline/promises"
import { stdin as rlInput, stdout as rlOutput } from "node:process"

import { CliError } from "./cli-error.js"
import { messages } from "./messages.js"

export const askLine = (question: string): Effect.Effect<string, CliError> =>
	Effect.acquireUseRelease(
		Effect.sync(() => Readline.createInterface({ input: rlInput, output: rlOutput })),
		(rl) =>
			Effect.tryPromise({
				try: () => rl.question(question),
				catch: (error) =>
					new CliError({ message: `Failed to read input: ${String(error)}` })
			}).pipe(Effect.map((value) => value.trim())),
		(rl) => Effect.sync(() => rl.close())
	)

export const askLineNonEmpty = (question: string): Effect.Effect<string, CliError> =>
	askLine(question).pipe(
		Effect.andThen((value) =>
			value.length > 0
				? Effect.succeed(value)
				: Console.log(messages.emptyValue).pipe(
						Effect.andThen(() => askLineNonEmpty(question))
					)
		)
	)

export const askLineJson = (question: string): Effect.Effect<string, CliError> =>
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
): Effect.Effect<boolean, CliError> =>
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