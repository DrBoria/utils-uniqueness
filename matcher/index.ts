"use strict";

// ── MATCHERS · one pair, one list of observations ───────────────────────────
//
// Four groups, one per category of the engine's vocabulary. Each says WHAT was
// compared (an `Observation[]`); none of them scores, gates or decides. The
// verdict belongs to `@md-code/utils/evidence/scoring` alone.
//
// BEFORE any group runs, a pair is pruned only when it cannot reach the
// configured threshold even as a PERFECT copy. The bound uses the cheap per-side
// inventories every group can answer without aligning two trees.

import { decide } from "@md-code/utils/evidence/scoring";
import type { Observation, ScoringConfig } from "@md-code/utils/evidence/scoring";

import { CATEGORY, RULE, VOCABULARY } from "@md-code/utils-uniqueness/constants";
import type { Candidate, NormalizedNode } from "@md-code/utils-uniqueness/normalizer/candidate";
import type { Pair } from "@md-code/utils-uniqueness/filter";
import { signatureObservations } from "./signature";
import { rulesUsedBy, structureCounts, structureObservations } from "./structure";
import { astAlign, leafCountsOf } from "./tree";
import { controlFlowObservations, stepsOf } from "./control-flow";

/** How many items of each rule one side could possibly offer. */
type Inventory = Record<string, number>;

const signatureCounts = (candidate: Candidate): Inventory => {
	const signature = candidate.signature;

	return {
		[RULE.ParamType]: signature.params.length,
		[RULE.ReturnType]: signature.returns.type !== "" && signature.returns.type !== "?" ? 1 : 0,
		[RULE.ReturnValue]: signature.returns.values.length,
	};
};

/** Every rule's item count on one side, WITHOUT aligning anything: read the form's multisets. */
const inventoryOf = (candidate: Candidate): Inventory => {
	const structure = Object.fromEntries(structureCounts(candidate));
	const ast = Object.fromEntries(leafCountsOf(candidate));
	const steps = stepsOf(candidate);
	const variables = steps.filter((step) => step.startsWith("var:")).length;

	return {
		...signatureCounts(candidate),
		...structure,
		...ast,
		[RULE.StepKind]: steps.length,
		[RULE.VarKeyword]: variables,
	};
};

/** The category a rule belongs to, read from the one vocabulary. */
const categoryOf = (rule: string): string =>
	Object.keys(VOCABULARY.rules).find((category) => VOCABULARY.rules[category].includes(rule)) ?? CATEGORY.Signature;

/**
 * The highest score the pair could ever reach, computed from the inventories
 * alone: every category pays its own evidence penalty, and the pair is the
 * weighted sum of the categories.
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
const restrictTo = (candidate: Candidate): { readonly structure: ReadonlySet<string> } | null => {
	if (!candidate.partial) return null;

	return { structure: rulesUsedBy(candidate) };
};

/** Everything the pair produced: every observation, and the shared usages left out. */
interface Observed {
	readonly observations: Observation[];
	readonly excluded: string[];
}

const observationsOf = (candidate: Candidate, canon: Candidate): Observed => {
	const restriction = restrictTo(candidate);
	const ast = astAlign(candidate, canon);

	return {
		observations: [
			...signatureObservations(candidate, canon),
			...structureObservations(candidate, canon, restriction?.structure),
			...ast.observations,
			...controlFlowObservations(candidate, canon),
		],
		excluded: ast.excluded,
	};
};

/** One pair the matchers read: the observations, and whether the prune proved it cannot match. */
export interface PairMatch {
	readonly pair: Pair;
	readonly observations: readonly Observation[];
	readonly excluded: readonly string[];
	readonly pruned: boolean;
}

/** Prove the pair cannot match before aligning anything, then produce the observations. */
const matchPair = (pair: Pair, config: ScoringConfig): PairMatch => {
	if (upperConfidence(inventoryOf(pair.app), inventoryOf(pair.canon), config) < config.threshold) {
		return { pair, observations: [], excluded: [], pruned: true };
	}
	const observed = observationsOf(pair.app, pair.canon);

	return { pair, observations: observed.observations, excluded: observed.excluded, pruned: false };
};

/** Every pair the filter let through, put to the four groups. */
const matchPairs = (pairs: readonly Pair[], config: ScoringConfig): PairMatch[] => pairs.map((pair) => matchPair(pair, config));

export { categoryOf, decide, inventoryOf, matchPair, matchPairs, observationsOf, upperConfidence };
export type { Observation, ScoringConfig };
export type { NormalizedNode };
