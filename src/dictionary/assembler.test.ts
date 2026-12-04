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
import { checkDictionary, mergeDictionary, narrowsDictionary } from "./assembler.js";
import { string, text } from "../string/index.js";
import { dictionary } from "./index.js";


describe("checkDictionary", () => {

	it("returns undefined for consistent constraints", async () => {

		expect(checkDictionary({})).toBeUndefined();

	});

	describe("hasLanguage/languageIn", () => {

		// a required range is satisfiable where some tag matches both it and an accepted range, that is where
		// either range is a prefix of the other, the wildcard overlapping every range

		it.each<[string, readonly string[], readonly string[]]>([
			["an identical range", ["en"], ["en"]],
			["a required range narrower than the accepted one", ["en"], ["en-US"]],
			["a required range wider than the accepted one", ["en-US"], ["en"]],
			["a range differing only in case", ["en"], ["EN-us"]],
			["a wildcard required range", ["fr"], ["*"]],
			["a wildcard accepted range", ["*"], ["en-US"]],
			["several ranges each overlapping one accepted range", ["en-GB", "fr", "de"], ["en", "fr"]]
		])("returns undefined for %s", async (_label, languageIn, hasLanguage) => {

			expect(checkDictionary({ languageIn, hasLanguage })).toBeUndefined();

		});

		it.each<[string, readonly string[], readonly string[]]>([
			["a disjoint range", ["fr"], ["en"]],
			["a range sharing only a string prefix", ["de"], ["deu"]],
			["sibling subtags", ["en-GB"], ["en-US"]],
			["one range among several unmatched", ["en", "fr"], ["en", "de"]]
		])("returns trace for %s", async (_label, languageIn, hasLanguage) => {

			expect(checkDictionary({ languageIn, hasLanguage }))
				.toContainEqual(expect.stringContaining("{hasLanguage/languageIn}"));

		});

		it("returns undefined when either constraint is missing or empty", async () => {

			expect(checkDictionary({ hasLanguage: ["en"] })).toBeUndefined();
			expect(checkDictionary({ languageIn: ["fr"] })).toBeUndefined();
			expect(checkDictionary({ languageIn: [], hasLanguage: ["en"] })).toBeUndefined();

		});

	});

});

describe("narrowsDictionary", () => {

	it("accepts an identical child", async () => {

		expect(narrowsDictionary(dictionary(string()), dictionary(string()))).toBeUndefined();

	});

	it("accepts a child content that keeps the inherited pattern", async () => {

		expect(narrowsDictionary(dictionary(text()), dictionary(text()))).toBeUndefined();
		expect(narrowsDictionary(dictionary(string()), dictionary(text()))).toBeUndefined();

	});

	it("rejects a child content with a mismatched pattern", async () => {

		expect(narrowsDictionary(dictionary(string({ pattern: /^\w+$/ })), dictionary(text()))).toBeDefined();

	});

	it("accepts a child that tightens minLength", async () => {

		expect(narrowsDictionary(dictionary(string({ minLength: 5 })), dictionary(string()))).toBeUndefined();

	});

	it("rejects a child that widens minLength", async () => {

		expect(narrowsDictionary(dictionary(string({ minLength: 1 })), dictionary(string({ minLength: 5 })))).toBeDefined();

	});

	it("accepts a child that tightens maxLength", async () => {

		expect(narrowsDictionary(dictionary(string({ maxLength: 5 })), dictionary(string({ maxLength: 10 })))).toBeUndefined();

	});

	it("rejects a child that widens maxLength", async () => {

		expect(narrowsDictionary(dictionary(string({ maxLength: 10 })), dictionary(string({ maxLength: 5 })))).toBeDefined();

	});

	it("rejects a child with a disjoint languageIn", async () => {

		expect(narrowsDictionary(
			dictionary(string(), { languageIn: ["en"] }),
			dictionary(string(), { languageIn: ["fr"] })
		)).toBeDefined();

	});

	it("accepts a child narrowing languageIn", async () => {

		expect(narrowsDictionary(
			dictionary(string(), { languageIn: ["en"] }),
			dictionary(string(), { languageIn: ["en", "fr"] })
		)).toBeUndefined();

	});

	it("rejects a child widening languageIn", async () => {

		// a range the parent omits would be intersected away, leaving the state wider than the shape admits

		expect(narrowsDictionary(
			dictionary(string(), { languageIn: ["en", "fr"] }),
			dictionary(string(), { languageIn: ["en"] })
		)).toBeDefined();

	});

	it("accepts a child adding required ranges", async () => {

		expect(narrowsDictionary(
			dictionary(string(), { hasLanguage: ["en", "fr"] }),
			dictionary(string(), { hasLanguage: ["en"] })
		)).toBeUndefined();

	});

	it("accepts a child inheriting required ranges", async () => {

		expect(narrowsDictionary(dictionary(string()), dictionary(string(), { hasLanguage: ["en"] }))).toBeUndefined();

	});

	it("rejects a child dropping required ranges", async () => {

		expect(narrowsDictionary(
			dictionary(string(), { hasLanguage: ["fr"] }),
			dictionary(string(), { hasLanguage: ["en", "fr"] })
		)).toContainEqual(expect.stringContaining("{hasLanguage}"));

	});

	it("rejects a child narrowing languageIn below an inherited required range", async () => {

		expect(narrowsDictionary(
			dictionary(string(), { languageIn: ["fr"] }),
			dictionary(string(), { languageIn: ["en", "fr"], hasLanguage: ["en"] })
		)).toBeDefined();

	});

	it("accepts a child that inherits a unique-tagged parent", async () => {

		expect(narrowsDictionary(dictionary(string()), dictionary(string(), { uniqueLang: true }))).toBeUndefined();

	});

	it("accepts a child that adds the arity constraint", async () => {

		expect(narrowsDictionary(dictionary(string(), { uniqueLang: true }), dictionary(string()))).toBeUndefined();

	});

	it("rejects a child that drops a unique-tagged parent", async () => {

		expect(narrowsDictionary(dictionary(string(), { uniqueLang: false }), dictionary(string(), { uniqueLang: true })))
			.toContainEqual(expect.stringContaining("{uniqueLang}"));

	});

});

