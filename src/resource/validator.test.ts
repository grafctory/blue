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

import { isArray, isObject, type Optional } from "@grafctory/core";
import type { Trace } from "@grafctory/core/trace";
import type { Resource } from "@grafctory/qest/state";
import { describe, expect, it } from "vitest";
import { boolean } from "../boolean/index.js";
import { dictionary } from "../dictionary/index.js";
import { integer, number } from "../number/index.js";
import { reference } from "../reference/index.js";
import { date, string, text } from "../string/index.js";
import { union } from "../union/index.js";
import {
	id,
	multiple,
	nonempty,
	optional,
	property,
	required,
	resource,
	type ResourceShape,
	type as typed
} from "./index.js";
import { validatePatch, validateResource, validateResult, validateTemplate } from "./validator.js";


describe("validateResource", () => {

	const Product = resource({
		id: id(),
		name: required(string()),
		tags: multiple(string())
	});

	it("returns undefined for a resource matching the shape", async () => {

		expect(validateResource([{ id: "base:/products/1", name: "Widget" }], Product)).toBeUndefined();

	});

	it("returns undefined for empty values", async () => {

		expect(validateResource([], Product)).toBeUndefined();

	});

	it("reports a value that is not a resource", async () => {

		expect(validateResource([42], Product)).toContainEqual(expect.stringContaining("{kind}"));

	});

	it("rejects a member the shape doesn't declare", async () => {

		expect(validateResource([{ name: "Widget", nope: "x" }], Product)).toBeDefined();

	});

	it("keys a violation by the identifier the resource states", async () => {

		const trace = validateResource([{ id: "base:/products/1" }], Product);

		expect(trace).toEqual([{ "<base:/products/1>": expect.anything() }]);

	});

	it("keys a violation by position where the resource states no identifier", async () => {

		expect(validateResource([{}], Product)).toEqual([{ "0": expect.anything() }]);

	});

	describe("identifiers", () => {

		it("holds an identifier to the pattern the shape states", async () => {

			const shape = resource({ pattern: "/products/{code}" }, { id: id() });

			expect(validateResource([{ id: "base:/products/1" }], shape)).toBeUndefined();
			expect(validateResource([{ id: "base:/vendors/1" }], shape)).toBeDefined();

		});

		it("holds an identifier to the ones the shape enumerates", async () => {

			const shape = resource({ in: ["base:/products/1", "base:/products/2"] }, { id: id() });

			expect(validateResource([{ id: "base:/products/1" }], shape)).toBeUndefined();
			expect(validateResource([{ id: "base:/products/3" }], shape)).toBeDefined();

		});

		it("reports an identifier stated as a set", async () => {

			expect(validateResource([{ id: ["base:/products/1"] }], resource({ id: id() }))).toBeDefined();

		});

		it("reports an identifier that is no absolute IRI", async () => {

			expect(validateResource([{ id: "products/1" }], resource({ id: id() }))).toBeDefined();
			expect(validateResource([{ id: "/products/1" }], resource({ id: id() }))).toBeDefined();
			expect(validateResource([{ id: 42 }], resource({ id: id() }))).toBeDefined();

		});

		it("admits a resource naming itself with nothing at all", async () => {

			expect(validateResource([{}], resource({ id: id() }))).toBeUndefined();

		});

		it("holds an identifier to the stated entry", async () => {

			const shape = resource({ id: id() });

			expect(validateResource([{ id: "base:/1" }], shape, { entry: "base:/1" })).toBeUndefined();
			expect(validateResource([{ id: "base:/2" }], shape, { entry: "base:/1" })).toBeDefined();

		});

	});

	describe("classes", () => {

		it("holds a class to the one the shape declares", async () => {

			const shape = resource({ class: "base:/Product" }, { kind: typed() });

			expect(validateResource([{ kind: "base:/Product" }], shape)).toBeUndefined();
			expect(validateResource([{ kind: "base:/Vendor" }], shape)).toBeDefined();

		});

		it("admits no class at all where the shape declares none", async () => {

			const shape = resource({ kind: typed() });

			expect(validateResource([{}], shape)).toBeUndefined();
			expect(validateResource([{ kind: "base:/Product" }], shape)).toBeDefined();

		});

	});

	describe("foreign members", () => {

		it("rejects a foreign member the submitter states", async () => {

			const Vendor = resource({ id: id() });
			const shape = resource({ products: multiple(reference(Vendor), { foreign: true }) });

			expect(validateResource([{ products: ["base:/1"] }], shape)).toBeDefined();

		});

		it("admits a foreign member left out", async () => {

			const Vendor = resource({ id: id() });
			const shape = resource({ products: multiple(reference(Vendor), { foreign: true }) });

			expect(validateResource([{}], shape)).toBeUndefined();

		});

	});

	describe("cardinality", () => {

		it("reports a required member left out", async () => {

			expect(validateResource([{ id: "base:/1" }], Product)).toBeDefined();

		});

		it.each<[string, unknown, boolean]>([
			["a single value", "Widget", true],
			["a set of one", ["Widget"], false],
			["a set of several", ["Widget", "Gadget"], false]
		])("holds a member admitting one value to %s", async (_label, stated, admitted) => {

			const shape = resource({ name: required(string()) });
			const trace = validateResource([{ name: stated }], shape);

			expect(trace === undefined).toBe(admitted);

		});

		it.each<[string, unknown, boolean]>([
			["a single value", "Widget", false],
			["a set of one", ["Widget"], true],
			["a set of several", ["Widget", "Gadget"], true]
		])("holds a member admitting several to %s", async (_label, stated, admitted) => {

			const shape = resource({ tags: nonempty(string()) });
			const trace = validateResource([{ tags: stated }], shape);

			expect(trace === undefined).toBe(admitted);

		});

		it("holds a member to the bounds it states", async () => {

			const shape = resource({ tags: property(string(), { minCount: 2, maxCount: 3 }) });

			expect(validateResource([{ tags: ["a"] }], shape))
				.toContainEqual(expect.anything());

			expect(validateResource([{ tags: ["a", "b"] }], shape)).toBeUndefined();
			expect(validateResource([{ tags: ["a", "b", "c"] }], shape)).toBeUndefined();
			expect(validateResource([{ tags: ["a", "b", "c", "d"] }], shape)).toBeDefined();

		});

		it("keys a count violation by the bound it breaks", async () => {

			const shape = resource({ tags: property(string(), { minCount: 2, maxCount: 3 }) });

			expect(JSON.stringify(at(validateResource([{ tags: ["a"] }], shape), "0", "tags")))
				.toContain("{minCount}");

			expect(JSON.stringify(at(validateResource([{ tags: ["a", "b", "c", "d"] }], shape), "0", "tags")))
				.toContain("{maxCount}");

		});

		it("admits a member admitting nothing at all only where nothing is stated", async () => {

			const shape = resource({ nothing: property(string(), { minCount: 0, maxCount: 0 }) });

			expect(validateResource([{}], shape)).toBeUndefined();
			expect(validateResource([{ nothing: [] }], shape)).toBeUndefined();
			expect(validateResource([{ nothing: ["a"] }], shape)).toBeDefined();

		});

	});

	describe("absence", () => {

		const Target = resource({ id: id() });

		it.each([
			["a single string", { name: optional(string()) }, "name"],
			["a single number", { size: optional(number()) }, "size"],
			["a single boolean", { listed: optional(boolean()) }, "listed"],
			["a link", { vendor: optional(reference(Target)) }, "vendor"],
			["a localised value", { label: optional(dictionary(string())) }, "label"],
			["a set of strings", { tags: multiple(string()) }, "tags"]
		])("reads nothing stated as absent on %s", async (_label, members, name) => {

			expect(validateResource([{ [name]: undefined }], resource(members))).toBeUndefined();

		});

		it.each([
			["a single string", { name: optional(string()) }, "name"],
			["a single number", { size: optional(number()) }, "size"],
			["a single boolean", { listed: optional(boolean()) }, "listed"],
			["a link", { vendor: optional(reference(Target)) }, "vendor"],
			["a localised value", { label: optional(dictionary(string())) }, "label"],
			["a set of strings", { tags: multiple(string()) }, "tags"]
		])("reads an empty set as absent on %s", async (_label, members, name) => {

			expect(validateResource([{ [name]: [] }], resource(members))).toBeUndefined();

		});

		it("reads an empty record as absent on a member reaching a resource", async () => {

			expect(validateResource([{ vendor: {} }], resource({ vendor: optional(reference(Target)) })))
				.toBeUndefined();

			expect(validateResource([{ rating: {} }], resource({ rating: optional(resource({})) })))
				.toBeUndefined();

		});

		it("reads a record carrying no content at any depth as absent on a member reaching a resource", async () => {

			const shape = resource({ rating: required(resource({ detail: optional(resource({})) })) });

			expect(at(validateResource([{ rating: { detail: {} } }], shape), "0", "rating")).toBeDefined();
			expect(at(validateResource([{ rating: [{ detail: {} }] }], shape), "0", "rating")).toBeDefined();

		});

		it("reads an empty record as absent on a localised member", async () => {

			expect(validateResource([{ label: {} }], resource({ label: optional(dictionary(string())) })))
				.toBeUndefined();

		});

		it.each([
			["a single string", { name: optional(string()) }, "name"],
			["a single number", { size: optional(number()) }, "size"],
			["a single boolean", { listed: optional(boolean()) }, "listed"],
			["a required set of strings", { tags: nonempty(string()) }, "tags"],
			["a set of numbers", { scores: multiple(number()) }, "scores"]
		])("reports an empty record on %s, which reaches no resource", async (_label, members, name) => {

			expect(at(validateResource([{ [name]: {} }], resource(members)), "0", name)).toBeDefined();

		});

		it("reads a localised value carrying no content as absent", async () => {

			const shape = resource({ label: optional(dictionary(string())) });

			expect(validateResource([{ label: { und: [] } }], shape)).toBeUndefined();
			expect(validateResource([{ label: { en: [], fr: [] } }], shape)).toBeUndefined();

		});

		it("holds a required localised member carrying no content to its lower bound", async () => {

			const shape = resource({ label: required(dictionary(string())) });

			expect(JSON.stringify(at(validateResource([{ label: {} }], shape), "0", "label")))
				.toContain("{minCount}");

			expect(JSON.stringify(at(validateResource([{ label: { en: [] } }], shape), "0", "label")))
				.toContain("{minCount}");

		});

		it("reads a localised value carrying no content as absent under required languages", async () => {

			const shape = resource({ label: optional(dictionary(string(), { hasLanguage: ["en"] })) });

			expect(validateResource([{}], shape)).toBeUndefined();
			expect(validateResource([{ label: {} }], shape)).toBeUndefined();
			expect(validateResource([{ label: { en: [] } }], shape)).toBeUndefined();

		});

		it("holds a localised value carrying content to its required languages", async () => {

			const shape = resource({ label: optional(dictionary(string(), { hasLanguage: ["en"] })) });

			expect(validateResource([{ label: { en: ["hello"] } }], shape)).toBeUndefined();
			expect(at(validateResource([{ label: { fr: ["bonjour"] } }], shape), "0", "label")).toBeDefined();

		});

		it("reports a unique-tagged localised value stating nothing under a tag as an array", async () => {

			const shape = resource({ label: optional(dictionary(string(), { uniqueLang: true })) });

			expect(validateResource([{ label: { und: [] } }], shape)).toBeDefined();
			expect(validateResource([{ label: {} }], shape)).toBeUndefined();

		});

		it("admits a localised value carrying content under some tags alone", async () => {

			const shape = resource({ label: optional(dictionary(string())) });

			expect(validateResource([{ label: { en: [], fr: ["bonjour"] } }], shape)).toBeUndefined();

		});

		it("holds a required member stating nothing at all to its lower bound", async () => {

			const shape = resource({ name: required(string()) });

			expect(validateResource([{ name: undefined }], shape)).toBeDefined();
			expect(validateResource([{ name: [] }], shape)).toBeDefined();

		});

		describe("within a set", () => {

			it("reads an empty record among links as absent", async () => {

				const shape = resource({ vendors: nonempty(reference(Target)) });

				expect(validateResource([{ vendors: ["base:/vendors/1", {}, "base:/vendors/2"] }], shape))
					.toBeUndefined();

			});

			it("reads an empty record among alternatives reaching a resource as absent", async () => {

				const shape = resource({ contacts: nonempty(union(string(), reference(Target))) });

				expect(validateResource([{ contacts: ["a", {}, "b"] }], shape)).toBeUndefined();

			});

			it("reports an empty record among values reaching no resource", async () => {

				const shape = resource({ tags: nonempty(string()) });

				expect(at(validateResource([{ tags: ["a", {}] }], shape), "0", "tags")).toBeDefined();

			});

			it("counts what is left once the absent are dropped", async () => {

				const shape = resource({ vendors: nonempty(reference(Target)) });

				expect(validateResource([{ vendors: [{}] }], shape)).toBeDefined();

			});

			it("counts a record carrying no content at any depth as absent", async () => {

				const shape = resource({ ratings: nonempty(resource({ detail: optional(resource({})) })) });

				expect(at(validateResource([{ ratings: [{ detail: {} }] }], shape), "0", "ratings")).toBeDefined();
				expect(at(validateResource([{ ratings: [{ detail: {} }, {}] }], shape), "0", "ratings")).toBeDefined();

			});

		});

	});

	describe("localised members", () => {

		// a localised value is a value set in its own right, holding its strings per tag at the arity its own shape
		// states: a member carries one map, whole and never in an array, whatever its bounds admit of the other
		// values, and a resource carries either the map or the other values, never both

		it("admits a single map where a single value is admitted", async () => {

			const shape = resource({ label: required(dictionary(string(), { uniqueLang: true })) });

			expect(validateResource([{ label: { en: "Widget" } }], shape)).toBeUndefined();

		});

		it("reports an array where a single value is admitted", async () => {

			const shape = resource({ label: required(dictionary(string(), { uniqueLang: true })) });

			expect(validateResource([{ label: [{ en: "Widget" }] }], shape)).toBeDefined();

		});

		it("reports a required localised member left out", async () => {

			const shape = resource({ label: required(dictionary(string(), { uniqueLang: true })) });

			expect(validateResource([{}], shape)).toBeDefined();

		});

		it("admits a bare map where an array is admitted", async () => {

			const shape = resource({ labels: multiple(dictionary(string())) });

			expect(validateResource([{ labels: { en: ["Widget"] } }], shape)).toBeUndefined();

		});

		it("reports an array of maps where an array is admitted", async () => {

			const shape = resource({ labels: multiple(dictionary(string())) });

			expect(validateResource([{ labels: [{ en: ["Widget"] }] }], shape)).toBeDefined();
			expect(validateResource([{ labels: [{ en: ["Widget"] }, { it: ["Aggeggio"] }] }], shape)).toBeDefined();

		});

		it("holds the map apart from the bounds stated for the member", async () => {

			const shape = resource({ labels: property(dictionary(string()), { minCount: 2, maxCount: 3 }) });

			expect(validateResource([{ labels: { en: ["Widget"] } }], shape)).toBeUndefined();

		});

		it("admits either the map or an array of the other values on a two-natured member", async () => {

			const shape = resource({ names: multiple(union(string(), dictionary(string()))) });

			expect(validateResource([{ names: { en: ["Widget"] } }], shape)).toBeUndefined();
			expect(validateResource([{ names: ["Widget", "Gadget"] }], shape)).toBeUndefined();

		});

		it("reports a map among the other values on a two-natured member", async () => {

			const shape = resource({ names: multiple(union(string(), dictionary(string()))) });

			expect(validateResource([{ names: ["Widget", { en: ["Widget"] }] }], shape)).toBeDefined();
			expect(validateResource([{ names: [{ en: ["Widget"] }] }], shape)).toBeDefined();

		});

		it("holds the other values of a two-natured member to its bounds", async () => {

			const shape = resource({ names: nonempty(union(string(), dictionary(string()))) });

			expect(validateResource([{ names: [] }], shape)).toBeDefined();
			expect(validateResource([{ names: "Widget" }], shape)).toBeDefined();

		});

		it("admits a bare map on a member requiring at least one value", async () => {

			expect(validateResource([{ labels: { en: ["Widget"] } }], resource({ labels: nonempty(dictionary(string())) })))
				.toBeUndefined();

			expect(validateResource([{ names: { en: ["Widget"] } }], resource({
				names: nonempty(union(string(), dictionary(string())))
			}))).toBeUndefined();

		});

		it("reports a map left out of a member requiring at least one value", async () => {

			const shape = resource({ labels: nonempty(dictionary(string())) });

			expect(validateResource([{}], shape)).toBeDefined();
			expect(validateResource([{ labels: [] }], shape)).toBeDefined();

		});

		it("holds the map to the shape's constraints", async () => {

			const shape = resource({ label: required(dictionary(string({ minLength: 3 }), { uniqueLang: true })) });

			expect(validateResource([{ label: { en: "Widget" } }], shape)).toBeUndefined();
			expect(validateResource([{ label: { en: "W" } }], shape)).toBeDefined();

		});

	});

	describe("polymorphic members", () => {

		const Target = resource({ id: id(), name: required(string()) });

		const shape = resource({
			value: optional(union(string(), integer())),
			values: multiple(union(string(), integer())),
			link: optional(union(integer(), reference(Target)))
		});

		it("admits a value one alternative admits", async () => {

			expect(validateResource([{ value: "Widget" }], shape)).toBeUndefined();
			expect(validateResource([{ value: 42 }], shape)).toBeUndefined();

		});

		it("reports a value no alternative admits", async () => {

			expect(validateResource([{ value: true }], shape)).toBeDefined();

		});

		it("admits values drawn from different alternatives within one set", async () => {

			expect(validateResource([{ values: ["Widget", 42] }], shape)).toBeUndefined();

		});

		it("admits a link among the alternatives", async () => {

			expect(validateResource([{ link: "base:/vendors/1" }], shape)).toBeUndefined();

		});

		it("reports a value several alternatives admit, which settles on no branch", async () => {

			const ambiguous = resource({ link: optional(union(string(), reference(Target))) });

			expect(validateResource([{ link: "base:/vendors/1" }], ambiguous))
				.toBeDefined();

		});

	});

	describe("captive members", () => {

		const Part = resource({ id: id(), name: required(string()) });
		const Assembly = resource({ parts: multiple(reference(Part), { captive: true }) });

		it("admits a captive member stated as a link", async () => {

			expect(validateResource([{ parts: ["base:/parts/1"] }], Assembly)).toBeUndefined();

		});

		it("admits a captive member stated inline", async () => {

			expect(validateResource([{ parts: [{ id: "base:/parts/1", name: "Bolt" }] }], Assembly))
				.toBeUndefined();

		});

		it("rejects an inline captive breaking the target shape", async () => {

			expect(validateResource([{ parts: [{ id: "base:/parts/1" }] }], Assembly)).toBeDefined();

		});

		it("rejects an expansion beyond the stated depth", async () => {

			expect(validateResource([{ parts: [{ id: "base:/parts/1", name: "Bolt" }] }], Assembly, { depth: 0 }))
				.toBeDefined();

		});

		it("admits the link naming a captive whatever nesting is allowed", async () => {

			expect(validateResource([{ parts: ["base:/parts/1"] }], Assembly, { depth: 0 })).toBeUndefined();

		});

		it("expands a captive as deep as the nesting allows", async () => {

			const Bolt = resource({ id: id(), name: required(string()) });
			const Sub = resource({ id: id(), bolts: multiple(reference(Bolt), { captive: true }) });
			const shape = resource({ subs: multiple(reference(Sub), { captive: true }) });

			const stated = { subs: [{ id: "base:/subs/1", bolts: [{ id: "base:/bolts/1", name: "Bolt" }] }] };

			expect(validateResource([stated], shape, { depth: 2 })).toBeUndefined();
			expect(validateResource([stated], shape, { depth: 1 })).toBeDefined();

		});

		it("admits an expansion one step short of the nesting allowed", async () => {

			const Bolt = resource({ id: id(), name: required(string()) });
			const Sub = resource({ id: id(), bolts: multiple(reference(Bolt), { captive: true }) });
			const shape = resource({ subs: multiple(reference(Sub), { captive: true }) });

			expect(validateResource([{ subs: [{ id: "base:/subs/1", bolts: ["base:/bolts/1"] }] }], shape, {
				depth: 1
			})).toBeUndefined();

		});

		it("admits any nesting where none is stated", async () => {

			const Bolt = resource({ id: id(), name: required(string()) });
			const Sub = resource({ id: id(), bolts: multiple(reference(Bolt), { captive: true }) });
			const shape = resource({ subs: multiple(reference(Sub), { captive: true }) });

			expect(validateResource([{
				subs: [{ id: "base:/subs/1", bolts: [{ id: "base:/bolts/1", name: "Bolt" }] }]
			}], shape)).toBeUndefined();

		});

		it("leaves a member it holds nothing captive alone", async () => {

			const shape = resource({ part: optional(reference(Part)) });

			expect(validateResource([{ part: "base:/parts/1" }], shape, { depth: 0 })).toBeUndefined();
			expect(validateResource([{ part: { name: "Bolt" } }], shape, { depth: 0 })).toBeDefined();

		});

		it("holds a value stated inline to the link where the range states no target", async () => {

			// a deferred range escapes the build-time check refusing a captive link stating no target

			const shape = resource({ parts: multiple(() => reference(), { captive: true }) });

			expect(validateResource([{ parts: ["base:/parts/1"] }], shape)).toBeUndefined();
			expect(JSON.stringify(validateResource([{ parts: [{ id: "base:/parts/1" }] }], shape)))
				.toContain("{type} expected <Reference> value");

		});

		describe("reached through alternatives", () => {

			// captivity is stated on the member, so it reaches whichever alternative names a resource: a link is
			// expanded wherever it is admitted, and the alternatives still single out the one admitting the value

			const Mixed = resource({ parts: multiple(union(integer(), reference(Part)), { captive: true }) });

			it("admits a captive alternative stated as a link", async () => {

				expect(validateResource([{ parts: ["base:/parts/1"] }], Mixed)).toBeUndefined();

			});

			it("admits a captive alternative stated inline", async () => {

				expect(validateResource([{ parts: [{ id: "base:/parts/1", name: "Bolt" }] }], Mixed))
					.toBeUndefined();

			});

			it("rejects an inline captive breaking the target shape", async () => {

				expect(validateResource([{ parts: [{ id: "base:/parts/1" }] }], Mixed)).toBeDefined();

			});

			it("rejects an expansion beyond the stated depth", async () => {

				expect(validateResource([{ parts: [{ id: "base:/parts/1", name: "Bolt" }] }], Mixed, { depth: 0 }))
					.toBeDefined();

			});

			it("admits the link naming a captive whatever nesting is allowed", async () => {

				expect(validateResource([{ parts: ["base:/parts/1"] }], Mixed, { depth: 0 })).toBeUndefined();

			});

			it("admits a value of an alternative naming no resource", async () => {

				expect(validateResource([{ parts: [42] }], Mixed)).toBeUndefined();

			});

			it("rejects an inline captive several alternatives admit", async () => {

				const Piece = resource({ id: id(), name: required(string()) });
				const shape = resource({
					parts: multiple(union(reference(Part), reference(Piece)), { captive: true })
				});

				expect(validateResource([{ parts: [{ id: "base:/parts/1", name: "Bolt" }] }], shape)).toBeDefined();

			});

			it("leaves alternatives it holds nothing captive alone", async () => {

				const shape = resource({ parts: multiple(union(integer(), reference(Part))) });

				expect(validateResource([{ parts: ["base:/parts/1"] }], shape)).toBeUndefined();
				expect(validateResource([{ parts: [{ id: "base:/parts/1", name: "Bolt" }] }], shape)).toBeDefined();

			});

		});

	});

	describe("embedded resources", () => {

		it("validates an embedded resource against its shape", async () => {

			const Rating = resource({ average: required(number()) });
			const shape = resource({ rating: optional(Rating) });

			expect(validateResource([{ rating: { average: 4 } }], shape)).toBeUndefined();
			expect(validateResource([{ rating: { average: "high" } }], shape)).toBeDefined();

		});

		it("rejects an embedded resource naming itself", async () => {

			const Embedded = resource({ id: id(), name: required(string()) });
			const shape = resource({ rating: optional(Embedded) });

			expect(validateResource([{ rating: { name: "x" } }], shape))
				.toContainEqual(expect.stringContaining("{id}"));

		});

	});

	describe("custom checks", () => {

		it("passes a resource every check admits", async () => {

			const shape = resource({ validators: [() => undefined] }, { name: required(string()) });

			expect(validateResource([{ name: "Widget" }], shape)).toBeUndefined();

		});

		it("reports what a check finds, keyed by the name of the check", async () => {

			function rated(resource: Resource): Optional<Trace> {

				return resource["name"] === "Widget" ? undefined : ["expected a widget"];

			}

			const shape = resource({ validators: [rated] }, { name: required(string()) });

			expect(at(validateResource([{ name: "Gadget" }], shape), "0", "{rated}"))
				.toEqual(["expected a widget"]);

		});

		it("runs every check rather than stopping at the first", async () => {

			const shape = resource({
				validators: [
					function first() { return ["first"]; },
					function second() { return ["second"]; }
				]
			}, { name: required(string()) });

			const trace = validateResource([{ name: "Widget" }], shape);

			expect(at(trace, "0", "{first}")).toEqual(["first"]);
			expect(at(trace, "0", "{second}")).toEqual(["second"]);

		});

		it("runs the checks a shape inherits", async () => {

			const Base = resource({
				validators: [function inherited() { return ["inherited"]; }]
			}, { name: required(string()) });

			expect(at(validateResource([{ name: "Widget" }], resource(Base, {})), "0", "{inherited}"))
				.toEqual(["inherited"]);

		});

		it("leaves the checks out where the shape is matched by form alone", async () => {

			const shape = resource({
				validators: [function rejected() { return ["rejected"]; }]
			}, { name: required(string()) });

			expect(validateResource([{ name: {} }], shape, { scope: "model" })).toBeUndefined();

		});

	});

});

