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
 * Resource state and template validation.
 *
 * Holds a value to what a shape admits and reports everything wrong with it at once, keyed by the member at fault. A
 * resource is checked in its own right, as a partial update to a stored one, or as it came back narrowed by the
 * template that asked for it. A template is checked too, so that a request is refused before it is issued.
 *
 * @module
 */

import {
	type Identifier,
	isArray,
	isIdentifier,
	isNumber,
	isObject,
	isString,
	opt as fold,
	type Optional
} from "@grafctory/core";
import { isTag, isTagRange } from "@grafctory/core/language";
import { all, array, fail, object, type Trace } from "@grafctory/core/trace";
import { isReference, isVacuous, type Reference, type Resource } from "@grafctory/qest/state";
import {
	decodeProbe,
	isAggregate,
	isAtomic,
	isBinding,
	isBranch,
	isSelector,
	isTemplate,
	type Probe,
	type Template
} from "@grafctory/qest/model";
import type { DictionaryShape } from "../dictionary/index.js";
import { eager, effective, type Range, type Shape } from "../value/index.js";
import { match, type Scope, validateShape } from "../value/validator.js";
import { getShapeTarget, type ReferenceShape } from "../reference/index.js";
import { validateText } from "../string/validator.js";
import type { Property, ResourceShape } from "./index.js";
import { getModelBranches, getShapeBranches } from "../union/index.js";
import { checkBound, checkOption, isTemplateModel } from "../union/validator.js";


/**
 * Validates values against a resource shape.
 *
 * Reports a value that is not a resource as a `{kind}` violation and each member that breaks a constraint under its
 * own facet, keyed by the member it is stated under, so that a caller may tell which member failed and why. A resource
 * shape is closed: a value carrying a member the shape doesn't declare is rejected.
 *
 * The custom {@link ResourceShape.validators | checks} a shape states run at `"state"` scope alone, each reporting
 * under the name of the check: a template matched by form carries no values for them to read.
 *
 * A captive member is stated either as the link naming its target or as the resource itself, held in turn to the
 * target shape, so that a resource and the ones it holds captive travel as a single value; `depth` caps how far the
 * expansion reaches. A foreign member is written by the resources it points at, so a value stating one is rejected.
 *
 * A member ranging over a {@link dictionary!DictionaryShape | dictionary} states the language map whole, whatever
 * bounds it carries: a map wrapped in an array is rejected, as is one stated beside values of other alternatives, and
 * the bounds are held against those other values alone.
 *
 * A member ranging over resources treats a record carrying no content at any depth, such as `{}` or `{ detail: {} }`,
 * as a value left unstated. Such a record doesn't count toward the member's bounds, so a required member stated only
 * that way is reported as missing. A member ranging over plain values rejects the same record as a value of the wrong
 * kind.
 *
 * @param values The values to validate
 * @param shape The shape the values are matched against
 * @param opts Validation options
 * @param opts.scope The {@link Scope | strictness} the shape is enforced at, defaulting to `"state"`
 * @param opts.entry The identifier the resources are expected to be named by, where they state one at all
 * @param opts.depth The nesting a captive member may be expanded to, counting each resource it descends into; `0`
 *     refuses every expansion while still admitting the identifier naming the resource
 *
 * @returns A trace of the violations found, or `undefined` where every value matches `shape`
 */
export function validateResource(values: readonly unknown[], shape: ResourceShape, {

	scope = "state",

	entry,
	depth

}: {

	readonly scope?: Scope
	readonly entry?: Reference
	readonly depth?: number

} = {}): Optional<Trace> {

	return members(values, shape, { scope, entry, depth, partial: false });

}

/**
 * Validates partial resource updates against a shape.
 *
 * Holds a {@link @grafctory/qest!Patch | patch} to the shape on its own terms, so that a caller may refuse it before
 * reading and merging the resource it changes. A patch replaces each member it states whole, so a member valid on its
 * own stays valid in the merged resource, and only the members it states are checked:
 *
 * - a member the patch states is held to everything the shape declares for it, its lower bound included
 * - a member the patch leaves out, or states as `undefined`, is kept as stored and isn't checked
 * - a member set to `null` or to an empty array is deleted, and so is a member reaching resources set to a
 *   {@link @grafctory/qest!isVacuous | vacuous} record; a member holding plain values rejects a record as the wrong kind
 * - a required member can't be deleted, and is reported as missing where a patch deletes it
 * - the identifier and the class are held to the shape as in a full state, and can't be deleted
 *
 * The shape is closed, as for a full state: a member the shape doesn't declare is rejected, and so is a foreign one. A
 * captive member is replaced by the resource it states, held to the target shape as a full state.
 *
 * > [!IMPORTANT]
 * > The custom {@link ResourceShape.validators | checks} a shape states never run against a patch, as they read the
 * > whole resource: where a shape states any, the merged resource must still be validated in its own right.
 *
 * @param values The patches to validate
 * @param shape The shape the patches are matched against
 * @param opts Validation options
 * @param opts.entry The identifier the patched resources are expected to be named by, where they state one at all
 * @param opts.depth The nesting a captive member may be expanded to, counting each resource it descends into; `0`
 *     refuses every expansion while still admitting the identifier naming the resource
 *
 * @returns A trace of the violations found, or `undefined` where every patch matches `shape`
 */
export function validatePatch(values: readonly unknown[], shape: ResourceShape, {

	entry,
	depth

}: {

	readonly entry?: Reference
	readonly depth?: number

} = {}): Optional<Trace> {

	return members(values, shape, { scope: "state", entry, depth, partial: true });

}

