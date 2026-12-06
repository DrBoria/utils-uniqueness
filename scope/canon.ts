"use strict";

// WHICH FILES A CANON FOLDER HOLDS.
//
// A folder INSIDE the project is answered by the list the run already has: a
// prefix filter over the linted files, with no second linter and no requirement
// that the rule be on there (canon is only parsed, never reported).
//
// A folder OUTSIDE the project is its own lint root: an instance anchored on it
// asks its own ESLint config, and its answer is the canon — or an empty list,
// which the build turns into a config error.

import * as path from "node:path";

import { relPosix } from "@md-code/utils/fs";

import { lintedUnder, nativeOf, posixOf } from "./linted";
import { statOf } from "./rules";
import type { ScopeEntry } from "./rules";

/** Is `dir` the root itself or a folder below it? */
const isInside = (root: string, dir: string): boolean => {
	const rel = path.relative(root, dir);

	return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

/**
 * The files of one canon folder, absolute POSIX: the scope's own files under it
 * when it lives inside `cwd`, the folder's own lint answer when it does not.
 */
const canonFilesOf = async (options: {
	cwd: string;
	folder: string;
	linted: readonly string[];
}): Promise<string[]> => {
	const { cwd, folder, linted } = options;
	const dir = path.resolve(folder);
	if (!isInside(cwd, dir)) return lintedUnder(dir);
	const own = posixOf(dir);

	return linted.filter((file) => file.startsWith(`${own}/`));
};

/**
 * The configured folders as manifest entries: a file outside the lint root gets
 * the same root-relative POSIX spelling as one inside it, and a folder ESLint
 * lints no file of answers with an empty list.
 */
const folderEntriesOf = async (options: {
	cwd: string;
	folders: readonly string[];
	linted: readonly string[];
}): Promise<{ entries: ScopeEntry[]; missing: string[]; outside: string[] }> => {
	const entries: ScopeEntry[] = [];
	const missing: string[] = [];
	const outside: string[] = [];
	const seen = new Set<string>();
	for (const folder of options.folders) {
		const dir = path.resolve(options.cwd, folder);
		const files = await canonFilesOf({ cwd: options.cwd, folder: dir, linted: options.linted });
		if (files.length === 0) {
			missing.push(folder);
			continue;
		}
		if (!isInside(options.cwd, dir)) outside.push(...files);
		for (const file of files) {
			const rel = relPosix(options.cwd, nativeOf(file));
			if (seen.has(rel)) continue;
			const stat = await statOf(nativeOf(file));
			if (stat === undefined) continue;
			seen.add(rel);
			entries.push({ path: rel, mtimeMs: stat.mtimeMs, size: stat.size });
		}
	}

	return { entries, missing, outside };
};

export { canonFilesOf, folderEntriesOf, isInside };
