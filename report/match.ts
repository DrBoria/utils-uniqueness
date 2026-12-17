"use strict";

// ── THE RULE'S OWN MESSAGES ─────────────────────────────────────────────────
//
// One match per application function line: the best canonical it repeats. A
// group of duplicates is ONE match: its message names every pair inside it and
// the correspondences the page draws as lanes.
//
// The frame — where a message is placed and how ESLint prints it — is
// `@md-code/eslint-plugin/report/cli`; this module only says WHAT was matched.

import { groupsOf } from "@md-code/utils/algos";

import { KIND } from "@md-code/utils-uniqueness/constants";
import { groupConnectionsOf, groupMessageOf, linksOfAnalysis } from "@md-code/utils-uniqueness/report/group-message";
import type { GroupLinkSource } from "@md-code/utils-uniqueness/report/group-message";
import { analyze } from "@md-code/utils-uniqueness/report/observed/index";
import { planGroup } from "@md-code/utils-uniqueness/report/user-report/data/group-plan";
import type { PlanFinding } from "@md-code/utils-uniqueness/report/user-report/data/group-plan";
import type { Match } from "@md-code/utils-uniqueness/decision-maker";
import type { Candidate } from "@md-code/utils-uniqueness/normalizer/candidate";
import type { Match as EslintMatch } from "@md-code/eslint-plugin/report/cli";

/** The name as the page's identity spells it: a nested `#` becomes `@`. */
const idName = (name: string): string => String(name ?? "").replace(/#/g, "@");

/** The page's identity of one pair: the key the group plan folds. */
const pairIdOf = (match: Match): string => `${KIND.Duplicate}:${match.app.path}#${idName(match.app.name)}=>${match.canon.path}#${idName(match.canon.name)}`;

/** The entity identity the group plan names: `path#name` (raw, as the plan spells it). */
const entityIdOf = (candidate: Candidate): string => `${candidate.path}#${candidate.name}`;

/** The match one decided pair makes: the better canonical for a function line. */
const pairMatches = (matches: readonly Match[]): EslintMatch[] => {
	const byLine = new Map<string, Match[]>();
	for (const match of matches) {
		const key = `${match.app.path}#${match.app.name}#${match.app.line}`;
		const bucket = byLine.get(key);
		if (bucket === undefined) byLine.set(key, [match]);
		else bucket.push(match);
	}
	const out: EslintMatch[] = [];
	for (const candidates of byLine.values()) {
		candidates.sort(
			(left, right) =>
				right.decision.score - left.decision.score ||
				left.canon.path.localeCompare(right.canon.path) ||
				left.canon.name.localeCompare(right.canon.name),
		);
		const best = candidates[0];
		if (best === undefined) continue;
		out.push({
			file: best.app.path,
			line: best.app.line || 1,
			column: typeof best.app.column === "number" ? best.app.column : 1,
			endLine: best.app.endLine || best.app.line || 1,
			endColumn: 1,
			messageId: best.kind,
			data: { reason: best.reason },
		});
	}

	return out;
};

/** The lanes of one pair, resolved with the SAME calls the page makes. */
const linksOfPair = (left: Candidate, right: Candidate): GroupLinkSource["links"] => linksOfAnalysis(analyze(left, right), left, right);

/** What the group plan reads: the kept pairs, in the page's own shape. */
const planMatchesOf = (matches: readonly Match[]): PlanFinding[] =>
	matches.map((match) => ({
		id: pairIdOf(match),
		kind: KIND.Duplicate,
		score: match.decision.score,
		left: { path: match.app.path, name: match.app.name },
		right: { path: match.canon.path, name: match.canon.name },
	}));

/** Every group of duplicates as the shared grouping rule finds it. */
const groupsOfMatches = (matches: readonly Match[], groupMinMembers: number) =>
	groupsOf(
		matches
			.filter((match) => match.kind === KIND.Duplicate)
			.map((match) => ({ a: entityIdOf(match.canon), b: entityIdOf(match.app), score: match.decision.score ?? 0 })),
		groupMinMembers,
	);

export interface GroupRecord {
	readonly id: string;
	readonly members: readonly string[];
	readonly anchor: string;
}

/** One group message, placed at a file ESLint visits. */
export interface GroupMatch {
	readonly group: GroupRecord;
	readonly match: EslintMatch;
	readonly foldedIds: readonly string[];
}

/** The file a member is shown under: an anonymous callback belongs to its owner (`c.ts#toggle`). */
const memberPathOf = (candidate: Candidate): string => {
	const marker = "#anon@";
	const at = candidate.name.indexOf(marker);

	return at < 0 ? candidate.path : `${candidate.path}#${candidate.name.slice(0, at)}`;
};

/** One group's message, built from its own pairs. */
const groupMessageOfPlan = (matches: readonly Match[], plan: NonNullable<ReturnType<typeof planGroup>>): string => {
	const sources: GroupLinkSource[] = [];
	for (const tab of plan.tabs) {
		const match = matches.find((entry) => pairIdOf(entry) === tab.pairId);
		if (match === undefined) continue;
		const anchorFirst = entityIdOf(match.canon) === plan.anchor;
		const left = anchorFirst ? match.canon : match.app;
		const right = anchorFirst ? match.app : match.canon;
		sources.push({ leftPath: memberPathOf(left), rightPath: memberPathOf(right), links: linksOfPair(left, right) });
	}

	return groupMessageOf({ connections: groupConnectionsOf(sources) });
};

/**
 * Every group as one message: the group's pairs are folded into it, and the
 * message is filed at its anchor when the linter visits that file, else at the
 * first member it visits, else at the run's own first file.
 */
export const groupMatches = (input: {
	readonly matches: readonly Match[];
	readonly reportable: ReadonlySet<string>;
	readonly statementFile: string | undefined;
	readonly groupMinMembers: number;
}): { groups: GroupRecord[]; matches: EslintMatch[]; foldedIds: ReadonlySet<string> } => {
	const groups = groupsOfMatches(input.matches, input.groupMinMembers);
	const planned = planMatchesOf(input.matches);
	const out: GroupRecord[] = [];
	const matches: EslintMatch[] = [];
	const folded = new Set<string>();
	for (const group of groups) {
		const plan = planGroup({ members: group.members, canonical: group.anchor }, planned);
		if (plan === null) continue;
		const members = [plan.anchor, ...plan.tabs.map((tab) => tab.member)];
		const place = members.find((member) => input.reportable.has(member.split("#")[0] ?? "")) ?? input.statementFile;
		if (place === undefined) continue;
		const at = place.split("#");
		const file = at[0] ?? "";
		const line = input.matches.find((match) => entityIdOf(match.app) === place || entityIdOf(match.canon) === place)?.app.line ?? 1;
		out.push({ id: `group:${plan.anchor}`, members: group.members, anchor: plan.anchor });
		matches.push({ file, line, column: 1, endLine: line, endColumn: 1, messageId: KIND.GroupOfDuplicates, data: { reason: groupMessageOfPlan(input.matches, plan) } });
		for (const id of plan.foldedIds) folded.add(id);
	}

	return { groups: out, matches, foldedIds: folded };
};

/** The pair matches a group absorbed print nothing: the group's row is their only row. */
export const matchesOfDecisions = (matches: readonly Match[], foldedIds: ReadonlySet<string>): EslintMatch[] =>
	pairMatches(matches.filter((match) => !foldedIds.has(pairIdOf(match))));

export { entityIdOf, groupsOfMatches, pairIdOf, pairMatches };
