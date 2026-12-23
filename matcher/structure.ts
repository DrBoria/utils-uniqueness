"use strict";

// packages/utils-uniqueness/matcher/structure.ts — structure category only (§4.2).
//
// What is compared: count of the normal-form kinds (multiset intersection).
// From tap.ts: UuRecordForm.structure = Record<string, number> — the kinds are
// the FAMILY names of the normal form (`BRANCH`, `BRANCH{if}`, `LOOP{while}`; a
// ternary is counted as `BRANCH{if}`), not the source's SyntaxKinds (§5 Example
// 2: after the normal form `cond` and `if` are one node, `switch` is the same
// family's other subkind).
//
// Two steps (§4.2, §5.1):
//   1. Kinds are paired only when the CLOSINGNESS TABLE has a value for their
//      unordered pair; each paired pair emits ONE `match` observation with the
//      table's value and rule `<left>~<right>`. Both kinds' counters decrease by
//      1. Document values: BRANCH{if}↔BRANCH{switch} = 0.8 (closer than LOOP is
//      to BRANCH), LOOP{while}↔LOOP{for} = 0.5. Closeness is a `match` with
//      evidence < 1 — there is no third state. A kind consumed by a closeness
//      pair is GONE: step 2 works only on the remaining (decremented) counts, so
//      a consumed element is never emitted again (no mismatch for it).
//   2. The remaining kinds yield PER-ELEMENT observations (§5.0: one observation
//      per element, not one per key): for each key min(left, right) `match`
//      observations with x = 1 (one per paired element) and |left − right|
//      `mismatch` observations with x = 0 (one per surplus element).

import { createCounter, entriesOf, type ReadonlyCounter } from "@md-code/utils/collection/counter";
import type { Observation } from "@md-code/utils/evidence/scoring";
import { observed, placeOf } from "@md-code/utils/evidence/scoring";
import { kindCloseness } from "@md-code/utils/normalize/ast";
import type { IrOrigin } from "@md-code/utils/normalize/ast";
import type { UuAstElement } from "../normalize/keys";

const CATEGORY = "structure";

/** One return node's exits and its origin (§5.0: the place of the observation). */
interface ReturnExitEntry {
	readonly exits: number;
	readonly origin: IrOrigin;
}

interface StructureForm {
	readonly structure?: ReadonlyCounter;
	readonly structureElements?: readonly UuAstElement[];
	readonly returnExits?: readonly ReturnExitEntry[];
}

