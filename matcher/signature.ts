"use strict";

// ── GROUP 1 · SIGNATURE — the interface of the function ─────────────────────
//
// What is compared: the parameter TYPES by position, the declared RETURN TYPE,
// the RETURN VALUES the body hands back, the NAMES the body declares and the
// WORDS of the function name. Every comparison becomes one OBSERVATION; the
// engine turns the observations into a verdict.
//
// Parameter NAMES are labels, never facts: a renamed copy is still a copy. A
// weak type match (`any` / `unknown` on one side) is a `partial`, not a match.

import { compareObjects } from "@md-code/utils-uniqueness/normalize/object";
import { nameSimilarity } from "@md-code/utils-uniqueness/normalize/words";
import { CATEGORY, RULE, EVIDENCE_STATE } from "@md-code/utils-uniqueness/constants";
import type { EvidenceState, Observation } from "@md-code/utils/evidence/scoring";

/** One comparison as the engine reads it: state plus the number it carries. */
const observed = (rule: string, state: EvidenceState, x: number | undefined, correlationKey: string, at?: number): Observation =>
	state === EVIDENCE_STATE.Match || state === EVIDENCE_STATE.Mismatch || state === EVIDENCE_STATE.Partial
		? { category: CATEGORY.Signature, rule, state, x, correlationKey, at }
		: { category: CATEGORY.Signature, rule, state, correlationKey, at };

/** The state a deep coefficient turns into (1 = same, 0.5 = weak, 0 = different). */
const stateOfDegree = (degree: number): EvidenceState => (degree === 1 ? EVIDENCE_STATE.Match : degree > 0 ? EVIDENCE_STATE.Partial : EVIDENCE_STATE.Mismatch);

// ── ASYNC IS A MECHANISM, NOT AN OPERATION ─────────────────────────────────
// An `async` function and a `.then` chain are the same work through the same
// Promise boundary. When exactly one side is `async`, the declared `Promise<T>`
// on one side and `T` on the other is the value handed back through that
// boundary — so both are compared UNWRAPPED, and their wrapper never refutes.
const unwrapPromise = (text: unknown): string => {
	let inner = String(text ?? "").trim();
	for (;;) {
		const match = /^Promise\s*<([\s\S]*)>$/i.exec(inner);
		if (!match) return inner;
		inner = match[1].trim();
	}
};

const unwrapPromiseNode = (node: unknown): unknown => {
	const typed = node as { kind?: string; name?: unknown; args?: unknown[] } | null;
	if (typed && typed.kind === "generic" && String(typed.name).toLowerCase() === "promise" && (typed.args ?? []).length > 0) {
		return unwrapPromiseNode(typed.args?.[0]);
	}

	return node;
};

// ── ONE COMPARATOR FOR EVERY TYPE ─────────────────────────────────────────
// A return value, a parameter type and a declared return type are all compared by
// the SAME deep comparator over the structured trees the checker produced. When a
// side has no tree, the DISPLAY text is compared for exact equality — never parsed.
const typesCompare = (leftNode: unknown, leftText: unknown, rightNode: unknown, rightText: unknown): number => {
	if (leftNode && rightNode) return compareObjects(leftNode, rightNode);
	const flat = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();

	return flat(leftText) === flat(rightText) ? 1 : 0;
};

/** The DISPLAY share of the returned values (the report paints it; the score does not read it). */
const returnsSimOf = (a: readonly ValueLike[] | undefined, b: readonly ValueLike[] | undefined): number => {
	const left = a ?? [];
	const right = b ?? [];
	const total = Math.max(left.length, right.length);
	if (total === 0) return 1;

	let sum = 0;
	for (let at = 0; at < total; at += 1) {
		const here = left[at];
		const there = right[at];
		if (here && there) sum += typesCompare(unwrapPromiseNode(here.typeNode), here.type, unwrapPromiseNode(there.typeNode), there.type);
	}

	return sum / total;
};

interface ValueLike {
	typeNode?: unknown;
	type?: unknown;
	role?: unknown;
}

interface SignatureLike {
	params?: { type?: unknown; typeNode?: unknown }[];
	returns?: { type?: unknown; typeNode?: unknown; values?: ValueLike[] };
	flags?: { async?: boolean };
}

interface NamedLike {
	signature?: SignatureLike;
	name?: string;
	names?: { name: string; kind: string; line?: number | null; column?: number | null }[];
}

/** The declared return type as text and node, on one side. */
const declaredOf = (side: SignatureLike | undefined) => {
	const type = String(side?.returns?.type ?? "")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();

	return { type, node: side?.returns?.typeNode ?? null, present: type !== "" && type !== "?" };
};

/**
 * Every fact the signature compares, computed ONCE — the score and the report
 * read the same pairing, so a matched value can never draw as unmatched.
 */
