"use strict";

// Every knob of the tool in ONE place: the numbers the engine's calibration
// turns on, and the options the rule accepts. `SCHEMA` is built from `DEFAULTS`
// by code, so a key can never be documented, validated and defaulted three
// different ways — one entry, one form.

import { SIGNAL, TIER } from "../constants";

// ═══ 1. Engine calibration ═══════════════════════════════════════════════════
// The four groups are weighted and averaged; the result is tiered against the
// two thresholds. A gate below is a limit that can veto a high score.
const DEFAULT_WEIGHTS = Object.freeze({
	[SIGNAL.Signature]: 0.2,
	[SIGNAL.Structure]: 0.3,
	[SIGNAL.Ast]: 0.35,
	[SIGNAL.ControlFlow]: 0.25,
});

const DEFAULT_THRESHOLDS = Object.freeze({
	// 0.75: measured on the engine's own corpus after every group became
	// EVIDENCE. 0.75 cuts the band where four weak groups merely average out.
	[TIER.Error]: 0.75,
	// 0.65: the useful floor. Below it the groups disagree more than they agree.
	[TIER.Warn]: 0.65,
});

const GATE_LIMITS = Object.freeze({
	// A body with fewer nodes than this is a stub / passthrough: it may be a
	// warn-tier finding, never a duplicate.
	MIN_DUPLICATE_NODES: 6,
	// Short bodies are so coarse that a duplicate verdict needs near-perfect
	// agreement instead of the normal threshold.
	SHORT_BODY_NODES: 8,
	SHORT_BODY_DUPLICATE_CONFIDENCE: 0.95,
	// The AST group must agree at least this much for a duplicate verdict.
	AST_VETO_THRESHOLD: 0.75,
	// The same floor for a PARTIAL candidate (a block, no signature of its own).
	PART_AST_FLOOR: 0.5,
	// `find(...)` lookups and template one-liners share one skeleton, so their
	// AST bar is higher — the skeleton carries no information there.
	FIND_LOOKUP_AST_VETO: 0.85,
	TEMPLATE_AST_VETO: 0.85,
	// A different RETURN KIND means inverse operations (parse vs format).
	RETURN_ROLE_VETO_CONFIDENCE: 0.9,
	// Interfaces that share nothing, on a small body, are a shape coincidence.
	NO_INTERFACE_SIGNATURE: 0.3,
	NO_INTERFACE_MAX_NODES: 12,
	// Evidence MASS a pair must accumulate before any verdict at all.
	MIN_EVIDENCE_PIECES: 3,
});

// The coefficients the evidence maths uses: LIMITS, not weights, so any of them
// can be overridden from the ESLint config with `limits: { … }`.
const EVIDENCE_LIMITS = Object.freeze({
	// An unmatched observation refutes CONTRA_MULTIPLIER × its reliability.
	CONTRA_MULTIPLIER: 2.5,
	AMPLIFIER_COUNT: 20,
	RUN_DECAY: 0.5,
	RARITY_CEILING: 3,
	AST_UNMATCHED_WEIGHT: 0.01,
	RARITY_FLOOR: 1,
	RARITY_SPREAD: 4,
	RARITY_GAIN: 2.5,
	// The damped verdict: `score = P / (1 + (C / VERDICT_K) ^ VERDICT_BETA)`.
	VERDICT_K: 0.8,
	VERDICT_BETA: 3,
});

const DEFAULT_LIMITS = Object.freeze({ ...GATE_LIMITS, ...EVIDENCE_LIMITS });

// ═══ 2. Scan and comparison tunables ═════════════════════════════════════════
// A valueless one-liner (a status compared to a literal) should be inlined, not
// extracted. The score is 0-95; these are the two cuts.
const TRASH_THRESHOLD = 70;
const SUSPICIOUS_THRESHOLD = 40;
const MAX_TRASH_DEPTH = 4;
const MAX_TRASH_NODES = 12;

