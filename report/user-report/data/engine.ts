"use strict";

// ── THE ENGINE'S ANSWER, READ BY THE PAGE ──────────────────────────────────
//
// The run answers in the CATALOG, and every reader takes it from there:
//
//   findings[]  exactly the list `eslint --format json` prints — path, line,
//               severity, message, and the two names the verdict is about
//               (`pairA`/`pairB`);
//   matches[]   the pair each verdict was decided on — two places, confidence,
//               tier, the reason sentence and one score per comparison group.
//
// The page is one more reader, never a second opinion. A page that scores the
// pairs itself can disagree with the terminal, and then both numbers are wrong:
// so this module only ADAPTS — tier → kind, pair → two places, scores → the
// decision the scale has always been drawn from. Nothing here computes a score,
// and no sentence is written here: the ESLint message and the fix come from the
// same vocabulary the CLI uses.

import * as asks from "@md-code/utils-uniqueness/report/asks";
import { CODE, KIND, SIDE, TIER } from "@md-code/utils-uniqueness/constants";
import { explain } from "@md-code/utils-uniqueness/decision-maker";
import { SIGNALS, kindOf, severityBadge } from "@md-code/utils-uniqueness/report/errorTypes/vocabulary/labels";

/** One side of a pair: the catalog's flat `a`/`b`, or the engine's live `app`/`canon`. */
type CatalogSide = {
	name?: string | null;
	sourceFile?: string | null;
	path?: string | null;
	line?: number | null;
	endLine?: number | null;
	column?: number | null;
};

type CatalogDecision = { confidence?: number; score?: number; tier?: string; kind?: string; reason?: string; signals?: unknown };

/** A cluster: the canonical util it wants plus every application copy of it. */
type CatalogCluster = { name?: string; canon?: CatalogSide; members?: CatalogSide[]; matches?: CatalogMatch[] };

/** One row of `parts`: a block, and the canonical utils it could call instead. */
type CatalogPart = {
	path?: string;
	line?: number;
	endLine?: number;
	suggestions?: {
		util?: string;
		path?: string;
		line?: number;
		column?: number;
		confidence?: number;
		signals?: unknown;
	}[];
};

/** One pair of the catalog: two spellings, because the worker has the live objects. */
type CatalogMatch = {
	a?: CatalogSide;
	b?: CatalogSide;
	confidence?: number;
	score?: number;
	tier?: string;
	kind?: string;
	reason?: string;
	signals?: unknown;
	app?: CatalogSide;
	canon?: CatalogSide;
	decision?: CatalogDecision;
};

/** One row of `findings[]`: an ESLint descriptor, verbatim (0- or 1-based, the engine's own). */
type CatalogFinding = {
	path: string;
	line: number;
	endLine?: number;
	column?: number;
	severity?: number;
	message?: string;
	pairA?: string;
	pairB?: string;
};

/** One row of `dropped[]`: the pair the filters removed and the filter that did it. */
type CatalogDropped = {
	match?: CatalogMatch;
	filter?: string;
	code?: string;
	params?: Record<string, unknown>;
	reason?: string;
};

/** The catalog, as the worker hands it over — only what the page reads. */
type Catalog = {
	findings?: readonly CatalogFinding[];
	matches?: readonly CatalogMatch[];
	dropped?: readonly CatalogDropped[];
	missingClusters?: readonly unknown[];
	appClusters?: readonly unknown[];
	trashClusters?: readonly unknown[];
	parts?: readonly unknown[];
};

/** A place, in the one spelling every screen uses. */
export type Place = { name: string | null; path: string; line: number; endLine: number; column: number | null };

/**
 * One row of the "Group of duplicates" tab: a cluster the run measured, the
 * places it is made of, and the comparison group that carried the verdict.
 */
export type PageGroupMember = Place & {
	/** The pair page of the finding that flagged this place, when the rule printed one. */
	pairId?: string | null;
};

export interface PageGroupRow {
	id: string;
	name: string;
	signal: string;
	members: readonly PageGroupMember[];
}

/**
 * One row of the "Partials" tab: a copied block (`path`/`line`/`endLine`) and the
 * canonical util it could call instead.
 */
export interface PagePartRow {
	id: string;
	path: string;
	line: number;
	endLine: number;
	canon: Place;
	signal: string;
	confidence: number;
	/** The pair page built for this part, when its two sides could be read. */
	pairId?: string | null;
}

