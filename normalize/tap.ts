"use strict";

// packages/utils-uniqueness/normalize/tap.ts — the product's tap (§1.2: normalize/*.ts
// without index.ts; §2.3, step 3: "one SourceFile — one normal form — four projections").
//
// The tap is a `NormalizerTap<UuConfig>` (§1.4): one pass per file. The normal form of
// EVERY function of the file comes from `tsFunctionToCanonicalIr`
// (`@md-code/utils/normalize/ast`) — one codec, one form, no product logic inside.
// The tap then PROJECTS the form into the four views the UU matchers read (§2.6,
// layer 3):
//   signature    — the declared name, the parameter types, the return type;
//   structure    — the multisets of the NORMAL-FORM kinds (layer 2: family and
//                  family{subkind}; a ternary is counted as BRANCH{if} — the
//                  codec gives it the same node an if-with-assignment collapses
//                  to, §5 Example 2);
//   ast          — the named leaves: the calls, the operators, the literals;
//   control-flow — the step sequence of the normal form (layer 2).
//
// Stream 2 — the keys `uu:<category>:<view>:<name>` → blake2b64 (uu-workflow 2.2),
// derived from this form by `uuPostingsOfForm` (`./keys.ts`), the ONE place the
// UU keys are produced (§2.6 step 3). The kind and the name in a key come from
// the parser's vocabulary through the parser itself; there is no own node-kind
// list in the product (§1.3). The kind names are taken as the parser writes them
// (`node.getKindName()`), the step words and the leaves are taken from the normal
// form the codec produced.

import type { TypeChecker } from "ts-morph";
import type { EmittedRecord, NormalizedFile, NormalizedPiece, NormalizerTap } from "@md-code/eslint-plugin/rule/types";
import { bump, createCounter, type Counter, type ReadonlyCounter } from "@md-code/utils/collection/counter";
import type { CanonicalFunctionIR, DeclaredNameIr, IrNode, IrOrigin } from "@md-code/utils/normalize/ast";

import { UU_NAMESPACE, UU_READS } from "../config/schema.js";
import type {UuConfig} from "../config/schema.js";
import { uuPostingsOfForm } from "./keys.js";
import type { UuAstElement } from "./keys.js";

// --- the record the tap emits -----------------------------------------------------

/** The four views of one function's record (uu-workflow 2.2). */
export interface UuRecordForm {
	readonly localKey: string;
	readonly name: string;
	readonly lineStart: number;
	readonly lineEnd: number;
	readonly lines: { readonly start: number; readonly end: number };
	readonly signature: {
		readonly declaredName: string;
		/** Where the declared name was written (§5.0: the `declaredName` place). */
		readonly nameOrigin: IrOrigin;
		readonly paramTypes: readonly string[];
		readonly returnType: string;
		/** The names the signature declares or receives, each with its origin
		 * (§5 «Шаг 2», the `signature` row): read from the codec, not listed here. */
		readonly names: readonly DeclaredNameIr[];
		/** The declared type of each parameter, each with the origin of its `: type`
		 *  annotation (§5.0: the `paramType` observation carries the place of the
		 *  element). An annotation the source does not write carries no origin. */
		readonly typeElements: readonly { readonly name: string; readonly origin: IrOrigin | null }[];
		/** The return type text and the origin of its annotation; the `returnType`
		 *  observation reads the place from here. */
		readonly returnTypeElement: { readonly name: string; readonly origin: IrOrigin | null } | undefined;
	};
	readonly structure: ReadonlyCounter;
	/** The EXITS of the body (§2.5), ONE entry per return node in order. `exits` is a
	 *  property of a return node — a `return` whose value is a selection has as many
	 *  exits as the selection has leaves — and the RETURN observation is compared per
	 *  node: the matcher pairs the return nodes in order and compares their exits.
	 *  Each entry carries the origin of its return node (§5.0: the place of the
	 *  observation). */
	readonly returnExits: readonly { readonly exits: number; readonly origin: IrOrigin }[];
	readonly ast: {
		readonly calls: ReadonlyCounter;
		readonly operators: ReadonlyCounter;
		readonly literals: ReadonlyCounter;
		readonly identifiers: ReadonlyCounter;
	};
	/** The parallel element lists of the four views: one entry per element the
	 *  counters count, in document order, each with the IR node's origin (§5.0:
	 *  every element carries its place). The counters stay the counters — L2
	 *  reads them; the lists carry the lines, the matchers read them. */
	readonly astElements: {
		readonly calls: readonly UuAstElement[];
		readonly operators: readonly UuAstElement[];
		readonly literals: readonly UuAstElement[];
		readonly identifiers: readonly UuAstElement[];
	};
	readonly structureElements: readonly UuAstElement[];
	readonly stepElements: readonly UuAstElement[];
	readonly controlFlow: {
		readonly steps: readonly string[];
		readonly varKeywords: ReadonlyCounter;
		/** The `var` declarations the `varKeyword` view counts, one per element
		 * (the counters have one key, so one line per element is the same list):
		 * the origin of each `var` declaration in document order. */
		readonly varElements: readonly UuAstElement[];
	};
}

