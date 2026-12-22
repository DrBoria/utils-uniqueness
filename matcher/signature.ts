"use strict";

// packages/utils-uniqueness/matcher/signature.ts — signature category only (§4.1).
//
// What is compared: declared name, param types, return type, return value, and —
// from §5 «Шаг 2» — the declared NAMES with their places: a name rule pairs the
// names the signature declares or receives (`signature.names`, the codec's list)
// by name, and every match/mismatch carries the origin of each side's element
// (§5.0 «Место наблюдения»). From tap.ts: UuRecordForm.signature =
// { declaredName, paramTypes[], returnType, names[] }.
// §4.1 shows 7 observations: declaredName, 4×paramType, returnType, returnValue.
// The name rules (paramName, variableName, nestedFunctionName, destructuringName)
// add one observation per name the signature declares or receives (§5, «Шаг 2»):
// `x = 1` when the names are equal, `0` otherwise — an exact string compare, no
// similarity function (§4.1's nameSimilarity stays on `declaredName` only).

import type { Observation } from "@md-code/utils/evidence/scoring";
import { observed, placeOf } from "@md-code/utils/evidence/scoring";
import type { DeclaredNameIr } from "@md-code/utils/normalize/ast";
import { nameSimilarity } from "@md-code/utils/text/fuzzy";

const CATEGORY = "signature";

/** One origin span as the form carries it: line and column, plus its end when known. */
interface OriginLike {
	readonly line: number;
	readonly column: number;
	readonly lineEnd?: number;
	readonly columnEnd?: number;
}

/** One name of the signature with its origin: the codec's `DeclaredNameIr`
 * (kind, name, origin, destructured), read from the declarations, not listed. */
interface SignatureName {
	readonly kind: DeclaredNameIr["kind"];
	readonly name: string;
	readonly origin: DeclaredNameIr["origin"];
	readonly destructured: boolean;
}

interface Signature {
	readonly declaredName: string;
	readonly paramTypes: readonly string[];
	readonly returnType: string;
	readonly names: readonly SignatureName[];
	/** Where the declared name itself was written (§5.0: the place of the
	 *  `declaredName` observation). */
	readonly nameOrigin?: OriginLike;
	/** The declared type of each parameter with the origin of its annotation
	 * (§5.0: the `paramType` observation carries the element's place); an
	 * annotation the source does not write has no origin — its side stays out of
	 * the observation. */
	readonly typeElements?: readonly { readonly name: string; readonly origin: OriginLike | null }[];
	/** The return type text and the origin of its annotation (`returnType` place). */
	readonly returnTypeElement?: { readonly name: string; readonly origin: OriginLike | null } | undefined;
}

interface Forms {
	readonly signature?: Signature;
}

/** Pair two name lists by name: equal names get `match` with both sides'
 * origins; a name the right side lacks is a `mismatch` on the left's origin,
 * and vice versa (§5.0: a mismatch carries the side the element is on). One
 * observation per NAME, in the left's order then the right's surplus. The
 * place numbers are the origin's own (0-based, like TypeScript's). */
const matchNames = (
	rule: string,
	left: readonly SignatureName[],
	right: readonly SignatureName[],
	out: Observation[],
): void => {
	const takenRight = new Set<number>();
	for (const element of left) {
		const index = right.findIndex((candidate, position) => !takenRight.has(position) && candidate.name === element.name);
		if (index < 0) {
			out.push(observed(CATEGORY, rule, "mismatch", 0, element.name, { a: placeOf(element.origin) }));
			continue;
		}
		takenRight.add(index);
		out.push(observed(CATEGORY, rule, "match", 1, element.name, {
			a: placeOf(element.origin),
			b: placeOf(right[index]!.origin),
		}));
	}
	for (let position = 0; position < right.length; position += 1) {
		if (takenRight.has(position)) continue;
		const element = right[position]!;
		out.push(observed(CATEGORY, rule, "mismatch", 0, element.name, { b: placeOf(element.origin) }));
	}
};

