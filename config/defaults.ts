"use strict";

// uu's OPTIONS: the base keys every md-code rule extends (from
// `@md-code/eslint-plugin/config`) and this tool's own keys, the evidence rubric
// those keys carry, one sentence per own key, and the derivation the rule and
// the decision maker read. NOTHING here validates, merges or freezes an option:
// the shared Value Object resolves raw options once, and `DEFAULTS` is the data
// it merges them over.
//
// THE OPTION NAMES ARE THE CALLER'S CONTRACT: `utilsFolder`, `knownDuplicates`,
// `groupMinMembers`, `tsconfig`, `aliases`, `overviewPath`, `progress`,
// `categories`, `confidence`, `decision.threshold`, `memory`, `queryBatch`,
// `builderLivenessMs`. The controller owns the index, so no index path or file
// name is an option any more.

import { checkConfig } from "@md-code/utils/evidence/scoring";
import type { CategoryConf, ConfidenceConf, ScoringConfig } from "@md-code/utils/evidence/scoring";
import type { ImportAlias } from "@md-code/utils/fs/aliases";

import { baseConfig } from "@md-code/eslint-plugin/config";
import type { MemoryBudget, OptionExtras, WorkerCounts } from "@md-code/eslint-plugin/config";
import type { CandidateLimits } from "@md-code/utils-uniqueness/normalizer/candidate";
import { CATEGORY, VOCABULARY } from "@md-code/utils-uniqueness/constants";

// ═══ 1. Scan and report tunables ════════════════════════════════════════════
const MIN_PART_STATEMENTS = 3;
const MIN_STRUCTURE_NODES = 6;
const DEFAULT_SEVERITY = 1;

// ═══ 1b. The normalizer's form limits ════════════════════════════════════════
// §5.4: a form is DATA, a few kilobytes at most. Every limit that shapes a form
// lives HERE as a key of DEFAULTS (the schema and the unknown-key dictionary are
// built from it), and the normalizer reads the closure `rules/index.ts` builds
// from these values — never a literal in a form-shaping module.
const DEFAULT_TYPE_DEPTH = 1;
const DEFAULT_TYPE_NODES = 8;
const DEFAULT_COLLAPSED_TEXT_CHARS = 160;
const DEFAULT_STRUCTURE_NODES = 12;
const DEFAULT_QUERY_BATCH = 400;

// The share of a multiset one side's features must hold, at least, for the pair
// to count as the copy of the other (§2.3: containment >= 90%). One KEY.
const DEFAULT_CONTAINMENT = 0.9;
// A form is a kilobyte of FEATURES, not a growing log: the control-flow steps
// and the distinct usages are each cut to ONE KEY so a large file cannot write
// a megabyte of ordered lists.
const DEFAULT_MAX_STEPS = 64;
const DEFAULT_MAX_USAGES = 64;
// §3.2 channel B: a function over `partLines` lines yields its sub-blocks as
// child entities, each one between `partMinLines` and `partMaxLines` lines long
// and opened by one of the statement-level `partKinds`.
const DEFAULT_PART_LINES = 80;
const DEFAULT_PART_MIN_LINES = 25;
const DEFAULT_PART_MAX_LINES = 120;
const DEFAULT_PART_KINDS: readonly string[] = [
	"var",
	"var-decl",
	"if",
	"for",
	"for-of",
	"while",
	"do-while",
	"switch",
	"try",
	"catch",
	"return",
	"throw",
	"call",
	"new",
	"assign",
	"func",
];

// Report diff tuning: unchanged lines kept around a change before folding, and
// the limits of the word-level payload.
const DIFF_CONTEXT = 3;
const MAX_WORD_TOKENS = 400;
const MAX_EXPANSIONS = 10;
const MAX_EXPANSIONS_PER_PAIR = 4;
const EXPANSION_MIN_CONFIDENCE = 0.6;

// ═══ 2. The evidence rubric ═════════════════════════════════════════════════
/** One rule: what agreement counts (`scoreWeight`), and what volume (`evidenceWeight`). */
const rule = (scoreWeight: number): Readonly<{ scoreWeight: number; evidenceWeight: number }> => ({
	scoreWeight,
	evidenceWeight: scoreWeight,
});

