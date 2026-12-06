"use strict";

// ── THE VERDICT ─────────────────────────────────────────────────────────────
//
// This file owns NO arithmetic. The four matchers say WHAT was compared (an
// `Observation[]`), the generic engine (`@md-code/utils/evidence/scoring`) turns
// that list into similarity, volume, confidence and one verdict. What lives here
// is the domain's reading of the answer: the kind of finding, the one sentence a
// reader sees, and the pairing that decides WHICH two functions are asked at all.
//
// There are no tiers, no gates, no vetoes and no thresholds of our own: a pair is
// a finding exactly when the engine says the score reached the configured cut.

import { decide as decideEvidence } from "@md-code/utils/evidence/scoring";
import type { CategoryScore, Decision, Observation, ScoringConfig } from "@md-code/utils/evidence/scoring";

import { DEFAULT_WEIGHTS, DEFAULT_THRESHOLDS, SIZE_RATIO } from "@md-code/utils-uniqueness/config/defaults";
import { EXCLUDED_USAGE, KIND } from "@md-code/utils-uniqueness/constants";
import { SIGNALS, signalOf } from "@md-code/utils-uniqueness/report/errorTypes/vocabulary/labels";
import { canSeeCanon } from "@md-code/utils-uniqueness/config/paths";
import { matchSignals } from "@md-code/utils-uniqueness/matcher/index";

/** One side of a pair: only the fields the funnel reads. */
interface Entity {
	path: string;
	name: string;
	line: number;
	endLine?: number;
	nodes?: number;
	partial?: boolean;
	[key: string]: unknown;
}

/** What the engine answered, plus the domain's reading of it. */
interface Verdict extends Decision {
	readonly signals: Readonly<Record<string, CategoryScore>>;
	readonly weights: Readonly<Record<string, number>>;
	readonly thresholds: Readonly<{ error: number; warn: number }>;
	readonly kind: string;
	readonly tier: null;
	readonly isError: boolean;
	readonly vetoes: readonly string[];
	readonly reason: string;
	/** The shared declarations this verdict was compared WITHOUT, as readable names. */
	readonly excluded: readonly string[];
}

/** One decided application-vs-canonical pair: who was compared and what came out. */
interface Match {
	app: Entity;
	canon: Entity;
	decision: Verdict;
	tier: string | null;
	reason?: string;
}

/** A pair a filter rejected, kept with the reason so the page can list it. */
interface FilterItem {
	match: Match;
	filter: string;
	code: string;
	params: Record<string, unknown>;
	reason: string;
}

/** What a filter said about a match: nothing (kept) or the code and its params. */
type VerdictOfFilter = { code: string; params?: Record<string, unknown> } | undefined;

/** The matcher handed to the pairing: pruned before scoring, or the verdict. */
type SignalsOf = (a: Entity, b: Entity, config: CompareConfig) => { pruned?: boolean; decision?: Verdict };

/** What the pairing needs from the rule's options. */
interface CompareConfig {
	scoring: ScoringConfig;
	utilsFolder: readonly string[];
}

const tick = (value: number): string => value.toFixed(2);

/** The per-category numbers of the sentence, in the engine's own order. */
const categoryText = (verdict: Verdict): string =>
	SIGNALS.map((signal) => {
		const category = verdict.signals[signal.key];
		const score = category !== undefined && Number.isFinite(category.score) ? category.score : 0;

		return `${signal.key} ${tick(score)}`;
	}).join(", ");

/** The one sentence a finding carries, everywhere. */
const sentenceOf = (app: Entity, canon: Entity, verdict: Verdict): string => {
	const part = verdict.kind === KIND.DuplicatedPart ? "a block of " : "";
	const base = `\`${app.name}\` repeats ${part}\`${canon.name}\` — score ${tick(verdict.score)} (${categoryText(verdict)})`;
	const excluded = Array.isArray(verdict.excluded) ? verdict.excluded : [];

	return excluded.length === 0 ? base : `${base}${EXCLUDED_USAGE.Sentence}${excluded.join(", ")}`;
};

/**
 * ONE pair put to the engine. Every observation the four groups produced goes to
 * `decide()`; the answer is the verdict, and nothing here re-reads its numbers.
 */
const verdictOf = (candidate: Entity, canon: Entity, config: ScoringConfig): { pruned: boolean; decision?: Verdict } => {
	const signals = matchSignals(candidate, canon, config);
	if (signals.pruned) return { pruned: true };

	const answer = decideEvidence(config, signals.observations as Observation[]);
	const byCategory = Object.fromEntries(answer.categories.map((category) => [category.id, category]));
	const weights = Object.fromEntries(Object.entries(config.categories).map(([id, category]) => [id, category.weight]));
	const verdict: Verdict = {
		...answer,
		signals: byCategory,
		weights,
		thresholds: { error: config.threshold, warn: config.threshold },
		kind: candidate.partial === true ? KIND.DuplicatedPart : KIND.Duplicate,
		tier: null,
		isError: answer.match,
		vetoes: [],
		reason: "",
		excluded: signals.excluded,
	};

	return { pruned: false, decision: { ...verdict, reason: sentenceOf(candidate, canon, verdict) } };
};

/** The body size the pair is judged on; an entity without a count is zero. */
const sizeOf = (item: Entity): number => (typeof item.nodes === "number" ? item.nodes : 0);

// `name#anon@line` markers aside, a name nested deeper keeps its ancestor as a
// dot-prefix: `load` inside `store.load` is not a pair worth reporting.
const nestedName = (inner: string, outer: string): boolean => {
	const head = inner.split("#")[0] ?? inner;
	const base = outer.split("#")[0] ?? outer;

	return head === base || head.startsWith(`${base}.`) || head.endsWith(`.${base}`);
};

