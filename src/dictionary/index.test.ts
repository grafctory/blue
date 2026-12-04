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
import { markdown, string, text } from "../string/index.js";
import { dictionary } from "./index.js";


describe("factories", () => {

	describe("dictionary", () => {

		describe("shape", () => {

			it("returns a shape with kind 'dictionary'", async () => {

				expect(dictionary(string()).kind).toBe("dictionary");
				expect(dictionary(string(), { uniqueLang: true }).kind).toBe("dictionary");

			});

			it("returns an immutable shape", async () => {

				const shape = dictionary(string());

				expect(() => Object.assign(shape, { kind: "string" })).toThrow();

			});

		});

		describe("constraints", () => {

			it("accepts the arity constraint", async () => {

				expect(dictionary(string(), { uniqueLang: true }).uniqueLang).toBe(true);
				expect(dictionary(string(), { uniqueLang: false }).uniqueLang).toBe(false);

			});

			it("carries the content shape", async () => {

				expect(dictionary(string()).content).toEqual(string());
				expect(dictionary(text({ minLength: 1 })).content).toEqual(text({ minLength: 1 }));
				expect(dictionary(markdown()).content).toEqual(markdown());

			});

			it("accepts the language constraint", async () => {

				expect(dictionary(string(), { languageIn: ["en", "fr"] }).languageIn).toEqual(["en", "fr"]);

			});

			it("accepts the required language constraint", async () => {

				expect(dictionary(string(), { hasLanguage: ["en"] }).hasLanguage).toEqual(["en"]);

			});

			describe("combined", () => {

				it("accepts multiple constraints", async () => {

					const shape = dictionary(string({ minLength: 1, maxLength: 100 }), {
						uniqueLang: true,
						languageIn: ["en", "fr"]
					});

					expect(shape.uniqueLang).toBe(true);
					expect(shape.content.minLength).toBe(1);
					expect(shape.content.maxLength).toBe(100);
					expect(shape.languageIn).toEqual(["en", "fr"]);

				});

				it("includes only provided entries", async () => {

					expect(Object.keys(dictionary(string())).sort()).toEqual(["content", "kind"]);

				});

			});

			describe("consistency", () => {

				it("rejects required ranges no accepted tag could match", async () => {

					expect(() => dictionary(string(), { languageIn: ["fr"], hasLanguage: ["en"] })).toThrow(RangeError);

				});

			});

		});

	});

});