const CATEGORIES: Record<string, CategoryConf> = {
	[CATEGORY.Signature]: {
		weight: 0.2,
		rules: {
			"signature.paramType": rule(4),
			"signature.returnType": rule(4),
			"signature.returnValue": rule(3),
			"signature.declaredName": rule(1),
			"signature.nameWord": rule(0.5),
		},
	},
	[CATEGORY.Structure]: {
		weight: 0.3,
		rules: {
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
		},
	},
	[CATEGORY.Ast]: {
		weight: 0.3,
		rules: {
			"ast.callTargetName": rule(3),
			"ast.literalValue": rule(3),
			"ast.operator": rule(2),
			"ast.objectKey": rule(1.5),
			"ast.memberProperty": rule(3),
			"ast.jsxTagName": rule(3),
			"ast.jsxAttributeName": rule(1.5),
			"ast.templateStaticText": rule(4),
			"ast.identifierShape": rule(0.2),
		},
	},
	[CATEGORY.ControlFlow]: {
		weight: 0.2,
		rules: {
			"controlFlow.stepKind": rule(3),
			"controlFlow.varKeyword": rule(1.5),
		},
	},
};

const CONFIDENCE: ConfidenceConf = { alpha: 1, beta: 1, m: 5, penaltyExponent: 1, decay: 0.5 };
const THRESHOLD = 0.41;
const RUBRIC: ScoringConfig = { categories: CATEGORIES, confidence: CONFIDENCE, threshold: THRESHOLD };
const SIZE_RATIO = 3;

const DEFAULT_WEIGHTS: Readonly<Record<string, number>> = Object.fromEntries(
	Object.entries(CATEGORIES).map(([id, category]) => [id, category.weight]),
);
const DEFAULT_THRESHOLDS: Readonly<{ error: number; warn: number }> = { error: THRESHOLD, warn: THRESHOLD };

// The memory budget is the base key's own default, named here for the report.
const DEFAULT_MEMORY = baseConfig.memory;

// ═══ 3. Rule options ════════════════════════════════════════════════════════
const DEFAULTS = {
	// The shared keys: the files a rule names, the project's aliases and tsconfig,
	// the overview page, the concurrency and the memory budget.
	...baseConfig,
	// The four categories of the verdict, with their rule weights.
	categories: CATEGORIES,
	// How agreement becomes confidence.
	confidence: CONFIDENCE,
	// The one cut a score is compared against.
	decision: { threshold: THRESHOLD },
	// The canonical folders, outermost first. An inner layer may duplicate an outer
	// one, never the reverse.
	utilsFolder: [] as readonly string[],
	// Pairs of file globs whose duplication is known by construction.
	knownDuplicates: [] as readonly (readonly string[])[],
	// How many members make a group of duplicates: two owners are a pair, never a group.
	groupMinMembers: 3,
	// The file name of the prebuilt report bundle.
	bundleFile: "bundle.prebuilt.js",
	// The heap fractions a run reports as it grows.
	memoryWatchSteps: [0.7, 0.8, 0.9] as readonly number[],
	queryBatch: DEFAULT_QUERY_BATCH,
	builderLivenessMs: 1800000,
	// The two the base config names, derived from the one cut above.
	weights: DEFAULT_WEIGHTS,
	threshold: THRESHOLD,
	// Whether a cold run writes its progress line.
	progress: true,
	// The normalizer's form limits: how deep a type may be expanded before it is
	// recorded as a name, how many first-level member names one type carries, how
	// long a collapsed type text may run, and how many body nodes make a structure.
	normalization: {
		typeDepth: DEFAULT_TYPE_DEPTH,
		typeNodes: DEFAULT_TYPE_NODES,
		collapsedTextChars: DEFAULT_COLLAPSED_TEXT_CHARS,
		structureNodes: DEFAULT_STRUCTURE_NODES,
		containment: DEFAULT_CONTAINMENT,
		maxSteps: DEFAULT_MAX_STEPS,
		maxUsages: DEFAULT_MAX_USAGES,
		partLines: DEFAULT_PART_LINES,
		partMinLines: DEFAULT_PART_MIN_LINES,
		partMaxLines: DEFAULT_PART_MAX_LINES,
		partKinds: DEFAULT_PART_KINDS,
	},
};

/** A caller's options: every key optional, nested objects partial. */
export type UtilsUniquenessOptions = Partial<{
	files: readonly string[];
	categories: Record<string, { weight: number; rules: Record<string, { scoreWeight: number; evidenceWeight: number }> }>;
	confidence: { alpha: number; beta: number; m: number; penaltyExponent: number; decay: number };
	decision: { threshold: number };
	utilsFolder: readonly string[];
	knownDuplicates: readonly (readonly string[])[];
	groupMinMembers: number;
	tsconfig: string | null | readonly string[];
	aliases: readonly ImportAlias[];
	bundleFile: string;
	overviewPath: string | false | null;
	progress: boolean;
	concurrency: Partial<WorkerCounts>;
	memory: Partial<MemoryBudget>;
	weights: Readonly<Record<string, number>>;
	threshold: number;
	memoryWatchSteps: readonly number[];
	queryBatch: number;
	builderLivenessMs: number;
	normalization: Partial<{
		typeDepth: number;
		typeNodes: number;
		collapsedTextChars: number;
		structureNodes: number;
		containment: number;
		maxSteps: number;
		maxUsages: number;
		partLines: number;
		partMinLines: number;
		partMaxLines: number;
		partKinds: readonly string[];
	}>;
}>;

