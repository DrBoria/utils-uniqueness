"use strict";

import { ANONYMOUS_MARKER, CODE, FILTER } from "@md-code/utils-uniqueness/constants";

// A callback body has no name of its own (`useMode#anon@12`): nothing can call
// it, so "reuse the canonical util here" is not a repair anyone can make. The
// finding belongs to the function that owns the callback, not to the arrow.
//
// The filter states a CODE, not a sentence: the wording lives in
// `report/errorTypes/codes`, so every surface dismisses the pair the same way.
const test = (match) => {
	const name = String(match.app?.name ?? "");
	if (!name.includes(ANONYMOUS_MARKER)) return null;

	return { code: CODE.AnonymousBody, params: { name } };
};

export const name = FILTER.DropAnonymous;
export { test };