/**
 * One row of the "Filtered" tab: a pair the run measured and then removed, the
 * score it had, and the filter that removed it. The pair is real — the page can
 * still diff it — it just did not earn a finding.
 */
export interface PageDroppedRow {
	id: string;
	a: Place;
	b: Place;
	confidence: number;
	signal: string;
	reason: string;
	reasonKey: string;
	filter: string;
	/** The pair page built for this dropped pair, when its two sides could be read. */
	pairId?: string | null;
}

/**
 * The three reasons a pair is removed, in the owner's words. `usages` — the util
 * uses itself, so the copy is composition; `no-structure` — the bodies have no
 * shared shape to compare; `trash` — a one-liner that only repeats a built-in.
 */
const REASONS: Record<string, string> = {
	"drop-usages": "usages",
	"drop-no-structure": "no-structure",
	composition: "usages",
	trivialBody: "trash",
};

/** The filter name, then the filter's code, then the raw name: never an empty cell. */
const reasonOf = (row: CatalogDropped): string => {
	const filter = row.filter ?? "";

	return REASONS[filter] ?? REASONS[row.code ?? ""] ?? filter ?? row.code ?? "dropped";
};

/** A place as the payload carries it: a cluster member may not know its line yet. */
type PageSide = {
	name?: string | null;
	path?: string | null;
	line?: number | null;
	endLine?: number | null;
	column?: number | null;
	side?: string;
	[key: string]: unknown;
};

/** A finding kind — the same closed set the reports and the ESLint severity use. */
type Kind = (typeof KIND)[keyof typeof KIND];

/** One member of a cluster: a place, and the number that put it there. */
type Member = {
	name?: string | null;
	path?: string | null;
	line?: number | null;
	endLine?: number | null;
	column?: number | null;
	confidence?: number | null;
};

type PageSignal = {
	key: string;
	label?: string;
	short?: string;
	what?: string;
	score?: number;
	weight?: number;
	contribution?: number;
	applied?: boolean;
};

type PageDecision = {
	confidence?: number;
	tier?: string;
	verdict?: string;
	headline?: string;
	thresholds?: Record<string, number>;
	weights?: Record<string, number>;
	signals?: readonly PageSignal[];
	why?: readonly { tone: string; signal?: string; text: string }[];
};

/**
 * One row of the page's Findings list — the shape every screen reads. The row is a
 * verdict that was already made: `kind` says what it is, `score` and `decision`
 * say why, `left`/`right` say where, and `hasPair` says a diff was built for it.
 */
type PageFinding = {
	id: string;
	kind: Kind;
	code?: string;
	tier?: string;
	label?: string;
	color?: string;
	severity?: string;
	severityLabel?: string;
	severityColor?: string;
	left: PageSide;
	right?: PageSide | null;
	score?: number | null;
	message?: string;
	fix?: { action?: string; text?: string; target?: unknown } | null;
	decision?: PageDecision | null;
	evidence?: Record<string, unknown>;
	members?: readonly Member[] | null;
	body?: string | null;
	[key: string]: unknown;
};

/** A pair, once both spellings have been folded into one. */
type Verdict = {
	a: Place | null;
	b: Place | null;
	confidence: number | null;
	/** The final score the engine decided on (`S × C`). */
	score: number | null;
	tier: string | null;
	kind: string | null;
	reason: string;
	signals: Record<string, number>;
	/** The engine's own decision, kept verbatim for the verdict panel. */
	engine?: unknown;
};

/** The formula the run used, so the page explains the real thresholds. */
type Tuning = { weights: Record<string, number>; thresholds: Record<string, number> };

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

// Scores arrive as numbers from the catalog and as `{ score, evidence }` from the
// live engine. One reader, both spellings — the page prints the same number the
// decision was made on.
const scoresOf = (signals: unknown): Record<string, number> => {
	if (!signals || typeof signals !== "object") return {};
	const scores: Record<string, number> = {};
	for (const [key, value] of Object.entries(signals)) {
		if (isNumber(value)) {
			scores[key] = value;
			continue;
		}
		if (value && typeof value === "object") {
			const score = (value as { score?: unknown }).score;
			if (isNumber(score)) scores[key] = score;
		}
	}

	return scores;
};

// The engine's own categories, read from the decision it left verbatim: each one
// with its `score` AND its `n` (how many valid observations were compared). Null
// when the decision carries no such categories (a catalog-only verdict).
const engineSignalsOf = (engine: unknown): Record<string, { score?: number; n?: number }> | null => {
	if (!engine || typeof engine !== "object") return null;
	const signals = (engine as { signals?: unknown }).signals;
	if (!signals || typeof signals !== "object") return null;

	return signals as Record<string, { score?: number; n?: number }>;
};