/**
 * Validates retrieval templates against a shape.
 *
 * Reports each slot of a template that asks for something the shape cannot give, keyed by the member it asks under, so
 * that a caller may tell which part of a request will not be served before it is issued. A template describes what to
 * retrieve rather than what is held, so the value-domain constraints are left alone: a placeholder carries no value of
 * its own, and is held to asking for something the shape can give rather than to being a legal value of it.
 *
 * **What a slot may ask for**
 *
 * Every slot is one object, and the keys it carries say what it asks for: the atomic placeholder `{}` asks for the
 * value as it stands, a nested template for the resource behind a link, a map of language ranges for localised text tag
 * by tag, and a branch map for a polymorphic member one alternative at a time. A link stating no target describes no
 * resource behind it, so it takes the atomic placeholder alone. A member that is not wanted is left out of the
 * template: a slot stated as `undefined` is refused, as is any other slot that isn't an object. Cardinality is not
 * stated by the notation, so a member admitting several values is asked for exactly as one admitting a single value is,
 * except that its slot may carry the constraints filtering, ordering and paging the collection alongside the keys
 * retrieving it. A member admitting one value has no collection to narrow and a localised member is filtered by its own
 * tag ranges: both refuse a constraint, as does a branch of a polymorphic member, which stands for one value alone, the
 * constraints narrowing a collection riding on the slot hosting the alternatives. A refused constraint is reported
 * under the key stating it and leaves what the slot asks for held to the shape all the same, so one pass reports both.
 *
 * Within a branch map, a template may ask for members declared by different resource branches. A member several of
 * them declare may take a different shape in each, and what is asked for it need fit only one of them. A localised
 * branch standing among others takes a map of tag ranges under a branch map. If no other branch reaches a resource,
 * the map may also be stated directly on the member. A tag range may also be a member name, so an object whose keys
 * each name a member of a resource branch is read as a template, and any other object as a map of tag ranges.
 *
 * **What a constraint may test against**
 *
 * A membership filter tests the options it lists by equality, so an option is held to the type of the member alone and
 * need not be a legal value of it. A localised member is filtered through the text it carries: either plainly, as the
 * string or strings any tag may match, or as a map grouping the options by the tag they are to match under, a tag
 * carrying as many as the filter lists whatever arity the member admits. The two forms are never mixed within one set,
 * and a map keyed by anything but a language tag is reported under the key at fault.
 *
 * **What a projection may ask for**
 *
 * A collection may be asked for as a table rather than as resources, each column bound to a path through the shape and
 * to the transforms reducing it. A binding naming a path the shape cannot resolve is reported, as is one repeating an
 * identifier another column already binds. A binding whose path takes no step reaches the item the collection holds as
 * it stands, so a link is asked for as the identifier naming its target or expanded through a nested template, while an
 * embedded resource, naming no identifier to come back as, is refused. Where a projection groups the collection, every
 * ordering and focus key must name a grouping key or reduce to an aggregate, as nothing else ranks a group. A grouping
 * key holds one value per group, so it may rank the groups even if the member it reaches is multi-valued.
 *
 * A column holds one value per row, so it supplies no collection to narrow and refuses a constraint of its own; a
 * collection reached below it, through a nested template, carries its constraints as any other collection does.
 *
 * **What a template may reach**
 *
 * The scope is closed by default. A template stating no bounds may ask only for the values a resource holds singly, and
 * for each link only as the identifier naming its target. Each option opens one part of the query language up to the
 * bound it states, and a bound of `Infinity` lifts that part of the scope altogether.
 *
 * The depth counts the resources a template descends into, whether linked or embedded. A nested template descends into
 * one, and each step of the path a column or a constraint follows descends into one more. At depth `0` a template may
 * still page, order and filter a collection, as long as its constraints test the values the collection holds.
 *
 * @param values The templates to validate
 * @param shape The shape the templates are matched against
 * @param opts Validation options
 * @param opts.stats Whether to admit the transforms combining several values into one, such as `count` or `sum`;
 *     omitted, it refuses them, while a transform applied to each value on its own is always admitted
 * @param opts.depth The nesting a template may descend to, counting each resource it enters through a nested template
 *     or a path step, linked or embedded alike. A depth of `0`, like an omitted one, admits a link only as the
 *     identifier naming its target, while `Infinity` admits any nesting and any path length
 * @param opts.limit The largest page a template may ask for. A larger page is refused, and so is a page of `0`, which
 *     asks for the whole set. A limit of `0`, like an omitted one, refuses every collection, while `Infinity` admits
 *     any page. A collection asking for no page passes, as paging it by default is left to the caller of this check
 *
 * @returns A trace of the violations found, or `undefined` where every template asks for what the shape can give
 *
 * @throws {@link @grafctory/core!TraceError | TraceError} Where `shape` reaches itself through a cycle no link
 *     breaks, or where a union it reaches declares a shared member name inconsistently across its branches
 */
