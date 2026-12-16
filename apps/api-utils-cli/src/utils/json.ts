export type JsonValue = string | number | boolean | null | JsonObject | JsonArray
export type JsonObject = { [key: string]: JsonValue }
export type JsonArray = Array<JsonValue>

export const toJson = (raw: string): JsonValue => JSON.parse(raw) as JsonValue
