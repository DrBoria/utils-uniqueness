"use strict";

// The one place a matched pair becomes a reportable line: wording, location,
// pair ids, severity. The build stores what this returns, the rule prints the
// stored row, and the live path builds the same row for an unsaved buffer — so
// a saved file and a dirty one cannot be described differently.

import { CODE, RULE_ID, SEVERITY, TIER } from "@md-code/utils-uniqueness/constants";
import { render } from "@md-code/utils-uniqueness/report/errorTypes/codes";

type Place = {
	path: string;
	name: string;
	line: number;
	column?: number;
	endLine?: number;
	endColumn?: number;
};

type Match = {
	app: Place;
	canon: Place;
	decision: { confidence: number; tier: string; reason?: string };
	tier?: string;
	reason?: string;
};

type FindingRow = {
	path: string;
	line: number;
	column: number;
	endLine: number;
	endColumn: number;
	severity: number;
	rule: string;
	message: string;
	pairA?: string | null;
	pairB?: string | null;
};

type Descriptor = {
	line: number;
	column: number;
	endLine: number;
	endColumn: number;
	message: string;
	messageId: "duplicate" | "duplicatedPart";
	data: { reason: string };
	severity: number;
};

const confidenceText = (value: number): string => `${value.toFixed(2)} (${Math.round(value * 100)}%)`;

const severityOf = (match: Match): number => (match.decision.tier === TIER.Error ? SEVERITY.Error : SEVERITY.Warn);

// The sentence comes from the code table, not from here: the page, the report and
// the lint message all render the same CODE with the same parameters. The KIND is
// the geometry (`duplicate`), never the tier: seriousness is a separate axis.
const messageOf = (match: Match): string =>
	render(CODE.Duplicate, {
		left: `\`${match.app.name}\``,
		right: `\`${match.canon.name}\``,
		confidence: confidenceText(match.decision.confidence),
	}) as string;

const findingOf = (match: Match): FindingRow => {
	const line = match.app.line || 1;

	return {
		path: match.app.path,
		line,
		column: match.app.column ?? 1,
		endLine: match.app.endLine ?? line,
		endColumn: match.app.endColumn ?? 1,
		severity: severityOf(match),
		rule: RULE_ID,
		message: messageOf(match),
		pairA: match.app.name,
		pairB: match.canon.name,
	};
};

const findingsOf = (matches: readonly Match[]): FindingRow[] => matches.map(findingOf);

// The rule reports with `messageId` + `data`, so the wording lives in the rule's
// `meta.messages`; the stored row keeps the rendered text for the page and the
// catalog. Both come from the same `CODE` in `report/errorTypes` and render to
// the same sentence.
const messageIdOf = (): Descriptor["messageId"] => CODE.Duplicate;

const dataOf = (match: Match): Descriptor["data"] => ({ reason: messageOf(match) });

// ESLint columns are 0-based, stored ones are not.
const descriptorOf = (row: FindingRow): Descriptor => ({
	line: row.line,
	column: Math.max(0, row.column - 1),
	endLine: row.endLine,
	endColumn: Math.max(0, row.endColumn - 1),
	message: row.message,
	messageId: messageIdOf(),
	data: { reason: row.message },
	severity: row.severity,
});

export { RULE_ID, dataOf, descriptorOf, findingOf, findingsOf, messageIdOf, messageOf, severityOf, type Descriptor, type FindingRow, type Match, type Place };
