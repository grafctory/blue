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
 * Linked data validation.
 *
 * Provides shape-based validation for the values, partial updates, retrieval templates and retrieved data crossing a
 * service boundary. The {@link schema} function describes the payloads a shape admits as a JSON Schema, and the
 * {@link validate} function returns either the value, typed as the shape describes it, or a trace of every violation
 * found. A shape states once what a service accepts, so the description and the checks stay in one place instead of
 * being restated across the interfaces and entry points that exchange data with clients.
 *
 * Shapes are stated with the per-kind modules {@link value! | value} gathers:
 *
 * ```typescript
 * import { boolean } from '@grafctory/blue/boolean';
 * import { integer } from '@grafctory/blue/number';
 * import { id, multiple, optional, required, resource } from '@grafctory/blue/resource';
 * import { date, string } from '@grafctory/blue/string';
 *
 * const Product = resource({
 *   id: id(),
 *   name: required(string({ minLength: 1, maxLength: 100 })),
 *   price: required(integer({ minInclusive: 0 })),
 *   available: optional(boolean()),
 *   tags: multiple(string()),
 *   released: optional(date())
 * });
 * ```
 *
 * **Describing a shape as JSON Schema**
 *
 * A shape also declares schema-driven consumers, such as API descriptions, language model tool interfaces and
 * structured output formats, without a hand-written schema restating it. The {@link schema} function describes the
 * payloads a resource shape admits as a JSON Schema (draft 2020-12). Its strict variant keeps to the subset of JSON
 * Schema accepted by structured output generators, which reject the keywords and formats outside it:
 *
 * ```typescript
 * import { schema } from '@grafctory/blue';
 *
 * schema(Product);                    // the payloads Product admits
 * schema(Product, { strict: true });  // the same, for strict structured output generators
 * ```
 *
 * **Collecting entry shapes and their dependencies**
 *
 * Model-wide encodings, such as vocabularies, schemas and documentation, cover every shape a set of entry shapes
 * depends on rather than only the entry shapes themselves. The {@link model} function collects the entry shapes and
 * the shapes they extend, link to or embed, each once and in a stable order, ready to be encoded as a whole:
 *
 * ```typescript
 * import { model } from '@grafctory/blue';
 * import { id, optional, resource } from '@grafctory/blue/resource';
 * import { reference } from '@grafctory/blue/reference';
 *
 * const Vendor = resource({
 *   id: id()
 * });
 *
 * const Offer = resource({
 *   id: id(),
 *   vendor: optional(reference(Vendor))
 * });
 *
 * model(Offer); // [Offer, Vendor]
 * ```
 *
 * **Matching a value against a shape**
 *
 * The same shape answers four questions. The `scope` option settles which one is asked:
 *
 * ```typescript
 * import { validate } from '@grafctory/blue';
 *
 * validate(product, { shape: Product })({                    // a resource in its own right
 *   value: product => console.log(product.name),
 *   trace: trace => console.error(trace)
 * });
 *
 * validate(changes, { shape: Product, scope: "patch" });        // a partial update, before it is merged
 * validate(request, { shape: Product, scope: "model" });        // a retrieval template, before it is issued
 * validate(response, { shape: Product, scope: { name: {} } });  // a retrieval, narrowed by what was asked for
 * ```
 *
 * Omitting `scope` validates a resource in its own right. Whatever the scope, a value that passes comes back typed as
 * what it was validated as: a resource, a patch, a template, or a resource narrowed to the members a template named.
 *
 * > [!CAUTION]
 * > A template may draw on the full query language, including aggregate transforms, nested resources and whole
 * > collections. Template validation is closed by default, and admits each of them only up to the bound an option
 * > grants. An untrusted caller should be granted no more than the service is prepared to serve. It should never be
 * > granted a bound of `Infinity`, which lifts the cap altogether and leaves the cost of a request to the client.
 *
 * @module index
 *
 * @see {@link https://json-schema.org/draft/2020-12/json-schema-core JSON Schema Core (draft 2020-12)}
 * @see {@link https://www.w3.org/TR/shacl/ SHACL - Shapes Constraint Language}
 */

import { isObject, isString, type Lazy, map, memo, opt, type Optional } from "@grafctory/core";
import { type Some, some } from "@grafctory/core/arrays";
import { createRelay, type Relay } from "@grafctory/core/relay";
import type { Trace } from "@grafctory/core/trace";
import { equals, immutable, seal } from "@grafctory/core/values";
import type { Template } from "@grafctory/qest/model";
import type { Dictionary, Reference } from "@grafctory/qest/state";
import type { JSONSchema } from "json-schema-typed";
import { enforce } from "./index.core.js";
import { getShapeTarget } from "./reference/index.js";
import type { Property, ResourceShape } from "./resource/index.js";
import { validatePatch, validateResource, validateResult, validateTemplate } from "./resource/validator.js";
import { date, email, instant, iri, time, timestamp, url } from "./string/index.js";
import { type Delta, eager, type Match, type Shape, type State } from "./value/index.js";
import { validateShape } from "./value/validator.js";


/**
 * The seal marking a value as already validated.
 *
 * Carries what it was validated against, so that validating it again on the same terms is settled by the seal rather
 * than by walking the value a second time.
 */
const Validated: unique symbol = Symbol("validated");


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * The JSON Schema converted for a shape in each mode, retained for the lifetime of the module (see {@link memo}).
 */
const schemas = memo((strict: boolean) => {

	/**
	 * The JSON Schema format each well-known lexical pattern stands for; only `strict` formats are carried by strict
	 * schemas, as strict structured output generators reject the others, while plain schemas carry every format.
	 *
	 * Built on first conversion rather than at module load, as the string module imports this one through a cycle.
	 */
	const formats = new Map<Optional<string>, {

		readonly format: string
		readonly strict?: boolean

	}>([

		[url().pattern, { format: "uri" }],
		[iri().pattern, { format: "iri-reference" }],
		[email().pattern, { format: "email", strict: true }],

		[date().pattern, { format: "date", strict: true }],
		[time().pattern, { format: "time", strict: true }],

		[instant().pattern, { format: "date-time", strict: true }],
		[timestamp().pattern, { format: "date-time", strict: true }]

	]);

	return memo((shape: ResourceShape) => immutable(value(shape)));


	function value(shape: Shape): JSONSchema.Interface {

		switch ( shape.kind ) {

			case "boolean":

				return {

					type: "boolean"

				};

			case "number":

				return {

					type: shape.integral ? "integer" : "number",

					...opt(shape.minInclusive, minimum => ({ minimum })),
					...opt(shape.maxInclusive, maximum => ({ maximum }))

				};

			case "string":

				return {

					type: "string",

					...opt(shape.in, values => ({ enum: [...values] })),
					...opt(formats.get(shape.pattern), ({ format, strict: supported }) =>
						strict && !supported ? {} : { format }
					),
					...opt(shape.pattern, pattern => ({ pattern })),

					...opt(shape.minLength, minLength => ({ minLength })),
					...opt(shape.maxLength, maxLength => ({ maxLength }))

				};

			case "reference":

				return {

					type: "string",

					...(strict ? {} : { format: "iri-reference" })

				};

			case "resource":

				const properties = Object.entries(shape.members).flatMap(([name, member]) =>
					member.kind === "property" ? [{ name, member }] : []
				);

				const required = properties
					.filter(({ member: { range: { minCount = 0 } } }) => strict || minCount > 0)
					.map(({ name }) => name);

				return {

					type: "object",

					...annotations(shape),

					properties: Object.fromEntries(properties.map(({ name, member }) => [name, property(member)])),

					...(required.length > 0 ? { required } : {}),

					additionalProperties: false

				};

			case "dictionary": // keyed by the language tags a value happens to carry, which a schema has no way to name

				throw new RangeError(`unsupported localised <${shape.kind}> range in JSON Schema`);

			case "union":

				return {

					anyOf: shape.branches.map(branch => value(eager(branch)))

				};

		}

	}

	function property({ range: { shape, minCount = 0, maxCount }, ...member }: Property): JSONSchema.Interface {

		const items = value(eager(shape));

		return {

			...(maxCount !== 1 ? { type: "array", items }
				: strict && minCount === 0 ? { anyOf: [items, { type: "null" }] }
					: items),

			...annotations(member)

		};

	}

	function annotations({ name, description }: {

		readonly name?: string | Dictionary
		readonly description?: string | Dictionary

	}): JSONSchema.Interface {

		return {

			...opt(english(name), title => ({ title })),
			...opt(english(description), description => ({ description }))

		};

	}

	function english(text: Optional<string | Dictionary>): Optional<string> {

		return opt(text, text => isString(text) ? text
			: opt(text.en, entry => isString(entry) ? entry : entry.join("\n\n"))
		);

	}

});


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * The terms a value was validated against.
 *
 * Carries the shape and the options the verdict was reached under, so that a later validation is settled by the seal
 * exactly where it asks for no more than the first one already granted.
 */
type Sealed = {

	readonly scope: "state" | "patch" | "model" | Template
	readonly shape: ResourceShape

	readonly entry?: Reference

	readonly stats?: boolean
	readonly depth?: number
	readonly limit?: number

}


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Converts a resource shape into a JSON Schema.
 *
 * A resource is described as an object with one property per member. Like the shape, the object is closed and admits
 * no other property. Members requiring at least one value are required, and a member admitting more than one value is
 * described as an array of its range. Identifier and class members are left out, as they name the resource rather than
 * describe it, so a payload stating them is rejected. A {@link reference!reference | reference} is described as the
 * IRI it carries, and an embedded resource as a nested object. A {@link union!union | union} is described as the
 * alternatives it admits, so the schema accepts a value conforming to any one of its branches.
 *
 * Value constraints are carried through: the bounds of a number and whether it is an integer, and the values, length
 * bounds and lexical pattern of a string. A string in a well-known lexical form also carries the matching `format`, a
 * hint for the consumers that recognise it about the kind of value expected and how to present or check it:
 *
 * - {@link string!url | url} as `uri`, {@link string!iri | iri} as `iri-reference`
 * - {@link string!email | email} as `email`
 * - {@link string!date | date} as `date`, {@link string!time | time} as `time`
 * - {@link string!instant | instant} and {@link string!timestamp | timestamp} as `date-time`
 *
 * Values are still held to the pattern alone: a validator asserting formats may reject values the shape admits, such
 * as a time with no zone offset, so formats are best read as annotations rather than as constraints.
 *
 * The name and description of a resource and of each member are carried as `title` and `description`. A member
 * admitting more than one value annotates the array rather than its items. Localised names and descriptions are
 * carried in English, and are left out if they are stated in no English, as a schema has room for one language only.
 *
 * A strict schema keeps to the subset of JSON Schema accepted by strict structured output generators. Every member is
 * required. An optional single-valued member also admits `null` for an absent value, and an absent multi-valued member
 * is stated as an empty array. A payload generated under a strict schema therefore conforms to the shape only once its
 * `null` members are dropped. No string carries the `uri` or `iri-reference` format: IRI strings are held to their
 * pattern, and references only to being strings, as strict generators reject both formats.
 *
 * The returned schema is deeply immutable. Conversions are cached, so converting the same shape again with the same
 * options returns the same schema at no cost, whether the shape is passed as is or deferred. Cached schemas are kept
 * for the lifetime of the module, so shapes are best declared once rather than built anew on each conversion.
 *
 * @param shape The resource shape to convert, possibly deferred
 * @param options The conversion options
 *
 * @returns The JSON Schema describing the values `shape` admits
 *
 * @throws {@link @grafctory/core!TraceError | TraceError} Where `shape` is malformed, as where it embeds itself with no
 *     link to break the cycle and so admits no finite payload a schema could describe
 * @throws {@link !RangeError RangeError} If `shape` admits a {@link dictionary!dictionary | localised} value range at
 *     any depth, as a JSON Schema has no way to name the language tags keying each localised value it describes
 *
 * @see [JSON Schema § 7.3 Defined Formats][formats]
 *
 * [formats]: https://json-schema.org/draft/2020-12/json-schema-validation#section-7.3
 */
export function schema(shape: Lazy<ResourceShape>, {

	strict = false

}: {

	/**
	 * Whether to produce a strict schema for structured output generators.
	 *
	 * @defaultValue false
	 */
	readonly strict?: boolean

} = {}): JSONSchema.Interface {

	return schemas(strict)(eager(shape));

}

/**
 * Collects entry shapes and their dependencies.
 *
 * A shape depends on the shapes it extends and on the shapes its properties link to or embed, directly or through
 * other shapes. Dependencies include the targets of {@link resource!PropertyConstraints.foreign | foreign} properties
 * and the resource alternatives of {@link union!union | unions}, so the listing covers the whole connected model.
 *
 * Each shape is listed once, even where shapes link to each other in a cycle. The entry shapes come first, in the
 * order given, followed by their dependencies, nearest first. Shapes at the same distance follow the order of the
 * shapes reaching them, each contributing its parents before its property targets, in declaration order.
 *
 * Shapes are compared by reference, so a merged shape is listed alongside the shapes it merges. A property embedding
 * different shapes along different inheritance paths, or re-pointed at a narrower embedded shape, ranges over a new
 * shape stating the class of the narrowest, and the listing may then hold two shapes of that class. A shape embedded
 * alike along every path is listed once, provided the shared definition is passed as its factory, as in
 * `optional(Image)`, rather than built by separate calls to it, which return distinct shapes.
 *
 * @param shapes The entry shape or shapes, possibly deferred
 *
 * @returns The entry shapes followed by their dependencies; empty if `shapes` is empty
 *
 * @see {@link https://www.w3.org/TR/shacl/#shapes-graph SHACL § 3.1 Shapes Graph}
 */
export function model(shapes: Some<Lazy<ResourceShape>>): readonly ResourceShape[] {

	return reachable(some(shapes).map(eager), []);


	function reachable(pending: readonly ResourceShape[], visited: readonly ResourceShape[]): readonly ResourceShape[] {

		const [head, ...tail] = pending;

		return head === undefined ? visited
			: visited.includes(head) ? reachable(tail, visited)
				: reachable([...tail, ...neighbours(head)], [...visited, head]);

	}

	function neighbours({ parents, members }: ResourceShape): readonly ResourceShape[] {

		return [
			...parents.map(eager),
			...Object.values(members).flatMap(member => member.kind === "property" ? targets(member.range.shape) : [])
		];

	}

	function targets(shape: Lazy<Shape>): readonly ResourceShape[] {

		const resolved = eager(shape);

		return resolved.kind === "union"
			? resolved.branches.flatMap(targets)
			: opt(getShapeTarget(resolved), target => [target], []);

	}

}


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Validates a resource against a shape.
 *
 * Reports what a resource states wrongly, so that a caller may refuse it before it reaches the store holding it, and
 * hands back the resource itself where it passes, typed as the shape describes it. Every member the shape declares is
 * held to it, and a member the shape doesn't require may be left out. A member the shape doesn't declare is rejected,
 * as the shape is closed and a resource may carry only the members it describes.
 *
 * > [!CAUTION]
 * > A captive member is expanded to whatever depth it reaches. Where a caller must be held to bare links, state
 * > `depth` as `0` to refuse every expansion, or as the nesting it may ask for.
 *
 * > [!TIP]
 * > Revalidating a value costs nothing where the second call asks for no more than the first: the earlier verdict is
 * > read off the value itself, so a caller may validate defensively wherever it is unsure.
 *
 * @typeParam S The shape the resource is matched against
 *
 * @param value The value to validate as a resource
 * @param opts Validation options
 * @param opts.shape The shape the resource is matched against, possibly deferred to break definition cycles
 * @param opts.scope Omitted, or `"state"`, to validate `value` as a resource in its own right
 * @param opts.entry The identifier the resource is expected to be named by, where it states one at all
 * @param opts.depth The nesting a captive member may be expanded to, counting each resource it descends into; `0`
 *     refuses every expansion while still admitting the identifier naming the resource
 *
 * @returns A {@link Relay} carrying the resource where it passes and a trace of the violations where it doesn't
 *
 * @throws {@link @grafctory/core!TraceError | TraceError} Where `shape` is malformed
 */
export function validate<S extends Lazy<ResourceShape>>(value: unknown, opts: {

	readonly shape: S
	readonly scope?: "state"

	readonly entry?: Reference
	readonly depth?: number

}): Relay<{

	/**
	 * The resource as it stands, typed as the shape describes it; relayed where it passes.
	 */
	readonly value: State<S>

	/**
	 * The violations the resource states, keyed by the member at fault; relayed where it doesn't pass.
	 */
	readonly trace: Optional<Trace>

}>;

/**
 * Validates a partial resource update against a shape.
 *
 * Reports what a {@link @grafctory/qest!Patch | patch} states wrongly, so that a caller may refuse it before reading
 * and merging the resource it changes, and hands back the patch itself where it passes, typed as {@link Delta} resolves
 * it. A patch replaces each member it states whole, so only those members are held to the shape. A member it leaves out
 * is kept as stored and isn't checked. A member it sets to `null` is deleted, which a required member, the identifier
 * and the class refuse. A member the shape doesn't declare is rejected, as for a full resource.
 *
 * > [!IMPORTANT]
 * > The custom {@link ResourceShape.validators | checks} a shape states never run against a patch, as they read the
 * > whole resource. Where a shape states any, the merged resource must still be validated in its own right.
 *
 * > [!CAUTION]
 * > A captive member is expanded to whatever depth it reaches, as in {@link validate | a full resource}.
 *
 * > [!TIP]
 * > Revalidating a value against the same shape costs nothing, as {@link validate | validating a resource} explains.
 *
 * @typeParam S The shape the patch is matched against
 *
 * @param value The value to validate as a partial update
 * @param opts Validation options
 * @param opts.shape The shape the patch is matched against, possibly deferred to break definition cycles
 * @param opts.scope Must be `"patch"` to validate `value` as a partial update rather than as a resource
 * @param opts.entry The identifier the patched resource is expected to be named by, where the patch states one at all
 * @param opts.depth The nesting a captive member may be expanded to, counting each resource it descends into; `0`
 *     refuses every expansion while still admitting the identifier naming the resource
 *
 * @returns A {@link Relay} carrying the patch where it passes and a trace of the violations where it doesn't
 *
 * @throws {@link @grafctory/core!TraceError | TraceError} Where `shape` is malformed
 */
export function validate<S extends Lazy<ResourceShape>>(value: unknown, opts: {

	readonly shape: S
	readonly scope: "patch"

	readonly entry?: Reference
	readonly depth?: number

}): Relay<{

	/**
	 * The patch as it stands, typed as the shape describes its updates; relayed where it passes.
	 */
	readonly value: Delta<S>

	/**
	 * The violations the patch states, keyed by the member at fault; relayed where it doesn't pass.
	 */
	readonly trace: Optional<Trace>

}>;

/**
 * Validates a retrieval template against a shape.
 *
 * Reports each slot of a template that asks for something the shape cannot give, so that a caller may refuse a request
 * before issuing it. Where the template passes, it is handed back as it stands, held to what the service guarantees. A
 * template describes what to retrieve rather than what is held, so the value-domain constraints are left alone. A slot
 * the template leaves out is simply not asked for, and nothing is checked for it.
 *
 * > [!CAUTION]
 * > A template may draw on the full query language, including aggregate transforms, nested resources and whole
 * > collections. The scope is closed by default. A template stating no bounds may ask only for the values a resource
 * > holds singly, and for each link only as the identifier naming its target. Each option opens one part of the query
 * > language up to the bound it states. A bound of `Infinity` lifts the cap altogether. It belongs only to a caller
 * > the service trusts with whatever it may ask for, as it leaves the cost of a request entirely to the client.
 *
 * > [!TIP]
 * > A member reaching a standalone resource may be asked for as the identifier naming it or as a template standing for
 * > the resource behind it; an embedded one, having no identifier of its own, only as a template. A `depth` of `0` thus
 * > admits a link as the identifier naming its target, but not the resource behind it. It refuses an embedded resource
 * > altogether, as only a nested template may ask for one, and a depth of `0` admits no nested template.
 *
 * > [!TIP]
 * > The `depth` counts the resources a template descends into, whether linked or embedded. A nested template descends
 * > into one, and each step of the path a column or a constraint follows descends into one more. A collection may thus
 * > be paged, ordered and filtered at depth `0`, as long as its constraints test the values it holds as they stand.
 *
 * > [!TIP]
 * > Revalidating a value costs nothing where the second call asks for no more than the first. The earlier verdict is
 * > read off the value itself, as {@link validate | validating a resource} explains.
 *
 * @typeParam T The template the shape admits
 *
 * @param value The value to validate as a retrieval template
 * @param opts Validation options
 * @param opts.shape The shape the template is matched against, possibly deferred to break definition cycles
 * @param opts.scope Must be `"model"` to validate `value` as a template rather than as a resource
 * @param opts.stats Whether to admit the transforms combining several values into one, such as `count` or `sum`;
 *     omitted, it refuses them, while a transform applied to each value on its own is always admitted
 * @param opts.depth The nesting a template may descend to, counting each resource it enters through a nested template
 *     or a path step, linked or embedded alike. A depth of `0`, like an omitted one, admits a link only as the
 *     identifier naming its target, while `Infinity` admits any nesting and any path length
 * @param opts.limit The largest page a template may ask for; a collection asking for none is held to it, and one asking
 *     for more, or for the whole set, is refused. `0`, like omitting it, refuses every collection, while `Infinity`
 *     admits any page and leaves the paging of each collection to the caller, who may then ask for the whole set
 *
 * @returns A {@link Relay} carrying the template where it passes and a trace of the violations where it doesn't
 *
 * @throws {@link @grafctory/core!TraceError | TraceError} Where `shape` is malformed
 */
export function validate<T extends Template>(value: unknown, opts: {

	readonly shape: Lazy<ResourceShape>
	readonly scope: "model"

	readonly stats?: boolean
	readonly depth?: number
	readonly limit?: number

}): Relay<{

	/**
	 * The template, held to what the service guarantees; relayed where it passes.
	 */
	readonly value: T

	/**
	 * The violations the template states, keyed by the slot at fault; relayed where it doesn't pass.
	 */
	readonly trace: Optional<Trace>

}>;

/**
 * Validates a retrieved resource against a shape, narrowed by the template that requested it.
 *
 * Reports what a retrieval brought back wrongly, so that a caller may refuse a malformed response before reading it,
 * and hands back the resource typed as the template asked for it. Only the members the template names are held to the
 * shape, so a partial retrieval passes on its own terms. A member the template didn't ask for is rejected, as the
 * caller has nowhere to put it. It suits a service where the shape fixes what may be asked for and templates vary.
 *
 * > [!IMPORTANT]
 * > The custom {@link ResourceShape.validators | checks} a shape states never run against a retrieved resource, even
 * > one the template asked for whole: they run only where a whole resource is validated in its own right.
 *
 * > [!NOTE]
 * > The template states which values are wanted and no longer what they are, so every type comes from the shape: the
 * > resource comes back as {@link Match} resolves it, keyed down to the members the template named. A polymorphic
 * > member, a projection column and a localised member come back as wide as the shape describes them.
 *
 * > [!TIP]
 * > Revalidating on the same shape and template costs nothing, as {@link validate | validating a resource} explains.
 *
 * @typeParam S The shape the resource is matched against
 * @typeParam M The template the resource was requested by
 *
 * @param value The value to validate as a retrieved resource
 * @param opts Validation options
 * @param opts.shape The shape the resource is matched against, possibly deferred to break definition cycles
 * @param opts.scope The template that requested it, narrowing both what is checked and what comes back
 * @param opts.entry The identifier the resource is expected to be named by, where it states one at all
 *
 * @returns A {@link Relay} carrying the resource where it passes and a trace of the violations where it doesn't
 *
 * @throws {@link @grafctory/core!TraceError | TraceError} Where `shape` is malformed
 */
export function validate<S extends Lazy<ResourceShape>, M extends Template>(value: unknown, opts: {

	readonly shape: S
	readonly scope: M

	readonly entry?: Reference

}): Relay<{

	/**
	 * The resource as it stands, typed as the template asked for it; relayed where it passes.
	 */
	readonly value: Match<S, M>

	/**
	 * The violations the retrieval brought back, keyed by the member at fault; relayed where it doesn't pass.
	 */
	readonly trace: Optional<Trace>

}>;

/**
 * Validates a value against a shape.
 */
export function validate(value: unknown, {

	shape,
	scope = "state",

	entry,

	stats = false,
	depth,
	limit = 0

}: {

	readonly shape: Lazy<Shape>
	readonly scope?: "state" | "patch" | "model" | Template

	readonly entry?: Reference

	readonly stats?: boolean
	readonly depth?: number
	readonly limit?: number

}): Relay<{

	readonly value: unknown
	readonly trace: Optional<Trace>

}> {

	return map(eager(shape), shape => {

		if ( shape.kind !== "resource" ) {

			// a value outside a resource carries nothing to seal, so it is matched as it stands

			const trace = validateShape([value], shape, { scope: scope === "model" ? "model" : "state" });

			return trace !== undefined ? createRelay({ trace }) : createRelay({ value });

		} else if ( scope === "model" ) {

			const nesting = depth ?? 0; // resource validation reads an omitted depth as unbounded instead

			return verify(
				sealed => sealed.scope === "model"
					&& (stats || !sealed.stats)
					&& (sealed.depth ?? Infinity) <= nesting
					&& (sealed.limit ?? Infinity) <= limit,

				() => validateTemplate([value], shape, { stats, depth: nesting, limit }),

				{

					scope: "model",
					shape,

					stats,
					depth: nesting,
					limit

				},

				() => enforce(value, shape, { limit })
			);

		} else if ( isObject(scope) ) {

			return verify(
				sealed => equals(sealed.scope, scope)
					&& (entry === undefined || sealed.entry === entry),

				() => validateResult([value], { shape, model: scope, entry }),

				{

					scope,
					shape,

					entry

				}
			);

		} else {

			return verify(
				sealed => sealed.scope === scope
					&& (entry === undefined || sealed.entry === entry)
					&& (depth === undefined || sealed.depth !== undefined && sealed.depth <= depth),

				() => scope === "patch"
					? validatePatch([value], shape, { entry, depth })
					: validateResource([value], shape, { entry, depth }),

				{

					scope,
					shape,

					entry,
					depth

				}
			);

		}

	});


	/**
	 * Settles a resource validation against the seal the value may already carry.
	 *
	 * @param match Tells whether a seal already granted what this validation asks for; the shape the seal was reached
	 *     under is matched beforehand
	 * @param check Runs the validation where the seal settles nothing
	 * @param terms The terms to seal on a value that passes
	 * @param content Yields the value to seal, defaulting to the one validated
	 *
	 * @returns A {@link Relay} carrying the value where it passes and a trace of the violations where it doesn't
	 */
	function verify(
		match: (sealed: Sealed) => boolean,
		check: () => Optional<Trace>,
		terms: Sealed,
		content: () => unknown = () => value
	): Relay<{

		readonly value: unknown
		readonly trace: Optional<Trace>

	}> {

		const sealed = seal<Sealed>(value, Validated);

		const settled = sealed !== undefined && sealed.shape === terms.shape && match(sealed);

		const trace = settled ? undefined : opt(check(), unkeyed);

		return trace !== undefined ? createRelay({ trace })
			: settled ? createRelay({ value })
				: createRelay({ value: seal(content(), Validated, terms) });

	}

	/**
	 * Keys the violations of the single value validated by the member or slot at fault rather than by the value.
	 */
	function unkeyed(trace: Trace): Trace {

		return trace.flatMap(entry => isString(entry) ? [entry] : Object.values(entry).flat());

	}

}
