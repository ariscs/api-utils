import { Effect, Option } from "effect"

import type { ApiClient } from "../../types/index.js"

export const runGet = (
	client: ApiClient,
	endpoint: string,
	apiVersion: Option.Option<string>
) =>
	Effect.gen(function* () {
		yield* client.get(endpoint, apiVersion)
	})
