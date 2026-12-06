"use strict";

// Every OPTION of the tool in one place: the rule's defaults, the schema built
// from them, and the two merges that read them. The calibrated numbers the
// verdict turns on — the rubric below — live in this same file.
//
// THE EVIDENCE RUBRIC: what agreement is WORTH, in the engine's own shapes.
//
// Kept above the rule options, not inside them, so the four categories and
// their weights can be read (and overridden) without parsing the option schema.
// The engine (`@md-code/utils/evidence/scoring`) reads `{ categories,
// confidence, threshold }`; the block below is that object as DATA.

import { checkConfig } from "@md-code/utils/evidence/scoring";
import type { CategoryConf, ConfidenceConf, ScoringConfig } from "@md-code/utils/evidence/scoring";

import { CATEGORY, TOOL, VOCABULARY } from "@md-code/utils-uniqueness/constants";

// ═══ 1. Scan and report tunables ════════════════════════════════════════════
// Read by the parts parser, the page's word diff and the library registry — none
// of them is part of the verdict.
const MIN_PART_STATEMENTS = 3; // a partial duplicate is at least this long
// drop-no-structure: below this many nodes a body with no construct is trivial.
const MIN_STRUCTURE_NODES = 6;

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
const DEFAULT_SEVERITY = 1;

// ═══ 2. The evidence rubric ═════════════════════════════════════════════════
/** One rule: what agreement counts (`scoreWeight`), and what volume (`evidenceWeight`). */
const rule = (scoreWeight: number) => Object.freeze({ scoreWeight, evidenceWeight: scoreWeight });

// ── The four categories, rule by rule ───────────────────────────────────────
// The owner's example: an `if` 5/5, a `switch` 5/5, a loop 4/4, a call 3/3, a
// declaration 1/1. Everything else is calibrated around those bands.
const CATEGORIES: Record<string, CategoryConf> = Object.freeze({
	[CATEGORY.Signature]: Object.freeze({
		weight: 0.2,
		rules: Object.freeze({
			"signature.paramType": rule(4),
			"signature.returnType": rule(4),
			"signature.returnValue": rule(3),
			"signature.declaredName": rule(1),
			"signature.nameWord": rule(0.5),
		}),
	}),
	[CATEGORY.Structure]: Object.freeze({
		weight: 0.3,
		rules: Object.freeze({
			"structure.ifStatement": rule(5),
			"structure.switchStatement": rule(5),
			"structure.forStatement": rule(4),
			"structure.forOfStatement": rule(4),
			"structure.whileStatement": rule(4),
			"structure.doWhileStatement": rule(4),
			"structure.functionCall": rule(3),
			"structure.newExpression": rule(3),
			"structure.variableDeclaration": rule(1),
			"structure.tryStatement": rule(1),
			"structure.throwStatement": rule(1),
			"structure.returnStatement": rule(1),
			"structure.conditionalExpression": rule(2),
			"structure.templateLiteral": rule(4),
			"structure.binaryExpression": rule(1),
			"structure.memberAccess": rule(1),
			"structure.elementAccess": rule(1),
			"structure.propertyAssignment": rule(1),
			"structure.objectLiteral": rule(1),
			"structure.arrayLiteral": rule(1),
			"structure.assignment": rule(1),
		}),
	}),
	[CATEGORY.Ast]: Object.freeze({
		weight: 0.3,
		rules: Object.freeze({
			"ast.callTargetName": rule(3),
			"ast.literalValue": rule(3),
			"ast.operator": rule(2),
			"ast.objectKey": rule(1.5),
			"ast.memberProperty": rule(3),
			"ast.jsxTagName": rule(3),
			"ast.jsxAttributeName": rule(1.5),
			"ast.templateStaticText": rule(4),
			"ast.identifierShape": rule(0.2),
		}),
	}),
	[CATEGORY.ControlFlow]: Object.freeze({
		weight: 0.2,
		rules: Object.freeze({
			"controlFlow.stepKind": rule(3),
			"controlFlow.varKeyword": rule(1.5),
		}),
	}),
});

