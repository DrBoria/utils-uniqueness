"use strict";

// THE WORKFLOW — the product's pipeline: normalized data → filter → match →
// decision-maker → report. The workflow moved here from `rules/index.ts`, with
// the helpers it alone uses.
//
// The product's normalized data is read back through `readEntities` — every file's
// rows as the pass carries them, this run's answer or an earlier run's. Nothing
// here opens a program: the worker owns it, and the normalizer answered each
// function as a pure function of the file.

import * as path from "node:path";

import type { RuleReport } from "@md-code/eslint-plugin/report/cli";
import type { IndexedScope, StoredEntity } from "@md-code/eslint-plugin/index/worker";
import { readEntities } from "@md-code/eslint-plugin/index/worker";
import { readSource } from "@md-code/utils/fs";

import type { DEFAULTS } from "@md-code/utils-uniqueness/config/defaults";
import { scoringOf } from "@md-code/utils-uniqueness/config/defaults";
import { normalizeFolders } from "@md-code/utils-uniqueness/config/paths";
import { TIER } from "@md-code/utils-uniqueness/constants";
import { dedupPairs, decideMatchedPair } from "@md-code/utils-uniqueness/decision-maker";
import type { Match } from "@md-code/utils-uniqueness/decision-maker";
import type { Dropped, Filtered } from "@md-code/utils-uniqueness/filter/index";
import { corpusOf, filterOf } from "@md-code/utils-uniqueness/filter/index";
import { matchPair } from "@md-code/utils-uniqueness/matcher/index";
import type { Candidate } from "@md-code/utils-uniqueness/normalizer/candidate";
import type { NormalizedFileData } from "@md-code/utils-uniqueness/normalizer/record";
import { groupMatches, matchesOfDecisions, writePage } from "@md-code/utils-uniqueness/report/index";
import { RULE_ID } from "@md-code/utils-uniqueness/constants";

/** One row of the page's findings: the ESLint descriptor of one decided match. */
type CatalogFinding = {
	readonly path: string;
	readonly line: number;
	readonly endLine: number;
	readonly column: number;
	readonly severity: number;
	readonly message: string;
	readonly pairA: string;
	readonly pairB: string;
};

/** One side of a pair as the page's catalog reads it. */
const sideOf = (candidate: Candidate): Record<string, unknown> => ({
	name: candidate.name,
	path: candidate.path,
	line: candidate.line,
	endLine: candidate.endLine,
	column: candidate.column,
});

/** The tier as the page's severity: an `error` is a 2, any other verdict is a 1. */
const severityOfTier = (match: { readonly tier: string | null }): number => (match.tier === TIER.Error ? 2 : 1);

/** The finding a decided match makes for the page: the place, the sentence, the two names. */
const findingOf = (match: { readonly app: Candidate; readonly canon: Candidate; readonly tier: string | null; readonly reason: string }): CatalogFinding => {
	const line = match.app.line || 1;

	return {
		path: match.app.path,
		line,
		endLine: typeof match.app.endLine === "number" ? match.app.endLine : line,
		column: typeof match.app.column === "number" ? match.app.column : 1,
		severity: severityOfTier(match),
		message: match.reason,
		pairA: match.app.name,
		pairB: match.canon.name,
	};
};

/** One pair the filter set aside, as the page's Filtered tab reads it. */
const droppedRowOf = (dropped: Dropped): Record<string, unknown> => ({
	match: { a: sideOf(dropped.app), b: sideOf(dropped.canon) },
	filter: dropped.filter,
	reason: dropped.reason,
});

/** The page's dropped rows: every pair the filter set aside, in the catalog's shape. */
const droppedRowsOf = (filtered: Filtered): readonly Record<string, unknown>[] => filtered.dropped.map(droppedRowOf);

/**
 * One stored row's form is this product's candidate: the normalizer answered it
 * and the worker stored it untouched. The workflow files each candidate under
 * its file's root-relative path — the identity the filter, the report and the
 * message name it by — while the declaration identities the checker resolved
 * (the workspace usages of a call) stay exactly as the pass answered them.
 * `null` when the row carries a shape this build cannot read as a candidate.
 */
const candidateOf = (path: string, row: StoredEntity): Candidate | null => {
	const form = row.form;
	if (typeof form !== "object" || form === null) return null;
	const record = form as Record<string, unknown>;
	if (typeof record.name !== "string") return null;

	return { ...(form as Candidate), path };
};

/**
 * The workflow: normalized data → filter → match → decision-maker → report.
 * The filter answers every rejection BEFORE a pair is matched; the matchers
 * only say what was compared; the decision-maker turns the engine's answer
 * into a verdict; the report groups, folds and writes the page.
 */
export const workflow = (indexed: IndexedScope, config: typeof DEFAULTS): RuleReport => {
	// The product's normalized data, read back through the stored entity rows.
	// The source text is read from the disk here — §5.4 holds no file's text for
	// the run, and a warm run has the file on disk just like a cold one.
	const files: NormalizedFileData[] = [];
	for (const [filePath, rows] of readEntities(indexed, RULE_ID)) {
		const text = readSource(path.resolve(indexed.root, filePath))?.text ?? "";
		const functions = rows.map((row) => candidateOf(filePath, row)).filter((candidate): candidate is Candidate => candidate !== null);
		files.push({ path: filePath, text, functions });
	}

	// ONE FOLDER FORM: the same normalised list `files()` indexed is the one
	// the filter compares a root-relative candidate path against.
	const folders = normalizeFolders(config.utilsFolder, indexed.root);

	// ── THE FILTER: the whole rejection step, before any matcher ──
	const corpus = corpusOf(files, folders);
	const filtered = filterOf(corpus, {
		utilsFolder: folders,
		knownDuplicates: config.knownDuplicates,
	});

	// ── THE MATCH + DECISION, STREAMED: each kept pair is put through the four
	// groups and the engine one at a time, and its observations are dropped the
	// moment its verdict is read. A run that judges a hundred thousand pairs holds
	// only the handful that reached the cut — never a pile of observations.
	const scoring = scoringOf(config);
	const decided: Match[] = [];
	for (const pair of filtered.kept) {
		const match = decideMatchedPair(matchPair(pair, scoring), scoring);
		if (match !== null) decided.push(match);
	}
	const matches = dedupPairs(decided);

	// ── THE REPORT: groups fold their pairs into one row, the rest report ──
	const reportable = new Set(files.map((file) => file.path));
	const { groups, matches: groupMessages, foldedIds } = groupMatches({
		matches,
		reportable,
		statementFile: undefined,
		groupMinMembers: config.groupMinMembers,
	});
	const keptMatches = matchesOfDecisions(matches, foldedIds);

	// THE PAGE DRAWS THE PAIRS THE LINTER CAN REPORT: every decided pair
	// whose application side is a file this run indexed. The pair rows the
	// page joins to its verdicts are the same rows the terminal prints, so
	// both numbers are the same number.
	writePage(
		{
			root: indexed.root,
			overviewPath: config.overviewPath,
			files,
			functions: corpus.functions,
			canonical: corpus.canonical,
			matches,
			dropped: droppedRowsOf(filtered),
			groups,
		},
		matches.filter((match) => reportable.has(match.app.path)).map(findingOf),
	);

	return { matches: [...keptMatches, ...groupMessages] };
};