"use strict";

// REFERENCE SHEETS AS THE ONLY TEST. This tool's behaviour is its own black box:
// `eslint` runs over a folder of reference sources and prints what it printed.
// Nothing here imports a rule, a matcher or a finding — the plugin is loaded by
// the ESLint process the same way a consumer loads it (a `require` of the built
// package), and the verdict is read from the run's own markdown report and the
// catalog it wrote.
//
// THE SHEET IS THE INPUT, `expected.json` IS THE ANSWER. Every folder that holds
// an `expected.json` is one case: the sources next to it are copied into a
// temporary directory, and the rule is pointed at the copy with the copy as its
// working directory. The workspace is never written to — a reference sheet may
// live in a git repository and an index file inside it would be a tracked
// artifact nobody asked for.
//
// THE RULE OWNS ITS PATHS. No index or export path is passed: the rule derives
// both from the directory ESLint runs in, so a sheet run with `cwd` set to its
// copy keeps the index in `<copy>/node_modules/.cache/…` and writes the catalog
// to `<copy>/reports/<catalog>`. That is the only place this runner looks.
//
// THE CLI IS THE PARENT THAT MATTERS. This tool reads `process.argv[1]`, so the
// rule answers the way it answers in a terminal — after the build, from the
// index — only when it is really started as `node …/bin/eslint.js`. Spawning the
// CLI (rather than calling `ESLint` in-process) is therefore not a convenience:
// it is the only way to exercise the path a user has.
//
// EXIT CODE 2 IS A FAILURE OF THE RUN, 0 AND 1 ARE VERDICTS. ESLint exits 1 when
// it has something to report; a sheet that expects silence and a sheet that
// expects findings are both normal runs. Anything else (a crashed parser, a
// thrown rule) is reported with its stderr instead of being read as "no findings".
//
// THE CALLER READS ITS OWN REPORT. Which heading opens a tier, how a row's kind is
// spelled in a sheet, and which catalog keys hold groups and parts are all THIS
// package's facts: they arrive as arguments. A sheet is either `ok` or `fail` —
// there is no third status and no list of allowed deviations.

import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import { diffSets, type SetDiff } from "@md-code/utils/collection";

/** One finding an `expected.json` demands: a file, a line, a code. */
export type ExpectedFinding = {
	path: string;
	line: number;
	code: string;
	// The dominant comparison signal of the pair, when the sheet states one.
	topSign?: string;
};

/** One similarity group an `expected.json` demands: the files it holds, and its name. */
export type ExpectedGroup = {
	// The files of the group, as the sheet names them (`a.ts`, or a folder-relative path).
	members: string[];
	// The name the tool gives the group, when the sheet fixes one.
	name?: string;
};

/** One `expected.json`: what the run over this sheet must print. */
export type ReferenceSheet = {
	findings: ExpectedFinding[];
	// The groups the catalog must hold. A group is a conclusion of the run, not a row
	// per file: it is read from the catalog under one of `CatalogKeys.groups`. Absent
	// means "this sheet says nothing about groups"; an empty list demands "no group".
	groups?: ExpectedGroup[];
	// The partial duplicates the catalog must hold, on the same terms as the groups.
	partials?: ExpectedFinding[];
};

/** One row a run printed, as the caller read its report back. */
export type PrintedFinding = {
	// The left entity as `path#Name`.
	a: string;
	// The right entity as `path#Name`.
	b: string;
	// The declaration line of the left entity, when the report printed one.
	line?: number;
	// The kind the report's id states, as printed.
	kind: string;
	// The signal the report printed as the pair's strongest, when it printed one.
	topSignal?: string;
};

/** The catalog keys a tool stores its conclusions under. */
export type CatalogKeys = {
	// Every key the catalog may spell its groups with, in the tool's own order.
	groups: readonly string[];
	// The same for the entities a run called a part-duplicate.
	partials: readonly string[];
};