// How agreement turns into confidence: validity and volume, both stated here.
const CONFIDENCE: ConfidenceConf = Object.freeze({ alpha: 1, beta: 1, m: 5, penaltyExponent: 1, decay: 0.5 });

// The one provisional cut (`score = similarity × confidence`). Calibration is a
// later task; this is where the owner's examples separate.
const THRESHOLD = 0.41;

/** The engine's own config: what `decide()` reads. */
const RUBRIC: ScoringConfig = Object.freeze({ categories: CATEGORIES, confidence: CONFIDENCE, threshold: THRESHOLD });

// A body more than this many times longer cannot be a copy of another, so the pair
// is never compared at all.
const SIZE_RATIO = 3;

// The report layer (which the verdict no longer owns) still asks for one number
// per category and for the two threshold words; both are derived here from the
// single config above, never stated twice.
const DEFAULT_WEIGHTS: Readonly<Record<string, number>> = Object.freeze(
	Object.fromEntries(Object.entries(CATEGORIES).map(([id, category]) => [id, category.weight])),
);
const DEFAULT_THRESHOLDS: Readonly<{ error: number; warn: number }> = Object.freeze({ error: THRESHOLD, warn: THRESHOLD });

// ═══ 3. Rule options ════════════════════════════════════════════════════════
const DEFAULT_MEMORY = Object.freeze({ budgetMb: 512, chunkFiles: 50 });

const DEFAULTS = Object.freeze({
	// The four categories of the verdict, with their rule weights.
	categories: CATEGORIES,
	// How agreement becomes confidence.
	confidence: CONFIDENCE,
	// The one cut a score is compared against.
	decision: Object.freeze({ threshold: THRESHOLD }),
	// The canonical folders, outermost first. Everything else is application code
	// that may duplicate them; an inner layer may duplicate an outer one, never the
	// reverse.
	utilsFolder: Object.freeze([]) as readonly string[],
	// Which files are looked at is not a key here: the index reads exactly the
	// files ESLint lints for this rule. See `scope/` → `lintedFiles` / `scopeOf`.
	// Pairs that must never be reported (`src/a.ts#parse=>src/b.ts#parse`).
	knownDuplicates: Object.freeze([]) as readonly string[],
	// How many members make a group of duplicates: two owners are an ordinary
	// pair, never a group.
	groupMinMembers: 3 as number,
	// The tsconfig the parser resolves aliases through; `null` = ts-morph's default.
	tsconfig: null as string | null,
	// The index folder (relative to the linted root) and the file name inside it.
	indexPath: `node_modules/.cache/md-code/${TOOL}` as string,
	indexFile: "utils.sqlite" as string,
	// The file name of the prebuilt report bundle (its folder is the package layout).
	bundleFile: "bundle.prebuilt.js" as string,
	// The page. OFF by default (no report unless a config names a path).
	overviewPath: false as string | false,
	// Report build progress in stderr.
	progress: true as boolean,
	// Peak memory the build plans for, and how many files one transaction parses.
	memory: DEFAULT_MEMORY,
	// The heap fractions a run reports as it grows.
	memoryWatchSteps: Object.freeze([0.7, 0.8, 0.9]) as readonly number[],
	// How many paths one SQL statement carries.
	queryBatch: DEFAULT_QUERY_BATCH,
	// How old a builder's heartbeat may get before a waiter treats the build as
	// dead and starts its own. A dead pid is caught at once, so this window only
	// ages a heartbeat that stopped.
	builderLivenessMs: 1800000,
});

type UtilsUniquenessOptions = Partial<{
	categories: Record<string, { weight: number; rules: Record<string, { scoreWeight: number; evidenceWeight: number }> }>;
	confidence: { alpha: number; beta: number; m: number; penaltyExponent: number; decay: number };
	decision: { threshold: number };
	utilsFolder: readonly string[];
	knownDuplicates: readonly string[];
	groupMinMembers: number;
	tsconfig: string | null;
	indexPath: string;
	indexFile: string;
	bundleFile: string;
	overviewPath: string | false | null;
	progress: boolean;
	memory: { budgetMb: number; chunkFiles: number };
	memoryWatchSteps: readonly number[];
	queryBatch: number;
	builderLivenessMs: number;
}>;

