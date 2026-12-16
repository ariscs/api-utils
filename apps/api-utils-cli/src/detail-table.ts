import type { JsonObject, JsonValue } from "./utils/json.js"

export type DetailCriteria = JsonObject

export interface MatchMapping {
	readonly detailField: string
	readonly headerField: string
}

export type MatchMappingParse =
	| { readonly kind: "ok"; readonly mappings: ReadonlyArray<MatchMapping> }
	| { readonly kind: "invalid"; readonly reason: string }

export const sanitizeFieldName = (raw: string): string | null => {
	const trimmed = raw.trim()
	const first = trimmed.charAt(0)
	const hasQuotePair =
		trimmed.length >= 2 &&
		(first === '"' || first === "'") &&
		trimmed.endsWith(first)
	const name = hasQuotePair ? trimmed.slice(1, -1) : trimmed
	return name.length > 0 && !name.includes('"') && !name.includes("'")
		? name
		: null
}

const stripQuotePair = (value: string): string => {
	const first = value.charAt(0)
	return value.length >= 2 &&
		(first === '"' || first === "'") &&
		value.endsWith(first)
		? value.slice(1, -1)
		: value
}

export const parseMatchMappings = (raw: string): MatchMappingParse => {
	let tokens = raw
		.split(",")
		.map((token) => token.trim())
		.filter((token) => token.length > 0)
	if (tokens.length === 0) {
		return { kind: "invalid", reason: "no match mappings provided" }
	}

	const firstToken = tokens[0] as string
	const lastToken = tokens[tokens.length - 1] as string
	const wholeQuote = firstToken.charAt(0)
	const isWholeValueQuoted =
		tokens.length > 1 &&
		(wholeQuote === '"' || wholeQuote === "'") &&
		lastToken.endsWith(wholeQuote) &&
		!firstToken.endsWith(wholeQuote) &&
		!lastToken.startsWith(wholeQuote)
	if (isWholeValueQuoted) {
		tokens[0] = firstToken.slice(1)
		tokens[tokens.length - 1] = lastToken.slice(0, -1)
	} else {
		tokens = tokens.map((token) => {
			const stripped = stripQuotePair(token)
			// Per-field quoting ("a"="b") also starts and ends with a
			// quote; only take the entry-level strip when it leaves a
			// quote-free entry, otherwise let field sanitation handle it.
			return stripped.includes('"') || stripped.includes("'")
				? token
				: stripped
		})
	}

	const mappings: Array<MatchMapping> = []
	const seenHeaderFields = new Set<string>()
	for (const token of tokens) {
		const parts = token.split("=").map((part) => part.trim())
		const names = parts.map((part) => sanitizeFieldName(part))
		if (parts.length > 2 || names.some((name) => name === null)) {
			return {
				kind: "invalid",
				reason: `invalid match mapping "${token}": expected detailField=headerField or a single field name`
			}
		}
		const detailField = names[0] as string
		const mapping: MatchMapping =
			names.length === 2
				? { detailField, headerField: names[1] as string }
				: { detailField, headerField: detailField }
		if (
			mappings.some(
				(existing) =>
					existing.detailField === mapping.detailField &&
					existing.headerField === mapping.headerField
			)
		) {
			continue
		}
		if (seenHeaderFields.has(mapping.headerField)) {
			return {
				kind: "invalid",
				reason: `duplicate header field "${mapping.headerField}" in match mappings`
			}
		}
		seenHeaderFields.add(mapping.headerField)
		mappings.push(mapping)
	}
	return { kind: "ok", mappings }
}

export type CriteriaBuild =
	| { readonly kind: "ok"; readonly criteria: DetailCriteria; readonly key: string }
	| { readonly kind: "ineligible"; readonly reason: string }

const isScalar = (
	value: JsonValue | undefined
): value is string | number | boolean =>
	typeof value === "string" ||
	typeof value === "number" ||
	typeof value === "boolean"

export const buildCriteria = (
	detail: JsonObject,
	matchMappings: ReadonlyArray<MatchMapping>
): CriteriaBuild => {
	const criteria: JsonObject = {}
	for (const mapping of matchMappings) {
		const field = mapping.detailField
		if (!Object.hasOwn(detail, field)) {
			return { kind: "ineligible", reason: `missing detail field "${field}"` }
		}
		const value = detail[field] as JsonValue | undefined
		if (!isScalar(value)) {
			return {
				kind: "ineligible",
				reason: `detail field "${field}" is not a scalar value`
			}
		}
		criteria[mapping.headerField] = value
	}
	return { kind: "ok", criteria, key: JSON.stringify(criteria) }
}

export const matchesCriteria = (
	record: JsonObject,
	criteria: DetailCriteria
): boolean =>
	Object.entries(criteria).every(([field, value]) => record[field] === value)

const usableHeaderId = (record: JsonObject): string | number | null => {
	const id = record["id"] as JsonValue | undefined
	if (typeof id === "string" && id.length > 0) return id
	if (typeof id === "number") return id
	return null
}

export interface DetailResolutionFailure {
	readonly index: number
	readonly detail: JsonObject
	readonly reason: string
	readonly criteria?: DetailCriteria
	readonly candidateIds?: ReadonlyArray<JsonValue>
}

export interface DetailTableResolution {
	readonly completed: ReadonlyArray<JsonObject>
	readonly failures: ReadonlyArray<DetailResolutionFailure>
}

const failure = (
	index: number,
	detail: JsonObject,
	reason: string,
	criteria?: DetailCriteria,
	candidateIds?: ReadonlyArray<JsonValue>
): DetailResolutionFailure => ({
	index,
	detail,
	reason,
	...(criteria !== undefined ? { criteria } : {}),
	...(candidateIds !== undefined ? { candidateIds } : {})
})

export const resolveDetailTable = (
	details: ReadonlyArray<JsonObject>,
	matchMappings: ReadonlyArray<MatchMapping>,
	headerReferenceField: string,
	candidatesByKey: ReadonlyMap<string, ReadonlyArray<JsonObject>>
): DetailTableResolution => {
	const completed: Array<JsonObject> = []
	const failures: Array<DetailResolutionFailure> = []

	details.forEach((detail, position) => {
		const index = position + 1
		const built = buildCriteria(detail, matchMappings)
		if (built.kind === "ineligible") {
			failures.push(failure(index, detail, built.reason))
			return
		}

		const records = candidatesByKey.get(built.key) ?? []
		const verified = records.filter((record) =>
			matchesCriteria(record, built.criteria)
		)
		if (verified.length === 0) {
			failures.push(failure(index, detail, "no matching header", built.criteria))
			return
		}
		if (verified.length > 1) {
			failures.push(
				failure(
					index,
					detail,
					`multiple matching headers (${verified.length})`,
					built.criteria,
					verified.map((record) => usableHeaderId(record))
				)
			)
			return
		}

		const header = verified[0] as JsonObject
		const headerId = usableHeaderId(header)
		if (headerId === null) {
			failures.push(
				failure(index, detail, "matched header has no id", built.criteria, [null])
			)
			return
		}

		const existing = detail[headerReferenceField] as JsonValue | undefined
		const isEmpty =
			existing === undefined || existing === null || existing === ""
		if (!isEmpty && existing !== headerId) {
			failures.push(
				failure(
					index,
					detail,
					`header reference field "${headerReferenceField}" already has a conflicting value`,
					built.criteria,
					[headerId]
				)
			)
			return
		}

		completed.push({ ...detail, [headerReferenceField]: headerId })
	})

	return { completed, failures }
}