const STRUCTURE_BY_SIZE_NODES = 12;
const SIZE_RATIO = 3; // a body more than 3x longer cannot be a copy of another
const MIN_PART_CANON_NODES = 1;
const MIN_PART_STATEMENTS = 3; // a partial duplicate is at least this long
const SIMILAR_FANOUT_CAP = 2; // a local util reports at most N warn-tier canons
const MIN_STRUCTURE_NODES = 6; // drop-no-structure: below this a body is trivial
const MIN_TRASH_CLUSTER = 1; // a singleton one-liner is still trash
const DEFAULT_PAIR_FLOOR = 0.6; // app-pairs: mutual copies start here
// A `groupOfDuplicates` is the same match across THREE or more files; two files
// that copy each other are just the duplicate pair they already are, never a group.
const MIN_APP_CLUSTER = 3;
const AST_COPY_FLOOR = 0.8; // app-pairs: a real copy (not just a weak match) needs this
const MIN_COPY_PARAMS = 1; // app-pairs: a copy must take parameters
const DEFAULT_MIN_CLUSTER = 3; // missing-util: locals matching one canon
const MIN_PAIR_FLOOR = 0.7; // missing-util: a member must match this well
const CANON_CONF_FLOOR = 0.4; // missing-util: ignore a barely-related canon

// Library registry budgets: parsing installed .d.ts files must stay under a second.
const MAX_LIBS = 80;
const MAX_EXPORTS_PER_LIB = 2000;
const BUDGET_MS = 30000;

// Report diff tuning: unchanged lines kept around a change before folding, and
// the limits of the word-level payload.
const DIFF_CONTEXT = 3;
const MAX_WORD_TOKENS = 400;
const MAX_EXPANSIONS = 10;
const MAX_EXPANSIONS_PER_PAIR = 4;
const EXPANSION_MIN_CONFIDENCE = 0.6;

// One SQL round trip carries at most this many paths/keys: SQLite's variable limit
// is 999, and 400 leaves room for the other parameters of the same statement.
const DEFAULT_QUERY_BATCH = 400;

// ═══ 3. Rule options ════════════════════════════════════════════════════════
const DEFAULT_MEMORY_BUDGET = 512;
const DEFAULT_MEMORY = Object.freeze({ budgetMb: DEFAULT_MEMORY_BUDGET, chunkFiles: 50 });

const DEFAULTS = Object.freeze({
	// The canonical folders, outermost first. Everything else is application code
	// that may duplicate them; an inner layer may duplicate an outer one, never the
	// reverse.
	utilsFolder: Object.freeze([]) as readonly string[],
	// Which files are looked at is not a key here: the index reads exactly the
	// files ESLint lints for this rule. See `corpus.ts` → `scanScope`.
	weights: DEFAULT_WEIGHTS,
	thresholds: DEFAULT_THRESHOLDS,
	limits: DEFAULT_LIMITS,
	// Pairs that must never be reported (`src/a.ts#parse=>src/b.ts#parse` or a glob
	// over the two sides).
	knownDuplicates: Object.freeze([]) as readonly string[],
	// The tsconfig the parser resolves aliases through; `null` = ts-morph's default.
	tsconfig: null,
	// The page. OFF by default (no report unless a config names a path).
	overviewPath: false as string | false,
	// Peak memory the build plans for, and how many files one transaction parses.
	memory: DEFAULT_MEMORY,
	// The heap fractions a run reports as it grows. The shared watchdog answers
	// which steps a measurement crossed; this list is the report's own policy.
	memoryWatchSteps: Object.freeze([0.7, 0.8, 0.9]) as readonly number[],
	// How many paths one SQL statement carries.
	queryBatch: DEFAULT_QUERY_BATCH,
	// How old a builder's heartbeat may get before a waiter treats the build as
	// dead and starts its own. Not a limit on the build: a dead pid is caught at
	// once, so this window only ages a heartbeat that stopped, and it must outlast
	// the longest silent phase (the compare over the whole corpus).
	builderLivenessMs: 1800000,
	// Report build progress in stderr.
	progress: true,
	// Partial duplicates (blocks that copy a canonical body) for the page.
	parts: false,
	// Individual findings that repeat one canonical N times become a "missing
	// util" cluster instead.
	minCluster: DEFAULT_MIN_CLUSTER,
	// Clusters of application code that copies itself (no canonical anchor).
	proposeUtils: false,
});

