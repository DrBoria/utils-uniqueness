"use strict";

import { SIGNAL, KIND, KIND_LIST, TIER, severityOf } from "@md-code/utils-uniqueness/constants";

// The words the report uses for the four comparison groups. A signal is named
// once here and read back by the terminal report, the HTML page and the log, so
// "structure 1.00" in a message and the orange bar in the picture are the same
// thing. The colour is the ONE colour of that signal everywhere: legend, bar,
// highlighted row, evidence chip.

const SIGNALS = [
	{
		key: SIGNAL.Signature,
		label: "Signature",
		short: "sig",
		color: "#6ea8fe",
		what: "name, parameters and return type",
	},
	{
		key: SIGNAL.Structure,
		label: "Structure",
		short: "struct",
		color: "#f0a35e",
		what: "the set of constructs the body is built from",
	},
	{
		key: SIGNAL.Ast,
		label: "AST",
		short: "ast",
		color: "#b48ef0",
		what: "the exact expression tree of the body",
	},
	{
		key: SIGNAL.ControlFlow,
		label: "Control flow",
		short: "flow",
		color: "#56c8a8",
		what: "the order of branches, loops and returns",
	},
];

const SIGNAL_KEYS = SIGNALS.map((s) => s.key);

const signalOf = (key) => SIGNALS.find((s) => s.key === key) ?? SIGNALS[0];

const signalColor = (key) => signalOf(key).color;

// What each KIND of finding IS. KIND and SEVERITY are two axes: the KIND chip
// names what the finding is, and a small SEVERITY badge (next to it) says how
// loud. `duplicate` is the geometry of every pair verdict, so it carries no KIND
// chip — the severity badge already says what matters, and the tier is
// `error` / `warn`.
const KINDS = {
	[KIND.Part]: { label: "Partial duplicate", color: "#b48ef0", action: "reuse the canonical" },
	[KIND.Missing]: { label: "Missing util", color: "#56c8a8", action: "extract one shared util" },
	[KIND.Cluster]: { label: "Cross-file cluster", color: "#e879a0", action: "extract to utils" },
	[KIND.Trash]: { label: "Trash one-liner", color: "#9aa7ff", action: "inline at the call site" },
	[KIND.Dropped]: { label: "Filtered out", color: "#6b7788", action: "none — a filter explained it away" },
	unreadable: { label: "Not read", color: "#6b7788", action: "nothing — the file was skipped" },
};

// The finding kinds that still get a KIND chip, in the domain's order. Used by
// the kind filter and any place that enumerates chips; `duplicate` is
// intentionally absent (the severity badge already names its tier).
const KIND_CHIPS = Object.freeze(KIND_LIST.filter((k) => k !== KIND.Duplicate));

// SEVERITY is the separate axis (how loud). It is a small badge next to the KIND
// word, never a replacement for it. Only the ESLint console prints the raw
// severity word; the page uses these short badges.
const SEVERITY_BADGE = Object.freeze({
	error: { label: "Error", color: "#ff6b6b" },
	warn: { label: "Warn", color: "#fbbf24" },
	off: { label: "", color: "#6b7788" },
});

const severityBadge = (severity) => SEVERITY_BADGE[severity] ?? SEVERITY_BADGE.off;

const kindOf = (key) => KINDS[key] ?? { label: "", color: "", action: "" };

// The colour a kind chip is painted with. A chip-less kind (`duplicate`) falls
// back to its severity colour so the kind filter still reads as Error/Warn.
const chipColorOf = (key) => kindOf(key).color || severityBadge(severityOf(key)).color;

// The chip kinds as a COUNTABLE list for the summary tiles. `duplicate` is
// counted by the Errors / Warnings stats at the top instead, so it is not a
// tile here.
const KIND_TILES = Object.freeze([
	{ key: KIND.Part, label: "Partial duplicates" },
	{ key: KIND.Missing, label: "Missing utils" },
	{ key: KIND.Cluster, label: "Cross-file copies" },
	{ key: KIND.Trash, label: "Trash one-liners" },
	{ key: KIND.Dropped, label: "Filtered out" },
]);

const TIER_LABEL = {
	[TIER.Error]: "Error (score ≥ error threshold)",
	[TIER.Warn]: "Warning (below error threshold)",
	none: "Below every threshold",
};

// The words the verdict panel prints for the scoring model: a category and a
// rule id in the engine, a human caption on the page.
const CATEGORY_LABEL: Readonly<Record<string, string>> = Object.freeze({
	signature: "Signature",
	structure: "Structure",
	ast: "AST",
	controlFlow: "Control flow",
});

/** `structure.ifStatement` → `If statement`: the last id segment, worded. */
const ruleLabel = (id: string): string => {
	const last = id.slice(id.lastIndexOf(".") + 1);
	const words = last.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();

	return words.length === 0 ? id : words.charAt(0).toUpperCase() + words.slice(1);
};

export {
	SIGNALS,
	SIGNAL_KEYS,
	signalOf,
	signalColor,
	KINDS,
	kindOf,
	chipColorOf,
	KIND_CHIPS,
	SEVERITY_BADGE,
	severityBadge,
	KIND_TILES,
	TIER_LABEL,
	CATEGORY_LABEL,
	ruleLabel,
};
