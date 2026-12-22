"use strict";

// packages/utils-uniqueness/report/annotate.ts — WHY A ROW IS "SIMILAR": the
// four groups, marked ON THE CODE.
//
// A pair of different functions can still be similar, and the reader who sees
// two different names is right to ask "what exactly is the same here?". The
// answer is not four numbers in a separate panel; it is a mark per comparison
// group on the very lines those groups looked at:
//
//   signature   the declaration: parameter list and return type
//   structure   which constructs appear (`if`, `call`, `return`, `?.`...)
//   ast         the expression itself, with every name replaced by `$`
//   controlFlow branch and exit keywords, in order
//
// A group's mark is `same` when THAT group cannot tell the two rows apart, and
// `differs` when it can. That is what makes a 0.66 understandable: three groups
// painted green on the same rows and one red is literally "same shape, other
// operation".
//
// The marks are a READER'S AID computed from the two texts, not the matcher: the
// matcher works on normalized trees. They are labelled as such in the UI and the
// authoritative numbers always come from `decision`.

import type { DiffRow } from "./diff.js";
import { textOfSide } from "./diff.js";

/** The four comparison groups of a pair row. */
type RowSignal = "signature" | "structure" | "ast" | "controlFlow";

/** A row's verdict per group: `same`, `differs`, or absent (the group says
 * nothing about this row — a blank line, a comment, a row with no branch). */
type RowMarks = Partial<Record<RowSignal, "same" | "differs">>;

/** The raw comparison of one row per group, for the Detail panel. */
type RowAnnot = Partial<Record<RowSignal, { readonly left?: string | readonly string[] | null; readonly right?: string | readonly string[] | null }>>;

/** The words JavaScript reserves: the grammar's own list, not one of ours. */
const KEYWORDS: ReadonlySet<string> = new Set(
        [
                "if", "else", "for", "while", "do", "switch", "return", "catch", "case", "throw", "try", "finally",
                "default", "function", "const", "let", "var", "class", "extends", "implements", "interface", "type",
                "enum", "async", "export", "import", "from", "as", "true", "false", "null", "undefined", "new",
                "typeof", "in", "of", "delete", "void", "await", "yield", "instanceof", "super", "constructor",
        ],
);

/** The words a reader sees as the opener or exit of a block. */
const BRANCH_WORDS: ReadonlySet<string> = new Set([
        "if", "else", "for", "while", "do", "switch", "return", "catch", "case", "throw", "try", "finally",
]);