export type ReferencesInput = {
	// The package whose `dist/index.js` is the plugin under test.
	packageDir: string;
	// The plugin key the rule id spells: the tool's own namespace.
	plugin: string;
	// The rule name inside that plugin, and the tool name in the artifacts.
	rule: string;
	// The catalog file the tool writes into `<sheet>/reports`.
	catalog: string;
	// The folder holding the sheets (`tests/references`).
	folder: string;
	// The options every sheet runs with.
	options?: Readonly<Record<string, unknown>>;
	// How this tool's catalog spells its groups and parts.
	catalogKeys: CatalogKeys;
	// How this tool's report is read back into rows.
	readFindings: (stderr: string) => readonly PrintedFinding[];
	// How a printed row kind is spelled in a sheet, when the two differ.
	codes?: Readonly<Record<string, string>>;
	// Keep a passing sheet's temporary directory instead of deleting it. A failing
	// sheet is always kept, so a reader can look at what it produced.
	keep?: boolean;
	// Write the interactive page next to the copy (the page tests open it).
	overview?: boolean;
};

/** One named sheet (`Duplicates/duplicates/methods`), with its page written. */
export type SheetInput = ReferencesInput & {
	// The sheet, relative to `folder`.
	sheet: string;
	// How long one ESLint run may take before it is killed.
	timeoutMs?: number;
};

/** What one sheet did, for a failing run and for a reader of it. */
export type SheetRun = {
	// The sheet, relative to the folder.
	name: string;
	// The verdict of the tool: 1 means "findings were printed", not a failure.
	code: number;
	// The tool's stderr: the markdown report the fixture is compared against.
	stderr: string;
	// The catalog the run wrote, as JSON.
	catalog: unknown;
	// The page the run wrote, when `overview` was asked for.
	overview: string | null;
	// What the sheet demanded and what the run printed, held against each other.
	comparison: SetDiff;
};

type Tooling = { node: string; eslint: string; parser: string };

type Context = {
	config: string;
	sheetDir: string;
	node: string;
	eslint: string;
};

type Run = { code: number | null; stdout: string; stderr: string };

/** Every sheet under `folder` (each folder holding an `expected.json`), in stable order. */
export const referenceSheets = (folder: string): string[] => {
	const found: string[] = [];
	const walk = (dir: string): void => {
		const entries = readdirSync(dir, { withFileTypes: true });
		for (const entry of entries) {
			const abs = path.join(dir, entry.name);
			if (entry.isDirectory()) walk(abs);
			if (entry.isFile() && entry.name === "expected.json") found.push(path.relative(folder, dir).split(path.sep).join("/"));
		}
	};
	walk(folder);

	return Array.from(new Set(found)).sort((left, right) => left.localeCompare(right));
};

const posix = (from: string, to: string): string => path.relative(from, to).split(path.sep).join("/");

/** The nearest ancestor of `dir` that pnpm treats as the workspace root. */
const workspaceRootOf = (dir: string): string | null => {
	let current = path.resolve(dir);
	while (current !== path.dirname(current)) {
		if (existsSync(path.join(current, "pnpm-workspace.yaml"))) return current;
		current = path.dirname(current);
	}

	return null;
};

/** The two executables, each resolved from an anchor that actually depends on it. */
const anchorsOf = (packageDir: string): string[] => {
	const own = path.join(packageDir, "package.json");
	const anchors = [own];
	const root = workspaceRootOf(packageDir);
	if (root !== null) anchors.push(path.join(root, "package.json"));

	return anchors;
};

/** Resolve one specifier from the first anchor that has it, with the tries in the error. */
const resolveFrom = (anchors: readonly string[], specifier: string): string => {
	const tried: string[] = [];
	for (const anchor of anchors) {
		if (!tried.includes(anchor)) tried.push(anchor);
		try {
			return createRequire(anchor).resolve(specifier);
		} catch {
			// The next anchor may have it.
		}
	}
	throw new Error(`references: cannot resolve "${specifier}" from ${tried.join(", ")}`);
};

