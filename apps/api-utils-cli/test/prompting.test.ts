import assert from "node:assert/strict"
import { describe, test } from "vitest"
import {
	Cause,
	Console,
	Deferred,
	Effect,
	Exit,
	Option,
	Queue,
	Terminal
} from "effect"

import { makePrompter } from "../src/prompting.js"
import type { Prompter } from "../src/types/index.js"
import type { CliError } from "../src/utils/cli-error.js"
import { messages } from "../src/utils/messages.js"

class FakeTerminal {
	readonly displayed: Array<string> = []
	readError = false
	private readonly lines: Queue.Queue<string> = Effect.runSync(
		Queue.unbounded<string>()
	)
	private readonly waiters: Array<{
		readonly count: number
		readonly deferred: Deferred.Deferred<boolean>
	}> = []
	readonly terminal: Terminal.Terminal

	constructor() {
		const self = this
		this.terminal = {
			columns: Effect.succeed(80),
			rows: Effect.succeed(24),
			size: Effect.never,
			readInput: Effect.never,
			readLine: Effect.suspend(() =>
				self.readError
					? Effect.fail(new Terminal.QuitError())
					: Queue.take(self.lines)
			),
			display: (text: string) =>
				Effect.gen(function* () {
					self.displayed.push(text)
					for (const waiter of self.waiters) {
						if (self.displayed.length >= waiter.count) {
							yield* Deferred.succeed(waiter.deferred, true)
						}
					}
				})
		} as unknown as Terminal.Terminal
	}

	push = (line: string): void => {
		Effect.runSync(Queue.offer(this.lines, line))
	}

	waitForDisplay = (count: number): Effect.Effect<boolean> =>
		Effect.suspend(() => {
			if (this.displayed.length >= count) {
				return Effect.succeed(true)
			}
			const deferred = Deferred.makeUnsafe<boolean>()
			this.waiters.push({ count, deferred })
			return Deferred.await(deferred)
		})
}

const captureConsole = () => {
	const logs: Array<string> = []
	const testConsole: Console.Console = Object.assign(Object.create(console), {
		log: (...args: ReadonlyArray<unknown>) => {
			logs.push(args.map(String).join(" "))
		}
	})
	return { logs, testConsole }
}

const startDrive = <A>(
	fake: FakeTerminal,
	program: (prompter: Prompter) => Effect.Effect<A, CliError>,
	isTTY = true
) => {
	const { logs, testConsole } = captureConsole()
	const prompter = makePrompter(fake.terminal, { isTTY })
	const exitPromise = Effect.runPromiseExit(
		program(prompter).pipe(Effect.provideService(Console.Console, testConsole))
	)
	const answer = async (line: string, displayCount: number): Promise<void> => {
		await Effect.runPromise(fake.waitForDisplay(displayCount))
		fake.push(line)
	}
	return { exitPromise, answer, logs }
}

const successValue = <A>(exit: Exit.Exit<A, CliError>): A => {
	assert.ok(Exit.isSuccess(exit), "expected success")
	return exit.value
}

const failureMessage = (exit: Exit.Exit<unknown, CliError>): string => {
	assert.ok(Exit.isFailure(exit), "expected failure")
	const failure = Cause.findErrorOption(exit.cause)
	assert.ok(Option.isSome(failure), "expected a typed CliError failure")
	return failure.value.message
}

describe("drain", () => {
	test("stale buffered lines are drained before the real answer", async () => {
		const fake = new FakeTerminal()
		fake.push("stale-1")
		fake.push("stale-2")

		const { exitPromise, answer } = startDrive(fake, (p) =>
			p.askLineNonEmpty("Endpoint? ")
		)
		await answer("real answer", 1)

		assert.equal(successValue(await exitPromise), "real answer")
		assert.deepEqual(fake.displayed, ["Endpoint? "])
	})

	test("no drain on non-TTY: buffered lines are answers", async () => {
		const fake = new FakeTerminal()
		fake.push("first")
		fake.push("second")

		const prompter = makePrompter(fake.terminal, { isTTY: false })
		const result = await Effect.runPromise(prompter.askLineNonEmpty("Q? "))

		assert.equal(result, "first")
	})
})

describe("retries", () => {
	test("askLineNonEmpty retries on empty input and trims", async () => {
		const fake = new FakeTerminal()
		const { exitPromise, answer, logs } = startDrive(fake, (p) =>
			p.askLineNonEmpty("Endpoint? ")
		)

		await answer("   ", 1)
		await answer("  students  ", 2)

		assert.equal(successValue(await exitPromise), "students")
		assert.ok(logs.some((line) => line.includes(messages.emptyValue)))
	})

	test("askJsonValue retries on invalid JSON and returns the parsed value", async () => {
		const fake = new FakeTerminal()
		const { exitPromise, answer, logs } = startDrive(fake, (p) =>
			p.askJsonValue("Body? ")
		)

		await answer("not json", 1)
		await answer('{"a":1}', 2)

		assert.deepEqual(successValue(await exitPromise), { a: 1 })
		assert.ok(logs.some((line) => line.includes(messages.invalidJson)))
	})

	test("askForConfirmation retries on invalid answer, accepts YES", async () => {
		const fake = new FakeTerminal()
		const { exitPromise, answer, logs } = startDrive(fake, (p) =>
			p.askForConfirmation("Sure? ")
		)

		await answer("maybe", 1)
		await answer("YES", 2)

		assert.equal(successValue(await exitPromise), true)
		assert.ok(logs.some((line) => line.includes(messages.confirmationInvalid)))
	})

	test("askForConfirmation accepts no", async () => {
		const fake = new FakeTerminal()
		const { exitPromise, answer } = startDrive(fake, (p) =>
			p.askForConfirmation("Sure? ")
		)

		await answer("n", 1)

		assert.equal(successValue(await exitPromise), false)
	})
})

describe("read errors", () => {
	test("a failing readLine maps to the preserved CliError message", async () => {
		const fake = new FakeTerminal()
		fake.readError = true

		const prompter = makePrompter(fake.terminal, { isTTY: true })
		const exit = await Effect.runPromiseExit(prompter.askLineNonEmpty("Q? "))

		assert.ok(
			failureMessage(exit).startsWith("Failed to read input:"),
			"read failure keeps the preserved message prefix"
		)
	})
})
