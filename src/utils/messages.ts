import type { BatchPostFailure, SkippedRecord } from "../api-client.js"

export const messages = {
	envSelect: "🌍 Choose environment:",
	methodSelect: "🧭 HTTP method:",
	endpointPrompt: "🛣️  API sub-endpoint (after /api): ",
	deleteByIdPrompt: "🆔 Record id to delete: ",
	bodyPrompt: "🧾 POST body (valid JSON): ",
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
	deleteAllNoRecords: "ℹ️ No records with an id field were found to delete.",
	deleteAllProgress: (index: number, total: number, id: string) =>
		`🗑️  [${index}/${total}] DELETE ${id}`,
	deleteAllItemDeleted: (id: string, status: number) =>
		`✅  Deleted record ${id} (status ${status})`,
	deleteAllItemSkipped: (id: string, reason: string) =>
		`⚠️ Skipped record ${id}: ${reason}`,
	deleteAllSummary: (successful: number, skipped: number) =>
		`\n🧾 Delete-all complete. Successful deletions: ${successful}. Skipped: ${skipped}.`,
	deleteAllSkippedList: (items: ReadonlyArray<SkippedRecord>) =>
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
	batchFailureDetails: (items: ReadonlyArray<BatchPostFailure>) =>
		`\n⚠️ Failed records:\n${JSON.stringify(items, null, 2)}`
} as const