describe("mergeDictionary", () => {

	describe("kind", () => {

		it("preserves kind as 'dictionary'", async () => {

			expect(mergeDictionary(dictionary(string()), dictionary(string())).kind).toBe("dictionary");

		});

	});

	describe("content minLength", () => {

		it("inherits source minLength when target has none", async () => {

			expect(mergeDictionary(dictionary(string()), dictionary(string({ minLength: 5 }))).content.minLength).toBe(5);

		});

		it("keeps target minLength when source has none", async () => {

			expect(mergeDictionary(dictionary(string({ minLength: 5 })), dictionary(string())).content.minLength).toBe(5);

		});

		it("keeps the tighter target minLength", async () => {

			expect(mergeDictionary(
				dictionary(string({ minLength: 10 })),
				dictionary(string({ minLength: 5 }))
			).content.minLength).toBe(10);

		});

		it("rejects a widened target minLength", async () => {

			expect(() => mergeDictionary(
				dictionary(string({ minLength: 3 })),
				dictionary(string({ minLength: 5 }))
			)).toThrow(RangeError);

		});

	});

	describe("content maxLength", () => {

		it("inherits source maxLength when target has none", async () => {

			expect(mergeDictionary(dictionary(string()), dictionary(string({ maxLength: 100 }))).content.maxLength).toBe(100);

		});

		it("keeps target maxLength when source has none", async () => {

			expect(mergeDictionary(dictionary(string({ maxLength: 100 })), dictionary(string())).content.maxLength).toBe(100);

		});

		it("keeps the tighter target maxLength", async () => {

			expect(mergeDictionary(
				dictionary(string({ maxLength: 50 })),
				dictionary(string({ maxLength: 100 }))
			).content.maxLength).toBe(50);

		});

		it("rejects a widened target maxLength", async () => {

			expect(() => mergeDictionary(
				dictionary(string({ maxLength: 200 })),
				dictionary(string({ maxLength: 100 }))
			)).toThrow(RangeError);

		});

	});

	describe("content pattern", () => {

		it("inherits source pattern when target has none", async () => {

			expect(mergeDictionary(dictionary(string()), dictionary(text())).content.pattern).toBe(text().pattern);

		});

		it("keeps target pattern when source has none", async () => {

			expect(mergeDictionary(dictionary(text()), dictionary(string())).content.pattern).toBe(text().pattern);

		});

		it("rejects a mismatched target pattern", async () => {

			expect(() => mergeDictionary(
				dictionary(string({ pattern: /^\w+$/ })),
				dictionary(text())
			)).toThrow(RangeError);

		});

	});

	describe("languageIn", () => {

		it("inherits source languageIn when target has none", async () => {

			expect(mergeDictionary(dictionary(string()), dictionary(string(), { languageIn: ["en", "fr"] })).languageIn)
				.toEqual(["en", "fr"]);

		});

		it("keeps target languageIn when source has none", async () => {

			expect(mergeDictionary(dictionary(string(), { languageIn: ["en", "fr"] }), dictionary(string())).languageIn)
				.toEqual(["en", "fr"]);

		});

		it("keeps a target languageIn narrowing source", async () => {

			expect(mergeDictionary(
				dictionary(string(), { languageIn: ["en", "de"] }),
				dictionary(string(), { languageIn: ["en", "fr", "de"] })
			).languageIn).toEqual(["en", "de"]);

		});

		it("rejects a target languageIn widening source", async () => {

			expect(() => mergeDictionary(
				dictionary(string(), { languageIn: ["en", "fr", "de"] }),
				dictionary(string(), { languageIn: ["en", "de", "it"] })
			)).toThrow(RangeError);

		});

		it("rejects disjoint sets", async () => {

			expect(() => mergeDictionary(
				dictionary(string(), { languageIn: ["en"] }),
				dictionary(string(), { languageIn: ["fr"] })
			)).toThrow(RangeError);

		});

	});

	describe("hasLanguage", () => {

		it("inherits source hasLanguage when target has none", async () => {

			expect(mergeDictionary(dictionary(string()), dictionary(string(), { hasLanguage: ["en"] })).hasLanguage)
				.toEqual(["en"]);

		});

		it("keeps target hasLanguage when source has none", async () => {

			expect(mergeDictionary(dictionary(string(), { hasLanguage: ["en"] }), dictionary(string())).hasLanguage)
				.toEqual(["en"]);

		});

		it("keeps a target hasLanguage adding to source", async () => {

			expect(mergeDictionary(
				dictionary(string(), { hasLanguage: ["en", "fr"] }),
				dictionary(string(), { hasLanguage: ["en"] })
			).hasLanguage).toEqual(["en", "fr"]);

		});

		it("rejects a target hasLanguage dropping source ranges", async () => {

			expect(() => mergeDictionary(
				dictionary(string(), { hasLanguage: ["fr"] }),
				dictionary(string(), { hasLanguage: ["en"] })
			)).toThrow(RangeError);

		});

	});

	describe("uniqueLang", () => {

		it("inherits a unique-tagged parent when the child omits it", async () => {

			expect(mergeDictionary(dictionary(string()), dictionary(string(), { uniqueLang: true })).uniqueLang).toBe(true);

		});

		it("keeps the child arity when the parent omits it", async () => {

			expect(mergeDictionary(dictionary(string(), { uniqueLang: true }), dictionary(string())).uniqueLang).toBe(true);

		});

		it("rejects a child that drops a unique-tagged parent", async () => {

			expect(() => mergeDictionary(
				dictionary(string(), { uniqueLang: false }),
				dictionary(string(), { uniqueLang: true })
			)).toThrow(RangeError);

		});

	});

	describe("post-merge validation", () => {

		it("rejects merged content minLength > merged content maxLength", async () => {

			expect(() => mergeDictionary(
				dictionary(string({ minLength: 10 })),
				dictionary(string({ maxLength: 5 }))
			)).toThrow(RangeError);

		});

		it("accepts merged content minLength equal to merged content maxLength", async () => {

			const merged = mergeDictionary(dictionary(string({ minLength: 5 })), dictionary(string({ maxLength: 5 })));

			expect(merged.content.minLength).toBe(5);
			expect(merged.content.maxLength).toBe(5);

		});

		it("rejects merged hasLanguage no merged languageIn range could match", async () => {

			expect(() => mergeDictionary(
				dictionary(string(), { hasLanguage: ["en"] }),
				dictionary(string(), { languageIn: ["fr"] })
			)).toThrow(RangeError);

		});

	});

});
