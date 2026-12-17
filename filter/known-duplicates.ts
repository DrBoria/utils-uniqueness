"use strict";

// `knownDuplicates: [["globA", "globB"], …]` lists pairs of file sets whose
// duplication is known by construction. Only the two sides of a listed pair are
// excused from each other; every other pair is still compared.

import { isKnownDuplicate } from "@md-code/utils-uniqueness/config/paths";
import type { Pair } from "./index";

export const name = "known-duplicate";

export const test = (pair: Pair, knownDuplicates: readonly (readonly string[])[]): string | null =>
	isKnownDuplicate(pair.app.path, pair.canon.path, knownDuplicates)
		? `${pair.app.path} and ${pair.canon.path} are declared known duplicates`
		: null;