const toolingOf = (packageDir: string): Tooling => {
	const anchors = anchorsOf(packageDir);
	const eslintPkg = resolveFrom(anchors, "eslint/package.json");

	return {
		node: process.execPath,
		eslint: path.join(path.dirname(eslintPkg), "bin", "eslint.js"),
		parser: resolveFrom(anchors, "@typescript-eslint/parser"),
	};
};

/** The flat config: the parser, the built plugin, the rule and this sheet's options. */
const configOf = (tooling: Tooling, input: ReferencesInput, options: Readonly<Record<string, unknown>>): string => {
	const pluginPath = path.join(input.packageDir, "dist", "index.js");
	const ruleId = `${input.plugin}/${input.rule}`;

	return [
		'"use strict";',
		"",
		`const parser = require(${JSON.stringify(tooling.parser)});`,
		`const plugin = require(${JSON.stringify(pluginPath)});`,
		"",
		"module.exports = [",
		"\t{",
		'\t\tfiles: ["**/*.{ts,tsx}"],',
		"\t\tlanguageOptions: { parser },",
		`\t\tplugins: { ${JSON.stringify(input.plugin)}: plugin },`,
		`\t\trules: { ${JSON.stringify(ruleId)}: ['error', ${JSON.stringify(options)}] },`,
		"\t},",
		"];",
		"",
	].join("\n");
};

/** One ESLint CLI run over the copied sheet; 0 and 1 are verdicts, not failures. */
const lint = async (ctx: Context, target: string, timeoutMs: number): Promise<Run> => {
	const { code, signal, stdout, stderr } = await new Promise<Run & { signal: NodeJS.Signals | null }>((resolve, reject) => {
		const child = spawn(ctx.node, [ctx.eslint, "--config", ctx.config, target], {
			cwd: ctx.sheetDir,
			stdio: ["ignore", "pipe", "pipe"],
			timeout: timeoutMs,
			killSignal: "SIGKILL",
		});
		let out = "";
		let err = "";
		child.stdout.setEncoding("utf8");
		child.stderr.setEncoding("utf8");
		child.stdout.on("data", (chunk: string) => {
			out += chunk;
		});
		child.stderr.on("data", (chunk: string) => {
			err += chunk;
		});
		child.on('error', reject);
		child.on("close", (exit, killed) => resolve({ code: exit, signal: killed, stdout: out, stderr: err }));
	});
	// A run cut short by the timeout is not a verdict: nothing about it can be read as
	// "the sheet agreed", so it fails the test with the signal in the message.
	if (signal !== null) throw new Error(`references: eslint killed by ${signal}`);
	if (code !== 0 && code !== 1) throw new Error(`references: eslint exited ${String(code)}\n${stderr}`);

	return { code, stdout, stderr };
};

const exists = async (file: string): Promise<boolean> => {
	try {
		await fs.access(file);

		return true;
	} catch {
		return false;
	}
};

// A sheet is its own files: a nested folder that has an `expected.json` is a
// separate case (a sheet of parts next to a sheet of groups), not a source.
const copySheet = async (source: string, target: string): Promise<void> => {
	await fs.mkdir(target, { recursive: true });
	for (const entry of await fs.readdir(source, { withFileTypes: true })) {
		const from = path.join(source, entry.name);
		const to = path.join(target, entry.name);
		if (entry.isDirectory()) {
			if (await exists(path.join(from, "expected.json"))) continue;
			await copySheet(from, to);
			continue;
		}
		if (entry.name === "expected.json") continue;
		await fs.copyFile(from, to);
	}
};

const readJson = async (file: string): Promise<ReferenceSheet> => {
	const text = await fs.readFile(file, "utf8");

	return JSON.parse(text) as ReferenceSheet;
};

