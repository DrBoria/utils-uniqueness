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

// ═══ 0. The normalizer's identity ═══════════════════════════════════════════
// §1.3 field 2 and §5.4: `normalizer_id` and `normalizer_version` key a form in
// `normalized_forms`. The id is the product's normalizer slot; the version bumps
// when the normalizer's OUTPUT changes shape, not when its internals change.
// Version 2 removed the form keys `bigrams`, `nameGrams`, `chains`, `path`.
// Version 3 adds §3.2 channel B: the sub-block rows of a long function, its own form unchanged.
// Version 5: a type resolved through a module is written as `import`, never as the
// machine path the checker resolves it to — the path leaves the form.
const NORMALIZER_ID = 1;
const NORMALIZER_VERSION = 5;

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

// ═══ 2b. The evidence vocabulary ════════════════════════════════════════════
// A verdict is produced ONLY by the generic scoring engine: four categories,
// each holding rules, every rule naming one comparison. The ids live here (the
// engine itself carries no domain vocabulary); the numbers live in
// `config/defaults.ts`.

const CATEGORY = Object.freeze({
	Signature: "signature",
	Structure: "structure",
	Ast: "ast",
	ControlFlow: "controlFlow",
});

/** What one comparison ended as, in the engine's own words. */
const EVIDENCE_STATE = Object.freeze({
	Match: "match",
	Mismatch: "mismatch",
	Partial: "partial",
	Unavailable: "unavailable",
	NotApplicable: "notApplicable",
});

const RULE = Object.freeze({
	// signature: the interface of the function
	ParamType: "signature.paramType",
	ReturnType: "signature.returnType",
	ReturnValue: "signature.returnValue",
	DeclaredName: "signature.declaredName",
	NameWord: "signature.nameWord",
	// structure: how many constructs of each kind the body holds
	IfStatement: "structure.ifStatement",
	SwitchStatement: "structure.switchStatement",
	ForStatement: "structure.forStatement",
	ForOfStatement: "structure.forOfStatement",
	WhileStatement: "structure.whileStatement",
	DoWhileStatement: "structure.doWhileStatement",
	FunctionCall: "structure.functionCall",
	NewExpression: "structure.newExpression",
	VariableDeclaration: "structure.variableDeclaration",
	TryStatement: "structure.tryStatement",
	ThrowStatement: "structure.throwStatement",
	ReturnStatement: "structure.returnStatement",
	ConditionalExpression: "structure.conditionalExpression",
	TemplateLiteral: "structure.templateLiteral",
	BinaryExpression: "structure.binaryExpression",
	MemberAccess: "structure.memberAccess",
	ElementAccess: "structure.elementAccess",
	PropertyAssignment: "structure.propertyAssignment",
	ObjectLiteral: "structure.objectLiteral",
	ArrayLiteral: "structure.arrayLiteral",
	Assignment: "structure.assignment",
	// ast: the named leaves inside the body
	CallTargetName: "ast.callTargetName",
	LiteralValue: "ast.literalValue",
	Operator: "ast.operator",
	ObjectKey: "ast.objectKey",
	MemberProperty: "ast.memberProperty",
	JsxTagName: "ast.jsxTagName",
	JsxAttributeName: "ast.jsxAttributeName",
	TemplateStaticText: "ast.templateStaticText",
	IdentifierShape: "ast.identifierShape",
	// controlFlow: the ordered steps of the body
	StepKind: "controlFlow.stepKind",
	VarKeyword: "controlFlow.varKeyword",
});

/** The rules of each category, in the order the report reads them. */
const CATEGORY_RULES = Object.freeze({
	[CATEGORY.Signature]: Object.freeze([
		RULE.ParamType,
		RULE.ReturnType,
		RULE.ReturnValue,
		RULE.DeclaredName,
		RULE.NameWord,
	]),
	[CATEGORY.Structure]: Object.freeze([
		RULE.IfStatement,
		RULE.SwitchStatement,
		RULE.ForStatement,
		RULE.ForOfStatement,
		RULE.WhileStatement,
		RULE.DoWhileStatement,
		RULE.FunctionCall,
		RULE.NewExpression,
		RULE.VariableDeclaration,
		RULE.TryStatement,
		RULE.ThrowStatement,
		RULE.ReturnStatement,
		RULE.ConditionalExpression,
		RULE.TemplateLiteral,
		RULE.BinaryExpression,
		RULE.MemberAccess,
		RULE.ElementAccess,
		RULE.PropertyAssignment,
		RULE.ObjectLiteral,
		RULE.ArrayLiteral,
		RULE.Assignment,
	]),
	[CATEGORY.Ast]: Object.freeze([
		RULE.CallTargetName,
		RULE.LiteralValue,
		RULE.Operator,
		RULE.ObjectKey,
		RULE.MemberProperty,
		RULE.JsxTagName,
		RULE.JsxAttributeName,
		RULE.TemplateStaticText,
		RULE.IdentifierShape,
	]),
	[CATEGORY.ControlFlow]: Object.freeze([RULE.StepKind, RULE.VarKeyword]),
});