const signatureFacts = (candidate: NamedLike, canon: NamedLike) => {
	const cs = candidate?.signature;
	const ns = canon?.signature;
	const asyncMismatch = !!cs?.flags?.async !== !!ns?.flags?.async;
	const leftParams = cs?.params ?? [];
	const rightParams = ns?.params ?? [];
	const params = [];
	for (let at = 0; at < Math.max(leftParams.length, rightParams.length); at += 1) {
		const left = leftParams[at] ?? null;
		const right = rightParams[at] ?? null;
		const cmp = left && right ? typesCompare(left.typeNode, left.type, right.typeNode, right.type) : 0;
		params.push({ index: at, left, right, cmp, same: cmp === 1 });
	}

	const leftType = declaredOf(cs);
	const rightType = declaredOf(ns);
	const unwrap = (side: { type: string; node: unknown }) =>
		asyncMismatch ? { text: unwrapPromise(side.type), node: unwrapPromiseNode(side.node) } : { text: side.type, node: side.node };
	const here = unwrap(leftType);
	const there = unwrap(rightType);
	const returnTypeCmp =
		leftType.present && rightType.present ? typesCompare(here.node, here.text, there.node, there.text) : 0;

	const leftValues = cs?.returns?.values ?? [];
	const rightValues = ns?.returns?.values ?? [];
	const compareValues = (a: ValueLike, b: ValueLike): number =>
		typesCompare(unwrapPromiseNode(a?.typeNode), unwrapPromise(a?.type), unwrapPromiseNode(b?.typeNode), unwrapPromise(b?.type));
	const valuePairs = [];
	const rightUsed = new Set<number>();
	let matchedReturns = 0;
	for (let at = 0; at < leftValues.length; at += 1) {
		const own = leftValues[at] as ValueLike;
		let best = 0;
		let bestAt = -1;
		for (let other = 0; other < rightValues.length; other += 1) {
			if (rightUsed.has(other)) continue;
			const value = compareValues(own, rightValues[other] as ValueLike);
			if (value > best) {
				best = value;
				bestAt = other;
			}
		}
		if (bestAt >= 0) rightUsed.add(bestAt);
		if (bestAt >= 0 && best === 1) matchedReturns += 1;
		valuePairs.push({ leftIndex: at, rightIndex: bestAt, cmp: bestAt >= 0 ? best : 0, same: bestAt >= 0 && best === 1 });
	}

	return {
		asyncMismatch,
		params,
		returnType: {
			left: leftType.type,
			right: rightType.type,
			leftPresent: leftType.present,
			rightPresent: rightType.present,
			present: leftType.present || rightType.present,
			cmp: returnTypeCmp,
			same: returnTypeCmp === 1,
		},
		leftValues,
		rightValues,
		valuePairs,
		matchedReturns,
		rightUsed,
	};
};

// ── NAMES THE BODY DECLARES ────────────────────────────────────────────────
// Counted per (site kind, name) as a multiset. Parameter names and the function's
// own name are LABELS, not interface facts, so they are excluded.
const LABEL_KINDS = new Set(["param", "function"]);

const nameSitesOf = (side: NamedLike): Map<string, Map<string, number>> => {
	const bags = new Map<string, Map<string, number>>();
	for (const site of side?.names ?? []) {
		if (LABEL_KINDS.has(site.kind)) continue;
		const bag = bags.get(site.kind) ?? new Map<string, number>();
		bag.set(site.name, (bag.get(site.name) ?? 0) + 1);
		bags.set(site.kind, bag);
	}

	return bags;
};

/** One observation per declared name site, paired by name and site kind. */
const nameObservations = (candidate: NamedLike, canon: NamedLike, at: number): Observation[] => {
	const left = nameSitesOf(candidate);
	const right = nameSitesOf(canon);
	const out: Observation[] = [];
	for (const kind of new Set([...left.keys(), ...right.keys()])) {
		const one = left.get(kind) ?? new Map<string, number>();
		const two = right.get(kind) ?? new Map<string, number>();
		for (const name of new Set([...one.keys(), ...two.keys()])) {
			const paired = Math.min(one.get(name) ?? 0, two.get(name) ?? 0);
			const surplus = Math.abs((one.get(name) ?? 0) - (two.get(name) ?? 0));
			for (let index = 0; index < paired; index += 1) out.push(observed(RULE.DeclaredName, EVIDENCE_STATE.Match, 1, kind, at));
			for (let index = 0; index < surplus; index += 1) out.push(observed(RULE.DeclaredName, EVIDENCE_STATE.Mismatch, 0, kind, at));
		}
	}

	return out;
};

/** Every signature observation of one pair. A fragment has no interface of its own. */
const signatureObservations = (candidate: NamedLike, canon: NamedLike): Observation[] => {
	const facts = signatureFacts(candidate, canon);
	const fragment = (candidate as { partial?: boolean })?.partial === true;
	const out: Observation[] = [];
	const line = Number((candidate as { line?: number }).line ?? 0);

	if (!fragment) {
		facts.params.forEach((fact) => {
			const key = `param:${fact.index}`;
			out.push(
				fact.left && fact.right
					? observed(RULE.ParamType, stateOfDegree(fact.cmp), fact.cmp, key, line)
					: observed(RULE.ParamType, EVIDENCE_STATE.Mismatch, 0, key, line),
			);
		});
		if (facts.returnType.present) {
			out.push(observed(RULE.ReturnType, stateOfDegree(facts.returnType.cmp), facts.returnType.cmp, "returnType", line));
		}
		facts.leftValues.forEach((_value, index) => {
			const pair = facts.valuePairs[index];
			const key = `return:${index}`;
			out.push(pair && pair.rightIndex >= 0 ? observed(RULE.ReturnValue, stateOfDegree(pair.cmp), pair.cmp, key, line) : observed(RULE.ReturnValue, EVIDENCE_STATE.Mismatch, 0, key, line));
		});
		facts.rightValues.forEach((_value, index) => {
			if (!facts.rightUsed.has(index)) out.push(observed(RULE.ReturnValue, EVIDENCE_STATE.Mismatch, 0, `return:${index}`, line));
		});
	}

	out.push(...nameObservations(candidate, canon, line));

	const words = nameSimilarity(candidate?.name ?? "", canon?.name ?? "");
	const total = Math.max(words.left.length, words.right.length);
	for (let index = 0; index < total; index += 1) {
		out.push(observed(RULE.NameWord, index < words.common.length ? EVIDENCE_STATE.Match : EVIDENCE_STATE.Mismatch, index < words.common.length ? 1 : 0, "name", line));
	}

	return out;
};

export { signatureFacts, signatureObservations, returnsSimOf, stateOfDegree, typesCompare };