const readCatalog = async (file: string): Promise<unknown> => {
	try {
		return JSON.parse(await fs.readFile(file, "utf8")) as unknown;
	} catch {
		return null;
	}
};

/** One side of a catalog group: a file, and however a tool spells it. */
type CatalogMember = { name?: string; path?: string; sourceFile?: string } | string;

/** One group a catalog stored, whatever a tool calls it. */
type CatalogGroup = { name?: string; members?: CatalogMember[] };

/** One partial duplicate a catalog stored, whatever a tool calls it. */
type CatalogPart = { path?: string; sourceFile?: string; line?: number; code?: string; suggestion?: { code?: string } };

const recordOf = (value: unknown): Record<string, unknown> | null =>
	typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

// The first key of `keys` whose value is a list. A key that is present but empty
// answers with that empty list: the tool HAS the key, it just holds nothing.
const listIn = (catalog: unknown, keys: readonly string[]): unknown[] => {
	const record = recordOf(catalog);
	if (record === null) return [];
	for (const key of keys) {
		const value = record[key];
		if (Array.isArray(value)) return value;
	}

	return [];
};

/** The groups a catalog holds, from the keys the tool named. */
const groupsOf = (catalog: unknown, keys: readonly string[]): CatalogGroup[] => {
	const groups: CatalogGroup[] = [];
	for (const raw of listIn(catalog, keys)) {
		const group = recordOf(raw);
		if (group === null) continue;
		const members = Array.isArray(group.members) ? (group.members as CatalogMember[]) : [];
		const name = typeof group.name === "string" ? group.name : undefined;
		groups.push(name === undefined ? { members } : { name, members });
	}

	return groups;
};

/** The part-duplicates a catalog holds, from the keys the tool named. */
const partsOf = (catalog: unknown, keys: readonly string[]): CatalogPart[] => {
	const parts: CatalogPart[] = [];
	for (const raw of listIn(catalog, keys)) {
		const part = recordOf(raw);
		if (part === null) continue;
		const suggestion = recordOf(Array.isArray(part.suggestions) ? part.suggestions[0] : undefined);
		parts.push({
			...(typeof part.path === "string" ? { path: part.path } : {}),
			...(typeof part.sourceFile === "string" ? { sourceFile: part.sourceFile } : {}),
			...(typeof part.line === "number" ? { line: part.line } : {}),
			...(typeof part.code === "string" ? { code: part.code } : {}),
			...(typeof suggestion?.code === "string" ? { suggestion: { code: suggestion.code } } : {}),
		});
	}

	return parts;
};

/** The file of one member, without the `#name` a few catalogs append. */
const memberFile = (member: CatalogMember): string => {
	const raw = typeof member === "string" ? member : member.sourceFile ?? member.path ?? member.name ?? "";
	const hash = raw.lastIndexOf("#");

	return hash === -1 ? raw : raw.slice(0, hash);
};

/** A catalog path the way a sheet names it: POSIX, relative to the sheet. A tool may
 * write absolute paths (`/tmp/…/sheet/a.ts`); the sheet always writes `a.ts`. */
const sheetPath = (sheetDir: string, file: string): string => (path.isAbsolute(file) ? posix(sheetDir, file) : file);

/** The files of a group, POSIX and sorted, as both the sheet and the catalog spell them. */
const sheetFiles = (sheetDir: string, members: readonly CatalogMember[]): string[] =>
	Array.from(new Set(members.map((member) => sheetPath(sheetDir, memberFile(member))).filter((file) => file !== ""))).sort();

/** `a.ts+b.ts "name"`: the identity a group is compared by. */
const groupKey = (name: string | undefined, files: readonly string[]): string => {
	const joined = files.join("+");

	return name === undefined ? joined : `${joined} "${name}"`;
};

const keyOf = (finding: { path: string; line: number; code: string }): string =>
	`${finding.path}:${finding.line}:${finding.code}`;

const withSign = (key: string, sign: string | undefined): string =>
	sign === undefined || sign === "" ? key : `${key} [${sign.toLowerCase()}]`;

