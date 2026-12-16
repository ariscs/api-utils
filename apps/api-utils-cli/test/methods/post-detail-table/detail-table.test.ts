import assert from "node:assert/strict"
import { describe, test } from "vitest"

import {
	buildCriteria,
	matchesCriteria,
	parseMatchMappings,
	resolveDetailTable,
	sanitizeFieldName
} from "../../../src/methods/post-detail-table/detail-table.js"
import type {
	DetailCriteria,
	MatchMapping
} from "../../../src/types/index.js"
import type { JsonObject, JsonValue } from "../../../src/utils/json.js"

const MATCH_MAPPINGS: ReadonlyArray<MatchMapping> = [
	{ detailField: "termCode", headerField: "termCode" },
	{ detailField: "courseCode", headerField: "courseCode" }
]
const HEADER = { id: 42, termCode: "2026FA", courseCode: "MATH101" }

const candidatesFor = (
	entries: ReadonlyArray<
		readonly [DetailCriteria, ReadonlyArray<JsonObject>]
	>
): ReadonlyMap<string, ReadonlyArray<JsonObject>> =>
	new Map(entries.map(([criteria, records]) => [JSON.stringify(criteria), records]))

const headerFor = (
	courseCode: string,
	overrides: JsonObject = {}
): JsonObject => ({ ...HEADER, courseCode, ...overrides })

describe("parseMatchMappings", () => {
	test("parses detail=header pairs, trimming around separators", () => {
		assert.deepEqual(
			parseMatchMappings(
				" xregccrdMajrCode = xregccrhMajrCode , xregccrdProgram=xregccrhProgram "
			),
			{
				kind: "ok",
				mappings: [
					{ detailField: "xregccrdMajrCode", headerField: "xregccrhMajrCode" },
					{ detailField: "xregccrdProgram", headerField: "xregccrhProgram" }
				]
			}
		)
	})

	test("bare names map to themselves, empties dropped, duplicates removed", () => {
		assert.deepEqual(parseMatchMappings(" termCode, courseCode,,termCode , "), {
			kind: "ok",
			mappings: MATCH_MAPPINGS
		})
	})

	test("empty input is invalid", () => {
		assert.deepEqual(parseMatchMappings(" , ,"), {
			kind: "invalid",
			reason: "no match mappings provided"
		})
	})

	test("empty side or multiple equals signs are invalid", () => {
		for (const raw of ["xregccrdMajrCode=", "=xregccrhMajrCode", "a=b=c"]) {
			const parsed = parseMatchMappings(raw)
			assert.equal(parsed.kind, "invalid", raw)
			if (parsed.kind === "invalid") {
				assert.ok(parsed.reason.startsWith(`invalid match mapping "${raw}"`))
			}
		}
	})

	test("two entries targeting the same header field are invalid", () => {
		assert.deepEqual(parseMatchMappings("aCode=xCode,bCode=xCode"), {
			kind: "invalid",
			reason: 'duplicate header field "xCode" in match mappings'
		})
	})

	test("one detail field may map to two header fields", () => {
		assert.deepEqual(parseMatchMappings("code=xCode,code=xProgram"), {
			kind: "ok",
			mappings: [
				{ detailField: "code", headerField: "xCode" },
				{ detailField: "code", headerField: "xProgram" }
			]
		})
	})

	test("strips one matching quote pair around field names", () => {
		assert.deepEqual(
			parseMatchMappings(
				`"xregccrdMajrCode"="xregccrhMajrCode",'xregccrdProgram'=xregccrhProgram,"termCode",courseCode`
			),
			{
				kind: "ok",
				mappings: [
					{ detailField: "xregccrdMajrCode", headerField: "xregccrhMajrCode" },
					{ detailField: "xregccrdProgram", headerField: "xregccrhProgram" },
					{ detailField: "termCode", headerField: "termCode" },
					{ detailField: "courseCode", headerField: "courseCode" }
				]
			}
		)
	})

	test("strips a quote pair around the whole mappings value", () => {
		assert.deepEqual(
			parseMatchMappings(
				'"xregccrdMajrCode=xregccrhMajrCode,xregccrdProgram=xregccrhProgram"'
			),
			{
				kind: "ok",
				mappings: [
					{ detailField: "xregccrdMajrCode", headerField: "xregccrhMajrCode" },
					{ detailField: "xregccrdProgram", headerField: "xregccrhProgram" }
				]
			}
		)
	})

	test("strips a quote pair around each entry", () => {
		assert.deepEqual(
			parseMatchMappings(
				'"xregccrdMajrCode=xregccrhMajrCode","xregccrdProgram=xregccrhProgram"'
			),
			{
				kind: "ok",
				mappings: [
					{ detailField: "xregccrdMajrCode", headerField: "xregccrhMajrCode" },
					{ detailField: "xregccrdProgram", headerField: "xregccrhProgram" }
				]
			}
		)
		assert.deepEqual(parseMatchMappings('"aCode=xCode"'), {
			kind: "ok",
			mappings: [{ detailField: "aCode", headerField: "xCode" }]
		})
	})

	test("unbalanced whole-value quote remains invalid", () => {
		const parsed = parseMatchMappings('"aCode=xCode,bCode=xCode')
		assert.equal(parsed.kind, "invalid")
	})

	test("duplicate header detection runs after quote stripping", () => {
		assert.deepEqual(parseMatchMappings('aCode=xCode,bCode="xCode"'), {
			kind: "invalid",
			reason: 'duplicate header field "xCode" in match mappings'
		})
	})

	test("residual quotes after stripping are invalid", () => {
		for (const raw of [
			'"aCode=xCode',
			'""aCode""=xCode',
			'""=xCode',
			"a'b=xCode"
		]) {
			const parsed = parseMatchMappings(raw)
			assert.equal(parsed.kind, "invalid", raw)
			if (parsed.kind === "invalid") {
				assert.ok(
					parsed.reason.startsWith(`invalid match mapping "${raw}"`),
					raw
				)
			}
		}
	})
})

