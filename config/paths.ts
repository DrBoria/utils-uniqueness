"use strict";

// Path vocabulary: which side of a pair a file is on, and the matcher for the
// tool's own patterns (`knownDuplicates`). Nothing here reads the filesystem —
// every answer is a pure function of the relative path and the configured folders,
// so the index and the rule classify a file the same way.
//
// Which files are read is NOT decided here: the index is exactly what ESLint lints
// for this rule (`@md-code/eslint-plugin/scope` — one `lintFiles` call, nothing else).

import * as path from "node:path";

import { minimatch } from "minimatch";
import { canonicalRoot, relPosix } from "@md-code/utils/fs";

type Matcher = (relPath: string) => boolean;

// A pattern is a glob string, a RegExp, or a `/…/` literal. A `^…$` string is
// read as a regular expression: a pattern that anchors itself is not a glob.
const compileMatcher = (pattern: string | RegExp): Matcher => {
	if (pattern instanceof RegExp) return (relPath: string): boolean => pattern.test(relPath);
	const raw = String(pattern);
	if (raw.length > 2 && raw.startsWith("/") && raw.endsWith("/")) {
		const body = new RegExp(raw.slice(1, -1));

		return (relPath: string): boolean => body.test(relPath);
	}
	if (raw.startsWith("^") && raw.endsWith("$")) {
		const body = new RegExp(raw);

		return (relPath: string): boolean => body.test(relPath);
	}

	return (relPath: string): boolean => minimatch(relPath, raw, { dot: true });
};

// A pattern may name a folder (`src/utils/`), a file (`**/*.ts`) or a bare name
// (`money.ts`), so the full relative path is tried first and the basename second.
const matchesPath = (matcher: Matcher, relPath: string): boolean => {
	if (matcher(relPath)) return true;
	const base = relPath.slice(relPath.lastIndexOf("/") + 1);

	return base !== relPath && matcher(base);
};

// A folder names either a place INSIDE the analysed repo (`packages/utils/`, matched
// as a prefix of repo-relative paths) or one OUTSIDE it (`../../packages/utils`,
// resolved and parsed as external canon). The shared fs primitives spell both:
// `canonicalRoot` resolves `..` and symlinks, `relPosix` answers which side of the
// root the folder landed on.
const normalizeFolders = (folders: readonly (string | { path: string })[] | null | undefined, root?: string): string[] => {
	return (folders ?? [])
		.map((folder) => {
			const raw = typeof folder === "object" && folder !== null ? folder.path : folder;
			let value = String(raw).trim().split("\\").join("/");
			while (value.startsWith("./")) value = value.slice(2);
			// ONE PATH FORM: a folder is named the way the caller wrote it. An
			// absolute folder is made relative to the root, so no machine path enters
			// the index or the page; `../` stays the caller's own `../`.
			if (root !== undefined && path.isAbsolute(value)) {
				value = relPosix(canonicalRoot(root), canonicalRoot(value));
			}
			if (!value.endsWith("/")) value += "/";

			return value;
		})
		.filter(Boolean);
};

const inUtilsFolder = (relPath: string, utilsFolder: readonly string[]): boolean => {
	return utilsFolder.some((folder) => relPath === folder.slice(0, -1) || relPath.startsWith(folder));
};

// The layer of a file: 0 is the outermost canonical folder, growing inwards;
// -1 is application code.
const layerOf = (relPath: string, utilsFolder: readonly string[]): number => {
	for (let index = 0; index < utilsFolder.length; index += 1) {
		const folder = utilsFolder[index];
		if (relPath === folder.slice(0, -1) || relPath.startsWith(folder)) return index;
	}

	return -1;
};

// An inner layer may duplicate an outer one, never the reverse: a component
// re-using a util is the point of utils; a util reaching up into a component is
// the finding. Application code is visible from everywhere.
const canSeeCanon = (appPath: string, canonPath: string, utilsFolder: readonly string[]): boolean => {
	const appLayer = layerOf(appPath, utilsFolder);
	if (appLayer < 0) return true;

	return layerOf(canonPath, utilsFolder) < appLayer;
};

// `knownDuplicates: [[globA, globB], …]` lists pairs of file sets whose
// duplication is known by construction (two IDE adapters implementing the same
// contract, a twin file per platform, …). Only the two sides of a listed pair
// are excused from each other; every other pair is still compared and reported,
// and the groups are pairs rather than a transitive union.
const isKnownDuplicate = (fileA: string, fileB: string, knownDuplicates: unknown): boolean => {
	if (!Array.isArray(knownDuplicates)) return false;

	return knownDuplicates.some((pair) => {
		if (!Array.isArray(pair) || pair.length !== 2) return false;
		const [left, right] = pair as [unknown, unknown];
		const globA = compileMatcher(String(left));
		const globB = compileMatcher(String(right));

		return (
			(matchesPath(globA, fileA) && matchesPath(globB, fileB)) ||
			(matchesPath(globB, fileA) && matchesPath(globA, fileB))
		);
	});
};

export {
	canSeeCanon,
	compileMatcher,
	inUtilsFolder,
	isKnownDuplicate,
	layerOf,
	matchesPath,
	normalizeFolders,
};
