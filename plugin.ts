"use strict";

// packages/utils-uniqueness/plugin.ts — the UU product's self-description
// (§1.4, step 2: "the product describes itself"): the namespace, the rule meta,
// `compileConfig` (config + the shared L1 payload + the namespace layer hashes
// + the normalizer tap) and `runSaga`. Same shape as the other three products:
// one plugin, four namespaces, one core (@md-code/eslint-plugin).
//
// The normalizer tap and the saga are placeholders until the stages land: the
// tap returns no records and the saga returns no diagnostics; the layer hashes
// (L2..L4 through `uuLayerHashes`, L1 through `uuNormalizeLayerPayload`) are
// already computed here over the product's own constants (the defaults in
// schema.ts, the key specification in index/spec.ts).

import type { SagaOutput, SagaRulePlugin, SagaStreamContext } from "@md-code/eslint-plugin/rule/types";
import { matchPairsInBatches } from "@md-code/eslint-plugin/rule/pair-matching";
import { forEachRecord } from "@md-code/eslint-plugin/rule/record-stream";
import { folderLayerOf, folderScanRoots, normalizeFolders } from "@md-code/eslint-plugin/paths";
import { postingRecordIds } from "@md-code/utils/csr";
import { pairsFromIndex } from "@md-code/utils/csr/pair-selection";
import type { SelectedPair } from "@md-code/utils/csr/pair-selection";

import {
	UU_CONFIG_KEYS,
	UU_DEFAULT_CONFIG,
	UU_DEFAULT_POLICY,
	UU_META,
	UU_NAMESPACE
	
	
} from "./config/schema.js";
import type {UuConfig, UuOptions} from "./config/schema.js";
import { uuLayerHashes, uuNormalizeLayerPayload } from "./config/layers.js";
import { uuNormalizerTap } from "./normalize/tap.js";
import type { UuRecordForm } from "./normalize/tap.js";
import { uuPostingsOfForm } from "./normalize/keys.js";
import * as noStructureFilter from "./filter/no-structure.js";
import * as anonymousFilter from "./filter/anonymous.js";
import * as usagesFilter from "./filter/usages.js";
import * as knownDuplicatesFilter from "./filter/known-duplicates.js";
import * as sharedUsagesFilter from "./filter/shared-usages.js";
import * as ownerPartFilter from "./filter/owner-part.js";
import { decideUu, verdictsOf } from "./decision-maker/decide.js";
import { formatUuReport } from "./report/format.js";
import { renderReportHtml } from "@md-code/utils-uniqueness/report/page";
import { registerReportPageRenderer } from "@md-code/eslint-plugin/report/html";

const uuOptionsOf = (options: readonly UuOptions[]): UuOptions => {
	const first = options[0];
	return first === undefined ? {} : first;
};

const UU_HTML_VIEW_MODULE = "@md-code/utils-uniqueness/report/page";

registerReportPageRenderer(UU_HTML_VIEW_MODULE, (_viewModule, payload) => renderReportHtml(payload));

const uuConfigOf = (options: readonly UuOptions[], rootDir: string): UuConfig => {
	const raw = uuOptionsOf(options);
	const threshold = raw.threshold ?? UU_DEFAULT_POLICY.threshold;
	return {
		weights: { ...UU_DEFAULT_POLICY.weights, ...raw.weights },
		ruleWeights: { ...UU_DEFAULT_POLICY.ruleWeights, ...raw.ruleWeights },
		threshold,
		confidence: { ...UU_DEFAULT_POLICY.confidence, ...raw.confidence },
		normalizeVersion: raw.normalizeVersion ?? UU_DEFAULT_CONFIG.normalizeVersion,
		framework: raw.framework ?? UU_DEFAULT_CONFIG.framework,
		capabilities: raw.capabilities ?? UU_DEFAULT_CONFIG.capabilities,
		indexSpecVersion: raw.indexSpecVersion ?? UU_DEFAULT_CONFIG.indexSpecVersion,
		dfEpoch: raw.dfEpoch ?? UU_DEFAULT_CONFIG.dfEpoch,
		matchVersion: raw.matchVersion ?? UU_DEFAULT_CONFIG.matchVersion,
		filters: raw.filters ?? UU_DEFAULT_CONFIG.filters,
		ignoredMembers: raw.ignoredMembers ?? UU_DEFAULT_CONFIG.ignoredMembers,
		knownDuplicates: raw.knownDuplicates ?? UU_DEFAULT_CONFIG.knownDuplicates,
		utilsFolder: normalizeFolders(rootDir, raw.utilsFolder ?? UU_DEFAULT_CONFIG.utilsFolder),
		policyVersion: raw.policyVersion ?? UU_DEFAULT_CONFIG.policyVersion,
		minPartSize: raw.minPartSize ?? UU_DEFAULT_POLICY.minPartSize,
		containmentThreshold: raw.containmentThreshold ?? UU_DEFAULT_POLICY.containmentThreshold,
		scoringVersion: UU_DEFAULT_CONFIG.scoringVersion,
	};
};

