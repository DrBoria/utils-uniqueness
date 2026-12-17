"use strict";

// If the candidate already calls the canonical function (or vice versa), the
// relationship is composition, not duplication.

import { CODE } from "@md-code/utils-uniqueness/constants";
import type { Pair } from "./index";

export const name = "drop-usages";

export const test = (pair: Pair): { readonly code: string; readonly params: Record<string, unknown> } | null => {
	const appCalls = new Set(Object.keys(pair.app.calls ?? {}));
	const canonCalls = new Set(Object.keys(pair.canon.calls ?? {}));
	if (appCalls.has(pair.canon.name)) return { code: CODE.Composition, params: { local: pair.app.name, other: pair.canon.name } };
	if (canonCalls.has(pair.app.name)) return { code: CODE.CompositionReverse, params: { local: pair.app.name, other: pair.canon.name } };

	return null;
};
