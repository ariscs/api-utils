import { Effect } from "effect"

import type { ApiClient, Prompter } from "../../types/index.js"
import { messages } from "../../utils/messages.js"

export const runDeleteById = (
	client: ApiClient,
	prompter: Prompter,
	endpoint: string
) =>
	Effect.gen(function* () {
		const id = yield* prompter.askLineNonEmpty(messages.deleteByIdPrompt)
		yield* client.deleteById(endpoint, id)
	})
