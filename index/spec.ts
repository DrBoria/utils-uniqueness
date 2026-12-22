"use strict";

// packages/utils-uniqueness/index/spec.ts — the key declaration of the PostingCSR
// and EdgeCSR of the UU namespace (§1.2, `index/spec.ts`; uu-workflow.md 2.1–2.2).
//
// The keys are declared in the product, not collected from YAML (as in FA). Each
// key — `uu:<category>:<kind>:<name>` → blake2b64 (§2.2). The kind and the name
// come from the parser's vocabulary through the parser itself, not from a
// product list (§1.3, §2.6): the tap emits `uu:structure:<KindName>` from the
// original SyntaxKind name, `uu:cf:step:<stepWord>` from the normal form,
// `uu:ast:call:<callee>`, `uu:ast:operator:<token>`, `uu:ast:literal:<value>`,
// `uu:sig:<field>:<name-or-type>` from the signature.
//
// The declaration here is the contract of what the matcher reads and what the
// postings contain: one entry per key shape, with the category it answers to.
// It is data — names of categories, not a list of node kinds.

/** The category a key answers to (§4.1–4.4). */
export type SpecCategory = "sig" | "structure" | "ast" | "cf";

/** One declared key shape: the category and the field name of the matcher. */
export interface KeySpec {
	readonly category: SpecCategory;
	readonly field: string;
}

/**
 * The four category declarations of the index, keyed by the `<view>` field of a
 * `stream1Form` projection (uu-workflow 2.2):
 *   sig       — signature fields: `name`, `paramType`, `returnType`;
 *   structure — the original SyntaxKind name of the node (layer 1, as written);
 *   ast       — the named leaves: `call` (callee), `operator`, `literal`;
 *   cf        — the step sequence of the normal form (layer 2): `step`.
 * The `<name>` part always comes from the parser's vocabulary through the
 * parser; there is no node-kind list in the product (§1.3).
 */
export const UU_KEY_SPEC: Readonly<Record<SpecCategory, readonly KeySpec[]>> = {
	sig: [
		{ category: "sig", field: "name" },
		{ category: "sig", field: "paramType" },
		{ category: "sig", field: "returnType" },
	],
	structure: [{ category: "structure", field: "kind" }],
	ast: [
		{ category: "ast", field: "call" },
		{ category: "ast", field: "operator" },
		{ category: "ast", field: "literal" },
	],
	cf: [{ category: "cf", field: "step" }],
};

/** The key strings in their document form (uu-workflow 2.2), without names. */
export const KEY_PREFIX: Readonly<Record<SpecCategory, string>> = {
	sig: "uu:sig",
	structure: "uu:structure",
	ast: "uu:ast",
	cf: "uu:cf",
};