const uuPayloadOf = (config: UuConfig) => ({
	normalizeVersion: config.normalizeVersion,
	framework: config.framework,
	capabilities: config.capabilities,
	indexSpecVersion: config.indexSpecVersion,
	keySpec: UU_CONFIG_KEYS,
	dfEpoch: config.dfEpoch,
	matchVersion: config.matchVersion,
	filters: config.filters,
	ignoredMembers: config.ignoredMembers,
	knownDuplicates: config.knownDuplicates,
	utilsFolder: config.utilsFolder,
	policyVersion: config.policyVersion,
	weights: config.weights,
	ruleWeights: config.ruleWeights,
	threshold: config.threshold,
	confidence: config.confidence,
	minPartSize: config.minPartSize,
	containmentThreshold: config.containmentThreshold,
});

export const uuPlugin: SagaRulePlugin<UuOptions, UuConfig> = {
	namespace: UU_NAMESPACE,
	meta: UU_META,
	htmlViewModule: UU_HTML_VIEW_MODULE,
	compileConfig: (options, _settings, rootDir) => {
		const config = uuConfigOf(options, rootDir);
		return {
			config,
			tsconfig: uuOptionsOf(options).tsconfig ?? null,
			layers: uuLayerHashes(uuPayloadOf(config)),
			normalizeLayer: uuNormalizeLayerPayload(uuPayloadOf(config)),
			normalizerTap: {
				namespace: UU_NAMESPACE,
				needsTypeChecker: true,
				extract: (file, checker, config, resolutions) => uuNormalizerTap.extract(file, checker, config, resolutions),
			},
			reindexFromStream1: (_recordId: number, form: unknown, runConfig: UuConfig) =>
				uuPostingsOfForm(form, runConfig),
			// Canonical folder options that escape the lint root join the scan scope
			// as absolute scan roots; inside-root folders add nothing.
			scanRoots: folderScanRoots(rootDir, config.utilsFolder ?? []),
		};
	},
	runSaga: (stream: SagaStreamContext<UuConfig>): SagaOutput => {
		const pairs = runUuFilterStage(stream);
		stream.addDerivedKeys([]);
		const { matchesDelta, freshMatches } = matchPairsInBatches(
			stream,
			pairs,
			"@md-code/utils-uniqueness/matcher/run",
			"runUuMatcher",
		);
		// The decision-maker reads the fresh payloads of this run and, for a cached
		// match, the cache row of that pair (§1.4 step 6).
		const decideCount = { value: 0 };
		const { verdicts, findings } = decideUu(stream, pairs, decideCount, freshMatches);
		const { diagnostics, htmlPayload } = formatUuReport(stream, findings, freshMatches);
		return { matchesDelta, verdictsDelta: verdictsOf(verdicts), diagnostics, htmlPayload };
	},
};
/**
 * The canonical-folder orientation of one selected pair (§2.4): the oriented
 * pair carries `a` = app (the side that may duplicate) and `b` = canon (the
 * canonical reference the duplicate is measured against).
 *
 * With no canonical folder declared (`utilsFolder` empty) the pair stays
 * unchanged — UU compares every selected pair. With folders declared:
 * - a record outside every folder (layer -1) is the app, the record inside is
 *   the canon;
 * - two records on different canonical layers: the higher layer index (the
 *   inner folder) is the app, the lower one the canon.
 *
 * `null` drops the pair: one record has no metadata, or both records sit
 * outside every folder / on the very same canonical layer — a record is never
 * a duplicate of another record on its own layer.
 */
