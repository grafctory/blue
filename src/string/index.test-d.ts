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

import { xsd } from "@grafctory/core/datatype";
import { describe, expectTypeOf, test } from "vitest";
import { type State } from "../value/index.js";
import { multiple, optional, required, resource } from "../resource/index.js";
import { union } from "../union/index.js";
import {
	base64,
	date,
	duration,
	email,
	hex,
	instant,
	iri,
	markdown,
	phone,
	type StringShape,
	string,
	tag,
	text,
	time,
	timestamp,
	url,
	year
} from "./index.js";


describe("string", () => {

	test("string → StringShape without datatype", async () => {

		expectTypeOf(string()).toEqualTypeOf<StringShape<string, undefined>>();

	});

	test("string → StringShape with the stated datatype", async () => {

		expectTypeOf(string({ datatype: xsd.date })).toEqualTypeOf<StringShape<string, typeof xsd.date>>();

	});

	test("text → StringShape without datatype", async () => {

		expectTypeOf(text()).toEqualTypeOf<StringShape<string, undefined>>();

	});

	test("markdown → StringShape without datatype", async () => {

		expectTypeOf(markdown()).toEqualTypeOf<StringShape<string, undefined>>();

	});

	test("email → StringShape", async () => {

		expectTypeOf(email()).toEqualTypeOf<StringShape>();

	});

	test("phone → StringShape", async () => {

		expectTypeOf(phone()).toEqualTypeOf<StringShape>();

	});

	test("iri → StringShape", async () => {

		expectTypeOf(iri()).toEqualTypeOf<StringShape>();

	});

	test("url → StringShape", async () => {

		expectTypeOf(url()).toEqualTypeOf<StringShape>();

	});

	test("tag → StringShape", async () => {

		expectTypeOf(tag()).toEqualTypeOf<StringShape>();

	});

	test("year → StringShape", async () => {

		expectTypeOf(year()).toEqualTypeOf<StringShape>();

	});

	test("date → StringShape", async () => {

		expectTypeOf(date()).toEqualTypeOf<StringShape>();

	});

	test("time → StringShape", async () => {

		expectTypeOf(time()).toEqualTypeOf<StringShape>();

	});

	test("instant → StringShape", async () => {

		expectTypeOf(instant()).toEqualTypeOf<StringShape>();

	});

	test("timestamp → StringShape", async () => {

		expectTypeOf(timestamp()).toEqualTypeOf<StringShape>();

	});

	test("duration → StringShape", async () => {

		expectTypeOf(duration()).toEqualTypeOf<StringShape>();

	});

	test("enumerated year → admitted values", async () => {

		const shape = year({ in: ["2026", "2027"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"2026" | "2027">();

	});

	test("enumerated date → admitted values", async () => {

		const shape = date({ in: ["2026-01-01", "2026-12-31"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"2026-01-01" | "2026-12-31">();

	});

	test("enumerated time → admitted values", async () => {

		const shape = time({ in: ["09:00:00", "17:00:00"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"09:00:00" | "17:00:00">();

	});

	test("enumerated instant → admitted values", async () => {

		const shape = instant({ in: ["2026-01-01T09:00:00Z", "2026-01-01T17:00:00Z"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"2026-01-01T09:00:00Z" | "2026-01-01T17:00:00Z">();

	});

	test("enumerated timestamp → admitted values", async () => {

		const shape = timestamp({ in: ["2026-01-01T09:00:00.000Z", "2026-01-01T17:00:00.000Z"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"2026-01-01T09:00:00.000Z" | "2026-01-01T17:00:00.000Z">();

	});

	test("enumerated duration → admitted values", async () => {

		const shape = duration({ in: ["PT1H", "PT8H"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"PT1H" | "PT8H">();

	});

	test("hex → StringShape", async () => {

		expectTypeOf(hex()).toEqualTypeOf<StringShape>();

	});

	test("enumerated hex → admitted values", async () => {

		const shape = hex({ in: ["00", "FF"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"00" | "FF">();

	});

	test("base64 → StringShape", async () => {

		expectTypeOf(base64()).toEqualTypeOf<StringShape>();

	});

	test("enumerated base64 → admitted values", async () => {

		const shape = base64({ in: ["SGVsbG8="] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"SGVsbG8=">();

	});

	test("StringShape → string", async () => {

		expectTypeOf<State<StringShape>>().toEqualTypeOf<string>();

	});

	test("enumerated StringShape → admitted values", async () => {

		const shape = string({ in: ["active", "closed"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"active" | "closed">();

	});

	test("bare value → admitted value", async () => {

		const shape = string("active");

		expectTypeOf(shape).toEqualTypeOf<StringShape<"active", undefined>>();
		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"active">();

	});

	test("bare values → admitted values", async () => {

		const shape = string("active", "closed");

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"active" | "closed">();

	});

	test("unenumerated bare values → string", async () => {

		const values: readonly string[] = ["active", "closed"];
		const shape = string(...values);

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<string>();

	});

	test("enumerated shorthand → admitted values", async () => {

		const shape = tag({ in: ["en", "it"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"en" | "it">();

	});

	test("open StringShape → string", async () => {

		const shape = string({ minLength: 1, pattern: /^\S+$/ });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<string>();

	});

	test("empty enumeration → string", async () => {

		const shape = string({ in: [] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<string>();

	});

	test("unenumerated values → string", async () => {

		const values: readonly string[] = ["active", "closed"];
		const shape = string({ in: values });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<string>();

	});

	test("stated values → admitted values", async () => {

		const values: readonly ("active" | "closed")[] = ["active", "closed"];
		const shape = string({ in: values });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"active" | "closed">();

	});

	test("enumerated shape → open constraints", async () => {

		const shape = string({ in: ["active", "closed"], minLength: 1 });

		expectTypeOf(shape.minLength).toEqualTypeOf<undefined | number>();

	});

	test("built shape → pattern source", async () => {

		const shape = string({ pattern: /^\S+$/ });

		expectTypeOf(shape.pattern).toEqualTypeOf<undefined | string>();

	});

	test("refuses a narrowing claim outside the constraints", async () => {

		// @ts-expect-error - the state is stated through the constraints, not on its own
		const shape = string<"active" | "closed">();

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<string>();

	});

	test("refuses values the enumeration omits", async () => {

		// @ts-expect-error - the stated enumeration doesn't admit the supplied values
		const shape = string<{ readonly in: readonly ["active", "closed"] }>({ in: ["active"] });

		expectTypeOf<State<typeof shape>>().toEqualTypeOf<"active" | "closed">();

	});

});

describe("members", () => {

	const Ticket = resource({
		title: required(text()),
		status: optional(string({ in: ["open", "closed"] })),
		labels: multiple(tag({ in: ["en", "it"] })),
		opened: optional(instant())
	});

	test("carries the admitted values through cardinality", async () => {

		expectTypeOf<State<typeof Ticket>["title"]>().toEqualTypeOf<string>();
		expectTypeOf<State<typeof Ticket>["status"]>().toEqualTypeOf<undefined | "open" | "closed">();
		expectTypeOf<State<typeof Ticket>["labels"]>().toEqualTypeOf<undefined | readonly ("en" | "it")[]>();
		expectTypeOf<State<typeof Ticket>["opened"]>().toEqualTypeOf<undefined | string>();

	});

	test("carries the admitted values through inheritance", async () => {

		const Open = resource(Ticket, { status: required(string({ in: ["open"] })) });

		expectTypeOf<State<typeof Open>["status"]>().toEqualTypeOf<"open">();

	});

});

describe("tagged unions", () => {

	const Ticket = union(
		resource({ status: required(string({ in: ["open"] })), opened: required(instant()) }),
		resource({ status: required(string({ in: ["closed"] })), closed: required(instant()) })
	);

	type Value = State<typeof Ticket>

	test("tags each alternative with the value it admits", async () => {

		expectTypeOf<Value["status"]>().toEqualTypeOf<"open" | "closed">();

	});

	test("singles out an alternative by its tag", async () => {

		expectTypeOf<Extract<Value, { status: "closed" }>>().toEqualTypeOf<{

			readonly status: "closed",
			readonly closed: string

		}>();

	});

});
