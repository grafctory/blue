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
 * Reference shape types and operations.
 *
 * Defines the shape linking a resource to another **standalone resource**, named by an absolute IRI, and provides the
 * {@link reference} factory stating it and the accessor reading its target. A member pointing at a resource carries the
 * identifier alone and leaves the resource to be retrieved in its own right. The factory may pair the IRI with the
 * {@link resource!ResourceShape | shape} describing that resource, deferred where a definition cycle requires it.
 *
 * **Defining reference members**
 *
 * Wrap a target resource shape with {@link reference} and give it a cardinality:
 *
 * ```typescript
 * import { id, multiple, required, resource } from '@grafctory/blue/resource';
 * import { reference } from '@grafctory/blue/reference';
 *
 * const Vendor = resource({
 *   id: id()
 * });
 *
 * const Product = resource({
 *   id: id(),
 *   vendor: required(reference(Vendor)),
 *   suppliers: multiple(reference(Vendor))
 * });
 * ```
 *
 * **Standalone and embedded resources**
 *
 * A reference links to a **standalone resource**, identified and managed in its own right. A resource shape included
 * directly, without the wrapper, describes an **embedded resource**: a nested value with no identity of its own. An
 * embedded resource is created and managed together with the resource carrying it, never on its own.
 *
 * Ownership and lifecycle are stated on the member rather than on the reference: see
 * {@link resource!PropertyConstraints.foreign | foreign} and {@link resource!PropertyConstraints.captive | captive}.
 *
 * **Links to any resource**
 *
 * A {@link reference} stating no target links to a resource known by its IRI alone and admits any absolute IRI. An
 * extending shape may re-point the link at a target shape describing that resource:
 *
 * ```typescript
 * const Document = resource({
 *   id: id(),
 *   about: multiple(reference())
 * });
 *
 * const Review = resource(Document, {
 *   about: multiple(reference(Product))
 * });
 * ```
 *
 * > [!WARNING]
 * > Nothing describes the resource behind a link stating no target, so the resource can't be removed along with the one
 * > holding the link. A member holding such a link can't be {@link resource!PropertyConstraints.captive | captive}. A
 * > collection of such links has no draft shape, so {@link value!blueprint | blueprint} rejects it as well.
 *
 * **Reading a target off a shape**
 *
 * {@link getShapeTarget} resolves the resource shape a shape points at, crossing a link and taking a resource carried
 * inline to itself, so that a caller reaching for what lies behind a shape needs not tell the two apart.
 *
 * @module
 *
 * @see {@link https://www.w3.org/TR/shacl/#node-shapes SHACL § 2.2 Node Shapes}
 */

import type { Lazy } from "@grafctory/core";
import type { ResourceShape } from "../resource/index.js";
import { assemble } from "./assembler.js";

export { getShapeTarget } from "./accessors.js";


/**
 * Describes a link to a standalone resource.
 *
 * Admits the absolute IRI naming the resource the link points at, so that a member pointing at a resource carries the
 * identifier alone and leaves the resource itself to be retrieved in its own right. The shape states what the target
 * is, so the constraints the target puts on its own identifiers bound the link as well. A link stating no target points
 * at any resource instead. It admits every absolute IRI, as no target constrains its identifiers.
 *
 * > [!IMPORTANT]
 * > A link is validated as an identifier only. Neither the existence nor the class of the resource it names is
 * > checked. Whoever writes the link must make sure it names a resource of the stated target.
 *
 * **Inheritance**
 *
 * Where a {@link resource!ResourceShape} extends the shapes it lists as `parents`, reference-valued members are merged
 * according to the following rules. The *child* is the extending shape; the *parent* is the inherited one.
 *
 * | Field    | Override Rule                                                                  |
 * | -------- | ------------------------------------------------------------------------------ |
 * | `kind`   | Cannot be overridden                                                           |
 * | `target` | May be re-pointed at a shape extending the inherited target, or at any if none |
 *
 * @typeParam T The shape the reference points at, possibly deferred to break definition cycles
 *
 * @see {@link https://www.w3.org/TR/shacl/#node-shapes SHACL § 2.2 Node Shapes}
 */
export type ReferenceShape<T extends Lazy<ResourceShape> = Lazy<ResourceShape>> = {

	/**
	 * Discriminator identifying this as a reference shape.
	 *
	 * **Inheritance** — cannot be overridden.
	 */
	readonly kind: "reference"

	/**
	 * Shape describing the resource the reference points at, possibly deferred to break definition cycles.
	 *
	 * Left out where the link points at any resource and admits any absolute IRI.
	 *
	 * **Inheritance** — may be re-pointed at a shape that lists the inherited target among its `parents`, directly or
	 * transitively, so an extending shape refines what a link admits by naming the narrower target alone; the inherited
	 * definition reaches the refined target through its own inheritance chain and is never restated. A link pointing at
	 * any resource may be re-pointed at any target, but a target once stated is never left out. Any other target is
	 * rejected. A target deferred to break a definition cycle is held to the same rule once its definition stands, so a
	 * shape may be re-pointed at one extending it, and a pair of shapes reaching each other at each other.
	 */
	readonly target?: T

}


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Creates a reference shape pointing at any resource.
 *
 * Suits a link to a resource the model leaves undescribed, known by its IRI alone. The link admits any absolute IRI and
 * always comes back as that IRI. An extending shape may re-point the link at any target describing the resource.
 *
 * > [!WARNING]
 * > Nothing describes the resource behind the link, so the resource can't be removed along with the one holding the
 * > link. A member holding such a link can't be {@link resource!PropertyConstraints.captive | captive}. A collection of
 * > such links has no draft shape, so {@link value!blueprint | blueprint} rejects it.
 *
 * @returns An immutable shape admitting any absolute IRI
 *
 * @example
 *
 * ```typescript
 * const seeAlso = multiple(reference());
 * ```
 */
export function reference(): ReferenceShape<never>

/**
 * Creates a reference shape pointing at a target shape.
 *
 * @typeParam T The shape the reference points at
 *
 * @param target The shape describing the resources the link points at, possibly deferred to break definition cycles
 *
 * @returns An immutable shape admitting the IRIs naming resources of the stated target shape
 *
 * @example
 *
 * ```typescript
 * const vendor = required(reference(Vendor));
 * const children = multiple(reference(Target), { foreign: true });
 * const parts = multiple(reference(Part), { captive: true });
 * ```
 */
export function reference<T extends Lazy<ResourceShape>>(target: T): ReferenceShape<T>

/**
 * Creates a reference shape.
 */
export function reference<T extends Lazy<ResourceShape>>(target?: T): ReferenceShape<T> {

	return assemble<T>(target);

}
