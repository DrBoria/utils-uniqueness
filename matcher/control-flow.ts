"use strict";

// ── GROUP 4 · CONTROL FLOW — the ordered steps of the body ──────────────────
//
// The question is the RUN, not the bag: which constructs happen in the same order
// on both sides. One observation per step of the LARGER sequence, after a
// weighted longest-common-subsequence alignment:
//
//   · paired equal kinds            → `match`   (x = 1)
//   · paired interchangeable kinds  → `partial` (x = 0.5): an `if` written as a
//     `cond`, a `for` as a `for-of`, a `new` as a `call`, a `throw` as a `return`;
//   · an unpaired step              → `mismatch` (it was compared; nothing on the
//     other side lines up with it).
//
// A declaration's KEYWORD is a fact of its own (`controlFlow.varKeyword`): two
// paired declarations agree only when they declare the same way.
// No run decay and no rarity weights: the engine's volume arithmetic owns all of
// that, and this group only says what happened in what order.
//
// A construct that names a declaration BOTH sides merely use is a usage, not a copy: its observation is `notApplicable` (the same rule as in `ast`).

import { CATEGORY, RULE, EVIDENCE_STATE, baseKind, flowRarity, isInterchangeable } from "@md-code/utils-uniqueness/constants";
import type { Observation } from "@md-code/utils/evidence/scoring";

/** One step of a body: its key (`var:const`, `call`), where it is written, and the declaration it names. */
interface Step {
	kind: string;
	line?: number | null;
	column?: number | null;
	/** The declaration the step's node names, when it names one: a usage, not a copy. */
	usage?: string | null;
}

interface FlowLike {
	controlFlow?: { sequence?: string[]; sequenceSites?: Step[] };
}

/** The steps of one side in ROW order — the list the report numbers. */
const stepsOf = (entity: FlowLike): Step[] => {
	const flow = entity?.controlFlow;
	if (!flow) return [];
	const sites = [...(flow.sequenceSites ?? [])].sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || (a.column ?? 0) - (b.column ?? 0));

	return sites.length > 0 ? sites : (flow.sequence ?? []).map((kind) => ({ kind, line: null, column: null }));
};

/** The bare step keys of one side. */
const keysOf = (entity: FlowLike): string[] => stepsOf(entity).map((step) => step.kind);

/** The weight one step's kind carries when the alignment orders two runs. */
const weightsOf = (left: readonly string[], right: readonly string[]): Map<string, number> => {
	const weight = new Map<string, number>();
	for (const kind of [...left, ...right]) weight.set(kind, flowRarity(kind));

	return weight;
};

/** Two steps are the SAME kind; a declaration's keyword is compared by its own rule. */
const sameStep = (a: string, b: string): boolean => a === b || (a.startsWith("var:") && b.startsWith("var:"));

/** Two steps are a MECHANISM REWRITE of one another (`if` ↔ `cond`, `new` ↔ `call`). */
const rewriteStep = (a: string, b: string): boolean => a !== b && isInterchangeable(baseKind(a), baseKind(b));

/** What one correspondence proves: a full match is worth one step, a rewrite half. */
const worthOf = (a: string, b: string): number => (sameStep(a, b) ? 1 : rewriteStep(a, b) ? 0.5 : 0);

/**
 * WHICH steps correspond: the heaviest ordered run of matching steps. A match is
 * worth one, a rewrite half, so two equal steps outrank two rewrites.
 */