const OPERATOR_RE = /\?\.|=>|===|!==|==|!=|<=|>=|\+\+|--|\+=|-=|\?\?|\|\||&&|\?/g;
const CALL_RE = /([A-Za-z_$][\w$]*)\s*\(/g;
const WORD_RE = /[A-Za-z_$][\w$]*/g;
const IDENTIFIER_RE = /[A-Za-z_$][\w$]*/g;

/** Comments and string bodies are not expression structure: a changed message is
 * not a changed operation, so they are blanked before any comparison. */
const strip = (text: string): string =>
        text
                .replace(/`(?:\\.|[^`\\])*`/g, '""')
                .replace(/"(?:\\.|[^"\\])*"/g, '""')
                .replace(/'(?:\\.|[^'\\])*'/g, '""')
                .replace(/\/\/.*$/gm, "")
                .replace(/\/\*[\s\S]*?\*\//g, "");

const words = (text: string): readonly string[] => strip(text).match(WORD_RE) ?? [];

/** Every name becomes `$`: this is the "same expression, renamed" test the AST
 * group performs on the tree. */
const generalize = (text: string): string =>
        strip(text).replace(IDENTIFIER_RE, (word) => (KEYWORDS.has(word) ? word : "$"));

/** The constructs of a row: its keywords, its calls (`call:$` for any name) and
 * its operators. */
const constructs = (text: string): ReadonlySet<string> => {
        const set = new Set<string>();
        const stripped = strip(text);
        for (const word of stripped.match(WORD_RE) ?? []) if (KEYWORDS.has(word)) set.add(word);
        for (const match of stripped.matchAll(CALL_RE)) set.add(`call:${KEYWORDS.has(match[1] ?? "") ? match[1] : "$"}`);
        for (const match of stripped.matchAll(OPERATOR_RE)) set.add(match[0]);

        return set;
};

/** The branch and exit words of a row, in order. */
const branches = (text: string): readonly string[] => words(text).filter((word) => BRANCH_WORDS.has(word));

const sameSet = (left: ReadonlySet<string>, right: ReadonlySet<string>): boolean =>
        left.size === right.size && [...left].every((item) => right.has(item));

/** The declaration part of a line: the parameter list plus whatever sits between
 * `)` and `{` (the return type). `null` when the line is not a declaration head. */
const signatureOf = (text: string): string | null => {
        const stripped = strip(text);
        const open = stripped.indexOf("(");
        if (open === -1) return null;
        let depth = 0;
        for (let i = open; i < stripped.length; i += 1) {
                if (stripped[i] === "(") depth += 1;
                if (stripped[i] === ")") {
                        depth -= 1;
                        if (depth === 0) {
                                const body = stripped.indexOf("{", i);
                                const tail = body === -1 ? stripped.slice(i + 1) : stripped.slice(i + 1, body);

                                return `${stripped.slice(open, i + 1)}${tail}`.replace(/\s+/g, " ").trim();
                        }
                }
        }

        return null;
};

/** One row → the four groups' verdicts and their raw comparison. An EQUAL row is
 * the strongest statement a group can make: the two lines are character-for-
 * character identical, so every group agrees on it. */
const annotateRow = (row: DiffRow, index: number): { marks: RowMarks; annot: RowAnnot } => {
        const marks: RowMarks = {};
        const annot: RowAnnot = {};
        if (row.type === "equal") {
                return {
                        marks: { signature: "same", structure: "same", ast: "same", controlFlow: "same" },
                        annot,
                };
        }

        const left = textOfSide(row.left);
        const right = textOfSide(row.right);
        if (left.trim() === "" && right.trim() === "") return { marks, annot };

        if (index === 0) {
                const a = signatureOf(left);
                const b = signatureOf(right);
                annot.signature = { left: a, right: b };
                if (a !== null || b !== null) marks.signature = a === b ? "same" : "differs";
        }

        const leftConstructs = constructs(left);
        const rightConstructs = constructs(right);
        annot.structure = { left: [...leftConstructs], right: [...rightConstructs] };
        if (leftConstructs.size > 0 || rightConstructs.size > 0) {
                marks.structure = sameSet(leftConstructs, rightConstructs) ? "same" : "differs";
        }

        const leftAst = generalize(left).replace(/\s+/g, " ").trim();
        const rightAst = generalize(right).replace(/\s+/g, " ").trim();
        annot.ast = { left: leftAst, right: rightAst };
        if (leftAst !== "" || rightAst !== "") marks.ast = leftAst === rightAst ? "same" : "differs";

        const leftFlow = branches(left);
        const rightFlow = branches(right);
        annot.controlFlow = { left: leftFlow, right: rightFlow };
        if (leftFlow.length > 0 || rightFlow.length > 0) {
                marks.controlFlow = leftFlow.join(",") === rightFlow.join(",") ? "same" : "differs";
        }

        return { marks, annot };
};

/** The verdicts of every row: `[marks, annot]`, aligned with the rows. */
const annotateRows = (rows: readonly DiffRow[]): readonly { marks: RowMarks; annot: RowAnnot }[] =>
        rows.map((row, index) => annotateRow(row, index));

export { annotateRow, annotateRows, branches, constructs, generalize, signatureOf };
export type { RowAnnot, RowMarks, RowSignal };
