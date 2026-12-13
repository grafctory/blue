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

/**
 * Reference value validation.
 *
 * Holds a value to what a reference shape admits and reports everything wrong with it at once: an IRI naming a
 * resource of the target shape, held to the target's own identifier constraints at the strictness the caller asks for.
 *
 * @module
 */

import type { Optional } from "@grafctory/core";
import {
	all,
	array,
	domain,
	pass,
	test,
	type Trace,
	type,
	type Validator,
	values as contains
} from "@grafctory/core/trace";
import { isAtomic } from "@grafctory/qest/model";
import { isReference } from "@grafctory/qest/state";
import type { ResourceConstraints } from "../resource/index.js";
import { match, type Scope } from "../value/validator.js";
import { getShapeTarget } from "./accessors.js";
import type { ReferenceShape } from "./index.js";


/**
 * Validates values against a reference shape.
 *
 * Reports each value that is not an IRI naming a resource as a `{type}` violation and each IRI the target refuses
 * under its own facet, keying every element violation by its index, so that a caller may tell which link failed and
 * why; membership over the whole set (`hasValue`) is reported as a leading bare message. A reference states no
 * constraint of its own, so the ones enforced are the ones the target puts on its own identifiers. A reference stating
 * no target is held to no identifier constraint, so every absolute IRI passes as a valid link.
 *
 * @param values The values to validate
 * @param shape The shape the values are matched against
 * @param opts Validation options
 * @param opts.scope The {@link Scope | strictness} the shape is enforced at, defaulting to `"state"`. A `"model"` scope
 *     skips every target constraint and admits only the atomic placeholder, which asks for the IRI the link names
 *
 * @returns A trace of the violations found, or `undefined` where every value matches `shape`
 */
export function validateReference(values: readonly unknown[], shape: ReferenceShape, {

	scope = "state"

}: {

	scope?: Scope

} = {}): Optional<Trace> {

	switch ( scope ) {

		case "state":

			return state(getShapeTarget(shape) ?? {})(values);

		case "model":

			return array(type(isAtomic))(values);

	}


	function state({ pattern, in: allowed, hasValue: required }: ResourceConstraints) {

		return array(
			type(isReference,
				all(
					matches(pattern),
					domain(allowed)
				)
			),
			contains(required)
		);

	}

	function matches(pattern: Optional<string>): Validator<string> {

		return pattern === undefined ? pass : test<string>(value =>
			match(value, pattern) || [`{pattern} expected IRI matching pattern <${pattern}>`]
		);

	}

}
