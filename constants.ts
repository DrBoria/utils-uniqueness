"use strict";

import { createPairTable } from "@md-code/utils/algos";

// THE CONSTANTS FILE — every value of the tool that is not a computation.
//
// Nothing outside this file declares a threshold, a limit, a name or an enum
// value. Two reasons:
//
//   1. a typo. `"controlFlow"` written by hand in four modules silently disabled
//      a gate; `"duplicate"` misspelled silently demoted a verdict. Referencing a
//      frozen key makes that impossible — the name either exists or the code
//      throws;
//   2. ONE place to look. "What makes a body too small to call a duplicate?" is a
//      question with one answer, and it is here.
//
// SECTION INDEX (search by number, in order):
//    1  Comparison groups
//    2  Verdict tiers
//    3  Gates that stop a duplicate (and the same-tier gates)
//    4  Weights, thresholds, gate limits
//    5  Trash detection
//    6  Clustering and pair limits
//    7  Scan defaults (extensions, ignored dirs, repo markers, test excludes)
//    8  Library registry budgets
//    9  Findings: kinds and codes
//   10  Sides
//   11  Diff: row types and per-row marks
//   12  Diff and overview limits
//   13  Run: outcomes, filters, repairs, tones
//   14  Index states, build phases and rule identity
//
// Values are plain strings/numbers on purpose: they travel in JSON to the page
// and are printed in reports, so they must read well.

// ═══ 1. Comparison groups ═══════════════════════════════════════════════════
const SIGNAL = Object.freeze({
	Signature: "signature",
	Structure: "structure",
	Ast: "ast",
	ControlFlow: "controlFlow",
});

const SIGNAL_ORDER = Object.freeze(Object.values(SIGNAL));

// ═══ 2. Severity tiers ══════════════════════════════════════════════════════
// The TIER IS the ESLint severity word. The config thresholds are
// `thresholds.error` / `thresholds.warn`; the ESLint rule reports an error-tier
// finding at severity 2 and a warn-tier one at severity 1; the report badges say
// Error (red) / Warning (yellow). The tier is ONLY the severity: what the
// finding IS (its geometry) is the separate KIND word.
const TIER = Object.freeze({
	Error: "error",
	Warn: "warn",
});

// The config dictionary: what each `thresholds` key means. Unknown or old keys
// are rejected against THIS table, so a typo gets the full list of what is
// accepted instead of a guess.
const THRESHOLD_KEY_MEANINGS = Object.freeze({
	[TIER.Error]: "minimum confidence for an ERROR finding — a copy that must be fixed (severity 2)",
	[TIER.Warn]: "minimum confidence for a WARN finding — a similarity worth reviewing (severity 1)",
});

// ═══ 3. Gates that stop a duplicate ═════════════════════════════════════════
const VETO = Object.freeze({
	Small: "small",
	Ast: "ast",
	FindLookup: "findLookup",
	Template: "template",
	ReturnRole: "returnRole",
	ShortBody: "shortBody",
	NoInterface: "noInterface",
	PartAstFloor: "partAstFloor",
	// The pair matched, but with too FEW pieces to call it a verdict: one or two
	// repeating matched elements can never make a duplicate (or even a warn-tier
	// finding) — evidence needs MASS, not share.
	ThinEvidence: "thinEvidence",
});

// The gates that apply to the DUPLICATE tier only; the last three apply to the
// warn tier and are listed separately so the decision reads as two rules
// instead of one list with a comment.
const DUPLICATE_GATES = Object.freeze([
	VETO.Small,
	VETO.Ast,
	VETO.FindLookup,
	VETO.Template,
	VETO.ReturnRole,
	VETO.ShortBody,
	VETO.ThinEvidence,
]);
const SIMILAR_GATES = Object.freeze([VETO.NoInterface, VETO.PartAstFloor, VETO.ThinEvidence]);

