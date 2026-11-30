import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { factsFor, SECTION_NAME } = require("../dist/index-facts.js");
const { normalizeOptions, DEFAULT_MEMORY_BUDGET } = require("../dist/config.js");
const { forgetIndexes } = require("@md-code/utils/node/index-cache");

const pluginDir = path.resolve(__dirname, "..");
const mainJs = path.join(pluginDir, "dist", "main.js");

// Three utils, all carrying the marker, so a warm run and a cold one have something
// to disagree about if the streaming path stores something other than the facts.
const source = `
const alphaMarkerOnlyOnce = (value: number) => value + 1;

export const loadOne = (id: string): number => alphaMarkerOnlyOnce(id.length);

export async function fetchTwo(id: string) {
	const one = await fetch(id);

	return alphaMarkerOnlyOnce(one.status);
}
`;

const roots: string[] = [];
const workspace = (): string => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "uu-memory-"));
	roots.push(root);
	fs.mkdirSync(path.join(root, "src"), { recursive: true });
	fs.writeFileSync(path.join(root, "src", "a.ts"), source);
	fs.writeFileSync(path.join(root, "src", "b.ts"), source.replaceAll("alphaMarkerOnlyOnce", "betaMarkerOnlyOnce"));
	// The rule's options as a consumer writes them: a flat config, because that is one
	// of the files the CLI reads. A 1 MB budget is under any real heap, so every file
	// that parses past it reports the flush it caused.
	fs.writeFileSync(
		path.join(root, "eslint.config.js"),
		'module.exports = [{ rules: { "md-code/utils-uniqueness": ["error", { memoryBudget: 1 }] } }];\n',
	);

	return root;
};

const indexPath = (root: string): string => path.join(root, ".turbo", "md-code", "file-index.jsonl");

const configOf = (root: string) => ({
	root,
	index: indexPath(root),
	tsconfig: null,
	thresholds: { error: 0.9, warning: 0.75 },
	weights: { signature: 1 },
	parts: false,
});

const entries = [
	{ file: "src/a.ts", rel: "src/a.ts" },
	{ file: "src/b.ts", rel: "src/b.ts" },
];

const recordsOf = (root: string): Array<Record<string, any>> =>
	fs
		.readFileSync(indexPath(root), "utf8")
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line));

afterAll(() => {
	for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe("the utils file index", () => {
	it("holds each file's facts in one record, and nothing beside them", () => {
		const root = workspace();
		const cold = factsFor(entries, configOf(root));
		const stored = recordsOf(root).filter((entry) => entry.x?.[SECTION_NAME] !== undefined);

		expect(stored).toHaveLength(2);
		// One record per file, holding that file's facts and no second copy of them.
		const facts = stored.map((entry) => entry.x[SECTION_NAME].facts);
		expect(facts[0]).toHaveLength(cold.descriptors.get("src/a.ts").length);
		expect(facts[1]).toHaveLength(cold.descriptors.get("src/b.ts").length);
		expect(facts[0].map((one: { name: string }) => one.name)).toContain("alphaMarkerOnlyOnce");
		expect(facts[1].map((one: { name: string }) => one.name)).toContain("betaMarkerOnlyOnce");
	});

	it("finds what the cold walk finds when it reads its own index back", () => {
		const root = workspace();
		const cold = factsFor(entries, configOf(root)).descriptors;
		// Nothing cached: the run parses the tree itself, which is when the budget has
		// anything to settle.
		fs.rmSync(indexPath(root), { force: true });
		forgetIndexes();

		const out = spawnSync(
			process.execPath,
			[mainJs, "--index-only", "--repo-root", ".", "--roots", "src", "--index", indexPath(root)],
			{ cwd: root, encoding: "utf8", timeout: 240000 },
		);
		expect(out.status, out.stderr).toBe(0);
		// The streaming walk says what it settled and where, once.
		expect(`${out.stdout}${out.stderr}`).toContain("utils-uniqueness: flushed at");

		forgetIndexes();
		const warm = factsFor(entries, configOf(root));
		expect(warm.descriptors).toEqual(cold);
		expect(warm.written).toBe(0);
	});
});

describe("the utils memory budget", () => {
	it("is an option like any other, defaulting to the tool's own number", () => {
		expect(normalizeOptions({ memoryBudget: 128 }).memoryBudget).toBe(128);
		expect(normalizeOptions({}).memoryBudget).toBe(DEFAULT_MEMORY_BUDGET);
		expect(() => normalizeOptions({ memoryBudget: -2 })).toThrow(/memoryBudget must be a positive number/);
		expect(() => normalizeOptions({ memoryBudget: "lots" })).toThrow(/memoryBudget must be a positive number/);
	});
});