describe("validatePatch", () => {

	const Product = resource({
		id: id(),
		type: typed(),
		name: required(string({ minLength: 1 })),
		price: optional(integer({ minInclusive: 0 })),
		tags: multiple(string())
	});

	it("returns undefined for empty values", async () => {

		expect(validatePatch([], Product)).toBeUndefined();

	});

	it("reports a value that is not a resource", async () => {

		expect(validatePatch([42], Product)).toContainEqual(expect.stringContaining("{kind}"));

	});

	describe("stated members", () => {

		it("admits a patch stating a valid subset of members", async () => {

			expect(validatePatch([{ price: 10 }], Product)).toBeUndefined();

		});

		it("admits an empty patch", async () => {

			expect(validatePatch([{}], Product)).toBeUndefined();

		});

		it("holds a stated member to its range, keyed by the member", async () => {

			expect(at(validatePatch([{ price: -1 }], Product), "0", "price", "0"))
				.toContainEqual(expect.stringContaining("{gte}"));

		});

		it("holds a stated member to its arity", async () => {

			expect(at(validatePatch([{ tags: "sale" }], Product), "0", "tags"))
				.toContainEqual(expect.stringContaining("{kind}"));

		});

		it("rejects a member the shape doesn't declare", async () => {

			expect(at(validatePatch([{ nope: "x" }], Product), "0", "nope")).toBeDefined();

		});

		it("rejects a foreign member", async () => {

			const Vendor = resource({ id: id() });
			const shape = resource({ products: multiple(reference(Vendor), { foreign: true }) });

			expect(validatePatch([{ products: ["base:/products/1"] }], shape)).toBeDefined();
			expect(validatePatch([{ products: null }], shape)).toBeDefined();

		});

	});

	describe("members left out", () => {

		it("leaves a required member the patch doesn't state unchecked", async () => {

			expect(validatePatch([{ tags: ["sale"] }], Product)).toBeUndefined();

		});

		it("reads a member stated as undefined as left out", async () => {

			expect(validatePatch([{ name: undefined }], Product)).toBeUndefined();

		});

	});

	describe("deleted members", () => {

		it("admits deleting an optional member", async () => {

			expect(validatePatch([{ price: null }], Product)).toBeUndefined();
			expect(validatePatch([{ tags: null }], Product)).toBeUndefined();

		});

		it("admits clearing an optional member with a vacuous value", async () => {

			const shape = resource({ vendor: optional(reference(resource({ id: id() }))) });

			expect(validatePatch([{ tags: [] }], Product)).toBeUndefined();
			expect(validatePatch([{ vendor: {} }], shape)).toBeUndefined();

		});

		it("reports deleting a required member as missing", async () => {

			expect(at(validatePatch([{ name: null }], Product), "0", "name"))
				.toContainEqual(expect.stringContaining("{minCount}"));

		});

		it("reports clearing a required member with a vacuous value as missing", async () => {

			const shape = resource({ tags: nonempty(string()), vendor: required(reference(resource({ id: id() }))) });

			expect(at(validatePatch([{ tags: [] }], shape), "0", "tags"))
				.toContainEqual(expect.stringContaining("{minCount}"));
			expect(at(validatePatch([{ vendor: {} }], shape), "0", "vendor"))
				.toContainEqual(expect.stringContaining("{minCount}"));

		});

		it("rejects deleting the identifier", async () => {

			expect(at(validatePatch([{ id: null }], Product), "0", "id")).toBeDefined();

		});

		it("rejects deleting the class", async () => {

			expect(at(validatePatch([{ type: null }], Product), "0", "type")).toBeDefined();

		});

	});

	describe("identifiers and classes", () => {

		it("admits an identifier matching the stated entry", async () => {

			expect(validatePatch([{ id: "base:/products/1" }], Product, { entry: "base:/products/1" }))
				.toBeUndefined();

		});

		it("rejects an identifier mismatching the stated entry", async () => {

			expect(validatePatch([{ id: "base:/products/2" }], Product, { entry: "base:/products/1" }))
				.toBeDefined();

		});

		it("holds an identifier to the pattern the shape states", async () => {

			const shape = resource({ pattern: "/products/{code}" }, { id: id() });

			expect(validatePatch([{ id: "base:/products/1" }], shape)).toBeUndefined();
			expect(validatePatch([{ id: "base:/vendors/1" }], shape)).toBeDefined();

		});

		it("holds a class to the one the shape declares", async () => {

			const shape = resource({ class: "base:Product" }, { type: typed() });

			expect(validatePatch([{ type: "base:Product" }], shape)).toBeUndefined();
			expect(validatePatch([{ type: "base:Vendor" }], shape)).toBeDefined();

		});

	});

	describe("captive members", () => {

		const Part = resource({ id: id(), name: required(string()) });
		const Assembly = resource({ parts: multiple(reference(Part), { captive: true }) });

		it("holds an inline captive to the target shape as a full state", async () => {

			expect(validatePatch([{ parts: [{ id: "base:/parts/1", name: "Bolt" }] }], Assembly)).toBeUndefined();
			expect(validatePatch([{ parts: [{ id: "base:/parts/1" }] }], Assembly)).toBeDefined();

		});

		it("rejects an expansion beyond the stated depth", async () => {

			expect(validatePatch([{ parts: [{ id: "base:/parts/1", name: "Bolt" }] }], Assembly, { depth: 0 }))
				.toBeDefined();

		});

	});

	describe("custom checks", () => {

		it("leaves the checks the shape states out", async () => {

			const shape = resource({
				validators: [function whole() { return ["whole"]; }]
			}, { name: required(string()) });

			expect(validatePatch([{ name: "Widget" }], shape)).toBeUndefined();

		});

	});

});