const alignSteps = (left: readonly string[], right: readonly string[], weight: Map<string, number> | null = null): [number, number][] => {
	const cols = right.length + 1;
	const value = new Float64Array((left.length + 1) * cols);
	const cell = (i: number, j: number) => i * cols + j;
	const pairWorth = (a: string, b: string) => worthOf(a, b) * (weight?.get(a) ?? 1);
	for (let i = 1; i <= left.length; i += 1) {
		for (let j = 1; j <= right.length; j += 1) {
			const one = left[i - 1] as string;
			const two = right[j - 1] as string;
			value[cell(i, j)] =
				worthOf(one, two) > 0
					? value[cell(i - 1, j - 1)] + pairWorth(one, two)
					: Math.max(value[cell(i - 1, j)], value[cell(i, j - 1)]);
		}
	}
	const pairs: [number, number][] = [];
	let i = left.length;
	let j = right.length;
	while (i > 0 && j > 0) {
		const one = left[i - 1] as string;
		const two = right[j - 1] as string;
		if (worthOf(one, two) > 0) {
			pairs.push([i - 1, j - 1]);
			i -= 1;
			j -= 1;
			continue;
		}
		if (value[cell(i - 1, j)] >= value[cell(i, j - 1)]) i -= 1;
		else j -= 1;
	}

	return pairs.reverse();
};

/** The keyword a declaration step carries (`var:const` → `const`), if any. */
const keywordOf = (kind: string): string | null => (kind.startsWith("var:") ? kind.slice(4) : null);

/** Every control-flow observation of one pair. */
const controlFlowObservations = (candidate: FlowLike, canon: FlowLike): Observation[] => {
	const left = stepsOf(candidate);
	const right = stepsOf(canon);
	const keysOne = left.map((step) => step.kind);
	const keysTwo = right.map((step) => step.kind);
	const pairs = alignSteps(keysOne, keysTwo);
	const out: Observation[] = [];

	for (const [i, j] of pairs) {
		const one = left[i] as Step;
		const two = right[j] as Step;
		// A step both sides merely USE — the same call, the same JSX tag — names one
		// declaration: a dependency, not a copy. BOTH observations of the pair (the step
		// and its declaration keyword, when it has one) are left out of the evidence.
		// A BUILT-IN both sides call is not excluded: how many calls a body makes is its shape.
		const sharedUsage = one.usage != null && one.usage === two.usage && !one.usage.startsWith("builtin:");
		if (sharedUsage) {
			out.push({
				category: CATEGORY.ControlFlow,
				rule: RULE.StepKind,
				state: EVIDENCE_STATE.NotApplicable,
				correlationKey: String(one.line ?? 0),
				at: one.column ?? 0,
			});
			if (keywordOf(one.kind) !== null && keywordOf(two.kind) !== null) {
				out.push({
					category: CATEGORY.ControlFlow,
					rule: RULE.VarKeyword,
					state: EVIDENCE_STATE.NotApplicable,
					correlationKey: String(one.line ?? 0),
					at: one.column ?? 0,
				});
			}
			continue;
		}
		const same = sameStep(one.kind, two.kind);
		out.push({
			category: CATEGORY.ControlFlow,
			rule: RULE.StepKind,
			state: same ? EVIDENCE_STATE.Match : EVIDENCE_STATE.Partial,
			x: same ? 1 : 0.5,
			correlationKey: String(one.line ?? 0),
			at: one.column ?? 0,
		});
		const keywordOne = keywordOf(one.kind);
		const keywordTwo = keywordOf(two.kind);
		if (keywordOne !== null && keywordTwo !== null) {
			out.push({
				category: CATEGORY.ControlFlow,
				rule: RULE.VarKeyword,
				state: keywordOne === keywordTwo ? EVIDENCE_STATE.Match : EVIDENCE_STATE.Mismatch,
				x: keywordOne === keywordTwo ? 1 : 0,
				correlationKey: String(one.line ?? 0),
				at: one.column ?? 0,
			});
		}
	}

	const width = Math.max(left.length, right.length);
	for (let index = pairs.length; index < width; index += 1) {
		const step = left[index] ?? right[index] ?? right[0];
		if (!step) break;
		out.push({
			category: CATEGORY.ControlFlow,
			rule: RULE.StepKind,
			state: EVIDENCE_STATE.Mismatch,
			x: 0,
			correlationKey: String(step.line ?? 0),
			at: step.column ?? 0,
		});
	}

	return out;
};

export { alignSteps, controlFlowObservations, keysOf, sameStep, stepsOf, weightsOf };
