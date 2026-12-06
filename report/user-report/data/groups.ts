"use strict";

import { KIND, SIDE, TIER } from "@md-code/utils-uniqueness/constants";

// Grouping utilities BY SIMILARITY — the page's main axis.
//
// The funnel compares every util against every other one and then decides each
// pair. A flat list of pairs hides the shape of the problem: eight helpers that
// all duplicate one canonical are ONE finding ("this util is being reinvented"),
// not eight. A group is that finding:
//
//   * a canonical group — every local util whose best match is the same
//     `utils/<file>#<name>`;
//   * a structural group — a missing util / cross-file copy / trash cluster,
//     which is already a group by construction.
//
// Members carry the per-pair numbers, so the group row can show the strongest
// and the weakest link, and opening the group opens every diff it contains.

const groupKey = (finding) => {
	if (finding.kind === KIND.Missing) return `missing:${finding.right?.name}#${finding.right?.path}`;
	if (finding.kind === KIND.Cluster) return null;

	return `canonical:${finding.right?.path}#${finding.right?.name}`;
};

const memberOf = (finding) => ({
	findingId: finding.id,
	name: finding.left?.name ?? finding.right?.name ?? "—",
	path: finding.left?.path ?? finding.right?.path ?? null,
	line: finding.left?.line ?? finding.right?.line ?? null,
	score: finding.score,
	tier: finding.tier,
	side: finding.left?.side ?? SIDE.App,
});

// A group is named after the canonical it points at. The engine's names carry its
// addressing suffix for an anonymous arrow — `toggleRegex#anon@7` is "the arrow
// assigned to `toggleRegex`, at line 7". The marker is the engine's, so the row
// reads `toggleRegex (anon@7)` instead of pasting an internal key onto the page;
// the canonical's path on the row below says which one it is.
const ANONYMOUS = /^(.*)#anon@(\d+)$/;

const nameOf = (name: unknown): string => {
	const whole = typeof name === "string" ? name : "";
	const anonymous = ANONYMOUS.exec(whole);
	const base = (anonymous ? `${anonymous[1]} (anon@${anonymous[2]})` : whole.split("#")[0]) ?? "";

	return base === "" ? "—" : base;
};

const buildGroups = (findings) => {
	const groups = new Map();

	for (const finding of findings) {
		if (finding.kind === KIND.Dropped || finding.kind === KIND.Trash) continue;
		const key = groupKey(finding);
		if (key == null) continue;
		if (!groups.has(key)) {
			groups.set(key, {
				id: key,
				kind: finding.kind,
				name:
					finding.kind === KIND.Missing
						? finding.id.split(":").slice(1).join(":").split("#")[0]
						: nameOf(finding.right?.name),
				canonical: finding.right
					? { name: finding.right.name, path: finding.right.path, line: finding.right.line }
					: null,
				members: [],
				findingIds: [],
			});
		}
		const group = groups.get(key);
		group.members.push(memberOf(finding));
		group.findingIds.push(finding.id);
	}

	// Cluster findings are groups of their own (they have members already).
	for (const finding of findings) {
		if (finding.kind !== KIND.Cluster) continue;
		groups.set(finding.id, {
			id: finding.id,
			kind: KIND.Cluster,
			name: finding.id.split(":").slice(1).join(":").split("#")[0],
			canonical: null,
			members: (finding.members ?? []).map((m) => ({
				findingId: finding.id,
				name: m.name,
				path: m.path,
				line: m.line,
				score: m.score,
				tier: TIER.Warn,
				side: SIDE.App,
			})),
			findingIds: [finding.id],
		});
	}

	const list = [...groups.values()].map((group) => {
		const scores = group.members.map((m) => m.score).filter((c) => Number.isFinite(c));

		// Derived numbers are part of the row, computed once here rather than
		// written back onto the accumulator: a pure function returns its value.
		return {
			...group,
			// Owners, not findings: one canonical plus every finding that matched it.
			count: group.members.length + (group.canonical ? 1 : 0),
			maxScore: scores.length ? Math.max(...scores) : null,
			minScore: scores.length ? Math.min(...scores) : null,
			duplicates: group.members.filter((m) => m.tier === TIER.Error).length,
		};
	});

	// A group is the same duplicate shape in three or more owners (one canonical
	// plus at least two duplicates). Two owners are a pair, not a group.
	return list
		.filter((group) => group.count >= 3)
		.sort(
			(a, b) =>
				b.count - a.count || (b.minScore ?? 0) - (a.minScore ?? 0) || a.name.localeCompare(b.name),
		);
};

export { buildGroups, groupKey };