const pathOfEntity = (id: string): string => {
	const at = id.lastIndexOf("#");

	return at === -1 ? id : id.slice(0, at);
};

const tagged = (tag: string, keys: readonly string[]): string[] => (tag === "" ? [...keys] : keys.map((key) => `${tag} ${key}`));

/**
 * The sheet's expectation and the run's answer, each as one set of strings, held
 * against each other. Findings compare as `path:line:code` on the report's LEFT
 * side (one match, one row); groups compare as their member files; parts as
 * `path:line:code`, exactly the way `expected.json` writes them.
 */
const compare = (
	input: ReferencesInput,
	sheet: ReferenceSheet,
	sheetDir: string,
	stderr: string,
	catalog: unknown,
): SetDiff => {
	const codeOf = (kind: string): string => input.codes?.[kind] ?? kind;
	const actualFindings = input.readFindings(stderr).map((finding) =>
		withSign(`${pathOfEntity(finding.a)}:${finding.line ?? 1}:${codeOf(finding.kind)}`, finding.topSignal),
	);
	const expectedFindings = (sheet.findings ?? []).map((finding) =>
		withSign(keyOf({ ...finding, path: sheetPath(sheetDir, finding.path) }), finding.topSign),
	);

	const namedGroups = (sheet.groups ?? []).map((group) => {
		const files = sheetFiles(sheetDir, group.members);

		return { files, name: group.name, key: groupKey(group.name, files) };
	});
	const namesGroup = (files: readonly string[]): boolean =>
		namedGroups.some((group) => group.name !== undefined && group.files.join("+") === files.join("+"));
	const actualGroups = groupsOf(catalog, input.catalogKeys.groups).map((group) => {
		const files = sheetFiles(sheetDir, group.members ?? []);

		return groupKey(namesGroup(files) ? group.name ?? "" : undefined, files);
	});
	const expectedGroups = namedGroups.map((group) => group.key);

	const expectedParts = (sheet.partials ?? []).map((part) =>
		keyOf({ ...part, path: sheetPath(sheetDir, part.path) }),
	);
	const actualParts = partsOf(catalog, input.catalogKeys.partials).map((part) =>
		keyOf({
			path: sheetPath(sheetDir, part.sourceFile ?? part.path ?? ""),
			line: part.line ?? 1,
			code: part.code ?? part.suggestion?.code ?? "",
		}),
	);

	const expected = [
		...expectedFindings,
		...(sheet.groups === undefined ? [] : tagged(input.catalogKeys.groups.join("|"), expectedGroups)),
		...(sheet.partials === undefined ? [] : tagged(input.catalogKeys.partials.join("|"), expectedParts)),
	];
	const actual = [
		...actualFindings,
		...(sheet.groups === undefined ? [] : tagged(input.catalogKeys.groups.join("|"), actualGroups)),
		...(sheet.partials === undefined ? [] : tagged(input.catalogKeys.partials.join("|"), actualParts)),
	];

	return diffSets(expected, actual);
};

/** The plugin's built entry, or a sentence saying what to run first. */
const requirePlugin = async (packageDir: string): Promise<void> => {
	const pluginFile = path.join(packageDir, "dist", "index.js");
	try {
		await fs.access(pluginFile);
	} catch {
		throw new Error(`references: ${pluginFile} is missing — build the package first`);
	}
};

