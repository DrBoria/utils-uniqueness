"use strict";

// packages/utils-uniqueness/index/records.ts — the record shapes of the UU
// product: what `EmittedRecord.stream1Form` holds and what the matchers read.
//
// The type is the product's own (`UuRecordForm`); the shared `EmittedRecord`
// from `@md-code/eslint-plugin/rule/types` carries it as `stream1Form: unknown`
// — the one field where products differ (§1.4). The view names are the four
// categories of §4.1–4.4; the multisets are keyed by names that come from the
// parser's vocabulary through the parser itself.

import type { EmittedRecord } from "@md-code/eslint-plugin/rule/types";

/** The four views of one function's record (uu-workflow 2.2). */
export interface UuViews {
	readonly signature: {
		readonly declaredName: string;
		readonly paramTypes: readonly string[];
		readonly returnType: string;
	};
	readonly structure: Readonly<Record<string, number>>;
	readonly ast: {
		readonly calls: Readonly<Record<string, number>>;
		readonly operators: Readonly<Record<string, number>>;
		readonly literals: Readonly<Record<string, number>>;
		readonly identifiers: Readonly<Record<string, number>>;
	};
	readonly controlFlow: {
		readonly steps: readonly string[];
		readonly varKeywords: Readonly<Record<string, number>>;
	};
}

/** The UU record: `stream1Form` of the shared `EmittedRecord`. */
export interface UuRecordForm extends UuViews {
	readonly localKey: string;
}

/** An emitted UU record: the shared type with the product's `stream1Form`. */
export interface UuEmittedRecord extends EmittedRecord {
	readonly stream1Form: UuRecordForm;
}