const orientedPairOf = (
	stream: SagaStreamContext<UuConfig>,
	pair: SelectedPair,
): SelectedPair | null => {
	const folder = stream.config.utilsFolder;
	if (folder.length === 0) return pair;
	const metaA = stream.recordMeta(pair.a);
	const metaB = stream.recordMeta(pair.b);
	if (metaA === null || metaB === null) return null;
	const layerA = folderLayerOf(metaA.fileKey, folder);
	const layerB = folderLayerOf(metaB.fileKey, folder);
	if (layerA === layerB) return null;
	if (layerA === -1) return { a: pair.a, b: pair.b };
	if (layerB === -1) return { a: pair.b, b: pair.a };
	return layerA > layerB ? { a: pair.a, b: pair.b } : { a: pair.b, b: pair.a };
};

/**
 * The filter stage of the UU product: selected pairs over the posting index, then
 * the UU filters, in the order `uu-workflow.md` §3.1 lists them.
 *
 * - `pairsFromIndex` builds the pairs over the shared `PostingCsrView` (§2.4:
 *   a pair is selected by containment — the share of shared non-stop keys
 *   reaches `containmentThreshold`; the records of a key's posting block
 *   combine inside the block and stop keys are skipped). The selection takes
 *   the records of the changed files (`changedRecordIds`); on a cold run
 *   (empty set) it selects over every record the index holds.
 * - `noStructure` / `anonymous` need small facts of the record FORM: one stream-1
 *   pass reads each record once, keeps `{ hasStructure }` / `{ named }` facts and
 *   releases the form before the pair loop.
 * - `usages` / `sharedUsages` read the shared `EdgeCSR` (`call` / `import`).
 * - `ownerPart` refuses a pair when one record is nested inside the other: the
 *   core record metadata carries each record's parent (`parentRecordId`), and the
 *   parent chain decides part-of (§3.1: 302 is not a part of 301).
 * - `knownDuplicates` refuses a config-declared pair.
 *
 * The surviving pairs are the input of the matcher stage; they are returned so the
 * caller can wire the next slice without re-running the selection.
 */
const runUuFilterStage = (
	stream: SagaStreamContext<UuConfig>,
): SelectedPair[] => {
	// The two form-carrying filters read only small facts from each record: read
	// every record once, keep the facts keyed by record id, release the form.
	const structureFacts = new Map<number, noStructureFilter.NoStructureFacts>();
	const nameFacts = new Map<number, anonymousFilter.AnonymousFacts>();
	forEachRecord<UuConfig, UuRecordForm>(stream, postingRecordIds(stream.postings), (recordId, form) => {
		structureFacts.set(recordId, noStructureFilter.factsOf(form));
		nameFacts.set(recordId, anonymousFilter.factsOf(form));
	});

	const pairs = pairsFromIndex(stream.postings, {
		recordIdsRestriction: stream.changedRecordIds,
		containmentThreshold: stream.config.containmentThreshold,
	});
	const surviving: SelectedPair[] = [];
	for (const pair of pairs) {
		// canonical-folder orientation (§2.4): app (a) and canon (b) fixed before
		// the filters; a pair with no canonical position is dropped here.
		const oriented = orientedPairOf(stream, pair);
		if (oriented === null) continue;
		// A record whose blob is absent has no facts — the pair cannot be judged.
		const factsA = structureFacts.get(oriented.a);
		const factsB = structureFacts.get(oriented.b);
		const namesA = nameFacts.get(oriented.a);
		const namesB = nameFacts.get(oriented.b);
		if (factsA === undefined || factsB === undefined || namesA === undefined || namesB === undefined) continue;
		// no-structure: both records must carry a structure.
		if (!noStructureFilter.testFacts(factsA, factsB).proceed) continue;
		// anonymous: both records must be named.
		if (!anonymousFilter.testFacts(namesA, namesB).proceed) continue;
		// usages: neither record calls the other (call chain → refused).
		if (!usagesFilter.test(stream.recordMeta, oriented.a, oriented.b, stream.edges).proceed) continue;
		// owner-part: one record nested inside the other (parent chain) → refused.
		if (!ownerPartFilter.test(stream.recordMeta, oriented.a, oriented.b).proceed) continue;
		// known-duplicates: a config-declared pair (two different globs) is already
		// decided → refused.
		if (
			!knownDuplicatesFilter
				.test(stream.recordMeta, oriented.a, oriented.b, stream.config.knownDuplicates)
				.proceed
		) continue;
		// shared-usages: no shared imported subtree that would explain the similarity.
		if (!sharedUsagesFilter.test(stream.recordMeta, oriented.a, oriented.b, stream.edges).proceed) continue;
		surviving.push(oriented);
	}
	return surviving;
};

export type { UuConfig, UuOptions };
