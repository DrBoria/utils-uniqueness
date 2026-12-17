"use strict";

// ── THE §2.3 FEATURES OF ONE BODY ──────────────────────────────────────────
//
// The normalizer walks a function's body ONCE, while its `SourceFile` is still
// alive, and answers the §2.3 features as plain data. Nothing here stores a tree:
// every answer is a multiset of counts, so a form is a kilobyte of data and a
// matcher never has to walk the tree it came from.
//
// The features are exactly the ones `Архитектура_Поиска_Дубликатов_И_FA1.md` §2.3
// (row UU) names:
//   · unigrams (k = 1) AST-узлов   — node kind → count          (`buildFeatureMultiset`)
//   · хеш сигнатуры                — carried by the signature (`./signature`)

import { STRUCTURE_RULE_OF } from "@md-code/utils-uniqueness/constants";

/** Count occurrences of `key` into a fresh bag of plain object entries. */
const intoBag = (bag, key) => {
	bag[key] = (bag[key] ?? 0) + 1;

	return bag;
};

/**
 * The unigram multiset of AST nodes: one node kind → how many times the body
 * contains it. The whole body is walked (nested and callback bodies included), the
 * way the structure matcher walks it, so a copy and its restructured twin count the
 * same kinds.
 */
const buildFeatureMultiset = (tree, bag = Object.create(null)) => {
	if (!tree) return bag;
	intoBag(bag, tree.kind);
	for (const child of tree.children ?? []) buildFeatureMultiset(child, bag);

	return bag;
};

/** The call targets the body names, as a unigram multiset. */
const buildCallBag = (tree, bag = Object.create(null)) => {
	if (!tree) return bag;
	if (tree.kind === "call" || tree.kind === "new") intoBag(bag, String(tree.label ?? ""));
	for (const child of tree.children ?? []) buildCallBag(child, bag);

	return bag;
};

// A leaf whose NAME is the evidence: a call / `new` target, a member property, an
// object key, a literal, an identifier, a comparison operator. A local identifier
// is a name too — a copy keeps `result`, `content`, `text`; a renamed local is a
// rename, and the shape (the `unigrams` kinds) carries the rename, the names
// carry what the name IS. The bag key is `kind:label` so a `find` call and a
// `filter` call are two different leaves, not one `call`.
const NAMED_LEAF_KINDS = new Set(["call", "new", "member", "prop", "ident", "lit", "bin", "unary"]);

/**
 * The named-leaf multiset: one `kind:label` → how many times the body holds that
 * leaf. This is the §2.3 «unigrams AST-узлов» read with the NAMES the leaves
 * carry, so a `find` lookup and a `filter` — identical in shape — are told apart
 * by the name of the call target.
 */
const buildLeafBag = (tree, bag = Object.create(null)) => {
	if (!tree) return bag;
	if (NAMED_LEAF_KINDS.has(tree.kind)) intoBag(bag, `${tree.kind}:${tree.label ?? ""}`);
	for (const child of tree.children ?? []) buildLeafBag(child, bag);

	return bag;
};

/** Which structural kinds the body contains — the evidence the structure rule names. */
const structuralKinds = (tree, found = new Set()) => {
	if (!tree) return found;
	if (STRUCTURE_RULE_OF[tree.kind] !== undefined) found.add(tree.kind);
	for (const child of tree.children ?? []) structuralKinds(child, found);

	return [...found];
};

export { buildFeatureMultiset, buildCallBag, buildLeafBag, structuralKinds, NAMED_LEAF_KINDS };