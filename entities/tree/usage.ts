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
// helper and the same helper under an alias are one declaration, `list.filter` and
// `items.filter` are one built-in. Imports are resolved from the file's own
// `ImportDeclaration`s (no type checker); only a bare, non-imported name asks the
// checker, once per (file, name). Every answer is cached per source file so a call
// site written inside two nested functions is resolved once.

import { Node, SyntaxKind } from "ts-morph";
import type { CallExpression, NewExpression, SourceFile, TaggedTemplateExpression } from "ts-morph";

import { identityOfIdentifier, identityOfMember } from "./usage-resolve";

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

// ── ONE ANSWER PER SOURCE FILE ──────────────────────────────────────────────
// The parser keeps one SourceFile alive while it takes the facts out of it, so the
// cache lives exactly as long as the file does. The key carries the node's text as
// well as its offset: a live buffer that was replaced must not read a stale name.
type Cache = Map<string, UsageIdentity | null>;

const caches = new WeakMap<SourceFile, Cache>();

const cached = (node: Node, sourceFile: SourceFile, compute: () => UsageIdentity | null): UsageIdentity | null => {
	const key = `${node.getStart()}:${node.getText()}`;
	let cache = caches.get(sourceFile);
	if (!cache) {
		cache = new Map();
		caches.set(sourceFile, cache);
	}
	if (cache.has(key)) return cache.get(key) ?? null;
	const value = compute();
	cache.set(key, value);

	return value;
};

const withMember = (identity: UsageIdentity, member: string): UsageIdentity => {
	if (identity.kind === "workspace") return { ...identity, name: `${identity.name}.${member}` };
	if (identity.kind === "package") return { ...identity, exported: `${identity.exported}.${member}` };

	return identity;
};

/** The identity of a call's declaration: a bare callee, or a member classified by syntax. */
const calleeIdentityOf = (call: CallExpression | NewExpression | TaggedTemplateExpression): UsageIdentity | null => {
	const target = Node.isTaggedTemplateExpression(call) ? call.getTag() : call.getExpression();
	const expression = unwrap(target);
	if (expression && Node.isIdentifier(expression)) return identityOfIdentifier(expression);
	if (expression && Node.isPropertyAccessExpression(expression)) return identityOfMember(expression);

	return null;
};

/** The identity of a call / `new` / tagged-template target. */
const callUsageOf = (call: CallExpression | NewExpression | TaggedTemplateExpression): UsageIdentity | null => {
	const sourceFile = call.getSourceFile();

	return cached(call, sourceFile, () => calleeIdentityOf(call));
};

/** The identity of a JSX tag; `Panel.Section` keeps the member on the name. */
const jsxUsageOf = (tag: Node): UsageIdentity | null => {
	const sourceFile = tag.getSourceFile();

	return cached(tag, sourceFile, () => {
		if (Node.isIdentifier(tag)) return identityOfIdentifier(tag);
		if (Node.isPropertyAccessExpression(tag)) {
			const head = tag.getExpression();
			if (!Node.isIdentifier(head)) return null;
			const base = identityOfIdentifier(head);

			return base ? withMember(base, tag.getName()) : null;
		}

		return null;
	});
};

/** The identity of one identifier node, for a caller that fronts a reference itself. */
const usageIdentityOf = (node: Node, sourceFile?: SourceFile): UsageIdentity | null => {
	const file = sourceFile ?? node.getSourceFile();

	return cached(node, file, () => (Node.isIdentifier(node) ? identityOfIdentifier(node) : null));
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

export { callUsageOf, jsxUsageOf, usagesOf, usageIdentityOf, usageKey, usageLabel };
