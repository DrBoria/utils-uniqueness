"use strict";

// ── WHAT A REFERENCE RESOLVES TO ────────────────────────────────────────────
//
// A call target and a JSX tag are USES, not declarations. Two functions that both
// call `.filter(…)` or both render `<Spinner />` merely use the same foreign
// declaration; that is not a duplicate anybody can fix. This module names the
// declaration behind a reference, so a pair can tell a shared dependency from a
// copy of its own code.
//
// The identity is the RESOLVED declaration, never the local spelling: an imported
// helper and the same helper under an alias are one declaration, `list.filter`
// and `items.filter` are one built-in. The resolution is the CHECKER's own
// `getDefinitions()`: an imported name is answered by the program the file
// belongs to, which resolves a relative or aliased specifier to the declaration
// on disk it names. A bare, unresolved name asks nothing — a use a declaration
// cannot be told by, and the matcher compares nothing for. Every answer is a
// pure function of the node: no graph is opened, no module state is kept, so the
// identity is the same whether the pass reads one file or a thousand.

import { Node, SyntaxKind } from "ts-morph";
import type { CallExpression, Identifier, NewExpression, PropertyAccessExpression, SourceFile, TaggedTemplateExpression } from "ts-morph";

import { absolutePosix } from "@md-code/utils/fs";

import { GLOBAL_OWNERS } from "@md-code/utils-uniqueness/constants";

/** WHICH declaration a reference stands for. */
export type UsageIdentity =
	| { readonly kind: "workspace"; readonly file: string; readonly name: string }
	| { readonly kind: "package"; readonly spec: string; readonly exported: string }
	| { readonly kind: "builtin"; readonly receiver: string; readonly name: string };

/** One node of the body that may carry a usage. */
export interface UsageNode {
	usage?: UsageIdentity | null;
	children?: readonly UsageNode[];
}

const WRAPPED: ReadonlySet<SyntaxKind> = new Set([
	SyntaxKind.ParenthesizedExpression,
	SyntaxKind.AsExpression,
	SyntaxKind.TypeAssertionExpression,
	SyntaxKind.NonNullExpression,
	SyntaxKind.SatisfiesExpression,
]);

type Expressioned = Node & { getExpression: () => Node };

const unwrap = (node: Node | undefined): Node | undefined => {
	let current = node;
	while (current && WRAPPED.has(current.getKind()) && typeof (current as Expressioned).getExpression === "function") {
		current = (current as Expressioned).getExpression();
	}

	return current;
};

/** The part of an identity two uses of the SAME declaration agree on. */
const usageKey = (identity: UsageIdentity | null | undefined): string | null => {
	if (!identity) return null;
	if (identity.kind === "package") return `package:${identity.spec}#${identity.exported}`;
	if (identity.kind === "builtin") return `builtin:${identity.receiver}.${identity.name}`;

	return `workspace:${identity.file}#${identity.name}`;
};

/** `filter`, `Loader`, `debounce` — what a reader sees. */
const usageLabel = (identity: UsageIdentity): string =>
	identity.kind === "package" ? identity.exported : identity.name;

const isFunctionKind = (kind: SyntaxKind): boolean =>
	kind === SyntaxKind.FunctionDeclaration ||
	kind === SyntaxKind.FunctionExpression ||
	kind === SyntaxKind.ArrowFunction ||
	kind === SyntaxKind.MethodDeclaration ||
	kind === SyntaxKind.MethodSignature ||
	kind === SyntaxKind.Constructor ||
	kind === SyntaxKind.GetAccessor ||
	kind === SyntaxKind.SetAccessor;

const definitionsOf = (identifier: Identifier): { name: string; file: string | null }[] => {
	try {
		return identifier.getDefinitions().map((definition) => ({ name: definition.getName(), file: definition.getSourceFile()?.getFilePath() ?? null }));
	} catch {
		return [];
	}
};

const declarationNodesOf = (identifier: Identifier): Node[] => {
	try {
		return identifier.getDefinitionNodes();
	} catch {
		return [];
	}
};

/** A declaration written inside some function body is that function's own, not a usage. */
const declaredInsideFunction = (identifier: Identifier): boolean =>
	declarationNodesOf(identifier).some((declaration) => {
		let parent: Node | undefined = declaration.getParent();
		while (parent) {
			const kind = parent.getKind();
			if (isFunctionKind(kind)) return true;
			if (kind === SyntaxKind.SourceFile) return false;
			parent = parent.getParent();
		}

		return false;
	});

