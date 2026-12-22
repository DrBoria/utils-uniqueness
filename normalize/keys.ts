"use strict";

// packages/utils-uniqueness/normalize/keys.ts — the ONE place the UU stream-2
// keys are produced (§2.6 step 3, uu-workflow 2.2). The keys are derived from
// the FINISHED projection (`UuRecordForm`) only: `uu:<category>:<view>:<name>`
// hashed through blake2b64.
// The tap calls this at write time and `reindexFromStream1` calls it at L2
// reindex time (zero TS parsing): one derivation path, never two.

import { entriesOf, type ReadonlyCounter } from "@md-code/utils/collection/counter";
import type { IrOrigin } from "@md-code/utils/normalize/ast";
import { blake2b64 } from "@md-code/utils/hash/layer-hash";

import type { UuConfig } from "../config/schema.js";
import type { SpecCategory } from "../index/spec.js";
import { KEY_PREFIX } from "../index/spec.js";

/** One posting: the hashed key string and how many times the form holds it. */
export interface UuPosting {
	readonly keyHash: bigint;
	readonly count: number;
}

/** One ELEMENT of a normalized view: its name (the counter's key) and the
 *  origin of the node it was written at (§5.0: every element carries its
 *  place, so a match can name the lines it matched). The parallel lists of
 *  `UuRecordForm`; the matchers pair them by name in source order. */
export interface UuAstElement {
	readonly name: string;
	readonly origin: IrOrigin;
}

/** The projection fields the UU keys are derived from — a subset of `UuRecordForm`. */
export interface UuKeyedForm {
	readonly signature: {
		readonly declaredName: string;
		readonly paramTypes: readonly string[];
		readonly returnType: string;
	};
	readonly structure: ReadonlyCounter;
	readonly ast: {
		readonly calls: ReadonlyCounter;
		readonly operators: ReadonlyCounter;
		readonly literals: ReadonlyCounter;
	};
	readonly controlFlow: {
		readonly steps: readonly string[];
	};
}

interface UuKeyBucket {
	readonly category: SpecCategory;
	readonly view: string;
	readonly name: string;
	count: number;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is readonly string[] =>
	Array.isArray(value) && (value as readonly unknown[]).every((entry) => typeof entry === "string");

const isNumberRecord = (value: unknown): value is ReadonlyCounter =>
	isRecord(value) && Object.values(value).every((count) => typeof count === "number");

const isKeyedForm = (value: unknown): value is UuKeyedForm => {
	if (!isRecord(value)) return false;
	const signature = value["signature"];
	if (!isRecord(signature)) return false;
	if (typeof signature["declaredName"] !== "string" || typeof signature["returnType"] !== "string") return false;
	if (!isStringArray(signature["paramTypes"])) return false;
	if (!isNumberRecord(value["structure"])) return false;
	const ast = value["ast"];
	if (!isRecord(ast)) return false;
	if (!isNumberRecord(ast["calls"]) || !isNumberRecord(ast["operators"]) || !isNumberRecord(ast["literals"])) {
		return false;
	}
	const controlFlow = value["controlFlow"];
	return isRecord(controlFlow) && isStringArray(controlFlow["steps"]);
};

/** The key strings in their document form (uu-workflow 2.2), without names. */
const keyString = (category: SpecCategory, view: string, name: string): string =>
	`${KEY_PREFIX[category]}:${view}:${name}`;

/** One posted key: category, view, name, count. */
const pushKey = (list: UuKeyBucket[], category: SpecCategory, view: string, name: string): void => {
	const existing = list.find((key) => key.category === category && key.view === view && key.name === name);
	if (existing !== undefined) existing.count += 1;
	else list.push({ category, view, name, count: 1 });
};

const sortedEntries = (counter: ReadonlyCounter): readonly (readonly [string, number])[] =>
	[...entriesOf(counter)].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));

/** Post every occurrence of every name of a multiset under one (category, view). */
const pushMultiset = (
	list: UuKeyBucket[],
	category: SpecCategory,
	view: string,
	multiset: ReadonlyCounter,
): void => {
	for (const [name, count] of sortedEntries(multiset)) {
		for (let index = 0; index < count; index += 1) pushKey(list, category, view, name);
	}
};

/**
 * Derive the UU stream-2 postings from the finished projection (a decoded
 * `UuRecordForm`): the signature keys, the normal-form structure kinds, the AST
 * leaves and the control-flow steps.
 */
export const uuPostingsOfForm = (form: unknown, _config: UuConfig): readonly UuPosting[] => {
	if (!isKeyedForm(form)) {
		throw new Error("uuPostingsOfForm: the form is not a UU record projection");
	}
	const keys: UuKeyBucket[] = [];
	pushKey(keys, "sig", "name", form.signature.declaredName);
	for (const paramType of form.signature.paramTypes) {
		if (paramType !== "") pushKey(keys, "sig", "paramType", paramType);
	}
	if (form.signature.returnType !== "") pushKey(keys, "sig", "returnType", form.signature.returnType);
	pushMultiset(keys, "structure", "kind", form.structure);
	pushMultiset(keys, "ast", "call", form.ast.calls);
	pushMultiset(keys, "ast", "operator", form.ast.operators);
	pushMultiset(keys, "ast", "literal", form.ast.literals);
	for (const step of form.controlFlow.steps) pushKey(keys, "cf", "step", step);
	return keys.map((key) => ({ keyHash: blake2b64(keyString(key.category, key.view, key.name)), count: key.count }));
};
