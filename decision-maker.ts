"use strict";

// ── THE VERDICT ─────────────────────────────────────────────────────────────
//
// This file owns NO arithmetic, NO pairing and NO rejection. The filter has
// already assembled the pairs and refused the ones that are not copies; the
// matchers have said WHAT was compared (an `Observation[]`); the generic engine
// (`@md-code/utils/evidence/scoring`) turns that list into similarity, volume,
// confidence and one verdict. What lives here is the domain's reading of the
// answer: the kind of a match and the one sentence a reader sees.
//
// There are no tiers, no gates, no vetoes and no thresholds of our own: a pair
// is a match exactly when the engine says the score reached the configured cut.

import { decide as decideEvidence } from "@md-code/utils/evidence/scoring";
import type { CategoryScore, Decision, ScoringConfig } from "@md-code/utils/evidence/scoring";

import { CATEGORY, EXCLUDED_USAGE, KIND } from "@md-code/utils-uniqueness/constants";
import { SIGNALS } from "@md-code/utils-uniqueness/report/errorTypes/vocabulary/labels";
import { DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS, THRESHOLD } from "@md-code/utils-uniqueness/config/defaults";
import type { Candidate } from "@md-code/utils-uniqueness/normalizer/candidate";
import type { PairMatch } from "@md-code/utils-uniqueness/matcher";

/** One signal as the report layer reads it: the category score and its evidence. */
export interface SignalView {
	readonly score: number;
	readonly n: number;
	readonly applicable: boolean;
	readonly evidence: Readonly<Record<string, number>>;
}

/** What the engine answered, plus the domain's reading of it. */
export interface Verdict extends Decision {
	readonly signals: Readonly<Record<string, SignalView>>;
	readonly weights: Readonly<Record<string, number>>;
	readonly thresholds: Readonly<{ error: number; warn: number }>;
	readonly kind: string;
	readonly tier: string | null;
	readonly isError: boolean;
	readonly vetoes: readonly string[];
	readonly reason: string;
	/** The shared declarations this verdict was compared WITHOUT, as readable names. */
	readonly excluded: readonly string[];
}

/** One decided application-vs-canonical pair: the match the report reads. */
export interface Match {
	readonly app: Candidate;
	readonly canon: Candidate;
	readonly decision: Verdict;
	readonly tier: string | null;
	readonly reason: string;
	readonly kind: string;
}

/** The categories in the order the sentence reads them. */
const CATEGORY_ORDER: readonly string[] = Object.freeze([CATEGORY.Signature, CATEGORY.Structure, CATEGORY.Ast, CATEGORY.ControlFlow]);

/** `structure 0.80, styles 0.00, …` — the category scores of the sentence. */
const categoryText = (categories: ReadonlyMap<string, CategoryScore>): string =>
	CATEGORY_ORDER.map((id) => `${id} ${(categories.get(id)?.score ?? 0).toFixed(2)}`).join(", ");

/** The one sentence a match carries, everywhere. */
const sentenceOf = (app: string, canon: string, kind: string, decision: Decision, categories: ReadonlyMap<string, CategoryScore>, excluded: readonly string[] = []): string => {
	const repeat = kind === KIND.DuplicatedPart ? "repeats a block of" : "repeats";
	const base = `\`${app}\` ${repeat} \`${canon}\` — score ${decision.score.toFixed(2)} (${categoryText(categories)})`;

	return excluded.length === 0 ? base : `${base}${EXCLUDED_USAGE.Sentence}${excluded.join(", ")}`;
};

const signalViews = (decision: Decision): Record<string, SignalView> =>
	Object.fromEntries(
		decision.categories.map((category) => [
			category.id,
			Object.freeze({
				score: category.score,
				n: category.n,
				applicable: category.scoreWeightTotal > 0,
				evidence: Object.freeze({ observations: category.n, weight: category.scoreWeightTotal }),
			}),
		]),
	);

const weightViews = (config: ScoringConfig): Record<string, number> =>
	Object.fromEntries(Object.entries(config.categories).map(([id, category]) => [id, category.weight]));

