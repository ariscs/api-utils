import { Console, Effect, Option } from "effect"

import type { ApiClient, Prompter } from "../../types/index.js"
import { messages } from "../../utils/messages.js"
import { resolvePutBody } from "./body.js"

export const runPut = (
	client: ApiClient,
	prompter: Prompter,
	endpoint: string,
	bodyFile: Option.Option<string>
) =>
	Effect.gen(function* () {
		const putBody = yield* resolvePutBody(prompter, bodyFile)

		if (putBody.kind === "batch") {
			const outcome = yield* client.putBatch(endpoint, putBody.items)
			if (outcome.failures.length > 0) {
				yield* Console.log(
					messages.batchPutFailureSummary(
						outcome.failures.length,
						outcome.total
					)
				)
				yield* Console.log(messages.batchFailureDetails(outcome.failures))
			}
			yield* Console.log(messages.putComplete)
			return
		}

		yield* client.put(endpoint, putBody.body)
	})