const sameNesting = (a: string, b: string): boolean => nestedName(a, b) || nestedName(b, a);

const rangeOf = (entity: Entity): { start: number; end: number } => {
	const line = typeof entity.line === "number" ? entity.line : 0;

	return { start: line, end: typeof entity.endLine === "number" ? entity.endLine : line };
};

const overlaps = (a: Entity, b: Entity): boolean => {
	if (a.path !== b.path) return false;
	const one = rangeOf(a);
	const two = rangeOf(b);

	return one.start <= two.end && two.start <= one.end;
};

/** Whether two bodies are close enough in size to be a copy of one another. */
const appPairSizeComparable = (a: Entity, b: Entity): boolean => {
	const one = sizeOf(a);
	const two = sizeOf(b);
	if (one === 0 && two === 0) return true;

	return one <= two * SIZE_RATIO && two <= one * SIZE_RATIO;
};

const candidatePairKey = (entity: Entity): string => `${entity.path}#${entity.name}`;

/** Every application function against every canonical util worth asking about. */
const matchPairs = (appUtils: readonly Entity[], canonUtils: readonly Entity[], config: CompareConfig, signalsOf: SignalsOf): Match[] => {
	const out: Match[] = [];
	const seen = new Set<string>();
	for (const app of appUtils) {
		for (const canon of canonUtils) {
			if (canon.path === app.path && (sameNesting(app.name, canon.name) || overlaps(app, canon))) continue;
			if (!canSeeCanon(app.path, canon.path, config.utilsFolder)) continue;
			if (!appPairSizeComparable(app, canon)) continue;
			const signals = signalsOf(app, canon, config);
			const decision = signals.pruned ? undefined : signals.decision;
			if (!decision || !decision.match) continue;
			const key = [candidatePairKey(app), candidatePairKey(canon)].sort().join(" => ");
			if (seen.has(key)) continue;
			seen.add(key);
			out.push({ app, canon, decision, tier: null, reason: decision.reason });
		}
	}

	return out;
};

const pairKey = (match: Match): string => `${match.app.path}#${match.app.name}=>${match.canon.path}#${match.canon.name}`;

// One line per pair, the best one: the same pair may be reached twice (a canon in
// two folders) and the page must not print it twice.
const dedupPairs = (matches: readonly Match[]): Match[] => {
	const best = new Map<string, Match>();
	for (const match of matches) {
		const key = pairKey(match);
		const current = best.get(key);
		if (!current || match.decision.score > current.decision.score) best.set(key, match);
	}

	return [...best.values()];
};

const bestOf = (matches: readonly Match[]): Match | null =>
	[...matches].sort((a, b) => b.decision.score - a.decision.score || a.canon.name.localeCompare(b.canon.name))[0] ?? null;

/** What the explanation needs: the engine's answer, or the catalog's echo of it. */
interface ExplainInput {
	confidence?: number | null;
	score?: number | null;
	tier?: string | null;
	kind?: string;
	isError?: boolean;
	vetoes?: readonly string[];
	weights?: Readonly<Record<string, number>>;
	thresholds?: Readonly<Record<string, number>>;
	signals?: Readonly<Record<string, { score?: number; n?: number } | undefined>>;
}

/** One group of the explanation: the score, its weight and the number it produced. */
const explainRow = (verdict: ExplainInput, key: string, weight: number, total: number) => {
	const signal = signalOf(key);
	const category = verdict.signals?.[key];
	const score = typeof category?.score === "number" && Number.isFinite(category.score) ? category.score : 0;
	const n = typeof category?.n === "number" && Number.isFinite(category.n) ? category.n : undefined;
	const evidence = [{ key, label: signal.label, value: tick(score) }];
	if (typeof n === "number") evidence.push({ key: "observations", label: "observations", value: String(n) });

	return {
		key,
		label: signal.label,
		short: signal.short,
		color: signal.color,
		what: signal.what,
		score,
		n,
		weight,
		contribution: total === 0 ? 0 : (weight * score) / total,
		applied: weight > 0,
		evidence,
	};
};

/** The reader's copy of the verdict: one row per category and the one sentence. */
const explain = (verdict: ExplainInput, _context?: { nodes?: number | null }) => {
	const weights = verdict.weights ?? {};
	const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
	const rows = SIGNALS.map((signal) => explainRow(verdict, signal.key, weights[signal.key] ?? 0, total));
	const top = [...rows].sort((a, b) => b.contribution - a.contribution)[0];
	const score = typeof verdict.score === "number" ? verdict.score : (verdict.confidence ?? 0);

	return {
		confidence: verdict.confidence ?? 0,
		score,
		tier: verdict.tier ?? null,
		verdict: verdict.isError ? (verdict.kind ?? KIND.Duplicate) : "none",
		thresholds: verdict.thresholds ?? {},
		weights,
		vetoes: verdict.vetoes ?? [],
		signals: rows,
		why: rows.map((row) => ({ tone: row.applied ? "agree" : "off", signal: row.key, text: `${row.label} ${tick(row.score)}` })),
		headline: `score ${tick(score)} — ${top ? top.label : "—"}`,
	};
};

export {
	DEFAULT_THRESHOLDS,
	DEFAULT_WEIGHTS,
	appPairSizeComparable,
	bestOf,
	dedupPairs,
	explain,
	matchPairs,
	sentenceOf,
	sizeOf,
	verdictOf,
	type CompareConfig,
	type Entity,
	type FilterItem,
	type Match,
	type SignalsOf,
	type Verdict,
	type VerdictOfFilter,
};