// A catalog-only verdict states bare scores; `explain` reads `{ score, n? }`.
// Same number, same sentence — only the shape is lifted.
const signalsOfScores = (scores: Record<string, number>): Record<string, { score: number }> =>
	Object.fromEntries(Object.entries(scores).map(([key, score]) => [key, { score }]));

const placeOf = (side: CatalogSide | undefined): Place | null => {
	if (!side) return null;
	const file = side.sourceFile ?? side.path ?? null;
	if (!file) return null;
	const line = isNumber(side.line) ? side.line : 1;

	return {
		name: side.name ?? null,
		path: file,
		line,
		endLine: isNumber(side.endLine) ? side.endLine : line,
		column: isNumber(side.column) ? side.column : null,
	};
};

const verdictOf = (match: CatalogMatch): Verdict => {
	const decision = match.decision ?? {};
	const confidence = isNumber(match.confidence)
		? match.confidence
		: isNumber(decision.confidence)
			? decision.confidence
			: null;
	const score = isNumber(match.decision?.score)
		? match.decision.score
		: isNumber(match.score)
			? match.score
			: confidence;

	return {
		a: placeOf(match.a ?? match.app),
		b: placeOf(match.b ?? match.canon),
		confidence,
		score,
		tier: match.tier ?? decision.tier ?? null,
		kind: match.kind ?? decision.kind ?? null,
		reason: match.reason ?? decision.reason ?? "",
		signals: scoresOf(match.signals ?? decision.signals),
		engine: match.decision ?? null,
	};
};

// A finding and its pair meet at the place the code was found (`path` + `line` + the
// local name). The queue matters: ONE body can be duplicated into two layers, so two
// verdicts — a 1.00 error and a 0.74 warning — share the place AND the canonical's
// name, and nothing in the row but its severity tells them apart. The ESLint row is
// the terminal's own answer, so it decides WHICH verdict it is; the order decides
// between two otherwise identical ones.
const keyOf = (file: string, line: number, name?: string | null): string =>
	`${file}#${line}${name ? `#${name}` : ""}`;

const severityOfTier = (tier: string | null | undefined): number | null =>
	tier === TIER.Warn ? 1 : tier === TIER.Error ? 2 : null;

const queue = <Item>(map: Map<string, Item[]>, key: string, item: Item): void => {
	const list = map.get(key);
	if (list) list.push(item);
	else map.set(key, [item]);
};

const verdictsOf = (matches: readonly CatalogMatch[]): Map<string, Verdict[]> => {
	const byPlace = new Map<string, Verdict[]>();
	for (const match of matches) {
		const verdict = verdictOf(match);
		if (!verdict.a || !verdict.b) continue;
		queue(byPlace, keyOf(verdict.a.path, verdict.a.line, verdict.a.name), verdict);
		// The loose key is the fallback for a catalog written without `pairA`/`pairB`.
		queue(byPlace, keyOf(verdict.a.path, verdict.a.line), verdict);
	}

	return byPlace;
};

const takeVerdict = (byPlace: Map<string, Verdict[]>, row: CatalogFinding): Verdict | undefined => {
	const lists = [
		byPlace.get(keyOf(row.path, row.line, row.pairA)),
		row.pairA ? byPlace.get(keyOf(row.path, row.line)) : undefined,
	].filter((list): list is Verdict[] => Array.isArray(list) && list.length > 0);
	for (const list of lists) {
		// The row's severity names the verdict it belongs to; two identical places with
		// one verdict each (a copy of a copy) are told apart by taking them in order.
		const matching = list.findIndex((verdict) => severityOfTier(verdict.tier) === row.severity);
		const [verdict] = list.splice(matching >= 0 ? matching : 0, 1);
		if (verdict) return verdict;
	}

	return undefined;
};

// THE KIND IS THE GEOMETRY. Every pair row is a `duplicate`; the TIER (`error` /
// `warn`) is the severity the thresholds decided, and it travels beside the kind.
// A row that lost its match still knows its severity, so the tier is still read.
const tierOfRow = (row: CatalogFinding, verdict: Verdict | undefined): string =>
	verdict?.tier ?? (row.severity === 2 ? TIER.Error : TIER.Warn);

