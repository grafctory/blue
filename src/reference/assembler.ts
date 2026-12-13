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
 * Reference shape assembly.
 *
 * Builds the shape the factory states into the form its consumers read, and combines it with the one it overrides: an
 * extension is held to the shape it refines, narrowing exactly when no target is inherited or when its own target is
 * the inherited one or extends it. A target deferred to break a definition cycle is held to the same rule, but only
 * once the link is first crossed and all the definitions it reaches are complete.
 *
 * @module
 */

import { isFunction, type Lazy, type Optional } from "@grafctory/core";
import { equals, immutable } from "@grafctory/core/values";
import type { Trace } from "@grafctory/core/trace";
import type { ResourceShape } from "../resource/index.js";
import { reject } from "../value/assembler.js";
import { eager } from "../value/index.js";
import type { ReferenceShape } from "./index.js";


/**
 * Assembles a reference shape.
 *
 * Backs the factory the {@link reference!} module exposes. The target is kept as it was stated, deferred or not, so
 * that a cycle among definitions is broken by whichever end defers, and left out where none was stated.
 *
 * @typeParam T The shape the reference points at
 *
 * @param target The resource shape the reference points at, or `undefined` for a link pointing at any resource
 *
 * @returns An immutable shape admitting the IRIs of resources of the target shape, or any absolute IRI without one
 */
export function assemble<T extends Lazy<ResourceShape>>(target: Optional<T>): ReferenceShape<T> {

	return immutable({

		kind: "reference",

		...(target === undefined ? {} : { target })

	});

}


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Reports whether a reference shape narrows an inherited one.
 *
 * Tests the override relation without building the merged shape. A reference states nothing of its own beyond the shape
 * it points at, so it narrows an inherited one stating a target exactly when its own target is that target or extends
 * it, directly or transitively. Every link narrows an inherited link stating no target. A link stating no target never
 * narrows one that states a target, as it would admit resources that target rejects.
 *
 * A deferred target is admitted unread: a link is deferred exactly so that a definition may reach itself, so resolving
 * one here would state a definition the shape being built is part of, which is what a deferral withholds. The
 * obligation is not waived: {@link mergeReference} carries it to the link itself, and the target is held to the
 * inherited chain as soon as the link is first crossed, once every definition it reaches stands.
 *
 * @param target The overriding shape
 * @param source The inherited shape
 *
 * @returns A trace of the obstacles to the override, or `undefined` if `target` narrows `source` or defers its target
 */
export function narrowsReference(target: ReferenceShape, source: ReferenceShape): Optional<Trace> {

	return narrowsTarget(target.target, source);

}

/**
 * Merges a reference shape with an inherited one.
 *
 * Yields the single shape an extending member is validated against: the overriding target, which already carries the
 * inherited definition through its own inheritance chain. A target stated outright is held to that chain at once; a
 * deferred one is held to it as the link is first crossed, its chain standing only then, so that a shape re-pointed at
 * one extending it merges whatever order the definitions happen to be built in.
 *
 * @param target The overriding shape
 * @param source The inherited shape
 *
 * @returns An immutable shape pointing at the narrower of the two targets, deferred where `target` defers it, or
 *     pointing at any resource where neither of the two shapes states a target of its own
 *
 * @throws {@link @grafctory/core!TraceError | TraceError} Where `target` leaves out the target `source` states, or
 *     states one that doesn't narrow it; where it defers one, the same report is raised as the link is crossed
 */
export function mergeReference(target: ReferenceShape, source: ReferenceShape): ReferenceShape {

	const { target: pointed } = target;

	return assemble(isFunction(pointed) ? () => narrowed(eager(pointed)) : narrowed(pointed));


	/**
	 * Holds a stated target, or its absence, to the inherited chain.
	 */
	function narrowed<S extends Optional<ResourceShape>>(shape: S): S {

		reject("incompatible reference shape override", narrowsTarget(shape, source));

		return shape;

	}

}


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Reports whether the shape a link points at narrows the inherited target.
 *
 * @param pointed The shape the overriding link points at, possibly deferred, or `undefined` where it points at any
 *     resource; a shape deferred to break a definition cycle is checked once the link is first crossed
 * @param source The inherited shape
 *
 * @returns A trace of the override obstacles, or `undefined` if `pointed` narrows the inherited target or is deferred
 */
function narrowsTarget(pointed: Optional<Lazy<ResourceShape>>, source: ReferenceShape): Optional<Trace> {

	const { target: inherited } = source;

	return inherited === undefined || isFunction(pointed)
	|| pointed !== undefined && extended(eager(pointed), eager(inherited))
		? undefined
		: [`{target} incompatible <target> override`];


	/**
	 * Reports whether a target is an inherited one or extends it, directly or transitively.
	 */
	function extended(pointed: ResourceShape, inherited: ResourceShape): boolean {

		return lineage(pointed).some(ancestor => equals(ancestor, inherited));

	}


	/**
	 * Lists a resource shape and the shapes it extends.
	 *
	 * @param shape The shape to walk
	 *
	 * @returns `shape` followed by every shape it extends, directly or transitively
	 */
	function lineage(shape: ResourceShape): readonly ResourceShape[] {

		return [shape, ...shape.parents.flatMap(parent => lineage(eager(parent)))];

	}

}