// ═══ 4. Weights, thresholds, gate limits ════════════════════════════════════
// The four groups are weighted and averaged; the result is tiered against the
// two thresholds. A gate below is a limit that can veto a high score.
// ═══ 4b. Evidence arithmetic limits ══════════════════════════════════════════
// The coefficients the evidence maths uses. They are LIMITS, not weights, so they
// live here next to the thresholds — and, like `weights.evidence`, any of them can
// be overridden from the ESLint config: `limits: { CONTRA_MULTIPLIER: 2 }`. The
// matchers read them from the options they are handed; these are the defaults.
// ═══ 5. Trash detection ══════════════════════════════════════════════════════
// A valueless one-liner (a status compared to a literal) should be inlined, not
// extracted. The score is 0-95; these are the two cuts.
// A predicate name (is/has/can/should) over a status-like field is a bonus, not a
// gate — but both lists are vocabulary, so they live here.
const PREDICATE_NAME_RE = /^(is|has|can|should)[A-Z]/;
const STATUS_FIELDS = Object.freeze(new Set(["status", "state", "type", "kind"]));

// ═══ 5b. AST kind vocabulary ═════════════════════════════════════════════════
// Which tree kinds mean "a branch" (trash scoring, control flow) and which may
// appear in a pure predicate body (trash gate). Spelled once: a missing kind
// silently disabled a check.
const BRANCH_KINDS = Object.freeze(new Set(["if", "for", "for-of", "while", "do-while", "switch", "cond"]));
const PREDICATE_KINDS = Object.freeze(new Set(["bin", "unary", "unary-post", "member", "index", "ident", "lit"]));

// The operators a valueless one-liner may use. Anything else (instanceof, in,
// arithmetic) means the "one-liner" does real work.
// Operator labels are the OPERATOR TEXT (`===`, `||`) — the parser's opOf emits
// token.getText(), not the syntax-kind name. The old `EqualsEqualsEqualsToken`
// spellings never matched a real tree, so every status guard scored 0 on trash.
const COMPARISON_OPS = Object.freeze(new Set(["===", "!==", "==", "!="]));
const LOGICAL_OPS = Object.freeze(new Set(["||", "&&"]));
const TRASH_OPS = Object.freeze(new Set([...COMPARISON_OPS, ...LOGICAL_OPS]));

// ═══ 5c. The complete node-kind language ════════════════════════════════════
// Every kind the plain-tree builder (playgrounds/typescript.js) can emit,
// grouped by the role it plays. This is the single source of truth: a kind is
// spelled here once, and no module keeps a private list that could drift.
const EXPRESSION_KINDS = Object.freeze([
	"ident",
	"member",
	"index",
	"lit",
	"bin",
	"unary",
	"unary-post",
	"cond",
	"seq",
	"spread",
	"object",
	"prop",
	"array",
	"template",
	"call",
	"new",
	"await",
	"yield",
	"func",
]);
const JSX_KINDS = Object.freeze(["jsx", "jsx-attr", "jsx-spread", "jsx-expr"]);
const STATEMENT_KINDS = Object.freeze([
	"if",
	"for",
	"for-of",
	"while",
	"do-while",
	"switch",
	"case",
	"return",
	"throw",
	"try",
	"catch",
	"var",
	"var-decl",
	"assign",
	"block",
	"expr",
]);
const AST_KINDS = Object.freeze(new Set([...EXPRESSION_KINDS, ...JSX_KINDS, ...STATEMENT_KINDS]));

// A body has "structure" when it contains one of these — a branch, a loop, or
// an interaction with the outside world.
// Expressions count as structure too: a template one-liner or a call chain has a
// shape worth comparing, and without these kinds every expression body read as
// "no structure" and scored 0 on the group.
const STRUCTURAL_KINDS = Object.freeze(
	new Set([
		"if",
		"for",
		"for-of",
		"while",
		"do-while",
		"switch",
		"try",
		"cond",
		"return",
		"throw",
		"call",
		"new",
		"template",
		"bin",
		"member",
		"index",
		"unary",
		"unary-post",
		"prop",
		"object",
		"array",
		"var-decl",
		"assign",
	]),
);

// The ordered skeleton of a body (the control-flow signature).
// Expressions are steps too: a one-liner body (`s.trim()…`, a template) walks a
// real chain of calls/members, and two identical chains are the same run. Without
// them every expression body had an EMPTY flow and scored 0 on the group.
const FLOW_KINDS = Object.freeze(
	new Set([
		"if",
		"for",
		"for-of",
		"while",
		"do-while",
		"switch",
		"try",
		"catch",
		"cond",
		"return",
		"throw",
		"await",
		"yield",
		"call",
		"new",
		"assign",
		"var",
		"var-destr",
		"template",
		"bin",
		"member",
		"index",
		"unary",
		"unary-post",
		"prop",
		"object",
		"array",
	]),
);

