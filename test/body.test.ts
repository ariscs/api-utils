import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "vitest"
import { Cause, Effect, Exit, Option } from "effect"
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"

import {
	readBatchBodyFile,
	resolvePostBody,
	writeDetailMissReport,
	type PostBody
} from "../src/body.js"
import type { DetailResolutionFailure } from "../src/detail-table.js"
import type { Prompter } from "../src/prompting.js"
import type { CliError } from "../src/utils/cli-error.js"
import type { JsonValue } from "../src/utils/json.js"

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
		resolvePostBody(prompter, bodyFile).pipe(
			Effect.provide(NodeFileSystem.layer)
		)
	)

const writeBodyFile = async (content: string): Promise<string> => {
	const dir = await mkdtemp(join(tmpdir(), "effect-scripts-body-"))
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

describe("resolvePostBody via prompt", () => {
	test("single object body passes through as single", async () => {
		const exit = await resolveExit(
			stubPrompter({ code: "D001", name: "Demo" }),
			Option.none()
		)
		assert.deepEqual(successValue(exit), {
			kind: "single",
			body: { code: "D001", name: "Demo" }
		})
	})

	test("scalar body passes through as single", async () => {
		const exit = await resolveExit(stubPrompter("hello"), Option.none())
		assert.deepEqual(successValue(exit), { kind: "single", body: "hello" })
	})

	test("array of objects becomes a batch", async () => {
		const exit = await resolveExit(
			stubPrompter([{ code: "A" }, { code: "B" }]),
			Option.none()
		)
		assert.deepEqual(successValue(exit), {
			kind: "batch",
			items: [{ code: "A" }, { code: "B" }]
		})
	})

	test("array containing a non-object fails with the preserved message", async () => {
		const exit = await resolveExit(
			stubPrompter([1, { code: "A" }]),
			Option.none()
		)
		assert.equal(
			failureMessage(exit),
			"Array body: each element must be a plain JSON object"
		)
	})
})

describe("resolvePostBody via --body-file", () => {
	test("multi-line pretty JSON file becomes single, without prompting", async () => {
		const path = await writeBodyFile(
			'{\n  "code": "D001",\n  "name": "Demo",\n  "tags": [\n    "a",\n    "b"\n  ]\n}\n'
		)
		const exit = await resolveExit(dyingPrompter, Option.some(path))
		assert.deepEqual(successValue(exit), {
			kind: "single",
			body: { code: "D001", name: "Demo", tags: ["a", "b"] }
		})
	})

	test("array-of-objects file becomes a batch, without prompting", async () => {
		const path = await writeBodyFile('[\n  {"code": "A"},\n  {"code": "B"}\n]\n')
		const exit = await resolveExit(dyingPrompter, Option.some(path))
		assert.deepEqual(successValue(exit), {
			kind: "batch",
			items: [{ code: "A" }, { code: "B" }]
		})
	})

	test("missing file fails with the read-error message naming the path", async () => {
		const dir = await mkdtemp(join(tmpdir(), "effect-scripts-body-"))
		const path = join(dir, "missing.json")
		const exit = await resolveExit(dyingPrompter, Option.some(path))
		assert.ok(
			failureMessage(exit).startsWith(
				`Unable to read body file "${path}":`
			),
			"read failure names the body file path"
		)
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

	test("empty file fails as invalid JSON, with no special empty branch", async () => {
		const path = await writeBodyFile("")
		const exit = await resolveExit(dyingPrompter, Option.some(path))
		assert.ok(
			failureMessage(exit).startsWith(
				`Invalid JSON in body file "${path}":`
			),
			"empty file is invalid JSON"
		)
	})

	test("array file with a scalar fails with the preserved shape message", async () => {
		const path = await writeBodyFile('[1, {"code": "A"}]')
		const exit = await resolveExit(dyingPrompter, Option.some(path))
		assert.equal(
			failureMessage(exit),
			"Array body: each element must be a plain JSON object"
		)
	})
})

describe("readBatchBodyFile", () => {
	const readExit = (path: string) =>
		Effect.runPromiseExit(
			readBatchBodyFile(path).pipe(Effect.provide(NodeFileSystem.layer))
		)

	test("array-of-objects file returns its items", async () => {
		const path = await writeBodyFile('[{"code": "A"}, {"code": "B"}]')
		const exit = await readExit(path)
		assert.ok(Exit.isSuccess(exit), "expected success")
		if (Exit.isSuccess(exit)) {
			assert.deepEqual(exit.value, [{ code: "A" }, { code: "B" }])
		}
	})

	test("single-object file fails naming the path", async () => {
		const path = await writeBodyFile('{"code": "A"}')
		const exit = await readExit(path)
		assert.equal(
			failureMessage(exit),
			`POST_DETAIL_TABLE body file "${path}" must contain a JSON array of detail objects`
		)
	})

	test("array file with a scalar fails with the preserved shape message", async () => {
		const path = await writeBodyFile('[1, {"code": "A"}]')
		const exit = await readExit(path)
		assert.equal(
			failureMessage(exit),
			"Array body: each element must be a plain JSON object"
		)
	})
})

describe("writeDetailMissReport", () => {
	const failures: ReadonlyArray<DetailResolutionFailure> = [
		{
			index: 2,
			detail: { xregccrdMajrCode: "ENGL", xregccrdProgram: "AS_ENGL_MA" },
			reason: "no matching header",
			criteria: { xregccrhMajrCode: "ENGL", xregccrhProgram: "AS_ENGL_MA" }
		}
	]

	const writeExit = (path: string) =>
		Effect.runPromiseExit(
			writeDetailMissReport(path, failures).pipe(
				Effect.provide(NodeFileSystem.layer)
			)
		)

	test("writes the failures as a parseable JSON array", async () => {
		const dir = await mkdtemp(join(tmpdir(), "effect-scripts-body-"))
		const path = join(dir, "misses.json")
		const exit = await writeExit(path)
		assert.ok(Exit.isSuccess(exit), "expected success")

		const content = await readFile(path, "utf8")
		assert.deepEqual(JSON.parse(content), failures)
		assert.ok(content.endsWith("\n"), "report ends with a newline")
	})

	test("unwritable path fails naming the report path", async () => {
		const dir = await mkdtemp(join(tmpdir(), "effect-scripts-body-"))
		const path = join(dir, "missing-dir", "misses.json")
		const exit = await writeExit(path)
		assert.ok(
			failureMessage(exit).startsWith(
				`Unable to write detail miss report "${path}":`
			),
			"write failure names the report path"
		)
	})
})
