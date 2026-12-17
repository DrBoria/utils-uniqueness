"use strict";

// Reading the two sides of a diff — from the text the normalizer already
// stored. The index holds each file's text once; a warm run has no source to
// re-read and must not try. A span is the real lines at the numbers the parser
// reported.

import * as path from "node:path";

import type { NormalizedFileData } from "@md-code/utils-uniqueness/normalizer/record";

let texts = new Map<string, readonly string[]>();

/** The workflow hands the normalized files once, before the page is collected. */
export const setSourceTexts = (files: readonly NormalizedFileData[], root: string): void => {
	const next = new Map<string, readonly string[]>();
	for (const file of files) {
		const lines = file.text.split(/\r?\n/);
		next.set(file.path, lines);
		next.set(path.resolve(root, file.path), lines);
	}
	texts = next;
};

const linesOf = (file: string): readonly string[] | null => texts.get(file) ?? null;

/** The lines of one file, or `null` when this run did not read it. */
export const readLines = (file: string): readonly string[] | null => linesOf(file);

/** A span at the reported lines: `{ startLine, endLine, lines: [{ no, text }], missing }`. */
export const spanOf = (file: string, startLine: number | null | undefined, endLine: number | null | undefined) => {
	const all = linesOf(file);
	const from = Math.max(1, Number(startLine ?? 1));
	if (all === null) return { startLine: from, endLine: endLine ?? from, lines: [], missing: true };
	const to = Math.min(all.length, Number(endLine ?? from));
	const lines: { no: number; text: string }[] = [];
	for (let no = from; no <= to; no += 1) lines.push({ no, text: all[no - 1] ?? "" });

	return { startLine: from, endLine: to, lines, missing: false };
};

/** The place a finding points at, resolved to its stored source. */
export const spanOfPlace = (place: { readonly path?: string; readonly line?: number | null; readonly endLine?: number | null } | null) =>
	place === null || place.path === undefined ? null : spanOf(place.path, place.line, place.endLine ?? place.line);
