"use strict";

// THE RECORD TYPES of this product's normalizer: the raw function record the
// parser writes, and the normalized file data the workflow reads back. Every
// type the four matcher groups and the page read lives here, so the parser, the
// candidate builder and the workflow name the shape in ONE place.

import type { Candidate } from "@md-code/utils-uniqueness/normalizer/candidate";

/** One parameter of a discovered function, as the signature group reads it. */
export type ParamDescriptor = {
	readonly name: string;
	readonly type: string;
	readonly typeNode: unknown;
	readonly hasDefault: boolean;
	readonly isRest: boolean;
	readonly isOptional: boolean;
	readonly line: number | null;
	readonly column: number | null;
};

/** One name a declaration introduces: its own name, a parameter, a body declaration. */
export type SiteDescriptor = {
	readonly name: string;
	readonly kind: string;
	readonly label: string;
	readonly line: number | null;
	readonly column: number | null;
};

/** One function, ready to become a candidate: the raw record every matcher group reads. */
export type FunctionDescriptor = {
	readonly name: string;
	readonly line: number;
	readonly endLine: number;
	readonly column: number;
	readonly params: readonly ParamDescriptor[];
	readonly declaredSites: readonly SiteDescriptor[];
	readonly nameSite: { readonly name: string; readonly line: number; readonly column: number } | null;
	readonly returnType: string;
	readonly returnTypeNode: unknown;
	readonly typeParams: readonly string[];
	readonly returnValues: readonly unknown[];
	readonly flags: { readonly async: boolean; readonly generator: boolean };
	readonly bodyTree: unknown;
	readonly rawText: string;
	/** Whether the candidate is a sub-block of a larger one (§3.2 channel B). */
	readonly partial?: boolean;
};

/** One file's normalized data: the path, the source the controller read, and every comparable function in it. */
export interface NormalizedFileData {
	readonly path: string;
	readonly text: string;
	readonly functions: readonly Candidate[];
}

export { type Candidate };