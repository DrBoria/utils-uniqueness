"use strict";

// packages/utils-uniqueness/report/diff.ts — the diff engine behind the viewer.
//
// Two levels, the same split an IDE makes:
//   LINE  — an LCS over the two bodies, so a moved/renamed line is shown as a
//           change at the same row instead of a delete+add block;
//   WORD  — inside a changed row, an LCS over tokens, so the reader sees the
//           ONE identifier that differs (`money` vs `cash`) instead of two
//           fully-red lines.
//
// Nothing here knows about utilities, verdicts or the report — it takes two
// arrays of lines and returns the rows the pair board draws.

/** The kind of a diff row, as the board reads it. */
export type DiffRowType = "equal" | "change" | "add" | "remove";

/** One segment of a changed row: the text and whether it differs. */
export interface WordSegment {
        readonly text: string;
        readonly changed: boolean;
}

/** One side of a row: its line number and either its text or its segments. */
export interface DiffSide {
        readonly no: number | null;
        readonly text?: string;
        readonly words?: readonly WordSegment[];
}

/**
 * One row of the diff: a kind and the two sides. `left`/`right` are what the
 * lenses read (`row.left.no`); `cells` is the same two sides by column index,
 * what the board paints — one source, two addresses.
 */
export interface DiffRow {
        readonly type: DiffRowType;
        readonly left: DiffSide | null;
        readonly right: DiffSide | null;
        readonly cells: readonly (DiffSide | null)[];
}

/** How a source line is cut into comparable words: identifiers, runs of space,
 * and single punctuation marks — the separators are kept, so joining the
 * tokens of a row gives the line back. */
const WORD_TOKEN_RE = /[\w$]+|\s+|[^\w$\s]/g;

/** Above this many tokens a changed row is shown as two changed lines, not a
 * word diff: the table would cost more than the reader gains. */
const MAX_WORD_TOKENS = 400;

const splitTokens = (text: string): readonly string[] => text.match(WORD_TOKEN_RE) ?? [];

type Op =
        | { readonly type: "equal"; readonly left: number; readonly right: number }
        | { readonly type: "add"; readonly right: number }
        | { readonly type: "remove"; readonly left: number };

/** The LCS path through two sequences: `equal` where the items matched,
 * otherwise the side with the larger prefix count. */
const lcsOf = (a: readonly string[], b: readonly string[]): readonly Op[] => {
        const rows = a.length + 1;
        const cols = b.length + 1;
        const table = new Uint16Array(rows * cols);
        for (let i = 1; i < rows; i += 1) {
                for (let j = 1; j < cols; j += 1) {
                        table[i * cols + j] =
                                a[i - 1] === b[j - 1]
                                        ? table[(i - 1) * cols + (j - 1)] + 1
                                        : Math.max(table[(i - 1) * cols + j], table[i * cols + (j - 1)]);
                }
        }

        const ops: Op[] = [];
        let i = a.length;
        let j = b.length;
        while (i > 0 || j > 0) {
                if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
                        ops.push({ type: "equal", left: i - 1, right: j - 1 });
                        i -= 1;
                        j -= 1;
                } else if (j > 0 && (i === 0 || table[i * cols + (j - 1)] >= table[(i - 1) * cols + j])) {
                        ops.push({ type: "add", right: j - 1 });
                        j -= 1;
                } else {
                        ops.push({ type: "remove", left: i - 1 });
                        i -= 1;
                }
        }

        return ops.reverse();
};

/** Word-level diff of one changed row: both sides get their tokens split into
 * segments so the board can underline only what differs. */
const diffWords = (leftText: string, rightText: string): { left: readonly WordSegment[]; right: readonly WordSegment[] } => {
        const left = splitTokens(leftText);
        const right = splitTokens(rightText);
        if (left.length > MAX_WORD_TOKENS || right.length > MAX_WORD_TOKENS) {
                return {
                        left: [{ text: leftText, changed: true }],
                        right: [{ text: rightText, changed: true }],
                };
        }

        const push = (out: WordSegment[], text: string, changed: boolean): void => {
                const last = out[out.length - 1];
                if (last !== undefined && last.changed === changed) out[out.length - 1] = { text: last.text + text, changed };
                else out.push({ text, changed });
        };

        const leftOut: WordSegment[] = [];
        const rightOut: WordSegment[] = [];
        for (const op of lcsOf(left, right)) {
                if (op.type === "equal") {
                        push(leftOut, left[op.left] ?? "", false);
                        push(rightOut, right[op.right] ?? "", false);
                } else if (op.type === "remove") push(leftOut, left[op.left] ?? "", true);
                else push(rightOut, right[op.right] ?? "", true);
        }

        return { left: leftOut, right: rightOut };
};