// ── RARITY OF A FLOW STEP (the edge weight of the alignment) ───────────────
//
// Frequent → rare, and the step's number IS its rarity: a `call` is in every
// body and proves little, a `try`/`if` is rare and proves a lot. A declaration
// is split by its KEYWORD — `const`, `let` and `var` are different facts for
// control flow: `let` and `var` behave alike, `const` says more, and a
// destructuring pattern says more still. `new` is a step of its own.
//
// The alignment maximises the WEIGHT of the run, so a rare match outranks a
// frequent one: two rare steps beat three common ones.
const FLOW_RARITY = Object.freeze({
	call: 1,
	// Expressions: a member access / index is as common as a call; a binary
	// operator says a little more; a TEMPLATE is a distinctive construct (its
	// static text is a fingerprint), so a shared template proves more than a
	// shared call — a template one-liner twin must not be out-scored by noise.
	member: 1,
	index: 1,
	bin: 1.2,
	template: 2,
	"var:let": 1.2,
	"var:var": 1.2,
	assign: 1.4,
	"var-destr": 1.6,
	await: 1.6,
	yield: 1.6,
	cond: 1.8,
	"var:const": 2,
	new: 2,
	case: 2,
	for: 2.2,
	"for-of": 2.2,
	while: 2.2,
	"do-while": 2.2,
	switch: 2.4,
	return: 2.5,
	throw: 2.5,
	if: 3,
	try: 3,
	catch: 3,
});
const FLOW_RARITY_DEFAULT = 2;

/** The weight of one step: how much a match of this kind proves. */
const flowRarity = (kind) => FLOW_RARITY[kind] ?? FLOW_RARITY_DEFAULT;

/**
 * The word a reader sees for a step. A declaration carries its KEYWORD in the step
 * key (`var:const`), because `const`/`let`/`var` are three different facts; the
 * reader gets the keyword alone. A step inside a block keeps its path, so
 * `if/var:const` reads `if/const`.
 */
const flowWord = (kind) => kind.replace(/(^|[/>])var:(const|let|var)/g, "$1$2");

// Kinds whose label is a name the code DECLARES: a variable binding, an object
// key, a JSX attribute. The normalizer reads these before it renames anything,
// so they are the names a copy keeps.
const DECLARING_KINDS = Object.freeze(new Set(["var-decl", "prop", "type-prop", "jsx-attr"]));

// Kinds whose label is a local identifier. The tree comparison replaces it with
// `v`, so `a + b` and `x + y` have the same shape; the label survives only in
// the name sites.
//
// `member` belongs here for the same reason: `params.pattern` and `params.query`
// are the same ACCESS with a renamed property — that is a rename, and the group
// that compares NAMES is signature, not the tree. Keeping the property name in the
// shape made two identical statements 33% apart.
const RENAMED_KINDS = Object.freeze(new Set(["ident", "var-decl", "member"]));

// Kinds that commonly REWRITE into each other in a restructured copy: a template
// literal becomes string concatenation, an early `if` becomes a `cond`, a `for-of`
// becomes a `for`, an `await` becomes a `.then` call, a `var-destr` becomes two
// `var`s, a `try`/`catch` becomes `.catch`. This is VOCABULARY — which construct
// spells which — not a weight or a threshold. The matchers use it to tell a
// REWRITE surplus (one side wrote the partner kind instead) from FOREIGN vocabulary
// (a construct the other side has no equivalent for at all), so a restructured
// twin is not refuted by the constructs its writer chose differently.
//
// A group may be a PAIR or a TRIPLE+: every kind listed together is a mechanism
// rewrite of every other. MINIMAL groups, and NO group may be a subset of another
// — a subset would say nothing the larger group does not already say, and two
// overlapping copies of "the same mechanism" is how vocabularies drift apart.
//
// `call` appears in several groups (iteration, async, construction) on purpose:
// these are MECHANISM FAMILIES, not a partition — a `call` can be a rewritten
// loop, a `.then`, OR a `new`, and each is a different rewrite of a different
// construct. What no group does is claim `call` ↔ `bin`: a call site is too
// generic to prove a string-assembly construct was rewritten.
//
// The last group is the INDEXED-ITERATION family: an index-based loop walks its
// collection through `bin`/`index`/`member` (`item[i]`, `.length`, `i - 1`), the
// same iteration mechanism spelled element by element. Linking it here as DATA —
// rather than a hand-written Set in the structure matcher — is what lets a
// surplus of those expressions against a body that ITERATES read as a rewrite
// while the same surplus against a body that does not iterate stays FOREIGN.
const INTERCHANGEABLE_KINDS = Object.freeze([
	Object.freeze(["template", "bin"]),
	Object.freeze(["cond", "if", "try"]),
	Object.freeze(["for", "for-of", "while", "do-while", "call"]),
	Object.freeze(["var", "var-destr", "assign"]),
	Object.freeze(["await", "call"]),
	Object.freeze(["return", "throw"]),
	Object.freeze(["call", "new"]),
	// The accumulator RECORD (`object`/`prop`, a reduce's `{ sum, mass }` accessed
	// field by field) is the iteration's state spelled as a value — the same mechanism
	// as the index expressions, linked here as DATA.
	Object.freeze(["bin", "index", "member", "for", "for-of", "while", "do-while", "object", "prop"]),
]);