// The compiler's own `lib.*.d.ts` sit under node_modules; the regex is the belt
// for a program whose libs were inlined into the bundle. A library name is a
// built-in for comparison purposes — it names a type, not a copied declaration.
const isLibraryFile = (file: string): boolean => {
	const flat = absolutePosix(file);

	return flat.includes("/node_modules/") || /\/lib\.[^/]+\.d\.ts$/.test(flat);
};

/**
 * The declaration the checker stands for, or `null` when the checker names none
 * a use can be told by: a local the file declares, a specifier that resolves
 * nowhere, or a node the checker cannot answer. A library name is a built-in;
 * anything else the checker resolves to a file is that file's declaration.
 */
const checkerIdentityOf = (identifier: Identifier): UsageIdentity | null => {
	const definitions = definitionsOf(identifier);
	const library = definitions.find((definition) => definition.file !== null && isLibraryFile(definition.file));
	if (library) return { kind: "builtin", receiver: "", name: library.name || identifier.getText() };
	const workspace = definitions.find((definition) => definition.file !== null && !isLibraryFile(definition.file));
	if (!workspace || workspace.file === null || declaredInsideFunction(identifier)) return null;

	return { kind: "workspace", file: absolutePosix(workspace.file), name: workspace.name };
};

// ── THE ENTRY POINTS ─────────────────────────────────────────────────────────
// AN UNQUALIFIED METHOD NAME IS CLASSIFIED BY ITS NAME. `items.filter` and
// `commentCards.filter` are the same built-in for comparison purposes even when
// their receivers are different types; merging them is accepted on purpose — the
// question is "both bodies use `filter`", not which prototype declared it.
const identityOfMember = (access: PropertyAccessExpression): UsageIdentity => {
	const head = access.getExpression();
	const owner = Node.isIdentifier(head) && GLOBAL_OWNERS.has(head.getText()) ? head.getText() : "";

	return { kind: "builtin", receiver: owner, name: access.getName() };
};

/** The identity of a call / `new` / tagged-template target: a bare callee, or a member classified by syntax. */
const calleeIdentityOf = (call: CallExpression | NewExpression | TaggedTemplateExpression): UsageIdentity | null => {
	const target = Node.isTaggedTemplateExpression(call) ? call.getTag() : call.getExpression();
	const expression = unwrap(target);
	if (expression && Node.isIdentifier(expression)) {
		const parent = expression.getParent();
		if (parent && Node.isPropertyAccessExpression(parent) && parent.getNameNode() === expression) return identityOfMember(parent);

		return checkerIdentityOf(expression);
	}
	if (expression && Node.isPropertyAccessExpression(expression)) return identityOfMember(expression);

	return null;
};

/** The identity of a call / `new` / tagged-template target. */
const callUsageOf = (call: CallExpression | NewExpression | TaggedTemplateExpression): UsageIdentity | null => calleeIdentityOf(call);

/** A member appended to an identity: the name keeps its owner's spelling. */
const withMember = (identity: UsageIdentity, member: string): UsageIdentity => {
	if (identity.kind === "workspace") return { ...identity, name: `${identity.name}.${member}` };
	if (identity.kind === "package") return { ...identity, exported: `${identity.exported}.${member}` };

	return identity;
};

/** The identity of a JSX tag; `Panel.Section` keeps the member on the name. */
const jsxUsageOf = (tag: Node): UsageIdentity | null => {
	if (Node.isIdentifier(tag)) {
		const parent = tag.getParent();
		if (parent && Node.isPropertyAccessExpression(parent) && parent.getNameNode() === tag) return identityOfMember(parent);

		return checkerIdentityOf(tag);
	}
	if (Node.isPropertyAccessExpression(tag)) {
		const head = tag.getExpression();
		if (!Node.isIdentifier(head)) return null;
		const parent = head.getParent();
		if (parent && Node.isPropertyAccessExpression(parent) && parent.getNameNode() === head) return identityOfMember(parent);
		const base = checkerIdentityOf(head);

		return base !== null ? withMember(base, tag.getName()) : null;
	}

	return null;
};

/** Every distinct usage of a body tree, in first-appearance order. */
const usagesOf = (tree: UsageNode | null | undefined): UsageIdentity[] => {
	const out: UsageIdentity[] = [];
	const seen = new Set<string>();
	const walk = (node: UsageNode): void => {
		const key = usageKey(node.usage);
		if (node.usage && key !== null && !seen.has(key)) {
			seen.add(key);
			out.push(node.usage);
		}
		for (const child of node.children ?? []) walk(child);
	};
	if (tree) walk(tree);

	return out;
};

export { callUsageOf, jsxUsageOf, usagesOf, usageKey, usageLabel };
export type { SourceFile };