export function validateTemplate(values: readonly unknown[], shape: ResourceShape, {

	stats = false,
	depth = 0,
	limit = 0

}: {

	readonly stats?: boolean
	readonly depth?: number
	readonly limit?: number

} = {}): Optional<Trace> {

	return resources(values, shape, value => template(value, shape, depth));


	/**
	 * Validates a template against the shape of the resources it asks for.
	 */
	function template(value: unknown, shape: ResourceShape, depth: number): Optional<Trace> {

		return !isObject(value) ? ["expected <template> value"]
			: depth < 0 ? ["exceeded maximum nesting depth"]
				: all(...Object.entries(value).map(([name, asked]) => () => fold(
					!isIdentifier(name) ? ["expected property identifier"]
						: !Object.hasOwn(shape.members, name) ? ["unknown property path"]
							: shape.members[name].kind === "property"
								? slot(asked, shape.members[name], depth)
								: isAtomic(asked) ? undefined
									: ["expected <Atomic> placeholder"], // the id/type members

					trace => [{ [name]: trace }]
				)))(undefined);

	}

	/**
	 * Validates what a slot asks for, retrieval keys and collection constraints together.
	 *
	 * A slot is one object partitioning its keys by what they are: a constraint narrows the collection the slot
	 * reaches, and every other key retrieves part of its values. Cardinality is not stated by the notation, so what
	 * refuses a constraint is the shape: a member admitting one value has no collection to narrow, and a localised
	 * member is filtered by its own tag ranges.
	 *
	 * The two partitions are faulted independently, so a slot refusing a constraint is still held to what it asks
	 * for and one pass reports both.
	 */
	function slot(value: unknown, member: Property, depth: number): Optional<Trace> {

		if ( !isObject(value) ) { return ["expected <placeholder> value"]; }

		const branches = getShapeBranches(member.range.shape);
		const [branch] = branches;

		const localised = branches.length === 1 && branch.kind === "dictionary";
		const single = member.range.maxCount === 1 || localised;

		return single

			? unconstrained(value, localised
					? "unexpected constraint on localised member"
					: "unexpected constraint on single-valued member",
				contents => model(contents, member.range, depth)
			)

			: limit === 0 ? ["unsupported collections"]
				: collection(value);


		/**
		 * Validates what a collection asks for, its constraints narrowing the values its other keys retrieve.
		 */
		function collection(value: Record<string, unknown>): Optional<Trace> {

			const entries = Object.entries(value);

			const constraints = entries.filter(([key]) => isSelector(key));
			const contents = Object.fromEntries(entries.filter(([key]) => !isSelector(key)));

			const keys = grouping(contents);

			// element keys and constraint operators are disjoint, so the two traces merge into one

			return all(
				() => item(contents, member, depth),
				() => filters(constraints, member, depth, keys),
				() => grouped(keys, constraints)
			)(undefined);

		}

	}

	/**
	 * Validates what a placeholder asks for, the constraints it may not state set apart from it.
	 *
	 * A placeholder standing for one value supplies no collection to narrow, so every constraint key it carries is
	 * refused, keyed by the offending key. The two partitions are faulted independently, so what the placeholder
	 * asks for is validated all the same and one pass reports both.
	 *
	 * @param value The placeholder to partition
	 * @param refused The violation reported for each constraint the placeholder may not state
	 * @param retrieval Validates what the placeholder asks for, once its constraints are set apart
	 */
	function unconstrained(
		value: unknown,
		refused: string,
		retrieval: (contents: unknown) => Optional<Trace>
	): Optional<Trace> {

		const constraints = isObject(value) ? Object.keys(value).filter(key => isSelector(key)) : [];

		return all(
			() => retrieval(retrieving(value)),

			...constraints.map(selector => () => [{ [selector]: [refused] }])
		)(undefined);

	}

	/**
	 * Validates a placeholder standing for the value a branch admits.
	 */
	function placeholder(value: unknown, branch: Shape, depth: number): Optional<Trace> {

		switch ( branch.kind ) {

			case "reference": // a link comes back as the identifier naming its target, or as the resource itself

				const target = getShapeTarget(branch);

				return isAtomic(value) ? validateShape([value], branch, { scope: "model" })
					: target === undefined ? ["expected <Atomic> placeholder"] // no resource to come back as
						: template(value, target, depth-1);

			case "resource": // an embedded resource states no identifier to come back as

				return isAtomic(value)
					? ["expected <template> placeholder"]
					: template(value, branch, depth-1);

			default:

				return validateShape([value], branch, { scope: "model" });

		}

	}

	/**
	 * Validates what a single-valued slot asks for.
	 *
	 * A localised branch is asked for either as the tags wanted or as the text content negotiation settles on. Standing
	 * among other branches, it takes the tags under a branch map. If no branch reaches a resource, it also takes them
	 * directly on the slot, as the map then cannot be mistaken for a template naming members by its tag ranges.
	 */
	function model(value: unknown, range: Range, depth: number): Optional<Trace> {

		const branches = getShapeBranches(range.shape);
		const [branch] = branches;

		// with no branch reaching a resource, an object keyed by anything but branch indices can only be a locale

		const localised = branches.every(alternative => getShapeTarget(alternative) === undefined)
			&& branches.some(alternative => alternative.kind === "dictionary");

		return branches.length > 1

			// the atomic placeholder asks for the value as it stands, so it reaches
			// every alternative coming back as one and needs no branch of its own

			? isAtomic(value)
				? branches.some(alternative => alternative.kind !== "resource") ? undefined
					: ["{branches} missing value branch"]
				: localised && !isObject(value, (_, key) => isBranch(key)) ? locale(value)
					: indexed(value, branches, depth)

			: branch.kind === "dictionary" ? locale(value)
				: placeholder(value, branch, depth);

	}

	/**
	 * Validates what a polymorphic slot asks for, one branch at a time under the index of the branch.
	 *
	 * A branch carries one value, so it states no constraint of its own: the ones narrowing a collection ride on the
	 * entry hosting the union, and a constraint stated on a branch is refused there.
	 */
	function indexed(
		value: unknown,
		branches: readonly Shape[],
		depth: number
	): Optional<Trace> {

		if ( !isObject(value, (_, key) => isBranch(key)) ) { return ["expected union variant map"]; }

		return all(...Object.entries(value).map(([index, asked]) => () => fold(
			variant(asked),

			trace => [{ [index]: trace }]
		)))(undefined);


		/**
		 * Validates what one branch asks for, the constraints it may not state set apart from it.
		 *
		 * A tag range may also be a member name, so an object is read one way only. It is a template if each of its
		 * keys names a member of a resource branch, and a map of tag ranges otherwise. An object read as a template is
		 * matched against the resource branches alone: if they reject it, it is not read again as tag ranges. It may
		 * span several resource branches, and what is asked for each member is admitted if any branch declaring that
		 * member admits it.
		 */
		function variant(asked: unknown): Optional<Trace> {

			return unconstrained(asked, "unexpected constraint on union branch", contents =>

				// an object read as a template never asks for tag ranges

				isTemplateModel(contents, branches) && isObject(contents)
					? all(...Object.entries(contents).map(([name, nested]) => () => member(name, nested)))(undefined)
					: branches.some(branch => branch.kind === "dictionary"
						? locale(contents) === undefined
						: placeholder(contents, branch, depth) === undefined
					) ? undefined : ["{branches} unmatched placeholder"]
			);

		}

		/**
		 * Validates what a template spanning the resource branches asks for one member, against every branch declaring
		 * it.
		 */
		function member(name: string, asked: unknown): Optional<Trace> {

			const traces = branches
				.filter(branch => Object.hasOwn(getShapeTarget(branch)?.members ?? {}, name))
				.map(branch => placeholder({ [name]: asked }, branch, depth));

			// a single declaration has its own trace to tell what it refuses

			return traces.some(trace => trace === undefined) ? undefined
				: traces.length === 1 ? traces[0]
					: [{ [name]: ["{branches} unmatched placeholder"] }];

		}

	}

	/**
	 * Validates what a localised slot asks for.
	 *
	 * The text is asked for either coalesced, through the atomic placeholder, which comes back as the string content
	 * negotiation settles on, or structurally, as a map keyed by the tag ranges wanted rather than by the tags they
	 * match. Per-tag arity follows the shape, so a range asks for the value and states nothing about how many strings
	 * a matched tag carries.
	 *
	 * @param value The placeholder the slot states
	 */
	function locale(value: unknown): Optional<Trace> {

		return isAtomic(value) ? undefined
			: !isObject(value) ? ["{kind} expected <Atomic> or <Locale> placeholder"]
				: object(([range, asked]: readonly [string, unknown]) =>
					!isTagRange(range) ? [{ [range]: ["invalid tag range"] }]
						: isAtomic(asked) ? undefined
							: [{ [range]: ["{type} expected <Atomic> value"] }]
				)(value);

	}

	/**
	 * Identifies the grouping keys of a collection.
	 *
	 * @returns The {@link signature} of each grouping column, or `undefined` if no aggregate column groups it
	 */
	function grouping(element: unknown): Optional<ReadonlySet<string>> {

		const bindings = isObject(element) ? Object.keys(element).filter(isBinding).map(decodeProbe) : [];

		// the projection alone fixes the grouping: a combining column groups the collection, and the columns left
		// standing are then the keys it is grouped by; a combining selector reduces one group rather than forming it

		return bindings.some(aggregate)
			? new Set(bindings.filter(probe => !aggregate(probe)).map(signature))
			: undefined;

	}

	/**
	 * Checks whether a selector names one of the grouping keys of a collection.
	 */
	function keyed(probe: Probe, keys: Optional<ReadonlySet<string>>): boolean {

		return keys !== undefined && !aggregate(probe) && keys.has(signature(probe));

	}

	/**
	 * Checks whether a selector or column combines several values into one.
	 */
	function aggregate(probe: Probe): boolean {

		return probe.pipe.some(isAggregate);

	}

	/**
	 * Identifies the expression a selector or column states, whatever operator or binding name it carries.
	 */
	function signature(probe: Probe): string {

		return `${probe.path.join(".")}|${probe.pipe.join(":")}`;

	}

	/**
	 * Validates that every ordering ranks a grouped collection by something the grouping leaves standing.
	 */
	function grouped(
		keys: Optional<ReadonlySet<string>>,
		constraints: readonly (readonly [string, unknown])[]
	): Optional<Trace> {

		const selectors = constraints.map(([selector]): [string, Probe] => [selector, decodeProbe(selector)]);

		return keys === undefined ? undefined : all(...selectors

			.filter(([, probe]) => (probe.target === "^" || probe.target === "+")
				&& !aggregate(probe)
				&& !keyed(probe, keys)
			)

			.map(([selector]) => () => [{
				[selector]: ["expected grouping key or aggregate under grouping"]
			}])
		)(undefined);

	}

	/**
	 * Validates what a collection asks for one of its values as: a template, or a table of bound paths.
	 */
	function item(value: Record<string, unknown>, member: Property, depth: number): Optional<Trace> {

		const branches = getShapeBranches(member.range.shape);
		const [branch] = branches;

		// a template descends into the resource, a column resolves against the item: an empty path asks for a link as
		// the identifier naming its target, and each column step descends into a resource, counted against the depth

		const tabular = (branch.kind === "reference" || branch.kind === "resource")
			&& !isAtomic(value) && !Object.keys(value).every(isIdentifier);

		return branches.length > 1 ? model(value, member.range, depth)
			: tabular ? projection(value, branch, depth)
				: placeholder(value, branch, depth);

	}

	/**
	 * Validates a table of paths bound to the columns a collection is asked for.
	 *
	 * @param value The table to validate, each key binding a column to the path it reads
	 * @param shape The item the columns resolve their paths against, a link left unresolved so that a path taking
	 *     no step reaches it as the identifier naming its target
	 * @param depth The resources a column path may still descend into, each step of the path spending one of them
	 *
	 * @remarks A column holds one value per row, so it supplies no collection to narrow: a constraint stated on the
	 *     placeholder a column asks for is refused, while a collection reached below it, through a nested template,
	 *     carries its own constraints as any other collection does.
	 */
	function projection(value: unknown, shape: Shape, depth: number): Optional<Trace> {

		const probes = new Map<string, Probe>((isObject(value) ? Object.keys(value) : [])
			.filter(isBinding)
			.map(binding => [binding, decodeProbe(binding)])
		);

		// the identifiers a column may not bind twice, settled once for the whole table

		const shared = new Set([...probes.values()]
			.map(probe => probe.target)
			.filter((target, index, targets) => targets.indexOf(target) !== index)
		);

		return !isObject(value) ? ["expected <projection> value"]
			: all(...Object.entries(value).map(([binding, asked]) => () =>
				fold(column(binding, asked), trace => [{ [binding]: trace }])
			))(undefined);


		function column(binding: string, asked: unknown): Optional<Trace> {

			const probe = probes.get(binding);

			if ( probe === undefined ) {

				return ["expected projection binding"];

			} else if ( probe.path.length > depth ) {

				return ["exceeded maximum path length"];

			} else if ( !stats && aggregate(probe) ) {

				return ["unsupported aggregate transforms"];

			} else if ( shared.has(probe.target) ) {

				return [`duplicate projection identifier <${probe.target}>`];

			} else {

				const range = effective(shape, probe);

				return isString(range) ? [range] // the path the shape cannot resolve
					: isArray(asked) ? ["unexpected array in projection value"]
						: unconstrained(asked, "unexpected constraint in projection column",
							contents => model(contents, range, depth-probe.path.length)
						);

			}

		}

	}

	/**
	 * Validates the constraints filtering, ordering and paging a collection.
	 *
	 * A selector tests the values the collection holds, and each step of its path descends into a resource. A
	 * collection may thus be paged, ordered and filtered on its own values at any depth, including `0`.
	 *
	 * @param constraints The constraint entries of the collection, each keyed by its selector
	 * @param member The member reaching the collection, whose range the selector paths resolve against
	 * @param depth The resources a selector path may still descend into
	 * @param keys The grouping keys of the collection, or `undefined` if it is not grouped; each holds one value per
	 *     group, so ordering and focus admit it even where the member it reaches is multi-valued
	 *
	 * @returns A trace of the constraints at fault, or `undefined` where every constraint is admitted
	 */
	function filters(
		constraints: readonly (readonly [string, unknown])[],
		member: Property,
		depth: number,
		keys: Optional<ReadonlySet<string>>
	): Optional<Trace> {

		return constraints.length === 0 ? undefined // a collection stated without constraints
			: all(...constraints.map(([selector, asked]) => () =>
				fold(operator(selector, asked), trace => [{ [selector]: trace }])
			))(undefined);


		function operator(selector: string, asked: unknown): Optional<Trace> {

			if ( !isSelector(selector) ) { return ["expected constraint operator"]; }

			const probe = decodeProbe(selector);

			if ( probe.path.length > depth ) {

				return ["exceeded maximum path length"];

			} else if ( !stats && aggregate(probe) ) {

				return ["unsupported aggregate transforms"];

			} else {

				const range = effective(member.range.shape, probe);

				return isString(range) ? [range] // the path the shape cannot resolve
					: operand(asked, probe, range);

			}

		}

		/**
		 * Validates the operand a constraint states against what its operator tests.
		 */
		function operand(asked: unknown, probe: Probe, range: Range): Optional<Trace> {

			const branches = getShapeBranches(range.shape);

			// a grouping key holds one value per group, however many the member it reaches holds per item

			const single = range.maxCount === 1 || keyed(probe, keys);

			switch ( probe.target ) {

				case "<":
				case ">":
				case "<=":
				case ">=":

					return bound(asked, branches);

				case "~":

					return keywords(asked, branches);

				case "?":
				case "!":

					return options(asked, branches);

				case "+": // a sort focus ranks one value per resource or group, so it refuses a multi-valued key

					return single ? options(asked, branches) : ["expected single-valued sort focus key"];

				case "^":

					return order(asked, single);

				case "@":

					return offset(asked);

				case "#":

					return page(asked);

				default:

					return ["expected constraint operator"];

			}

		}

	}

	/**
	 * Validates a relational bound, which singles out the branch it filters against.
	 */
	function bound(value: unknown, branches: readonly Shape[]): Optional<Trace> {

		const [branch] = branches;

		return branches.length === 0 ? undefined // nothing to filter against, the bound is immaterial
			: branches.length > 1 ? verdict(branches.filter(branch => checkBound(value, branch) === undefined), "bound")
				: checkBound(value, branch);

	}

	/**
	 * Validates a text search, which filters every textual branch at once rather than singling one out.
	 */
	function keywords(value: unknown, branches: readonly Shape[]): Optional<Trace> {

		const [branch] = branches;

		return branches.length === 0 ? undefined // nothing to search, the string is immaterial
			: branches.length > 1 ? branches.some(branch => keywords(value, [branch]) === undefined) ? undefined
					: ["{branches} unmatched search"]
				: branch.kind === "string" || branch.kind === "dictionary"
					? isString(value) ? undefined : ["expected string value"]
					: [`unsupported constraint for <${branch.kind}> value`];

	}

	/**
	 * Validates the options a membership filter tests against.
	 */
	function options(value: unknown, branches: readonly Shape[]): Optional<Trace> {

		const [branch] = branches;

		if ( branches.length === 0 ) {

			return undefined; // nothing to match, the options are immaterial

		} else if ( branches.length > 1 ) {

			return isArray(value) ? array<unknown>(single)(value) : single(value);

		} else if ( branch.kind === "dictionary" ) {

			// a tag map, or a plain string standing for the strings the map carries,
			// stated singly or as a set; the two forms are never mixed within one set

			return isArray(value, isString) ? undefined
				: !isArray(value) ? checkOption(value, branch)
					: value.some(value => isObject(value)) && value.some(value => isString(value))
						? ["mixed plain and tagged options"]
						: [`unsupported constraint for <${branch.kind}> value`];

		} else {

			return isArray(value)
				? array((value: unknown) => checkOption(value, branch))(value)
				: checkOption(value, branch);

		}


		/**
		 * Reports whether an option singles out one branch; an option stated as nothing at all is typeless and exempt.
		 */
		function single(value: unknown): Optional<Trace> {

			if ( value === null ) { return undefined; }

			return verdict(branches.filter(branch => checkOption(value, branch) === undefined), "option");

		}

	}

	/**
	 * Validates the ordering a collection is ranked by.
	 */
	function order(value: unknown, single: boolean): Optional<Trace> {

		// an order is a precedence rank counted from one, which `asc` and `desc` abbreviate, so a fraction ranks
		// nothing; ranking requires one value per resource or group, a multi-valued key leaving no order to rank by

		return value !== "asc" && value !== "desc" && !Number.isInteger(value)
			? ["expected value in [asc, desc] or integer"]
			: !single ? ["expected single-valued sort key"]
				: undefined;

	}

	/**
	 * Validates the point a page starts at.
	 */
	function offset(value: unknown): Optional<Trace> {

		return !isNumber(value) ? ["expected number value"]
			: !Number.isInteger(value) || value < 0 ? ["expected non-negative integer"]
				: undefined;

	}

	/**
	 * Validates the size a page is asked for at.
	 *
	 * A page of `0` asks for the whole set, so a bounded limit refuses it like any page larger than itself, while an
	 * unbounded limit admits every page a client may ask for, the whole set included.
	 */
	function page(value: unknown): Optional<Trace> {

		return !isNumber(value) ? ["expected number value"]
			: !Number.isInteger(value) || value < 0 ? ["expected non-negative integer"]
				: limit < Infinity && (value === 0 || value > limit)
					? [`exceeded maximum result set limit <${limit}>`]
					: undefined;

	}

}

