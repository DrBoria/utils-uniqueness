"use strict";

// ── THE FOUR GROUPS, AND THE PROOF THAT SKIPPING THEM CANNOT LOSE A FINDING ──
//
// Every group turns what it compares into `Observation[]`; the decision-maker
// hands them to the generic engine. Nothing here scores anything.
//
// BEFORE any group runs, a pair is pruned only when it cannot reach the configured
// threshold even as a PERFECT copy. The bound uses the cheap per-side inventories
// every group can answer without aligning two trees:
//
//   n = Σ_rules max(l_r, r_r)          how many observations could exist at all
//   k = n                              a perfect copy makes every one of them valid
//   M = Σ_rules evidenceWeight_r × min(l_r, r_r)   the volume they could carry
//   C_max = validity(n, n) × (M / (M + m))^γ
//
// Every real observation set of the pair has `n' ≤ n` and mass `≤ M`, and the
// engine's confidence grows with both, so `C_max` is an upper bound. Similarity can
// never exceed 1, hence `score ≤ C_max`; if `C_max < threshold` the pair cannot
// match, and skipping the expensive alignment is a proof, not a guess.

import { decide } from "@md-code/utils/evidence/scoring";
import type { Observation, ScoringConfig } from "@md-code/utils/evidence/scoring";

import { CATEGORY, RULE, VOCABULARY } from "@md-code/utils-uniqueness/constants";
import { signatureObservations } from "@md-code/utils-uniqueness/matcher/signature";
import { occurrencesOf, rulesUsedBy, structureObservations } from "@md-code/utils-uniqueness/matcher/structure";
import { astAlign, leavesOf } from "@md-code/utils-uniqueness/matcher/tree";
import { controlFlowObservations, stepsOf } from "@md-code/utils-uniqueness/matcher/control-flow";

/** The parts of an entity the matchers read. */
interface EntityLike {
	tree?: { kind: string; start?: number; column?: number; children?: unknown[] } | null;
	signature?: { params?: unknown[]; returns?: { type?: unknown; values?: unknown[] } };
	names?: { name: string; kind: string; line?: number | null; [key: string]: unknown }[];
	name?: string;
	line?: number;
	partial?: boolean;
	controlFlow?: { sequence?: string[]; sequenceSites?: { kind: string; line?: number | null; column?: number | null }[] };
}

/** How many items of each rule one side could possibly offer. */
type Inventory = Record<string, number>;

const LABEL_KINDS = new Set(["param", "function"]);

const signatureCounts = (entity: EntityLike): Inventory => {
	const signature = entity?.signature;
	const declared = (entity?.names ?? []).filter((site) => !LABEL_KINDS.has(site.kind)).length;
	const words = String(entity?.name ?? "")
		.replace(/[^A-Za-z0-9]+/g, " ")
		.trim()
		.split(" ")
		.filter(Boolean).length;

	return {
		[RULE.ParamType]: signature?.params?.length ?? 0,
		[RULE.ReturnType]: signature?.returns?.type ? 1 : 0,
		[RULE.ReturnValue]: signature?.returns?.values?.length ?? 0,
		[RULE.DeclaredName]: declared,
		[RULE.NameWord]: words,
	};
};

const countOf = (sites: Map<string, readonly unknown[]>): Inventory =>
	Object.fromEntries([...sites.entries()].map(([rule, list]) => [rule, list.length]));
/** Every rule's item count on one side, without aligning anything. */
const inventoryOf = (entity: EntityLike): Inventory => {
	const structure = countOf(occurrencesOf(entity?.tree as never));
	const ast = leavesOf(entity?.tree as never).reduce<Inventory>((bag, leaf) => ({ ...bag, [leaf.rule]: (bag[leaf.rule] ?? 0) + 1 }), {});
	const steps = stepsOf(entity);
	const variables = steps.filter((step) => step.kind.startsWith("var:")).length;

	return {
		...signatureCounts(entity),
		...structure,
		...ast,
		[RULE.StepKind]: steps.length,
		[RULE.VarKeyword]: variables,
	};
};

/** The category a rule belongs to, read from the one vocabulary. */
const categoryOf = (rule: string): string =>
	Object.keys(VOCABULARY.rules).find((category) => (VOCABULARY.rules[category] ?? []).includes(rule)) ?? CATEGORY.Signature;

