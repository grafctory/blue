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

import { assert } from "@grafctory/core";
import { isTagRange, type Tag } from "@grafctory/core/language";
import { describe, expectTypeOf, test } from "vitest";
import { xsd } from "@grafctory/core/datatype";
import { integer } from "../number/index.js";
import type { Reference } from "@grafctory/qest/state";
import { date, email, iri, markdown, string, type StringConstraints, text } from "../string/index.js";
import { dictionary, type DictionaryShape } from "./index.js";
import type { Coalesced } from "./inference.js";
import { type State } from "../value/index.js";
import { multiple, optional, required, resource } from "../resource/index.js";


describe("dictionary", () => {

	test("dictionary → DictionaryShape", () => {
		expectTypeOf<typeof shape>().toExtend<DictionaryShape>();
	});

	const shape = dictionary(string());

	test("DictionaryShape → tag-keyed arrays", () => {
		expectTypeOf<State<DictionaryShape>>().toEqualTypeOf<{ readonly [tag: Tag]: readonly string[] }>();
	});

	test("unique-tagged shape → a single string per tag", () => {

		const unique = dictionary(string(), { uniqueLang: true });

		expectTypeOf<State<typeof unique>>().toEqualTypeOf<{ readonly [tag: Tag]: string }>();

	});

	test("unstated arity → an array of strings per tag", () => {
		expectTypeOf<State<typeof shape>>().toEqualTypeOf<{ readonly [tag: Tag]: readonly string[] }>();
	});

	test("explicitly non-unique arity → an array of strings per tag", () => {

		const stacked = dictionary(string(), { uniqueLang: false });

		expectTypeOf<State<typeof stacked>>().toEqualTypeOf<{ readonly [tag: Tag]: readonly string[] }>();

	});

	test("arity stated only as a boolean → an array of strings per tag", () => {

		const stated = dictionary(string(), { uniqueLang: Boolean(1) });

		expectTypeOf<State<typeof stated>>().toEqualTypeOf<{ readonly [tag: Tag]: readonly string[] }>();

	});

	test("stated arity survives the other constraints", () => {

		const unique = dictionary(string({ minLength: 1 }), {
			uniqueLang: true,
			languageIn: [assert("en", isTagRange)]
		});

		expectTypeOf<State<typeof unique>>().toEqualTypeOf<{ readonly [tag: Tag]: string }>();

	});

});

describe("Coalesced", () => {

	test("unique-tagged shape → a single string", () => {

		const unique = dictionary(string(), { uniqueLang: true });

		expectTypeOf<Coalesced<typeof unique>>().toEqualTypeOf<string>();

	});

	test("unstated arity → an array of strings", () => {
		expectTypeOf<Coalesced<DictionaryShape>>().toEqualTypeOf<readonly string[]>();
	});

	test("explicitly non-unique arity → an array of strings", () => {

		const multiple = dictionary(string(), { uniqueLang: false });

		expectTypeOf<Coalesced<typeof multiple>>().toEqualTypeOf<readonly string[]>();

	});

	test("arity stated only as a boolean → an array of strings", () => {

		const stated = dictionary(string(), { uniqueLang: Boolean() });

		expectTypeOf<Coalesced<typeof stated>>().toEqualTypeOf<readonly string[]>();

	});

	test("deferred shape → the content of the eager one", () => {

		const unique = dictionary(string(), { uniqueLang: true });

		expectTypeOf<Coalesced<() => typeof unique>>().toEqualTypeOf<string>();

	});

});

describe("content", () => {

	test("accepts string shapes stating no datatype", () => {
		dictionary(string());
		dictionary(string({ minLength: 1, pattern: /^\S+$/ }));
		dictionary(string("open", "closed"));
		dictionary(text());
		dictionary(markdown({ maxLength: 1000 }));
	});

	test("refuses a string shape stating a datatype", () => {
		// @ts-expect-error - localised text is typed as a language-tagged string
		dictionary(string({ datatype: xsd.string }));
	});

	test("refuses a string shape whose constraints may state a datatype", () => {

		const widened: StringConstraints = { datatype: xsd.date };
		const optional: { readonly datatype?: Reference } = { datatype: xsd.date };

		// @ts-expect-error - constraints typed as a whole may carry a datatype
		dictionary(string(widened));

		// @ts-expect-error - an optional datatype may be stated
		dictionary(string(optional));

		// @ts-expect-error - a spread keeps the datatype it may carry
		dictionary(string({ ...widened }));

	});

	test("refuses the format shapes", () => {
		// @ts-expect-error - a date has no localised form
		dictionary(date());
		// @ts-expect-error - an email address has no localised form
		dictionary(email());
		// @ts-expect-error - an IRI has no localised form
		dictionary(iri());
	});

	test("refuses a missing content shape", () => {
		// @ts-expect-error - the content shape is required
		dictionary();
	});

	test("refuses a shape of another kind", () => {
		// @ts-expect-error - localised text is textual
		dictionary(integer());
	});

	test("leaves the state a map of strings whatever the content enumerates", () => {

		const shape = dictionary(string("open", "closed"), { uniqueLang: true });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<{ readonly [tag: Tag]: string }>();

	});

});

describe("constraints", () => {

	test("accepts a non-empty language range set", () => {
		dictionary(string(), { languageIn: [assert("en", isTagRange), assert("it", isTagRange)] });
	});

	test("accepts a single-element language range set", () => {
		dictionary(string(), { languageIn: [assert("en", isTagRange)] });
	});

	test("accepts an empty language range set", () => {
		dictionary(string(), { languageIn: [] });
	});

	test("refuses length bounds, which belong to the content shape", () => {
		// @ts-expect-error - length bounds are stated on the content shape
		dictionary(string(), { minLength: 1 });
	});

	test("refuses an unknown constraint", () => {
		// @ts-expect-error - the shape states no such constraint
		dictionary(string(), { pattern: /^\S+$/ });
	});

});

describe("members", () => {

	const Article = resource({
		title: required(dictionary(string(), { uniqueLang: true })),
		abstract: optional(dictionary(string(), { uniqueLang: true })),
		keywords: multiple(dictionary(string()))
	});

	test("carries the per-tag arity through cardinality", () => {

		expectTypeOf<State<typeof Article>["title"]>()
			.toEqualTypeOf<{ readonly [tag: Tag]: string }>();

		expectTypeOf<State<typeof Article>["abstract"]>()
			.toEqualTypeOf<undefined | { readonly [tag: Tag]: string }>();

		expectTypeOf<State<typeof Article>["keywords"]>()
			.toEqualTypeOf<undefined | { readonly [tag: Tag]: readonly string[] }>();

	});

	test("carries the per-tag arity through inheritance", () => {

		const Titled = resource(Article, { abstract: required(dictionary(string(), { uniqueLang: true })) });

		expectTypeOf<State<typeof Titled>["abstract"]>().toEqualTypeOf<{ readonly [tag: Tag]: string }>();

	});

});
