"use strict";

// packages/utils-uniqueness/filter/shared-usages.ts — PAIR FILTER #2 (uu-workflow §3.1).
//
// There is no common imported subtree that would explain the similarity. Two functions
// that import the same module are not necessarily duplicates — they may share a library.
// This filter reads EdgeCSR for `import` relations: if both records' files import the
// same module, the pair is refused (or accepted, depending on the threshold — here we
// accept when there is NO shared import, because a shared import suggests a common library,
// not a duplicate).
//
// The §5 worked example: `calcScoreA` and `calcScoreB` — if both imported `lodash`, the
// pair might be refused (they share a library). But if they import nothing in common, the
// pair proceeds.

import type { EdgeCsrView } from "@md-code/utils/csr";
import { edgesFrom  } from "@md-code/utils/csr/edge-walk";
import type {ForwardEdge} from "@md-code/utils/csr/edge-walk";
import type { RecordMetaLookup } from "@md-code/eslint-plugin/rule/types";
import { relationCodeOfName } from "@md-code/eslint-plugin/rule/relation-codes";

/** The verdict of the shared-usages check on one pair. */
export interface SharedUsagesVerdict {
        /** `true` when the pair has NO shared imported subtree; the pair proceeds. */
        readonly proceed: boolean;
        /** The shared imported targets, if any (evidence of a common library). */
        readonly sharedImports: readonly string[];
}

/** The relation code of `import` (§4.3). */
export const IMPORT_CODE = relationCodeOfName("import");

/**
 * Do the two records share an imported subtree?
 *
 * Reads the shared `edges` view. Both records' files must have an `import` edge to the
 * same target. When true, the pair is refused — the shared import suggests a common
 * library, not a duplicate.
 *
 * `recordMeta` answers the canonical file key and the file id of each record; an
 * edge to an outside-repository target (`dst_file_id = null`) joins no node, so
 * it is matched by `target` string only (§1.3).
 */
export const test = (
        recordMeta: RecordMetaLookup,
        recordA: number,
        recordB: number,
        edges: EdgeCsrView,
): SharedUsagesVerdict => {
        const metaA = recordMeta(recordA);
        const metaB = recordMeta(recordB);
        if (metaA === null || metaB === null) {
                return { proceed: true, sharedImports: [] };
        }
        const importsA = new Set(importsOf(edges, metaA.fileId));
        const importsB = new Set(importsOf(edges, metaB.fileId));
        const shared: string[] = [];
        for (const target of importsA) {
                if (importsB.has(target)) shared.push(target);
        }
        if (shared.length > 0) {
                shared.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
                return { proceed: false, sharedImports: shared };
        }
        return { proceed: true, sharedImports: [] };
};

/**
 * The target symbols of a file's `import` edges.
 *
 * Walks the forward edges, filtering for `import` relation. The target is the interned
 * `<module>#<symbol>` string (§1.3) or a global/package target (`global#<name>`,
 * `node_modules/<pkg>/<sub>`).
 */
const importsOf = (edges: EdgeCsrView, fileId: number): readonly string[] =>
        edgesFrom(edges, fileId).filter(isImport).map(targetOf);

/** Is this edge an `import`? */
const isImport = (edge: ForwardEdge): boolean => edge.edgeKind === IMPORT_CODE;

/** The interned target symbol of an edge. */
const targetOf = (edge: ForwardEdge): string => edge.target;
