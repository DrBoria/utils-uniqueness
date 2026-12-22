"use strict";

// packages/utils-uniqueness/filter/no-structure.ts — UNARY FILTER #1 (uu-workflow §3.1).
//
// Both records must carry a structure (`structure.present`). A function with no body,
// or a record that is not a function, has no structure — the pair cannot be a
// structural duplicate. This filter checks that both records have `structure` keys
// (category `structure` in `SpecCategory`).

import type { UuRecordForm } from "../normalize/tap.js";

/** The verdict of the no-structure check on one pair. */
export interface NoStructureVerdict {
        /** `true` when both records carry structure; the pair proceeds. */
        readonly proceed: boolean;
}

/** The small derived fact this filter needs from one record form. */
export interface NoStructureFacts {
        readonly hasStructure: boolean;
}

/** Does the record carry any `structure` key? */
export const factsOf = (form: UuRecordForm): NoStructureFacts => ({
        hasStructure: Object.keys(form.structure).length > 0,
});

/**
 * Do both records carry structure?
 *
 * A record without structure is not a function (or the function has no body), so
 * the pair cannot be a structural duplicate. Refused — §3.1: `no-structure`.
 */
export const testFacts = (
        recordA: NoStructureFacts,
        recordB: NoStructureFacts,
): NoStructureVerdict => {
        if (!recordA.hasStructure || !recordB.hasStructure) {
                return { proceed: false };
        }
        return { proceed: true };
};

/** Form-level wrapper over `factsOf` + `testFacts` (same predicate). */
export const test = (
        recordA: UuRecordForm,
        recordB: UuRecordForm,
): NoStructureVerdict => testFacts(factsOf(recordA), factsOf(recordB));