export interface UuEmittedRecord extends EmittedRecord {
	readonly stream1Form: UuRecordForm;
}

// --- the four views ----------------------------------------------------------------

/** The multisets keyed by a name coming from the parser through the parser. */
type Multiset = Counter;

/**
 * Walk one IR expression and collect the named leaves: calls (the callee),
 * operators (the token as written), literals (the value as written), identifiers.
 * The names come from the IR — the codec already produced them — so no
 * node-kind list is consulted here.
 */
/** What the written callee carries besides the call itself: the nested call
 * target names and the identifier positions inside its arguments. The IR keeps
 * one `callee` string (`Object.keys(require(p)).sort`), while the projection
 * still counts every call target and identifier position of the chain. */
const calleeLeavesOf = (callee: string): { readonly targets: readonly string[]; readonly identifiers: number } => {
        const targets: string[] = [];
        let identifiers = 0;
        let token = "";
        let quote: string | null = null;
        let depth = 0;
        const flush = (next: string): void => {
                if (token === "") return;
                if (next === "(") targets.push(token);
                else if (depth > 0 && next !== "." && next !== "]") identifiers += 1;
                token = "";
        };
        for (let index = 0; index < callee.length; index += 1) {
                const ch = callee[index] ?? "";
                if (quote !== null) {
                        if (ch === quote && callee[index - 1] !== "\\") quote = null;
                        continue;
                }
                if (ch === '"' || ch === "'" || ch === "`") {
                        flush(ch);
                        quote = ch;
                        continue;
                }
                if (/[A-Za-z0-9_$]/.test(ch)) {
                        token += ch;
                        continue;
                }
                if (ch === "(") {
                        depth += 1;
                        flush("(");
                        continue;
                }
                if (ch === ")") {
                        flush(")");
                        depth = Math.max(0, depth - 1);
                        continue;
                }
                flush(ch);
        }
        if (token !== "") targets.push(token);
        const own = targets.pop();
        if (own !== undefined) targets.unshift(own);

        return { targets, identifiers };
};

