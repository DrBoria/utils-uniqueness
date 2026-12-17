"use strict";

// THE FILTER: the pairs to judge, and every rejection, answered BEFORE the
// matchers see a pair. It runs after normalization and before matching:
//
//   · the comparable corpus is assembled from the normalized functions;
//   · every candidate is put against every canonical util the layers allow;
//   · a pair of the same file (same nesting, or overlapping lines) is not a copy;
//   · a body too different in size cannot be one;
//   · anonymous callbacks, compositions, structureless one-liners and declared
//     known duplicates are refused here, with the reason kept for the page.
//
// No filter here is a hidden threshold: each one answers what the two functions
// ARE, never how similar they look.

import { render } from "@md-code/utils-uniqueness/report/errorTypes/codes";
import { SIZE_RATIO } from "@md-code/utils-uniqueness/config/defaults";
import { canSeeCanon, inUtilsFolder } from "@md-code/utils-uniqueness/config/paths";
import type { Candidate } from "@md-code/utils-uniqueness/normalizer/candidate";
import type { NormalizedFileData } from "@md-code/utils-uniqueness/normalizer/record";
import * as dropAnonymous from "./anonymous";
import * as dropKnown from "./known-duplicates";
import * as dropNoStructure from "./no-structure";
import * as dropSharedUsages from "./shared-usages";
import * as dropUsages from "./usages";

/** The comparable corpus of one run: every normalized function, once. */
export interface Corpus {
	readonly files: readonly string[];
	readonly functions: readonly Candidate[];
	readonly canonical: readonly Candidate[];
}

/** One candidate and the canonical it is compared with. */
export interface Pair {
	readonly app: Candidate;
	readonly canon: Candidate;
}

/** One pair the filter set aside: the two sides, the filter that refused it and its sentence. */
export interface Dropped {
	readonly app: Candidate;
	readonly canon: Candidate;
	readonly filter: string;
	readonly reason: string;
}

/** What the filter answers: the pairs the matchers may read, and the pairs it set aside. */
export interface Filtered {
	readonly kept: readonly Pair[];
	readonly dropped: readonly Dropped[];
}

const FILTERS = [dropAnonymous, dropUsages, dropSharedUsages, dropNoStructure] as const;

/** The corpus: every normalized function, and the canonical ones the folders name. */
export const corpusOf = (files: readonly NormalizedFileData[], folders: readonly string[]): Corpus => {
	const functions = files.flatMap((file) => file.functions);
	const canonical = folders.length === 0 ? functions : functions.filter((item) => inUtilsFolder(item.path, folders));

	return { files: files.map((file) => file.path), functions, canonical };
};

// `name#anon@line` markers aside, a name nested deeper keeps its ancestor as a
// dot-prefix: `load` inside `store.load` is not a pair worth reporting.
const nestedName = (inner: string, outer: string): boolean => {
	const head = inner.split("#")[0] ?? inner;
	const base = outer.split("#")[0] ?? outer;

	return head === base || head.startsWith(`${base}.`) || head.endsWith(`.${base}`);
};

const sameNesting = (a: string, b: string): boolean => nestedName(a, b) || nestedName(b, a);

const overlaps = (a: Candidate, b: Candidate): boolean => {
	if (a.path !== b.path) return false;

	return a.line <= b.endLine && b.line <= a.endLine;
};

/** Whether two bodies are close enough in size to be a copy of one another. */
const sizeComparable = (a: Candidate, b: Candidate): boolean => {
	if (a.nodes === 0 && b.nodes === 0) return true;

	return a.nodes <= b.nodes * SIZE_RATIO && b.nodes <= a.nodes * SIZE_RATIO;
};

/**
 * THE PAIRS OF ONE CORPUS: every application function against every canonical
 * util the layers allow. `canSeeCanon` is the only rule about WHICH canonical a
 * path may duplicate (an inner layer may duplicate an outer one, never the
 * reverse), and a declaration is never compared with another declaration of its
 * own file.
 */
export const pairsOf = (corpus: Corpus, folders: readonly string[]): Pair[] => {
	const pairs: Pair[] = [];
	for (const app of corpus.functions) {
		for (const canon of corpus.canonical) {
			if (canon.path === app.path && (sameNesting(app.name, canon.name) || overlaps(app, canon))) continue;
			if (!canSeeCanon(app.path, canon.path, folders)) continue;
			if (!sizeComparable(app, canon)) continue;
			pairs.push({ app, canon });
		}
	}

	return pairs;
};

const reasonOf = (hit: { readonly code: string; readonly params: Record<string, unknown> }): string => {
	try {
		return render(hit.code, hit.params);
	} catch {
		return hit.code;
	}
};

/** The pair chain: the first filter with a reason wins; a known duplicate excuses the pair. */
export const applyFilters = (pairs: readonly Pair[], knownDuplicates: readonly (readonly string[])[] = []): Filtered => {
	const kept: Pair[] = [];
	const dropped: Dropped[] = [];
	for (const pair of pairs) {
		let hit: { readonly filter: string; readonly reason: string } | null = null;
		for (const filter of FILTERS) {
			const verdict = filter.test(pair);
			if (verdict !== null) {
				hit = { filter: filter.name, reason: reasonOf(verdict) };
				break;
			}
		}
		if (hit === null) {
			const known = dropKnown.test(pair, knownDuplicates);
			if (known !== null) hit = { filter: dropKnown.name, reason: known };
		}
		if (hit === null) kept.push(pair);
		else dropped.push({ app: pair.app, canon: pair.canon, filter: hit.filter, reason: hit.reason });
	}

	return { kept, dropped };
};

/** Everything the filter needs: the canon folders and the pairs the caller declared known. */
export interface FilterInput {
	readonly utilsFolder: readonly string[];
	readonly knownDuplicates: readonly (readonly string[])[];
}

/** The whole rejection step, after normalization and before the matchers. */
export const filterOf = (corpus: Corpus, input: FilterInput): Filtered =>
	applyFilters(pairsOf(corpus, input.utilsFolder), input.knownDuplicates);

export { sizeComparable };
