import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runReferenceSheet } from "@md-code/utils/testing/references";
import type { SheetMessage, SheetRun } from "@md-code/utils/testing/references";
import { afterAll, expect, it } from "vitest";

// ── THE OPTIONS REACH THE VERDICT ──────────────────────────────────────────
//
// One black box: the same reference sheet through the same runner and the same
// config file, with one option per test. `Duplicates/duplicates/ast/call-targets`
// is a duplicate with the defaults, so every change below is read against that
// one baseline run: a cut above the score silences it, a cut below keeps it, and
// a deeper confidence or weight shifts the score the message prints.
//
// The expectations are the model's (higher / lower / present / absent), not a
// number copied from one engine run.

const testDir = path.dirname(fileURLToPath(import.meta.url));
const packageDir = path.resolve(testDir, "..");
const workDir = freshWorkDir("md-code-utils-uniqueness-");
const sheetDir = path.join(testDir, "references/Duplicates/duplicates/ast/call-targets");

/** A fresh work folder, linked to the workspace's modules so a copied sheet config resolves its plugins. */
function freshWorkDir(prefix: string): string {
	const dir = mkdtempSync(path.join(tmpdir(), prefix));
	symlinkSync(path.join(packageDir, "..", "..", "node_modules"), path.join(dir, "node_modules"), "dir");

	return dir;
}

afterAll(() => {
	rmSync(workDir, { recursive: true, force: true });
});

const runSheet = (ruleOptions?: readonly unknown[]): Promise<SheetRun> =>
	runReferenceSheet({
		sheetDir,
		workDir,
		eslintDir: path.join(packageDir, "node_modules/eslint"),
		configFile: path.join(testDir, "sheet-eslint.config.cjs"),
		ruleOptions,
		patterns: ["."],
		ruleId: "md-code-utils/utils-uniqueness",
		timeoutMs: 900_000,
	});

// The sheet runs once with the defaults; every relative claim is read against it.
let defaults: Promise<SheetRun> | undefined;
const baseline = (): Promise<SheetRun> => (defaults ??= runSheet());

const SCORE = /score (\d+\.\d+)/;
const AST = /ast (\d+\.\d+)/;

const numberIn = (messages: readonly SheetMessage[], pattern: RegExp): number => {
	const text = messages[0]?.message ?? "";
	const found = pattern.exec(text);
	if (found === null) throw new Error(`the message names no ${String(pattern)}: ${text}`);

	return Number(found[1]);
};

it("decision.threshold 0.99 silences a duplicate the defaults report", async () => {
	const base = await baseline();
	const run = await runSheet([{ decision: { threshold: 0.99 } }]);

	expect(base.messages).toHaveLength(1);
	expect(run.messages).toEqual([]);
}, 1_200_000);

it("decision.threshold 0.01 keeps the duplicate", async () => {
	const run = await runSheet([{ decision: { threshold: 0.01 } }]);

	expect(run.messages).toHaveLength(1);
}, 1_200_000);

it("confidence.m 50 alone lowers the score below the default cut", async () => {
	const base = await baseline();
	// Volume is `mass / (mass + m)`: a larger m means less confidence per unit of
	// evidence, so the same pair falls under the unchanged 0.5 cut.
	const alone = await runSheet([{ confidence: { m: 50 } }]);
	expect(alone.messages).toEqual([]);
	// The number itself, with the cut opened only far enough to print it.
	const opened = await runSheet([{ confidence: { m: 50 }, decision: { threshold: 0.01 } }]);
	expect(opened.messages).toHaveLength(1);
	expect(numberIn(opened.messages, SCORE)).toBeLessThan(numberIn(base.messages, SCORE));
}, 1_200_000);

it("confidence.m 0 alone raises the score", async () => {
	const base = await baseline();
	const run = await runSheet([{ confidence: { m: 0 } }]);

	expect(run.messages).toHaveLength(1);
	expect(numberIn(run.messages, SCORE)).toBeGreaterThan(numberIn(base.messages, SCORE));
}, 1_200_000);

it("one ast rule weight alone lowers the category and the score", async () => {
	const base = await baseline();
	const weight = { categories: { ast: { rules: { "ast.callTargetName": { scoreWeight: 0.05, evidenceWeight: 0.05 } } } } };
	// A lower evidence weight is less MASS behind the same similarity. The penalty
	// is paid per category — `raw × validity × volume(mass)` — so the ast category
	// itself falls below its ceiling, and the pair with it.
	const openedOptions = [{ ...weight, decision: { threshold: 0.01 } }];
	const alone = await runSheet([weight]);
	const opened = await runSheet(openedOptions);
	const baseOpened = await runSheet([{ decision: { threshold: 0.01 } }]);

	// At the default cut the lighter evidence no longer clears it.
	expect(alone.messages).toEqual([]);
	// With the cut opened the same pair is readable: its category is lower than the
	// baseline's, and so is its score. That is the override reaching the engine.
	expect(opened.messages).toHaveLength(1);
	expect(numberIn(opened.messages, AST)).toBeLessThan(numberIn(baseOpened.messages, AST));
	expect(numberIn(opened.messages, SCORE)).toBeLessThan(numberIn(baseOpened.messages, SCORE));
}, 1_200_000);

it("indexPath and indexFile decide where the index is written", async () => {
	const run = await runSheet([{ indexPath: "custom-index", indexFile: "custom.sqlite" }]);

	// The verdict is unchanged: only the index's place moved.
	expect(run.messages).toHaveLength(1);
	// What the run left behind, read from the run folder itself: the index sits in
	// the configured folder under the configured name.
	expect(run.artifacts).toContain("custom-index/custom.sqlite");
	// And the default folder holds no index, so the option replaced it rather than
	// adding a second copy.
	expect(run.artifacts.filter((file) => file.startsWith("node_modules/.cache/md-code/"))).toEqual([]);
}, 1_200_000);

it("one ast category weight alone does not fail the run", async () => {
	const run = await runSheet([{ categories: { ast: { weight: 0.9 } } }]);

	expect(run.messages).toHaveLength(1);
}, 1_200_000);

it("a typo in the options is a config error", async () => {
	await expect(runSheet([{ decision: { treshold: 0.5 } }])).rejects.toThrow(/treshold/);
}, 1_200_000);