// ── THE READERS OF THE TABLE ───────────────────────────────────────────────
//
// The vocabulary owns how it is read: a matcher asks the table, it never keeps a
// private copy of "which kinds are the same".

// The table above is ASKED, never scanned: `isInterchangeable` sits in the
// innermost cell of every control-flow alignment, and a linear scan of eight
// groups there cost 12% of a whole-repo run. The same answers, one lookup each
// (`@md-code/utils/algos` builds the family map from these very groups, so the
// vocabulary above stays the only source of truth).
const MECHANISM_FAMILIES = createPairTable(INTERCHANGEABLE_KINDS);

/** True when some group lists BOTH kinds: one is a mechanism rewrite of the other. */
const isInterchangeable = (a, b) => MECHANISM_FAMILIES.same(a, b);

/** Every kind that is a mechanism rewrite of `kind` (across every group), excluding itself. */
const partnersOf = (kind) => new Set(MECHANISM_FAMILIES.partners(kind));

/** The whole mechanism family of `kind`: the kind itself and every partner it rewrites to. */
const kindsOfFamily = (kind) => new Set(MECHANISM_FAMILIES.family(kind));

/**
 * The kind a flow STEP is about, without its declaration keyword: the flow key
 * spells a declaration `var:const` / `var:let` / `var:var` (they are different
 * facts for control flow), but the interchangeability table speaks of `var`.
 */
const baseKind = (kind) => (String(kind).startsWith("var:") ? "var" : String(kind));

// What a body can DO to the outside world. `kinds` are the tree kinds that carry
// the effect, `what` is the sentence a report prints — the wording lives here,
// not in the module that detects it.
const SIDE_EFFECTS = Object.freeze([
	{ key: "calls", what: "invokes something (call / new)", kinds: ["call", "new"] },
	{ key: "assigns", what: "writes to a target", kinds: ["assign"] },
	{ key: "throw", what: "throws", kinds: ["throw"] },
	{ key: "await", what: "crosses an async boundary", kinds: ["await"] },
	{ key: "yield", what: "yields", kinds: ["yield"] },
]);

// Above this many nodes a body's shape is not a coincidence, whatever kinds it
// contains — the second reason `structure()` says "present".
// ═══ 6. Clustering and pair limits ═══════════════════════════════════════════
// How close two bodies must be before they are compared / clustered at all.
// ═══ 7. Scan defaults ════════════════════════════════════════════════════════
// ═══ 7b. Rule identity and config file names ════════════════════════════════
// The tool's name IS the rule name and the artifacts are named after it: a reader
// who sees `utils.sqlite` must be able to find the rule that wrote it.
const TOOL = "utils-uniqueness";
const PLUGIN = "md-code-utils";
const RULE_ID = `${PLUGIN}/${TOOL}`;
const INDEX_FILE = "utils.sqlite";
const CATALOG_FILE = "utils-catalog.json";

// Where the index lives: a cache folder inside the linted project.
const INDEX_DIR = `node_modules/.cache/md-code/${TOOL}`;

// Where the catalog and the page go: one folder at the project root.
const REPORTS_DIR = "reports";
// The width of every hash this tool writes into the index; the width is the
// tool's storage decision and is handed to `@md-code/utils/hash` and
// `@md-code/utils/hash/node` as an argument.
const HASH_CHARS = 16;