/** ONE sheet: copy it, run the rule over the copy, read the report and the catalog. */
const runSheet = async (
	input: ReferencesInput,
	tooling: Tooling,
	source: string,
	timeoutMs: number,
): Promise<SheetRun> => {
	const folder = path.resolve(input.folder);
	const name = posix(folder, source);
	const sheet = await readJson(path.join(source, "expected.json"));
	const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "reference-sheet-"));
	const sheetDir = path.join(tmp, "sheet");
	await fs.mkdir(sheetDir, { recursive: true });
	await copySheet(source, sheetDir);
	const settings = {
		...(input.overview === true ? { overviewPath: "overview.html" } : {}),
		...(input.options ?? {}),
	};
	const config = path.join(tmp, "eslint.config.cjs");
	await fs.writeFile(config, configOf(tooling, input, settings));
	const ctx: Context = { config, sheetDir, node: tooling.node, eslint: tooling.eslint };
	const run = await lint(ctx, ".", timeoutMs);
	const catalog = await readCatalog(path.join(sheetDir, "reports", input.catalog));
	const overviewFile = path.join(sheetDir, "overview.html");
	const overview = (await exists(overviewFile)) ? overviewFile : null;
	const comparison = compare(input, sheet, sheetDir, run.stderr, catalog);
	const failed = comparison.missing.length > 0 || comparison.unexpected.length > 0;
	if (input.keep !== true && !failed) await fs.rm(tmp, { recursive: true, force: true });

	return { name, code: run.code ?? 0, stderr: run.stderr, catalog, overview, comparison };
};

/**
 * ONE sheet, run to completion: its report, its catalog, its page (when asked
 * for) and the comparison with `expected.json`. The temporary directory is kept
 * when the sheet disagrees (or when `keep` says so), so the page the browser
 * opens and the report a reader sees come from one and the same run.
 */
export async function runReferenceSheet(input: SheetInput): Promise<SheetRun> {
	const folder = path.resolve(input.folder);
	const source = path.join(folder, input.sheet);
	const tooling = toolingOf(input.packageDir);
	await requirePlugin(input.packageDir);

	return runSheet(input, tooling, source, input.timeoutMs ?? 120_000);
}

// ── THE REPORT READER ────────────────────────────────────────────────────────
// This tool's headings and totals sentence arrive as a `ReportFormat`; the rows
// are read from the id column of its tier tables. No page, no selector, no
// catalog vocabulary is named here.

/** How this report writes its sections and its totals. */
export interface ReportFormat {
	headings: Readonly<Record<string, RegExp>>;
	summary: RegExp;
}

// A table cell without its markdown padding and backticks: ids and locations are
// printed as inline code, so the tick that makes a cell readable is not its value.
const cellOf = (cell: string): string => cell.trim().replace(/^`+/, "").replace(/`+$/, "").trim();

// `a.ts:12` → 12; anything else → undefined (the table prints a bare path when
// the entity has no line).
const lineOfCell = (cell: string): number | undefined => {
	const at = /:(\d+)\s*$/.exec(cell);
	if (at === null) return undefined;
	const value = Number.parseInt(at[1] ?? "", 10);

	return Number.isFinite(value) ? value : undefined;
};

/** Every pair the report's tier tables state, in reading order. */
export const findingsOfReport = (stderr: string, format: ReportFormat): PrintedFinding[] => {
	const findings: PrintedFinding[] = [];
	// A `## …` line opens a tier; the format's own headings say which words it may use.
	const isHeading = (line: string): boolean =>
		line.startsWith("## ") && Object.values(format.headings).some((heading) => heading.test(line));
	for (const line of stderr.split("\n")) {
		if (isHeading(line)) continue;
		const cells = line.split("|").map(cellOf);
		if (cells.length < 8) continue;
		const id = cells[1] ?? "";
		const arrow = id.indexOf("=>");
		const colon = id.indexOf(":");
		if (arrow === -1 || colon === -1) continue;
		const kind = id.slice(0, colon).trim();
		if (kind === "") continue;
		const a = id.slice(colon + 1, arrow).trim();
		const b = id.slice(arrow + 2).trim();
		if (a === "" || b === "") continue;
		const declared = lineOfCell(cells[2] ?? "");
		findings.push({
			a,
			b,
			...(declared === undefined ? {} : { line: declared }),
			kind,
			topSignal: cells[7] ?? "",
		});
	}

	return findings;
};