/** The engine's vocabulary: which categories exist and which rules each holds. */
const VOCABULARY = Object.freeze({
	categories: Object.freeze(Object.values(CATEGORY)),
	rules: CATEGORY_RULES,
});

/** The tree kind of a construct → the structure rule that counts it. */
const STRUCTURE_RULE_OF = Object.freeze({
	if: RULE.IfStatement,
	switch: RULE.SwitchStatement,
	for: RULE.ForStatement,
	"for-of": RULE.ForOfStatement,
	while: RULE.WhileStatement,
	"do-while": RULE.DoWhileStatement,
	call: RULE.FunctionCall,
	new: RULE.NewExpression,
	var: RULE.VariableDeclaration,
	"var-destr": RULE.VariableDeclaration,
	try: RULE.TryStatement,
	throw: RULE.ThrowStatement,
	return: RULE.ReturnStatement,
	cond: RULE.ConditionalExpression,
	template: RULE.TemplateLiteral,
	bin: RULE.BinaryExpression,
	member: RULE.MemberAccess,
	index: RULE.ElementAccess,
	prop: RULE.PropertyAssignment,
	object: RULE.ObjectLiteral,
	array: RULE.ArrayLiteral,
	assign: RULE.Assignment,
});

/** The leaf kind of the body → the ast rule that names it. */
const AST_RULE_OF = Object.freeze({
	call: RULE.CallTargetName,
	new: RULE.CallTargetName,
	bin: RULE.Operator,
	unary: RULE.Operator,
	"unary-post": RULE.Operator,
	prop: RULE.ObjectKey,
	member: RULE.MemberProperty,
	jsx: RULE.JsxTagName,
	"jsx-attr": RULE.JsxAttributeName,
	ident: RULE.IdentifierShape,
});

// ═══ 4. Weights, thresholds, gate limits ════════════════════════════════════
// The four groups are weighted and averaged; the result is tiered against the
// two thresholds. A gate below is a limit that can veto a high score.
// ═══ 4b. Evidence arithmetic limits ══════════════════════════════════════════
// The coefficients the evidence maths uses. They are LIMITS, not weights, so they
// live here next to the thresholds — and, like `weights.evidence`, any of them can
// be overridden from the ESLint config: `limits: { CONTRA_MULTIPLIER: 2 }`. The
// matchers read them from the options they are handed; these are the defaults.
// ═══ 5. Trash detection ══════════════════════════════════════════════════════
// RETIRED. A valueless one-liner is no longer a finding of this tool: the verdict
// is produced by the scoring engine only, and "inline this" is not a comparison.

// ═══ 5b. AST kind vocabulary ═════════════════════════════════════════════════
// Which tree kinds mean "a branch" (the control-flow reading of a body).
const BRANCH_KINDS = Object.freeze(new Set(["if", "for", "for-of", "while", "do-while", "switch", "cond"]));

/** The short kind names the plain-tree builder emits. */
const TREE_KIND = Object.freeze({
	Call: "call",
	New: "new",
	Ident: "ident",
	Member: "member",
	Index: "index",
	Jsx: "jsx",
	JsxAttr: "jsx-attr",
	JsxSpread: "jsx-spread",
	JsxExpr: "jsx-expr",
	Lit: "lit",
	Bin: "bin",
	Unary: "unary",
	UnaryPost: "unary-post",
	Cond: "cond",
	Seq: "seq",
	Spread: "spread",
	Object: "object",
	Prop: "prop",
	Array: "array",
	Template: "template",
	Func: "func",
	If: "if",
	For: "for",
	ForOf: "for-of",
	While: "while",
	DoWhile: "do-while",
	Switch: "switch",
	Case: "case",
	Return: "return",
	Throw: "throw",
	Try: "try",
	Catch: "catch",
	Var: "var",
	VarDecl: "var-decl",
	Assign: "assign",
	Block: "block",
	Await: "await",
	Yield: "yield",
	Expr: "expr",
});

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
// is split by its KEYWORD — `const`, `let` and `var` are different values for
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
 * key (`var:const`), because `const`/`let`/`var` are three different values; the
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
// `member` is NOT here: a property name (`params.pattern` vs `params.query`) is
// logic, not a rename — the ast group compares it by name.
const RENAMED_KINDS = Object.freeze(new Set(["ident", "var-decl", "assign"]));

