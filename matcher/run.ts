"use strict";

// packages/utils-uniqueness/matcher/run.ts — UU match worker entry point.

import type { Observation } from "@md-code/utils/evidence/scoring";
import type { UuRecordForm } from "../normalize/tap";
import { matchSignature } from "./signature";
import { matchStructure } from "./structure";
import { matchAst } from "./ast";
import { matchControlFlow } from "./control-flow";

export interface MatchPairInput {
	readonly recordA: number;
	readonly recordB: number;
	/** The Stream 1 form of record A, already decoded by the caller (`stream.readBlob`). */
	readonly formA: UuRecordForm;
	/** The Stream 1 form of record B, already decoded by the caller (`stream.readBlob`). */
	readonly formB: UuRecordForm;
}

/** One pair's result: the two ids and the observations the categories carried out. */
export interface MatchPairResult {
	readonly recordA: number;
	readonly recordB: number;
	readonly observations: readonly Observation[];
}

/** The UU match worker entry: run all categories over each pair, merge the observations. */
const runUuMatcher = (chunks: readonly MatchPairInput[]): readonly MatchPairResult[] => {
	const out: MatchPairResult[] = [];

	for (const chunk of chunks) {
		const observations: Observation[] = [
			...matchSignature([chunk.formA], [chunk.formB]),
			...matchStructure([chunk.formA], [chunk.formB]),
			...matchAst([chunk.formA], [chunk.formB]),
			...matchControlFlow([chunk.formA], [chunk.formB]),
		];

		out.push({ recordA: chunk.recordA, recordB: chunk.recordB, observations });
	}

	return out;
};

export { runUuMatcher };