/**
 * Validates retrieved resources against a shape, narrowed by the template that requested them.
 *
 * Reports each member the template asked for and the resource states wrongly, keyed by the member it is stated under,
 * so that a caller may tell which part of what it asked for came back malformed. Only the members the template names
 * are held to the shape: one it left out is neither required nor checked, so a partial retrieval passes on its own
 * terms. The surface is closed the other way too: a member the resource states but the template didn't ask for is
 * rejected, as the caller has no place to put it. The custom {@link ResourceShape.validators | checks} a shape states
 * are left out, as they are written against a whole resource rather than the part of it a template asked for.
 *
 * A member reaching a resource comes back as the resource itself where a nested template asked for it, and as the
 * identifier naming it where the atomic placeholder did; either way it is held to what was asked. A link stating no
 * target comes back as the identifier alone, as nothing describes the resource behind it. A localised member comes back
 * in the form its template asked for: the map it named tag ranges under, whole and never in an array, or, where the
 * atomic placeholder asked for it, the text content negotiation settled on, at the arity the shape states per tag and
 * held to the lengths it bounds rather than to the counts of the other alternatives.
 *
 * A polymorphic member comes back holding one variant alone. If the template reaches only some of its variants, the
 * member may come back empty on a resource holding another, so its lower bound binds only if every variant is
 * reached. If the atomic placeholder asks for localised text paired with other values, the text comes back folded
 * among them as plain strings, and a value is admitted if any variant of the member admits it.
 *
 * @param values The retrieved resources to validate
 * @param opts Validation options
 * @param opts.shape The shape the resources are matched against
 * @param opts.model The template that requested them, narrowing what is checked
 * @param opts.entry The identifier the resources are expected to be named by, where one is expected
 *
 * @returns A trace of the violations found, or `undefined` where every resource matches what was asked for
 */
