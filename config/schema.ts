"use strict";

// packages/utils-uniqueness/config/schema.ts — the product's own identity, its
// option surface and the JSON Schema that ESLint validates (meta.schema, §1.4).
//
// UU is the utils-uniqueness product: it compares a PAIR of functions and gives a
// similarity score against a threshold. Its surface is the policy of the pair:
// weights of the four categories, the threshold and the evidence confidence — the
// numbers the document sets (§5 "Example 2 (UU)"). No node-kind list lives here
// and no path/glob/extension list lives here (§1.3).

import { SCORING_VERSION } from "@md-code/utils/evidence/scoring";
import type { ConfidenceConf } from "@md-code/utils/evidence/scoring";
import type { Rule } from "eslint";
import type { NormalizedPieceSourceKind } from "@md-code/eslint-plugin/rule/types";

import { KEY_PREFIX } from "../index/spec.js";

/** The namespace of the product under which records, postings and hashes live. */
export const UU_NAMESPACE = "uu";

/** The id of the product's rule inside the plugin. */
export const UU_RULE_ID = "utils-uniqueness";

/** The four comparison categories of UU (§5, weights sum to 1.0). */
export const UU_CATEGORIES = ["signature", "structure", "ast", "control-flow"] as const;
export type UuCategory = (typeof UU_CATEGORIES)[number];

/** The policy of a pair: the four category weights, the rule weights, the one threshold the score is read against and the confidence. */
export interface UuPolicy {
	readonly weights: Readonly<Record<UuCategory, number>>;
	/** Rule name -> weight, used as both scoreWeight and evidenceWeight (§5.0); missing rules default to 1. */
	readonly ruleWeights: Readonly<Record<string, number>>;
	/** The score a pair has to reach to be a finding; a finding is always an error. */
	readonly threshold: number;
	readonly confidence: ConfidenceConf;
	/** Smallest partial duplicate in normal-form nodes (§6 item 11). */
	readonly minPartSize: number;
	/** Minimum Jaccard containment of the records' non-stop key sets for pair selection (§2.4). */
	readonly containmentThreshold: number;
}

/**
 * The default policy — the document's own numbers (§5 "Example 2 (UU)"):
 * weights signature 0.2, structure 0.3, ast 0.3, control-flow 0.2; threshold
 * 0.41; ConfidenceConf { alpha: 2, beta: 1, m: 2.0, penaltyExponent: 1.0, decay: 0.5 }
 * (same as §5 of the main document, same as CU/EU defaults).
 * Rule weights are not listed here: every rule defaults to 1 via the
 * `config.ruleWeights[rule] ?? 1` lookup in the decision-maker, and a run
 * overrides them through its options.
 */
export const UU_DEFAULT_POLICY: UuPolicy = {
	weights: { signature: 0.2, structure: 0.3, ast: 0.3, "control-flow": 0.2 },
	ruleWeights: {},
	threshold: 0.41,
	confidence: { alpha: 2, beta: 1, m: 2.0, penaltyExponent: 1.0, decay: 0.5 },
	minPartSize: 3,
	// Pair selection (Jaccard containment, §2.4): measured on the Jabberwock
	// corpus, the lowest engine-positive pair is 0.1458 (the sheet minimum is
	// `Duplicates/duplicates/ast/mobxActions` at 0.6667). 0.14 keeps every
	// positive: 1 604 506 of 2 562 576 loosest pairs are selected. The
	// containment-coefficient reading was measured too: its threshold that keeps
	// the positives (0.27) selects 2 185 784 — the coefficient admits every small
	// record fully contained in a large one — so the reading stays Jaccard.
	containmentThreshold: 0.14,
};

/**
 * The config a product run carries (`NormalizerTap` / `SagaRulePlugin` generic
 * `TConfig`): the policy of the pair plus the version numbers the layer hashes
 * are computed over (layers.ts).
 */
export interface UuConfig extends UuPolicy {
	readonly normalizeVersion: number;
	readonly framework: string;
	readonly capabilities: readonly string[];
	readonly indexSpecVersion: number;
	readonly dfEpoch: number;
	readonly matchVersion: number;
	readonly filters: readonly string[];
	readonly ignoredMembers: readonly string[];
	/** Path globs (§5 known duplicates): a pair of files on two DIFFERENT globs is a declared pair and the known-duplicates filter refuses it. */
	readonly knownDuplicates: readonly string[];
	/**
	 * Canonical reference folder(s), root-relative POSIX keys (§2.4 orientation):
	 * the canonical code a duplicate is measured against. Empty means UU compares
	 * every selected pair without a canonical reference.
	 */
	readonly utilsFolder: readonly string[];
	readonly policyVersion: number;
	readonly scoringVersion: number;
}