// A JSON-Schema for one default. The value decides the shape: `null` means "path
// or nothing", an array means "list" (of what its items are), a number means
// "number". Every nested object forbids unknown keys.
const schemaOf = (value: unknown): Record<string, unknown> => {
	if (value === null) return { type: ["string", "null"] };
	if (Array.isArray(value)) {
		return { type: "array", items: value.length === 0 ? { type: "string" } : schemaOf(value[0]) };
	}
	switch (typeof value) {
		case "boolean":
			return { type: "boolean" };
		case "number":
			return { type: "number" };
		case "object": {
			const fields = Object.entries(value as Record<string, unknown>);
			const properties = Object.fromEntries(fields.map(([key, nested]) => [key, schemaOf(nested)]));

			return { type: "object", properties, additionalProperties: false };
		}
		default:
			return { type: typeof value };
	}
};

// A boolean default can also be a PATH: `overviewPath` is `false` (no page) or the
// file to write, so its schema has to accept both.
const PATH_OR_SWITCH = new Set(["overviewPath"]);

const properties = Object.fromEntries(
	Object.entries(DEFAULTS).map(([key, value]) => [key, PATH_OR_SWITCH.has(key) ? { type: ["boolean", "string"] } : schemaOf(value)]),
);

const SCHEMA = Object.freeze({ type: "object", properties, additionalProperties: false });

/** A plain object: the shape a caller writes an override with. */
const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const prototype: unknown = Object.getPrototypeOf(value);

	return prototype === Object.prototype || prototype === null;
};

/**
 * `override` merged over `base` key by key at EVERY depth: one rule weight or one
 * confidence number is enough to override, the rest of the nested object survives.
 * A non-object (an array included) replaces the base value, `undefined` is skipped.
 */
const mergeInto = (base: unknown, override: unknown): unknown => {
	if (!isPlainRecord(base) || !isPlainRecord(override)) return override === undefined ? base : override;
	const merged: Record<string, unknown> = { ...base };
	for (const [key, value] of Object.entries(override)) {
		if (value === undefined) continue;
		merged[key] = isPlainRecord(value) ? mergeInto(base[key], value) : value;
	}

	return merged;
};

/**
 * Merge a caller's options over the defaults (a key left `undefined` is a
 * default, and a partial nested object deep-merges instead of replacing).
 */
const optionsOf = (input: UtilsUniquenessOptions | null | undefined): typeof DEFAULTS =>
	Object.freeze(mergeInto(DEFAULTS, input ?? {}) as typeof DEFAULTS);

/**
 * The validated engine config for a set of rule options. The vocabulary is the
 * one from `constants.ts`, so an unknown category or rule id is a config error
 * instead of a silently ignored weight.
 */
const scoringOf = (input: UtilsUniquenessOptions | null | undefined): ScoringConfig => {
	const options = optionsOf(input);

	return checkConfig(
		{ categories: options.categories, confidence: options.confidence, threshold: options.decision.threshold },
		VOCABULARY,
	);
};

export {
	BUDGET_MS,
	CATEGORIES,
	CONFIDENCE,
	DEFAULT_MEMORY,
	DEFAULT_QUERY_BATCH,
	// The row the index stores for a finding; the ESLint config owns the
	// severity a reader sees, and the descriptor never carries a number.
	DEFAULT_SEVERITY,
	DEFAULT_THRESHOLDS,
	DEFAULT_WEIGHTS,
	DEFAULTS,
	DIFF_CONTEXT,
	EXPANSION_MIN_CONFIDENCE,
	MAX_EXPANSIONS,
	MAX_EXPANSIONS_PER_PAIR,
	MAX_EXPORTS_PER_LIB,
	MAX_LIBS,
	MAX_WORD_TOKENS,
	MIN_PART_STATEMENTS,
	MIN_STRUCTURE_NODES,
	RUBRIC,
	SCHEMA,
	SIZE_RATIO,
	THRESHOLD,
	optionsOf,
	scoringOf,
	type UtilsUniquenessOptions,
};