const lineRow = (
        type: DiffRowType,
        leftNo: number | null,
        leftText: string | undefined,
        rightNo: number | null,
        rightText: string | undefined,
): DiffRow => {
        // An equal row keeps its text. A row that differs stores its text ONCE,
        // as segments: a changed row as the word diff of both sides (the reader
        // sees the ONE identifier that differs), a one-sided row as one whole
        // changed segment. Keeping `text` and `words` both doubled the page
        // size on a real run.
        const oneSided = (no: number | null, text: string | undefined): DiffSide | null =>
                no === null ? null : { no, words: [{ text: text ?? "", changed: true }] };

        let left: DiffSide | null;
        let right: DiffSide | null;
        if (type === "equal") {
                left = leftNo === null ? null : { no: leftNo, text: leftText ?? "" };
                right = rightNo === null ? null : { no: rightNo, text: rightText ?? "" };
        } else if (type === "change" && leftNo !== null && rightNo !== null) {
                const words = diffWords(leftText ?? "", rightText ?? "");
                left = { no: leftNo, words: words.left };
                right = { no: rightNo, words: words.right };
        } else {
                left = oneSided(leftNo, leftText);
                right = oneSided(rightNo, rightText);
        }

        return { type, left, right, cells: [left, right] };
};

/**
 * The diff rows of two bodies: equal lines paired, a run of removed lines
 * paired with the run of added lines that follows it (a changed line is one
 * `change` row, not a red line above a green one), the unpaired rest as
 * one-sided rows.
 */
export const diffRowsOf = (
        leftLines: readonly string[],
        rightLines: readonly string[],
        leftOffset: number,
        rightOffset: number,
): readonly DiffRow[] => {
        const rows: DiffRow[] = [];
        const ops = lcsOf(leftLines, rightLines);
        let k = 0;
        while (k < ops.length) {
                const op = ops[k];
            if (op !== undefined && op.type === "equal") {
                        rows.push(lineRow("equal", op.left + leftOffset, leftLines[op.left], op.right + rightOffset, rightLines[op.right]));
                        k += 1;
                        continue;
                }

                const removes: number[] = [];
                const adds: number[] = [];
                while (k < ops.length && ops[k]?.type === "remove") {
                        removes.push((ops[k] as { readonly left: number }).left);
                        k += 1;
                }
                while (k < ops.length && ops[k]?.type === "add") {
                        adds.push((ops[k] as { readonly right: number }).right);
                        k += 1;
                }
                const paired = Math.min(removes.length, adds.length);
                for (let n = 0; n < paired; n += 1) {
                        const leftAt = removes[n] ?? 0;
                        const rightAt = adds[n] ?? 0;
                        rows.push(lineRow("change", leftAt + leftOffset, leftLines[leftAt], rightAt + rightOffset, rightLines[rightAt]));
                }
                for (let n = paired; n < removes.length; n += 1) {
                        const leftAt = removes[n] ?? 0;
                        rows.push(lineRow("remove", leftAt + leftOffset, leftLines[leftAt], null, undefined));
                }
                for (let n = paired; n < adds.length; n += 1) {
                        const rightAt = adds[n] ?? 0;
                        rows.push(lineRow("add", null, undefined, rightAt + rightOffset, rightLines[rightAt]));
                }
        }

        return rows;
};

/** The text of one side of a row, whether it is stored as text or as segments. */
export const textOfSide = (side: DiffSide | null | undefined): string =>
        side === null || side === undefined
                ? ""
                : side.text !== undefined
                        ? side.text
                        : (side.words ?? []).map((segment) => segment.text).join("");

export { diffWords, lcsOf };
export type { Op };
