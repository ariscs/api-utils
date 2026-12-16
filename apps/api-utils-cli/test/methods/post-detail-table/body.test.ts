import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "vitest"
import { Cause, Effect, Exit, Option } from "effect"
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"

import {
	readBatchBodyFile,
	writeDetailMissReport
} from "../../../src/methods/post-detail-table/body.js"
import type { DetailResolutionFailure } from "../../../src/types/index.js"
import type { CliError } from "../../../src/utils/cli-error.js"

const writeBodyFile = async (content: string): Promise<string> => {
	const dir = await mkdtemp(join(tmpdir(), "effect-scripts-body-"))
	const path = join(dir, "body.json")
	await writeFile(path, content, "utf8")
	return path
}

const failureMessage = (exit: Exit.Exit<unknown, CliError>): string => {
	assert.ok(Exit.isFailure(exit), "expected failure")
	const failure = Cause.findErrorOption(exit.cause)
	assert.ok(Option.isSome(failure), "expected a typed CliError failure")
	return failure.value.message
}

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
