"use strict";

// A body with almost no structure (a bare return / passthrough) is not a
// meaningful duplication target.

import { CODE } from "@md-code/utils-uniqueness/constants";
import { MIN_STRUCTURE_NODES } from "@md-code/utils-uniqueness/config/defaults";
import type { Pair } from "./index";

export const name = "drop-no-structure";

export const test = (pair: Pair): { readonly code: string; readonly params: Record<string, unknown> } | null => {
	const app = pair.app;
	if (app.nodes >= MIN_STRUCTURE_NODES || app.structure.present) return null;

	return { code: CODE.TrivialBody, params: { name: app.name, nodes: app.nodes } };
};
