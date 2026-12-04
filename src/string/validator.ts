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
 * String value validation.
 *
 * Holds a value to what a string shape admits and reports everything wrong with it at once, keyed by the facet at
 * fault, at the strictness the caller asks for: a stored value or a retrieval placeholder.
 *
 * @module
 */

import { isString, type Optional } from "@grafctory/core";
import { isAtomic } from "@grafctory/qest/model";
import { all, array, domain, length, pass, test, type Trace, type, type Validator, values as contains }
	from "@grafctory/core/trace";
import { type Scope, scoped } from "../value/validator.js";
import { type StringShape } from "./index.js";


/**
 * Validates values against a string shape.
 *
 * Reports each value that is not a string as a `{type}` violation and each string that breaks a constraint under its
 * own facet, keying every element violation by its index, so that a caller may tell which value failed and why;
 * membership over the whole set (`hasValue`) is reported as a leading bare message.
 *
 * @param values The values to validate
 * @param shape The shape the values are matched against
 * @param opts Validation options
 * @param opts.scope The {@link Scope | strictness} the shape is enforced at, defaulting to `"state"`
 *
 * @returns A trace of the violations found, or `undefined` where every value matches `shape`
 */
export const validateString: (values: readonly unknown[], shape: StringShape, opts?: {

	scope?: Scope

}) => Optional<Trace> = scoped(state, model);

/**
 * Holds a single string to the constraints a string shape states of each value.
 *
 * Checks the length, the enumeration and the lexical pattern. Leaves out `hasValue`, which concerns a set of values
 * rather than any single one. Strings held apart from a plain value set, such as the entries of a language map, are
 * thus held to the same rules as the values of an ordinary string member of a resource.
 *
 * @param shape The shape the strings are matched against
 *
 * @returns A validator reporting each constraint a string breaks under its own facet
 */
export function validateText({

	minLength,
	maxLength,

	pattern,

	in: allowed

}: StringShape): Validator<string> {

	return all(
		length(minLength, maxLength),
		domain(allowed),
		format(pattern)
	);

}


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Every constraint: a legal element of the shape's domain.
 */
function state(shape: StringShape): Validator<readonly unknown[]> {

	return array(
		type(isString, validateText(shape)),
		contains(shape.hasValue)
	);

}

/**
 * The form alone: a retrieval placeholder asks for the value as it stands and carries none of its own.
 */
function model({}: StringShape): Validator<readonly unknown[]> {

	return array(
		type(isAtomic)
	);

}

/**
 * Matches a string against the lexical pattern a shape states, admitting every string where it states none.
 */
function format(pattern: Optional<string>): Validator<string> {

	if ( pattern === undefined ) {

		return pass;

	} else {

		const regex = new RegExp(pattern);
		const mismatched = [`{pattern} expected string matching </${pattern}/>`];

		return test(value => regex.test(value) || mismatched);

	}

}
