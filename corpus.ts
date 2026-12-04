"use strict";

// The corpus: which files the index reads, what is inside them, and how a stored
// fact becomes a comparable entity again. Parsing is the expensive half of a
// build, so the ts-morph project is released here, on purpose, once the corpus is
// read — a caller that keeps the project alive keeps the memory too.
//
// WHICH files the index reads is not an option of this tool: it is what ESLint
// lints for the rule. `scanScope` walks the repository and asks ESLint's own
// config about one probe file per directory, the same question `eslint .` asks.

import * as path from "node:path";
import fs from "node:fs/promises";

import { ESLint } from "eslint";

import { relPosix, walk } from "@md-code/utils/fs";

import { ANY_PATH, PROBE_FILE, RULE_ID, SCOPE_FILE_SUFFIXES, SCOPE_SKIP_DIRS } from "@md-code/utils-uniqueness/constants";

import { buildCandidate } from "@md-code/utils-uniqueness/normalize/candidate";
import { parseFunctions, releaseFile, releaseProject, setLiveSource, tsConfigFor } from "@md-code/utils-uniqueness/playgrounds/typescript";
import type { Options } from "@md-code/utils-uniqueness/index/workflow";

// ── THE SCOPE: WHICH FILES THIS RULE OWNS ───────────────────────────────────
// The question "is this file part of the rule's territory" is not ours to answer:
// the linter owns the answer, and it is exactly one call — `calculateConfigForFile`.
// A file whose config resolves to `undefined` is not linted, and the rule may still
// be off in the config it does get (see `ruleEnabled`).
//
// THE DIRECTORY WALK IS GENERIC. `walk` from `@md-code/utils/fs` lists the files;
// the only policy here is the two folders ESLint itself never lints
// (`SCOPE_SKIP_DIRS`). A directory the config ignores is dropped whole once,
// through the floored probe below, so its files are never asked about one by one.
//
// THE FLOORED INSTANCE. `isPathIgnored` in ESLint 9 is literally
// `calculateConfigForFile(path) === undefined`, and a directory path matches no
// `files` pattern at all — the root and every folder answer "ignored". So the
// ignore question is asked of the same linter with one extra `{ files: ["**"] }`
// block, which matches every path the config does not ignore. If the probe name
// inside a directory has no config there either, an ignore pattern is the only
// reason left.
//
// PATHS ARE POSIX AND ROOT-RELATIVE. The manifest compares paths as strings, so a
// file list from Windows must spell a nested file `sub/d.ts`, not `sub\d.ts`.

/** One file the index contains, as its manifest spells it. */
type ScopeEntry = {
	// Root-relative, POSIX separators — the form the manifest compares.
	path: string;
	mtimeMs: number;
	size: number;
};

/**
 * The two questions about a path: which config applies to it, and whether the
 * directories it holds are dropped by `ignores`. Different answers, different
 * calls.
 */
type ScopeProbe = {
	// undefined when no configuration matches the path — the linter would not lint it.
	configFor(abs: string): Promise<unknown | undefined>;
	// True only for an `ignores` match: the directory's files are not walked at all.
	ignored(abs: string): Promise<boolean>;
};

/** A rule's entry in `config.rules`: a severity, or `[severity, ...options]`. */
const severityOf = (entry: unknown): unknown => (Array.isArray(entry) ? entry[0] : entry);

/** `off`, `0` and "no entry" all mean the same thing: this rule is not there. */
const isOn = (entry: unknown): boolean => {
	const severity = severityOf(entry);
	if (severity === undefined || severity === null) return false;
	if (typeof severity === "number") return severity !== 0;

	return severity !== "off" && severity !== "0";
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Whether `rule` is live for a path whose config this is. */
const ruleEnabled = (config: unknown, rule: string): boolean => {
	if (!isRecord(config)) return false;
	const rules = config.rules;
	if (!isRecord(rules)) return false;

	return isOn(rules[rule]);
};

/**
 * The files of the index: what the linter lints under `rule` in `cwd`, sorted by
 * their root-relative POSIX path. A file is kept when its own config exists and
 * `rule` is live in it; a directory `probe.ignored` names is skipped whole.
 */
async function indexFiles(options: {
	cwd: string;
	probe: ScopeProbe;
	rule: string;
}): Promise<ScopeEntry[]> {
	const { cwd, probe, rule } = options;
	const files = walk(cwd, { exts: SCOPE_FILE_SUFFIXES, ignoreDirs: SCOPE_SKIP_DIRS, dot: true });
	const pruned = new Map<string, boolean>();
	const isIgnored = async (dir: string): Promise<boolean> => {
		const known = pruned.get(dir);
		if (known !== undefined) return known;
		const answer = await probe.ignored(dir);
		pruned.set(dir, answer);

		return answer;
	};
	const entries: ScopeEntry[] = [];
	for (const abs of files) {
		if (await isIgnored(path.dirname(abs))) continue;
		if (!ruleEnabled(await probe.configFor(abs), rule)) continue;
		const stat = await statOf(abs);
		if (stat === undefined) continue;
		entries.push({ path: relPosix(cwd, abs), mtimeMs: stat.mtimeMs, size: stat.size });
	}
	entries.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));

	return entries;
}

/** `stat`, or undefined when the file vanished between the walk and the call. */
const statOf = async (file: string): Promise<{ mtimeMs: number; size: number } | undefined> => {
	try {
		return await fs.stat(file);
	} catch {
		return undefined;
	}
};

