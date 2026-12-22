"use strict";

// packages/utils-uniqueness/filter/usages.ts — UNARY FILTER #3 (uu-workflow §3.1).
//
// The relation vocabulary is the language's, one for every product (§4.3): the
// filter names the relations it reads once, through the core's `relationCodeOfName`,
// and decodes a found edge with the core's `relationKindOf` — there is no local
// list of edge names and no second reverse mapping.
//
// Neither record is a usage of the other. When one function calls the other, they are
// not duplicates — they are a call chain. This filter reads EdgeCSR for the `call`
// relation only: if one record's file calls the other's file, the pair is refused.
// A shared module import belongs to `shared-usages`, a different filter (uu-workflow
// §3.1).
//
// The §5 worked example: `calcScoreA` and `calcScoreB` — if one called the other, the
// pair would be refused (they are not duplicates, they are a call chain).

import type { EdgeCsrView } from "@md-code/utils/csr";
import { edgesFrom } from "@md-code/utils/csr/edge-walk";
import type { RecordMetaLookup } from "@md-code/eslint-plugin/rule/types";
import { relationCodeOfName } from "@md-code/eslint-plugin/rule/relation-codes";

/** The verdict of the usages check on one pair. */
export interface UsagesVerdict {
	/** `true` when neither record uses the other; the pair proceeds. */
	readonly proceed: boolean;
}

/** The relation code of `call` (§4.3). */
export const CALL_CODE = relationCodeOfName("call");

/**
 * Does one record use the other?
 *
 * Reads the shared `edges` view. One record's file must have a `call` edge to the
 * other's file. When true, the pair is refused — they are not duplicates, they are a
 * call chain.
 *
 * `recordMeta` answers the canonical file key and the file id of each record; an
 * edge to an outside-repository target (`dst_file_id = null`) joins no node, so it
 * is matched by `target` string only (§1.3).
 */
export const test = (
	recordMeta: RecordMetaLookup,
	recordA: number,
	recordB: number,
	edges: EdgeCsrView,
): UsagesVerdict => {
	const metaA = recordMeta(recordA);
	const metaB = recordMeta(recordB);
	if (metaA === null || metaB === null) {
		return { proceed: true };
	}
	if (usesFile(edges, metaA.fileId, metaB.fileId) || usesFile(edges, metaB.fileId, metaA.fileId)) {
		return { proceed: false };
	}
	return { proceed: true };
};

/**
 * Does the file `srcFileId` call the file `dstFileId`?
 *
 * Walks the forward edges of the source file, looking for a `call` edge whose
 * target file is the destination file.
 */
const usesFile = (
	edges: EdgeCsrView,
	srcFileId: number,
	dstFileId: number,
): boolean => {
	const outgoing = edgesFrom(edges, srcFileId);
	return outgoing.some((edge) => edge.edgeKind === CALL_CODE && edge.dstNodeId === dstFileId);
};
