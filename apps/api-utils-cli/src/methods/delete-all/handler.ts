import { Console, Effect } from "effect"

import type { ApiClient, Prompter } from "../../types/index.js"
import { messages } from "../../utils/messages.js"

export const runDeleteAll = (
	client: ApiClient,
	prompter: Prompter,
	endpoint: string
) =>
	Effect.gen(function* () {
		const endpointConfirmed = yield* prompter.askForConfirmation(
			messages.deleteAllEndpointConfirmation(endpoint)
		)
		if (!endpointConfirmed) {
			yield* Console.log(messages.deleteAllCancelled)
			return
		}

		const outcome = yield* client.deleteAll(endpoint)
		if (outcome.deleted === 0 && outcome.skipped.length === 0) {
			yield* Console.log(messages.deleteAllNoRecords)
		} else {
			yield* Console.log(
				messages.deleteAllSummary(outcome.deleted, outcome.skipped.length)
			)
			if (outcome.skipped.length > 0) {
				yield* Console.log(messages.deleteAllSkippedList(outcome.skipped))
			}
		}
	})
