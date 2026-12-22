"use strict";

// packages/utils-uniqueness/matcher/control-flow.ts — control-flow category only (§4.4).
//
// What is compared: the step sequences by their longest common subsequence, and
// the var keywords count. From tap.ts: UuRecordForm.controlFlow = { steps,
// varKeywords, varElements }. §4.4 `stepKind`: the LCS alignment of the two step
// chains — one `match` observation (x = 1) per aligned step, one `mismatch`
// observation (x = 0) per step of one chain the other does not reach; every
// observation carries the origin of each side's step (§5.0), so the LCS walks
// the ALIGNED indices, not merely the length. §4.4 `varKeyword`: the multiset
// comparison per element — min-count matches (x = 1), surplus mismatches (x = 0)
// — each with the origin of its `var` declaration. Both read the words of the
// NORMAL form the tap projected (layer 2), never the source's spelling.

import type { ReadonlyCounter } from "@md-code/utils/collection/counter";
import type { Observation, Place } from "@md-code/utils/evidence/scoring";
import { observed, placeOf } from "@md-code/utils/evidence/scoring";
import type { UuAstElement } from "../normalize/keys";

const CATEGORY = "control-flow";

interface ControlFlow {
	readonly steps: readonly string[];
	readonly varKeywords: ReadonlyCounter;
	readonly varElements?: readonly UuAstElement[];
}

/** The record-form slice this matcher reads: the control-flow view and the step elements beside it. */
interface ControlFlowForm {
	readonly controlFlow?: ControlFlow;
	readonly stepElements?: readonly UuAstElement[];
}

/** The place of one element, or `undefined` when the form carries none (never a stand-in). */
const placeOfElement = (element: UuAstElement | undefined): Place | undefined =>
	element === undefined ? undefined : placeOf(element.origin);

/** Both sides' places for a matched pair; a missing side drops the pair's places entirely. */
const pairPlacesOf = (
	left: UuAstElement | undefined,
	right: UuAstElement | undefined,
): { readonly a?: Place; readonly b?: Place } | undefined => {
	if (left === undefined || right === undefined) return undefined;

	return { a: placeOf(left.origin), b: placeOf(right.origin) };
};

/**
 * The LCS of the two step chains, ALIGNED: `pairs` is one pair per element of the
 * LCS — and, unlike a bare length, the pairs know WHICH elements they joined.
 * The chains are the step WORDS of the normal form, so two bodies written with
 * the same steps agree whatever order of spelling they were written in.
 */
interface ChainAlignment {
	readonly pairs: readonly { readonly left: number; readonly right: number }[];
	readonly left: number;
	readonly right: number;
}

/** The standard two-row dynamic program, then the aligned back-walk. */
const alignChains = (left: readonly string[], right: readonly string[]): ChainAlignment => {
	const rows: number[][] = [];
	for (let i = 0; i <= left.length; i += 1) rows.push(new Array<number>(right.length + 1).fill(0));
	for (let i = 1; i <= left.length; i += 1) {
		for (let j = 1; j <= right.length; j += 1) {
			rows[i]![j] =
				left[i - 1] === right[j - 1] ? rows[i - 1]![j - 1]! + 1 : Math.max(rows[i - 1]![j]!, rows[i]![j - 1]!);
		}
	}
	const pairs: { left: number; right: number }[] = [];
	let i = left.length;
	let j = right.length;
	while (i > 0 && j > 0) {
		if (left[i - 1] === right[j - 1] && rows[i]![j] === rows[i - 1]![j - 1]! + 1) {
			pairs.push({ left: i - 1, right: j - 1 });
			i -= 1;
			j -= 1;
			continue;
		}
		const goUp = rows[i - 1]![j]!;
		if (i > 0 && goUp >= rows[i]![j - 1]!) i -= 1;
		else j -= 1;
	}
	pairs.reverse();
	return { pairs, left: left.length, right: right.length };
};

