"use strict";

// packages/utils-uniqueness/filter/owner-part.ts — PAIR FILTER #3 (uu-workflow §3.1).
//
// Record 302 is NOT a part of record 301. When one function is defined inside
// another (a nested function, a closure), they are not duplicates — the inner
// function is a part of the outer one. The core record metadata carries each
// record's `parent_record_id` (nullable, `records.parent_record_id`, §2.1); the
// ancestry is the parent chain the walk follows. The pair is refused when one
// record's ancestry contains the other: `calcScore` and a helper defined inside
// it — the helper is a part, not a duplicate (§5).
//
// The walk is bounded by a visited set: a cycle (impossible in a real record
// tree, defensive only) stops at the record it has already visited.

import type { RecordMetaLookup } from "@md-code/eslint-plugin/rule/types";

/** The verdict of the owner-part check on one pair. */
export interface OwnerPartVerdict {
        /** `true` when neither record is a part of the other; the pair proceeds. */
        readonly proceed: boolean;
}

/**
 * Is one record a part of the other?
 *
 * Walks the parent chain of each record (`RecordMetaLookup.parentRecordId`, §2.1
 * `records.parent_record_id`) and looks for the other record: when 302 defines a
 * nested function inside 301, 301 is an ancestor of 302 and the pair is refused.
 * A record with no reachable parent chain proceeds.
 */
export const test = (
        recordMeta: RecordMetaLookup,
        recordA: number,
        recordB: number,
): OwnerPartVerdict => {
        const metaA = recordMeta(recordA);
        const metaB = recordMeta(recordB);
        if (metaA === null || metaB === null) return { proceed: true };
        // Is B in the ancestry of A? The visited set stops a defensive cycle.
        const visitedA = new Set<number>([recordA]);
        for (let parent = metaA.parentRecordId; parent !== null; ) {
                if (parent === recordB) return { proceed: false };
                if (visitedA.has(parent)) return { proceed: true };
                visitedA.add(parent);
                const parentMeta = recordMeta(parent);
                if (parentMeta === null) return { proceed: true };
                parent = parentMeta.parentRecordId;
        }
        // Is A in the ancestry of B? (either direction refuses the pair)
        const visitedB = new Set<number>([recordB]);
        for (let parent = metaB.parentRecordId; parent !== null; ) {
                if (parent === recordA) return { proceed: false };
                if (visitedB.has(parent)) return { proceed: true };
                visitedB.add(parent);
                const parentMeta = recordMeta(parent);
                if (parentMeta === null) return { proceed: true };
                parent = parentMeta.parentRecordId;
        }
        return { proceed: true };
};