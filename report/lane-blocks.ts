"use strict";

// packages/utils-uniqueness/report/lane-blocks.ts — the rows of a pair: the LCS
// diff of the two bodies with every group's verdict on each row.
//
// The rows feed the Detail panel only. They draw NO ribbons: the pair's arcs
// come from the matchers' own observations (the pair's connection lists), one
// arc per pair of rows, and a block layer that joined rows of the same verdict
// into one arc per group is gone — the board has one arc per compared piece,
// never a layer of "row N ↔ row M".

import type { ReportPair } from "@md-code/sections/report";

import { annotateRows } from "./annotate.js";
import type { RowAnnot, RowMarks } from "./annotate.js";
import { diffRowsOf } from "./diff.js";
import type { DiffRow, DiffSide } from "./diff.js";

/** One row of a pair as the board reads it (`ReportPair.rows[]`). */
type ReportPairRow = NonNullable<ReportPair["rows"]>[number];
/** One cell of a pair row (`ReportPairCell`). */
type ReportPairCell = NonNullable<ReportPairRow["left"]>;
/** One group's marks on a pair row (`ReportPairRowMarks`). */
type ReportPairRowMarks = NonNullable<ReportPairRow["marks"]>;
/** One group's raw material on a pair row (`ReportPairRowAnnot`). */
type ReportPairRowAnnot = NonNullable<ReportPairRow["annot"]>;

/** One cell of a row, typed for the board. */
const boardCellOf = (side: DiffSide | null | undefined): ReportPairCell | null => {
	if (side === null || side === undefined) return null;

	return {
		no: side.no,
		text: side.text,
		words: side.words?.map((segment) => ({ text: segment.text })),
	};
};

/** The verdicts of `annotateRows`, retyped into the pair row's own mark shape. */
const verdictMarksOf = (marks: RowMarks): ReportPairRowMarks => ({
	signature: marks.signature,
	structure: marks.structure,
	ast: marks.ast,
	controlFlow: marks.controlFlow,
});

/** The raw comparison per group, in the board's annot shape. */
const verdictAnnotOf = (annot: RowAnnot): ReportPairRowAnnot => ({
	signature: { left: annot.signature?.left ?? null, right: annot.signature?.right ?? null },
	structure: { left: annot.structure?.left ?? [], right: annot.structure?.right ?? [] },
	ast: { left: annot.ast?.left ?? "", right: annot.ast?.right ?? "" },
	flow: { left: annot.controlFlow?.left ?? [], right: annot.controlFlow?.right ?? [] },
});

const annotatePairRows = (rows: readonly DiffRow[]): readonly ReportPairRow[] => {
	const verdicts = annotateRows(rows);

	return rows.map((row, index) => {
		const verdict = verdicts[index] ?? { marks: {}, annot: {} };

		return {
			type: row.type,
			left: boardCellOf(row.left),
			right: boardCellOf(row.right),
			cells: row.cells.map(boardCellOf),
			marks: verdictMarksOf(verdict.marks),
			annot: verdictAnnotOf(verdict.annot),
		};
	});
};

/**
 * The pair's rows (the LCS diff of the two bodies) with each group's verdict on
 * every row — the Detail panel's rows. No lanes are returned: the board's arcs
 * are the pair's own connection lists, one arc per pair of rows.
 */
export const laneBlocksOf = (
	leftLines: readonly string[],
	rightLines: readonly string[],
	leftStart: number,
	rightStart: number,
): { readonly rows: readonly ReportPairRow[] } => {
	const rows = diffRowsOf(leftLines, rightLines, leftStart, rightStart);

	return { rows: annotatePairRows(rows) };
};

export type { DiffRow, DiffSide, LaneBlocks };

interface LaneBlocks {
	readonly rows: readonly ReportPairRow[];
}