describe("validateTemplate", () => {

	/**
	 * Validates templates under an open scope, so that a test is held to the bounds it states and to no default.
	 */
	function validateOpen(
		values: readonly unknown[],
		shape: ResourceShape,
		opts: Parameters<typeof validateTemplate>[2] = {}
	): Optional<Trace> {

		return validateTemplate(values, shape, { stats: true, depth: Infinity, limit: Infinity, ...opts });

	}

	const Vendor = resource({ id: id(), name: required(string()) });

	const Product = resource({
		id: id(),
		type: typed(),
		name: required(string()),
		size: optional(integer()),
		listed: optional(boolean()),
		tags: multiple(string()),
		label: optional(dictionary(string(), { uniqueLang: true })),
		notes: optional(dictionary(string())),
		vendor: optional(reference(Vendor)),
		vendors: multiple(reference(Vendor))
	});

	it("returns undefined for a template asking for what the shape gives", async () => {

		expect(validateOpen([{ id: {}, name: {}, size: {}, listed: {} }], Product)).toBeUndefined();

	});

	it("returns undefined for empty values", async () => {

		expect(validateOpen([], Product)).toBeUndefined();

	});

	it("returns undefined for an empty template", async () => {

		expect(validateOpen([{}], resource({}))).toBeUndefined();

	});

	it("refuses a value that is not a template", async () => {

		expect(validateOpen([42], Product))
			.toContainEqual(expect.stringContaining("{kind}"));

	});

	it("counts the values that are not templates", async () => {

		expect(validateOpen([42, "x"], Product))
			.toContainEqual(expect.stringContaining("(2/2)"));

	});

	describe("members", () => {

		it("refuses a slot stated as undefined", async () => {

			expect(validateOpen([{ name: undefined }], Product)).toBeDefined();
			expect(validateOpen([{ tags: undefined }], Product)).toBeDefined();

		});

		it("refuses a member the shape doesn't declare", async () => {

			expect(validateOpen([{ unknown: {} }], Product)).toBeDefined();

		});

		it("refuses a key that is not a member name", async () => {

			expect(validateOpen([{ "not a name": {} }], Product)).toBeDefined();

		});

		it("admits the atomic placeholder under the members naming and typing a resource", async () => {

			expect(validateOpen([{ id: {}, type: {} }], Product)).toBeUndefined();

		});

		it("refuses a placeholder carrying a value under the member naming a resource", async () => {

			expect(validateOpen([{ id: "base:/products/1" }], Product)).toBeDefined();

		});

		// a placeholder carries no value, so what it is held to is asking for something the member can give

		it("holds a placeholder to the form of the member", async () => {

			expect(validateOpen([{ size: "" }], Product)).toBeDefined();

		});

		it("leaves the value domain alone, a placeholder standing for a value", async () => {

			const shape = resource({ size: optional(integer({ minInclusive: 10 })) });

			expect(validateOpen([{ size: {} }], shape)).toBeUndefined();

		});

		it("keys a violation by the member it is asked under", async () => {

			expect(at(validateOpen([{ size: "" }], Product), "0", "size")).toBeDefined();

		});

		it("keys a violation by position even where the template asks for the identifier", async () => {

			expect(at(validateOpen([{ id: {}, size: "" }], Product), "0", "size")).toBeDefined();

		});

	});

	describe("collections", () => {

		// a collection is asked for through the entry naming it, which carries the constraints narrowing it
		// alongside the keys retrieving each of its values

		it("admits a collection asked for without constraints", async () => {

			expect(validateOpen([{ tags: {} }], Product)).toBeUndefined();

		});

		it("admits a collection carrying its constraints", async () => {

			expect(validateOpen([{ tags: { "#": 10 } }], Product)).toBeUndefined();

		});

		it("admits a collection of resources carrying its constraints beside the per-item keys", async () => {

			expect(validateOpen([{ vendors: { name: {}, "#": 10 } }], Product)).toBeUndefined();

		});

		it("refuses a collection stated as an array", async () => {

			expect(validateOpen([{ tags: [{}] }], Product)).toBeDefined();
			expect(validateOpen([{ tags: [{}, { "#": 10 }] }], Product)).toBeDefined();

		});

		it("refuses a collection stated as a single value", async () => {

			expect(validateOpen([{ tags: "" }], Product)).toBeDefined();
			expect(validateOpen([{ tags: 42 }], Product)).toBeDefined();

		});

		it("refuses per-item keys a collection of literals cannot give", async () => {

			expect(validateOpen([{ tags: { name: {} } }], Product)).toBeDefined();

		});

		// cardinality leaves the notation, so what refuses a constraint is the shape rather than the form

		it("refuses a constraint on a single-valued member", async () => {

			expect(validateOpen([{ name: { "#": 10 } }], Product)).toBeDefined();

		});

		it("keys the violation by the constraint a single-valued member refuses", async () => {

			expect(at(validateOpen([{ name: { "#": 10 } }], Product), "0", "name", "#")).toBeDefined();

		});

		// the refused constraint and what the slot asks for are separate faults, reported in one pass

		it("holds a single-valued member to what it asks for beside the constraint it refuses", async () => {

			const trace = validateOpen([{ name: { "#": 10, bogus: {} } }], Product);

			expect(at(trace, "0", "name", "#")).toBeDefined();
			expect(at(trace, "0", "name", "0")).toBeDefined();

		});

		// with no tuple to sit in, a violation under a collection keys by the member or the selector at fault

		it("keys a violation within a collection by the member stating it", async () => {

			expect(at(validateOpen([{ vendors: { unknown: {} } }], Product), "0", "vendors", "unknown")).toBeDefined();

		});

		it("keys a violation within a collection by the operator stating it", async () => {

			expect(at(validateOpen([{ tags: { "#": -1 } }], Product), "0", "tags", "#")).toBeDefined();

		});

	});

	describe("linked resources", () => {

		it("admits the atomic placeholder, which the link comes back under", async () => {

			expect(validateOpen([{ vendor: {} }], Product)).toBeUndefined();

		});

		it("admits a template standing for the resource behind the link", async () => {

			expect(validateOpen([{ vendor: { name: {} } }], Product)).toBeUndefined();

		});

		it("holds the nested template to the shape of the target", async () => {

			expect(validateOpen([{ vendor: { unknown: {} } }], Product)).toBeDefined();

		});

		it("admits a collection of templates", async () => {

			expect(validateOpen([{ vendors: { name: {} } }], Product)).toBeUndefined();

		});

		describe("without a target", () => {

			const Document = resource({
				id: id(),
				about: optional(reference()),
				related: multiple(reference())
			});

			it("admits the atomic placeholder", async () => {

				expect(validateOpen([{ about: {}, related: {} }], Document)).toBeUndefined();

			});

			it("refuses a template crossing the link", async () => {

				expect(at(validateOpen([{ about: { id: {} } }], Document), "0", "about"))
					.toEqual(["expected <Atomic> placeholder"]);

			});

			it("refuses a collection of templates crossing the link", async () => {

				expect(at(validateOpen([{ related: { id: {} } }], Document), "0", "related"))
					.toEqual(["expected <Atomic> placeholder"]);

			});

			it("refuses a projection column descending through the link", async () => {

				expect(at(validateOpen([{ related: { "label=label": {} } }], Document), "0", "related", "label=label"))
					.toEqual(["unknown property path"]);

			});

			it("refuses a template crossing the link under a branch map", async () => {

				const branched = resource({ of: optional(union(integer(), reference())) });

				expect(at(validateOpen([{ of: { "1": { id: {} } } }], branched), "0", "of", "1"))
					.toEqual(["{branches} unmatched placeholder"]);

			});

		});

	});

	describe("embedded resources", () => {

		const shape = resource({ rating: optional(resource({ score: required(integer()) })) });

		it("is asked for as a template, having no identifier of its own", async () => {

			expect(validateOpen([{ rating: { score: {} } }], shape)).toBeUndefined();

		});

		it("refuses the atomic placeholder, which names no identifier to come back as", async () => {

			expect(validateOpen([{ rating: {} }], shape)).toBeDefined();

		});

	});

	describe("foreign members", () => {

		const shape = resource({ children: multiple(reference(Vendor), { foreign: true }) });

		it("is asked for as the resources it points at are", async () => {

			expect(validateOpen([{ children: {} }], shape)).toBeUndefined();
			expect(validateOpen([{ children: { name: {} } }], shape)).toBeUndefined();

		});

	});

	describe("inherited members", () => {

		it("holds a template to what an extending shape carries", async () => {

			const Base = resource({ name: required(string()) });
			const shape = resource(Base, { size: optional(integer()) });

			expect(validateOpen([{ name: {}, size: {} }], shape)).toBeUndefined();
			expect(validateOpen([{ name: 0 }], shape)).toBeDefined();

		});

		it("holds a template to a member an extending shape tightened", async () => {

			const Base = resource({ code: required(union(string(), integer())) });
			const shape = resource(Base, { code: required(integer()) });

			expect(validateOpen([{ code: {} }], shape)).toBeUndefined();
			expect(validateOpen([{ code: "" }], shape)).toBeDefined();

		});

	});

	describe("localised members", () => {

		const shape = resource({ items: multiple(reference(Product)) });

		it("admits a map of the tags wanted", async () => {

			expect(validateOpen([{ label: { en: {}, it: {} } }], Product)).toBeUndefined();

		});

		it("admits the wildcard range", async () => {

			expect(validateOpen([{ label: { "*": {} } }], Product)).toBeUndefined();

		});

		it("refuses a key that is not a language range", async () => {

			expect(validateOpen([{ label: { "<": {} } }], Product)).toBeDefined();

		});

		// per-tag arity follows the shape, so a range asks for the value and states nothing about how many it carries

		it.each<[string, string]>([
			["a unique-tagged member", "label"],
			["a multi-tagged member", "notes"]
		])("asks for the value alone under a range of %s", async (_label, member) => {

			expect(validateOpen([{ [member]: { en: {} } }], Product)).toBeUndefined();

		});

		it.each<[string, unknown]>([
			["a string", ""],
			["a singleton string tuple", [""]]
		])("refuses a range asking for %s", async (_label, asked) => {

			expect(validateOpen([{ label: { en: asked } }], Product)).toBeDefined();

		});

		it("asks for the text negotiation settles on through the atomic placeholder", async () => {

			expect(validateOpen([{ label: {} }], Product)).toBeUndefined();
			expect(validateOpen([{ notes: {} }], Product)).toBeUndefined();

		});

		it.each<[string, unknown]>([
			["a string", ""],
			["a singleton string tuple", [""]]
		])("refuses a localised member asked for as %s", async (_label, asked) => {

			expect(validateOpen([{ label: asked }], Product)).toBeDefined();
			expect(validateOpen([{ notes: asked }], Product)).toBeDefined();

		});

		it("asks for the text of a member admitting several maps", async () => {

			const shape = resource({ labels: multiple(dictionary(string(), { uniqueLang: true })) });

			expect(validateOpen([{ labels: {} }], shape)).toBeUndefined();

		});

		it("is asked for as one value however many maps it admits", async () => {

			const shape = resource({ labels: multiple(dictionary(string(), { uniqueLang: true })) });

			expect(validateOpen([{ labels: { en: {} } }], shape)).toBeUndefined();

		});

		// a locale map is filtered by its own tag ranges, so it takes no constraints

		it("refuses a constraint stated on a localised member", async () => {

			expect(validateOpen([{ label: { en: {}, "#": 10 } }], Product)).toBeDefined();

		});

		it("refuses a constraint stated on a localised member admitting several maps", async () => {

			const shape = resource({ labels: multiple(dictionary(string(), { uniqueLang: true })) });

			expect(validateOpen([{ labels: { en: {}, "#": 10 } }], shape)).toBeDefined();

		});

		it("keys the violation by the constraint a localised member refuses", async () => {

			expect(at(validateOpen([{ label: { en: {}, "#": 10 } }], Product), "0", "label", "#")).toBeDefined();

		});

		it("holds a localised member to the tags it asks for beside the constraint it refuses", async () => {

			const trace = validateOpen([{ label: { "not a range": {}, "#": 10 } }], Product);

			expect(at(trace, "0", "label", "#")).toBeDefined();
			expect(at(trace, "0", "label", "not a range")).toBeDefined();

		});

		// a tag range is also a valid member name, so the object form is classified by what the member declares

		it("reads the same object as tag ranges or as member names, following the member", async () => {

			const tagged = resource({
				label: optional(dictionary(string())),
				vendor: optional(reference(resource({ en: optional(string()) })))
			});

			expect(validateOpen([{ label: { en: {} } }], tagged)).toBeUndefined();
			expect(validateOpen([{ vendor: { en: {} } }], tagged)).toBeUndefined();

		});

		it("refuses a constraint operator among the tags wanted", async () => {

			expect(validateOpen([{ label: { en: {}, "~": "wid" } }], Product)).toBeDefined();
			expect(validateOpen([{ label: { "^": "asc" } }], Product)).toBeDefined();

		});

		it("admits a deep tag range while refusing a malformed one", async () => {

			expect(validateOpen([{ label: { "en-US-x-private": {} } }], Product)).toBeUndefined();
			expect(validateOpen([{ label: { "en_US": {} } }], Product)).toBeDefined();

		});

		it("reads the text of a localised member reached by a constraint", async () => {

			expect(validateOpen([{ items: { "~label": "wid" } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { ">=label": "wid" } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { ">=label": 42 } }], shape)).toBeDefined();

		});

		it("reads the text of a localised member reached across several steps", async () => {

			const Inner = resource({ label: optional(dictionary(string(), { uniqueLang: true })) });
			const shape = resource({ items: multiple(reference(resource({ inner: required(reference(Inner)) }))) });

			expect(validateOpen([{ items: { "~inner.label": "wid" } }], shape)).toBeUndefined();

		});

		it("refuses a transform text cannot be read through", async () => {

			expect(validateOpen([{ items: { "y=year:label": {} } }], shape)).toBeDefined();
			expect(validateOpen([{ items: { "n=length:label": {} } }], shape)).toBeUndefined();

		});

	});

	describe("polymorphic members", () => {

		const A = resource({ name: required(string()) });
		const B = resource({ size: required(integer()) });

		const shape = resource({
			value: optional(union(A, B)),
			values: multiple(union(A, B)),
			literal: optional(union(string(), integer()))
		});

		it("admits a branch map", async () => {

			expect(validateOpen([{ value: { "0": { name: {} }, "1": { size: {} } } }], shape)).toBeUndefined();

		});

		it("refuses a placeholder stated outside a branch map", async () => {

			expect(validateOpen([{ value: { name: {} } }], shape)).toBeDefined();

		});

		it("refuses a branch no alternative admits", async () => {

			expect(validateOpen([{ value: { "0": { unknown: {} } } }], shape)).toBeDefined();
			expect(validateOpen([{ literal: { "0": true } }], shape)).toBeDefined();

		});

		// a branch holds one value, so the constraints narrowing the collection ride on the entry hosting the union

		it("admits a branch map carrying the constraints of its collection", async () => {

			expect(validateOpen([{ values: { "0": { name: {} }, "#": 10 } }], shape)).toBeUndefined();

		});

		// the atomic placeholder retrieves every alternative coming back as a value, so a union of literals needs
		// no branch map at all; a branch map states what each alternative is asked for where the shapes differ

		it("admits the atomic placeholder over literal alternatives", async () => {

			expect(validateOpen([{ literal: {} }], shape)).toBeUndefined();

		});

		it("refuses a branch map keyed by anything but a branch index", async () => {

			expect(validateOpen([{ value: { a: { name: {} } } }], shape)).toBeDefined();
			expect(validateOpen([{ value: { "-1": { name: {} } } }], shape)).toBeDefined();

		});

		it("admits a branch map naming some alternatives alone", async () => {

			expect(validateOpen([{ value: { "0": { name: {} } } }], shape)).toBeUndefined();
			expect(validateOpen([{ value: { "1": { size: {} } } }], shape)).toBeUndefined();

		});

		it("admits a branch map over plain alternatives", async () => {

			expect(validateOpen([{ literal: { "0": {}, "1": {} } }], shape)).toBeUndefined();

		});

		it("admits a collection stated as a branch map", async () => {

			expect(validateOpen([{ values: { "0": { name: {} } } }], shape)).toBeUndefined();

		});

		it("searches every textual alternative at once", async () => {

			const collection = resource({
				items: multiple(reference(resource({ of: required(union(string(), integer())) })))
			});

			expect(validateOpen([{ items: { "~of": "wid" } }], collection)).toBeUndefined();

		});

		it("refuses a search where no alternative carries text", async () => {

			const collection = resource({
				items: multiple(reference(resource({ of: required(union(integer(), boolean())) })))
			});

			expect(validateOpen([{ items: { "~of": "wid" } }], collection)).toBeDefined();

		});

		it("singles out one alternative per bound", async () => {

			const collection = resource({
				items: multiple(reference(resource({ of: required(union(string(), integer())) })))
			});

			expect(validateOpen([{ items: { ">=of": 1 } }], collection)).toBeUndefined();
			expect(validateOpen([{ items: { ">=of": true } }], collection)).toBeDefined();

		});

		it("admits a link among the alternatives, asked for either way", async () => {

			const collection = resource({
				items: multiple(reference(resource({ of: required(union(string(), reference(Vendor))) })))
			});

			expect(validateOpen([{ items: { of: { "0": {}, "1": {} } } }], collection))
				.toBeUndefined();

			expect(validateOpen([{ items: { of: { "1": { name: {} } } } }], collection)).toBeUndefined();

		});

		describe("constraints refused by a branch", () => {

			const items = resource({ items: multiple(reference(resource({ value: optional(union(A, B)) }))) });

			// a branch carries one value, so the constraints narrowing a collection ride on the entry hosting the union

			it.each<[string, string]>([
				["a collection slot", "values"],
				["a single-valued slot", "value"]
			])("keys a constraint stated on a branch of %s", async (_label, member) => {

				const trace = validateOpen([{ [member]: { "0": { name: {}, "#": 10 } } }], shape);

				expect(at(trace, "0", member, "0", "#")).toContainEqual(expect.stringContaining("constraint"));

			});

			it("keys a constraint stated on a branch under a projection column", async () => {

				const trace = validateOpen([{ items: { "x=value": { "0": { name: {}, "#": 10 } } } }], items);

				expect(at(trace, "0", "items", "x=value", "0", "#"))
					.toContainEqual(expect.stringContaining("constraint"));

			});

			it("holds a branch to what it asks for beside the constraint it refuses", async () => {

				const trace = validateOpen([{ values: { "0": { unknown: {}, "#": 10 } } }], shape);

				expect(at(trace, "0", "values", "0", "#")).toContainEqual(expect.stringContaining("constraint"));
				expect(at(trace, "0", "values", "0")).toContainEqual(expect.stringContaining("branch"));

			});

		});

		describe("localised alternatives", () => {

			const Plain = resource({ name: optional(string()) }); // carries no member a tag range could name

			const localised = resource({
				label: optional(union(string({ maxLength: 100 }), dictionary(string(), { uniqueLang: true }))),
				value: optional(union(dictionary(string()), reference(Plain))),
				values: multiple(union(string(), dictionary(string()))),
				literal: optional(union(string(), integer())),
				items: multiple(reference(resource({ value: optional(union(dictionary(string()), reference(Plain))) })))
			});

			// a tag map and a nested template share the object form, so a member declaring both is addressed by key

			it("refuses the object form on a member declaring a text and a nested-resource variant", async () => {

				expect(validateOpen([{ value: { en: {} } }], localised)).toBeDefined();
				expect(validateOpen([{ value: { "0": {} } }], localised)).toBeUndefined();

			});

			// exclusivity keeps localised text apart from the values of the other variants on any one resource, so a tag
			// map comes back on its own wherever it is asked for, with no value set of other variants to sit in

			it("takes the tags of a localised alternative in any branch map", async () => {

				expect(validateOpen([{ value: { "0": { en: {} } } }], localised)).toBeUndefined();
				expect(validateOpen([{ items: { "x=value": { "0": { en: {} } } } }], localised)).toBeUndefined();

			});

			// with no nested-resource variant to read the object as a template, a tag map is read as a locale

			it("admits a locale stated plainly on a member pairing text with literal variants", async () => {

				expect(validateOpen([{ label: { pt: {} } }], localised)).toBeUndefined();
				expect(validateOpen([{ values: { en: {}, "*": {} } }], localised)).toBeUndefined();

			});

			// a link stating no target is a bare identifier reaching nothing structured, so it leaves the object form free

			it("admits a locale stated plainly on a member pairing text with a link stating no target", async () => {

				const linked = resource({ about: optional(union(dictionary(string()), reference())) });

				expect(validateOpen([{ about: { en: {} } }], linked)).toBeUndefined();

			});

			it("holds a locale stated plainly to the tag ranges it may name", async () => {

				expect(validateOpen([{ label: { "de-*": {} } }], localised)).toBeDefined();

			});

			it("refuses a locale stated plainly on a member carrying no text", async () => {

				expect(validateOpen([{ literal: { en: {} } }], localised)).toBeDefined();

			});

			// the text variant folds into the values of the others, leaving a collection to narrow

			it("admits the constraints of a collection mixing text with values of other kinds", async () => {

				expect(validateOpen([{ values: { "#": 10 } }], localised)).toBeUndefined();

			});

			// a localised alternative is reached either as the text negotiation settles on or as the tags wanted, and
			// exclusivity keeps the map apart from the values the other alternatives carry on any one resource

			// the sibling alternative carries no text, so only the localised one admits a plain string placeholder

			const branched = resource({
				id: id(),
				of: optional(union(integer(), dictionary(string(), { uniqueLang: true }))),
				items: multiple(reference(resource({
					of: optional(union(integer(), dictionary(string(), { uniqueLang: true })))
				})))
			});

			it("is reached as the text negotiation settles on", async () => {

				expect(validateOpen([{ of: { "1": {} } }], branched)).toBeUndefined();

			});

			it("admits the tags wanted outside a projection column", async () => {

				expect(validateOpen([{ of: { "1": { en: {} } } }], branched)).toBeUndefined();

			});

			it("admits the tags wanted within a projection column", async () => {

				expect(validateOpen([{ items: { "of=of": { "1": { en: {} } } } }], branched)).toBeUndefined();

			});

		});

		describe("an object alternative over a localised and a nested-resource variant", () => {

			// a tag range may also be a member name, so the object form is settled against the shape: a template where
			// every key names a member of a nested resource, a map of tag ranges otherwise, never both

			const Box = resource({ en: optional(resource({ code: optional(string()) })) });

			const boxed = resource({
				items: multiple(reference(resource({ of: optional(union(dictionary(string()), Box)) })))
			});

			it("reads an object naming members alone as a template", async () => {

				expect(validateOpen([{ items: { "x=of": { "0": { en: { code: {} } } } } }], boxed)).toBeUndefined();

			});

			it("refuses a template read the nested resource rejects, never falling back to tag ranges", async () => {

				expect(validateOpen([{ items: { "x=of": { "0": { en: {} } } } }], boxed)).toBeDefined();

			});

			it("reads an object naming any key no member declares as tag ranges", async () => {

				expect(validateOpen([{ items: { "x=of": { "0": { fr: {} } } } }], boxed)).toBeUndefined();
				expect(validateOpen([{ items: { "x=of": { "0": { en: {}, fr: {} } } } }], boxed)).toBeUndefined();

			});

		});

		describe("a template alternative spanning several nested-resource variants", () => {

			// each variant retrieves the members it declares, so a template may ask for members of different variants,
			// as long as every member it asks for is declared by some variant

			const Place = resource({ latitude: optional(number()) });
			const Postal = resource({ street: optional(string()) });

			const spanning = resource({
				items: multiple(reference(resource({ at: optional(union(dictionary(string()), Place, Postal)) })))
			});

			it("admits members declared by different variants", async () => {

				expect(validateOpen([{ items: { "x=at": { "0": { latitude: {}, street: {} } } } }], spanning))
					.toBeUndefined();

			});

			it("refuses a member no variant declares", async () => {

				// nine letters, so not read as a tag range either

				expect(validateOpen([{ items: { "x=at": { "0": { latitude: {}, elevation: {} } } } }], spanning))
					.toBeDefined();

			});

		});

		describe("a template alternative asking for a member several nested-resource variants declare", () => {

			// a member declared by several variants may take a different shape in each, so its placeholder spans them,
			// and is refused only where it fits none

			const Named = resource({ name: optional(string()), age: optional(number()) });
			const Linked = resource({ name: optional(reference(resource({ code: optional(string()) }))) });
			const Boxed = resource({ street: optional(resource({ code: optional(string()) })) });

			const shared = resource({
				items: multiple(reference(resource({ at: optional(union(Named, Linked, Boxed)) })))
			});

			it("admits a placeholder fitting any of the shapes the member is declared with", async () => {

				expect(validateOpen([{ items: { "x=at": { "0": { name: {} } } } }], shared)).toBeUndefined();
				expect(validateOpen([{ items: { "x=at": { "0": { name: { code: {} } } } } }], shared)).toBeUndefined();
				expect(validateOpen([{ items: { "x=at": { "0": { name: { code: {} }, age: {} } } } }], shared))
					.toBeUndefined();

			});

			it("refuses a placeholder fitting none of the shapes the member is declared with", async () => {

				expect(validateOpen([{ items: { "x=at": { "0": { name: { nope: {} } } } } }], shared)).toBeDefined();
				expect(validateOpen([{ items: { "x=at": { "0": { age: {}, street: {} } } } }], shared)).toBeDefined();

			});

		});

	});

	describe("projections", () => {

		const shape = resource({ items: multiple(reference(Product)) });

		it("admits a column bound to a path", async () => {

			expect(validateOpen([{ vendors: { "vendor=name": {} } }], Product)).toBeUndefined();

		});

		it("refuses a column bound to a path the shape cannot resolve", async () => {

			expect(validateOpen([{ vendors: { "x=unknown": {} } }], Product)).toBeDefined();

		});

		it("refuses two columns binding the same identifier", async () => {

			const shape = resource({
				items: multiple(reference(resource({
					a: optional(string()),
					b: optional(string())
				})))
			});

			expect(validateOpen([{ items: { "x=a": {}, "x=b": {} } }], shape)).toBeDefined();

		});

		it("admits the transforms combining values", async () => {

			expect(validateOpen([{ vendors: { "n=count:name": {} } }], Product)).toBeUndefined();

		});

		it("admits the constraints of the collection beside the columns", async () => {

			expect(validateOpen([{ vendors: { "vendor=name": {}, "#": 10 } }], Product)).toBeUndefined();

		});

		it.each<[string, Record<string, unknown>]>([
			["a column", { "alias=name": {} }],
			["a computed column", { "n=count:tags": {} }]
		])("refuses %s asked for outside a collection", async (_label, stated) => {

			expect(validateOpen([stated], Product)).toBeDefined();

		});

		it("refuses a collection asked for under a column", async () => {

			expect(validateOpen([{ vendors: { "n=name": [{}] } }], Product)).toBeDefined();

		});

		it("admits the tag ranges wanted under a localised column", async () => {

			const shape = resource({ items: multiple(reference(resource({ notes: optional(dictionary(string())) }))) });

			expect(validateOpen([{ items: { "n=notes": { "*": {} } } }], shape)).toBeUndefined();

		});

		it("admits the member naming a resource as a column", async () => {

			expect(validateOpen([{ items: { "id=id": {} } }], shape)).toBeUndefined();

		});

		it("admits the member typing a resource as a column", async () => {

			const typedShape = resource({
				items: multiple(reference(resource({ class: "base:/Product" }, { kind: typed() })))
			});

			expect(validateOpen([{ items: { "type=kind": {} } }], typedShape)).toBeUndefined();

		});

		it("asks for a column through the atomic placeholder, the kind following the path", async () => {

			expect(validateOpen([{ items: { "n=name": {} } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "n=name": "" } }], shape)).toBeDefined();

		});

		it("refuses a column stated as undefined", async () => {

			expect(validateOpen([{ items: { "n=name": undefined } }], shape)).toBeDefined();

		});

		it("refuses a key that binds no column at all", async () => {

			expect(validateOpen([{ items: { "=name": {} } }], shape)).toBeDefined();
			expect(validateOpen([{ items: { "not a binding": {} } }], shape)).toBeDefined();

		});

		it("counts the resources a collection holds, naming no member", async () => {

			expect(validateOpen([{ items: { "n=count:": {} } }], shape)).toBeUndefined();

		});

		it("binds a column naming no member to the item itself", async () => {

			// an empty path takes no step, so the column reaches the link the collection holds, asked for as the
			// identifier naming its target or expanded through a template

			expect(validateOpen([{ items: { "value=": {} } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "value=": { name: {} } } }], shape)).toBeUndefined();

		});

		it("refuses a column naming no member over an embedded resource", async () => {

			// an embedded resource names no identifier to come back as

			const embedded = resource({ items: multiple(resource({ name: optional(string()) })) });

			expect(validateOpen([{ items: { "value=": {} } }], embedded)).toBeDefined();

		});

		it("projects a collection of values as the values themselves, never as a table", async () => {

			const literals = resource({ items: multiple(string()) });

			expect(validateOpen([{ items: {} }], literals)).toBeUndefined();
			expect(validateOpen([{ items: { "value=": {} } }], literals)).toBeDefined();

		});

		it("admits a template and a table under the same collection separately", async () => {

			expect(validateOpen([{ items: { name: {} } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "n=name": {} } }], shape)).toBeUndefined();

		});

		// the key spaces overlap by design, so a node mixing the two is settled by neither

		it("refuses a node mixing member names with columns", async () => {

			expect(validateOpen([{ items: { name: {}, "n=size": {} } }], shape)).toBeDefined();

		});

		describe("constraints refused by a column", () => {

			const Vendor = resource({ code: optional(string()) });

			const shape = resource({
				items: multiple(reference(resource({
					name: optional(string()),
					tags: multiple(string()),
					notes: optional(dictionary(string())),
					vendor: optional(reference(Vendor))
				})))
			});

			// a column holds one value per row, so it supplies no collection to narrow

			it.each<[string, unknown]>([
				["an atomic column", { "x=name": { "#": 10 } }],
				["a nested-template column", { "x=vendor": { "#": 10 } }],
				["a localised column", { "x=notes": { en: {}, "#": 10 } }],
				["a column over a multi-valued path", { "x=tags": { "#": 10 } }]
			])("refuses a constraint stated on %s", async (_label, columns) => {

				expect(validateOpen([{ items: columns }], shape)).toBeDefined();

			});

			it("keys the violation by the constraint the column refuses", async () => {

				const trace = validateOpen([{ items: { "x=name": { "#": 10 } } }], shape);

				expect(at(trace, "0", "items", "x=name", "#"))
					.toContainEqual(expect.stringContaining("constraint"));

			});

			it("holds a column to what it asks for beside the constraint it refuses", async () => {

				const trace = validateOpen([{ items: { "x=notes": { "not a range": {}, "#": 10 } } }], shape);

				expect(at(trace, "0", "items", "x=notes", "#"))
					.toContainEqual(expect.stringContaining("constraint"));

				expect(at(trace, "0", "items", "x=notes", "not a range"))
					.toContainEqual(expect.stringContaining("range"));

			});

			// the column carries one value, while a collection it reaches below is narrowed as any other is

			it("leaves a collection reached below a column alone", async () => {

				expect(validateOpen([{ items: { "x=vendor": { code: {} } } }], shape)).toBeUndefined();

			});

		});

	});

	describe("constraints", () => {

		const shape = resource({ items: multiple(reference(Product)) });

		it("refuses a key that is neither a member name nor a constraint operator", async () => {

			expect(validateOpen([{ tags: { "not a name": {} } }], Product)).toBeDefined();

		});

		it("admits a bound of the kind the path resolves to", async () => {

			expect(validateOpen([{ items: { name: {}, ">=size": 10 } }], shape)).toBeUndefined();

		});

		it("refuses a bound of another kind", async () => {

			expect(validateOpen([{ items: { name: {}, ">=size": "10" } }], shape)).toBeDefined();

		});

		it("refuses a bound on a value nothing orders", async () => {

			expect(validateOpen([{ items: { name: {}, ">=vendor": "base:/v/1" } }], shape)).toBeDefined();

		});

		it("admits a plain string bound over a localised path", async () => {

			expect(validateOpen([{ items: { name: {}, ">=label": "M" } }], shape)).toBeUndefined();

		});

		it("holds no bound over a localised path to the content pattern", async () => {

			// a bound constrains the coalesced text as a plain string (qest §5.8), whatever the content shape states

			const plain = resource({ items: multiple(reference(resource({ label: optional(dictionary(text())) }))) });

			expect(validateOpen([{ items: { ">=label": " M" } }], plain)).toBeUndefined();

		});

		it("holds a bound to the pattern of a string path", async () => {

			const patterned = resource({ items: multiple(reference(resource({ code: optional(string({ pattern: "^a" })) }))) });

			expect(validateOpen([{ items: { ">=code": "alpha" } }], patterned)).toBeUndefined();
			expect(validateOpen([{ items: { ">=code": "bravo" } }], patterned)).toBeDefined();

		});

		it("tells string alternatives apart by pattern for a bound", async () => {

			const branched = resource({
				items: multiple(reference(resource({
					code: optional(union(string({ pattern: "^a" }), string({ pattern: "^b" })))
				})))
			});

			expect(validateOpen([{ items: { ">=code": "bravo" } }], branched)).toBeUndefined();

		});

		it("refuses a plain string bound over a string and a localised alternative", async () => {

			const branched = resource({
				items: multiple(reference(resource({ code: optional(union(string(), dictionary(string()))) })))
			});

			expect(validateOpen([{ items: { ">=code": "M" } }], branched)).toBeDefined();

		});

		it("admits a text search over a textual path", async () => {

			expect(validateOpen([{ items: { name: {}, "~name": "wid" } }], shape)).toBeUndefined();

		});

		it("refuses a text search over a path carrying no text", async () => {

			expect(validateOpen([{ items: { name: {}, "~size": "wid" } }], shape)).toBeDefined();

		});

		it("admits options stated singly or as a set", async () => {

			expect(validateOpen([{ items: { name: {}, "?name": "Widget" } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { name: {}, "!name": ["a", "b"] } }], shape)).toBeUndefined();

		});

		it("admits an option stated as nothing at all", async () => {

			expect(validateOpen([{ items: { name: {}, "?name": null } }], shape)).toBeUndefined();

		});

		it("refuses an option of another kind", async () => {

			expect(validateOpen([{ items: { name: {}, "?size": "big" } }], shape)).toBeDefined();

		});

		it("admits an ordering over a single-valued key", async () => {

			expect(validateOpen([{ items: { name: {}, "^name": "asc" } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { name: {}, "^name": 1 } }], shape)).toBeUndefined();

		});

		it("refuses an ordering stated as a fraction", async () => {

			expect(validateOpen([{ items: { name: {}, "^name": 1.5 } }], shape)).toBeDefined();

		});

		it("refuses an ordering over a multi-valued key", async () => {

			expect(validateOpen([{ items: { name: {}, "^tags": "asc" } }], shape)).toBeDefined();

		});

		it("refuses a focus over a multi-valued key", async () => {

			expect(validateOpen([{ items: { name: {}, "+tags": "a" } }], shape)).toBeDefined();

		});

		it.each<[string, Record<string, unknown>]>([
			["a bound", { ">=size": 18 }],
			["a text search", { "~name": "wid" }],
			["a membership filter", { "?name": "Widget" }],
			["a membership exclusion", { "!tags": "urgent" }],
			["a sort focus", { "+name": ["Widget"] }],
			["an ordering", { "^name": "asc" }],
			["a page start", { "@": 0 }],
			["a page size", { "#": 10 }]
		])("refuses %s asked for outside a collection", async (_label, stated) => {

			expect(validateOpen([stated], Product)).toBeDefined();

		});

		it("refuses an ordering of nothing countable", async () => {

			expect(validateOpen([{ items: { name: {}, "^name": true } }], shape)).toBeDefined();
			expect(validateOpen([{ items: { name: {}, "^name": null } }], shape)).toBeDefined();

		});

	});

	describe("grouped ordering", () => {

		const shape = resource({ items: multiple(reference(Product)) });

		it.each<[string, Record<string, unknown>]>([
			["an ordering", { "^size": "asc" }],
			["a sort focus", { "+size": [1] }]
		])("refuses %s naming a column the grouping drops", async (_label, constraint) => {

			expect(validateOpen([{
				items: { "name=name": {}, "n=count:size": {}, ...constraint }
			}], shape)).toBeDefined();

		});

		it.each<[string, Record<string, unknown>]>([
			["an ordering", { "^name": "asc" }],
			["a sort focus", { "+name": ["Widget"] }]
		])("admits %s naming a grouping key", async (_label, constraint) => {

			expect(validateOpen([{
				items: { "name=name": {}, "n=count:size": {}, ...constraint }
			}], shape)).toBeUndefined();

		});

		it.each<[string, Record<string, unknown>]>([
			["an ordering", { "^tags": "asc" }],
			["a sort focus", { "+tags": ["a"] }],
			["an ordering over links", { "^vendors": "asc" }],
			["a sort focus over links", { "+vendors": ["https://example.com/vendors/1"] }]
		])("admits %s naming a multi-valued grouping key", async (_label, constraint) => {

			// a grouping key holds one value per group, however many the member holds per item

			expect(validateOpen([{
				items: { "tag=tags": {}, "vendor=vendors": {}, "n=count:": {}, ...constraint }
			}], shape)).toBeUndefined();

		});

		it.each<[string, Record<string, unknown>]>([
			["an ordering", { "^tags": "asc" }],
			["a sort focus", { "+tags": ["a"] }]
		])("refuses %s naming a multi-valued key of an ungrouped collection", async (_label, constraint) => {

			expect(validateOpen([{
				items: { "tag=tags": {}, "s=size": {}, ...constraint }
			}], shape)).toBeDefined();

		});

		it("admits an ordering combining values as the grouping does", async () => {

			expect(validateOpen([{
				items: { "name=name": {}, "n=count:size": {}, "^count:size": "desc" }
			}], shape)).toBeUndefined();

		});

		it("leaves a bound alone, which filters rather than ranks", async () => {

			expect(validateOpen([{
				items: { "name=name": {}, "n=count:size": {}, ">=size": 10 }
			}], shape)).toBeUndefined();

		});

		it("reads the grouping off the columns alone", async () => {

			// a constraint combining values reduces a group rather than forming one, so nothing is grouped

			expect(validateOpen([{
				items: { "name=name": {}, "s=size": {}, "^count:size": "desc" }
			}], shape)).toBeUndefined();

		});

		it("leaves an ungrouped collection alone", async () => {

			expect(validateOpen([{
				items: { "name=name": {}, "s=size": {}, "^size": "asc" }
			}], shape)).toBeUndefined();

		});

	});

	describe("paths", () => {

		const Inner = resource({ name: required(string()), size: optional(integer()) });
		const Middle = resource({ id: id(), inner: required(reference(Inner)) });
		const shape = resource({ items: multiple(reference(Middle)) });

		it("reaches a member across several steps", async () => {

			expect(validateOpen([{ items: { "n=inner.name": {} } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "~inner.name": "wid" } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "?inner.name": ["a", "b"] } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { ">=inner.size": 10 } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "^inner.name": "asc" } }], shape)).toBeUndefined();

		});

		it("refuses a step no member carries", async () => {

			expect(validateOpen([{ items: { "n=inner.unknown": {} } }], shape)).toBeDefined();
			expect(validateOpen([{ items: { "~inner.unknown": "wid" } }], shape)).toBeDefined();

		});

		it("reaches a member every alternative of a polymorphic step carries", async () => {

			const A = resource({ name: required(string()) });
			const B = resource({ name: required(string()) });

			const branched = resource({ items: multiple(reference(resource({ of: required(union(A, B)) }))) });

			expect(validateOpen([{ items: { "~of.name": "wid" } }], branched)).toBeUndefined();

		});

		it("reaches a member a single alternative carries", async () => {

			const A = resource({ name: required(string()) });
			const B = resource({ code: required(string()) });

			const branched = resource({ items: multiple(reference(resource({ of: required(union(A, B)) }))) });

			expect(validateOpen([{ items: { "~of.name": "wid" } }], branched)).toBeUndefined();
			expect(validateOpen([{ items: { "~of.unknown": "wid" } }], branched)).toBeDefined();

		});

	});

	describe("transforms", () => {

		const shape = resource({ items: multiple(reference(Product)) });

		it("reads a component of a point in time", async () => {

			const dated = resource({ items: multiple(reference(resource({ released: optional(date()) }))) });

			expect(validateOpen([{ items: { "y=year:released": {} } }], dated)).toBeUndefined();

		});

		it("refuses a transform the values it reads cannot be read through", async () => {

			expect(validateOpen([{ items: { "y=year:name": {} } }], shape)).toBeDefined();
			expect(validateOpen([{ items: { "n=sum:name": {} } }], shape)).toBeDefined();

		});

		it("refuses a pipe combining values more than once", async () => {

			expect(validateOpen([{ items: { "n=count:sum:size": {} } }], shape)).toBeDefined();

		});

		// a column asks for the cell as it comes, the kind the transforms yield being settled by the shape

		it("asks for a computed column through the atomic placeholder", async () => {

			expect(validateOpen([{ items: { "n=count:name": {} } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "n=count:name": 0 } }], shape)).toBeDefined();

		});

		it("filters on what a transform yields", async () => {

			expect(validateOpen([{ items: { ">=count:tags": 2 } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { ">=count:tags": "2" } }], shape)).toBeDefined();

		});

	});

	describe("options", () => {

		const shape = resource({ items: multiple(reference(Product)) });

		it("admits an option of the kind the path reaches", async () => {

			expect(validateOpen([{ items: { "?size": [1, 2] } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "!listed": [true] } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "?vendor": ["base:/vendors/1"] } }], shape)).toBeUndefined();

		});

		it("admits nothing at all among the options", async () => {

			expect(validateOpen([{ items: { "?name": [null, "Widget"] } }], shape)).toBeUndefined();

		});

		it("admits an option of a string path whatever its pattern", async () => {

			const patterned = resource({ items: multiple(reference(resource({ code: optional(string({ pattern: "^a" })) }))) });

			expect(validateOpen([{ items: { "?code": "zulu" } }], patterned)).toBeUndefined();

		});

		it("admits an option of a localised path whatever its content pattern", async () => {

			const plain = resource({ items: multiple(reference(resource({ label: optional(dictionary(text())) }))) });

			expect(validateOpen([{ items: { "?label": "Widget\nPro" } }], plain)).toBeUndefined();
			expect(validateOpen([{ items: { "?label": { en: " Widget" } } }], plain)).toBeUndefined();

		});

		it("refuses an option of another kind within a set", async () => {

			expect(validateOpen([{ items: { "?size": [1, "2"] } }], shape)).toBeDefined();

		});

		it("singles out one alternative per option over a polymorphic path", async () => {

			const branched = resource({ items: multiple(reference(resource({ of: required(union(string(), integer())) }))) });

			expect(validateOpen([{ items: { "?of": ["a", 1] } }], branched)).toBeUndefined();
			expect(validateOpen([{ items: { "?of": [true] } }], branched)).toBeDefined();

		});

		it("admits a localised path as the text it carries or as the tags wanted", async () => {

			expect(validateOpen([{ items: { "?label": "Widget" } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "?label": ["a", "b"] } }], shape)).toBeUndefined();
			expect(validateOpen([{ items: { "?label": { en: "Widget" } } }], shape)).toBeUndefined();

		});

		// a tag map states the options grouped by the tag they match under, so a tag carries as many as the filter
		// lists whatever the member admits as a value

		it("admits several options under one tag, whatever the member carries", async () => {

			const unique = resource({
				items: multiple(reference(resource({ label: optional(dictionary(string(), { uniqueLang: true })) })))
			});

			expect(validateOpen([{ items: { "?label": { en: ["a", "b"] } } }], unique)).toBeUndefined();

		});

		it("refuses an option stated under an invalid tag", async () => {

			expect(validateOpen([{ items: { "?label": { "123": "Widget" } } }], shape)).toBeDefined();

		});

		it("refuses a localised path asked for as text and as tags at once", async () => {

			expect(validateOpen([{ items: { "?label": [{ en: "Widget" }, "Gadget"] } }], shape))
				.toBeDefined();

		});

	});

	describe("paging", () => {

		it("admits a page stated from where it starts", async () => {

			expect(validateOpen([{ tags: { "@": 0, "#": 10 } }], Product)).toBeUndefined();
			expect(validateOpen([{ tags: { "@": 10, "#": 20 } }], Product)).toBeUndefined();

		});

		it("refuses a page starting nowhere countable", async () => {

			expect(validateOpen([{ tags: { "@": 1.5 } }], Product)).toBeDefined();
			expect(validateOpen([{ tags: { "@": -1 } }], Product)).toBeDefined();
			expect(validateOpen([{ tags: { "@": "10" } }], Product)).toBeDefined();

		});

		it("refuses a page stated as a negative integer", async () => {

			expect(validateOpen([{ tags: { "#": -1 } }], Product)).toBeDefined();

		});

	});

	describe("the scope stated by default", () => {

		const Item = resource({ items: multiple(reference(Product)) });

		it("admits the members a resource holds singly", async () => {

			expect(validateTemplate([{ id: {}, name: {}, size: {}, label: {} }], Product)).toBeUndefined();

		});

		it("admits a link asked for as the identifier naming its target", async () => {

			expect(validateTemplate([{ vendor: {} }], Product)).toBeUndefined();

		});

		it("refuses a nested template", async () => {

			expect(validateTemplate([{ vendor: { name: {} } }], Product)).toBeDefined();

		});

		it("refuses a collection", async () => {

			expect(validateTemplate([{ tags: {} }], Product)).toBeDefined();
			expect(validateTemplate([{ vendors: {} }], Product)).toBeDefined();

		});

		it("refuses the transforms combining values", async () => {

			expect(validateTemplate([{ items: { "n=count:name": {} } }], Item, { depth: 1, limit: 10 }))
				.toBeDefined();

		});

		it("admits the transforms combining values where stats are admitted", async () => {

			expect(validateTemplate([{ items: { "n=count:name": {} } }], Item, { depth: 1, limit: 10, stats: true }))
				.toBeUndefined();

		});

		it("reads bounds stated as 0 as the bounds left out", async () => {

			const templates = [{ name: {} }, { vendor: {} }, { vendor: { name: {} } }, { tags: {} }];

			expect(templates.map(template => validateTemplate([template], Product, { depth: 0, limit: 0 })))
				.toEqual(templates.map(template => validateTemplate([template], Product)));

		});

		it("opens each bound on its own", async () => {

			expect(validateTemplate([{ vendor: { name: {} } }], Product, { depth: 1 })).toBeUndefined();
			expect(validateTemplate([{ vendors: { name: {} } }], Product, { depth: 1 })).toBeDefined();

			expect(validateTemplate([{ tags: {} }], Product, { limit: 10 })).toBeUndefined();
			expect(validateTemplate([{ vendors: { name: {} } }], Product, { limit: 10 })).toBeDefined();

		});

	});

	describe("stats", () => {

		const shape = resource({ items: multiple(reference(Product)) });

		it("refuses a column combining values unless admitted", async () => {

			expect(validateOpen([{ items: { "n=count:name": {} } }], shape, { stats: false })).toBeDefined();

		});

		it("refuses a constraint combining values unless admitted", async () => {

			expect(validateOpen([{ items: { ">=count:tags": 2 } }], shape, { stats: false })).toBeDefined();
			expect(validateOpen([{ items: { "^count:tags": "desc" } }], shape, { stats: false })).toBeDefined();

		});

		it("admits the transforms reading a single value where those combining values are refused", async () => {

			const dated = resource({ items: multiple(reference(resource({ released: optional(date()) }))) });

			expect(validateOpen([{ items: { "y=year:released": {} } }], dated, { stats: false })).toBeUndefined();
			expect(validateOpen([{ items: { ">=year:released": 2000 } }], dated, { stats: false })).toBeUndefined();

		});

	});

	describe("depth", () => {

		const shape = resource({ items: multiple(reference(Product)) });

		const Node: ResourceShape = resource({
			id: id(),
			name: optional(string()),
			next: optional(reference(() => Node))
		});

		it("admits the link left unexpanded at the last step", async () => {

			expect(validateOpen([{ vendor: {} }], Product, { depth: 0 })).toBeUndefined();

		});

		it("refuses a nested template beyond the nesting allowed", async () => {

			expect(validateOpen([{ vendor: { name: {} } }], Product, { depth: 0 })).toBeDefined();

		});

		it("admits a nested template within the nesting allowed", async () => {

			expect(validateOpen([{ vendor: { name: {} } }], Product, { depth: 1 })).toBeUndefined();

		});

		it("counts each template nested within another as one more link traversed", async () => {

			expect(validateOpen([{ next: { next: { name: {} } } }], Node, { depth: 1 })).toBeDefined();
			expect(validateOpen([{ next: { next: { name: {} } } }], Node, { depth: 2 })).toBeUndefined();

		});

		it("counts the template asked for each item of a collection as a link traversed", async () => {

			expect(validateOpen([{ vendors: { name: {} } }], Product, { depth: 0 })).toBeDefined();
			expect(validateOpen([{ vendors: { name: {} } }], Product, { depth: 1 })).toBeUndefined();

		});

		it("counts the template asked for under a branch as a link traversed", async () => {

			const branched = resource({ of: optional(union(string(), reference(Vendor))) });

			expect(validateOpen([{ of: { "1": {} } }], branched, { depth: 0 })).toBeUndefined();
			expect(validateOpen([{ of: { "1": { name: {} } } }], branched, { depth: 0 })).toBeDefined();
			expect(validateOpen([{ of: { "1": { name: {} } } }], branched, { depth: 1 })).toBeUndefined();

		});

		it("admits paging, ordering and filtering a collection that traverses no link", async () => {

			expect(validateOpen([{ tags: { "#": 5, "@": 10, "^": "asc", "~": "wid" } }], Product, { depth: 0 }))
				.toBeUndefined();

		});

		it("counts each step of a constraint path as a link traversed", async () => {

			const Inner = resource({ name: required(string()) });
			const Middle = resource({ id: id(), inner: required(reference(Inner)) });
			const nested = resource({ items: multiple(reference(Middle)) });

			expect(validateOpen([{ vendors: { "^name": "asc" } }], Product, { depth: 0 })).toBeDefined();
			expect(validateOpen([{ vendors: { "^name": "asc" } }], Product, { depth: 1 })).toBeUndefined();

			expect(validateOpen([{ items: { "~inner.name": "wid" } }], nested, { depth: 1 })).toBeDefined();
			expect(validateOpen([{ items: { "~inner.name": "wid" } }], nested, { depth: 2 })).toBeUndefined();

		});

		it("counts each step of a column path as a link traversed", async () => {

			expect(validateOpen([{ items: { "n=name": {} } }], shape, { depth: 0 })).toBeDefined();
			expect(validateOpen([{ items: { "n=name": {} } }], shape, { depth: 1 })).toBeUndefined();
			expect(validateOpen([{ items: { "v=vendor.name": {} } }], shape, { depth: 1 })).toBeDefined();
			expect(validateOpen([{ items: { "v=vendor.name": {} } }], shape, { depth: 2 })).toBeUndefined();

		});

		it("counts a template nested under a column beyond the links its path traverses", async () => {

			expect(validateOpen([{ items: { "v=vendor": { name: {} } } }], shape, { depth: 1 })).toBeDefined();
			expect(validateOpen([{ items: { "v=vendor": { name: {} } } }], shape, { depth: 2 })).toBeUndefined();

		});

		it("admits any nesting where the depth allowed is unbounded", async () => {

			expect(validateOpen([{ next: { next: { next: { next: { name: {} } } } } }], Node, { depth: Infinity }))
				.toBeUndefined();

		});

		it("admits a path of any length where the depth allowed is unbounded", async () => {

			expect(validateOpen([{ items: { "^next.next.next.name": "asc" } }], resource({ items: multiple(reference(Node)) }), {
				depth: Infinity
			})).toBeUndefined();

		});

	});

	describe("limit", () => {

		it("refuses a page larger than the one served", async () => {

			expect(validateOpen([{ tags: { "#": 100 } }], Product, { limit: 10 })).toBeDefined();

		});

		it("refuses the whole set where the page served is bounded", async () => {

			expect(validateOpen([{ tags: { "#": 0 } }], Product, { limit: 10 })).toBeDefined();

		});

		it("admits a page no larger than the one served", async () => {

			expect(validateOpen([{ tags: { "#": 5 } }], Product, { limit: 10 })).toBeUndefined();
			expect(validateOpen([{ tags: { "#": 10 } }], Product, { limit: 10 })).toBeUndefined();

		});

		it("admits any page where the limit served is unbounded", async () => {

			expect(validateOpen([{ tags: { "#": 100 } }], Product, { limit: Infinity })).toBeUndefined();
			expect(validateOpen([{ tags: { "#": 0 } }], Product, { limit: Infinity })).toBeUndefined();

		});

		it("refuses every collection where the limit served is 0", async () => {

			expect(validateOpen([{ tags: {} }], Product, { limit: 0 })).toBeDefined();
			expect(validateOpen([{ tags: { "#": 10 } }], Product, { limit: 0 })).toBeDefined();
			expect(validateOpen([{ vendors: { name: {} } }], Product, { limit: 0 })).toBeDefined();

		});

		it("admits the single-valued members where the limit served is 0", async () => {

			expect(validateOpen([{ name: {}, label: {}, vendor: { name: {} } }], Product, { limit: 0 }))
				.toBeUndefined();

		});

		it("admits a localised member admitting several maps where the limit served is 0", async () => {

			const shape = resource({ labels: multiple(dictionary(string(), { uniqueLang: true })) });

			expect(validateOpen([{ labels: { en: {} } }], shape, { limit: 0 })).toBeUndefined();

		});

	});

});

