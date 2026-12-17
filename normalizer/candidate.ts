"use strict";

import { buildSignature } from "./signature";
import * as tree_ from "./tree";
import { buildCallBag, buildFeatureMultiset, buildLeafBag } from "./features";
import { flowSequence } from "./control-flow";
import type { UsageIdentity } from "./usage";
import { usagesOf } from "@md-code/utils-uniqueness/normalizer/usage";

/** The form limits the candidate builder reads: limits reach it through the closure `rules/index.ts` builds. */
export interface CandidateLimits {
	readonly structureNodes: number;
	readonly containment: number;
	/** How many control-flow steps a form keeps. */
	readonly maxSteps: number;
	/** How many distinct usages a form keeps. */
	readonly maxUsages: number;
	/** The line count over which a function yields its sub-blocks as child entities (§3.2). */
	readonly partLines: number;
	/** The shortest line span of a sub-block (§3.2). */
	readonly partMinLines: number;
	/** The longest line span of a sub-block (§3.2). */
	readonly partMaxLines: number;
	/** The statement-level constructs a body is split into (§3.2). */
	readonly partKinds: readonly string[];
}

/**
 * A node of the framework-agnostic tree the parser writes: the plain form every
 * matcher group reads, with the positions the parser already knows. Its shape is
 * the one the tree normalizer, the blocks matcher and the structure matcher share.
 */
export interface NormalizedNode {
	readonly kind: string;
	readonly label?: string;
	readonly children?: readonly NormalizedNode[];
	/** The line the node starts on, when the parser reported one. */
	readonly start?: number;
	/** The 1-based column the node starts at, when the parser reported one. */
	readonly column?: number;
	/** Where a multi-line construct closes: a call's `)`, a literal's `}`. */
	readonly columnEnd?: number;
	/** The line the node ends on, when it closed on another row than the one it opened on. */
	readonly endLine?: number;
	/** The name a declaration binds, when the kind binds one (`var`, `prop`, …). */
	readonly name?: string;
	/** The declaration KEYWORD (`const` / `let` / `var`) the step carries. */
	readonly keyword?: string;
	/** How many arguments a call passes — the number the counter column shows. */
	readonly arity?: number;
	/** WHICH declaration a call / JSX tag stands for, when the parser resolved one. */
	readonly usage?: UsageIdentity | null;
	/** The syntax name a reader knows (`VariableDeclaration`, `FunctionDeclaration`, …). */
	readonly syntax?: string;
}

/**
 * One candidate: the identity and position every layer names it by, and the four
 * normalized views the matchers read. It is NOT the parser's raw record — the
 * body's AST, the file's text and the raw declaration sites are consumed by
 * `buildCandidate` and stay out of the form (§5.4: a form is data).
 */
export interface Candidate {
	readonly name: string;
	readonly path: string;
	readonly line: number;
	readonly endLine: number;
	readonly column: number;
	readonly nameSite: { readonly name: string; readonly line: number; readonly column: number } | null;
	readonly returnType: string;
	readonly partial: boolean;
	readonly signature: {
		readonly name: string;
		readonly params: readonly { readonly name: string; readonly type: string; readonly typeNode: unknown; readonly role: string; readonly hasDefault: boolean; readonly isRest: boolean; readonly isOptional: boolean }[];
		readonly returns: { readonly type: string; readonly typeNode: unknown; readonly role: string; readonly values: readonly { readonly role: string; readonly shape: string; readonly type: string; readonly typeNode: unknown; readonly line: number | null; readonly text: string; readonly expressionLine: number | null; readonly column: number | null; readonly endLine: number | null; readonly columnEnd: number | null }[] };
		readonly shapeHash: string;
		readonly signatureKey: string;
		readonly typeParams: readonly string[];
		readonly flags: {
			readonly async?: boolean;
			readonly generator?: boolean;
			[key: string]: unknown;
		};
	};
	/** The §2.3 features, as plain data. The form carries multisets, never a tree. */
	/** The unigram multiset of AST nodes: node kind → how many the body holds. */
	readonly unigrams: Readonly<Record<string, number>>;
	/** The NAMED-leaf multiset: `kind:label` → how many. A call target, a member
	 * property, an object key, a literal, an identifier, a comparison operator —
	 * the leaves whose NAME is the evidence, so a `find` and a `filter` are two
	 * leaves, not one. */
	readonly leaves: Readonly<Record<string, number>>;
	/** The control-flow steps: ordered, name-independent kinds. */
	readonly steps: readonly string[];
	/** The call targets, as a multiset over the call / `new` labels. */
	readonly calls: Readonly<Record<string, number>>;
	readonly nodes: number;
	readonly structure: { readonly present: boolean; readonly kinds: readonly string[]; readonly nodes: number };
	readonly usages: readonly UsageIdentity[];
}



