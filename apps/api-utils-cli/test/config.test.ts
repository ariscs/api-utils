import assert from "node:assert/strict"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "vitest"
import { Cause, Effect, Exit, Option } from "effect"
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"

import { loadConfig } from "../src/config.js"
import type { TargetEnvironment } from "../src/types/index.js"
import type { CliError } from "../src/utils/cli-error.js"

const writeEnv = async (content: string): Promise<string> => {
	const dir = await mkdtemp(join(tmpdir(), "effect-scripts-config-"))
	const path = join(dir, ".env")
	await writeFile(path, content, "utf8")
	return path
}

const loadExit = (path: string, env: TargetEnvironment) =>
	Effect.runPromiseExit(
		loadConfig(env, path).pipe(Effect.provide(NodeFileSystem.layer))
	)

const failureMessage = (exit: Exit.Exit<unknown, CliError>): string => {
	assert.ok(Exit.isFailure(exit), "expected failure")
	const failure = Cause.findErrorOption(exit.cause)
	assert.ok(Option.isSome(failure), "expected a typed CliError failure")
	return failure.value.message
}

describe("loadConfig", () => {
	test("returns validated configuration with auth/api defaults", async () => {
		const path = await writeEnv(
			"CA=https://ca.example\nUS=https://us.example\nKEY=sekret\n"
		)
		const exit = await loadExit(path, "US")

		assert.ok(Exit.isSuccess(exit))
		assert.deepEqual(exit.value, {
			baseUrl: "https://us.example",
			authPath: "/auth",
			apiPath: "api",
			key: "sekret"
		})
	})

	test("respects custom AUTH and API values verbatim", async () => {
		const path = await writeEnv(
			"EU=https://eu.example\nKEY=k\nAUTH=/custom-auth\nAPI=v2\n"
		)
		const exit = await loadExit(path, "EU")

		assert.ok(Exit.isSuccess(exit))
		assert.equal(exit.value.authPath, "/custom-auth")
		assert.equal(exit.value.apiPath, "v2")
	})

	test("fails when the chosen environment has no URL", async () => {
		const path = await writeEnv("CA=https://ca.example\nKEY=sekret\n")
		const exit = await loadExit(path, "EU")
		assert.equal(
			failureMessage(exit),
			'No URL defined for environment "EU" in .env'
		)
	})

	test("fails when KEY is missing", async () => {
		const path = await writeEnv("CA=https://ca.example\n")
		const exit = await loadExit(path, "CA")
		assert.equal(failureMessage(exit), "Missing KEY in .env")
	})

	test("fails when the file cannot be read", async () => {
		const dir = await mkdtemp(join(tmpdir(), "effect-scripts-config-"))
		const exit = await loadExit(join(dir, "missing.env"), "CA")
		assert.ok(
			failureMessage(exit).startsWith("Unable to read .env file:"),
			"read failure keeps the preserved message prefix"
		)
	})

	test("parser semantics: comments ignored, '=' kept inside values", async () => {
		const path = await writeEnv(
			"# a comment\n\nCA=https://ca.example\nKEY=a=b=c\nJUNKLINE\n"
		)
		const exit = await loadExit(path, "CA")

		assert.ok(Exit.isSuccess(exit))
		assert.equal(exit.value.key, "a=b=c")
		assert.equal(exit.value.baseUrl, "https://ca.example")
	})
})