describe("validateResult", () => {

	const Vendor = resource({ id: id(), name: required(string()) });

	const Product = resource({
		id: id(),
		name: required(string()),
		tags: multiple(string()),
		vendor: optional(reference(Vendor))
	});

	it("returns undefined for a resource matching what was asked for", async () => {

		expect(validateResult([{ id: "base:/products/1", name: "Widget" }], Product, {
			template: { id: {}, name: {} }
		})).toBeUndefined();

	});

	it("returns undefined for empty values", async () => {

		expect(validateResult([], Product, { template: { name: {} } })).toBeUndefined();

	});

	it("reports a value that is not a resource", async () => {

		expect(validateResult([42], Product, { template: { name: {} } }))
			.toContainEqual(expect.stringContaining("{kind}"));

	});

	describe("partial retrieval", () => {

		it("leaves a member the template didn't ask for unchecked", async () => {

			// name is required by the shape, but unrequested, so its absence is not a violation

			expect(validateResult([{ id: "base:/products/1" }], Product, {
				template: { id: {} }
			})).toBeUndefined();

		});

		it("holds a member the template asked for to the shape", async () => {

			expect(validateResult([{ name: 42 }], Product, { template: { name: {} } })).toBeDefined();

		});

		it("reports a member the template named but the shape doesn't declare", async () => {

			expect(at(validateResult([{}], Product, { template: { nope: {} } }), "0", "nope"))
				.toEqual(["undefined member"]);

		});

		it("reports a member the resource states but the template didn't ask for", async () => {

			expect(at(validateResult([{ name: "Widget", tags: ["a"] }], Product, {
				template: { name: {} }
			}), "0", "tags")).toEqual(["unexpected member"]);

		});

	});

	describe("identifiers", () => {

		it("holds the identifier to the stated entry", async () => {

			expect(validateResult([{ id: "base:/1" }], Product, { template: { id: {} }, entry: "base:/1" }))
				.toBeUndefined();

			expect(validateResult([{ id: "base:/2" }], Product, { template: { id: {} }, entry: "base:/1" }))
				.toBeDefined();

		});

		it("keys a violation by the identifier the resource states", async () => {

			expect(validateResult([{ id: "base:/products/1", name: 42 }], Product, {
				template: { id: {}, name: {} }
			})).toEqual([{ "<base:/products/1>": expect.anything() }]);

		});

	});

	describe("classes", () => {

		const Thing = resource({
			class: "https://schema.org/Thing"
		}, { id: id(), type: typed(), name: required(string()) });

		it("admits the class the shape declares", async () => {

			expect(validateResult([{ type: "https://schema.org/Thing" }], Thing, { template: { type: {} } }))
				.toBeUndefined();

		});

		it("reports a class other than the one declared", async () => {

			const trace = validateResult([{ type: "https://schema.org/Place" }], Thing, {
				template: { type: {} }
			});

			expect(at(trace, "0", "type")).toContainEqual(expect.stringContaining("{class}"));

		});

	});

	describe("foreign members", () => {

		// a foreign member is written by the resources pointing back, yet it is retrievable through them, so it comes
		// back where the template asks for it

		const Held = resource({
			id: id(),
			name: required(string()),
			held: multiple(reference(Vendor), { foreign: true })
		});

		it("admits a foreign member the template asked for", async () => {

			expect(validateResult([{ name: "Acme", held: ["base:/vendors/1"] }], Held, {
				template: { name: {}, held: {} }
			})).toBeUndefined();

		});

		it("reports a foreign member the template didn't ask for", async () => {

			expect(validateResult([{ name: "Acme", held: ["base:/vendors/1"] }], Held, {
				template: { name: {} }
			})).toBeDefined();

		});

	});

	// cardinality follows the shape, the template stating nothing about how many values a member carries
	describe("cardinality", () => {

		it("reports a single value where the shape admits several", async () => {

			expect(validateResult([{ tags: "a" }], Product, { template: { tags: {} } })).toBeDefined();

		});

		it("reports an array where the shape admits a single value", async () => {

			expect(validateResult([{ name: ["a"] }], Product, { template: { name: {} } })).toBeDefined();

		});

		it("admits an array for a repeated member", async () => {

			expect(validateResult([{ tags: ["a", "b"] }], Product, { template: { tags: {} } }))
				.toBeUndefined();

		});

	});

	describe("linked resources", () => {

		it("admits a link stated as an identifier", async () => {

			expect(validateResult([{ vendor: "base:/vendors/1" }], Product, {
				template: { vendor: {} }
			})).toBeUndefined();

		});

		it("rejects a link stated as a relative reference", async () => {

			expect(validateResult([{ vendor: "/vendors/1" }], Product, {
				template: { vendor: {} }
			})).toBeDefined();

		});

		// the atomic placeholder asks for the value as it stands, so a link comes back as the identifier naming it

		it("reports a link expanded where the identifier alone was asked for", async () => {

			expect(validateResult([{ vendor: { id: "base:/vendors/1", name: "Acme" } }], Product, {
				template: { vendor: {} }
			})).toBeDefined();

		});

		it("admits a link expanded to the resource it points at", async () => {

			expect(validateResult([{ vendor: { id: "base:/vendors/1", name: "Acme" } }], Product, {
				template: { vendor: { id: {}, name: {} } }
			})).toBeUndefined();

		});

		it("holds an expanded link to the nested template", async () => {

			expect(validateResult([{ vendor: { id: "base:/vendors/1", name: 42 } }], Product, {
				template: { vendor: { id: {}, name: {} } }
			})).toBeDefined();

		});

		it("reports a member the expansion states but the nested template didn't ask for", async () => {

			expect(validateResult([{ vendor: { id: "base:/vendors/1", name: "Acme" } }], Product, {
				template: { vendor: { id: {} } }
			})).toBeDefined();

		});

		describe("without a target", () => {

			const Document = resource({ id: id(), about: optional(reference()) });

			it("admits a link stated as an identifier", async () => {

				expect(validateResult([{ about: "https://example.com/topics/1" }], Document, {
					template: { about: {} }
				})).toBeUndefined();

			});

			it("reports a link expanded to a resource", async () => {

				expect(at(validateResult([{ about: { id: "https://example.com/topics/1" } }], Document, {
					template: { about: { id: {} } }
				}), "0", "about", "0")).toEqual(["expected absolute IRI"]);

			});

			it.each<[string, unknown]>([
				["a relative reference", "/topics/1"],
				["a value that is neither an identifier nor a resource", 42]
			])("reports a link stated as %s", async (_label, about) => {

				expect(at(validateResult([{ about }], Document, {
					template: { about: {} }
				}), "0", "about", "0")).toEqual(["expected absolute IRI"]);

			});

		});

	});

	describe("embedded resources", () => {

		const Rating = resource({ average: required(number()) });
		const Rated = resource({ rating: optional(Rating) });

		it("admits an embedded resource matching the nested template", async () => {

			expect(validateResult([{ rating: { average: 4 } }], Rated, {
				template: { rating: { average: {} } }
			})).toBeUndefined();

		});

		it("holds an embedded resource to the nested template", async () => {

			expect(validateResult([{ rating: { average: "high" } }], Rated, {
				template: { rating: { average: {} } }
			})).toBeDefined();

		});

	});

	describe("localised members", () => {

		// a localised member comes back as it is carried: one map, whole and never in an array, whatever its bounds
		// admit of the other values, and the bounds count those other values alone

		it("admits a single map where a single value is admitted", async () => {

			const shape = resource({ label: required(dictionary(string(), { uniqueLang: true })) });

			expect(validateResult([{ label: { en: "Widget" } }], shape, {
				template: { label: { en: {} } }
			})).toBeUndefined();

		});

		it("reports an array where a single value is admitted", async () => {

			const shape = resource({ label: required(dictionary(string(), { uniqueLang: true })) });

			expect(validateResult([{ label: [{ en: "Widget" }] }], shape, {
				template: { label: { en: {} } }
			})).toBeDefined();

		});

		it("admits a bare map where an array is admitted", async () => {

			const shape = resource({ labels: multiple(dictionary(string())) });

			expect(validateResult([{ labels: { en: ["Widget"] } }], shape, {
				template: { labels: { en: {} } }
			})).toBeUndefined();

		});

		it("reports an array of maps where an array is admitted", async () => {

			const shape = resource({ labels: multiple(dictionary(string())) });

			expect(validateResult([{ labels: [{ en: ["Widget"] }] }], shape, {
				template: { labels: { en: {} } }
			})).toBeDefined();

		});

		it("holds the map apart from the bounds stated for the member", async () => {

			const shape = resource({ labels: property(dictionary(string()), { minCount: 2, maxCount: 3 }) });

			expect(validateResult([{ labels: { en: ["Widget"] } }], shape, {
				template: { labels: { en: {} } }
			})).toBeUndefined();

		});

		it("reports a requested localised member left out", async () => {

			const shape = resource({ labels: nonempty(dictionary(string())) });

			expect(validateResult([{}], shape, { template: { labels: { en: {} } } })).toBeDefined();

		});

		it("admits either the map or an array of the other values on a two-natured member", async () => {

			const shape = resource({ names: multiple(union(string(), dictionary(string()))) });

			expect(validateResult([{ names: { en: ["Widget"] } }], shape, {
				template: { names: { "0": {}, "1": { en: {} } } }
			})).toBeUndefined();

			expect(validateResult([{ names: ["Widget", "Gadget"] }], shape, {
				template: { names: { "0": {}, "1": { en: {} } } }
			})).toBeUndefined();

		});

		it("reports a map among the other values on a two-natured member", async () => {

			const shape = resource({ names: multiple(union(string(), dictionary(string()))) });

			expect(validateResult([{ names: ["Widget", { en: ["Widget"] }] }], shape, {
				template: { names: { "0": {}, "1": { en: {} } } }
			})).toBeDefined();

		});

		it("holds the map to the shape's constraints", async () => {

			const shape = resource({ label: required(dictionary(string({ minLength: 3 }), { uniqueLang: true })) });

			expect(validateResult([{ label: { en: "Widget" } }], shape, {
				template: { label: { en: {} } }
			})).toBeUndefined();

			expect(validateResult([{ label: { en: "W" } }], shape, {
				template: { label: { en: {} } }
			})).toBeDefined();

		});

		describe("asked for as the text negotiation settles on", () => {

			// the atomic placeholder asks for the text rather than the map, so the member comes back at the arity a
			// tag carries: a string where a tag carries one, an array where it stacks several

			const unique = resource({ label: required(dictionary(string(), { uniqueLang: true })) });
			const stacked = resource({ labels: required(dictionary(string())) });

			it("admits the text where a tag carries one", async () => {

				expect(validateResult([{ label: "Widget" }], unique, { template: { label: {} } }))
					.toBeUndefined();

			});

			it("admits the text where a tag stacks several", async () => {

				expect(validateResult([{ labels: ["Widget", "Gadget"] }], stacked, { template: { labels: {} } }))
					.toBeUndefined();

			});

			it("reports the map where the text was asked for", async () => {

				expect(validateResult([{ label: { en: "Widget" } }], unique, { template: { label: {} } }))
					.toBeDefined();

			});

			it("reports a single text where a tag stacks several", async () => {

				expect(at(validateResult([{ labels: "Widget" }], stacked, { template: { labels: {} } }), "0", "labels"))
					.toEqual(["{kind} expected array of negotiated texts"]);

			});

			it("reports the text where the tags were asked for", async () => {

				expect(validateResult([{ label: "Widget" }], unique, { template: { label: { en: {} } } }))
					.toBeDefined();

			});

			it("holds the text to the length the shape bounds", async () => {

				const bounded = resource({ label: required(dictionary(string({ minLength: 3 }), { uniqueLang: true })) });

				expect(validateResult([{ label: "Widget" }], bounded, { template: { label: {} } }))
					.toBeUndefined();

				expect(JSON.stringify(validateResult([{ label: "W" }], bounded, { template: { label: {} } })))
					.toContain("{length}");

			});

			it("holds the text to the pattern the content states", async () => {

				const plain = resource({ label: required(dictionary(text(), { uniqueLang: true })) });

				expect(validateResult([{ label: "Widget Pro" }], plain, { template: { label: {} } }))
					.toBeUndefined();

				expect(validateResult([{ label: "Widget\nPro" }], plain, { template: { label: {} } }))
					.toBeDefined();

			});

			it("holds every stacked text to the content", async () => {

				const plain = resource({ labels: required(dictionary(text())) });

				expect(validateResult([{ labels: ["Widget", "Gadget"] }], plain, { template: { labels: {} } }))
					.toBeUndefined();

				expect(validateResult([{ labels: ["Widget", " Gadget"] }], plain, { template: { labels: {} } }))
					.toBeDefined();

			});

			it("holds the text to the values the content enumerates", async () => {

				const closed = resource({ label: required(dictionary(string("open", "closed"), { uniqueLang: true })) });

				expect(validateResult([{ label: "open" }], closed, { template: { label: {} } })).toBeUndefined();
				expect(validateResult([{ label: "ajar" }], closed, { template: { label: {} } })).toBeDefined();

			});

		});

		describe("asked for whole on a member pairing text with a string", () => {

			// the atomic placeholder folds the text into the strings of the other variant, so a value comes back
			// indistinguishable from either and is admitted where either variant admits it

			it("admits a plain string where the text stacks several strings per tag", async () => {

				const shape = resource({ label: required(union(string(), dictionary(string()))) });

				expect(validateResult([{ label: "Widget" }], shape, { template: { label: {} } })).toBeUndefined();
				expect(validateResult([{ label: ["Widget", "Gadget"] }], shape, { template: { label: {} } }))
					.toBeUndefined();

			});

			it("admits a plain string the string variant bounds and the text variant does not", async () => {

				const shape = resource({
					label: required(union(string(), dictionary(string({ maxLength: 3 }), { uniqueLang: true })))
				});

				expect(validateResult([{ label: "Widget" }], shape, { template: { label: {} } })).toBeUndefined();

			});

			it("reports a value neither variant admits", async () => {

				const shape = resource({
					label: required(union(string({ maxLength: 3 }), dictionary(string({ maxLength: 3 }), { uniqueLang: true })))
				});

				expect(validateResult([{ label: "Widget" }], shape, { template: { label: {} } })).toBeDefined();
				expect(validateResult([{ label: 42 }], shape, { template: { label: {} } })).toBeDefined();

			});

		});

	});

	describe("polymorphic members", () => {

		// a branch key is an opaque label carrying no positional meaning: a placeholder singles out the alternative it
		// fits by shape, several placeholders may single out the same one, and a value of an alternative no
		// placeholder singles out is rejected

		const Address = resource({ street: required(string()), city: required(string()) });
		const shape = resource({ id: id(), contact: optional(union(string(), Address)) });

		it("singles out an alternative by the placeholder rather than by its key", async () => {

			expect(validateResult([{ contact: { street: "Main St", city: "Springfield" } }], shape, {
				template: { contact: { "0": { street: {}, city: {} } } }
			})).toBeUndefined();

		});

		it("admits an alternative asked for under any branch key", async () => {

			expect(validateResult([{ contact: "info@example.net" }], shape, { template: { contact: { "7": {} } } }))
				.toBeUndefined();

		});

		it("admits a placeholder listing every alternative", async () => {

			expect(validateResult([{ contact: { street: "Main St", city: "Springfield" } }], shape, {
				template: { contact: { "0": {}, "1": { street: {}, city: {} } } }
			})).toBeUndefined();

		});

		it("admits several placeholders singling out the same alternative", async () => {

			const plain = resource({ id: id(), value: required(union(string(), integer())) });

			expect(validateResult([{ value: "literal" }], plain, { template: { value: { "0": {}, "1": {} } } }))
				.toBeUndefined();

		});

		// the atomic placeholder carries nothing to tell literal alternatives apart, so a value is singled out by
		// the value alone

		it("singles out a literal alternative by the value alone", async () => {

			const plain = resource({ id: id(), value: required(union(string(), integer())) });

			expect(validateResult([{ value: 42 }], plain, { template: { value: {} } })).toBeUndefined();

		});

		it("reports a value of an alternative no placeholder singles out", async () => {

			expect(validateResult([{ contact: "info@example.net" }], shape, {
				template: { contact: { "0": { street: {}, city: {} } } }
			})).toBeDefined();

		});

		it("reports a value no alternative admits", async () => {

			expect(validateResult([{ contact: 42 }], shape, { template: { contact: { "0": {} } } })).toBeDefined();

		});

		it("reports a key that is not a branch key", async () => {

			expect(validateResult([{ contact: "info@example.net" }], shape, { template: { contact: { "": {} } } }))
				.toBeDefined();

		});

		it("reports a value several alternatives admit", async () => {

			const ambiguous = resource({ id: id(), value: required(union(string(), string({ minLength: 1 }))) });

			expect(validateResult([{ value: "literal" }], ambiguous, {
				template: { value: { "0": {}, "1": {} } }
			})).toBeDefined();

		});

		describe("linked alternatives", () => {

			const Person = resource({ pattern: "/people/{id}" }, { id: id(), name: required(string()) });
			const linked = resource({ id: id(), link: optional(union(integer(), reference(Person))) });

			it("admits a link alternative stated as an identifier", async () => {

				expect(validateResult([{ link: "base:/people/1" }], linked, { template: { link: { "1": {} } } }))
					.toBeUndefined();

			});

			it("admits a link alternative expanded to the resource it points at", async () => {

				expect(validateResult([{ link: { id: "base:/people/1", name: "Alice" } }], linked, {
					template: { link: { "1": { id: {}, name: {} } } }
				})).toBeUndefined();

			});

			it("singles out the link alternative whose target admits the identifier", async () => {

				const Place = resource({ pattern: "/places/{id}" }, { id: id(), name: required(string()) });
				const targets = resource({
					id: id(),
					link: optional(union(reference(Person), reference(Place)))
				});

				expect(validateResult([{ link: "base:/people/1" }], targets, { template: { link: { "0": {} } } }))
					.toBeUndefined();

				expect(validateResult([{ link: "base:/widgets/1" }], targets, { template: { link: { "0": {} } } }))
					.toBeDefined();

			});

		});

		describe("variants a request leaves unreached", () => {

			// a resource holds the value of one variant alone, so a request reaching only some variants legitimately
			// comes back empty on a resource holding another, and the lower bound binds only where all are reached

			const Person = resource({ id: id(), name: required(string()) });
			const Organisation = resource({ id: id(), legalName: required(string()) });

			const embedded = resource({
				creator: required(union(resource({ name: required(string()) }), resource({
					legalName: required(string())
				})))
			});

			const linked = resource({ creator: required(union(reference(Person), reference(Organisation))) });

			it.each<[string, ResourceShape]>([
				["embedded", embedded],
				["linked", linked]
			])("admits an unreached %s variant coming back empty", async (_label, shape) => {

				expect(validateResult([{}], shape, { template: { creator: { "0": { name: {} } } } })).toBeUndefined();

			});

			it("reports a member left out where every variant is reached", async () => {

				expect(validateResult([{}], embedded, {
					template: { creator: { "0": { name: {} }, "1": { legalName: {} } } }
				})).toBeDefined();

			});

			it("reports a member left out where the atomic placeholder reaches every variant", async () => {

				const plain = resource({ value: required(union(string(), integer())) });

				expect(validateResult([{}], plain, { template: { value: {} } })).toBeDefined();

			});

			it("admits a localised variant left unreached coming back empty", async () => {

				const named = resource({ label: required(union(string(), dictionary(string(), { uniqueLang: true }))) });

				expect(validateResult([{}], named, { template: { label: { pt: {} } } })).toBeUndefined();
				expect(validateResult([{}], named, { template: { label: { "1": { pt: {} } } } })).toBeUndefined();

			});

		});

	});

	describe("collections", () => {

		const shape = resource({ vendors: multiple(reference(Vendor)) });

		it("holds every resource a collection brought back to the template", async () => {

			expect(validateResult([{ vendors: [{ name: "Acme" }, { name: "Globex" }] }], shape, {
				template: { vendors: { name: {} } }
			})).toBeUndefined();

		});

		it("keys a violation by the resource carrying it", async () => {

			const trace = validateResult([{
				vendors: [{ id: "base:/vendors/1", name: "Acme" }, { id: "base:/vendors/2", name: 42 }]
			}], shape, {
				template: { vendors: { id: {}, name: {} } }
			});

			expect(at(trace, "0", "vendors", "0")).toBeUndefined();
			expect(at(trace, "0", "vendors", "1", "<base:/vendors/2>")).toBeDefined();

		});

		it("admits a collection brought back empty", async () => {

			expect(validateResult([{ vendors: [] }], shape, { template: { vendors: { name: {} } } }))
				.toBeUndefined();

		});

		it("reports a collection brought back as a single resource", async () => {

			expect(validateResult([{ vendors: { name: "Acme" } }], shape, {
				template: { vendors: { name: {} } }
			})).toBeDefined();

		});

		it("leaves the constraints the template stated out of what comes back", async () => {

			expect(validateResult([{ vendors: [{ name: "Acme" }] }], shape, {
				template: { vendors: { name: {}, "#": 10 } }
			})).toBeUndefined();

		});

	});

	describe("custom checks", () => {

		it("leaves the checks a shape states out of a retrieval", async () => {

			const shape = resource({
				validators: [function rejected() { return ["rejected"]; }]
			}, { name: required(string()), code: optional(string()) });

			expect(validateResult([{ name: "Widget" }], shape, { template: { name: {} } })).toBeUndefined();

		});

		it("leaves the checks out even where the retrieval asks for every member", async () => {

			const shape = resource({
				validators: [function rejected() { return ["rejected"]; }]
			}, { name: required(string()) });

			expect(validateResult([{ name: "Widget" }], shape, { template: { name: {} } })).toBeUndefined();

		});

	});

});


function at(trace: unknown, ...path: readonly string[]): unknown {

	return path.reduce<unknown>((node, key) => {

		const keyed = isArray(node) ? node.find(entry => isObject(entry)) : node;

		return isObject(keyed) ? keyed[key] : undefined;

	}, trace);

}
