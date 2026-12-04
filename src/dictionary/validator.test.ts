/*
 * Copyright © 2025-2026 Metreeca srl
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */


import { describe, expect, it } from "vitest";
import { dictionary } from "./index.js";
import { markdown, string, text } from "../string/index.js";
import { validateDictionary } from "./validator.js";


/**
 * Navigates the trace of the first validated map by tag path, yielding the value at the path or `undefined`.
 *
 * Every violation is keyed by the index of the map carrying it, so the leading index is descended here once and
 * for all.
 */
function at(trace: unknown, ...path: readonly string[]): unknown {
	return ["0", ...path].reduce<unknown>((node, key) => {
		const record = Array.isArray(node) ? node.find(item => item !== null && typeof item === "object") : node;
		return record === null || typeof record !== "object" ? undefined : (record as Record<string, unknown>)[key];
	}, trace);
}


describe("validateDictionary", () => {

	describe("unique-tagged arity", () => {

		const unique = dictionary(string(), { uniqueLang: true });

		describe("type filtering", () => {

			it("returns undefined for a tag-keyed map of strings", async () => {

				expect(validateDictionary([{ en: "hello" }], unique)).toBeUndefined();

			});

			it("returns undefined for empty values", async () => {

				expect(validateDictionary([], unique)).toBeUndefined();

			});

			it.each<[string, readonly unknown[], string]>([
				["a plain string", ["hello"], "0"],
				["an empty plain string", [""], "0"],
				["a non-object value", [42], "0"],
				["mixed valid and non-object values", [{ en: "hello" }, 42], "1"]
			])("keys a kind violation by element for %s", async (_label, values, index) => {

				expect(validateDictionary(values, unique))
					.toEqual([{ [index]: [expect.stringContaining("{kind}")] }]);

			});

			it("admits several maps, as a member may carry several", async () => {

				expect(validateDictionary([{ en: "hello" }, { fr: "bonjour" }], unique)).toBeUndefined();

			});

		});

		describe("structural validation", () => {

			it("returns undefined for an empty map", async () => {

				expect(validateDictionary([{}], unique)).toBeUndefined();

			});

			it("keys a violation by an invalid tag", async () => {

				expect(at(validateDictionary([{ "123": "hello" }], unique), "123")).toBeDefined();

			});

			it("rejects the @none tag, content in no language being stated under und or zxx", async () => {

				expect(at(validateDictionary([{ "@none": "hello" }], unique), "@none")).toBeDefined();

			});

			it.each<[string, string]>([
				["content of an undetermined language", "und"],
				["content in no language at all", "zxx"]
			])("admits the tag stating %s", async (_label, tag) => {

				expect(validateDictionary([{ [tag]: "hello" }], unique)).toBeUndefined();

			});

			it("keys a violation by a tag carrying a non-string", async () => {

				expect(at(validateDictionary([{ en: 42 }], unique), "en")).toBeDefined();

			});

			it("rejects a tag carrying an array, which states the other arity", async () => {

				expect(at(validateDictionary([{ en: ["hello"] }], unique), "en"))
					.toEqual(["expected string value"]);

			});

			it("reports only the invalid entries", async () => {

				const trace = validateDictionary([{ en: "hello", "123": "bad tag", fr: 42 }], unique);

				expect(at(trace, "123")).toBeDefined();
				expect(at(trace, "fr")).toBeDefined();
				expect(at(trace, "en")).toBeUndefined();

			});

			it("does not apply constraints to structurally invalid entries", async () => {

				const trace = validateDictionary([{ en: 42 }], dictionary(string({ minLength: 5 }), { uniqueLang: true }));

				expect(at(trace, "en")).toEqual(["expected string value"]);

			});

			// the grammar states a map in one form or the other, never in both at once, which the arity the shape
			// states settles tag by tag

			it("rejects a map mixing the two forms", async () => {

				expect(at(validateDictionary([{ en: "hello", fr: ["bonjour"] }], unique), "fr"))
					.toEqual(["expected string value"]);

			});

		});

		describe("length constraints", () => {

			it("returns undefined when every string meets the minimum", async () => {

				expect(validateDictionary(
					[{ en: "hello", fr: "bonjour" }],
					dictionary(string({ minLength: 3 }), { uniqueLang: true })
				)).toBeUndefined();

			});

			it("keys a violation by the tag falling below the minimum", async () => {

				const trace = validateDictionary(
					[{ en: "hi", fr: "bonjour" }],
					dictionary(string({ minLength: 5 }), { uniqueLang: true })
				);

				expect(at(trace, "en")).toBeDefined();
				expect(at(trace, "fr")).toBeUndefined();

			});

			it("keys a violation by the tag exceeding the maximum", async () => {

				const trace = validateDictionary(
					[{ en: "hello", fr: "bonjour" }],
					dictionary(string({ maxLength: 5 }), { uniqueLang: true })
				);

				expect(at(trace, "fr")).toBeDefined();
				expect(at(trace, "en")).toBeUndefined();

			});

		});

		describe("content constraints", () => {

			it.each([
				["a single line of plain text", "hello world"],
				["a single word", "hello"]
			])("returns undefined for %s under a plain text shape", async (_label, value) => {

				expect(validateDictionary([{ en: value }], dictionary(text(), { uniqueLang: true }))).toBeUndefined();

			});

			it.each([
				["a line break", "hello\nworld"],
				["a tab", "hello\tworld"],
				["leading whitespace", " hello"],
				["trailing whitespace", "hello "],
				["repeated spaces", "hello  world"],
				["blank content", " "]
			])("keys a pattern violation by the tag carrying %s under a plain text shape", async (_label, value) => {

				const trace = validateDictionary([{
					en: "hello",
					fr: value
				}], dictionary(text(), { uniqueLang: true }));

				expect(JSON.stringify(at(trace, "fr"))).toContain("{pattern}");
				expect(at(trace, "en")).toBeUndefined();

			});

			it("returns undefined for formatted content under a Markdown shape", async () => {

				expect(validateDictionary(
					[{ en: "first line  \nsecond line\n\n- item", it: " prima riga\n" }],
					dictionary(markdown(), { uniqueLang: true })
				)).toBeUndefined();

			});

			it("requires the texts the content lists to be carried under some tag", async () => {

				const shape = dictionary(string({ hasValue: ["Widget"] }), { uniqueLang: true });

				expect(validateDictionary([{ en: "Widget", it: "Aggeggio" }], shape)).toBeUndefined();
				expect(validateDictionary([{ en: "Gadget" }], shape)).toContainEqual(expect.stringContaining("Widget"));
				expect(validateDictionary([], shape)).toBeUndefined();

			});

			it("finds a required text in any map of the set", async () => {

				const shape = dictionary(string({ hasValue: ["Widget"] }), { uniqueLang: true });

				expect(validateDictionary([{ en: "Gadget" }, { it: "Widget" }], shape)).toBeUndefined();

			});

			it("keys an enumeration violation by the tag carrying an unlisted text", async () => {

				const trace = validateDictionary(
					[{ en: "open", fr: "fermé" }],
					dictionary(string("open", "closed"), { uniqueLang: true })
				);

				expect(at(trace, "fr")).toBeDefined();
				expect(at(trace, "en")).toBeUndefined();

			});

		});

		describe("languageIn constraint", () => {

			it("returns undefined when every tag matches an accepted range", async () => {

				expect(validateDictionary(
					[{ en: "hello", fr: "bonjour" }],
					dictionary(string(), { uniqueLang: true, languageIn: ["en", "fr"] })
				)).toBeUndefined();

			});

			it("keys a violation by the tag outside the accepted ranges", async () => {

				const trace = validateDictionary(
					[{ en: "hello", de: "hallo" }],
					dictionary(string(), { uniqueLang: true, languageIn: ["en", "fr"] })
				);

				expect(at(trace, "de")).toBeDefined();
				expect(at(trace, "en")).toBeUndefined();

			});

			it("matches a tag against a range by basic filtering", async () => {

				const shape = dictionary(string(), { uniqueLang: true, languageIn: ["en"] });

				expect(validateDictionary([{ "en-US": "color" }], shape)).toBeUndefined();
				expect(validateDictionary([{ "en-GB": "colour" }], shape)).toBeUndefined();

			});

			it("rejects a base language where only a subtag is accepted", async () => {

				expect(at(validateDictionary(
					[{ en: "hello" }],
					dictionary(string(), { uniqueLang: true, languageIn: ["en-US"] })
				), "en")).toBeDefined();

			});

		});

		describe("combined constraints", () => {

			it("returns undefined when every constraint is satisfied", async () => {

				expect(validateDictionary([{ en: "hello", fr: "bonjour" }], dictionary(string({
					minLength: 2,
					maxLength: 10
				}), {
					uniqueLang: true,
					languageIn: ["en", "fr"]
				}))).toBeUndefined();

			});

			it("keys a violation by the tag breaking the length bound", async () => {

				expect(at(validateDictionary([{ en: "hello" }], dictionary(string({ minLength: 10 }), {
					uniqueLang: true,
					languageIn: ["en"]
				})), "en")).toBeDefined();

			});

			it("keys a violation by the tag breaking the language constraint", async () => {

				expect(at(validateDictionary([{ fr: "bonjour" }], dictionary(string({ minLength: 2 }), {
					uniqueLang: true,
					languageIn: ["en"]
				})), "fr")).toBeDefined();

			});

		});

	});

	describe("stacked arity", () => {

		const stacked = dictionary(string());

		describe("type filtering", () => {

			it("returns undefined for a tag-keyed map of string arrays", async () => {

				expect(validateDictionary([{ en: ["hello"] }], stacked)).toBeUndefined();

			});

			it("returns undefined for empty values", async () => {

				expect(validateDictionary([], stacked)).toBeUndefined();

			});

			it.each<[string, readonly unknown[], string]>([
				["a plain string array", [["hello"]], "0"],
				["a non-object value", [42], "0"],
				["mixed valid and non-object values", [{ en: ["hello"] }, 42], "1"]
			])("keys a kind violation by element for %s", async (_label, values, index) => {

				expect(validateDictionary(values, stacked))
					.toEqual([{ [index]: [expect.stringContaining("{kind}")] }]);

			});

			it("admits several maps, as a member may carry several", async () => {

				expect(validateDictionary([{ en: ["hello"] }, { fr: ["bonjour"] }], stacked)).toBeUndefined();

			});

		});

		describe("structural validation", () => {

			it("returns undefined for an empty map", async () => {

				expect(validateDictionary([{}], stacked)).toBeUndefined();

			});

			it("returns undefined for a tag carrying an empty array", async () => {

				expect(validateDictionary([{ en: [] }], stacked)).toBeUndefined();

			});

			it.each<[string, readonly string[], { readonly minLength?: number, readonly maxLength?: number }]>([
				["several texts below the lower bound", ["ab", "c", "d"], { minLength: 3 }],
				["several texts above the upper bound", ["toolong", "alsotoolong"], { maxLength: 3 }],
				["one text among several breaking the bound", ["ab", "hello", "c"], { minLength: 3 }]
			])("keys a length violation by the tag carrying %s", async (_label, texts, constraints) => {

				expect(JSON.stringify(at(validateDictionary([{ en: texts }], dictionary(string(constraints))), "en")))
					.toContain("{length}");

			});

			it("keys a length violation by the text breaking the bound within a tag", async () => {

				const trace = validateDictionary([{ en: ["hello", "ab"] }], dictionary(string({ minLength: 3 })));

				expect(JSON.stringify(at(trace, "en"))).toContain("1");

			});

			it("keys a violation by the map carrying it, a member admitting several", async () => {

				const trace = validateDictionary([{ en: ["hello"] }, { en: ["ab"] }], dictionary(string({ minLength: 3 })));

				expect(trace).toEqual([{ "1": [{ en: expect.anything() }] }]);

			});

			it("returns undefined for a tag carrying several strings", async () => {

				expect(validateDictionary([{ en: ["hello", "hi"] }], stacked)).toBeUndefined();

			});

			it("keys a violation by an invalid tag", async () => {

				expect(at(validateDictionary([{ "123": ["hello"] }], stacked), "123")).toBeDefined();

			});

			it("rejects a tag carrying a bare string, which states the other arity", async () => {

				expect(at(validateDictionary([{ en: "hello" }], stacked), "en"))
					.toEqual(["expected string array value"]);

			});

		});

		describe("length constraints", () => {

			it("holds every string under a tag to the bounds", async () => {

				const shape = dictionary(string({ minLength: 3 }));

				expect(validateDictionary([{ en: ["hello", "hey"] }], shape)).toBeUndefined();
				expect(at(validateDictionary([{ en: ["hello", "hi"] }], shape), "en")).toBeDefined();

			});

		});

		describe("content constraints", () => {

			it("keys a pattern violation by the text breaking it within a tag", async () => {

				const trace = validateDictionary([{ en: ["hello", "hello\nworld"] }], dictionary(text()));

				expect(JSON.stringify(at(trace, "en"))).toContain("1");
				expect(JSON.stringify(at(trace, "en"))).toContain("{pattern}");

			});

			it("requires the texts the content lists to be carried among the strings of some tag", async () => {

				const shape = dictionary(string({ hasValue: ["Widget"] }));

				expect(validateDictionary([{ en: ["Gadget", "Widget"] }], shape)).toBeUndefined();
				expect(validateDictionary([{ en: ["Gadget"] }], shape)).toContainEqual(expect.stringContaining("Widget"));

			});

		});

		describe("languageIn constraint", () => {

			it("keys a violation by the tag outside the accepted ranges", async () => {

				const trace = validateDictionary(
					[{ en: ["hello"], de: ["hallo"] }],
					dictionary(string(), { languageIn: ["en", "fr"] })
				);

				expect(at(trace, "de")).toBeDefined();
				expect(at(trace, "en")).toBeUndefined();

			});

		});

	});

	describe("hasLanguage constraint", () => {

		const missing = expect.stringContaining("{hasLanguage}");

		it("returns undefined when every required range is matched by a tag", async () => {

			expect(validateDictionary(
				[{ en: "hello", fr: "bonjour" }],
				dictionary(string(), { uniqueLang: true, hasLanguage: ["en", "fr"] })
			)).toBeUndefined();

		});

		it("matches a required range by basic filtering", async () => {

			expect(validateDictionary(
				[{ "en-US": "color" }],
				dictionary(string(), { uniqueLang: true, hasLanguage: ["en"] })
			)).toBeUndefined();

		});

		it("rejects a base language where only a subtag is required", async () => {

			expect(validateDictionary(
				[{ en: "hello" }],
				dictionary(string(), { uniqueLang: true, hasLanguage: ["en-US"] })
			)).toContainEqual(missing);

		});

		it("leads the trace with the unmatched ranges, as the map as a whole is at fault", async () => {

			expect(validateDictionary(
				[{ fr: "bonjour" }],
				dictionary(string(), { uniqueLang: true, hasLanguage: ["en"] })
			)).toEqual([missing]);

		});

		it("matches the wildcard by any entry, so as to require a non-empty map", async () => {

			const shape = dictionary(string(), { uniqueLang: true, hasLanguage: ["*"] });

			expect(validateDictionary([{ zxx: "ISO-639" }], shape)).toBeUndefined();
			expect(validateDictionary([{}], shape)).toEqual([missing]);

		});

		it("accepts empty values", async () => {

			expect(validateDictionary([], dictionary(string(), { hasLanguage: ["en"] }))).toBeUndefined();

		});

		it("does not count a tag carrying an empty array", async () => {

			const shape = dictionary(string(), { hasLanguage: ["en"] });

			expect(validateDictionary([{ en: ["hello"] }], shape)).toBeUndefined();
			expect(validateDictionary([{ en: [] }], shape)).toEqual([missing]);

		});

		it("matches required ranges across every map in the set", async () => {

			expect(validateDictionary(
				[{ en: "hello" }, { fr: "bonjour" }],
				dictionary(string(), { uniqueLang: true, hasLanguage: ["en", "fr"] })
			)).toBeUndefined();

		});

		it("does not count an entry stated at the other arity", async () => {

			expect(validateDictionary(
				[{ en: ["hello"] }],
				dictionary(string(), { uniqueLang: true, hasLanguage: ["en"] })
			)).toContainEqual(missing);

		});

		it("returns undefined for an empty array of required ranges", async () => {

			expect(validateDictionary([], dictionary(string(), { hasLanguage: [] }))).toBeUndefined();

		});

		it("is not enforced at model scope, which checks the form alone", async () => {

			expect(validateDictionary([{}], dictionary(string(), { hasLanguage: ["en"] }), { scope: "model" })).toBeUndefined();

		});

	});

	describe("model scope", () => {

		const unique = dictionary(string(), { uniqueLang: true });
		const stacked = dictionary(string(), { uniqueLang: false });

		// a localised member is asked for either coalesced, as the atomic placeholder, or structurally, as a map
		// naming the language ranges wanted rather than the tags they match, the wildcard included

		it("admits the atomic placeholder, whatever the per-tag arity", async () => {

			expect(validateDictionary([{}], unique, { scope: "model" })).toBeUndefined();
			expect(validateDictionary([{}], stacked, { scope: "model" })).toBeUndefined();

		});

		it.each<[string, unknown]>([
			["the wildcard", { "*": {} }],
			["a plain range", { en: {} }],
			["several ranges", { en: {}, fr: {} }]
		])("admits a map naming %s", async (_label, placeholder) => {

			expect(validateDictionary([placeholder], unique, { scope: "model" })).toBeUndefined();
			expect(validateDictionary([placeholder], stacked, { scope: "model" })).toBeUndefined();

		});

		it("reports a key that is not a tag range", async () => {

			expect(at(validateDictionary([{ "de-*": {} }], unique, { scope: "model" }), "de-*"))
				.toEqual(["invalid tag range"]);

		});

		// per-tag arity follows the shape, so a map entry states nothing beyond the value it asks for

		it("reports an entry asking for more than the value", async () => {

			expect(at(validateDictionary([{ en: "" }], unique, { scope: "model" }), "en"))
				.toEqual(["{type} expected <Atomic> value"]);

		});

		it.each<[string, readonly unknown[]]>([
			["a string", [""]],
			["a singleton string tuple", [[""]]]
		])("rejects %s placeholder", async (_label, values) => {

			expect(validateDictionary(values, unique, { scope: "model" }))
				.toEqual([{ "0": ["{kind} expected <Atomic> or <Locale> placeholder"] }]);

		});

	});

});