/** One matched pair through the engine: the observation list in, the domain's reading out. */
const verdictOf = (matched: PairMatch, config: ScoringConfig): Verdict => {
	const answer = decideEvidence(config, [...matched.observations]);
	const categories = new Map(answer.categories.map((category) => [category.id, category]));
	const kind = matched.pair.app.partial ? KIND.DuplicatedPart : KIND.Duplicate;

	return {
		...answer,
		signals: Object.freeze(signalViews(answer)),
		weights: Object.freeze(weightViews(config)),
		thresholds: Object.freeze({ error: config.threshold, warn: config.threshold }),
		kind,
		tier: answer.match ? "error" : null,
		isError: answer.match,
		vetoes: Object.freeze([]),
		excluded: Object.freeze([...matched.excluded]),
		reason: sentenceOf(matched.pair.app.name, matched.pair.canon.name, kind, answer, categories, matched.excluded),
	};
};

const pairKeyOf = (match: Match): string =>
	[`${match.app.path}#${match.app.name}`, `${match.canon.path}#${match.canon.name}`].sort().join(" => ");

/** One row per unordered pair: the better of the two directions. */
const dedupPairs = (matches: readonly Match[]): Match[] => {
	const best = new Map<string, Match>();
	for (const match of matches) {
		const key = pairKeyOf(match);
		const previous = best.get(key);
		if (previous === undefined || match.decision.score > previous.decision.score) best.set(key, match);
	}

	return [...best.values()];
};

/**
 * THE MATCHES of one run: the pairs the filter let through, already matched by
 * the four groups, through the engine. A pair whose score did not reach the cut
 * produces no match; two symmetric directions of one pair produce one row.
 */
const decisionsOf = (matched: readonly PairMatch[], config: ScoringConfig): Match[] => {
	const out: Match[] = [];
	for (const pair of matched) {
		if (pair.pruned) continue;
		const decision = verdictOf(pair, config);
		if (!decision.match) continue;
		out.push({
			app: pair.pair.app,
			canon: pair.pair.canon,
			decision,
			tier: decision.tier,
			reason: decision.reason,
			kind: decision.kind,
		});
	}

	return dedupPairs(out);
};

/**
 * ONE pair through the four groups and the engine, its verdict kept ONLY when the
 * score reached the cut. The pair's observations live and die inside this call, so
 * a run that judges a hundred thousand pairs holds a handful of verdicts, never a
 * pile of observations. The caller streams the kept pairs through here and collects
 * the non-null rows — the same matches `decisionsOf` returns, without materialising
 * every pair's evidence first.
 */
const decideMatchedPair = (pair: PairMatch, config: ScoringConfig): Match | null => {
	if (pair.pruned) return null;
	const decision = verdictOf(pair, config);
	if (!decision.match) return null;

	return {
		app: pair.pair.app,
		canon: pair.pair.canon,
		decision,
		tier: decision.tier,
		reason: decision.reason,
		kind: decision.kind,
	};
};

/** What the explanation needs: the engine's answer, or the page's echo of it. */
export interface ExplainInput {
	readonly confidence?: number | null;
	readonly score?: number | null;
	readonly tier?: string | null;
	readonly kind?: string;
	readonly isError?: boolean;
	readonly vetoes?: readonly string[];
	readonly weights?: Readonly<Record<string, number>>;
	readonly thresholds?: Readonly<Record<string, number>>;
	readonly signals?: Readonly<Record<string, { readonly score?: number; readonly n?: number } | undefined>>;
}

/** The reader's copy of the verdict: one row per category and the one sentence. */
const explain = (verdict: ExplainInput, _context?: { readonly nodes?: number | null }) => {
	const weights = verdict.weights ?? {};
	const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
	const rows = SIGNALS.map((signal) => {
		const key = signal.key;
		const category = verdict.signals?.[key];
		const score = typeof category?.score === "number" && Number.isFinite(category.score) ? category.score : 0;
		const n = typeof category?.n === "number" && Number.isFinite(category.n) ? category.n : undefined;
		const weight = weights[key] ?? 0;
		const evidence: { key: string; label: string; value: string }[] = [{ key, label: signal.label, value: score.toFixed(2) }];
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
	});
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
		why: rows.map((row) => ({ tone: row.applied ? "agree" : "off", signal: row.key, text: `${row.label} ${row.score.toFixed(2)}` })),
		headline: `score ${score.toFixed(2)} — ${top ? top.label : "—"}`,
	};
};

export { DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS, THRESHOLD, categoryText, decideMatchedPair, decisionsOf, dedupPairs, explain, sentenceOf, verdictOf };