// ---------------------------------------------------------------------------
// Candidate identity.
//
// A `path#name` key is NOT unique: two anonymous arrows written on the SAME line
// both get `foo#anon@30`. The COLUMN is what tells them apart, so every map that
// holds candidates keys by `path#name@line:column` through THIS helper — one
// string format, so a miss is a real miss and never a formatting difference.
// ---------------------------------------------------------------------------

const candidateKey = (item) => `${item?.path ?? ""}#${item?.name ?? ""}@${item?.line ?? ""}:${item?.column ?? ""}`;

// The position-free identity, used ONLY as a fallback for a finding place that
// was recorded without a column (older code paths): every candidate that shares
// this file and name.
const candidateNameKey = (item) => `${item?.path ?? ""}#${item?.name ?? ""}`;

const flatType = (value) =>
	String(value ?? "")
		.replace(/\s+/g, " ")
		.trim();

// Build the two maps every lookup needs in one pass: the unique key, and the
// path#name bucket the column-less fallback scans.
const candidateIndex = (list) => {
	const byKey = new Map();
	const byName = new Map();
	for (const item of list ?? []) {
		if (!item) continue;
		byKey.set(candidateKey(item), item);
		const nameKey = candidateNameKey(item);
		const bucket = byName.get(nameKey);
		if (bucket) bucket.push(item);
		else byName.set(nameKey, [item]);
	}

	return { byKey, byName };
};

// Resolve the exact candidate a finding place names. Exact position first; when
// the place has no column, narrow by line (and, if still ambiguous, by the
// return type the finding recorded), then fall back to the first declaration
// (overloads resolve to the same body).
const lookupCandidate = (index, place, expectedReturnType = null) => {
	if (!index || !place) return null;
	if (place.line != null && place.column != null) {
		const exact = index.byKey.get(candidateKey(place));
		if (exact) return exact;
	}
	const same = index.byName.get(candidateNameKey(place)) ?? [];
	if (same.length === 0) return null;
	if (same.length === 1) return same[0];
	if (place.column != null) {
		const byColumn = same.filter((item) => item.column === place.column);
		if (byColumn.length === 1) return byColumn[0];
	}
	if (place.line != null) {
		const byLine = same.filter((item) => item.line === place.line);
		if (byLine.length === 1) return byLine[0];
		if (byLine.length > 1 && expectedReturnType != null) {
			const wanted = flatType(expectedReturnType);
			const matched = byLine.find((item) => flatType(item.returnType) === wanted);
			if (matched) return matched;
		}
		if (byLine.length > 0) return byLine[0];
	}

	return same[0];
};

// ---------------------------------------------------------------------------
// buildCandidate(descriptor, config)
//
// A descriptor is the raw, framework-neutral function record produced by
// playgrounds/typescript.js. The candidate is the fully-normalized form that all
// matcher groups consume. Comparison only happens on candidates, i.e. after
// normalization and unrolling — never on raw source.
//
// THE FORM CARRIES MULTISETS, NOT TREES (§2.3, §5.4). The descriptor carries the
// parser's raw record — the function body's AST (`bodyTree`), the file's whole
// text (`rawText`), the raw declaration sites and parameter list — and that raw
// record is consumed HERE, ONCE, while the `SourceFile` is still alive, to answer
// the §2.3 features as plain data. The answer is a kilobyte of multisets, hashes
// and counts; the matchers read those and never walk the tree. So the raw AST
// never becomes part of the form (§5.4): the candidate names EXACTLY the
// features the document lists and nothing else.
// ---------------------------------------------------------------------------

const buildCandidate = (descriptor, limits: CandidateLimits) => {
	const body = descriptor.bodyTree;

	return {
		// The identity and position every layer names the candidate by.
		name: descriptor.name,
		line: descriptor.line,
		endLine: descriptor.endLine,
		column: descriptor.column,
		nameSite: descriptor.nameSite,
		returnType: descriptor.returnType,
		partial: !!descriptor.partial,
		// The signature, whose `signatureKey` IS the §2.3 signature hash.
		signature: buildSignature(descriptor),
		// The §2.3 features of the body, each plain data:
		//   unigrams    the unigram multiset of AST nodes (kind → count)
		//   steps       the ordered control-flow skeletons
		//   calls       the call/target multiset
		//   nodes       how big the body is
		//   structure   whether the shape is worth comparing, and on what evidence
		//   usages      every declaration this body merely USES (a dependency, not a copy)
		unigrams: buildFeatureMultiset(body),
		leaves: buildLeafBag(body),
		steps: flowSequence(body).slice(0, limits.maxSteps),
		calls: buildCallBag(body),
		nodes: tree_.nodes(body),
		structure: tree_.structure(body, limits.structureNodes),
		usages: usagesOf(body).slice(0, limits.maxUsages),
	};
};

export { buildCandidate, candidateKey, candidateNameKey, candidateIndex, lookupCandidate };
