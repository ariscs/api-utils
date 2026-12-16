import { Console, Effect, Option } from "effect"

import type { ApiClient, Prompter } from "../../types/index.js"
import { messages } from "../../utils/messages.js"
import { resolvePostBody } from "./body.js"

export const runPost = (
	client: ApiClient,
	prompter: Prompter,
	endpoint: string,
	bodyFile: Option.Option<string>
) =>
	Effect.gen(function* () {
		const postBody = yield* resolvePostBody(prompter, bodyFile)

		if (postBody.kind === "batch") {
			const outcome = yield* client.postBatch(endpoint, postBody.items)
			if (outcome.failures.length > 0) {
				yield* Console.log(
					messages.batchFailureSummary(outcome.failures.length, outcome.total)
				)
				yield* Console.log(messages.batchFailureDetails(outcome.failures))
			}
			yield* Console.log(messages.postComplete)
			return
		}

		yield* client.post(endpoint, postBody.body)
	})