const collectLeaves = (
	node: IrNode | null,
	calls: Multiset,
	operators: Multiset,
	literals: Multiset,
	identifiers: Multiset,
	callElements: UuAstElement[],
	operatorElements: UuAstElement[],
	literalElements: UuAstElement[],
	identifierElements: UuAstElement[],
): void => {
	if (node === null) return;
	switch (node.type) {
		case "Ident":
			// `identifierShape` counts identifier positions, not spellings: a body that
			// only renames its locals is the same body (§4.3: variable names are the same).
			bump(identifiers, "identifier");
			identifierElements.push({ name: "identifier", origin: node.origin });
			return;
		case "Literal":
			bump(literals, String(node.value));
			literalElements.push({ name: String(node.value), origin: node.origin });
			return;
		case "Bin":
			bump(operators, node.op);
			operatorElements.push({ name: node.op, origin: node.origin });
			collectLeaves(node.left, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			collectLeaves(node.right, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Unary":
			bump(operators, node.op);
			operatorElements.push({ name: node.op, origin: node.origin });
			collectLeaves(node.operand, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Update":
			bump(operators, node.op);
			operatorElements.push({ name: node.op, origin: node.origin });
			collectLeaves(node.operand, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Select":
			collectLeaves(node.when, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			collectLeaves(node.then, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			collectLeaves(node.otherwise, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Call": {
			const callee = calleeLeavesOf(node.callee);
			const leaves = node.calleeLeaves ?? [];
			const originOfTarget = (target: string): IrOrigin =>
				leaves.find((leaf) => leaf.kind === "target" && leaf.name === target)?.origin ?? node.origin;
			const identifierLeaves = leaves.filter((leaf) => leaf.kind === "identifier");
			for (const target of callee.targets) {
				bump(calls, target);
				callElements.push({ name: target, origin: originOfTarget(target) });
			}
			for (let index = 0; index < callee.identifiers; index += 1) {
				bump(identifiers, "identifier");
				identifierElements.push({ name: "identifier", origin: identifierLeaves[index]?.origin ?? node.origin });
			}
			for (const arg of node.args) collectLeaves(arg, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		}
		case "ArrayLit":
			for (const element of node.elements) collectLeaves(element, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "ObjectLit":
			for (const member of node.members) collectLeaves(member.value, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "ElementAccess":
			collectLeaves(node.object, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			collectLeaves(node.index, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Template":
			for (const span of node.spans) collectLeaves(span.expression, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Spread":
			collectLeaves(node.expression, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Assign":
			bump(operators, node.op);
			operatorElements.push({ name: node.op, origin: node.origin });
			collectLeaves(node.value, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "VarDecl":
			collectLeaves(node.init, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Return":
			collectLeaves(node.value, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Branch": {
			// A Branch{if} carries the SAME expression object in `value` and in the first
			// case's `when`, so visiting both would count the condition twice; the condition
			// is therefore visited exactly once through the case `when`s. The switch subject
			// (`node.value`, e.g. `true` in `switch (true)`) is visited only for subkind
			// "switch", where the conditions live in the case `when`s.
			if (node.subkind === "switch") {
				collectLeaves(node.value, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			}
			for (const branch of node.cases) {
				collectLeaves(branch.when, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
				for (const stmt of branch.body) collectLeaves(stmt, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			}
			return;
		}
		case "Loop":
			collectLeaves(node.cond, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			for (const stmt of node.init ?? []) collectLeaves(stmt, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			for (const stmt of node.step ?? []) collectLeaves(stmt, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			for (const stmt of node.body) collectLeaves(stmt, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Seq":
			for (const stmt of node.statements) collectLeaves(stmt, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "ExpressionStatement":
			collectLeaves(node.expression, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		case "Throw":
			collectLeaves(node.value, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			return;
		default:
			return;
	}
};

/**
 * The step sequence of the normal form (control-flow): one word per statement of
 * the body, in order. The words come from the IR node types the codec already
 * produced (layer 2) — not from a product list.
 */
const collectSteps = (nodes: readonly IrNode[], stepElements: UuAstElement[]): readonly string[] => {
	const steps: string[] = [];
	const pushStep = (word: string, origin: IrOrigin): void => {
		steps.push(word);
		stepElements.push({ name: word, origin });
	};

	const walk = (node: IrNode | null): void => {
		if (node === null) return;
		switch (node.type) {
			case "VarDecl":
					pushStep("var:decl", node.keywordOrigin ?? node.origin);
				walk(node.init);
				return;
			case "Assign":
				pushStep("assign", node.origin);
				walk(node.value);
				return;
			case "Return":
				pushStep("return", node.origin);
				walk(node.value);
				return;
			case "Branch":
				pushStep(`branch:${node.subkind}`, node.origin);
				// Visit the condition exactly once: the case `when`s are the conditions.
				// A Branch{if} repeats the same expression object in `value` and in the
				// first case's `when`, so `value` is walked only for a switch, where the
				// subject (`true` in `switch (true)`) must still be visited once.
				if (node.subkind === "switch") walk(node.value);
				for (const branch of node.cases) {
					if (branch.when !== null) walk(branch.when);
					for (const stmt of branch.body) walk(stmt);
				}
				return;
			case "Loop":
				pushStep(`loop:${node.subkind}`, node.origin);
				walk(node.cond);
				for (const stmt of node.init ?? []) walk(stmt);
				for (const stmt of node.step ?? []) walk(stmt);
				for (const stmt of node.body) walk(stmt);
				return;
			case "Seq":
				for (const stmt of node.statements) walk(stmt);
				return;
			case "ExpressionStatement":
				walk(node.expression);
				return;
			case "Throw":
				pushStep("throw", node.origin);
				walk(node.value);
				return;
			case "Break":
				pushStep("break", node.origin);
				return;
			case "Continue":
				pushStep("continue", node.origin);
				return;
			case "Call": {
				pushStep("call", node.origin);
				const callee = calleeLeavesOf(node.callee);
				const leaves = node.calleeLeaves ?? [];
				const originOfTarget = (target: string): IrOrigin =>
					leaves.find((leaf) => leaf.kind === "target" && leaf.name === target)?.origin ?? node.origin;
				const identifierLeaves = leaves.filter((leaf) => leaf.kind === "identifier");
				for (let index = 1; index < callee.targets.length; index += 1) pushStep("call", originOfTarget(callee.targets[index] ?? ""));
				for (let index = 0; index < callee.identifiers; index += 1) pushStep("Ident", identifierLeaves[index]?.origin ?? node.origin);
				for (const arg of node.args) walk(arg);
				return;
			}
			case "Update":
				pushStep("update", node.origin);
				walk(node.operand);
				return;
			default:
				pushStep(node.type, node.origin);
				return;
		}
	};

	for (const stmt of nodes) walk(stmt);
	return steps;
};

/**
 * The structure view: the KINDS of the NORMAL form (layer 2), not the original
 * SyntaxKinds (§5, Example 2: after the normal form `cond` and `if` are ONE
 * node `BRANCH{if}`, `switch` is `BRANCH{switch}` — proximity, not zero). The
 * kind name is the family the codec carries on the node (`family`, or
 * `family{subkind}` for the BRANCH and LOOP families). The §4.2 table counts
 * the STATEMENT kinds — the if-chain, the var declarations, the switch, the
 * branch, the call, the return — not the leaves of the expressions; so the walk
 * counts the statements of the body, and where the body is an expression
 * (an arrow's `(expr)` body, a `return` value) it counts the statement kinds
 * the expression collapses to: an assignment to a var is VAR, a call to CALL.
 * A ternary is an IR `Select` node — its OWN normal-form kind (§2.5: "a SELECT
 * is the choice of one of two values by condition"), distinct from `BRANCH{if}`,
 * which only a branch-with-a-body statement keeps. After the K1 fold every
 * `if`-with-assignment chain collapses to a single `Select`, so `BRANCH{if}` is
 * NOT counted here (the §4.2 table: A `BRANCH{if}` 0, B `BRANCH{if}` 0). Only
 * the `Assign`/`VarDecl` statements remain VAR.
 */
const collectStructure = (nodes: readonly IrNode[], structureElements: UuAstElement[]): Multiset => {
	const kinds: Multiset = createCounter();

	const kindOf = (node: IrNode): string =>
		node.family === "BRANCH" || node.family === "LOOP" ? `${node.family}{${node.subkind}}` : node.family;

	/** The statement-kind an expression collapses to (§4.2 counts statements). */
	const kindOfExpression = (node: IrNode | null): string | null => {
		if (node === null) return null;
		switch (node.type) {
			case "Assign":
				return "VAR"; // `x = a` — a var declaration's shape in the body
			case "Call":
				return "CALL";
			case "Return":
				return "RETURN";
			case "Select":
				// A `Select` is its own normal-form kind; the §4.2 structure view counts only
				// VAR/CALL/RETURN/BRANCH{if}/BRANCH{switch}/LOOP, so a Select carries no
				// observation of its own (it is the collapsed form of an `if`-with-assignment).
				return null;
			default:
				return null;
		}
	};

	const walkStatement = (node: IrNode | null): void => {
		if (node === null) return;
		switch (node.type) {
			case "VarDecl":
				bump(kinds, "VAR");
				structureElements.push({ name: "VAR", origin: node.origin });
				walkStatement(node.init);
				return;
			case "Assign":
				bump(kinds, "VAR");
				structureElements.push({ name: "VAR", origin: node.origin });
				walkStatement(node.value);
				return;
			case "Return":
				bump(kinds, "RETURN");
				structureElements.push({ name: "RETURN", origin: node.origin });
				walkStatement(node.value);
				return;
			case "Branch":
				bump(kinds, kindOf(node));
				structureElements.push({ name: kindOf(node), origin: node.origin });
				// The condition is counted once, through the case `when`s; `node.value`
				// carries the same expression for a Branch{if}, so it is walked only for a
				// switch, whose subject (`x` in `switch (x)`) is a statement of the form.
				if (node.subkind === "switch") walkStatement(node.value);
				for (const branch of node.cases) {
					walkStatement(branch.when);
					for (const stmt of branch.body) walkStatement(stmt);
				}
				return;
			case "Loop":
				bump(kinds, kindOf(node));
				structureElements.push({ name: kindOf(node), origin: node.origin });
				walkStatement(node.cond);
				for (const stmt of node.init ?? []) walkStatement(stmt);
				for (const stmt of node.step ?? []) walkStatement(stmt);
				for (const stmt of node.body) walkStatement(stmt);
				return;
			case "Seq":
				for (const stmt of node.statements) walkStatement(stmt);
				return;
			case "ExpressionStatement":
				walkStatement(node.expression);
				return;
			case "Throw":
				walkStatement(node.value);
				return;
			default: {
				const kind = kindOfExpression(node);
				if (kind !== null) {
					bump(kinds, kind);
					structureElements.push({ name: kind, origin: node.origin });
				}
				return;
			}
		}
	};

	for (const stmt of nodes) walkStatement(stmt);
	return kinds;
};

/** How many `var` declarations the body has: the `varKeyword` view of §4.4.
 *  One parallel list carries the origin of every counted `var` (the counters
 *  have one key, so one element per declaration is the whole element list). */
const countVarDecls = (nodes: readonly IrNode[], varElements: UuAstElement[]): number => {
	let count = 0;
	const walk = (node: IrNode | null): void => {
		if (node === null) return;
		if (node.type === "VarDecl") {
			count += 1;
			varElements.push({ name: node.name, origin: node.keywordOrigin ?? node.origin });
		}
		switch (node.type) {
			case "Bin":
				walk(node.left);
				walk(node.right);
				return;
			case "Unary":
			case "Update":
				walk(node.operand);
				return;
			case "Spread":
				walk(node.expression);
				return;
			case "Assign":
				walk(node.value);
				return;
			case "Select":
				walk(node.when);
				walk(node.then);
				walk(node.otherwise);
				return;
			case "Call":
				for (const arg of node.args) walk(arg);
				return;
			case "ArrayLit":
				for (const element of node.elements) walk(element);
				return;
			case "ObjectLit":
				for (const member of node.members) walk(member.value);
				return;
			case "ElementAccess":
				walk(node.object);
				walk(node.index);
				return;
			case "Template":
				for (const span of node.spans) walk(span.expression);
				return;
			case "VarDecl":
				walk(node.init);
				return;
			case "Return":
				walk(node.value);
				return;
			case "Branch": {
				// Visit the condition exactly once: the case `when`s. A Branch{if} repeats
				// the same expression object in `value` and in the first case's `when`, so
				// `value` is walked only for a switch, where the subject (`true` in
				// `switch (true)`) must still be visited once.
				if (node.subkind === "switch") walk(node.value);
				for (const branch of node.cases) {
					walk(branch.when);
					for (const stmt of branch.body) walk(stmt);
				}
				return;
			}
			case "Loop":
				walk(node.cond);
				for (const stmt of node.init ?? []) walk(stmt);
				for (const stmt of node.step ?? []) walk(stmt);
				for (const stmt of node.body) walk(stmt);
				return;
			case "Seq":
				for (const stmt of node.statements) walk(stmt);
				return;
			case "ExpressionStatement":
				walk(node.expression);
				return;
			case "Throw":
				walk(node.value);
				return;
			default:
				return;
		}
	};
	for (const stmt of nodes) walk(stmt);
	return count;
};

// --- the tap ------------------------------------------------------------------------

/**
 * The UU tap: from one SourceFile to the records of EVERY function of the file.
 * Each function's body is brought to the normal form (`tsFunctionToCanonicalIr`)
 * and the four views are taken from it; the keys come from `uuPostingsOfForm`
 * over the finished record form (uu-workflow 2.2).
 */
export const uuNormalizerTap: NormalizerTap<UuConfig> = {
	namespace: UU_NAMESPACE,
	needsTypeChecker: true,
	// §1.2, §2.3 step 2: the tap PROJECTS the finished normal form. The level-1 codec of
	// `@md-code/utils` built every piece of the file — and the relations between pieces — once, and
	// the product reads the pieces from it. Nothing is normalized here a second time, and no record
	// carries an edge: the relations belong to the file, not to a product (§4.3).
	extract: (
		file: NormalizedFile,
		_checker: TypeChecker | null,
		config: UuConfig,
	): readonly EmittedRecord[] => {
		const records: UuEmittedRecord[] = [];

		const visitPiece = (piece: NormalizedPiece): void => {
			if (!UU_READS.includes(piece.sourceKind)) return;
			// The canonical form of the piece comes from `file.pieces`, built by the codec; the
			// projection below reads that form and nothing else. UU records functions only: a
			// markup piece (`roots`), a style piece (an array) or a null canonical is not a
			// function record.
			const canonical = piece.canonical;
			if (canonical === null || typeof canonical !== "object" || !("signature" in (canonical as object))) {
				return;
			}
			const ir = canonical as CanonicalFunctionIR;
			const signature = ir.signature;
			// The counters stay the counters (§5, «Шаг 2»: L2 reads the counter); the
			// parallel element lists carry the origin of every counted element, one
			// per counter entry, in document order (§5.0: every element carries its
			// place).
			const callElements: UuAstElement[] = [];
			const operatorElements: UuAstElement[] = [];
			const literalElements: UuAstElement[] = [];
			const identifierElements: UuAstElement[] = [];
			const structureElements: UuAstElement[] = [];
			const stepElements: UuAstElement[] = [];
			const varElements: UuAstElement[] = [];
			const structureKinds = collectStructure(ir.nodes, structureElements);
			// The EXITS of the body, one entry per return node in order (§2.5): a `return`
			// whose value is a selection carries as many exits as the selection has leaves.
			// The matcher pairs the return nodes by this list; one entry per NODE, not one
			// per exit. Each entry carries its return node's origin (§5.0).
			const returnExits = ir.returns.map((entry) => ({ exits: entry.exits, origin: entry.origin }));
			const calls: Multiset = createCounter();
			const operators: Multiset = createCounter();
			const literals: Multiset = createCounter();
			const identifiers: Multiset = createCounter();
			for (const stmt of ir.nodes) {
				collectLeaves(stmt, calls, operators, literals, identifiers, callElements, operatorElements, literalElements, identifierElements);
			}
			const steps = collectSteps(ir.nodes, stepElements);
			// The `varKeyword` view (§4.4): how many `var` declarations the body has.
			const varKeywords: Multiset = createCounter();
			const varCount = countVarDecls(ir.nodes, varElements);
			for (let index = 0; index < varCount; index += 1) bump(varKeywords, "let");

			const localKey = piece.localKey;
			// The type view: the declared type of each parameter and of the return,
			// each with the origin where it was written (§5.0: every observation
			// carries a place; the `paramType`/`returnType` rules read it here). An
			// annotation the source does not carry has no origin — the element stays
			// in the list so the counts and the elements stay in step.
			const typeElements = signature.parameters.map((param) => ({
				name: param.type ?? "",
				origin: param.typeOrigin,
			}));
			const returnTypeElement = { name: signature.returnType ?? "", origin: signature.returnTypeOrigin };
			const form: UuRecordForm = {
				localKey,
				name: piece.name,
				lineStart: piece.lineStart,
				lineEnd: piece.lineEnd,
				lines: { start: piece.lineStart, end: piece.lineEnd },
				signature: {
					declaredName: signature.name,
					nameOrigin: signature.nameOrigin,
					paramTypes: signature.parameters.map((param) => param.type ?? ""),
					returnType: signature.returnType ?? "",
					names: ir.names,
					typeElements,
					returnTypeElement,
				},
				structure: structureKinds,
				returnExits,

				ast: { calls, operators, literals, identifiers },
				astElements: {
					calls: callElements,
					operators: operatorElements,
					literals: literalElements,
					identifiers: identifierElements,
				},
				structureElements,
				stepElements,
				controlFlow: { steps, varKeywords, varElements },
			};

			records.push({
				localKey,
				parentLocalKey: piece.parentLocalKey,
				kindCode: piece.kindCode,
				name: piece.name,
				lineStart: piece.lineStart,
				lineEnd: piece.lineEnd,
				sizeMetric: piece.sizeMetric,
				formHash: piece.formHash,
				stream1Form: form,
				stream2Postings: uuPostingsOfForm(form, config),
			});
		};

		for (const piece of file.pieces) visitPiece(piece);
		return records;
	},
};
