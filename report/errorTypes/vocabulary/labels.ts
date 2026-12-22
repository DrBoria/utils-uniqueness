"use strict";

// The words the report uses for the four comparison groups. A signal is named
// once here and read back by the HTML page, so "structure 1.00" in the picture
// and the orange bar in the legend are the same thing. The colour is the ONE
// colour of that signal everywhere.
//
// The signal keys are the new engine's UU categories (config/schema.ts); the
// labels, colours and descriptions are the restored report vocabulary.

const SIGNALS = [
	{
		key: "signature",
		label: "Signature",
		short: "sig",
		color: "#6ea8fe",
		what: "name, parameters and return type",
		middle: "signature match",
	},
	{
		key: "structure",
		label: "Structure",
		short: "struct",
		color: "#f0a35e",
		what: "the set of constructs the body is built from",
		middle: "structure match",
	},
	{
		key: "ast",
		label: "AST",
		short: "ast",
		color: "#b48ef0",
		what: "the exact expression tree of the body",
		middle: "ast match",
	},
	{
		key: "control-flow",
		label: "Control flow",
		short: "flow",
		color: "#56c8a8",
		what: "the order of branches, loops and returns",
		middle: "flow steps",
	},
];

const SIGNAL_KEYS = SIGNALS.map((s) => s.key);

const signalOf = (key: string) => SIGNALS.find((s) => s.key === key) ?? SIGNALS[0];

const signalColor = (key: string) => signalOf(key).color;

/** What each KIND of finding IS (the engine's decision kinds). */
const KIND = Object.freeze({
	Duplicate: "duplicate",
	DuplicatedPart: "duplicatedPart",
	GroupOfDuplicates: "groupOfDuplicates",
	Part: "duplicatedPart",
	Missing: "missing",
	Cluster: "cluster",
	Trash: "trash",
	Dropped: "dropped",
});

const KIND_LIST = Object.freeze([
	KIND.Duplicate,
	KIND.GroupOfDuplicates,
	KIND.DuplicatedPart,
]);

/** The one severity a finding has. */
const TIER = Object.freeze({ Error: "error" });

/** The severity of a finding kind (the page's display vocabulary only). */
const severityOf = (key: string): string =>
	key === KIND.Duplicate || key === KIND.DuplicatedPart || key === KIND.GroupOfDuplicates ? TIER.Error : "off";

const KINDS: Readonly<Record<string, { label: string; color: string; action: string }>> = {
	[KIND.Part]: { label: "Partial duplicate", color: "#b48ef0", action: "reuse the canonical" },
	[KIND.GroupOfDuplicates]: { label: "Group of duplicates", color: "#e879a0", action: "extract to utils" },
	[KIND.Duplicate]: { label: "Duplicate", color: "#6ea8fe", action: "reuse the canonical" },
	[KIND.Missing]: { label: "Missing util", color: "#56c8a8", action: "extract one shared util" },
	[KIND.Cluster]: { label: "Cross-file cluster", color: "#e879a0", action: "extract to utils" },
	[KIND.Trash]: { label: "Trash one-liner", color: "#9aa7ff", action: "inline at the call site" },
	[KIND.Dropped]: { label: "Filtered out", color: "#6b7788", action: "none — a filter explained it away" },
	unreadable: { label: "Not read", color: "#6b7788", action: "nothing — the file was skipped" },
};

const KIND_CHIPS = Object.freeze(KIND_LIST.filter((k) => k !== KIND.Duplicate));

// SEVERITY is the separate axis: a finding carries the one severity `error`
// (`DecisionSeverity`), and `off` is "no severity" for a kind that is not a
// finding. It is a small badge next to the KIND word, never a replacement.
const SEVERITY_BADGE: Readonly<Record<string, { label: string; color: string }>> = Object.freeze({
	error: { label: "Error", color: "#ff6b6b" },
	off: { label: "", color: "#6b7788" },
});

const severityBadge = (severity: string) => SEVERITY_BADGE[severity] ?? SEVERITY_BADGE.off;

const kindOf = (key: string) => KINDS[key] ?? { label: "", color: "", action: "" };

const chipColorOf = (key: string) => kindOf(key).color || severityBadge(severityOf(key)).color;

const KIND_TILES = Object.freeze([
	{ key: KIND.Part, label: "Partial duplicates" },
	{ key: KIND.GroupOfDuplicates, label: "Groups of duplicates" },
	{ key: KIND.Missing, label: "Missing utils" },
	{ key: KIND.Trash, label: "Trash one-liners" },
	{ key: KIND.Dropped, label: "Filtered out" },
]);

const TIER_LABEL: Readonly<Record<string, string>> = {
	[TIER.Error]: "Error (score ≥ error threshold)",
	none: "Below every threshold",
};

const CATEGORY_LABEL: Readonly<Record<string, string>> = Object.freeze({
	signature: "Signature",
	structure: "Structure",
	ast: "AST",
	"control-flow": "Control flow",
});

/** The matcher rules of the new engine, with their reader-facing labels. */
const RULE_LABEL: Readonly<Record<string, string>> = Object.freeze({
	declaredName: "Declared name",
	paramType: "Parameter type",
	returnType: "Return type",
	callTargetName: "Call target",
	operator: "Operator",
	literalValue: "Literal value",
	identifierShape: "Identifier shape",
	stepKind: "Step kind",
	varKeyword: "Var keyword",
	VAR: "Var declaration",
	CALL: "Call",
	RETURN: "Return",
	"BRANCH{if}": "Branch (if)",
	"BRANCH{switch}": "Branch (switch)",
	"LOOP{while}": "Loop (while)",
	"LOOP{for}": "Loop (for)",
	"LOOP{do-while}": "Loop (do-while)",
	"LOOP{for-of}": "Loop (for-of)",
});

/** The rules each comparison category holds, in reading order. */
const CATEGORY_RULES: Readonly<Record<string, readonly string[]>> = Object.freeze({
	signature: ["declaredName", "paramType", "returnType"],
	structure: ["VAR", "CALL", "RETURN", "BRANCH{if}", "BRANCH{switch}", "LOOP{while}", "LOOP{for}", "LOOP{do-while}", "LOOP{for-of}"],
	ast: ["callTargetName", "operator", "literalValue", "identifierShape"],
	"control-flow": ["stepKind", "varKeyword"],
});

/** One rule name segment, worded for a reader. */
const ruleWords = (id: string): string => {
	const known = RULE_LABEL[id];
	if (known !== undefined) return known;
	const words = id
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/[_-]+/g, " ")
		.trim()
		.toLowerCase();

	return words.length === 0 ? id : words.charAt(0).toUpperCase() + words.slice(1);
};

/** A rule id → the caption the verdict panel prints for it. */
const ruleLabel = (id: string): string => {
	const known = RULE_LABEL[id];
	if (known !== undefined) return known;
	if (id.includes("~")) {
		const [left = "", right = ""] = id.split("~");

		return `${ruleWords(left)} ↔ ${ruleWords(right)}`;
	}
	const last = id.slice(id.lastIndexOf(".") + 1);

	return ruleWords(last);
};

export {
	SIGNALS,
	SIGNAL_KEYS,
	signalOf,
	signalColor,
	KIND,
	KIND_LIST,
	TIER,
	severityOf,
	KINDS,
	kindOf,
	chipColorOf,
	KIND_CHIPS,
	SEVERITY_BADGE,
	severityBadge,
	KIND_TILES,
	TIER_LABEL,
	CATEGORY_LABEL,
	RULE_LABEL,
	CATEGORY_RULES,
	ruleLabel,
};
