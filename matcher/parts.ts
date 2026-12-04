"use strict";

// Partial duplicates: a block inside a function body that is a copy of a
// canonical body. The unit is not the function (the owner is already reported),
// it is the block — and the suggestion names the canonical util it could call.

import { CODE } from "@md-code/utils-uniqueness/constants";
import { MIN_PART_CANON_NODES, MIN_PART_STATEMENTS } from "@md-code/utils-uniqueness/config/defaults";
import { appPairSizeComparable, matchPairs, sizeOf, type Match } from "@md-code/utils-uniqueness/decision-maker";
import { applyFilters } from "@md-code/utils-uniqueness/filter/index";
import { buildPartCandidate } from "@md-code/utils-uniqueness/normalize/candidate";
import { parseParts } from "@md-code/utils-uniqueness/playgrounds/typescript";
import { render } from "@md-code/utils-uniqueness/report/errorTypes/codes";

import { matchSignals } from "./index";

import type { Entity, FileEntry } from "@md-code/utils-uniqueness/corpus";
import type { Options } from "@md-code/utils-uniqueness/index/workflow";

/** The matcher the pairing asks, wired to the SAME knobs `decide` reads. */
const signalsOf = (a: Entity, b: Entity, config: Options): { pruned?: boolean; signals?: unknown } =>
	matchSignals(a, b, {
		reliability: (config.weights as { evidence?: Record<string, number> }).evidence,
		limits: config.limits,
		weights: config.weights,
		thresholds: config.thresholds,
	}) as { pruned?: boolean; signals?: unknown };

const comparableCanons = (part: Entity, canonUtils: readonly Entity[]): Entity[] =>
	canonUtils.filter((canon) => sizeOf(canon) >= MIN_PART_CANON_NODES && appPairSizeComparable(part, canon));

const findParts = (file: string, rel: string, canonUtils: readonly Entity[], config: Options): unknown[] => {
	const out: unknown[] = [];
	let parts: { owner?: string; rootTag?: string; line: number; endLine: number; column: number }[] = [];
	try {
		parts = parseParts(file, { minStatements: MIN_PART_STATEMENTS }) as typeof parts;
	} catch (error) {
		process.stderr.write(
			`${render(CODE.ParsePartsFailed, { path: rel, reason: error instanceof Error ? error.message : String(error) })}\n`,
		);

		return out;
	}
	for (const part of parts) {
		const candidate = { ...buildPartCandidate(part, config), path: rel } as Entity;
		const pool = comparableCanons(candidate, canonUtils).filter((canon) => canon.path !== rel);
		const ranked = applyFilters(matchPairs([candidate], pool, config, signalsOf)).kept.sort(
			(a, b) => b.decision.confidence - a.decision.confidence,
		);
		// A part with nothing to suggest is not a finding: every row below is
		// reported as "this block could be `best`", so an empty list has no place
		// in the report.
		if (ranked.length === 0) continue;
		out.push({ part, best: ranked[0], alt: ranked[1] ?? null, owner: part.owner, candidate });
	}

	return out;
};

const collectParts = (appFiles: readonly FileEntry[], canonUtils: readonly Entity[], config: Options): unknown[] => {
	if (!config.parts) return [];
	const rows: unknown[] = [];
	for (const { file, rel } of appFiles) {
		for (const found of findParts(file, rel, canonUtils, config) as {
			part: { owner?: string; rootTag?: string; line: number; endLine: number; column: number };
			best: Match | null;
			alt: Match | null;
		}[]) {
			const suggestions = [found.best, found.alt]
				.filter((entry): entry is Match => entry !== null)
				.map((match) => ({
					util: match.canon.name,
					path: match.canon.path,
					line: match.canon.line,
					column: match.canon.column ?? 0,
					confidence: match.decision.confidence,
					// The comparison groups the verdict was made of: a page that prints
					// "признак" must print the one the run measured, not re-score the block.
					signals: match.decision.signals,
					reason: match.reason ?? match.decision.reason ?? "",
				}));
			if (suggestions.length === 0) continue;
			rows.push({
				owner: found.part.owner,
				tag: found.part.rootTag,
				path: rel,
				line: found.part.line,
				endLine: found.part.endLine,
				column: found.part.column,
				suggestions,
			});
		}
	}

	return rows;
};

export { collectParts, comparableCanons, findParts };
