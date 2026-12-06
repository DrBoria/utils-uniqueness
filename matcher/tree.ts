"use strict";

// ── GROUP 3 · AST — the NAMED LEAVES inside the body ────────────────────────
//
// Not the shape (structure) and not the order (control flow): the names and the
// values written inside the body. A call target, a literal, an operator, an
// object key, a property name, a JSX tag, a JSX attribute, the static text of a
// template — and, at a very low weight, the bare fact that an identifier sits
// there at all (a local rename keeps it).
//
// Items are put against each other by the alignment the block matcher already
// performs: same form first, then exact subtrees. A leaf whose node found no
// counterpart is a `mismatch` — it WAS compared, there is simply nothing on the
// other side. A literal-only difference is a plain mismatch too: the constant IS
// the logic, it is not a parameterization.

import { matchBlocks } from "@md-code/utils-uniqueness/matcher/blocks";
import { CATEGORY, RULE, EVIDENCE_STATE, STATEMENT_KINDS, STRUCTURE_RULE_OF } from "@md-code/utils-uniqueness/constants";
import { scoreCategory } from "@md-code/utils/evidence/scoring";
import type { Observation } from "@md-code/utils/evidence/scoring";
import { usageKey, usageLabel, type UsageIdentity } from "@md-code/utils-uniqueness/entities/tree/usage";

import { RUBRIC } from "@md-code/utils-uniqueness/config/defaults";

interface TreeNode {
	kind: string;
	label?: string;
	start?: number;
	column?: number;
	children?: TreeNode[];
	/** WHICH declaration a call / JSX tag stands for, when the parser resolved it. */
	usage?: UsageIdentity | null;
}

/** One named leaf: which rule names it, where it is, and the construct around it. */
interface Leaf {
	rule: string;
	label: string;
	at: number;
	key: string;
	node: TreeNode;
}

// A construct a leaf can sit INSIDE: a statement or an expression piece. The
// correlation group of a leaf is that construct's kind and line, so a run of
// leaves taken from one statement is one habit.
const CONTAINER_KINDS = new Set([...STATEMENT_KINDS, ...Object.keys(STRUCTURE_RULE_OF), "func", "block", "seq"]);

/** The template a `lit` sits in is a different rule from a plain literal. */
const ruleOfLeaf = (node: TreeNode, parentKind: string): string | null => {
	if (node.kind === "lit") return parentKind === "template" ? RULE.TemplateStaticText : RULE.LiteralValue;

	return LEAF_RULE_OF[node.kind] ?? null;
};

