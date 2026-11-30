import { afterAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { Linter } = require("eslint");
const plugin = require("../dist/index.js");

// The page is written by the RULE, so the rule path is the one that has to be
// proven: an ESLint `Linter` with this plugin, real files on disk, the exit-hook
// write. Every pair in it must state the two real spans (a function written over
// a dozen lines draws as a dozen lines, never one), the weights the run was given
// in its options, and the share each signal carried.
const dirs: string[] = [];
const pluginDir = path.dirname(new URL(import.meta.url).pathname);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterAll(() => {
	for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

// Plain ES: ESLint's own parser accepts it, and the rule parses the file again
// itself (ts-morph). Long enough that the span is unambiguously multi-line.
const SORTER = `export function %%NAME%%(rows, key) {
	const seen = new Set();
	const out = [];
	for (const row of rows) {
		const value = row[key];
		if (value === undefined || value === null) continue;
		if (seen.has(value)) continue;
		seen.add(value);
		out.push(row);
	}

	return out.sort((a, b) => {
		const left = a[key];
		const right = b[key];

		return left < right ? -1 : left > right ? 1 : 0;
	});
}
`;

const workspace = () => {
	// Inside the package on purpose: `Linter` only applies a flat config to a file
	// its `files` patterns match relative to the working directory.
	const root = fs.mkdtempSync(path.join(pluginDir, "tmp-rule-page-"));
	dirs.push(root);
	fs.mkdirSync(path.join(root, "utils"), { recursive: true });
	fs.mkdirSync(path.join(root, "app"), { recursive: true });
	fs.writeFileSync(path.join(root, "utils", "sort-by-key.ts"), SORTER.replace("%%NAME%%", "sortByKey"));
	fs.writeFileSync(path.join(root, "app", "list.ts"), SORTER.replace("%%NAME%%", "sortRows"));

	return root;
};

const readPayload = (outPath: string) => {
	const html = fs.readFileSync(outPath, "utf8");
	const open = html.indexOf('type="application/json"');
	const start = html.indexOf(">", open) + 1;

	return JSON.parse(html.slice(start, html.indexOf("</script>", start)));
};

describe("what the page states beside a pair the rule found", () => {
	it("the two real spans, the weights of the run and each signal's share", async () => {
		const root = workspace();
		const outPath = path.join(root, "utils-overview.html");
		const filename = path.join(root, "app", "list.ts");
		const weights = { signature: 0.25, structure: 0.3, ast: 0.3, controlFlow: 0.15 };
		const linter = new Linter();
		const messages = linter.verify(
			fs.readFileSync(filename, "utf8"),
			{
				files: ["**/*.ts"],
				languageOptions: { ecmaVersion: 2022, sourceType: "module" },
				plugins: { "md-code-utils": plugin },
				rules: {
					"md-code-utils/utils-uniqueness": [
						"error",
						{
							root,
							utilsFolder: ["utils"],
							exportPath: "reports/utils-catalog.json",
							overviewPath: "utils-overview.html",
							// The shared index is not what this test is about: parse the files.
							indexPath: "off",
							weights,
						},
					],
				},
			},
			filename,
		);

		expect(messages.filter((m) => m.severity === 2)).not.toHaveLength(0);
		// The page is written from a debounced exit hook: one debounce interval.
		await sleep(1500);
		const data = readPayload(outPath);
		expect(data.pairs.length).toBeGreaterThan(0);

		const [pair] = data.pairs;
		// Both sides carry their span, and it is the span of the code: N lines give
		// a start/end N apart, and the lines BETWEEN those numbers are the body.
		// (This page carries the code once — in the diff rows — so the payload's
		// `left`/`right` are the span, and the span is checked against the files.)
		for (const which of ["left", "right"] as const) {
			const span = pair[which];
			const lines = fs.readFileSync(path.join(root, span.path), "utf8").split("\n").slice(span.startLine - 1, span.endLine);
			expect(lines.length).toBe(span.endLine - span.startLine + 1);
			// A function written over a dozen lines must not arrive as one line.
			expect(lines.length).toBeGreaterThan(3);
			expect(lines[0]).toContain("export function");
			expect(lines[lines.length - 1]).toBe("}");
			expect(lines.join("\n")).toContain("seen.add(value);");
		}
		// …and the rows the board draws cover that whole span, on both sides.
		const cellText = (cell: any) =>
			cell == null ? "" : cell.words ? cell.words.map((w: any) => w.text).join("") : (cell.text ?? "");
		for (const column of [0, 1]) {
			const drawn = pair.rows.map((row: any) => cellText(row.cells?.[column] ?? (column === 0 ? row.left : row.right)));
			expect(drawn.length).toBeGreaterThan(3);
			// The board starts at the declaration and ends at the closing brace: the
			// rows it prints are the span, with the identical run folded between them.
			expect(drawn[0]).toContain("export function");
			expect(drawn[drawn.length - 1].trim()).toBe("}");
		}

		// The weights are the ones the active options named, not the defaults.
		expect(data.meta.weights.signature).toBe(weights.signature);
		expect(data.meta.weights.ast).toBe(weights.ast);

		const finding = data.findings.find((f: any) => f.id === pair.findingId);
		expect(finding).toBeTruthy();
		const rows = finding.decision.signals;
		const total = rows.reduce((sum: number, row: any) => sum + (row.applied ? row.weight : 0), 0) || 1;
		const applied = rows.filter((row: any) => row.applied);
		expect(applied.length).toBeGreaterThan(0);
		const top = [...applied].sort((a: any, b: any) => b.contribution - a.contribution)[0];
		expect(top.score).toBeGreaterThan(0);
		expect(top.contribution).toBeGreaterThan(0);
		// The percentage the page prints per lane IS the comparator's number.
		for (const row of applied) expect(row.contribution).toBeCloseTo((row.score * row.weight) / total, 10);
		// The headline sentence says which signal carried the verdict.
		expect(finding.decision.headline).toContain(top.label);
		expect(finding.decision.headline).not.toMatch(/\b0%/);
	});
});