const findingOf = (row: CatalogFinding, verdict: Verdict | undefined, at: number, tuning: Tuning): PageFinding => {
	const kind = verdict?.kind === KIND.DuplicatedPart ? KIND.DuplicatedPart : KIND.Duplicate;
	const tier = tierOfRow(row, verdict);
	const meta = kindOf(kind);
	const badge = severityBadge(tier);
	const confidence = verdict?.confidence ?? null;
	const score = verdict?.score ?? null;
	// The decision panel, from the engine's own numbers and formula. `explain` is
	// the ONE writer of "why": the page cannot word a verdict differently than the
	// terminal, because it does not word it at all.
	const decision = verdict
		? explain(
				{
					confidence: confidence ?? 0,
					score: score ?? undefined,
					tier: verdict.tier ?? TIER.Error,
				// Each category AS THE ENGINE SCORED IT — `score` AND `n` (how many
				// observations were compared) — so the legend can state the size of the
				// evidence. `Verdict.signals` keeps bare scores for the readers that rank
				// categories; the engine's own decision is kept verbatim in `engine`.
				signals: engineSignalsOf(verdict.engine) ?? signalsOfScores(verdict.signals),
					weights: tuning.weights,
					thresholds: tuning.thresholds,
				},
				{},
			)
		: null;
	const left = verdict?.a
		? { ...verdict.a, side: SIDE.App }
		: {
				name: row.pairA ?? null,
				path: row.path,
				line: row.line,
				endLine: row.endLine ?? row.line,
				column: row.column ?? null,
				side: SIDE.App,
			};

	return {
		// The id restates the place and both names: stable across runs, and the same
		// address the terminal prints a row under.
		id:
			verdict?.a && verdict.b
				? `${CODE.Duplicate}:${keyOf(verdict.a.path, verdict.a.line, verdict.a.name)}=>${keyOf(verdict.b.path, verdict.b.line, verdict.b.name)}`
				: `finding:${keyOf(row.path, row.line)}#${at}`,
		code: CODE.Duplicate,
		kind,
		tier,
		label: meta.label,
		color: meta.color,
		severity: tier,
		severityLabel: badge.label,
		severityColor: badge.color,
		left,
		right: verdict?.b ? { ...verdict.b, side: SIDE.Utils } : null,
		score,
		// The sentence the rule already printed — rendered once, in `render`.
		message: row.message ?? "",
		fix: verdict?.b ? asks.useCanonical(verdict.b) : asks.none(),
		decision,
		evidence: { reason: verdict?.reason ?? "", engine: verdict?.engine ?? null },
	};
};

/**
 * The Findings list: one row per ESLint finding, in the catalog's own order, each
 * joined to the pair it was decided on. `catalog.findings.length` rows, always —
 * the page's count is the terminal's count.
 */
const findingsOf = (catalog: Catalog, tuning: Tuning): PageFinding[] => {
	const verdicts = verdictsOf(catalog.matches ?? []);

	return (catalog.findings ?? []).map((row, at) => findingOf(row, takeVerdict(verdicts, row), at, tuning));
};

const counted = (items: readonly unknown[] | undefined): number => (Array.isArray(items) ? items.length : 0);

/**
 * The rest of the run's answer, as COUNTS. These are the conclusions the Findings
 * list holds no row for — a filtered pair has no verdict, a missing util has no
 * local side, a cluster is a view of many places — and each one is a number the
 * summary prints instead of inventing a finding ESLint never emitted.
 */
const concludedOf = (catalog: Catalog): Record<string, number> => ({
	[KIND.Part]: counted(catalog.parts),
	[KIND.Missing]: counted(catalog.missingClusters),
	[KIND.Cluster]: counted(catalog.appClusters),
	[KIND.Trash]: counted(catalog.trashClusters),
	[KIND.Dropped]: counted(catalog.dropped),
});

/**
 * The counts the summary tiles print: the finding kinds of the rows, plus every
 * conclusion that has no row. Merged here so one screen never adds up two
 * different things in two different places.
 */
const byKindOf = (rows: readonly { kind?: string }[], concluded: Record<string, number>) => {
	const counts = new Map<string, number>();
	for (const row of rows) {
		if (!row.kind) continue;
		counts.set(row.kind, (counts.get(row.kind) ?? 0) + 1);
	}
	for (const [kind, count] of Object.entries(concluded)) {
		if (count > 0) counts.set(kind, count);
	}

	return [...counts.entries()].map(([value, count]) => ({ value, count }));
};

/**
 * The comparison group that carried a verdict: the highest score, ties settled by
 * the report's own order of the groups. Never a new formula — the same argmax the
 * terminal prints as `[signature]`.
 */