/** The default run constants — the versions, the framework, the capabilities, the df epoch and the gates the four layer hashes are computed over (§3.1). */
export const UU_DEFAULT_CONFIG: Omit<UuConfig, keyof UuPolicy> = {
	// 3: every element of the four views carries its origin (§5.0 «Место
	// наблюдения»): `signature.names` (the codec's declared names), the parallel
	// element lists `astElements.*`, `structureElements`, `stepElements`,
	// `varElements`, and `returnExits` entries with the origin of their return
	// node. The counters are unchanged (L2 reads them).
	normalizeVersion: 3,
	framework: "react",
	capabilities: [],
	indexSpecVersion: 1,
	dfEpoch: 1,
	// 4: every scored observation carries the compared element's name(s) in
	// `correlationKey` (§5.0), so cached blobs from the previous match form are
	// stale and must be recomputed.
	matchVersion: 4,
	filters: [],
	ignoredMembers: [],
	knownDuplicates: [],
	utilsFolder: [],
	policyVersion: 1,
	scoringVersion: SCORING_VERSION,
};

/**
 * The key shapes of the index specification (`index/spec.ts`): the prefixes of
 * the posting/edge keys with their views — the data the L2 layer is hashed over
 * (§3.1: "PostingCSR/EdgeCSR key specification"). No node kind is listed: the
 * `<name>` part of a key comes from the parser's vocabulary through the parser
 * itself (§1.3).
 */
export const UU_CONFIG_KEYS: readonly string[] = [
	`${KEY_PREFIX.sig}:name`,
	`${KEY_PREFIX.sig}:paramType`,
	`${KEY_PREFIX.sig}:returnType`,
	`${KEY_PREFIX.structure}:kind`,
	`${KEY_PREFIX.ast}:call`,
	`${KEY_PREFIX.ast}:operator`,
	`${KEY_PREFIX.ast}:literal`,
	`${KEY_PREFIX.cf}:step`,
];

/** The source kinds the UU tap reads (§2.6 "What the products read"): function bodies only. */
export const UU_READS: readonly NormalizedPieceSourceKind[] = ["function"];

/** The rule's option surface (meta.schema): the policy of the pair and the run constants a run may override. */
export interface UuOptions {
	readonly weights?: Partial<Record<UuCategory, number>>;
	readonly ruleWeights?: Readonly<Record<string, number>>;
	readonly threshold?: number;
	readonly confidence?: Partial<ConfidenceConf>;
	readonly normalizeVersion?: number;
	readonly framework?: string;
	readonly capabilities?: readonly string[];
	readonly indexSpecVersion?: number;
	readonly dfEpoch?: number;
	readonly matchVersion?: number;
	readonly filters?: readonly string[];
	readonly ignoredMembers?: readonly string[];
	readonly knownDuplicates?: readonly string[];
	readonly policyVersion?: number;
	readonly minPartSize?: number;
	readonly containmentThreshold?: number;
	/** Canonical reference folder(s); resolved against the lint root. */
	readonly utilsFolder?: readonly string[];
	/** Explicit tsconfig(s) for this consumer: a path, a list of paths, or `null` (the nearest `tsconfig.json` upward is used). */
	readonly tsconfig?: string | readonly string[] | null;
	/** Output path of the atomic HTML report (default `<cacheDir>/report.html`); `false` disables the HTML report. */
	readonly reportHtmlPath?: string | false;
}

/** One match the matchers produce (§2.3): a matcher returns a match of a pair. */
export interface UuMatch {
	readonly category: string;
	readonly rule: string;
	readonly state: string;
	readonly x?: number;
	readonly correlationKey?: string;
}

/** The rule meta: the JSON Schema of the policy and the message definitions. */
export const UU_META: Rule.RuleMetaData = {
	type: "problem",
	docs: {
		description: "Find duplicate utility functions and report a similarity verdict.",
	},
	messages: {
		duplicate: "`{{app}}` repeats `{{canon}}` — score {{score}} ({{categories}}){{detail}}",
		groupOfDuplicates: "Group of duplicates:{{connections}}",
		duplicatedPart: "`{{app}}` repeats a block of `{{canon}}` — score {{score}} ({{categories}}){{detail}}",
	},
	schema: [
		{
			type: "object",
			properties: {
				weights: {
					type: "object",
					properties: Object.fromEntries(
						UU_CATEGORIES.map((category) => [category, { type: "number" }]),
					),
					additionalProperties: false,
				},
				ruleWeights: {
					type: "object",
					additionalProperties: { type: "number" },
				},
				threshold: { type: "number" },
				confidence: {
					type: "object",
					properties: {
						alpha: { type: "number" },
						beta: { type: "number" },
						m: { type: "number" },
						penaltyExponent: { type: "number" },
						decay: { type: "number" },
					},
					additionalProperties: false,
				},
				normalizeVersion: { type: "number" },
				framework: { type: "string" },
				capabilities: { type: "array", items: { type: "string" } },
				indexSpecVersion: { type: "number" },
				dfEpoch: { type: "number" },
				matchVersion: { type: "number" },
				filters: { type: "array", items: { type: "string" } },
				ignoredMembers: { type: "array", items: { type: "string" } },
				knownDuplicates: { type: "array", items: { type: "string" } },
				policyVersion: { type: "number" },
				minPartSize: { type: "number" },
				containmentThreshold: { type: "number" },
				utilsFolder: { type: "array", items: { type: "string" } },
				tsconfig: {
					anyOf: [{ type: "string" }, { type: "null" }, { type: "array", items: { type: "string" } }],
				},
				reportHtmlPath: {
					anyOf: [{ type: "string" }, { type: "boolean", enum: [false] }],
				},
			},
			additionalProperties: false,
		},
	],
};
