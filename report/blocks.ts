"use strict";

// packages/utils-uniqueness/report/blocks.ts — from row verdicts to BLOCKS and
// SEGMENTS.
//
// The rule is one and it comes from the data:
//
//   block = the longest run of consecutive rows where row.marks[signal] === "same"
//
// Each block is a SEGMENT of its group's lane: the rows it covers on the left
// column and on the right. The board draws ONE RIBBON per segment, with the
// block's first line as its caption — so two matched rows with an unmatched row
// between them get two ribbons, never one ribbon over the gap.
//
// A row that is `differs` for the group is a one-sided stub: the row it sits on
// becomes a segment with the other side empty, so the reader sees where the two
// bodies part.

import type { RowMarks, RowSignal } from "./annotate.js";
import type { DiffRow } from "./diff.js";

/** One contiguous correspondence: the rows (line numbers) each column covers. */
interface BlockSegment {
        readonly left: readonly string[];
        readonly right: readonly string[];
}

/** The blocks of one group: the `same` runs, each as a segment. */
interface GroupBlocks {
        readonly signal: RowSignal;
        readonly blocks: readonly BlockSegment[];
        /** The rows the group judged `differs`: one stub each. */
        readonly stubs: readonly BlockSegment[];
        /** How many rows the group judged `same`, of those it judged at all. */
        readonly sameCount: number;
        readonly judgedCount: number;
}

const lineOf = (side: { readonly no: number | null } | null | undefined): string | null =>
        side === null || side === undefined || side.no === null ? null : String(side.no);

/** The blocks of one group over the annotated rows. */
const blocksOf = (rows: readonly DiffRow[], marks: readonly RowMarks[], signal: RowSignal): GroupBlocks => {
        const blocks: BlockSegment[] = [];
        const stubs: BlockSegment[] = [];
        let left: string[] = [];
        let right: string[] = [];
        let sameCount = 0;
        let judgedCount = 0;

        const close = (): void => {
                if (left.length > 0 || right.length > 0) blocks.push({ left, right });
                left = [];
                right = [];
        };

        rows.forEach((row, index) => {
                const verdict = marks[index]?.[signal];
                if (verdict === undefined) {
                        // A row the group says nothing about does not break a block.
                        return;
                }
                judgedCount += 1;
                if (verdict === "same") {
                        sameCount += 1;
                        const leftLine = lineOf(row.left);
                        const rightLine = lineOf(row.right);
                        if (leftLine !== null) left.push(leftLine);
                        if (rightLine !== null) right.push(rightLine);

                        return;
                }
                close();
                const leftLine = lineOf(row.left);
                const rightLine = lineOf(row.right);
                stubs.push({ left: leftLine === null ? [] : [leftLine], right: rightLine === null ? [] : [rightLine] });
        });
        close();

        return { signal, blocks, stubs, sameCount, judgedCount };
};

/** The blocks of every group over the annotated rows. */
const blocksOfRows = (
        rows: readonly DiffRow[],
        marks: readonly RowMarks[],
        signals: readonly RowSignal[],
): Readonly<Record<RowSignal, GroupBlocks>> => {
        const out = {} as Record<RowSignal, GroupBlocks>;
        for (const signal of signals) out[signal] = blocksOf(rows, marks, signal);

        return out;
};

export { blocksOf, blocksOfRows };
export type { BlockSegment, GroupBlocks };