/** The merged option tree: every field present, the caller's values on top. */
type MergedOptions = typeof DEFAULTS;

// ═══ 4. What the shared schema builder needs from uu ════════════════════════
// Two keys are wider than their defaults: `weights` is an open map of numbers,
// `knownDuplicates` is a list of PAIRS of globs. Every own key has a sentence,
// which is what an unknown key's error dictionary prints.
const OPTIONS: OptionExtras = {
	shapes: {
		weights: { type: "object", additionalProperties: { type: "number" } },
		knownDuplicates: { type: "array", items: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 } },
	},
	descriptions: {
		categories: "The evidence categories and the weight of every rule in them.",
		confidence: "How raw agreement turns into a confidence number.",
		decision: "The decision thresholds.",
		"decision.threshold": "The score a pair must reach before the tool reports it.",
		utilsFolder: "Canonical util folders, outermost first.",
		knownDuplicates: "Pairs of file globs whose duplication is known by construction.",
		groupMinMembers: "How many members make a group of duplicates.",
		bundleFile: "The file name of the prebuilt report bundle.",
		memoryWatchSteps: "The heap fractions a run reports as it grows.",
		queryBatch: "How many entities one query batch reads.",
		builderLivenessMs: "How old a builder's heartbeat may get before a waiter treats the build as dead.",
		weights: "What agreement is worth, category by category.",
		threshold: "The score a pair must reach before the tool reports it.",
		progress: "Whether a cold run writes its progress line.",
		normalization: "The limits that shape a stored form.",
		"normalization.typeDepth": "How deep a type is expanded before it is recorded as a name only.",
		"normalization.typeNodes": "How many first-level member names one type records before it collapses to a name.",
		"normalization.collapsedTextChars": "The length a collapsed type text is cut to, in characters.",
		"normalization.structureNodes": "How many body nodes make a shape worth comparing on size alone.",
		"normalization.containment": "The share of a multiset one side must hold for the pair to count as the copy of the other (§2.3 >= 90%).",
		"normalization.maxSteps": "The longest control-flow run a form records, steps.",
		"normalization.maxUsages": "How many distinct usages one form records.",
		"normalization.partLines": "The line count over which a function yields its sub-blocks as child entities (§3.2).",
		"normalization.partMinLines": "The shortest line span of a sub-block (§3.2).",
		"normalization.partMaxLines": "The longest line span of a sub-block (§3.2).",
		"normalization.partKinds": "The statement-level constructs a body is split into (§3.2).",
	},
};

// ═══ 6. The normalizer's form limits, as one closure-ready object ═══════════
/** The limits the normalizer builds its forms under — the keys of `DEFAULTS.normalization`. */
export type FormLimits = {
	readonly typeDepth: number;
	readonly typeNodes: number;
	readonly collapsedTextChars: number;
} & CandidateLimits;

const formLimitsOf = (options: { readonly normalization: FormLimits }): FormLimits => options.normalization;

// ═══ 5. The rubric's derivation ═════════════════════════════════════════════
/** The validated engine config for a resolved set of rule options. */
const scoringOf = (options: MergedOptions): ScoringConfig =>
	checkConfig({ categories: options.categories, confidence: options.confidence, threshold: options.decision.threshold }, VOCABULARY);

export {
	CATEGORIES,
	CONFIDENCE,
	DEFAULT_MEMORY,
	DEFAULT_QUERY_BATCH,
	DEFAULT_SEVERITY,
	DEFAULT_THRESHOLDS,
	DEFAULT_WEIGHTS,
	DEFAULTS,
	DIFF_CONTEXT,
	EXPANSION_MIN_CONFIDENCE,
	MAX_EXPANSIONS,
	MAX_EXPANSIONS_PER_PAIR,
	MAX_WORD_TOKENS,
	MIN_PART_STATEMENTS,
	MIN_STRUCTURE_NODES,
	OPTIONS,
	RUBRIC,
	SIZE_RATIO,
	THRESHOLD,
	formLimitsOf,
	scoringOf,
};
