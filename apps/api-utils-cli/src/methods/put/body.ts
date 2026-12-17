import { Effect, FileSystem, Option } from "effect"

import { classify, readBodyFile } from "../../body.js"
import type { PostBody, Prompter } from "../../types/index.js"
import { CliError } from "../../utils/cli-error.js"
import { messages } from "../../utils/messages.js"

export const resolvePutBody = (
	prompter: Prompter,
	bodyFile: Option.Option<string>
): Effect.Effect<PostBody, CliError, FileSystem.FileSystem> =>
	Effect.gen(function* () {
		const parsed = yield* Option.match(bodyFile, {
			onNone: () => prompter.askJsonValue(messages.putBodyPrompt),
			onSome: (path) => readBodyFile(path)
		})
		return yield* classify(parsed)
	})
