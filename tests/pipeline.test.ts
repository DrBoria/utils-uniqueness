import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

import { afterAll, expect, it } from "vitest";

// ── THE PIPELINE AS A BLACK BOX ──────────────────────────────────────────────
//
// The real ESLint CLI over a copy of a reference sheet, through the published
// package entry. Nothing here imports the rule or its internals: the messages
// are read from ESLint's JSON, the index from the sqlite file, and file reads
// from a `fs.readFileSync` counter installed in the child process.

const testDir = path.dirname(fileURLToPath(import.meta.url));
const packageDir = path.resolve(testDir, "..");
const repoRoot = path.resolve(packageDir, "..", "..");
const eslint = path.join(packageDir, "node_modules", "eslint", "bin", "eslint.js");
const sheet = path.join(testDir, "references", "Duplicates", "duplicates", "ast", "call-targets");
const workDir = mkdtempSync(path.join(tmpdir(), "md-code-utils-uniqueness-pipeline-"));

afterAll(() => {
	rmSync(workDir, { recursive: true, force: true });
});

const freshRunDir = (name: string): string => {
	const dir = mkdtempSync(path.join(workDir, `${name}-`));
	symlinkSync(path.join(repoRoot, "node_modules"), path.join(dir, "node_modules"), "dir");

	return dir;
};

const configOf = (options: Readonly<Record<string, unknown>>): string =>
	`module.exports = [{ files: ["**/*.ts"], languageOptions: { parser: require("@typescript-eslint/parser") }, plugins: { "md-code-utils": require("@md-code/utils-uniqueness").plugin }, rules: { "md-code-utils/utils-uniqueness": ["error", ${JSON.stringify(options)}] } }];`;

const writeConfig = (dir: string, options: Readonly<Record<string, unknown>>): void => writeFileSync(path.join(dir, "eslint.config.cjs"), configOf(options), "utf8");

const READ_COUNTER = `const fs = require("node:fs");
const original = fs.readFileSync;
const seen = [];
fs.readFileSync = function (file, ...rest) { seen.push(String(file)); return original.call(this, file, ...rest); };
process.on("exit", () => { try { fs.writeFileSync(process.env.UU_READ_LOG, JSON.stringify(seen)); } catch {} });
`;

const runEslint = (dir: string, counter: string | null): string => {
	const env: NodeJS.ProcessEnv = { ...process.env };
	if (counter !== null) {
		writeFileSync(counter, READ_COUNTER, "utf8");
		env.NODE_OPTIONS = `--require ${counter}`;
		env.UU_READ_LOG = path.join(dir, "reads.json");
	}
	const run = spawnSync(process.execPath, [eslint, "--no-warn-ignored", "--config", "eslint.config.cjs", "-f", "json", "."], { cwd: dir, encoding: "utf8", env });
	if (run.stdout.trim() === "") throw new Error(`eslint printed no JSON: ${run.stderr.slice(-1500)}`);

	return run.stdout;
};

const messagesOf = (stdout: string): { ruleId?: string; messageId?: string; message: string; line: number }[] => {
	const report = JSON.parse(stdout) as { messages: { ruleId?: string; messageId?: string; message: string; line: number }[] }[];

	return report.flatMap((file) => file.messages).filter((message) => message.ruleId === "md-code-utils/utils-uniqueness");
};

const copySheet = (dir: string): void => {
	cpSync(sheet, dir, { recursive: true });
	writeConfig(dir, { utilsFolder: ["canon"] });
};

it("a duplicate of a canonical util is one match; a declared known pair is none", () => {
	const plain = freshRunDir("duplicate");
	try {
		copySheet(plain);
		expect(messagesOf(runEslint(plain, null))).toHaveLength(1);
	} finally {
		rmSync(plain, { recursive: true, force: true });
	}

	const excused = freshRunDir("known");
	try {
		cpSync(sheet, excused, { recursive: true });
		writeConfig(excused, { utilsFolder: ["canon"], knownDuplicates: [["a.ts", "canon/b.ts"]] });
		expect(messagesOf(runEslint(excused, null))).toEqual([]);
	} finally {
		rmSync(excused, { recursive: true, force: true });
	}
}, 900_000);