export function validateResult(values: readonly unknown[], {

	shape,
	model,

	entry

}: {

	readonly shape: ResourceShape
	readonly model: Template

	readonly entry?: Reference

}): Optional<Trace> {

	return resources(values, shape, resource => all(
		// every member asked for; a key present in the template always asks for something

		...Object.keys(model)
			.map(name => () => fold(
				requested(resource[name], name, model[name]),
				trace => [{ [name]: trace }]
			)),

		// the caller has nowhere to put a member it didn't ask for

		...Object.keys(resource)
			.filter(name => !Object.hasOwn(model, name))
			.map(name => () => [{ [name]: ["unexpected member"] }])
	)(undefined));


	/**
	 * Validates the value a requested member came back with.
	 */
	function requested(value: unknown, name: Identifier, requested: unknown): Optional<Trace> {

		const member = shape.members[name];

		return member === undefined ? ["undefined member"]
			: member.kind === "id" ? identifier(value, shape, entry)
				: member.kind === "type" ? classifier(value, shape)
					: contents(value, member, requested);

	}

	/**
	 * Validates the values a member came back with against its range and the template narrowing it.
	 */
	function contents(value: unknown, member: Property, requested: unknown): Optional<Trace> {

		const { range: { minCount, shape: range } } = member;

		const branches = getShapeBranches(range);

		const present = value === undefined || isArray(value, []) ? undefined : value;

		// a localised member asked for by the atomic placeholder comes back as the text negotiation settled on rather
		// than as the map, at the arity the shape states per tag; the tags are asked for as a map of language ranges

		const negotiated = isAtomic(requested)
			? branches.find((branch): branch is DictionaryShape => branch.kind === "dictionary")
			: undefined;

		if ( present === undefined ) {

			return minCount !== undefined && minCount >= 1 && exhaustive(requested, branches)
				? [`{minCount} expected at least <${minCount}> value(s)`]
				: undefined;

		} else if ( negotiated !== undefined ) {

			// the text folds into the values of the other variants, so a value is admitted where either admits it

			const others = branches.filter(branch => branch !== negotiated);
			const coalesced = text(present, negotiated);

			return coalesced === undefined || others.length === 0 ? coalesced
				: valued(present, member, others, requested) === undefined ? undefined
					: coalesced;

		} else {

			// a localised member comes back as it is carried: one map, whole and never in an array, whatever bounds it
			// states of the other values, and the bounds count those other values alone

			// a map is matched against the range as it stands, the template narrowing the other values alone

			return isLocalised(present, branches, "state")
				? validateShape([present], eager(range))
				: valued(present, member, branches, requested);

		}

	}

	/**
	 * Validates the values a member came back with against the branches they may belong to, a localised map excepted.
	 */
	function valued(
		present: unknown,
		member: Property,
		branches: readonly Shape[],
		requested: unknown
	): Optional<Trace> {

		const carried = isArray(present) ? present : [present];

		return arity(present, member.range.maxCount, branches, "state")
			?? elements(carried, branches, requested)
			?? counts(carried.length, member);

	}

	/**
	 * Checks whether a request reaches every branch a member admits, so that coming back empty breaks its lower bound.
	 *
	 * A resource holds the value of one branch alone, so a request reaching only some comes back empty on a resource
	 * holding another, and the bound then says nothing about what the resource holds.
	 */
	function exhaustive(requested: unknown, branches: readonly Shape[]): boolean {

		const asked = retrieving(requested);

		const keyed = isObject(asked) && Object.keys(asked).length > 0 && Object.keys(asked).every(isBranch);
		const alternatives = keyed ? Object.values(asked) : [asked];

		const reached = new Set(alternatives.flatMap(alternative => getModelBranches(alternative, branches) ?? []));

		return branches.length === 1 || reached.size === branches.length;

	}

	/**
	 * Validates the text a localised member came back with, where the atomic placeholder asked for it.
	 *
	 * Holds the text to the content shape, just as the stored text was held when it was submitted. The language
	 * constraint is keyed on the tags the text was negotiated from, and the text comes back without them. Where a tag
	 * stacks several strings, the text comes back as the array of them. The length of that array is what the tag
	 * carried rather than what the member's bounds count, and the map it stands for is kept apart from those values.
	 */
	function text(value: unknown, shape: DictionaryShape): Optional<Trace> {

		const content = validateText(shape.content);

		return shape.uniqueLang === true

			? isString(value) ? content(value) : ["{kind} expected negotiated text"]

			: !isArray<string>(value, isString) ? ["{kind} expected array of negotiated texts"]
				: array(content)(value);

	}

	/**
	 * Validates the elements a member came back with against the branches its range admits.
	 */
	function elements(carried: readonly unknown[], branches: readonly Shape[], requested: unknown): Optional<Trace> {

		const [only] = branches;

		return branches.length !== 1

			? array((value: unknown) => branch(value, branches, requested))(carried)

			// a link comes back as the identifier naming the resource, or as the resource itself

			: only.kind === "reference"

				? array((value: unknown) => linked(value, getShapeTarget(only), requested))(carried)

				: only.kind === "resource"

					? array((value: unknown) => isObject(value)
						? validateResult([value], { shape: only, model: nested(requested) })
						: ["expected nested resource"]
					)(carried)

					: validateShape(carried, only);

	}

	/**
	 * Validates a link that came back as the identifier naming the resource, or as the resource itself.
	 */
	function linked(value: unknown, target: Optional<ResourceShape>, requested: unknown): Optional<Trace> {

		// a link stating no target describes no resource to come back as, so only its identifier is admitted

		return isString(value) ? isReference(value) ? undefined : ["expected absolute IRI"]
			: target === undefined ? ["expected absolute IRI"]
				: isObject(value) ? validateResult([value], { shape: target, model: nested(requested) })
					: ["expected IRI or resource"];

	}

	/**
	 * Validates a value against the branches of a polymorphic member, which it must single out one of.
	 */
	function branch(value: unknown, branches: readonly Shape[], requested: unknown): Optional<Trace> {

		const head = isArray(requested) && requested.length > 0 ? requested[0] : requested;
		const fields: Record<string, unknown> = isObject(head) ? head : {};

		const keys = Object.keys(fields);
		const indexed = keys.length > 0 && keys.some(key => !isIdentifier(key));
		const malformed = keys.filter(key => !isBranch(key));

		return !indexed ? verdict(branches.filter(admits => fits(value, admits, requested)), "value")
			: malformed.length > 0 ? all(...malformed.map(key => () => [{ [key]: ["expected branch key"] }]))(undefined)
				: verdict(branches.filter(admits => keys.some(key => fits(value, admits, fields[key]))), "value");

	}

	/**
	 * Reports whether a branch admits a value under the template narrowing it.
	 *
	 * The verdict alone is read, as it feeds the count a value is singled out by, so the trace is immaterial.
	 */
	function fits(value: unknown, admits: Shape, requested: unknown): boolean {

		switch ( admits.kind ) {

			case "resource": // a resource is reached only through a nested template

				return isObject(requested) && elements([value], [admits], requested) === undefined;

			case "reference": // a link comes back as an identifier or as the resource itself

				return !isObject(value)
					? validateShape([value], admits) === undefined
					: elements([value], [admits], requested) === undefined;

			default: // the atomic placeholder tells no literal branch from another, so the value alone singles one out

				return isAtomic(requested)
					&& validateShape([value], admits) === undefined;

		}

	}

	/**
	 * Resolves the template a nested resource was requested through.
	 *
	 * A collection carries its constraints alongside the keys retrieving its values, so the per-item template is the
	 * node less the constraints; the atomic placeholder states no nested template at all, so every member the
	 * resource comes back with is unasked for.
	 */
	function nested(requested: unknown): Template {

		const element = retrieving(requested);

		return isTemplate(element) ? element : {};

	}

}


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Validates resources against the members a shape declares.
 *
 * @param values The values to validate
 * @param shape The shape the values are matched against
 * @param opts Validation options
 * @param opts.scope The strictness the shape is enforced at
 * @param opts.entry The identifier the resources are expected to be named by, where they state one at all
 * @param opts.depth The nesting a captive member may be expanded to
 * @param opts.partial Whether the values are patches, held only on the members they state, deleting the members they
 *     set to `null`, and exempt from the custom checks the shape states on top of its members
 *
 * @returns A trace of the violations found, or `undefined` where every value matches `shape`
 */
