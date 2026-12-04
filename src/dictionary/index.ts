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
 * Dictionary shape types and operations.
 *
 * Defines the shape describing localised text, stated once per language, together with its constraint types, and
 * provides the {@link dictionary} factory stating them, mapping
 * [JSON-LD language maps](https://www.w3.org/TR/json-ld11/#language-maps) to
 * [RDF 1.1](https://www.w3.org/TR/rdf11-concepts/#dfn-language-tagged-string) language-tagged strings. A property
 * whose value varies by language takes one member rather than one per language.
 *
 * The text stated under each tag is described by an ordinary {@link string!StringShape | string shape}, so the same
 * content rules hold for a localised value and its plain counterpart: `dictionary(text())` holds every entry to a
 * single line of plain text, and `dictionary(markdown())` keeps every entry verbatim as Markdown.
 *
 * > [!IMPORTANT]
 * > Contradictory constraints are rejected as the shape is built, so a shape that exists admits at least one value.
 * > Requiring a language that `languageIn` rules out throws a {@link @grafctory/core!TraceError | TraceError}, since no
 * > map could then satisfy both constraints at once and the shape would admit nothing.
 *
 * How many strings a tag carries is fixed by {@link DictionaryConstraints.uniqueLang | uniqueLang}: a unique-tagged
 * shape gives every tag a single string, and any other gives every tag an array. A member ranging over a dictionary
 * carries the map whole, never in an array, whatever cardinality it states. A map carrying no text under any tag
 * counts as no value, so a required localised member stating an empty map fails its cardinality.
 *
 * The tag-keyed map is the form a value is stored and submitted in. A localised member additionally *coalesces* under
 * language negotiation when retrieved, at the same per-tag arity: the value may be retrieved as the negotiated content
 * alone, and filtered by a plain string operand matched against it under ordinary textual semantics. Submission never
 * coalesces: it accepts the tag-keyed form alone.
 *
 * **Compatibility**
 *
 * | JSON                 | JSON-LD                            | RDF 1.1                         |
 * | -------------------- | ---------------------------------- | ------------------------------- |
 * | tag-keyed string map | `@language`-container language map | language-tagged string literals |
 *
 * **Defining language-tagged shapes**
 *
 * Values are tag-keyed maps; the [`und`](https://iso639-3.sil.org/code/und) tag carries content of undetermined
 * language (a proper name, say), and the [`zxx`](https://iso639-3.sil.org/code/zxx) tag content with no language at
 * all (identifiers, codes, formulae):
 *
 * ```typescript
 * import { dictionary } from '@grafctory/blue/dictionary';
 * import { markdown, string, text } from '@grafctory/blue/string';
 *
 * const label = dictionary(text(), { uniqueLang: true });                // a single line of plain text per tag
 * const keywords = dictionary(string());                                 // an array of strings per tag
 * const name = dictionary(text({ minLength: 1, maxLength: 200 }));       // length-constrained
 * const abstract = dictionary(markdown(), { languageIn: ["en", "it"] }); // language-restricted Markdown
 * ```
 *
 * **Using in resource shapes**
 *
 * ```typescript
 * import { multiple, optional, required, resource } from '@grafctory/blue/resource';
 * import { dictionary } from '@grafctory/blue/dictionary';
 * import { markdown, text } from '@grafctory/blue/string';
 *
 * const Article = resource({
 *   title: required(dictionary(text({ minLength: 1 }), { uniqueLang: true })),
 *   abstract: optional(dictionary(markdown(), { uniqueLang: true })),
 *   keywords: multiple(dictionary(text(), { languageIn: ["en", "fr", "de"] }))
 * });
 * ```
 *
 * A member carries one map whatever cardinality it states, so `keywords` above reads as a single map of string arrays
 * and never as an array of maps.
 *
 * @module
 *
 * @see {@link https://www.w3.org/TR/json-ld11/#language-maps JSON-LD 1.1 § 9.8 Language Maps}
 * @see {@link https://www.w3.org/TR/rdf11-concepts/#dfn-language-tagged-string RDF 1.1 § 3.3 Literals}
 */

import type { TagRange } from "@grafctory/core/language";
import type { StringShape } from "../string/index.js";
import { assemble } from "./assembler.js";


/**
 * Describes a localised textual value.
 *
 * Admits the [JSON-LD language maps](https://www.w3.org/TR/json-ld11/#language-maps) a resource may carry: a map keyed
 * by [BCP 47](https://www.rfc-editor.org/info/bcp47) language tag, holding the content the resource states in each
 * language, so that a property whose value varies by language is described by a single shape rather than by one member
 * per language. Content of undetermined language (a proper name, say) is keyed by the
 * [`und`](https://iso639-3.sil.org/code/und) tag, and content belonging to no language at all (an identifier, a code, a
 * formula) by the [`zxx`](https://iso639-3.sil.org/code/zxx) tag. Each entry is stored as a
 * [RDF 1.1](https://www.w3.org/TR/rdf11-concepts/#dfn-language-tagged-string) language-tagged string.
 *
 * How many strings a tag carries is fixed by {@link DictionaryConstraints.uniqueLang | uniqueLang}: a unique-tagged
 * shape gives every tag a single string, and any other gives every tag an array. The map is a value set in its own
 * right, so a member carries it whole, never in an array, whatever the bounds of the enclosing {@link value!Range}
 * admit: those bounds count the values of the other branches of a two-natured range, which a resource carries in
 * place of the map and never beside it. A map carrying no text under any tag counts as no value, so a required
 * member stating one fails its minimum cardinality, as if the value had been left out.
 *
 * **Negotiation**
 *
 * The tag-keyed map is the form a value is stored and submitted in. On retrieval a localised member is additionally
 * *coalesced* under language negotiation, at the same per-tag arity: the value may be retrieved as the negotiated
 * content alone (a bare string under a unique-tagged shape, otherwise the array of strings the selected tag carries),
 * and filtered by a plain string operand (a comparison, a text search or an option) matched against the negotiated
 * content under ordinary textual semantics. Submission never coalesces: it accepts the tag-keyed form alone.
 *
 * **Inheritance**
 *
 * Where a {@link resource!ResourceShape} extends the shapes it lists as `parents`, localised members are merged
 * according to the following rules. The *child* is the extending shape; the *parent* is the inherited one.
 *
 * | Field         | Override Rule                                                              |
 * | ------------- | -------------------------------------------------------------------------- |
 * | `kind`        | Cannot be overridden                                                       |
 * | `content`     | Merged under the {@link string!StringShape} inheritance rules              |
 * | `languageIn`  | Child may only drop accepted ranges                                        |
 * | `hasLanguage` | Child may only add required ranges                                         |
 * | `uniqueLang`  | Child may add but not drop; an inherited constraint always carries through |
 *
 * **Cross-field validation**
 *
 * - the merged `content` must be consistent, as a {@link string!StringShape} must
 * - every merged `hasLanguage` range must be matchable by some tag the merged `languageIn` admits
 *
 * @see {@link https://www.w3.org/TR/json-ld11/#language-maps JSON-LD 1.1 § 9.8 Language Maps}
 * @see {@link https://www.w3.org/TR/rdf11-concepts/#dfn-language-tagged-string RDF 1.1 § 3.3 Literals}
 */
export type DictionaryShape = DictionaryConstraints & {

	/**
	 * Discriminator identifying this as a dictionary shape.
	 *
	 * **Inheritance** — cannot be overridden.
	 */
	readonly kind: "dictionary"

	/**
	 * The shape every string is held to, whatever tag it is stated under.
	 *
	 * Admits the {@link string!StringShape | string shapes} stating no datatype, such as
	 * {@link string!string | string()}, {@link string!text | text()} and {@link string!markdown | markdown()}.
	 * Localised text is typed as an RDF language-tagged string, so a shape fixing a datatype of its own, like
	 * {@link string!date | date()} or {@link string!email | email()}, has no localised form.
	 *
	 * Length, pattern and enumeration constraints hold for each string separately, so an entry is held to them whatever
	 * language it is stated in. Required values are matched across the strings of every map, under any tag.
	 *
	 * **Inheritance** — merged under the {@link string!StringShape} inheritance rules.
	 */
	readonly content: StringShape<string, undefined>

}

/**
 * Constraints accepted by the {@link dictionary} shape factory.
 *
 * Bounds the languages a map may key its text by, the languages it must cover, and how many strings a tag carries. The
 * rules for each string belong to the content shape, the first argument of the {@link dictionary} factory.
 */
export type DictionaryConstraints = {

	/**
	 * Restricts every tag to a single string.
	 *
	 * When `true`, a tag carries a single string, so that a member stating several values spreads them across languages
	 * rather than stacking them under one. Fixes the arity the content is resolved at: a bare string under every tag
	 * where the constraint is stated, an array of strings under every tag otherwise.
	 *
	 * **Inheritance** — a child may add the constraint but not drop it: overriding a unique-tagged parent with a
	 * non-unique-tagged child is rejected.
	 *
	 * @defaultValue `undefined` (several strings admitted per tag)
	 *
	 * @see {@link https://www.w3.org/TR/shacl/#UniqueLangConstraintComponent SHACL § 4.4.5 sh:uniqueLang}
	 */
	readonly uniqueLang?: boolean

	/**
	 * Allowed language ranges.
	 *
	 * When specified, every tag the map is keyed by must match one of the given {@link TagRange} values under RFC 4647
	 * basic filtering. Each range is a basic language range (a sequence of subtags or the standalone `*` wildcard);
	 * extended ranges such as `en-*` are not accepted. Empty arrays are ignored. Language *tags*, which identify a
	 * language rather than select one, are described by {@link string!tag | tag} instead.
	 *
	 * **Inheritance** — child may only drop accepted ranges.
	 *
	 * @defaultValue `undefined` (no language constraint)
	 *
	 * @see {@link https://www.w3.org/TR/shacl/#LanguageInConstraintComponent SHACL § 4.4.4 sh:languageIn}
	 * @see {@link https://www.rfc-editor.org/rfc/rfc4647.html RFC 4647 - Matching of Language Tags}
	 */
	readonly languageIn?: readonly TagRange[]

	/**
	 * Required language ranges.
	 *
	 * When specified, every listed {@link TagRange} must be matched under RFC 4647 basic filtering by a tag carrying
	 * some content, so that `en` is satisfied by an `en-US` entry and `*` by any entry at all. Empty arrays are ignored.
	 *
	 * The constraint holds the entries of a map that is given and leaves presence to the member cardinality, so an
	 * optional member left out, or stating a map with no content, satisfies it. Ranges that no tag admitted by
	 * {@link languageIn} could match are rejected at build time, before any value is ever held to them.
	 *
	 * **Inheritance** — child may only add required ranges.
	 *
	 * > [!NOTE]
	 * > SHACL has no native equivalent: each range maps to a qualified value shape requiring one matching entry.
	 *
	 * @defaultValue `undefined` (no required languages)
	 *
	 * @see [SHACL § 4.7.3 sh:qualifiedValueShape][shacl-qvs]
	 * @see {@link https://www.rfc-editor.org/rfc/rfc4647.html RFC 4647 - Matching of Language Tags}
	 *
	 * [shacl-qvs]: https://www.w3.org/TR/shacl/#QualifiedValueShapeConstraintComponent
	 */
	readonly hasLanguage?: readonly TagRange[]

}


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Creates a dictionary shape.
 *
 * Contradictory constraints are rejected as the shape is built, so a shape that exists admits at least one value.
 *
 * @typeParam C The stated constraints
 *
 * @param content The shape every string is held to, stating no datatype of its own
 * @param constraints Optional shape {@link DictionaryConstraints constraints}
 *
 * @returns An immutable shape admitting the language maps whose text matches `content` and which the constraints
 *     bound, carrying a single string per tag where they state {@link DictionaryConstraints.uniqueLang | uniqueLang}
 *
 * @throws {@link @grafctory/core!TraceError | TraceError} Where the stated constraints contradict one another
 *
 * @example
 *
 * ```typescript
 * const label = required(dictionary(text(), { uniqueLang: true }));
 * const description = optional(dictionary(markdown(), { languageIn: ["en", "it"] }));
 * const keywords = multiple(dictionary(text(), { languageIn: ["en"] }));
 * ```
 */
export function dictionary<const C extends DictionaryConstraints = {}>(
	content: StringShape<string, undefined>,
	constraints?: C
): DictionaryShape & {

	/**
	 * Restricts every tag to a single string, exactly as stated.
	 *
	 * Carries the constraint at the value it was given rather than at the whole boolean domain, so that the content of
	 * a tag is typed at the arity the shape admits.
	 */
	readonly uniqueLang: C["uniqueLang"]

} {

	return assemble<C["uniqueLang"]>(content, constraints ?? {});

}
