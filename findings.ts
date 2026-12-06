"use strict";

// The one place a matched pair becomes a reportable line. The KIND is the
// geometry (`duplicate` whole function / `duplicatedPart` one block), the SENTENCE
// is the decision-maker's own (score and the four category numbers, never a
// percentage and never the word "confidence"), and there is no severity of a
// finding: ESLint's configured severity is the only severity that exists.
//
// The build stores what this returns, the rule prints the stored row, and the live
// path builds the same row for an unsaved buffer — so a saved file and a dirty one
// cannot be described differently.

import { KIND, PART_MARKER, RULE_ID } from "@md-code/utils-uniqueness/constants";
import { DEFAULT_SEVERITY } from "@md-code/utils-uniqueness/config/defaults";
import type { Match } from "@md-code/utils-uniqueness/decision-maker";
import { sentenceOf } from "@md-code/utils-uniqueness/decision-maker";

/** The message ids the rule's `meta.messages` declares: one per finding kind. */
type MessageId = typeof KIND.Duplicate | typeof KIND.DuplicatedPart | typeof KIND.GroupOfDuplicates;

/** One stored finding: the row `utils_findings` holds, and the catalog reads. */
type FindingRow = {
	path: string;
	line: number;
	column: number;
	endLine: number;
	endColumn: number;
	// The STORAGE column of `utils_findings`, filled with ESLint's "error"
	// severity. It is not a verdict: what the reader sees is the severity their
	// own config gives this rule.
	severity: number;
	rule: string;
	message: string;
	pairA?: string | null;
	pairB?: string | null;
	// The kind is stored beside the sentence, so the rule answers with the right
	// message id without re-reading the text.
	kind?: string | null;
};

/** The thing the rule reports: a place, a message id and the sentence as data. */
type Descriptor = {
	line: number;
	column: number;
	endLine: number;
	endColumn: number;
	message: string;
	messageId: MessageId;
	data: { reason: string };
};

/** The message id of a finding kind: `duplicate` or `duplicatedPart`. */
const messageIdOf = (match: Match): MessageId => (match.decision.kind === KIND.DuplicatedPart ? KIND.DuplicatedPart : KIND.Duplicate);

const messageOf = (match: Match): string => sentenceOf(match.app, match.canon, match.decision);

const findingOf = (match: Match): FindingRow => {
	const line = match.app.line || 1;

	return {
		path: match.app.path,
		line,
		column: typeof match.app.column === "number" ? match.app.column : 1,
		endLine: typeof match.app.endLine === "number" ? match.app.endLine : line,
		endColumn: typeof match.app.endColumn === "number" ? match.app.endColumn : 1,
		severity: DEFAULT_SEVERITY,
		rule: RULE_ID,
		message: messageOf(match),
		pairA: match.app.name,
		pairB: match.canon.name,
		kind: messageIdOf(match),
	};
};

const findingsOf = (matches: readonly Match[]): FindingRow[] => matches.map(findingOf);

const dataOf = (match: Match): Descriptor["data"] => ({ reason: messageOf(match) });

// ESLint columns are 0-based, stored ones are not.
const descriptorOf = (row: FindingRow): Descriptor => ({
	line: row.line,
	column: Math.max(0, row.column - 1),
	endLine: row.endLine,
	endColumn: Math.max(0, row.endColumn - 1),
	message: row.message,
	messageId:
		row.kind === KIND.GroupOfDuplicates
			? KIND.GroupOfDuplicates
			: row.kind === KIND.DuplicatedPart || row.message.includes(PART_MARKER)
				? KIND.DuplicatedPart
				: KIND.Duplicate,
	data: { reason: row.message },
});

export { RULE_ID, dataOf, descriptorOf, findingOf, findingsOf, messageIdOf, messageOf, type Descriptor, type FindingRow, type Match, type MessageId };