function members(values: readonly unknown[], shape: ResourceShape, {

	scope,

	entry,
	depth,

	partial

}: {

	readonly scope: Scope
	readonly entry: Optional<Reference>
	readonly depth: Optional<number>

	readonly partial: boolean

}): Optional<Trace> {

	return all(
		// an embedded resource naming itself is told from an expanded link only here, against a value

		() => checkId(shape),

		() => resources(values, shape, resource => all(
			// every member the shape declares, keyed by its name; a patch leaves the members it doesn't state as stored

			...Object.entries(shape.members)
				.filter(([name]) => !partial || resource[name] !== undefined)
				.map(([name, declared]) => () => fold(
					declared.kind === "id" ? identifier(resource[name], shape, entry)
						: declared.kind === "type" ? classifier(resource[name], shape)
							: contents(resource[name], declared),
					trace => [{ [name]: trace }]
				)),

			// the shape is closed, so a field it doesn't declare is rejected

			...Object.keys(resource)
				.filter(name => !Object.hasOwn(shape.members, name))
				.map(name => () => [{ [name]: ["unexpected member"] }]),

			// the checks the shape states on top of its members, held against full states alone

			...(scope === "state" && !partial ? checks(resource, shape) : [])
		)(undefined))
	)(undefined);


	/**
	 * Validates the values a member carries against its range and cardinality.
	 */
	function contents(value: unknown, member: Property): Optional<Trace> {

		const { range: { maxCount, shape: range }, foreign, captive } = member;

		// a foreign member is written by the resources it points at, not by the one exposing it

		if ( foreign ) {
			return value !== undefined ? ["unexpected foreign member"] : undefined;
		}

		const resolved = eager(range);
		const branches = getShapeBranches(resolved);

		// a member reaching a resource reads a record carrying no content at any depth as nothing stated, as a resource
		// stating no member at all names nothing to hold; one reaching a value reads it as a value of the wrong kind

		const nesting = branches.some(branch =>
			branch.kind === "reference" || branch.kind === "resource"
		);

		// a localised value is a value set in its own right, holding its strings per tag at the
		// arity its own shape states: a member carries it whole, never in an array and never beside
		// the other values, and the bounds stated for the member count the other values alone; a
		// member a patch deletes is left without values, so that a required one is reported as missing

		const present = value === undefined || isArray(value, [])
		|| partial && value === null
		|| nesting && isVacuous(value)
		|| isBlank(value, branches) ? undefined : value;

		const carried = (present === undefined ? [] : isArray(present) ? present : [present])
			.filter(element => !(nesting && isVacuous(element)));

		// the arity is reported first, then the values, then the cardinality

		return isLocalised(present, branches, scope) ? elements(carried, resolved, captive)
			: arity(present, maxCount, branches, scope)
			?? elements(carried, resolved, captive)
			?? counts(carried.length, member);

	}

	/**
	 * Validates the elements a member carries, expanding the ones it holds captive.
	 */
	function elements(carried: readonly unknown[], range: Shape, captive: Optional<boolean>): Optional<Trace> {

		const branches = getShapeBranches(range);
		const [branch] = branches;

		// captivity is stated on the member, so it reaches a target named through an alternative as well as a bare
		// one: a sole alternative reports the obstacles it found, several are told apart by the one admitting the value

		return !captive || !branches.some(alternative => alternative.kind === "reference")

			? validateShape(carried, range, { scope })

			: branches.length === 1 && branch.kind === "reference"

				? array((value: unknown) => expanded(value, branch))(carried)

				: array((value: unknown) => admitting(value, branches))(carried);

	}

	/**
	 * Validates a captive element against several alternatives, expanding the ones naming a resource.
	 */
	function admitting(value: unknown, branches: readonly Shape[]): Optional<Trace> {

		return verdict(branches.filter(alternative => alternative.kind === "reference"
			? expanded(value, alternative) === undefined
			: validateShape([value], alternative, { scope }) === undefined
		), "value");

	}

	/**
	 * Validates a captive element, stated either as a link or as the resource it points at; a resource stated inline
	 * replaces the captive whole, so it is held to the target shape as a full state even within a patch.
	 */
	function expanded(value: unknown, range: ReferenceShape): Optional<Trace> {

		const target = getShapeTarget(range);

		// a link stating no target describes no resource to expand, so an object is held to the link and refused

		return !isObject(value) || target === undefined ? validateShape([value], range, { scope })
			: depth === undefined || depth > 0
				? validateResource([value], target, { scope, depth: fold(depth, depth => depth-1) })
				: ["exceeded maximum nesting depth"];

	}

}

