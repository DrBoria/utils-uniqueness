"use strict";

// A callback body has no name of its own (`useMode#anon@12`): nothing can call
// it, so "reuse the canonical util here" is not a repair anyone can make.

import { ANONYMOUS_MARKER, CODE } from "@md-code/utils-uniqueness/constants";
import type { Pair } from "./index";

export const name = "drop-anonymous";

export const test = (pair: Pair): { readonly code: string; readonly params: Record<string, unknown> } | null => {
	const name = String(pair.app.name ?? "");
	if (!name.includes(ANONYMOUS_MARKER)) return null;

	return { code: CODE.AnonymousBody, params: { name } };
};
