"use strict";

// ── DEEP TYPE COMPARISON ────────────────────────────────────────────────────
//
// One comparator for every place two types are compared: a returned VALUE, a
// parameter's type, a declared return type. The two types arrive as the FLAT
// records `typeNodeOf` (normalizer/extract) builds from the type checker's own
// `Type` — never as a recursive tree. A record is one of:
//
//   { kind: "primitive", name }            string, number, any, unknown, …
//   { kind: "object", name, members }     members = first-level property names
//   { kind: "array", name }               T[] / Array<T> / tuple
//   { kind: "union", name, members }      members = member names (order-free)
//   { kind: "generic", name, args }       args = type-argument names
//   { kind: "fn", name, params, returns } params/returns = name texts
//   { kind: "named", name }               an opaque interface/class reference
//
// The result is 1 (deep-equal), 0.5 (one side is `any`/`unknown`, so nothing can
// be confirmed or refuted) or 0 (different). A name where a tree used to be
// compares by name — a collapsed type is still a comparable answer, and the form
// stays plain data.

const Same = 1;
const Weak = 0.5;
const None = 0;

/** One flat type record as `typeNodeOf` writes it: a kind, a name, and the names of its parts. */
interface TypeRecord {
	readonly kind?: string;
	readonly name?: string;
	readonly members?: readonly unknown[];
	readonly args?: readonly unknown[];
	readonly params?: readonly unknown[];
	readonly returns?: unknown;
}

/** `any`/`unknown` on either side leaves the shape unconfirmed: a weak match. */
const isOpaque = (node: TypeRecord): boolean => node.kind === "primitive" && (node.name === "any" || node.name === "unknown");

/** Two name-lists compare equal when they carry the same names, in order. */
const namesEqual = (left: readonly unknown[] | undefined, right: readonly unknown[] | undefined): boolean => {
	const a = (left ?? []).map((name) => String(name ?? ""));
	const b = (right ?? []).map((name) => String(name ?? ""));
	if (a.length !== b.length) return false;

	return a.every((name, at) => name === b[at]);
};

/** Two name-lists compare equal when they carry the same names, order ignored. */
const namesUnorderedEqual = (left: readonly unknown[] | undefined, right: readonly unknown[] | undefined): boolean => {
	const a = (left ?? []).map((name) => String(name ?? ""));
	const b = (right ?? []).map((name) => String(name ?? ""));
	if (a.length !== b.length) return false;

	const remaining = [...b];
	for (const name of a) {
		const at = remaining.indexOf(name);
		if (at < 0) return false;

		remaining.splice(at, 1);
	}

	return true;
};

/**
 * Deep comparison of two flat type records → 1 | 0.5 | 0.
 *
 * An object NEVER matches an array or a primitive: the checker says which shape a
 * value is, and two different shapes are two different values.
 */
const compareObjects = (left: TypeRecord, right: TypeRecord): number => {
	if (!left && !right) return Same;
	if (!left || !right) return None;
	// `any`/`unknown` cannot confirm or refute a shape. When BOTH sides are the same
	// opaque type they are trivially equal (`unknown` matches `unknown`); when one
	// side is opaque the shape is unconfirmed, so the match is weak.
	const leftOpaque = isOpaque(left);
	const rightOpaque = isOpaque(right);
	if (leftOpaque && rightOpaque) return left.name === right.name ? Same : Weak;
	if (leftOpaque || rightOpaque) return Weak;

	const leftKind = left.kind ?? "named";
	const rightKind = right.kind ?? "named";
	if (leftKind !== rightKind) return None;

	switch (leftKind) {
		case "primitive":
			return left.name === right.name ? Same : None;
		case "named":
			// An opaque reference compares by name, case-insensitively (a type and
			// its spelling share a name).
			return String(left.name).toLowerCase() === String(right.name).toLowerCase() ? Same : None;
		case "object":
			// An extra (or missing) property on either side is a different shape.
			return namesEqual(left.members, right.members) ? Same : None;
		case "array":
			// The element is erased to the container's name; two arrays of the same
			// name are the same shape.
			return String(left.name).toLowerCase() === String(right.name).toLowerCase() ? Same : None;
		case "union":
			// A union matches another when every member has a counterpart and vice
			// versa — the ORDER of a union means nothing.
			return namesUnorderedEqual(left.members, right.members) ? Same : None;
		case "generic":
			if (String(left.name).toLowerCase() !== String(right.name).toLowerCase()) return None;

			return namesEqual(left.args, right.args) ? Same : None;
		case "fn":
			return namesEqual(left.params, right.params) && String(left.returns ?? "") === String(right.returns ?? "") ? Same : None;
		default:
			return None;
	}
};

export { compareObjects };
