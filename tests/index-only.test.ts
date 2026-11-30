import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const pluginDir = path.resolve(__dirname, "..");
const mainJs = path.join(pluginDir, "dist", "main.js");

// `--index-only` is a WARM: it fills this tool's section of the shared index and
// says nothing about the workspace. The catalog is a separate artefact with a
// separate caller (`--out`, which `pnpm index:warm` passes), so a bare
// `--index-only --no-config` must not drop one into the stand's `reports/`.
const dirs: string[] = [];
const workspace = () => {
	const root = fs.mkdtempSync(path.join(pluginDir, "tmp-index-only-"));
	dirs.push(root);
	fs.mkdirSync(path.join(root, "utils"), { recursive: true });
	fs.writeFileSync(
		path.join(root, "utils", "clamp.ts"),
		"export function clamp(value, min, max) {\n\tif (value < min) return min;\n\tif (value > max) return max;\n\n\treturn value;\n}\n",
	);

	return root;
};

afterAll(() => {
	for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

const run = (root: string, args: string[]) =>
	execFileSync(process.execPath, [mainJs, ...args], {
		cwd: root,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		timeout: 240000,
	});

const warm = (root: string, extra: string[] = []) =>
	run(root, [
		"--index-only",
		"--no-config",
		"--repo-root",
		".",
		"--roots",
		"utils",
		"--index",
		path.join(root, "file-index.jsonl"),
		...extra,
	]);

describe("--index-only writes the index and nothing else", () => {
	it("leaves no catalog behind when no --out was given", () => {
		const root = workspace();
		const out = warm(root);

		expect(out).toContain("index only: no catalog written");
		expect(fs.existsSync(path.join(root, "file-index.jsonl"))).toBe(true);
		expect(fs.existsSync(path.join(root, "reports", "utils-catalog.json"))).toBe(false);
	});

	it("writes the catalog when the caller names it", () => {
		const root = workspace();
		warm(root, ["--out", "reports/named-catalog.json"]);

		expect(fs.existsSync(path.join(root, "reports", "named-catalog.json"))).toBe(true);
		expect(fs.existsSync(path.join(root, "reports", "utils-catalog.json"))).toBe(false);
	});
});
