"use strict";

// packages/utils-uniqueness/filter/anonymous.ts — UNARY FILTER #2 (uu-workflow §3.1).
//
// Both functions must be NAMED. An anonymous function (`const f = () => {}` without a
// name, or a function expression assigned to a variable) has no signature identity —
// the pair cannot be signature duplicates. This filter checks that both records have a
// non-empty `signature.declaredName`.

import type { UuRecordForm } from "../normalize/tap.js";

/** The verdict of the anonymous check on one pair. */
export interface AnonymousVerdict {
        /** `true` when both records are named; the pair proceeds. */
        readonly proceed: boolean;
}

/** The small derived fact this filter needs from one record form. */
export interface AnonymousFacts {
        readonly named: boolean;
}

/** Is the record's declared name non-empty? */
export const factsOf = (form: UuRecordForm): AnonymousFacts => ({
        named: form.signature.declaredName.length > 0,
});

/**
 * Are both records named?
 *
 * An anonymous function has no `declaredName`, so its signature is not defined. Refused —
 * §3.1: `anonymous`.
 */
export const testFacts = (
        recordA: AnonymousFacts,
        recordB: AnonymousFacts,
): AnonymousVerdict => {
        if (!recordA.named || !recordB.named) {
                return { proceed: false };
        }
        return { proceed: true };
};

/** Form-level wrapper over `factsOf` + `testFacts` (same predicate). */
export const test = (
        recordA: UuRecordForm,
        recordB: UuRecordForm,
): AnonymousVerdict => testFacts(factsOf(recordA), factsOf(recordB));