const dominantOf = (scores: Record<string, number>): string => {
	let best = "";
	let top = -1;
	for (const { key } of SIGNALS) {
		const score = scores[key];
		if (isNumber(score) && score > top) {
			best = key;
			top = score;
		}
	}

	return best;
};

/** The places a cluster is made of: its canonical util first, then every copy. */
const membersOfCluster = (cluster: CatalogCluster): Place[] => {
	const out: Place[] = [];
	const canon = placeOf(cluster.canon);
	if (canon) out.push(canon);
	for (const match of cluster.matches ?? []) {
		const app = placeOf(match.a ?? match.app);
		if (app) out.push(app);
	}
	for (const member of cluster.members ?? []) {
		const place = placeOf(member);
		if (place) out.push(place);
	}
	const seen = new Set<string>();

	return out.filter((place) => {
		const key = keyOf(place.path, place.line, place.name);
		if (seen.has(key)) return false;
		seen.add(key);

		return true;
	});
};

/** The group a cluster's verdicts agree on: the most frequent winner, ties by order. */
const signalOfCluster = (cluster: CatalogCluster): string => {
	const tally = new Map<string, number>();
	for (const match of cluster.matches ?? []) {
		const key = dominantOf(scoresOf(match.decision?.signals ?? match.signals));
		if (key === "") continue;
		tally.set(key, (tally.get(key) ?? 0) + 1);
	}
	let best = "";
	let top = 0;
	for (const { key } of SIGNALS) {
		const count = tally.get(key) ?? 0;
		if (count > top) {
			best = key;
			top = count;
		}
	}

	return best;
};

/**
 * The catalog's clusters, as rows: one per group of duplicates. The named
 * clusters (`missingClusters`) and the unnamed ones (`appClusters`) are the same
 * thing to a reader, so they are folded into one list — a group of two is not a
 * group, and is dropped here rather than drawn empty.
 */
const groupRowsOf = (catalog: Catalog): PageGroupRow[] => {
	const clusters = [...(catalog.missingClusters ?? []), ...(catalog.appClusters ?? [])] as CatalogCluster[];
	const rows: PageGroupRow[] = [];
	for (const [at, cluster] of clusters.entries()) {
		const members = membersOfCluster(cluster);
		if (members.length < 2) continue;
		rows.push({ id: `group:${cluster.name ?? ""}#${at}`, name: cluster.name ?? "", signal: signalOfCluster(cluster), members });
	}

	return rows;
};

/** The catalog's parts, as rows: the block, the util it could call, and the verdict's signal. */
const droppedRowsOf = (catalog: Catalog): PageDroppedRow[] => {
	const rows: PageDroppedRow[] = [];
	for (const [at, raw] of (catalog.dropped ?? []).entries()) {
		const row = raw as CatalogDropped;
		const verdict = verdictOf(row.match);
		const a = placeOf(verdict.a);
		const b = placeOf(verdict.b);
		if (!a || !b) continue;
		rows.push({
			id: `dropped:${keyOf(a.path, a.line, a.name)}=>${keyOf(b.path, b.line, b.name)}#${at}`,
			a,
			b,
			confidence: verdict.confidence ?? 0,
			signal: dominantOf(scoresOf(verdict.signals)),
			reason: reasonOf(row),
			reasonKey: row.filter || row.code || "dropped",
			filter: row.filter ?? "",
		});
	}

	return rows;
};

const partRowsOf = (catalog: Catalog): PagePartRow[] => {
	const rows: PagePartRow[] = [];
	for (const [at, raw] of (catalog.parts ?? []).entries()) {
		const part = raw as CatalogPart;
		const best = part.suggestions?.[0];
		if (!best || !part.path) continue;
		const line = part.line ?? 1;
		rows.push({
			id: `part:${part.path}#${line}#${at}`,
			path: part.path,
			line,
			endLine: part.endLine ?? line,
			canon: {
				name: best.util ?? null,
				path: best.path ?? "",
				line: best.line ?? 1,
				endLine: best.line ?? 1,
				column: best.column ?? null,
			},
			signal: dominantOf(scoresOf(best.signals)),
			confidence: best.confidence ?? 0,
		});
	}

	return rows;
};

export {
	byKindOf,
	concludedOf,
	droppedRowsOf,
	findingsOf,
	groupRowsOf,
	partRowsOf,
	type Catalog,
	type PageFinding,
	type Tuning,
};