// Kinds that REWRITE into each other in a restructured copy: an early `if` becomes
// a `cond`, a `for-of` becomes a `for`, a `new` becomes a `call`, a `throw` becomes
// a `return`. This is VOCABULARY (which construct spells which), not a weight: the
// control-flow group asks it for the steps it may pair, and the tree alignment for
// the blocks it may pair. `var` keywords are compared by their own rule.
const REWRITE_PAIRS = Object.freeze([
	Object.freeze(["if", "cond"]),
	Object.freeze(["for", "for-of"]),
	Object.freeze(["call", "new"]),
	Object.freeze(["return", "throw"]),
]);

// The table above is ASKED, never scanned (one lookup per pair, in the innermost
// cell of every alignment).
const REWRITE_TABLE = createPairTable(REWRITE_PAIRS);

/** True when the two kinds are a mechanism rewrite of one another. */
const isInterchangeable = (a, b) => REWRITE_TABLE.same(a, b);

/**
 * The kind a flow STEP is about, without its declaration keyword: the flow key
 * spells a declaration `var:const` / `var:let` / `var:var` (their keywords are a
 * fact of their own), but the rewrite table speaks of `var`.
 */
const baseKind = (kind) => (String(kind).startsWith("var:") ? "var" : String(kind));

// Above this many nodes a body's shape is not a coincidence, whatever kinds it
// contains — the second reason `structure()` says "present".
// ═══ 6. Clustering and pair limits ═══════════════════════════════════════════
// How close two bodies must be before they are compared / clustered at all.
// ═══ 7. Scan defaults ════════════════════════════════════════════════════════
// ═══ 7b. Rule identity and config file names ════════════════════════════════
// The tool's name IS the rule name and the written outputs are named after it:
// a reader who sees the index must be able to find the rule that wrote it. Where
// the shared index lives is the controller's business, never a literal here.
const TOOL = "utils-uniqueness";
const PLUGIN = "md-code-utils";
const RULE_ID = `${PLUGIN}/${TOOL}`;

// The report bundle: its FILE NAME is an option (`bundleFile`); the folders
// around it are this package's own layout, so they are spelled here once and
// joined in `report/user-report/build/bundle.ts`.
const BUNDLE_LAYOUT = Object.freeze({
	dist: "dist",
	report: "report",
	userReport: "user-report",
	build: "build",
	source: "src",
});

/** The script that compiles that bundle: the sentence a missing bundle prints names it. */
const BUNDLE_BUILD_SCRIPT = "scripts/build-report-bundle.mjs";

/** The shape of what the index stores. Bump it whenever a stored record gains or loses a field. */
const RECORD_VERSION = 4;

/** Which `:`-separated field of a stored fingerprint names the record version:
 *  `fingerprintOf` writes `<version>:<record>:<digest>`, so an index can be asked
 *  whether its entries were written under the record shape this build parses. */
const RECORD_VERSION_FIELD = 1;

/** The record version a stored fingerprint names, or null when it names none (an
 *  index written before the fingerprint carried one). Anything but the current
 *  `RECORD_VERSION` means every stored fact came from another record shape. */
const recordVersionOf = (fingerprint: string | null): string | null => {
	const field = fingerprint === null ? undefined : fingerprint.split(":")[RECORD_VERSION_FIELD];

	return typeof field === "string" && field.length > 0 ? field : null;
};

// The width of every hash this tool writes into the index; the width is the
// tool's storage decision and is handed to `@md-code/utils/hash` and
// `@md-code/utils/hash/node` as an argument.
const HASH_CHARS = 16;

// The suffixes of this package's OWN build output: the code hash that guards the
// index reads only these out of `dist/`.
const DIST_EXTENSIONS: readonly string[] = Object.freeze([".js", ".json"]);

// The entry script this package treats as "the CLI" (a rule may block its own
// thread only there). Read by `index/workflow.ts` and `rule.ts`.
const ESLINT_SCRIPT = "eslint.js";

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
// A KIND is the geometry of a finding. There are exactly three:
//   duplicate          — two whole functions are the same function;
//   duplicatedPart     — a block inside a body repeats a canonical body;
//   groupOfDuplicates  — one duplicate match shared by three or more owners (a
//                        grouping of `duplicate` findings, not a fourth message).
const KIND = Object.freeze({
	Duplicate: "duplicate",
	// Legacy alias: it IS the same `duplicate` kind. The report layer still reads
	// the name, and `KIND_LIST` de-duplicates the values, so no count doubles.
	Similar: "duplicate",
	DuplicatedPart: "duplicatedPart",
	// Legacy alias of `duplicatedPart`, read by the report layer.
	Part: "duplicatedPart",
	GroupOfDuplicates: "groupOfDuplicates",
	// Display-only words of the report layer (a recommendations panel): no code in
	// the verdict pipeline produces them any more.
	Missing: "missing",
	Cluster: "cluster",
	Trash: "trash",
	Dropped: "dropped",
});

