"use strict";

// ── GROUP 2 · STRUCTURE — how many constructs of each kind ──────────────────
//
// The question is HOW MANY, not "does it have": five calls against eight is a
// weaker match than five against five, and a body with one branch is not the
// shape of a body with three. Nothing here looks at the order (that is control
// flow), at the names, or at what the calls do.
//
// THE FORM CARRIES MULTISETS, NOT TREES (§2.3). The normalizer walked the body
// and stored its unigram multiset (`unigrams`: node kind → count). This group
// reads THAT — it maps the counted kinds to the structure rules they count and
// pairs the counts, kind by kind. It never parses or walks a tree.
//
// One observation per paired occurrence: the shared share of a rule is a `match`
// (x = 1) and every surplus occurrence is a `mismatch` (it was compared, the other
// side simply has no construct of that kind left). The correlation key is the rule
// itself, so repeated agreement inside one rule is one habit for the volume
// arithmetic.

import { CATEGORY, EVIDENCE_STATE, STRUCTURE_RULE_OF } from "@md-code/utils-uniqueness/constants";
import type { Observation } from "@md-code/utils/evidence/scoring";

/** One side's structure counts: rule → how many constructs of that rule it holds. */
const structureCounts = (candidate: { readonly unigrams?: Readonly<Record<string, number>> }): Map<string, number> => {
	const counts = new Map<string, number>();
	for (const [kind, count] of Object.entries(candidate?.unigrams ?? {})) {
		const rule = STRUCTURE_RULE_OF[kind];
		if (rule === undefined) continue;
		counts.set(rule, (counts.get(rule) ?? 0) + count);
	}

	return counts;
};

/** The rules a side actually holds: its own constructs are the comparison universe. */
const rulesUsedBy = (candidate: { readonly unigrams?: Readonly<Record<string, number>> }): ReadonlySet<string> => new Set(structureCounts(candidate).keys());

/**
 * The structure observations of one pair, computed over the multisets the form
 * carries. `universe` — when given — restricts the canonical side to the rules a
 * fragment has: the canonical function's OTHER constructs lie outside the
 * fragment, so their absence there is no refutation.
 */
const structureObservations = (
	app: { readonly unigrams?: Readonly<Record<string, number>> },
	canon: { readonly unigrams?: Readonly<Record<string, number>> },
	universe?: ReadonlySet<string>,
): Observation[] => {
	const left = structureCounts(app);
	const right = structureCounts(canon);
	const rules = universe ? new Set(left.keys()) : new Set([...left.keys(), ...right.keys()]);
	const out: Observation[] = [];

	for (const rule of rules) {
		const one = left.get(rule) ?? 0;
		const two = right.get(rule) ?? 0;
		const shared = Math.min(one, two);
		const surplus = Math.abs(one - two);
		for (let index = 0; index < shared; index += 1) {
			out.push({ category: CATEGORY.Structure, rule, state: EVIDENCE_STATE.Match, x: 1, correlationKey: `${rule}:${index}` });
		}
		for (let index = 0; index < surplus; index += 1) {
			out.push({ category: CATEGORY.Structure, rule, state: EVIDENCE_STATE.Mismatch, x: 0, correlationKey: `${rule}:${index}` });
		}
	}

	return out;
};

export { rulesUsedBy, structureCounts, structureObservations };
