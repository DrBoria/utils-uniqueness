"use strict";

// drop-shared-usages — §5.5 Stупень 2, the pairwise reason the document names
// `same-import`: when what the two bodies hold in common IS the declarations they
// both merely USE, the similarity is a shared dependency, never a copy of one
// another's code.
//
// WHY A FILTER AND NOT A WEIGHT (§5.5): the pair is refused strictly by the
// metadata the form carries — the usages each side resolved through the checker —
// before any matcher runs, and it is listed under `Filtered` on the page. No
// threshold, no weight and no rubric changes for it. The matchers do not learn
// names for it.
//
// THE QUESTION IT ANSWERS (§2.3 names `usages` a uu feature). `usages` resolves
// every call target and JSX tag to the declaration behind it, as a key of kind
// `workspace` (a declaration in this repository), `package` (one an installed
// module exports) or `builtin` (the language's own). A pair's shared vocabulary is
// the set of those declarations BOTH sides name. When the WHOLE of it is made of
// FOREIGN declarations — one imported helper, one package function — both sides
// are USING one declaration that lives outside the two bodies; the copies they
// could be differ in everything they WRITE, and the matcher's named leaves say
// exactly that.
//
// WHY NOT A BUILT-IN. Every copy of a util calls the same `Array` methods —
// `filter`, `map`, `reverse`, `Object.keys` — so a shared built-in is a habit of
// the language, not a use of somebody else's code. Refusing a pair on it would
// refuse the real copies too: `Object.keys` + `.sort` is the shape of a true
// duplicate and of its rewritten twin alike. A built-in NEVER refuses a pair.

import { usageKey } from "@md-code/utils-uniqueness/normalizer/usage";
import { CODE } from "@md-code/utils-uniqueness/constants";
import type { Candidate } from "@md-code/utils-uniqueness/normalizer/candidate";
import type { Pair } from "./index";

export const name = "drop-shared-usages";

/** The declaration key a language habit carries before its first `:`. */
const BUILTIN_KEY = "builtin:";

/** The declarations one side resolves its call targets to, as the keys they agree under. */
const usageKeysOf = (candidate: Candidate): readonly string[] =>
	(candidate.usages ?? [])
		.map((usage) => usageKey(usage))
		.filter((key): key is string => key !== null && key !== undefined);

/** Every declaration a side DECLARES: names in the base position and parameter slots. */
const ownKeysOf = (candidate: Candidate): ReadonlySet<string> => {
	const names = new Set<string>();
	const add = (value: unknown): void => {
		const text = String(value ?? "").trim();
		if (text !== "") names.add(text);
	};

	add(candidate.name.split("#")[0]);
	for (const site of candidate.signature?.params ?? []) add(site.name);
	for (const site of candidate.signature?.typeParams ?? []) add(site);

	return new Set(usageKeysOf(candidate).filter((key) => names.has(key.slice(key.lastIndexOf("#") + 1))));
};

/** The declaration keys BOTH sides name, in the order the application side lists them. */
const sharedKeysOf = (app: Candidate, canon: Candidate): readonly string[] => {
	const other = new Set(usageKeysOf(canon));

	return usageKeysOf(app).filter((key) => other.has(key));
};

/** Whether a shared key names a declaration foreign to that side: not imported in, not declared. */
const foreignOf = (key: string, own: ReadonlySet<string>): boolean => !own.has(key);

/**
 * The pair the matchers may never read: both sides use one declaration that lives
 * outside the two bodies, and that declaration is the whole of what they hold in
 * common. The sentence names the two functions and the shared declaration.
 */
export const test = (pair: Pair): { readonly code: string; readonly params: Record<string, unknown> } | null => {
	const foreignShared = sharedKeysOf(pair.app, pair.canon)
		.filter((key) => !key.startsWith(BUILTIN_KEY));
	if (foreignShared.length === 0) return null;

	const own = new Set([...ownKeysOf(pair.app), ...ownKeysOf(pair.canon)]);
	const foreign = foreignShared.filter((key) => foreignOf(key, own));
	if (foreign.length !== foreignShared.length) return null;

	const first = foreignShared[0].slice(foreignShared[0].indexOf(":") + 1);
	const label = first.includes("#") ? first.slice(first.indexOf("#") + 1) : first;

	return { code: CODE.SharedUsage, params: { local: pair.app.name, other: pair.canon.name, shared: label } };
};