const LEAF_RULE_OF: Readonly<Record<string, string>> = Object.freeze({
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

/** Every named leaf of a tree, in source order, each with its enclosing construct. */
const leavesOf = (tree: TreeNode | null | undefined, container = "", parentKind = "", out: Leaf[] = []): Leaf[] => {
	if (!tree) return out;
	const key = CONTAINER_KINDS.has(tree.kind) ? `${tree.kind}:${tree.start ?? 0}` : container;
	const rule = ruleOfLeaf(tree, parentKind);
	if (rule !== null) {
		out.push({ rule, label: String(tree.label ?? ""), at: typeof tree.column === "number" ? tree.column : 0, key, node: tree });
	}
	for (const child of tree.children ?? []) leavesOf(child, key, tree.kind, out);

	return out;
};

/** The rule a node is classified by, read from the node alone (used for the partner side). */
const ruleOfNode = (node: TreeNode, parentKind: string): string | null => ruleOfLeaf(node, parentKind);

/** A walk that answers `rule` for every node, remembering the parent kind. */
const rulesByNode = (tree: TreeNode | null | undefined, parentKind = "", into = new Map<TreeNode, string>()): Map<TreeNode, string> => {
	if (!tree) return into;
	const rule = ruleOfNode(tree, parentKind);
	if (rule !== null) into.set(tree, rule);
	for (const child of tree.children ?? []) rulesByNode(child, tree.kind, into);

	return into;
};

/** The rules whose leaf names a DECLARATION the body only uses. */
const USAGE_RULES: ReadonlySet<string> = new Set([RULE.CallTargetName, RULE.JsxTagName]);

const keyOf = (leaf: Leaf | undefined): string | null => (leaf ? usageKey(leaf.node.usage) : null);

/** One alignment of a pair: what was compared, and what was left out as shared usage. */
interface AstAlignment {
	observations: Observation[];
	/** Readable names of the shared usages whose observations became `notApplicable`. */
	excluded: string[];
}

/**
 * Every ast observation of one pair, plus the shared usages they were compared
 * without. `universe` restricts the canonical side to the rules a fragment
 * actually has: the canonical function's other leaves lie outside the fragment.
 *
 * A leaf and its PAIRED counterpart that name the same declaration BOTH sides
 * use is not evidence: the declaration is a dependency, not a copy, so the
 * observation becomes `notApplicable`. A usage present on one side only stays a
 * plain mismatch — it is a real difference between the two bodies.
 */
const astAlign = (candidate: TreeNode | null | undefined, canon: TreeNode | null | undefined, universe?: ReadonlySet<string>): AstAlignment => {
	const paired = matchBlocks(candidate, canon).pairs;
	const left = leavesOf(candidate);
	const right = leavesOf(canon).filter((leaf) => !universe || universe.has(leaf.rule));
	const rightRules = rulesByNode(canon);
	const out: Observation[] = [];

	// The declarations BOTH sides reference: only these can be excluded.
	const rightKeys = new Set(right.map(keyOf).filter((key): key is string => key !== null));
	const shared = new Set(left.map(keyOf).filter((key): key is string => key !== null && rightKeys.has(key)));
	const excluded = new Set<string>();

	// WHICH LEAVES PAIRED: the alignment paired the node, the node sits under the
	// same rule on the other side, and the NAME is the same. Anything else is a
	// leaf that found no counterpart.
	const matchedRight = new Set<TreeNode>();
	const matchedByRule = new Map<string, number>();
	for (const leaf of left) {
		const partner = paired.get(leaf.node);
		if (!partner || rightRules.get(partner) !== leaf.rule || matchedRight.has(partner)) continue;
		if (String(partner.label ?? "") !== leaf.label) continue;
		matchedRight.add(partner);
		matchedByRule.set(leaf.rule, (matchedByRule.get(leaf.rule) ?? 0) + 1);
	}

	const rules = new Set([...left.map((leaf) => leaf.rule), ...right.map((leaf) => leaf.rule)]);
	for (const rule of rules) {
		const one = left.filter((leaf) => leaf.rule === rule);
		const two = right.filter((leaf) => leaf.rule === rule);
		const matched = matchedByRule.get(rule) ?? 0;
		const width = Math.max(one.length, two.length);
		for (let index = 0; index < width; index += 1) {
			const leaf = one[index] ?? two[index] ?? two[0];
			if (!leaf) continue;
			const same = index < matched;
			// The paired occurrence of a declaration both sides merely USE: no evidence.
			const leftLeaf = one[index];
			const rightLeaf = two[index];
			const leftKey = keyOf(leftLeaf);
			const rightKey = keyOf(rightLeaf);
			const sharedKey = same && USAGE_RULES.has(rule) && leftKey !== null && leftKey === rightKey && shared.has(leftKey) ? leftKey : null;
			if (sharedKey !== null && leftLeaf?.node.usage) {
				excluded.add(usageLabel(leftLeaf.node.usage));
				out.push({ category: CATEGORY.Ast, rule, state: EVIDENCE_STATE.NotApplicable, correlationKey: leaf.key, at: leaf.at });
				continue;
			}
			out.push({
				category: CATEGORY.Ast,
				rule,
				state: same ? EVIDENCE_STATE.Match : EVIDENCE_STATE.Mismatch,
				x: same ? 1 : 0,
				correlationKey: leaf.key,
				at: leaf.at,
			});
		}
	}

	return { observations: out, excluded: [...excluded].sort() };
};

/** Every ast observation of one pair (the alignment without its bookkeeping). */
const astObservations = (candidate: TreeNode | null | undefined, canon: TreeNode | null | undefined, universe?: ReadonlySet<string>): Observation[] =>
	astAlign(candidate, canon, universe).observations;

/** The ast category of one pair, scored by the engine — the report draws this number. */
const matchAst = (candidate: { tree?: TreeNode | null }, canon: { tree?: TreeNode | null }): { score: number } => ({
	score: scoreCategory(astObservations(candidate?.tree, canon?.tree), CATEGORY.Ast, RUBRIC).score,
});

export { astAlign, astObservations, leavesOf, matchAst, ruleOfLeaf, type AstAlignment };