/**
 * The highest SCORE the pair could ever reach, computed from the inventories
 * alone — the same arithmetic the engine uses, category by category: every
 * category pays its OWN evidence penalty (`validity × volume` from its own
 * items), and the pair is the weighted sum of the categories. A category's mass
 * cannot cover another category's emptiness.
 * Per category: `n_c = Σ_rules max(l_r, r_r)` (how many observations could exist),
 * `k_c = n_c` (a perfect copy makes every one valid), `M_c = Σ_rules
 * evidenceWeight_r × min(l_r, r_r)` (the volume they could carry), and
 * `conf_c = validity(n_c, n_c) × (M_c / (M_c + m))^γ`. Similarity never exceeds
 * 1, so `score ≤ Σ_c weight_c × conf_c`; below the threshold the pair cannot
 * match, and skipping the expensive alignment is a proof, not a guess.
 */
const upperConfidence = (left: Inventory, right: Inventory, config: ScoringConfig): number => {
        const { alpha, beta, m, penaltyExponent } = config.confidence;
        const counts: Record<string, number> = {};
        const masses: Record<string, number> = {};
        for (const rule of Object.values(VOCABULARY.rules).flat()) {
                const one = left[rule] ?? 0;
                const two = right[rule] ?? 0;
                const category = categoryOf(rule);
                counts[category] = (counts[category] ?? 0) + Math.max(one, two);
                const weights = config.categories[category]?.rules[rule];
                masses[category] = (masses[category] ?? 0) + (weights?.evidenceWeight ?? 0) * Math.min(one, two);
        }
        let bound = 0;
        for (const [category, count] of Object.entries(counts)) {
                if (count === 0) continue;
                const mass = masses[category] ?? 0;
                const validity = (alpha + count) / (alpha + beta + count);
                const volume = m === 0 ? 1 : Math.pow(mass / (mass + m), penaltyExponent);
                bound += (config.categories[category]?.weight ?? 0) * validity * volume;
        }

        return bound;
};

/** Which rules a fragment actually uses — the canonical side is cut down to them. */
const restrictTo = (candidate: EntityLike): { readonly structure: ReadonlySet<string>; readonly ast: ReadonlySet<string> } | null => {
	if (candidate?.partial !== true) return null;
	const ast = new Set(leavesOf(candidate?.tree as never).map((leaf) => leaf.rule));

	return { structure: rulesUsedBy(candidate?.tree as never), ast };
};

/** Everything the pair produced: every observation, and the shared usages left out. */
interface Observed {
	observations: Observation[];
	excluded: string[];
}

/** Every observation of the pair, group by group. */
const observationsOf = (candidate: EntityLike, canon: EntityLike): Observed => {
	const restriction = restrictTo(candidate);
	const ast = astAlign(candidate?.tree as never, canon?.tree as never, restriction?.ast);

	return {
		observations: [
			...signatureObservations(candidate as never, canon as never),
			...structureObservations(candidate?.tree as never, canon?.tree as never, restriction?.structure),
			...ast.observations,
			...controlFlowObservations(candidate, canon),
		],
		excluded: ast.excluded,
	};
};

/** What the pairing is handed: whether the pair was pruned, the observations and the exclusions. */
interface Signals {
	pruned: boolean;
	observations: Observation[];
	excluded: readonly string[];
}

/** The production path: prove the pair cannot match before aligning anything. */
const matchSignals = (candidate: EntityLike, canon: EntityLike, config: ScoringConfig): Signals => {
	if (upperConfidence(inventoryOf(candidate), inventoryOf(canon), config) < config.threshold)
		return { pruned: true, observations: [], excluded: [] };
	const observed = observationsOf(candidate, canon);

	return { pruned: false, observations: observed.observations, excluded: observed.excluded };
};

/** THE ORACLE: every group, unconditionally — the parity tests compare against it. */
const matchSignalsReference = (candidate: EntityLike, canon: EntityLike, config: ScoringConfig): Signals => {
	const bound = upperConfidence(inventoryOf(candidate), inventoryOf(canon), config);
	void bound;
	const observed = observationsOf(candidate, canon);

	return { pruned: false, observations: observed.observations, excluded: observed.excluded };
};
export { categoryOf, inventoryOf, matchSignals, matchSignalsReference, observationsOf, upperConfidence, type EntityLike, type Signals };
export { decide };
export type { Observation, ScoringConfig };
