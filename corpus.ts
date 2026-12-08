"use strict";

// The corpus: which files the index reads, what is inside them, and how a stored
// fact becomes a comparable entity again. Parsing is the expensive half of a
// build, so the ts-morph project is released here, on purpose, once the corpus is
// read — a caller that keeps the project alive keeps the memory too.
//
// WHICH files the index reads is not an option of this tool: it is what ESLint
// lints for the rule. `scopeOfBuild` asks the linter ONCE per build and hands the
// same list down, so the canon folders never re-list the project (see `@md-code/eslint-plugin/scope`).

import * as path from "node:path";

import { RULE_ID } from "@md-code/utils-uniqueness/constants";

import { buildCandidate } from "@md-code/utils-uniqueness/normalize/candidate";
import { parseFunctions, releaseFile, releaseProject, setLiveSource, tsConfigFor } from "@md-code/utils-uniqueness/playgrounds/typescript";
import { lintedFiles, scopeOf } from "@md-code/eslint-plugin/scope";
import type { Options } from "@md-code/utils-uniqueness/index/workflow";

// THE SCOPE IS THE LINTER'S ANSWER. `@md-code/eslint-plugin/scope` holds the whole policy: one
// `lintFiles` for the project, one `calculateConfigForFile` per linted file, and
// nothing else. This module only turns that list into the manifest's shape.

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

// The files a build owns, with the stat the manifest diff needs, plus the linted
// list every canon folder answers from. Done ONCE per build: `lintFiles` runs once
// for the project, and nothing walks the repository on its own. The diff, the
// parse order, the canon and the report all read this same list.
const scopeOfBuild = async (config: Options): Promise<{ linted: string[]; entries: ScopeFile[] }> => {
	const linted = await lintedFiles({ cwd: config.root });
	const scope = await scopeOf({ cwd: config.root, ruleId: RULE_ID, linted });

	return {
		linted,
		entries: scope.map(({ path: rel, mtimeMs, size }) => ({
			file: path.resolve(config.root, rel),
			rel,
			path: rel,
			mtimeMs,
			size,
		})),
	};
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
	scopeOfBuild,
	type Entity,
	type FeatureRow,
	type FileEntry,
	type ScopeFile,
};