it("a warm second run reads no source file", () => {
	const dir = freshRunDir("warm");
	const counter = path.join(dir, "read-counter.cjs");
	try {
		copySheet(dir);
		expect(messagesOf(runEslint(dir, counter))).toHaveLength(1);
		const first = JSON.parse(readFileSync(path.join(dir, "reads.json"), "utf8")) as string[];
		expect(first.some((file) => file.endsWith("a.ts"))).toBe(true);

		expect(messagesOf(runEslint(dir, counter))).toHaveLength(1);
		const second = JSON.parse(readFileSync(path.join(dir, "reads.json"), "utf8")) as string[];
		const sources = second.filter((file) => file.startsWith(dir) && /\.(ts|tsx|js|jsx)$/.test(file) && !file.endsWith("eslint.config.cjs") && !file.endsWith("read-counter.cjs"));
		expect(sources).toEqual([]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 900_000);

/** The bytes of every source file a run was given. */
const sourceBytesOf = (dir: string): number => {
	const bytes = (folder: string): number =>
		readdirSync(folder, { withFileTypes: true }).reduce((sum, entry) => {
			const abs = path.join(folder, entry.name);
			if (entry.isDirectory()) return sum + (entry.name === "node_modules" ? 0 : bytes(abs));

			return sum + (/\.(ts|tsx|js|jsx)$/.test(entry.name) ? statSync(abs).size : 0);
		}, 0);

	return bytes(dir);
};

/** The bytes of the rule's stored normalized data in the shared index. */
const normalizedBytesOf = (dir: string): { bytes: number; rows: number } => {
	const file = path.join(dir, "node_modules", ".cache", "md-code", "index.sqlite");
	const db = new DatabaseSync(file);
	try {
		const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
		const table = rows.map((row) => row.name).find((name) => name.includes("utils-uniqueness_normalized"));
		if (table === undefined) throw new Error("the index holds no rule-normalized table");
		const quoted = `"${table.split('"').join('""')}"`;
		const size = db.prepare(`SELECT COALESCE(SUM(length(value)), 0) AS bytes, COUNT(*) AS rows FROM ${quoted}`).get() as { bytes: number; rows: number };

		return { bytes: Number(size.bytes), rows: Number(size.rows) };
	} finally {
		db.close();
	}
};

it("the normalized data of ~30 real files stays under 20× the source bytes", () => {
	const dir = freshRunDir("size");
	try {
		const sources: string[] = [];
		const pool = path.join(repoRoot, "packages", "utils", "fs");
		for (const entry of readdirSync(pool)) {
			if (!entry.endsWith(".ts") || entry.endsWith(".test.ts")) continue;
			sources.push(path.join(pool, entry));
			if (sources.length === 30) break;
		}
		for (const extra of ["text", "collection", "math"]) {
			if (sources.length >= 30) break;
			const folder = path.join(repoRoot, "packages", "utils", extra);
			if (!existsSync(folder)) continue;
			for (const entry of readdirSync(folder)) {
				if (!entry.endsWith(".ts") || entry.endsWith(".test.ts")) continue;
				sources.push(path.join(folder, entry));
				if (sources.length === 30) break;
			}
		}
		expect(sources).toHaveLength(30);
		mkdirSync(path.join(dir, "src"), { recursive: true });
		sources.forEach((file, at) => copyFileSync(file, path.join(dir, "src", `f${String(at).padStart(2, "0")}.ts`)));
		writeConfig(dir, { utilsFolder: [] });
		runEslint(dir, null);
		const source = sourceBytesOf(dir);
		const normalized = normalizedBytesOf(dir);
		expect(normalized.rows).toBeGreaterThanOrEqual(30);
		expect(normalized.bytes).toBeLessThan(source * 20);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 900_000);
