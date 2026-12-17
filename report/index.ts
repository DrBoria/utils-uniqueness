"use strict";

// THE REPORT (uu's View): its matches, its group messages, its page and the
// words its panels use. The ESLint frame and console output come from the
// shared plugin; this folder says only what uu matched.

export { entityIdOf, groupMatches, matchesOfDecisions, pairIdOf, pairMatches } from "./match";
export type { GroupMatch, GroupRecord } from "./match";
export { writePage } from "./page";
export type { PageInput } from "./page";