// The entry script this package treats as "the CLI" (a rule may block its own
// thread only there), the probe file the ignore question is asked about, and the
// `files` pattern that matches every path — the floor that turns "no config"
// into "an ignore pattern matched". All three are read by `corpus.ts`.
const ESLINT_SCRIPT = "eslint.js";
const PROBE_FILE = "probe.ts";
const ANY_PATH = "**";

// The folders ESLint itself never lints — the scope walk skips them by name,
// before any config call — and the file suffix list that keeps every file the
// walk meets (an empty suffix matches every name). Read by `corpus.ts`.
const SCOPE_SKIP_DIRS: readonly string[] = Object.freeze(["node_modules", ".git"]);
const SCOPE_FILE_SUFFIXES: readonly string[] = Object.freeze([""]);


// ═══ 7c. Index states ═══════════════════════════════════════════════════════
// The index is a cache with a lifecycle, and every reader (the rule, the wait
// loop, the report) asks the same question: is it usable yet? The answer is one
// of these words — never a hand-written string, or a typo would read as "no
// index at all" and silently rebuild on every lint.
const INDEX_STATES = Object.freeze(["building", "ready", "failed"] as const);
type IndexState = (typeof INDEX_STATES)[number];
// `cold` is an index file that was never written (or was written by an older
// version). There is no `timeout`: a build is waited for until it signals.
type EnsureState = IndexState;
const STATE_COLD = "cold";
const [STATE_BUILDING, STATE_READY, STATE_FAILED] = INDEX_STATES;
const STATE = Object.freeze({
	Building: STATE_BUILDING,
	Ready: STATE_READY,
	Failed: STATE_FAILED,
	Cold: STATE_COLD,
} as const);
const isIndexState = (value: string): value is IndexState => INDEX_STATES.includes(value as IndexState);

// ESLint's own severities: an error-tier finding is reported at 2, a warn-tier
// one at 1. The numbers are ESLint's, not ours, so they live beside the tiers.
const SEVERITY = Object.freeze({ Error: 2, Warn: 1 });

// The order of a build. `stage` is stored in the index so a waiting lint can say
// WHAT it is waiting for; a hand-written stage string would make the progress
// column unreadable as soon as one of them was renamed.
const PHASE = Object.freeze({
	Scope: "scope",
	Normalize: "normalize",
	Features: "features",
	Compare: "compare",
	Findings: "findings",
	Report: "report",
});
// Where the rule's options are read from, in priority order.
// ═══ 8. Library registry budgets ═════════════════════════════════════════════
// `proposeFromLib` parses installed .d.ts files; these keep a lint under a second.
// ═══ 9a. Findings: kinds ═════════════════════════════════════════════════════
const KIND = Object.freeze({
	Duplicate: "duplicate",
	// Legacy ALIAS only: the report's `explain()` display string still reads this
	// key, and it must never be a third kind. It is the same `duplicate` kind; the
	// list below de-duplicates the values, so no chip or count is ever doubled.
	Similar: "duplicate",
	Part: "part",
	Missing: "missing",
	Cluster: "cluster",
	Trash: "trash",
	Dropped: "dropped",
});

// The kinds in reading order — a report that lists them never invents an order.
const KIND_LIST = Object.freeze([...new Set(Object.values(KIND))]);

// ═══ 9a2. Severity of each finding KIND ═════════════════════════════════════
// A KIND says WHAT the finding is (a copy, a missing util, a trash one-liner);
// its SEVERITY says HOW LOUD it is. The owner's map:
//   part   → error (a block that IS a copy),
//   missing → warn  (a recommendation to extract a shared util, not a copy),
//   trash  → warn  (a recommendation to inline a valueless one-liner, not a copy).
const KIND_SEVERITY = Object.freeze({
	[KIND.Duplicate]: TIER.Error,
	[KIND.Part]: TIER.Error,
	[KIND.Missing]: TIER.Warn,
	[KIND.Cluster]: TIER.Error,
	[KIND.Trash]: TIER.Warn,
	[KIND.Dropped]: "off",
});

/** The ESLint severity ("error" / "warn" / "off") of a finding kind. */
const severityOf = (kind) => KIND_SEVERITY[kind] ?? TIER.Warn;