type UtilsUniquenessOptions = Partial<{
	utilsFolder: readonly string[];
	weights: Record<string, number>;
	thresholds: Record<string, number>;
	limits: Record<string, number>;
	knownDuplicates: readonly string[];
	tsconfig: string | null;
	overviewPath: string | false | null;
	memory: { budgetMb: number; chunkFiles: number };
	queryBatch: number;
	builderLivenessMs: number;
	progress: boolean;
	parts: boolean;
	minCluster: number;
	proposeUtils: boolean;
}>;

// A JSON-Schema for one default. The value decides the shape: `null` means "path
// or nothing", an array means "list" (of what its items are), a number means
// "number".
const schemaOf = (value: unknown): Record<string, unknown> => {
	if (value === null) return { type: ["string", "null"] };
	if (Array.isArray(value)) {
		// An empty list documents nothing about its items, so it defaults to the
		// string list every list option but `memoryWatchSteps` is.
		return { type: "array", items: value.length === 0 ? { type: "string" } : schemaOf(value[0]) };
	}
	switch (typeof value) {
		case "boolean":
			return { type: "boolean" };
		case "number":
			return { type: "number" };
		case "object":
			{
				const fields = Object.entries(value as Record<string, unknown>);
				if (fields.length === 0) return { type: "object", additionalProperties: true };

				return {
					type: "object",
					properties: Object.fromEntries(fields.map(([key, nested]) => [key, schemaOf(nested)])),
				};
			}
		default:
			return { type: typeof value };
	}
};

// A boolean default can also be a PATH: `overviewPath` is `false` (no page) or the
// file to write, so its schema has to accept both — otherwise every config that
// names a page is rejected as "should be boolean" and the page is never written.
const PATH_OR_SWITCH = new Set(["overviewPath"]);

const properties = Object.fromEntries(
	Object.entries(DEFAULTS).map(([key, value]) => [key, PATH_OR_SWITCH.has(key) ? { type: ["boolean", "string"] } : schemaOf(value)]),
);

const SCHEMA = Object.freeze({ type: "object", properties, additionalProperties: false });

export {
	DEFAULT_QUERY_BATCH,
	AST_COPY_FLOOR,
	BUDGET_MS,
	CANON_CONF_FLOOR,
	DEFAULT_LIMITS,
	DEFAULT_MEMORY,
	DEFAULT_MEMORY_BUDGET,
	DEFAULT_MIN_CLUSTER,
	DEFAULT_PAIR_FLOOR,
	DEFAULT_THRESHOLDS,
	DEFAULT_WEIGHTS,
	DEFAULTS,
	DIFF_CONTEXT,
	EVIDENCE_LIMITS,
	EXPANSION_MIN_CONFIDENCE,
	GATE_LIMITS,
	MAX_EXPANSIONS,
	MAX_EXPANSIONS_PER_PAIR,
	MAX_EXPORTS_PER_LIB,
	MAX_LIBS,
	MAX_TRASH_DEPTH,
	MAX_TRASH_NODES,
	MAX_WORD_TOKENS,
	MIN_APP_CLUSTER,
	MIN_COPY_PARAMS,
	MIN_PAIR_FLOOR,
	MIN_PART_CANON_NODES,
	MIN_PART_STATEMENTS,
	MIN_STRUCTURE_NODES,
	MIN_TRASH_CLUSTER,
	SCHEMA,
	SIMILAR_FANOUT_CAP,
	SIZE_RATIO,
	STRUCTURE_BY_SIZE_NODES,
	SUSPICIOUS_THRESHOLD,
	TRASH_THRESHOLD,
	type UtilsUniquenessOptions,
};