/**
 * Checks that no member carries an embedded resource naming itself.
 *
 * An embedded resource has no identity of its own, so it states no identifier. A linked resource legitimately states
 * one and is left alone; a union range is inspected one branch at a time.
 *
 * This runs as a resource is validated rather than as the shape is built: at construction an id-bearing embedded range
 * reads exactly like an expanded link, whose target legitimately names itself, and the two are told apart only once a
 * value is matched against them.
 *
 * @param shape The merged shape to check
 *
 * @returns A trace of the embedded resources naming themselves, or `undefined` where none does
 */
function checkId(shape: ResourceShape): Optional<Trace> {

	return all(...Object.entries(shape.members)
		.flatMap(([name, member]) => member.kind === "property" ? getShapeBranches(member.range.shape)
				.filter(branch => branch.kind === "resource" && named(branch) !== undefined)
				.map(() => fail([`{id} unexpected identifier in resource embedded under <${name}>`]))
			: []
		)
	)(undefined);

}

/**
 * Holds each value to a check of its own, keyed by the resource it found fault with.
 *
 * @param values The values to validate
 * @param shape The shape the values are keyed against
 * @param check The check each resource is held to
 *
 * @returns A trace of the violations found, keyed by the resource stating each
 */
function resources(
	values: readonly unknown[],
	shape: ResourceShape,
	check: (resource: Record<string, unknown>) => Optional<Trace>
): Optional<Trace> {

	const matching = values.filter(value => isObject(value));
	const mistyped = values.length-matching.length;

	return all(
		(mistyped > 0)
		&& fail([`{kind} expected <resource> values${mistyped > 1 ? ` (${mistyped}/${values.length})` : ""}`]),

		...matching.map((resource, index) => () => fold(
			check(resource),
			trace => [{ [key(resource, shape, index)]: trace }]
		))
	)(undefined);

}