const matchControlFlow = (
	leftForms: readonly ControlFlowForm[],
	rightForms: readonly ControlFlowForm[]
): readonly Observation[] => {
	const leftCF = leftForms[0]?.controlFlow;
	const rightCF = rightForms[0]?.controlFlow;

	if (leftCF === undefined || rightCF === undefined) {
		return [observed(CATEGORY, "control-flow", "unavailable", 0)];
	}
	if (leftCF.steps.length === 0 && rightCF.steps.length === 0) {
		return [observed(CATEGORY, "control-flow", "notApplicable", 0)];
	}

	const out: Observation[] = [];
	const leftElements = leftCF.varElements ?? [];
	const rightElements = rightCF.varElements ?? [];

	// stepKind — the LCS alignment of the two step chains: every aligned (paired)
	// step is one `match` observation with x = 1 and BOTH sides' steps' origins,
	// every step of one chain the other does not reach is one `mismatch`
	// observation with x = 0 and that step's origin (§4.4, §5.0). The step elements
	// come from the form's `stepElements` (the tap filled them with the codec's
	// origins); when a form carries none the observation has no place at all.
	const alignment = alignChains(leftCF.steps, rightCF.steps);
	const pairedLeft = new Set(alignment.pairs.map((pair) => pair.left));
	const pairedRight = new Set(alignment.pairs.map((pair) => pair.right));
	const leftSteps = leftForms[0]?.stepElements ?? [];
	const rightSteps = rightForms[0]?.stepElements ?? [];
	const stepNameOf = (element: UuAstElement | undefined, fallback: string | undefined): string | undefined => {
		const name = element?.name ?? fallback ?? "";
		return name === "" ? undefined : name;
	};
	for (const pair of alignment.pairs) {
		out.push(
			observed(
				CATEGORY,
				"stepKind",
				"match",
				1,
				stepNameOf(leftSteps[pair.left], leftCF.steps[pair.left]),
				pairPlacesOf(leftSteps[pair.left], rightSteps[pair.right]),
			),
		);
	}
	for (let index = 0; index < leftCF.steps.length; index += 1) {
		if (pairedLeft.has(index)) continue;
		const place = placeOfElement(leftSteps[index]);
		out.push(
			observed(
				CATEGORY,
				"stepKind",
				"mismatch",
				0,
				stepNameOf(leftSteps[index], leftCF.steps[index]),
				place === undefined ? undefined : { a: place },
			),
		);
	}
	for (let index = 0; index < rightCF.steps.length; index += 1) {
		if (pairedRight.has(index)) continue;
		const place = placeOfElement(rightSteps[index]);
		out.push(
			observed(
				CATEGORY,
				"stepKind",
				"mismatch",
				0,
				stepNameOf(rightSteps[index], rightCF.steps[index]),
				place === undefined ? undefined : { b: place },
			),
		);
	}

	// varKeyword — per-element multisets, the same shape as the other categories:
	// min(a,b) matches with x = 1 and both sides' declarations' origins, |a − b|
	// mismatches with x = 0 on the side that holds the surplus.
	const usedRight = new Array<boolean>(rightElements.length).fill(false);
	for (const element of leftElements) {
		const index = rightElements.findIndex((candidate, position) => !usedRight[position] && candidate.name === element.name);
		if (index >= 0) {
			usedRight[index] = true;
			const right = rightElements[index]!;
			out.push(
				observed(CATEGORY, "varKeyword", "match", 1, element.name, {
					a: placeOf(element.origin),
					b: placeOf(right.origin),
				}),
			);
			continue;
		}
		out.push(observed(CATEGORY, "varKeyword", "mismatch", 0, element.name, { a: placeOf(element.origin) }));
	}
	for (let position = 0; position < rightElements.length; position += 1) {
		if (usedRight[position]) continue;
		const element = rightElements[position]!;
		out.push(observed(CATEGORY, "varKeyword", "mismatch", 0, element.name, { b: placeOf(element.origin) }));
	}

	return out.length === 0 ? [observed(CATEGORY, "control-flow", "notApplicable", 0)] : out;
};

export { matchControlFlow };