// The kinds in reading order — a report that lists them never invents an order.
const KIND_LIST = Object.freeze([...new Set(Object.values(KIND))]);

// The words that tell a part finding from a whole-function one in a stored
// sentence: the store keeps no kind column, so the sentence carries it.
const PART_MARKER = "repeats a block of";

// ═══ 8b. Shared usage ═══════════════════════════════════════════════════════
// A call target or a JSX tag whose declaration BOTH bodies only USE is not a copy
// of anything. When a verdict was compared without such declarations, the one
// sentence and the page say so with the SAME words.
const EXCLUDED_USAGE = Object.freeze({
	/** The tail a verdict sentence carries after its category scores. */
	Sentence: " — compared without shared usage: ",
	/** The page line, before the declaration names. */
	Page: "Compared without shared usage: ",
});

// ═══ 8c. Well-known global owners ════════════════════════════════════════════
// The globals whose static method is recognised BY SYNTAX: `Object.keys(…)` names
// `Object.prototype`'s neighbour without a type checker. Only the receiver word
// of the identity depends on this list — an unknown receiver still classifies,
// it just does so by the member name alone (see `entities/tree/usage.ts`).
const GLOBAL_OWNERS = Object.freeze(
	new Set([
		"AggregateError",
		"Array",
		"ArrayBuffer",
		"Atomics",
		"BigInt",
		"BigInt64Array",
		"BigUint64Array",
		"Boolean",
		"DataView",
		"Date",
		"Error",
		"EvalError",
		"Float32Array",
		"Float64Array",
		"Int8Array",
		"Int16Array",
		"Int32Array",
		"Intl",
		"JSON",
		"Map",
		"Math",
		"Number",
		"Object",
		"Promise",
		"Proxy",
		"RangeError",
		"ReferenceError",
		"Reflect",
		"RegExp",
		"Set",
		"SharedArrayBuffer",
		"String",
		"Symbol",
		"SyntaxError",
		"TypeError",
		"Uint8Array",
		"Uint8ClampedArray",
		"Uint16Array",
		"Uint32Array",
		"URIError",
		"WeakMap",
		"WeakRef",
		"WeakSet",
		"globalThis",
	]),
);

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
	SharedUsage: "sharedUsage",
	TrivialBody: "trivialBody",
	AnonymousBody: "anonymousBody",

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

const BLOCK_WORDS = Object.freeze([...BRANCH_CALL_WORDS, ...CLAUSE_WORDS]);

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
	DropAnonymous: "drop-anonymous",
	DropSharedUsages: "drop-shared-usages",
	DropUsages: "drop-usages",
	DropNoStructure: "drop-no-structure",
});

// The suffix the parser puts on a callback body that has no name of its own
// (`useMode#anon@12`). Such a body is not a util: nothing can call it.
const ANONYMOUS_MARKER = "#anon@";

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

export { NORMALIZER_ID, NORMALIZER_VERSION, SIGNAL, SIGNAL_ORDER, TIER, CATEGORY, EVIDENCE_STATE, RULE, CATEGORY_RULES, VOCABULARY, STRUCTURE_RULE_OF, AST_RULE_OF, TREE_KIND, PART_MARKER, EXCLUDED_USAGE, ANONYMOUS_MARKER, BRANCH_KINDS, EXPRESSION_KINDS, JSX_KINDS, STATEMENT_KINDS, AST_KINDS, STRUCTURAL_KINDS, FLOW_KINDS, FLOW_RARITY, flowRarity, flowWord, DECLARING_KINDS, RENAMED_KINDS, REWRITE_PAIRS, isInterchangeable, baseKind, TOOL, PLUGIN, BUNDLE_LAYOUT, BUNDLE_BUILD_SCRIPT, RULE_ID, RECORD_VERSION, RECORD_VERSION_FIELD, recordVersionOf, HASH_CHARS, DIST_EXTENSIONS, ESLINT_SCRIPT, INDEX_STATES, STATE_COLD, STATE, isIndexState, type EnsureState, type IndexState, SEVERITY, PHASE, KIND, KIND_LIST, KIND_SEVERITY, severityOf, CODE, WARN_PREFIX, SIDE, MARK, ROW, OUTCOME, FILTER, ACTION, TONE, WORD_TOKEN_RE, CALL_SITE_RE, CALL_KEYWORDS, CODE_KEYWORDS, CODE_BRANCH_WORDS, GLOBAL_OWNERS };