/**
 * A probe backed by a real linter instance anchored on `cwd`. The ignore question
 * gets its own instance — the same config plus `{ files: [ANY_PATH] }` — built on
 * the first `ignored` call, so a caller that never prunes never pays for it.
 */
async function eslintProbeOf(cwd: string): Promise<ScopeProbe> {
	const eslint = new ESLint({ cwd });
	let floored: InstanceType<typeof ESLint> | undefined;
	const ignoreProbe = (): InstanceType<typeof ESLint> => {
		floored ??= new ESLint({ cwd, overrideConfig: [{ files: [ANY_PATH] }] });

		return floored;
	};

	return {
		configFor: async (abs: string): Promise<unknown | undefined> => eslint.calculateConfigForFile(abs),
		// `undefined` for the probe name ⇒ not `files`, since `**` reaches everything:
		// an ignore pattern is what is left.
		ignored: async (abs: string): Promise<boolean> =>
			(await ignoreProbe().calculateConfigForFile(path.join(abs, PROBE_FILE))) === undefined,
	};
}



// A candidate as the engine passes it around: enough to locate, match and report
// it, with the normalizer's own fields carried along untouched.
type Entity = {
	path: string;
	name: string;
	line: number;
	nodes?: number;
	column?: number;
	endLine?: number;
	endColumn?: number;
	[key: string]: unknown;
};

type FileEntry = { file: string; rel: string };
// What the manifest stores about one scoped file: enough to notice an edit
// without hashing the source on every lint.
type ScopeFile = FileEntry & { path: string; mtimeMs: number; size: number };

const parseUtils = (files: readonly FileEntry[], config: Options): Entity[] => {
	const out: Entity[] = [];
	for (const { file, rel } of files) {
		for (const descriptor of parseFunctions(file)) out.push({ ...buildCandidate(descriptor, config), path: rel } as Entity);
		// The project is shared across the group, the AST is not: dropping the file
		// it was read from keeps a whole-repository walk from holding the repository.
		releaseFile(file);
	}

	return out;
};

// One file, on demand: the live reader hands the buffer on screen, the build hands
// nothing and the parser reads from disk.
const entityRecords = (file: string, rel: string, config: Options, text?: string): Entity[] => {
	if (typeof text === "string") setLiveSource(file, text);

	return parseFunctions(file).map((descriptor) => ({ ...buildCandidate(descriptor, config), path: rel }) as Entity);
};

// Facts → entities: the reader side of the index. `skip` drops the file being
// judged, so a live buffer is never compared against its own stored copy.
const corpusOf = (facts: readonly { path: string; entities: unknown[] }[], skip: string): Entity[] => {
	const out: Entity[] = [];
	for (const fact of facts) {
		if (fact.path === skip) continue;
		for (const entity of fact.entities as Entity[]) out.push({ ...entity, path: fact.path });
	}

	return out;
};

// A project switch throws away the ts-morph project, so files that share a
// tsconfig must be parsed together: grouping by config is a speedup, not a
// correctness partition.
const groupByTsConfig = (files: readonly FileEntry[]): FileEntry[][] => {
	const groups = new Map<string, FileEntry[]>();
	for (const entry of files) {
		const key = tsConfigFor(entry.file) ?? "";
		groups.set(key, [...(groups.get(key) ?? []), entry]);
	}

	return [...groups.values()];
};

// The files a build owns, with the stat the manifest diff needs. Done once per
// build: the diff, the parse order and the report all read this same list. The
// walk is ESLint's scope — a directory the rule is switched off for is never
// entered, and a file ESLint would not lint is never read.
const scanScope = async (config: Options): Promise<ScopeFile[]> => {
	const probe = await eslintProbeOf(config.root);
	const entries = await indexFiles({ cwd: config.root, probe, rule: RULE_ID });

	return entries.map(({ path: rel, mtimeMs, size }) => ({ file: path.resolve(config.root, rel), rel, path: rel, mtimeMs, size }));
};

const absoluteOf = (entity: Entity, config: Options): string => path.resolve(config.root, entity.path);

// The numeric shape of one file's functions, as the features table wants it: a
// count per key and per entity, so "everything with one parameter" is an index
// lookup rather than a re-parse.
type FeatureRow = { key: string; entity: string; count: number };

const lengthOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

const featureRowsOf = (rel: string, entities: readonly Entity[]): FeatureRow[] => {
	const rows: FeatureRow[] = [];
	for (const entity of entities) {
		const id = `${rel}#${entity.name}@${entity.line}`;
		rows.push({ key: "nodes", entity: id, count: typeof entity.nodes === "number" ? entity.nodes : 0 });
		rows.push({ key: "params", entity: id, count: lengthOf(entity.params) });
		rows.push({ key: "calls", entity: id, count: lengthOf(entity.calls) });
		rows.push({ key: "effects", entity: id, count: lengthOf(entity.sideEffects) });
	}

	return rows;
};

const parseAppsGrouped = (files: readonly FileEntry[], config: Options): Entity[] => {
	const order = new Map(files.map((entry, index) => [entry.file, index]));
	const out: Entity[] = [];
	for (const group of groupByTsConfig(files)) out.push(...parseUtils(group, config));
	releaseProject();

	return out.sort((a, b) => (order.get(absoluteOf(a, config)) ?? 0) - (order.get(absoluteOf(b, config)) ?? 0));
};

export {
	absoluteOf,
	corpusOf,
	entityRecords,
	featureRowsOf,
	groupByTsConfig,
	parseAppsGrouped,
	parseUtils,
	scanScope,
	type Entity,
	type FeatureRow,
	type FileEntry,
	type ScopeFile,
};
export { indexFiles, type ScopeEntry };