describe("sanitizeFieldName", () => {
	test("strips one matching quote pair after trimming", () => {
		assert.equal(sanitizeFieldName(' "xregccrdHeaderId" '), "xregccrdHeaderId")
		assert.equal(sanitizeFieldName("'termId'"), "termId")
		assert.equal(sanitizeFieldName("termId"), "termId")
	})

	test("rejects empty and residual-quote names", () => {
		for (const raw of ["", '""', '"termId', '""termId""', "te'rmId"]) {
			assert.equal(sanitizeFieldName(raw), null, raw)
		}
	})
})

describe("buildCriteria", () => {
	test("copies scalar values verbatim, preserving types, under same names", () => {
		const built = buildCriteria(
			{ termCode: "2026FA", seats: 101, active: true },
			[
				{ detailField: "termCode", headerField: "termCode" },
				{ detailField: "seats", headerField: "seats" },
				{ detailField: "active", headerField: "active" }
			]
		)
		assert.deepEqual(built, {
			kind: "ok",
			criteria: { termCode: "2026FA", seats: 101, active: true },
			key: '{"termCode":"2026FA","seats":101,"active":true}'
		})
	})

	test("keys criteria by header field names, values from detail fields", () => {
		const built = buildCriteria(
			{ xregccrdMajrCode: "ENGL", xregccrdProgram: "AS_ENGL_MA" },
			[
				{ detailField: "xregccrdMajrCode", headerField: "xregccrhMajrCode" },
				{ detailField: "xregccrdProgram", headerField: "xregccrhProgram" }
			]
		)
		assert.deepEqual(built, {
			kind: "ok",
			criteria: { xregccrhMajrCode: "ENGL", xregccrhProgram: "AS_ENGL_MA" },
			key: '{"xregccrhMajrCode":"ENGL","xregccrhProgram":"AS_ENGL_MA"}'
		})
	})

	test("missing detail field is ineligible", () => {
		assert.deepEqual(buildCriteria({ termCode: "2026FA" }, MATCH_MAPPINGS), {
			kind: "ineligible",
			reason: 'missing detail field "courseCode"'
		})
	})

	test("null, object, and array match values are ineligible", () => {
		const values: Array<JsonValue> = [null, { code: "X" }, ["X"]]
		for (const value of values) {
			const built = buildCriteria(
				{ termCode: "2026FA", courseCode: value },
				MATCH_MAPPINGS
			)
			assert.equal(built.kind, "ineligible")
			if (built.kind === "ineligible") {
				assert.equal(
					built.reason,
					'detail field "courseCode" is not a scalar value'
				)
			}
		}
	})

	test("numeric and string spellings of a value key differently", () => {
		const mapping: ReadonlyArray<MatchMapping> = [
			{ detailField: "code", headerField: "code" }
		]
		const numeric = buildCriteria({ code: 101 }, mapping)
		const textual = buildCriteria({ code: "101" }, mapping)
		assert.equal(numeric.kind, "ok")
		assert.equal(textual.kind, "ok")
		if (numeric.kind === "ok" && textual.kind === "ok") {
			assert.notEqual(numeric.key, textual.key)
		}
	})
})

