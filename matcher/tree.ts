"use strict";

// ── GROUP 3 · AST — the NAMED LEAVES inside the body ────────────────────────
//
// Not the shape (structure) and not the order (control flow): the names and the
// values written inside the body. The §2.3 form carries the UNIGRAM MULTISET of
// AST nodes (`unigrams`: node kind → count) AND the named-leaf multiset
// (`leaves`: `kind:label` → count) — the ast rules ARE that vocabulary, read
// through `AST_RULE_OF`: a `call`/`new` is a CallTargetName, a `bin`/`unary`
// an Operator, a `member` a MemberProperty, a `lit` a LiteralValue, an `ident`
// an IdentifierShape, a `prop` an ObjectKey, a `jsx` a JsxTagName, a `jsx-attr`
// a JsxAttributeName.
//
// THE FORM CARRIES MULTISETS, NOT TREES (§2.3). The matcher reads the multiset
// — it never parses or walks a tree. A leaf is told apart by its name: a
// function that calls `find` and a function that calls `filter` are identical
// in shape but different in what they NAME, and the named-leaf bag — `call:find`
// and `call:filter` — carries exactly that difference.
//
// CORRELATION IS PER OCCURRENCE, NOT PER RULE KIND. The k-th observation under
// one name decays inside its own group (`kind:label`); a different name is a
// different group that counts at full strength. A use-kind leaf whose resolved
// declaration BOTH sides merely use is a dependency, not a copy, so its
// observation becomes `notApplicable` (the form's `usages` name the declaration;
// the readable name is collected in `excluded`).

import { AST_RULE_OF, CATEGORY, EVIDENCE_STATE } from "@md-code/utils-uniqueness/constants";
import { usageLabel } from "@md-code/utils-uniqueness/normalizer/usage";
import type { UsageIdentity } from "@md-code/utils-uniqueness/normalizer/usage";
import type { Observation } from "@md-code/utils/evidence/scoring";
import { scoreCategory } from "@md-code/utils/evidence/scoring";
import { RUBRIC } from "@md-code/utils-uniqueness/config/defaults";

/** The separator between a leaf's kind and its name in the `kind:label` bag. */
const LEAF_SEPARATOR = ":";

/** One side's leaf counts: ast rule → how many leaves of that rule it holds. */
const leafCountsOf = (candidate: { readonly leaves?: Readonly<Record<string, number>> }): Map<string, number> => {
	const out = new Map<string, number>();
	for (const [key, count] of Object.entries(candidate?.leaves ?? {})) {
		const rule = AST_RULE_OF[leafKindOf(key)];
		if (rule === undefined) continue;
		out.set(rule, (out.get(rule) ?? 0) + count);
	}

	return out;
};

/** The part of a `kind:label` leaf key before its first separator. */
const leafKindOf = (key: string): string => key.slice(0, key.indexOf(LEAF_SEPARATOR));

/** The part of a `kind:label` leaf key after its first separator — the name. */
const leafLabelOf = (key: string): string => key.slice(key.indexOf(LEAF_SEPARATOR) + 1);

/** The kinds whose leaf IS a use: its label names a declaration the body merely
 * references (a call / `new` target, a JSX tag), never a construct it declares. */
const USE_KINDS: ReadonlySet<string> = new Set(["call", "new", "jsx"]);

/** The resolved declarations one side USES, as the readable names a leaf names. */
const usedNamesOf = (candidate: { readonly usages?: readonly UsageIdentity[] }): Set<string> =>
	new Set((candidate?.usages ?? []).map((usage) => usageLabel(usage)));

/** One alignment of a pair: what was compared, and what was left out as shared
 * usage. */
interface AstAlignment {
	observations: Observation[];
	/** Readable names of the shared usages whose observations became
	 * `notApplicable`. */
	excluded: string[];
}

/**
 * Every ast observation of one pair, computed over the named-leaf multiset the
 * form carries. Each leaf occurrence is ONE observation, correlated under its
 * own name (the `kind:label` key the form stores it under): repeated agreement
 * on one name is one habit that decays, while a different name is a different
 * habit that counts. A use-kind leaf whose name BOTH sides merely use (their
 * resolved `usages` name the same foreign declaration) is a dependency, not a
 * copy: its observation becomes `notApplicable`. Every other leaf is a plain
 * match or mismatch.
 */
const astAlign = (
	app: { readonly leaves?: Readonly<Record<string, number>>; readonly usages?: readonly UsageIdentity[] },
	canon: { readonly leaves?: Readonly<Record<string, number>>; readonly usages?: readonly UsageIdentity[] },
): AstAlignment => {
	const left = new Map(Object.entries(app.leaves ?? {}));
	const right = new Map(Object.entries(canon.leaves ?? {}));
	const sharedNames = intersectionOf(usedNamesOf(app), usedNamesOf(canon));
	const excluded = new Set<string>();
	const out: Observation[] = [];

	for (const key of unionOf(left.keys(), right.keys())) {
		const rule = AST_RULE_OF[leafKindOf(key)];
		if (rule === undefined) continue;

		const one = left.get(key) ?? 0;
		const two = right.get(key) ?? 0;
		const shared = Math.min(one, two);
		const surplus = Math.abs(one - two);
		const label = leafLabelOf(key);
		// A use-kind leaf whose name BOTH sides merely use (a foreign declaration,
		// never a copy of one) drops out of the evidence for that name — and that
		// name is what the verdict prints as the dependency it was skipped for.
		const dependency = USE_KINDS.has(leafKindOf(key)) && sharedNames.has(label);

		for (let index = 0; index < shared; index += 1) {
			if (dependency) {
				excluded.add(label);
				out.push({ category: CATEGORY.Ast, rule, state: EVIDENCE_STATE.NotApplicable, correlationKey: key, at: 0 });
				continue;
			}
			out.push({ category: CATEGORY.Ast, rule, state: EVIDENCE_STATE.Match, x: 1, correlationKey: key, at: 0 });
		}
		for (let index = 0; index < surplus; index += 1) {
			out.push({ category: CATEGORY.Ast, rule, state: EVIDENCE_STATE.Mismatch, x: 0, correlationKey: key, at: 0 });
		}
	}

	return { observations: out, excluded: [...excluded].sort() };
};

const unionOf = <T>(left: Iterable<T>, right: Iterable<T>): Set<T> => new Set([...left, ...right]);

const intersectionOf = <T>(left: ReadonlySet<T>, right: ReadonlySet<T>): Set<T> => new Set([...left].filter((item) => right.has(item)));

/** Every ast observation of one pair (the alignment without its bookkeeping). */
const astObservations = (
	app: { readonly leaves?: Readonly<Record<string, number>>; readonly usages?: readonly UsageIdentity[] },
	canon: { readonly leaves?: Readonly<Record<string, number>>; readonly usages?: readonly UsageIdentity[] },
): Observation[] => astAlign(app, canon).observations;

/**
 * The ast category of one pair, scored by the engine over the leaf multiset the
 * form carries — the report reads this number, the decision reads the same, so
 * the two never disagree.
 */
const matchAst = (
	app: { readonly leaves?: Readonly<Record<string, number>>; readonly usages?: readonly UsageIdentity[] },
	canon: { readonly leaves?: Readonly<Record<string, number>>; readonly usages?: readonly UsageIdentity[] },
): { score: number } => ({
	score: scoreCategory(astObservations(app, canon), CATEGORY.Ast, RUBRIC).score,
});

export { astAlign, astObservations, leafCountsOf, matchAst, type AstAlignment };