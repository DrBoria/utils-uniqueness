"use strict";

// packages/utils-uniqueness/matcher/ast.ts — ast category only (§4.3, §4.5).
//
// What is compared: the named leaves — calls, operators, literals, identifiers.
// Four rules: callTargetName, operator, literalValue, identifierShape (§4.3
// table; memberProperty belongs to the entity side, not to a function body).
// The pairing is per ELEMENT (§5.0: one observation per element, not one per
// key): the tap carries parallel element lists — one element per counter entry,
// in document order, each with its origin (§5.0 «Место наблюдение») — and the
// matcher pairs equal elements by name in source order. Each pair is a `match`
// with x = 1 carrying BOTH sides' places; a surplus is a `mismatch` with x = 0
// carrying the side the element is on. The counters themselves are untouched
// (L2 reads them): the elements are READ here, the counts stay over there.

import type { ReadonlyCounter } from "@md-code/utils/collection/counter";
import type { Observation } from "@md-code/utils/evidence/scoring";
import { observed, placeOf } from "@md-code/utils/evidence/scoring";
import type { UuAstElement } from "../normalize/keys";

const CATEGORY = "ast";

interface Ast {
	readonly calls: ReadonlyCounter;
	readonly operators: ReadonlyCounter;
	readonly literals: ReadonlyCounter;
	readonly identifiers: ReadonlyCounter;
}

interface AstElements {
	readonly calls: readonly UuAstElement[];
	readonly operators: readonly UuAstElement[];
	readonly literals: readonly UuAstElement[];
	readonly identifiers: readonly UuAstElement[];
}

interface AstViews {
	readonly ast?: Ast;
	readonly astElements?: AstElements;
}

/** One rule's element comparison (§5.0: per element, not per key). Equal
 * elements pair in source order, min(a,b) pairs → `match` with x = 1 and both
 * origins; each surplus → `mismatch` with x = 0 and the origin of its side. */
const compareElements = (
	ruleName: string,
	lefts: readonly UuAstElement[],
	rights: readonly UuAstElement[],
	out: Observation[],
): void => {
	const usedRight = new Array<boolean>(rights.length).fill(false);
	for (const left of lefts) {
		const index = rights.findIndex((candidate, position) => !usedRight[position] && candidate.name === left.name);
		if (index < 0) {
			out.push(observed(CATEGORY, ruleName, "mismatch", 0, left.name, { a: placeOf(left.origin) }));
			continue;
		}
		usedRight[index] = true;
		const right = rights[index]!;
		out.push(observed(CATEGORY, ruleName, "match", 1, left.name, {
			a: placeOf(left.origin),
			b: placeOf(right.origin),
		}));
	}
	for (let position = 0; position < rights.length; position += 1) {
		if (usedRight[position]) continue;
		const right = rights[position]!;
		out.push(observed(CATEGORY, ruleName, "mismatch", 0, right.name, { b: placeOf(right.origin) }));
	}
};

const matchAst = (
	leftForms: readonly { readonly ast?: Ast }[],
	rightForms: readonly { readonly ast?: Ast }[]
): readonly Observation[] => {
	const leftAst = leftForms[0]?.ast;
	const rightAst = rightForms[0]?.ast;
	const leftElements = (leftForms[0] as AstViews | undefined)?.astElements;
	const rightElements = (rightForms[0] as AstViews | undefined)?.astElements;

	if (leftAst === undefined || rightAst === undefined) {
		return [observed(CATEGORY, "ast", "unavailable", 0)];
	}
	// Without the element lists there is no place to carry — the pair gets no
	// observation, not a placeless one (§3.2 rule 3 rejects a placeless match).
	if (leftElements === undefined || rightElements === undefined) {
		return [observed(CATEGORY, "ast", "unavailable", 0)];
	}

	const out: Observation[] = [];

	compareElements("callTargetName", leftElements.calls, rightElements.calls, out);
	compareElements("operator", leftElements.operators, rightElements.operators, out);
	compareElements("literalValue", leftElements.literals, rightElements.literals, out);
	compareElements("identifierShape", leftElements.identifiers, rightElements.identifiers, out);

	return out.length === 0 ? [observed(CATEGORY, "empty", "notApplicable", 0)] : out;
};

export { matchAst };