// ═══ 9b. Findings: codes (every sentence has one) ════════════════════════════
const CODE = Object.freeze({
	Duplicate: "duplicate",
	PartDuplicate: "partDuplicate",
	MissingUtil: "missingUtil",
	CrossFileCopy: "crossFileCopy",
	TrashOneLiner: "trashOneLiner",
	FilteredOut: "filteredOut",
	Confidence: "confidence",
	Headline: "headline",
	LibHint: "libHint",
	Composition: "composition",
	CompositionReverse: "compositionReverse",
	TrivialBody: "trivialBody",

	// Messages that are not about a finding: the run's own words.
	OptionValue: "optionValue",
	OptionInvalid: "optionInvalid",
	UnknownArgument: "unknownArgument",
	RootsMissing: "rootsMissing",
	NoFilesFound: "noFilesFound",
	RepoRootConflict: "repoRootConflict",
	CatalogStale: "catalogStale",
	ConfigUnreadable: "configUnreadable",
	ParseFailed: "parseFailed",
	ParsePartsFailed: "parsePartsFailed",
	NoticeDetail: "noticeDetail",
	CatalogWriteFailed: "catalogWriteFailed",
	CatalogBudget: "catalogBudget",
	IndexWriteFailed: "indexWriteFailed",
	IndexCompactionDeferred: "indexCompactionDeferred",
	LibRegistryUnavailable: "libRegistryUnavailable",
	LibRegistryBudget: "libRegistryBudget",
	Crash: "crash",
});

// The one prefix every warning carries, so a line on stderr is attributable.
const WARN_PREFIX = "[utils-uniqueness] ";

// ═══ 10. Sides of a comparison ══════════════════════════════════════════════
const SIDE = Object.freeze({
	App: "app",
	Utils: "utils",
});

// ═══ 11a. Per-row annotation state (the diff gutter) ══════════════════════════
const MARK = Object.freeze({
	Same: "same",
	Differs: "differs",
});

// ═══ 11b. Diff row types ═══════════════════════════════════════════════════
const ROW = Object.freeze({
	Equal: "equal",
	Change: "change",
	Add: "add",
	Remove: "remove",
	Fold: "fold",
});

