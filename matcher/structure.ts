"use strict";

// ── GROUP 2 · STRUCTURE — how many constructs of each kind ──────────────────
//
// The question is HOW MANY, not "does it have": five calls against eight is a
// weaker match than five against five, and a body with one branch is not the
// shape of a body with three. Nothing here looks at the order (that is control
// flow), at the names, or at what the calls do.
//
// ONE OBSERVATION PER CONSTRUCT OCCURRENCE, paired in source order: the
// occurrences of a kind on both sides are put against each other one by one, the
// paired ones are `match`, and every surplus occurrence is a `mismatch` (it WAS
// compared — the other side simply has no construct of that kind left).
// The correlation group is the LINE the construct sits on, so repeated constructs
// on one line are one habit for the volume arithmetic.
//
// A construct that names a declaration BOTH sides merely use is a usage, not a copy: its observation is `notApplicable` (the same rule as in `ast`).

import { CATEGORY, RULE, EVIDENCE_STATE, STRUCTURE_RULE_OF } from "@md-code/utils-uniqueness/constants";
import { usageKey } from "@md-code/utils-uniqueness/entities/tree/usage";
import type { UsageIdentity } from "@md-code/utils-uniqueness/entities/tree/usage";
import type { Observation } from "@md-code/utils/evidence/scoring";

interface ConstructNode {
	kind: string;
	start?: number;
	column?: number;
	children?: ConstructNode[];
	/** WHICH declaration a call / JSX tag stands for, when the parser resolved it. */
	usage?: UsageIdentity | null;
}

/** One occurrence of a construct: where it is written, and the declaration it names. */
interface Site {
	line: number;
	column: number;
	/** The declaration the construct names, when the parser resolved one; `null` otherwise. */
	usage: string | null;
}

/** The occurrences of every counted construct kind, rule by rule. */
const occurrencesOf = (tree: ConstructNode | null | undefined, into = new Map<string, Site[]>()): Map<string, Site[]> => {
	if (!tree) return into;
	const ruleId = STRUCTURE_RULE_OF[tree.kind];
	if (ruleId !== undefined) {
		const sites = into.get(ruleId) ?? [];
		sites.push({
			line: typeof tree.start === "number" ? tree.start : 0,
			column: typeof tree.column === "number" ? tree.column : 0,
			usage: usageKey(tree.usage),
		});
		into.set(ruleId, sites);
	}
	for (const child of tree.children ?? []) occurrencesOf(child, into);

	return into;
};

/** The rules a fragment actually uses: its own constructs are the comparison universe. */
const rulesUsedBy = (tree: ConstructNode | null | undefined): ReadonlySet<string> => new Set(occurrencesOf(tree).keys());

/**
 * The structure observations of one pair. `universe` — when given — restricts the
 * canonical side to the kinds a fragment has: the canonical function's OTHER
 * constructs lie outside the fragment, so their absence there is no refutation.
 */
const structureObservations = (candidate: ConstructNode | null | undefined, canon: ConstructNode | null | undefined, universe?: ReadonlySet<string>): Observation[] => {
	const left = occurrencesOf(candidate);
	const right = occurrencesOf(canon);
	const out: Observation[] = [];
	const rules = universe ? new Set(left.keys()) : new Set([...left.keys(), ...right.keys()]);
	for (const rule of rules) {
		const one = left.get(rule) ?? [];
		const two = right.get(rule) ?? [];
		const width = Math.max(one.length, two.length);
		for (let index = 0; index < width; index += 1) {
			const site = one[index] ?? two[index];
			const paired = index < one.length && index < two.length;
			const leftSite = one[index];
			const rightSite = two[index];
			// A construct both sides merely USE names one declaration: a dependency, not a
			// copy, so the observation is left out of the score and of the evidence volume.
			// A usage present on one side only stays a plain mismatch — a real difference.
			// A BUILT-IN both sides call (`Object.keys`, `.sort()`) is not excluded: how many
			// calls a body makes is its shape, and every project has those built-ins.
			const sharedUsage =
				paired &&
				leftSite !== undefined &&
				rightSite !== undefined &&
				leftSite.usage !== null &&
				leftSite.usage === rightSite.usage &&
				!leftSite.usage.startsWith("builtin:");
			if (sharedUsage) {
				out.push({
					category: CATEGORY.Structure,
					rule,
					state: EVIDENCE_STATE.NotApplicable,
					correlationKey: String(site?.line ?? 0),
					at: site?.column ?? 0,
				});
				continue;
			}
			out.push({
				category: CATEGORY.Structure,
				rule,
				state: paired ? EVIDENCE_STATE.Match : EVIDENCE_STATE.Mismatch,
				x: paired ? 1 : 0,
				correlationKey: String(site?.line ?? 0),
				at: site?.column ?? 0,
			});
		}
	}

	return out;
};

export { occurrencesOf, rulesUsedBy, structureObservations, RULE };
