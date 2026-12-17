import assert from "node:assert/strict"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "vitest"
import { Cause, Effect, Exit, Option } from "effect"
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"

import { resolvePutBody } from "../../../src/methods/put/body.js"
import type { PostBody, Prompter } from "../../../src/types/index.js"
import type { CliError } from "../../../src/utils/cli-error.js"
import type { JsonValue } from "../../../src/utils/json.js"

const stubPrompter = (value: JsonValue): Prompter => ({
	runSelect: () => Effect.die("unused"),
	askLineNonEmpty: () => Effect.die("unused"),
	askJsonValue: () => Effect.succeed(value),
	askForConfirmation: () => Effect.die("unused")
})

const dyingPrompter: Prompter = {
	runSelect: () => Effect.die("must not prompt in file mode"),
	askLineNonEmpty: () => Effect.die("must not prompt in file mode"),
	askJsonValue: () => Effect.die("must not prompt in file mode"),
	askForConfirmation: () => Effect.die("must not prompt in file mode")
}

const resolveExit = (prompter: Prompter, bodyFile: Option.Option<string>) =>
	Effect.runPromiseExit(
		resolvePutBody(prompter, bodyFile).pipe(
			Effect.provide(NodeFileSystem.layer)
		)
	)

const writeBodyFile = async (content: string): Promise<string> => {
	const dir = await mkdtemp(join(tmpdir(), "effect-scripts-put-body-"))
	const path = join(dir, "body.json")
	await writeFile(path, content, "utf8")
	return path
}

const successValue = (exit: Exit.Exit<PostBody, CliError>): PostBody => {
	assert.ok(Exit.isSuccess(exit), "expected success")
	return exit.value
}

const failureMessage = (exit: Exit.Exit<unknown, CliError>): string => {
	assert.ok(Exit.isFailure(exit), "expected failure")
	const failure = Cause.findErrorOption(exit.cause)
	assert.ok(Option.isSome(failure), "expected a typed CliError failure")
	return failure.value.message
}

describe("resolvePutBody", () => {
	test("single object from prompt passes through as single", async () => {
		const exit = await resolveExit(
			stubPrompter({ id: 42, name: "Demo" }),
			Option.none()
		)
		assert.deepEqual(successValue(exit), {
			kind: "single",
			body: { id: 42, name: "Demo" }
		})
	})

	test("array-of-objects file becomes a batch, without prompting", async () => {
		const path = await writeBodyFile('[{"id":1},{"id":2}]')
		const exit = await resolveExit(dyingPrompter, Option.some(path))
		assert.deepEqual(successValue(exit), {
			kind: "batch",
			items: [{ id: 1 }, { id: 2 }]
		})
	})

	test("invalid JSON file fails with the invalid-JSON message naming the path", async () => {
		const path = await writeBodyFile("{not json")
		const exit = await resolveExit(dyingPrompter, Option.some(path))
		assert.ok(
			failureMessage(exit).startsWith(
				`Invalid JSON in body file "${path}":`
			),
			"invalid JSON names the body file path"
		)
	})
})