// ═══ 12. Diff, code reading and overview limits ═════════════════════════════
// How a source line is cut into comparable words (identifiers, runs of space, and
// single punctuation marks) — the word diff highlights inside a changed line.
// NOT frozen: a global regex carries `lastIndex`, so freezing it breaks `match`.
const WORD_TOKEN_RE = /[\w$]+|\s+|[^\w$\s]/g;
// A call site inside a body: the name before an opening parenthesis.
const CALL_SITE_RE = /([A-Za-z_$][\w$]*)\s*\(/g;

// Words that are syntax, not call sites / not a differing name.
//
// Each word is written ONCE, in exactly one group below. Every larger set is a
// union of those groups, so no list re-states another list's words and no two
// lists can drift apart.
const BRANCH_CALL_WORDS = Object.freeze(["if", "else", "for", "while", "do", "switch", "return", "catch"]);
// Block openers that are always followed by something that is NOT a call:
// `case X:`, `throw new …`, `try {`, `finally {`.
const CLAUSE_WORDS = Object.freeze(["case", "throw", "try", "finally"]);
const DEFAULT_CLAUSE = Object.freeze(["default"]);
const FUNCTION_WORDS = Object.freeze(["function"]);
const BUILTIN_CALL_WORDS = Object.freeze(["super", "constructor"]);
const DECLARATION_WORDS = Object.freeze([
	...FUNCTION_WORDS,
	"const",
	"let",
	"var",
	"class",
	"extends",
	"implements",
	"interface",
	"type",
	"enum",
	"async",
]);
const MODULE_WORDS = Object.freeze(["export", "import", "from", "as"]);
const LITERAL_WORDS = Object.freeze(["true", "false", "null", "undefined"]);
// Operators that are followed by a name rather than a call — and `instanceof`,
// which is always followed by a type.
const OPERATOR_CALL_WORDS = Object.freeze(["new", "typeof", "in", "of", "delete", "void", "await", "yield"]);
const OPERATOR_WORDS = Object.freeze([...OPERATOR_CALL_WORDS, "instanceof"]);
const MODIFIER_WORDS = Object.freeze([
	"static",
	"public",
	"private",
	"protected",
	"abstract",
	"declare",
	"namespace",
	"get",
	"set",
]);
const BUILTIN_WORDS = Object.freeze(["this", ...BUILTIN_CALL_WORDS]);
const TYPE_WORDS = Object.freeze([
	"any",
	"boolean",
	"number",
	"string",
	"unknown",
	"never",
	"object",
	"symbol",
	"bigint",
	"keyof",
	"unique",
	"readonly",
]);

const BLOCK_WORDS = Object.freeze([...BRANCH_CALL_WORDS, ...CLAUSE_WORDS]);

// Every reserved word of the language, built from the groups above.
const KEYWORDS = Object.freeze(
	new Set([
		...BLOCK_WORDS,
		...DEFAULT_CLAUSE,
		...DECLARATION_WORDS,
		...MODULE_WORDS,
		...LITERAL_WORDS,
		...OPERATOR_WORDS,
		...MODIFIER_WORDS,
		...BUILTIN_WORDS,
		...TYPE_WORDS,
	]),
);

// The words a reader sees as the opener of a block, in the left-hand gutter.
const CODE_BRANCH_WORDS = Object.freeze(new Set(BLOCK_WORDS));

// The words that cannot be a call target: the block openers a call may follow,
// the operators a call may follow, `function`, and the two builtin names that are
// themselves called.
const CALL_KEYWORDS = Object.freeze(
	new Set([...BRANCH_CALL_WORDS, ...OPERATOR_CALL_WORDS, ...FUNCTION_WORDS, ...BUILTIN_CALL_WORDS]),
);

// The keyword vocabulary the annotation layer treats as syntax.
const CODE_KEYWORDS = Object.freeze(
	new Set([
		...BLOCK_WORDS,
		...DEFAULT_CLAUSE,
		...DECLARATION_WORDS,
		...MODULE_WORDS,
		...LITERAL_WORDS,
		...OPERATOR_WORDS,
	]),
);

// ═══ 13a. Outcomes the run records about a pair ══════════════════════════════
const OUTCOME = Object.freeze({
	Kept: "kept",
	Dropped: "dropped",
});

// ═══ 13b. The filters, by the name they report ═══════════════════════════════
const FILTER = Object.freeze({
	DropUsages: "drop-usages",
	DropNoStructure: "drop-no-structure",
});

// ═══ 13c. Actions a repair can carry ═════════════════════════════════════════
const ACTION = Object.freeze({
	UseCanonical: "use-canonical",
	FromLib: "from-lib",
	MoveToUtils: "move-to-utils",
	Inline: "inline",
	None: "none",
});

// ═══ 13d. Tone of a "why" line ══════════════════════════════════════════════
const TONE = Object.freeze({
	Agree: "agree",
	Disagree: "disagree",
	Veto: "veto",
	Off: "off",
});

export { SIGNAL, SIGNAL_ORDER, TIER, THRESHOLD_KEY_MEANINGS, VETO, DUPLICATE_GATES, SIMILAR_GATES, PREDICATE_NAME_RE, STATUS_FIELDS, BRANCH_KINDS, PREDICATE_KINDS, COMPARISON_OPS, LOGICAL_OPS, TRASH_OPS, EXPRESSION_KINDS, JSX_KINDS, STATEMENT_KINDS, AST_KINDS, STRUCTURAL_KINDS, FLOW_KINDS, FLOW_RARITY, flowRarity, flowWord, DECLARING_KINDS, RENAMED_KINDS, INTERCHANGEABLE_KINDS, isInterchangeable, partnersOf, kindsOfFamily, baseKind, SIDE_EFFECTS, TOOL, PLUGIN, RULE_ID, INDEX_FILE, CATALOG_FILE, INDEX_DIR, REPORTS_DIR, HASH_CHARS, ESLINT_SCRIPT, PROBE_FILE, ANY_PATH, INDEX_STATES, STATE_COLD, STATE, isIndexState, type EnsureState, type IndexState, SEVERITY, PHASE, KIND, KIND_LIST, KIND_SEVERITY, severityOf, CODE, WARN_PREFIX, SIDE, MARK, ROW, OUTCOME, FILTER, ACTION, TONE, WORD_TOKEN_RE, CALL_SITE_RE, CALL_KEYWORDS, CODE_KEYWORDS, CODE_BRANCH_WORDS, SCOPE_FILE_SUFFIXES, SCOPE_SKIP_DIRS };
