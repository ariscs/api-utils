export type JsonValue = string | number | boolean | null | JsonObject | JsonArray
export type JsonObject = { [key: string]: JsonValue }
export type JsonArray = Array<JsonValue>

export const normalizePathPart = (value: string) => value.replace(/^\/+|\/+$/g, "")

export const toJson = (raw: string): JsonValue => JSON.parse(raw) as JsonValue

export const safeParseJson = (text: string): unknown => {
	try {
		return JSON.parse(text)
	} catch {
		return text
	}
}