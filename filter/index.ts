"use strict";

// The filters: a pair the matcher scored still has to answer two questions —
// does it touch a usage at all, and is the body big enough to mean anything?
// A dropped pair is kept WITH its reason: the page lists what was rejected and
// why, so a filter can never disappear into a silent `continue`.

import { render } from "@md-code/utils-uniqueness/report/errorTypes/codes";

import type { FilterItem, Match, VerdictOfFilter } from "@md-code/utils-uniqueness/decision-maker";

import * as dropAnonymous from "./anonymous";
import * as dropNoStructure from "./no-structure";
import * as dropUsages from "./usages";

const FILTERS = [dropAnonymous, dropUsages, dropNoStructure];

const filterVerdict = (match: Match, filter: (typeof FILTERS)[number]): VerdictOfFilter =>
	filter.test(match) as { code: string; params?: Record<string, unknown> } | undefined;

const applyFilters = (matches: readonly Match[]): { kept: Match[]; dropped: FilterItem[] } => {
	const kept: Match[] = [];
	const dropped: FilterItem[] = [];
	for (const match of matches) {
		let hit: { filter: string; verdict: { code: string; params?: Record<string, unknown> } } | null = null;
		for (const filter of FILTERS) {
			const verdict = filterVerdict(match, filter);
			if (!verdict) continue;
			hit = { filter: filter.name, verdict };
			break;
		}
		if (!hit) {
			kept.push(match);
			continue;
		}
		dropped.push({
			match,
			filter: hit.filter,
			code: hit.verdict.code,
			params: hit.verdict.params ?? {},
			reason: render(hit.verdict.code, hit.verdict.params ?? {}),
		});
	}

	return { kept, dropped };
};

export { FILTERS, applyFilters, filterVerdict };