/**
 * Reports whether a value, bound or option singles out exactly one of the branches it was matched against.
 */
function verdict(matched: readonly Shape[], subject: string): Optional<Trace> {

	return matched.length === 0 ? [`{branches} unmatched ${subject}`]
		: matched.length > 1 ? [`{branches} ambiguous ${subject}`]
			: undefined;

}

/**
 * Holds the values a member carries to the form its arity calls for: a single value where it admits one, an array
 * where it admits several, and no localised map stated beside values of other alternatives. Reached only where the
 * member does not carry the map whole, which the caller settles beforehand.
 */
function arity(
	present: unknown,
	maxCount: Optional<number>,
	branches: readonly Shape[],
	scope: Scope
): Optional<Trace> {

	const scalar = maxCount === 1;

	return isArray(present) && present.some(element => isLocalised(element, branches, scope))
		? ["{kind} expected single localised value"]
		: present !== undefined && scalar === isArray(present)
			? [scalar ? "{kind} expected single value" : "{kind} expected array of values"]
			: undefined;

}

/**
 * Reports the cardinality bounds of a member that the count of the values it carries breaks.
 */
function counts(count: number, { range: { minCount, maxCount } }: Property): Optional<Trace> {

	return all(
		(minCount !== undefined && count < minCount)
		&& fail([`{minCount} expected at least <${minCount}> value(s)`]),

		(maxCount !== undefined && count > maxCount)
		&& fail([`{maxCount} expected at most <${maxCount}> value(s)`])
	)(undefined);

}

/**
 * Sets the constraints a slot states apart from the keys retrieving its values.
 *
 * @returns The object `value` less its constraint keys, or `value` itself where it is not an object
 */
function retrieving(value: unknown): unknown {

	return isObject(value)
		? Object.fromEntries(Object.entries(value).filter(([key]) => !isSelector(key)))
		: value;

}

/**
 * Holds the value a marker states to the single absolute IRI it must be.
 */
function marked(value: unknown): Optional<Trace> {

	return isArray(value) ? ["{kind} expected single value"]
		: !isReference(value) ? ["{kind} expected absolute IRI"]
			: undefined;

}

/**
 * Reports whether a value is the whole language map a localised member carries.
 *
 * A localised value is a value set in its own right, holding its strings per tag at the arity its own shape states, so
 * a member carries it whole rather than among the values its bounds count: the map stands apart from the cardinality,
 * and an array never holds one.
 *
 * @param value The value to test
 * @param branches The alternatives the member ranges over
 * @param scope The strictness the dictionary alternatives are enforced at
 *
 * @returns `true` where `value` is a language map one of `branches` admits
 */
function isLocalised(value: unknown, branches: readonly Shape[], scope: Scope): boolean {

	return !isArray(value) && branches.some(branch =>
		branch.kind === "dictionary" && validateShape([value], branch, { scope }) === undefined
	);

}

/**
 * Checks whether a value is a language map carrying no content, which states nothing as an omitted value does.
 *
 * A tag carrying an empty array is blank only where the dictionary states its texts as arrays; where each tag holds
 * a single text, the empty array is malformed, reported by the dictionary validation rather than read as absent.
 *
 * @param value The value to test
 * @param branches The alternatives the member ranges over
 *
 * @returns `true` where `value` is a map one of the dictionary `branches` reads as carrying no text under any tag
 */
function isBlank(value: unknown, branches: readonly Shape[]): boolean {

	return isObject(value) && branches.some(branch => branch.kind === "dictionary"
		&& Object.entries(value).every(([tag, text]) => isTag(tag) && branch.uniqueLang !== true && isArray(text, []))
	);

}

/**
 * Validates the identifier a resource states against the constraints its shape puts on identifiers.
 */
function identifier(value: unknown, shape: ResourceShape, entry: Optional<Reference>): Optional<Trace> {

	const { pattern, in: allowed, hasValue: required } = shape;

	const iri = isReference(value) ? value : undefined;

	return value === undefined ? undefined : all(
		() => marked(value),

		(entry !== undefined && iri !== undefined && iri !== entry)
		&& fail([`{entry} mismatched entry <${entry}>`]),

		(pattern !== undefined && !(iri !== undefined && match(iri, pattern)))
		&& fail([`{pattern} expected IRI matching pattern <${pattern}>`]),

		(allowed !== undefined && !(iri !== undefined && allowed.includes(iri)))
		&& fail([`{in} expected values in [${allowed.join(", ")}]`]),

		(required !== undefined && !(iri !== undefined && required.every(v => v === iri)))
		&& fail([`{hasValue} expected values to include [${required.join(", ")}]`])
	)(undefined);

}

/**
 * Validates the class a resource states against the one its shape declares.
 */
function classifier(value: unknown, shape: ResourceShape): Optional<Trace> {

	const { class: declared } = shape;

	const iri = isReference(value) ? value : undefined;

	return value === undefined ? undefined : all(
		() => marked(value),

		// a class value states the class the shape declares, so a shape declaring none admits no value

		(iri !== undefined && iri !== declared)
		&& fail([declared === undefined
			? `{class} unexpected class without one declared`
			: `{class} expected declared class <${declared}>`
		])
	)(undefined);

}

/**
 * Keys a resource by the identifier it states, or by its position where it states none.
 */
function key(value: Record<string, unknown>, shape: ResourceShape, index: number): string {

	const id = named(shape);
	const iri = id === undefined ? undefined : value[id];

	return isReference(iri) ? `<${iri}>` : `${index}`;

}

/**
 * Resolves the name a resource states its identifier under.
 *
 * @param shape The shape to inspect
 *
 * @returns The name of the id member of `shape`, or `undefined` where it declares none
 */
function named(shape: ResourceShape): Optional<Identifier> {

	return Object.entries(shape.members).find(([, member]) => member.kind === "id")?.[0];

}

/**
 * Runs the checks a shape states on top of its members, each keyed by the name of the check.
 *
 * Every check runs, so a resource is told everything that is wrong with it at once; a check states its own name, and
 * one stating none is keyed by the position it was declared at.
 */
function checks(value: Record<string, unknown>, shape: ResourceShape): readonly (() => Optional<Trace>)[] {

	return (shape.validators ?? []).map((validator, index) => () => fold(
		// the check owns whatever it reads, the members having been held to the shape already

		validator(value as Resource), // ;(cast) a resource confirmed by isObject, checked field by field above

		trace => [{ [`{${validator.name || `validator[${index}]`}}`]: trace }]
	));

}
