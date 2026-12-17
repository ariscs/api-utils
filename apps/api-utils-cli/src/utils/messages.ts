export const messages = {
	envSelect: "🌍 Choose environment:",
	methodSelect: "🧭 HTTP method:",
	endpointPrompt: "🛣️  API sub-endpoint (after /api): ",
	deleteByIdPrompt: "🆔 Record id to delete: ",
	bodyPrompt: "🧾 POST body (valid JSON): ",
	bodyFilePathPrompt: "🧾 Body JSON file path: ",
	headerEndpointPrompt: "🛣️  Header API sub-endpoint (after /api): ",
	matchMappingsPrompt: "🔗 Match mappings (detailField=headerField, …): ",
	invalidInput: (reason: string) => `⚠️ ${reason}`,
	headerReferenceFieldPrompt: "🆔 Header reference field: ",
	confirmationInvalid: "⚠️ Please answer yes or no.",
	emptyValue: "⚠️ Value cannot be empty.",
	invalidJson: "⚠️ Invalid JSON, try again.",
	authenticating: (baseUrl: string) => `\n🔐  Authenticating against ${baseUrl}...`,
	authSuccess: "✅ Auth successful.\n",
	fetching: (url: string) => `📥 Fetching ${url}...`,
	deleteAllFirstConfirmation:
		"⚠️  DELETE-ALL will remove every record from a table intended for testing only. Type yes to continue or no to cancel: ",
	deleteAllEndpointConfirmation: (endpoint: string) =>
		`⚠️  Final confirmation: delete every record from /api/${endpoint}? Type yes to continue or no to cancel: `,
	deleteAllCancelled: "ℹ️ Delete-all operation cancelled.",
	deleteAllStarting: (url: string) =>
		`🗑️  Loading records from ${url} before deleting them one by one...`,
	deleteByIdStarting: (url: string, id: string) =>
		`🗑️  Deleting record ${id} from ${url}/${encodeURIComponent(id)}...`,
	posting: (url: string) => `📤 Posting to ${url}...`,
	batchPosting: (count: number, url: string) =>
		`📦 Batch posting ${count} item(s) to ${url}...`,
	postComplete: "\n✅ All POST operations finished.",
	putBodyPrompt: "🧾 PUT body (valid JSON): ",
	putting: (url: string) => `📤 Putting to ${url}...`,
	putReport: (url: string, status: number, body: unknown) =>
		`\n📤 PUT ${url}\nStatus: ${status}\n${JSON.stringify(body, null, 2)}`,
	batchPutting: (count: number, url: string) =>
		`\n📦 Batch putting ${count} item(s) to ${url}...`,
	putComplete: "\n✅ All PUT operations finished.",
	batchPutFailureSummary: (failed: number, total: number) =>
		`\n⚠️ Batch PUT finished with ${failed} failed record(s) out of ${total}.`,
	batchItemSkipped: (index: number, total: number, reason: string) =>
		`⚠️ [${index}/${total}] Skipped: ${reason}`,
	deleteAllNoRecords: "ℹ️ No records with an id field were found to delete.",
	deleteAllProgress: (index: number, total: number, id: string) =>
		`🗑️  [${index}/${total}] DELETE ${id}`,
	deleteAllItemDeleted: (id: string, status: number) =>
		`✅  Deleted record ${id} (status ${status})`,
	deleteAllItemSkipped: (id: string, reason: string) =>
		`⚠️ Skipped record ${id}: ${reason}`,
	deleteAllSummary: (successful: number, skipped: number) =>
		`\n🧾 Delete-all complete. Successful deletions: ${successful}. Skipped: ${skipped}.`,
	deleteAllSkippedList: (items: ReadonlyArray<unknown>) =>
		`\n⚠️ Skipped objects:\n${JSON.stringify(items, null, 2)}`,
	error: (message: string) => `\n❌ Error: ${message}`,
	getReport: (url: string, status: number, body: unknown) =>
		`\n📥 GET ${url}\nStatus: ${status}\n${JSON.stringify(body, null, 2)}`,
	postReport: (url: string, status: number, body: unknown) =>
		`\n📤 POST ${url}\nStatus: ${status}\n${JSON.stringify(body, null, 2)}`,
	deleteByIdReport: (url: string, status: number, body: unknown) =>
		`\n🗑️ DELETE ${url}\nStatus: ${status}\n${JSON.stringify(body, null, 2)}`,
	batchItemDone: (index: number, total: number) => `✅ [${index}/${total}] Done`,
	batchItemFailed: (index: number, total: number, status: number) =>
		`❌ [${index}/${total}] Failed (status ${status})`,
	batchFailureSummary: (failed: number, total: number) =>
		`\n⚠️ Batch POST finished with ${failed} failed record(s) out of ${total}.`,
	batchFailureDetails: (items: ReadonlyArray<unknown>) =>
		`\n⚠️ Failed records:\n${JSON.stringify(items, null, 2)}`,
	detailResolvingStart: (details: number, queries: number) =>
		`\n🔗 Resolving header for ${details} detail object(s) (${queries} distinct header quer${queries === 1 ? "y" : "ies"})...`,
	detailLookupProgress: (index: number, total: number, summary: string, matched: number) =>
		`🔗 [${index}/${total}] ${summary} -> ${matched} matching header(s)`,
	detailMissSummary: (count: number, path: string) =>
		`\n⚠️ ${count} detail object(s) could not be resolved; nothing was posted for them. Report written to ${path}.`
} as const