const matchSignature = (
	leftForms: readonly { readonly signature?: Signature }[],
	rightForms: readonly { readonly signature?: Signature }[]
): readonly Observation[] => {
	const leftSig = leftForms[0]?.signature;
	const rightSig = rightForms[0]?.signature;

	if (leftSig === undefined || rightSig === undefined) {
		return [observed(CATEGORY, "signature", "unavailable", 0)];
	}

	const out: Observation[] = [];
	// The declared name is a closeness, not an equality: `joinPath` and `combinePath`
	// share the word `path` (and a spelling), so a body that was renamed keeps a name
	// `match` with evidence < 1 (§4.1; closeness is `match` with x < 1). The place of
	// the name is where the signature's declared name itself was written (§5 «Шаг 2»:
	// `declaredName` — имя функции); the codec carries it in `signature.nameOrigin`.
	const leftNameOrigin = (leftSig as { readonly nameOrigin?: OriginLike }).nameOrigin;
	const rightNameOrigin = (rightSig as { readonly nameOrigin?: OriginLike }).nameOrigin;
	const nameScore = leftSig.declaredName === rightSig.declaredName
		? 1
		: nameSimilarity(leftSig.declaredName, rightSig.declaredName);
	const declaredKey =
		leftSig.declaredName === rightSig.declaredName
			? leftSig.declaredName
			: `${leftSig.declaredName}~${rightSig.declaredName}`;
	out.push(
		observed(
			CATEGORY,
			"declaredName",
			nameScore > 0 ? "match" : "mismatch",
			nameScore,
			declaredKey === "" ? undefined : declaredKey,
			{
				a: leftNameOrigin === undefined ? undefined : placeOf(leftNameOrigin),
				b: rightNameOrigin === undefined ? undefined : placeOf(rightNameOrigin),
			},
		),
	);

	const paramCount = Math.min(leftSig.paramTypes.length, rightSig.paramTypes.length);
	for (let i = 0; i < paramCount; i += 1) {
		const match = leftSig.paramTypes[i] === rightSig.paramTypes[i];
		const leftTypeAt = leftSig.typeElements?.[i];
		const rightTypeAt = rightSig.typeElements?.[i];
		const leftPlace = placeOf(leftTypeAt?.origin);
		const rightPlace = placeOf(rightTypeAt?.origin);
		// An element only exists when the source writes one (§5.0 «Наблюдение — на
		// элемент, а не на правило»): with no annotation on EITHER side there is no
		// element, so no observation — a placeless `match`/`mismatch` would have
		// nothing to carry a place and the blob would be rejected by §3.2 rule 3.
		if (leftPlace === undefined && rightPlace === undefined) continue;
		const typeKey = match ? (leftSig.paramTypes[i] ?? "") : `${leftSig.paramTypes[i]}~${rightSig.paramTypes[i]}`;
		out.push(observed(CATEGORY, "paramType", match ? "match" : "mismatch", match ? 1 : 0, typeKey === "" ? undefined : typeKey, {
			a: leftPlace,
			b: rightPlace,
		}));
	}

	const retMatch = leftSig.returnType === rightSig.returnType;
	const retLeft = placeOf(leftSig.returnTypeElement?.origin);
	const retRight = placeOf(rightSig.returnTypeElement?.origin);
	if (retLeft !== undefined || retRight !== undefined) {
		const retKey = retMatch ? leftSig.returnType : `${leftSig.returnType}~${rightSig.returnType}`;
		out.push(
			observed(
				CATEGORY,
				"returnType",
				retMatch ? "match" : "mismatch",
				retMatch ? 1 : 0,
				retKey === "" ? undefined : retKey,
				{
					a: retLeft,
					b: retRight,
				},
			),
		);
	}

	// The four name rules (§5, «Шаг 2»): one per name the signature declares or
	// receives, each by kind — a param, a body binding, a nested function, a
	// destructured local. `x = 1` when the names are equal, `0` otherwise.
	matchNames("paramName", leftSig.names.filter((name) => name.kind === "param"), rightSig.names.filter((name) => name.kind === "param"), out);
	matchNames("variableName", leftSig.names.filter((name) => name.kind === "var"), rightSig.names.filter((name) => name.kind === "var"), out);
	matchNames("nestedFunctionName", leftSig.names.filter((name) => name.kind === "function"), rightSig.names.filter((name) => name.kind === "function"), out);
	matchNames("destructuringName", leftSig.names.filter((name) => name.destructured), rightSig.names.filter((name) => name.destructured), out);

	return out;
};

export { matchSignature };
