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

import type { Optional } from "@grafctory/core";
import type { Relay } from "@grafctory/core/relay";
import type { Trace } from "@grafctory/core/trace";
import type { Template } from "@grafctory/qest/model";
import { describe, expectTypeOf, it } from "vitest";
import { validate } from "./index.js";
import { id, optional, required, resource } from "./resource/index.js";
import { string } from "./string/index.js";
import type { Delta, Match, State } from "./value/index.js";


describe("validate", () => {

	const Product = resource({ id: id(), name: required(string()), label: optional(string()) });

	type Handed<T> = Relay<{ readonly value: T, readonly trace: Optional<Trace> }>

	describe("scopes", () => {

		it("should hand back a full state by default", async () => {
			expectTypeOf(validate({}, { shape: Product })).toEqualTypeOf<Handed<State<typeof Product>>>();
			expectTypeOf(validate({}, { shape: Product, scope: "state" })).toEqualTypeOf<Handed<State<typeof Product>>>();
		});

		it("should hand back a delta for a patch", async () => {
			expectTypeOf(validate({}, { shape: Product, scope: "patch" })).toEqualTypeOf<Handed<Delta<typeof Product>>>();
		});

		it("should hand back a template for a retrieval template", async () => {
			expectTypeOf(validate({}, { shape: Product, scope: "model" })).toEqualTypeOf<Handed<Template>>();
		});

		it("should hand back a match for a retrieval", async () => {
			expectTypeOf(validate({}, { shape: Product, scope: { name: {} } }))
				.toEqualTypeOf<Handed<Match<typeof Product, { name: {} }>>>();
		});

		it("should reject a scope naming no regime", async () => {
			// @ts-expect-error - no such scope
			validate({}, { shape: Product, scope: "draft" });
		});

	});

	describe("options", () => {

		it("should admit an entry and a depth for a patch", async () => {
			validate({}, { shape: Product, scope: "patch", entry: "base:/products/1", depth: 0 });
		});

		it("should reject paging and transforms outside a template", async () => {
			// @ts-expect-error - stats belongs to templates
			validate({}, { shape: Product, scope: "patch", stats: true });
			// @ts-expect-error - limit belongs to templates
			validate({}, { shape: Product, limit: 10 });
			// @ts-expect-error - limit belongs to templates
			validate({}, { shape: Product, scope: { name: {} }, limit: 10 });
		});

		it("should reject an entry for a template", async () => {
			// @ts-expect-error - a template names no resource
			validate({}, { shape: Product, scope: "model", entry: "base:/products/1" });
		});

		it("should reject a depth for a retrieval", async () => {
			// @ts-expect-error - a retrieval is narrowed by its template, not by a depth
			validate({}, { shape: Product, scope: { name: {} }, depth: 1 });
		});

	});

	describe("shapes", () => {

		it("should reject shapes other than resources whatever the scope", async () => {
			// @ts-expect-error - only a resource is validated as a state
			validate("x", { shape: string() });
			// @ts-expect-error - only a resource takes a patch
			validate("x", { shape: string(), scope: "patch" });
			// @ts-expect-error - only a resource is retrieved by a template
			validate("x", { shape: string(), scope: { name: {} } });
		});

	});

});