describe("matchesCriteria", () => {
	test("requires every field to be exactly equal", () => {
		assert.equal(matchesCriteria(HEADER, { termCode: "2026FA" }), true)
		assert.equal(matchesCriteria(HEADER, { termCode: "2026fa" }), false)
		assert.equal(
			matchesCriteria({ ...HEADER, id: "42" }, { id: 42 }),
			false
		)
		assert.equal(matchesCriteria({ id: 42 }, { termCode: "2026FA" }), false)
	})
})

describe("resolveDetailTable", () => {
	test("fills absent, null, and empty reference fields with the header id verbatim", () => {
		const details: Array<JsonObject> = [
			{ termCode: "2026FA", courseCode: "MATH101", amount: 10 },
			{ termCode: "2026FA", courseCode: "MATH101", termId: null },
			{ termCode: "2026FA", courseCode: "MATH101", termId: "" }
		]
		const outcome = resolveDetailTable(
			details,
			MATCH_MAPPINGS,
			"termId",
			candidatesFor([[{ termCode: "2026FA", courseCode: "MATH101" }, [HEADER]]])
		)

		assert.deepEqual(outcome.failures, [])
		assert.deepEqual(outcome.completed, [
			{ termCode: "2026FA", courseCode: "MATH101", amount: 10, termId: 42 },
			{ termCode: "2026FA", courseCode: "MATH101", termId: 42 },
			{ termCode: "2026FA", courseCode: "MATH101", termId: 42 }
		])
	})

	test("keeps an already-correct reference field", () => {
		const outcome = resolveDetailTable(
			[{ termCode: "2026FA", courseCode: "MATH101", termId: 42 }],
			MATCH_MAPPINGS,
			"termId",
			candidatesFor([[{ termCode: "2026FA", courseCode: "MATH101" }, [HEADER]]])
		)
		assert.deepEqual(outcome.failures, [])
		assert.equal(outcome.completed.length, 1)
	})

	test("fills the header reference field across differently named fields", () => {
		const outcome = resolveDetailTable(
			[
				{
					xregccrdMajrCode: "ENGL",
					xregccrdProgram: "AS_ENGL_MA",
					xregccrdHeaderId: ""
				}
			],
			[
				{ detailField: "xregccrdMajrCode", headerField: "xregccrhMajrCode" },
				{ detailField: "xregccrdProgram", headerField: "xregccrhProgram" }
			],
			"xregccrdHeaderId",
			candidatesFor([
				[
					{ xregccrhMajrCode: "ENGL", xregccrhProgram: "AS_ENGL_MA" },
					[
						{
							id: "57d5ba69-f5b3-4d13-a3b0-ec704b8cbf9c",
							xregccrhMajrCode: "ENGL",
							xregccrhProgram: "AS_ENGL_MA"
						}
					]
				]
			])
		)

		assert.deepEqual(outcome.failures, [])
		assert.deepEqual(outcome.completed, [
			{
				xregccrdMajrCode: "ENGL",
				xregccrdProgram: "AS_ENGL_MA",
				xregccrdHeaderId: "57d5ba69-f5b3-4d13-a3b0-ec704b8cbf9c"
			}
		])
	})

	test("quoted mappings resolve the reported sample row", () => {
		const parsed = parseMatchMappings(
			'"xregccrdMajrCode"="xregccrhMajrCode","xregccrdProgram"="xregccrhProgram"'
		)
		assert.equal(parsed.kind, "ok")
		if (parsed.kind !== "ok") return

		const outcome = resolveDetailTable(
			[
				{
					xregccrdMajrCode: "ENGL",
					xregccrdProgram: "AS_ENGL_MA",
					xregccrdHeaderId: ""
				}
			],
			parsed.mappings,
			"xregccrdHeaderId",
			candidatesFor([
				[
					{ xregccrhMajrCode: "ENGL", xregccrhProgram: "AS_ENGL_MA" },
					[
						{
							id: "57d5ba69-f5b3-4d13-a3b0-ec704b8cbf9c",
							xregccrhMajrCode: "ENGL",
							xregccrhProgram: "AS_ENGL_MA"
						}
					]
				]
			])
		)

		assert.deepEqual(outcome.failures, [])
		assert.deepEqual(outcome.completed, [
			{
				xregccrdMajrCode: "ENGL",
				xregccrdProgram: "AS_ENGL_MA",
				xregccrdHeaderId: "57d5ba69-f5b3-4d13-a3b0-ec704b8cbf9c"
			}
		])
	})

	test("ignores returned records that do not verify locally", () => {
		const unrelated = headerFor("BIO100", { id: 7 })
		const outcome = resolveDetailTable(
			[{ termCode: "2026FA", courseCode: "MATH101" }],
			MATCH_MAPPINGS,
			"termId",
			candidatesFor([
				[{ termCode: "2026FA", courseCode: "MATH101" }, [unrelated, HEADER]]
			])
		)

		assert.deepEqual(outcome.failures, [])
		assert.deepEqual(outcome.completed, [
			{ termCode: "2026FA", courseCode: "MATH101", termId: 42 }
		])
	})

	test("returns completed rows alongside every unresolved row", () => {
		const details: Array<JsonObject> = [
			{ termCode: "2026FA" },
			{ termCode: "2026FA", courseCode: "NONE100" },
			{ termCode: "2026FA", courseCode: "DUPE100" },
			{ termCode: "2026FA", courseCode: "NOID100" },
			{ termCode: "2026FA", courseCode: "MATH101", termId: 999 },
			{ termCode: "2026FA", courseCode: "OK100" }
		]
		const outcome = resolveDetailTable(
			details,
			MATCH_MAPPINGS,
			"termId",
			candidatesFor([
				[{ termCode: "2026FA", courseCode: "DUPE100" }, [
					headerFor("DUPE100", { id: 1 }),
					headerFor("DUPE100", { id: 2 })
				]],
				[{ termCode: "2026FA", courseCode: "NOID100" }, [
					{ termCode: "2026FA", courseCode: "NOID100" }
				]],
				[{ termCode: "2026FA", courseCode: "MATH101" }, [HEADER]],
				[{ termCode: "2026FA", courseCode: "OK100" }, [
					headerFor("OK100", { id: 5 })
				]]
			])
		)

		assert.deepEqual(outcome.completed, [
			{ termCode: "2026FA", courseCode: "OK100", termId: 5 }
		])
		assert.deepEqual(
			outcome.failures.map((failure) => failure.index),
			[1, 2, 3, 4, 5]
		)
		assert.deepEqual(
			outcome.failures.map((failure) => failure.reason),
			[
				'missing detail field "courseCode"',
				"no matching header",
				"multiple matching headers (2)",
				"matched header has no id",
				'header reference field "termId" already has a conflicting value'
			]
		)
		assert.deepEqual(outcome.failures[2]?.candidateIds, [1, 2])
		assert.deepEqual(outcome.failures[4]?.candidateIds, [42])
	})

	test("matched header with an empty-string id is unresolved", () => {
		const outcome = resolveDetailTable(
			[{ termCode: "2026FA", courseCode: "MATH101" }],
			MATCH_MAPPINGS,
			"termId",
			candidatesFor([
				[{ termCode: "2026FA", courseCode: "MATH101" }, [
					headerFor("MATH101", { id: "" })
				]]
			])
		)
		assert.deepEqual(outcome.completed, [])
		assert.equal(outcome.failures[0]?.reason, "matched header has no id")
	})

	test("numeric detail value does not match a string header value", () => {
		const outcome = resolveDetailTable(
			[{ code: 101 }],
			[{ detailField: "code", headerField: "code" }],
			"termId",
			candidatesFor([[{ code: 101 }, [{ id: 42, code: "101" }]]])
		)
		assert.deepEqual(outcome.completed, [])
		assert.equal(outcome.failures[0]?.reason, "no matching header")
	})
})