const matchStructure = (
	leftForms: readonly StructureForm[],
	rightForms: readonly StructureForm[]
): readonly Observation[] => {
	const leftStructure = leftForms[0]?.structure ?? createCounter();
	const rightStructure = rightForms[0]?.structure ?? createCounter();
	const leftElements = leftForms[0]?.structureElements ?? [];
	const rightElements = rightForms[0]?.structureElements ?? [];
	const leftExits = leftForms[0]?.returnExits ?? [];
	const rightExits = rightForms[0]?.returnExits ?? [];

	const keys = new Set([...Object.keys(leftStructure), ...Object.keys(rightStructure)]);
	if (keys.size === 0) return [observed(CATEGORY, "empty", "notApplicable", 0)];

	const leftCount = new Map<string, number>(entriesOf(leftStructure));
	const rightCount = new Map<string, number>(entriesOf(rightStructure));
	// An element used by a step (closeness pair or per-element pair) is taken out of
	// the lists: step 2 sees only what is left, so no consumed element is emitted
	// twice (§4.2: a kind consumed by a closeness pair is GONE from step 2).
	const usedLeft = new Array<boolean>(leftElements.length).fill(false);
	const usedRight = new Array<boolean>(rightElements.length).fill(false);

	const out: Observation[] = [];
	const sortedKeys = [...keys].sort();

	/** The next UNUSED element named `key` in `elements`, or −1 when there is none. */
	const nextElement = (elements: readonly UuAstElement[], used: boolean[], key: string): number => {
		for (let index = 0; index < elements.length; index += 1) {
			if (!used[index] && elements[index]?.name === key) return index;
		}

		return -1;
	};

	/*
	 * Step 1: pair kinds the closeness table names (BRANCH{if}↔BRANCH{switch},
	 * LOOP{while}↔LOOP{for}); each paired pair emits one `match` with the table's
	 * value and rule `<left>~<right>` — with the origin of each side's element (§5.0) —
	 * then decrements both counters and marks both elements used, so the consumed
	 * kinds are gone from step 2. Deterministic ordering: every iteration walks the
	 * sorted keys.
	 */
	for (const leftKey of sortedKeys) {
		while ((leftCount.get(leftKey) ?? 0) > 0) {
			let paired = false;
			for (const rightKey of sortedKeys) {
				if (leftKey === rightKey) continue;
				const value = kindCloseness(leftKey, rightKey);
				if (value === null) continue;
				if ((rightCount.get(rightKey) ?? 0) <= 0) continue;

				const leftAt = nextElement(leftElements, usedLeft, leftKey);
				const rightAt = nextElement(rightElements, usedRight, rightKey);
				const leftElement = leftAt < 0 ? undefined : leftElements[leftAt];
				const rightElement = rightAt < 0 ? undefined : rightElements[rightAt];
				out.push(
					observed(CATEGORY, `${leftKey}~${rightKey}`, "match", value, `${leftKey}~${rightKey}`, {
						...(leftElement === undefined ? {} : { a: placeOf(leftElement.origin) }),
						...(rightElement === undefined ? {} : { b: placeOf(rightElement.origin) }),
					}),
				);
				if (leftAt >= 0) usedLeft[leftAt] = true;
				if (rightAt >= 0) usedRight[rightAt] = true;
				leftCount.set(leftKey, (leftCount.get(leftKey) ?? 0) - 1);
				rightCount.set(rightKey, (rightCount.get(rightKey) ?? 0) - 1);
				paired = true;
				break;
			}
			if (!paired) break; // no close partner with a remaining count
		}
	}

	/*
	 * Step 2: remaining kinds — plain per-ELEMENT observations (§5.0: one
	 * observation per element, not one per key). The counts still come from the
	 * multiset (the step-1 closeness pairs decremented it); the elements carry
	 * the origins: equal elements pair in source order (`match` x = 1, both
	 * sides), each surplus `mismatch` x = 0 with its side's origin. Only the
	 * elements step 1 left unused take part, so every element is emitted once.
	 */
	for (const key of [...keys].sort()) {
		// RETURN is not a plain kind here: it is compared per NODE below (its exits are a
		// property of the node), so the multiset entry is skipped and the per-node pairing
		// emits the observations.
		if (key === "RETURN") continue;
		const left = leftCount.get(key) ?? 0;
		const right = rightCount.get(key) ?? 0;
		const shared = Math.min(left, right);
		const lefts: number[] = [];
		for (let index = 0; index < leftElements.length; index += 1) {
			if (!usedLeft[index] && leftElements[index]?.name === key) lefts.push(index);
		}
		const rights: number[] = [];
		for (let index = 0; index < rightElements.length; index += 1) {
			if (!usedRight[index] && rightElements[index]?.name === key) rights.push(index);
		}
		// The right side is consumed from its front in document order: `rights` is
		// ascending and a match takes the next unused element, so a single cursor
		// replaces the `Set` + `rights.find(...)` (which rescanned the matched prefix
		// on every match, O(k²)). Same pairs, same observation order.
		let rightSeen = 0;
		let leftSeen = 0;
		for (const leftAt of lefts) {
			const leftElement = leftElements[leftAt]!;
			const isSurplus = leftSeen >= shared;
			leftSeen += 1;
			if (!isSurplus) {
				const rightAt = rightSeen < rights.length ? rights[rightSeen]! : undefined;
				if (rightAt !== undefined) rightSeen += 1;
				const paired = rightAt === undefined ? undefined : rightElements[rightAt];
				out.push(
					observed(CATEGORY, key, "match", 1, key, {
						a: placeOf(leftElement.origin),
						...(paired === undefined ? {} : { b: placeOf(paired.origin) }),
					}),
				);
				continue;
			}
			out.push(observed(CATEGORY, key, "mismatch", 0, key, { a: placeOf(leftElement.origin) }));
		}
		// The right's surplus: every element step 2 left unpaired is a mismatch on its own side.
		for (let rightAt = rightSeen; rightAt < rights.length; rightAt += 1) {
			const element = rightElements[rights[rightAt]!]!;
			out.push(observed(CATEGORY, key, "mismatch", 0, key, { b: placeOf(element.origin) }));
		}
	}

	/*
	 * RETURN — per NODE, exits is its property (§2.5 equivalence rule 2). The return nodes
	 * of the two bodies are paired IN ORDER; one paired pair emits ONE observation:
	 * `match` with x = 1 when the exits are equal, x = min/max when they differ (a return
	 * with 3 exits against one with 1 exit → 0.333…), `mismatch` x = 0 when a return node
	 * has no partner. Each paired node carries BOTH origins; each surplus the origin of
	 * its own node (§5.0).
	 */
	const pairedReturns = Math.min(leftExits.length, rightExits.length);
	for (let i = 0; i < pairedReturns; i += 1) {
		const leftExit = leftExits[i];
		const rightExit = rightExits[i];
		const x = leftExit.exits === rightExit.exits ? 1 : Math.min(leftExit.exits, rightExit.exits) / Math.max(leftExit.exits, rightExit.exits);
		out.push(
			observed(CATEGORY, "RETURN", "match", x, "RETURN", {
				a: placeOf(leftExit.origin),
				b: placeOf(rightExit.origin),
			}),
		);
	}
	const surplusLeft = Math.max(0, leftExits.length - rightExits.length);
	const surplusRight = Math.max(0, rightExits.length - leftExits.length);
	for (let i = 0; i < surplusLeft; i += 1) {
		const exit = leftExits[rightExits.length + i];
		out.push(
			observed(CATEGORY, "RETURN", "mismatch", 0, "RETURN", {
				...(exit === undefined ? {} : { a: placeOf(exit.origin) }),
			}),
		);
	}
	for (let i = 0; i < surplusRight; i += 1) {
		const exit = rightExits[leftExits.length + i];
		out.push(
			observed(CATEGORY, "RETURN", "mismatch", 0, "RETURN", {
				...(exit === undefined ? {} : { b: placeOf(exit.origin) }),
			}),
		);
	}

	return out.length === 0 ? [observed(CATEGORY, "empty", "notApplicable", 0)] : out;
};

export { matchStructure };
