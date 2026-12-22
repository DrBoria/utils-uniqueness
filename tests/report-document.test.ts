// The UU report document as a black box of the D-task: a small fixture run
// through `formatUuReport` with a stub stream, then the payload is held against
// the three rules of the brief — the page document carries no ready prose, the
// sentence of a finding lies at most twice, and every signal carries numbers.

import { describe, expect, it } from "vitest";
import fs from "node:fs";

import { encodeMatchBlob } from "@md-code/utils/match/blob";
import type { Observation } from "@md-code/utils/evidence/scoring";
import type { ReportDecision, ReportFinding, ReportPair } from "@md-code/sections/report";
import { UU_DEFAULT_CONFIG, UU_DEFAULT_POLICY } from "@md-code/utils-uniqueness/config/schema";
import type { UuConfig } from "@md-code/utils-uniqueness/config/schema";
import { formatUuReport } from "@md-code/utils-uniqueness/report/format";
import type { UuFinding } from "@md-code/utils-uniqueness/decision-maker/decide";
import type { UuRecordForm } from "@md-code/utils-uniqueness/normalize/tap";

/** A stub record: one name, one file, one span. */
const metaOf = (recordId: number, name: string, fileKey: string, lineStart: number, lineEnd: number) => ({
	fileId: recordId,
	fileKey,
	parentRecordId: null,
	formHash: 1n,
	name,
	lineStart,
	lineEnd,
});

/** A place every fixture observation carries (§5.0: a match carries BOTH sides,
 * a mismatch the ONE side its element is on). The numbers are the same row
 * numbers the forms use, so the report can locate the compared tokens. */
const PLACE_A = { line: 1, column: 0 };
const PLACE_B = { line: 1, column: 1 };

/** The observations a fixture pair carries: one category, all matching. */
const observationsOf = (rule: string): readonly Observation[] => [
	{ category: "ast", rule, state: "match", x: 1, a: PLACE_A, b: PLACE_B },
];

/** The tree prints PARSER KIND NAMES — `IfStatement`, `ReturnStatement`,
 * `VariableStatement`, `Block` — never the vocabulary's short words. A kind name
 * starts with an uppercase letter and contains only letters (the reference page
 * `utils-overview.html` shows exactly this shape). */
const isParserKindName = (name: string): boolean =>
	/^[A-Z][A-Za-z]+$/.test(name) && name !== "";

/** A word label is a reference word (`name`, `param type`, `return type`, `if`)
 * or the reference word followed by a share ` · N%`. The word part is lowercase
 * letters, spaces and hyphens; the optional share is digits and a percent sign. */
const isWordCaption = (label: string): boolean => {
	const parts = label.split(" · ");
	if (parts.length === 0 || parts.length > 2) return false;
	const word = parts[0] ?? "";
	if (word.length === 0) return false;
	const first = word.charCodeAt(0);
	if (first < 97 || first > 122) return false;
	for (let index = 0; index < word.length; index += 1) {
		const code = word.charCodeAt(index);
		const isLower = code >= 97 && code <= 122;
		const isSpace = code === 32;
		const isDash = code === 45;
		if (!isLower && !isSpace && !isDash) return false;
	}
	if (parts.length === 2) {
		const share = parts[1] ?? "";
		if (share.length < 2 || share.charCodeAt(share.length - 1) !== 37) return false;
		for (let index = 0; index < share.length - 1; index += 1) {
			const code = share.charCodeAt(index);
			if (code < 48 || code > 57) return false;
		}
	}

	return true;
};

const config = (): UuConfig => ({ ...UU_DEFAULT_POLICY, ...UU_DEFAULT_CONFIG });

/** Run one duplicate finding through the UU report seam with a stub stream. */
const runDuplicate = () => {
	const appMeta = metaOf(1, "App", "src/app/calcScore", 10, 20);
	const canonMeta = metaOf(2, "Canon", "src/canon/scoreTotal", 30, 40);
	const observations = observationsOf("return_count");
	const stream = {
		rootDir: "/repo",
		indexedFileCount: 2,
		recordCount: 2,
		recordMeta: (id: number) => (id === 1 ? appMeta : id === 2 ? canonMeta : null),
		config: config(),
		readBlob: () => null,
		readCachedMatches: () => encodeMatchBlob(observations),
	};
	const finding: UuFinding = {
		kind: "duplicate",
		recordA: 1,
		recordB: 2,
		score: 0.62,
		tier: 2,
		severity: "error",
		category: "ast",
		groupId: null,
		members: [],
		verdict: { duplicate: true, score: 0.62 },
		categories: { ast: 0.62 },
		metaBlob: new Uint8Array(0),
	};
	const fresh = new Map<string, Uint8Array>([["1:2", encodeMatchBlob(observations)]]);

	return formatUuReport(stream, [finding], fresh);
};

/** Run ONE group finding of three members through the UU report seam. */
const runGroup = () => {
	const metas = {
		1: metaOf(1, "Anchor", "src/app/calcScore", 10, 20),
		2: metaOf(2, "One", "src/app/CopyOne", 30, 40),
		3: metaOf(3, "Two", "src/app/CopyTwo", 50, 60),
		4: metaOf(4, "Three", "src/app/CopyThree", 70, 80),
	};
	const observations = observationsOf("return_count");
	const stream = {
		rootDir: "/repo",
		indexedFileCount: 4,
		recordCount: 4,
		recordMeta: (id: number) => metas[id as keyof typeof metas] ?? null,
		config: config(),
		readBlob: () => null,
		readCachedMatches: () => encodeMatchBlob(observations),
	};
	const finding: UuFinding = {
		kind: "groupOfDuplicates",
		recordA: 1,
		recordB: null,
		score: 0.62,
		tier: 2,
		severity: "error",
		category: "ast",
		groupId: null,
		members: [2, 3, 4],
		verdict: { duplicate: true, score: 0.62 },
		categories: { ast: 0.62 },
		metaBlob: new Uint8Array(0),
	};
	const fresh = new Map<string, Uint8Array>([
		["1:2", encodeMatchBlob(observations)],
		["1:3", encodeMatchBlob(observations)],
		["1:4", encodeMatchBlob(observations)],
	]);

	return formatUuReport(stream, [finding], fresh);
};

describe("utils-uniqueness report document (D)", () => {
	it("holds no ready prose in the pair and the finding", () => {
		const { htmlPayload } = runDuplicate();
		const pair = htmlPayload.pairs[0] as ReportPair | undefined;
		const finding = htmlPayload.findings[0] as ReportFinding | undefined;

		expect(pair, "the run carries one pair").toBeDefined();
		expect(finding, "the run carries one finding").toBeDefined();
		if (pair === undefined || finding === undefined) return;

		const cliText = pair.cli ?? "";
		expect(cliText).not.toContain("places  ");
		expect(cliText).not.toContain("n/k ");
		expect(finding.message ?? "").not.toContain("places  ");
		expect(finding.message ?? "").not.toContain("n/k ");
	});

	it("holds the sentence of the finding at most twice", () => {
		const { htmlPayload } = runDuplicate();
		const finding = htmlPayload.findings[0] as ReportFinding | undefined;
		if (finding === undefined) return;

		const sentence = finding.message ?? "";
		expect(sentence, "the finding states a sentence").not.toBe("");
		const text = JSON.stringify(finding);
		let count = 0;
		let from = text.indexOf(sentence);
		while (from !== -1) {
			count += 1;
			from = text.indexOf(sentence, from + sentence.length);
		}
		expect(count, "the sentence lies at most twice").toBeLessThanOrEqual(2);
	});

	it("gives every signal numeric score, n, weight and contribution", () => {
		const { htmlPayload } = runDuplicate();
		const finding = htmlPayload.findings[0] as ReportFinding | undefined;
		const decision = finding?.decision as ReportDecision | undefined;

		expect(decision, "the finding carries a decision").toBeDefined();
		if (decision === undefined) return;
		expect(decision.signals?.length ?? 0).toBeGreaterThan(0);
		for (const signal of decision.signals ?? []) {
			expect(typeof signal.score).toBe("number");
			expect(typeof signal.n).toBe("number");
			expect(typeof signal.weight).toBe("number");
			expect(typeof signal.contribution).toBe("number");
			expect(Number.isFinite(signal.score)).toBe(true);
			expect(Number.isFinite(signal.n)).toBe(true);
			expect(Number.isFinite(signal.weight)).toBe(true);
			expect(Number.isFinite(signal.contribution)).toBe(true);
		}
	});

	it("turns a group of three members into ONE finding row", () => {
		const { htmlPayload } = runGroup();
		const groupRows = htmlPayload.findings.filter((finding) => finding.kind === "groupOfDuplicates");
		const memberPairs = htmlPayload.pairs.filter((pair) => pair.memberOf !== undefined);

		expect(groupRows, "one group row, not one row per member").toHaveLength(1);
		expect(htmlPayload.findings.length, "the rows are the findings of the stats").toBe(
			htmlPayload.stats.findings,
		);
		const groupRow = groupRows[0];
		expect(groupRow, "the group row carries the group id").toBeDefined();
		if (groupRow === undefined) return;
		expect(String(groupRow.id)).toMatch(/^groupOfDuplicates:/);
		expect(groupRow.message ?? "", "the group row carries the group message").toContain(
			"Group of duplicates",
		);

		expect(memberPairs, "one pair per member, each naming the group").toHaveLength(3);
		for (const pair of memberPairs) {
			expect(pair.memberOf, "every member pair names the group").toBe(groupRow.groupId);
			const cli = pair.cli ?? "";
			expect(cli.length, "the member pair states its own short sentence").toBeLessThan(400);
			expect(cli).not.toContain("Group of duplicates");
			expect(cli).not.toContain("\n  ");
		}

		const message = groupRow.message ?? "";
		let count = 0;
		let from = JSON.stringify(htmlPayload.findings).indexOf(message);
		while (from !== -1) {
			count += 1;
			from = JSON.stringify(htmlPayload.findings).indexOf(message, from + message.length);
		}
		expect(count, "the group message lies at most twice in the rows").toBeLessThanOrEqual(2);
	});

	it("draws no block-layer arcs: the pair's lanes come from the matchers only", () => {
		fs.mkdirSync(".scratch/block-lane-fixture", { recursive: true });
		const leftFile = ".scratch/block-lane-fixture/a.ts";
		const rightFile = ".scratch/block-lane-fixture/b.ts";
		// The two bodies differ by ONE line in the middle: a `return` with a call
		// on the left and without on the right. The row verdicts still sit on the
		// pair's rows (the Detail panel reads them), but the board's arcs are the
		// matchers' own — a pair run WITHOUT forms and observations carries none,
		// and no block layer is added on top.
		const leftLines = [
			"function calcScore(items: readonly string[]): number {",
			"  const total = items.length;",
			"  return calcTotal(total) * 2;",
			"  if (total > 0) return total;",
			"}",
		];
		const rightLines = [
			"function calcScore(items: readonly string[]): number {",
			"  const total = items.length;",
			"  return total * 2;",
			"  if (total > 0) return total;",
			"}",
		];
		fs.writeFileSync(leftFile, `${leftLines.join("\n")}\n`);
		fs.writeFileSync(rightFile, `${rightLines.join("\n")}\n`);

		try {
			const appMeta = metaOf(1, "calcScore", leftFile, 1, 5);
			const canonMeta = metaOf(2, "calcScore", rightFile, 1, 5);
			const stream = {
				rootDir: process.cwd(),
				indexedFileCount: 2,
				recordCount: 2,
				recordMeta: (id: number) => (id === 1 ? appMeta : id === 2 ? canonMeta : null),
				config: config(),
				readBlob: () => null,
				readCachedMatches: () => null,
			};
			const finding: UuFinding = {
				kind: "duplicate",
				recordA: 1,
				recordB: 2,
				score: 0.62,
				tier: 2,
				severity: "error",
				category: "structure",
				groupId: null,
				members: [],
				verdict: { duplicate: true, score: 0.62 },
				categories: { structure: 0.62 },
				metaBlob: new Uint8Array(0),
			};
			const { htmlPayload } = formatUuReport(stream, [finding], new Map());
			const pair = htmlPayload.pairs[0] as ReportPair | undefined;

			expect(pair, "the run carries one pair").toBeDefined();
			if (pair === undefined) return;

			const lanes = [
				...(pair.connections ?? []),
				...(pair.structureConnections ?? []),
				...(pair.controlFlowConnections ?? []),
			];
			expect(lanes.length, "the formless run carries no lanes at all").toBe(0);
			expect(pair.rows, "the pair still carries its rows").toBeDefined();
			expect(pair.rows?.length ?? 0, "the pair's rows are the diff's rows").toBeGreaterThan(0);
		} finally {
			fs.rmSync(".scratch/block-lane-fixture", { recursive: true, force: true });
		}
	});

	it("labels a comparison with its word, its share when not identical, nothing else", () => {
		fs.mkdirSync(".scratch/caption-fixture", { recursive: true });
		const leftFile = ".scratch/caption-fixture/a.ts";
		const rightFile = ".scratch/caption-fixture/b.ts";
		fs.writeFileSync(leftFile, "function countMarkdownHeadings(text: string): number {\n\treturn 1;\n}\n");
		fs.writeFileSync(rightFile, "function numberValue(text: string): number {\n\treturn 2;\n}\n");

		try {
			const appMeta = metaOf(1, "countMarkdownHeadings", leftFile, 1, 3);
			const canonMeta = metaOf(2, "numberValue", rightFile, 1, 3);
			const observations: readonly Observation[] = [
				{ category: "signature", rule: "declaredName", state: "mismatch", x: 0.2, a: PLACE_A },
				{ category: "signature", rule: "paramType", state: "match", x: 1, correlationKey: "type:string", a: PLACE_A, b: PLACE_B },
				{ category: "signature", rule: "returnType", state: "match", x: 1, a: PLACE_A, b: PLACE_B },
			];
			const formOf = (name: string): UuRecordForm => ({
				localKey: name,
				name,
				lineStart: 1,
				lineEnd: 3,
				lines: { start: 1, end: 3 },
				signature: { declaredName: name, paramTypes: ["string"], returnType: "number" },
				structure: {},
				returnExits: [1],
				ast: { calls: {}, operators: {}, literals: {}, identifiers: {} },
				controlFlow: { steps: [], varKeywords: {} },
			});
			const stream = {
				rootDir: process.cwd(),
				indexedFileCount: 2,
				recordCount: 2,
				recordMeta: (id: number) => (id === 1 ? appMeta : id === 2 ? canonMeta : null),
				config: config(),
				readBlob: (id: number) => (id === 1 ? formOf("countMarkdownHeadings") : formOf("numberValue")),
				readCachedMatches: () => encodeMatchBlob(observations),
			};
			const finding: UuFinding = {
				kind: "duplicate",
				recordA: 1,
				recordB: 2,
				score: 0.62,
				tier: 2,
				severity: "error",
				category: "signature",
				groupId: null,
				members: [],
				verdict: { duplicate: true, score: 0.62 },
				categories: { signature: 0.62 },
				metaBlob: new Uint8Array(0),
			};
			const fresh = new Map<string, Uint8Array>([["1:2", encodeMatchBlob(observations)]]);
			const { htmlPayload, diagnostics } = formatUuReport(stream, [finding], fresh);
			const pair = htmlPayload.pairs[0] as ReportPair | undefined;
			const labels = Object.values(pair?.links ?? {}).flat().map((link) => link.label ?? "");

			// `name · 20%` — the share is what is left of the name, printed at the
			// end; the two identical pieces carry their word alone, no share.
			expect(labels, "the pair carries the three word labels").toEqual([
				expect.stringMatching(/^name · 20%$/),
				expect.stringMatching(/^param type$/),
				expect.stringMatching(/^return type$/),
			]);
			for (const label of labels) {
				expect(label, "no label carries an arrow").not.toContain("↔");
				expect(label, "no label prints the compared values").not.toContain("countMarkdownHeadings");
				expect(label, "no label prints a state word").not.toBe("same");
				expect(label, "no label prints a state word").not.toBe("differs");
				expect(isWordCaption(label), "is a word (or a word with a share)").toBe(true);
			}
			// The CLI prints one line per scored observation: rule, x and the two
			// observation places (1-based line and column).
			const detail = String(
				(diagnostics[0]?.data ?? {})["detail"] ?? "",
			);
			expect(detail, "the detail counts the three observations").toContain("links 3");
			expect(detail, "the detail carries the name observation line").toContain("declaredName  0.2  a:2:1 ↔ —");
			expect(detail, "the detail carries the param type observation line").toContain("paramType  1  a:2:1 ↔ b:2:2");
			expect(detail, "the detail carries the return type observation line").toContain("returnType  1  a:2:1 ↔ b:2:2");
		} finally {
			fs.rmSync(".scratch/caption-fixture", { recursive: true, force: true });
		}
	});

	it("draws one Control-flow arc per kind of step: no second arc for the same row", () => {
		fs.mkdirSync(".scratch/flow-steps-fixture", { recursive: true });
		const leftFile = ".scratch/flow-steps-fixture/a.ts";
		const rightFile = ".scratch/flow-steps-fixture/b.ts";
		// The body carries one declaration (`var`), one assignment (`=`), one
		// `if`, one `return` and one call — the five steps the Control-flow tab
		// draws, each on its own row. `steps` is the normal form the matcher
		// feeds the builder.
		const leftText = "function f(a: number): number {\n  var b;\n  b = a * 2;\n  if (b > 2) {\n    return 1;\n  }\n  return f(b);\n}\n";
		const rightText = "function f(a: number): number {\n  var b;\n  b = a * 2;\n  if (b > 2) {\n    return 1;\n  }\n  return f(b);\n}\n";
		fs.writeFileSync(leftFile, leftText);
		fs.writeFileSync(rightFile, rightText);

		try {
			const appMeta = metaOf(1, "f", leftFile, 1, 8);
			const canonMeta = metaOf(2, "f", rightFile, 1, 8);
			const steps = ["var:decl", "assign", "branch:if", "return", "call"] as const;
			const stepLines = [0, 1, 2, 3, 5] as const;
			const observations: readonly Observation[] = [
				...steps.map((_step, index) => {
					const line = stepLines[index] ?? 0;
					return {
						category: "control-flow",
						rule: "stepKind",
						state: "match",
						x: 1,
						a: { line, column: 2 },
						b: { line, column: 2 },
					};
				}),
				{ category: "control-flow", rule: "varKeyword", state: "match", x: 1, a: { line: 0, column: 2 }, b: { line: 0, column: 2 } },
			];
			const formOf = (name: string): UuRecordForm => ({
				localKey: name,
				name,
				lineStart: 1,
				lineEnd: 8,
				lines: { start: 1, end: 8 },
				signature: { declaredName: name, paramTypes: ["number"], returnType: "number" },
				structure: {},
				returnExits: [1],
				ast: { calls: {}, operators: {}, literals: {}, identifiers: {} },
				controlFlow: { steps, varKeywords: { var: 1 } },
			});
			const stream = {
				rootDir: process.cwd(),
				indexedFileCount: 2,
				recordCount: 2,
				recordMeta: (id: number) => (id === 1 ? appMeta : id === 2 ? canonMeta : null),
				config: config(),
				readBlob: (id: number) => (id === 1 ? formOf("f") : formOf("f")),
				readCachedMatches: () => encodeMatchBlob(observations),
			};
			const finding: UuFinding = {
				kind: "duplicate",
				recordA: 1,
				recordB: 2,
				score: 0.62,
				tier: 2,
				severity: "error",
				category: "control-flow",
				groupId: null,
				members: [],
				verdict: { duplicate: true, score: 0.62 },
				categories: { "control-flow": 0.62 },
				metaBlob: new Uint8Array(0),
			};
			const fresh = new Map<string, Uint8Array>([["1:2", encodeMatchBlob(observations)]]);
			const { htmlPayload } = formatUuReport(stream, [finding], fresh);
			const pair = htmlPayload.pairs[0] as ReportPair | undefined;

			expect(pair, "the run carries one pair").toBeDefined();
			if (pair === undefined) return;
			const lanes = pair.controlFlowConnections ?? [];
			// ONE ribbon per observation: six observations → six lanes, each
			// carrying its rule word and its own ends.
			expect(lanes.map((lane) => String(lane.label ?? ""))).toEqual(["step", "step", "step", "step", "step", "var"]);
			expect(lanes.map((lane) => lane.connectionId)).toEqual([
				"controlFlow:step:1",
				"controlFlow:step:2",
				"controlFlow:step:3",
				"controlFlow:step:4",
				"controlFlow:step:5",
				"controlFlow:var:1",
			]);
			const expectedRows = ["1", "2", "3", "4", "6", "1"];
			lanes.forEach((lane, index) => {
				const row = expectedRows[index];
				expect(lane.ends?.find((end) => end.column === "0")?.items.map(String), `left row of lane ${index}`).toEqual([row]);
				expect(lane.ends?.find((end) => end.column === "1")?.items.map(String), `right row of lane ${index}`).toEqual([row]);
				expect((lane.segments ?? []).length, `lane ${index} is one ribbon`).toBeLessThanOrEqual(1);
			});
		} finally {
			fs.rmSync(".scratch/flow-steps-fixture", { recursive: true, force: true });
		}
	});

	it("keeps same-word observations as separate lanes, one per observation", () => {
		fs.mkdirSync(".scratch/merged-lanes-fixture", { recursive: true });
		const leftFile = ".scratch/merged-lanes-fixture/a.ts";
		const rightFile = ".scratch/merged-lanes-fixture/b.ts";
		// Three `if` statements on each side, ONE word `if` on the board: the
		// left body starts at row 1 and carries its three `if`s at rows 7, 11,
		// 15; the right body starts at row 25 of its own file and carries its
		// three `if`s at rows 25, 26, 28. Each observation is its own lane with
		// its own two ends, never one merged lane.
		const leftLines = [
			"function f(base: number, factor: number): number {", // 1
			"  const doubled = base * factor;", // 2
			"", // 3
			"  let result = doubled;", // 4
			"  result += 2;", // 5
			"", // 6
			"  if (base > 0) {", // 7 — first `if` of the left body
			"    result += 1;", // 8
			"  }", // 9
			"", // 10
			"  if (factor > 1) {", // 11 — second `if`
			"    result += 10;", // 12
			"  }", // 13
			"", // 14
			"  if (doubled > 3) {", // 15 — third `if`
			"    result += 100;", // 16
			"  }", // 17
			"  return result;", // 18
			"}", // 19
		];
		const rightLines = [
			...Array.from({ length: 24 }, (_unused, row) => `// fill ${row + 1}`), // 1–24
			"  if (base > 0) {", // 25 — first `if` of the right body
			"  if (factor > 1) {", // 26 — second `if`
			"    return 1;", // 27
			"  if (doubled > 3) {", // 28 — third `if`
			"    return 2;", // 29
			"  }", // 30
		];
		fs.writeFileSync(leftFile, `${leftLines.join("\n")}\n`);
		fs.writeFileSync(rightFile, `${rightLines.join("\n")}\n`);

		try {
			const appMeta = metaOf(1, "f", leftFile, 1, 19);
			const canonMeta = metaOf(2, "f", rightFile, 25, 30);
			const observations: readonly Observation[] = [
				{ category: "structure", rule: "BRANCH{if}", state: "match", x: 1, a: { line: 6, column: 2 }, b: { line: 24, column: 2 } },
				{ category: "structure", rule: "BRANCH{if}", state: "match", x: 1, a: { line: 10, column: 2 }, b: { line: 25, column: 2 } },
				{ category: "structure", rule: "BRANCH{if}", state: "match", x: 1, a: { line: 14, column: 2 }, b: { line: 27, column: 2 } },
			];
			const formOf = (name: string): UuRecordForm => ({
				localKey: name,
				name,
				lineStart: 1,
				lineEnd: 19,
				lines: { start: 1, end: 19 },
				signature: { declaredName: name, paramTypes: ["number", "number"], returnType: "number" },
				structure: { "BRANCH{if}": 3 },
				returnExits: [1],
				ast: { calls: {}, operators: {}, literals: {}, identifiers: {} },
				controlFlow: { steps: [], varKeywords: {} },
			});
			const stream = {
				rootDir: process.cwd(),
				indexedFileCount: 2,
				recordCount: 2,
				recordMeta: (id: number) => (id === 1 ? appMeta : id === 2 ? canonMeta : null),
				config: config(),
				readBlob: (id: number) => (id === 1 ? formOf("f") : formOf("f")),
				readCachedMatches: () => encodeMatchBlob(observations),
			};
			const finding: UuFinding = {
				kind: "duplicate",
				recordA: 1,
				recordB: 2,
				score: 0.62,
				tier: 2,
				severity: "error",
				category: "structure",
				groupId: null,
				members: [],
				verdict: { duplicate: true, score: 0.62 },
				categories: { structure: 0.62 },
				metaBlob: new Uint8Array(0),
			};
			const fresh = new Map<string, Uint8Array>([["1:2", encodeMatchBlob(observations)]]);
			const { htmlPayload } = formatUuReport(stream, [finding], fresh);
			const pair = htmlPayload.pairs[0] as ReportPair | undefined;

			expect(pair, "the run carries one pair").toBeDefined();
			if (pair === undefined) return;
			const lanes = pair.structureConnections ?? [];
			const ifLanes = lanes.filter((lane) => String(lane.label ?? "").split(" · ")[0] === "if");
			expect(ifLanes.length, "THREE `if`s are THREE lanes, one per observation").toBe(3);
			expect(ifLanes.map((lane) => lane.connectionId)).toEqual(["structure:if:1", "structure:if:2", "structure:if:3"]);
			const leftRows = ["7", "11", "15"];
			const rightRows = ["25", "26", "28"];
			ifLanes.forEach((lane, index) => {
				expect(String(lane.label ?? ""), `lane ${index} carries the word if`).toBe("if");
				expect((lane.segments ?? []).length, `lane ${index} is one ribbon`).toBeLessThanOrEqual(1);
				const endRows = (column: string): string[] =>
					(lane.ends ?? []).find((end) => end.column === column)?.items.map((row) => String(row)) ?? [];
				expect(endRows("0"), `left row of lane ${index}`).toEqual([leftRows[index]]);
				expect(endRows("1"), `right row of lane ${index}`).toEqual([rightRows[index]]);
				const marks = lane.marks ?? [];
				expect(marks.map((mark) => mark.column).sort(), `lane ${index} marks both sides`).toEqual(["0", "1"]);
			});
			// The links tables stay COMPLETE: three `if` links with their lines,
			// no occurrence removed.
			const structureLinks = pair.links?.structure ?? [];
			const ifLinks = structureLinks.filter((link) => String(link.label ?? "").split(" · ")[0] === "if");
			expect(ifLinks.length, "the links stay complete: three `if` links").toBe(3);
			expect(ifLinks.map((link) => link.left?.line), "the `if` links carry their left lines").toEqual([7, 11, 15]);
			expect(ifLinks.map((link) => link.right?.line), "the `if` links carry their right lines").toEqual([25, 26, 28]);
		} finally {
			fs.rmSync(".scratch/merged-lanes-fixture", { recursive: true, force: true });
		}
	});

	/** Flatten a tree into all its nodes, root first, children after parent. */
const collectAllNodes = (root: readonly unknown[]): readonly unknown[][] => {
	const out: readonly unknown[][] = [root];
	const kids = (root[3] ?? []) as readonly unknown[][];
	for (const kid of kids) out.push(...collectAllNodes(kid));
	return out;
};

it("builds the AST tab as trees of nested nodes, matched blocks and no state word", () => {
		fs.mkdirSync(".scratch/ast-tab-fixture", { recursive: true });
		const leftFile = ".scratch/ast-tab-fixture/a.ts";
		const rightFile = ".scratch/ast-tab-fixture/b.ts";
		// The two bodies share the shape of the pair: one `if` guard and one
		// `return` whose value is a ternary. The left reads `text ? matches.length
		// : 0`; the right reads `Number.isFinite(parsed) ? parsed : 0` — a call
		// where the left had a member, so that one piece is one-sided.
		const leftText = "function calcScore(text: string, matches: readonly string[]): number {\n\tif (!text) return 0;\n\n\treturn text ? matches.length : 0;\n}\n";
		const rightText = "function calcScore(value: string, parsed: readonly number[]): number {\n\tif (!value) return 0;\n\n\treturn Number.isFinite(parsed) ? parsed : 0;\n}\n";
		fs.writeFileSync(leftFile, leftText);
		fs.writeFileSync(rightFile, rightText);

		try {
			const appMeta = metaOf(1, "calcScore", leftFile, 1, 5);
			const canonMeta = metaOf(2, "calcScore", rightFile, 1, 5);
			// The matcher's own AST observations: the call and the operator match,
			// the literal matches, the identifiers differ (the names were renamed).
			const observations: readonly Observation[] = [
				{ category: "ast", rule: "callTargetName", state: "match", x: 1, a: PLACE_A, b: PLACE_B },
				{ category: "ast", rule: "operator", state: "match", x: 1, a: PLACE_A, b: PLACE_B },
				{ category: "ast", rule: "literalValue", state: "match", x: 1, a: PLACE_A, b: PLACE_B },
				{ category: "ast", rule: "identifierShape", state: "mismatch", x: 0, a: PLACE_A },
			];
			const formOf = (name: string): UuRecordForm => ({
				localKey: name,
				name,
				lineStart: 1,
				lineEnd: 5,
				lines: { start: 1, end: 5 },
				signature: { declaredName: name, paramTypes: ["string", "readonly number[]"], returnType: "number" },
				structure: {},
				returnExits: [2, 4],
				ast: { calls: {}, operators: {}, literals: {}, identifiers: {} },
				controlFlow: { steps: ["branch:if", "return", "return"], varKeywords: {} },
			});
			const stream = {
				rootDir: process.cwd(),
				indexedFileCount: 2,
				recordCount: 2,
				recordMeta: (id: number) => (id === 1 ? appMeta : id === 2 ? canonMeta : null),
				config: config(),
				readBlob: () => formOf("calcScore"),
				readCachedMatches: () => encodeMatchBlob(observations),
			};
			const finding: UuFinding = {
				kind: "duplicate",
				recordA: 1,
				recordB: 2,
				score: 0.62,
				tier: 2,
				severity: "error",
				category: "ast",
				groupId: null,
				members: [],
				verdict: { duplicate: true, score: 0.62 },
				categories: { ast: 0.62 },
				metaBlob: new Uint8Array(0),
			};
			const fresh = new Map<string, Uint8Array>([["1:2", encodeMatchBlob(observations)]]);
			const { htmlPayload } = formatUuReport(stream, [finding], fresh);
			const pair = htmlPayload.pairs[0] as ReportPair | undefined;

			expect(pair, "the run carries one pair").toBeDefined();
			if (pair === undefined) return;

			// Column 2 / column 4 carry a TREE, not a flat list: the root has
			// children, and the tree nests at least three deep (`return → cond →
			// call → ident`).
			const ast = pair.analysis?.ast;
			expect(ast, "the pair carries an AST analysis").toBeDefined();
			if (ast === undefined) return;
			const left = ast.left;
			expect(left, "the left side carries a tree").toBeDefined();
			if (left === undefined || left === null) return;
			expect(Array.isArray(left[3]), "the tree root has a children array").toBe(true);
			expect((left[3] ?? []).length, "the tree root has children (it is a statement)").toBeGreaterThan(0);

			const depthOf = (node: readonly unknown[]): number => {
				const kids = (node[3] ?? []) as readonly unknown[][];
				let max = 0;
				for (const kid of kids) max = Math.max(max, depthOf(kid));

				return max + 1;
			};
			expect(depthOf(left), "the tree nests at least three deep").toBeGreaterThanOrEqual(3);

			// The root IS the body: the kind name is `Block`, and its children are
			// the body's statements DIRECTLY — the function wrapper and the
			// scaffolding never sit between the root and the first one.
			expect(left[0], "the root carries the kind name").toBe("Block");
			const rootKids = (left[3] ?? []) as readonly unknown[][];
			expect(rootKids.map((kid) => String(kid[0])), "the root's children are the body's statements").toEqual(["IfStatement", "ReturnStatement"]);

			// The tree prints PARSER KIND NAMES at index 0, never a short word:
			// the reference page `utils-overview.html` shows exactly this shape.
			for (const node of [left, ...(left[3] ?? []) as readonly unknown[][]]) {
				expect(typeof node[0], "every node carries a kind name").toBe("string");
				expect(isParserKindName(String(node[0])), `the kind name ${String(node[0])} is a parser kind name`).toBe(true);
			}

			// The trees carry no alignment block index any more: the third slot is −1
			// on every node, and the lanes carry the observations with their places.
			const allNodes = [left, ...collectAllNodes(left)];
			for (const node of allNodes) {
				expect(node[2], "the removed block slot is −1").toBe(-1);
			}

			// The leaves carry the kind name at index 0 (`FirstLiteralToken`) and
			// the short word at index 1 (`lit`).
			const litNode = rootKids[0]?.[3]?.[1]?.[3]?.[0] as readonly unknown[] | undefined;
			expect(litNode?.[0], "a literal node carries its kind name").toBe("FirstLiteralToken");
			expect(litNode?.[1], "a literal node carries the word `lit`").toBe("lit");

			// One lane per AST observation, carrying the matcher rule word and the
			// observation places (1-based report line, 0-based columns).
			const lanes = ast.lanes ?? [];
			expect(lanes.map((lane) => lane.rule)).toEqual([
				"callTargetName",
				"operator",
				"literalValue",
				"identifierShape",
			]);
			expect(lanes.map((lane) => lane.id)).toEqual([
				"ast:callTargetName:1",
				"ast:operator:1",
				"ast:literalValue:1",
				"ast:identifierShape:1",
			]);
			expect(lanes.map((lane) => lane.state)).toEqual(["match", "match", "match", "mismatch"]);
			for (const lane of lanes.slice(0, 3)) {
				expect(lane.a?.line, `lane ${lane.id} carries the left place`).toBe(2);
				expect(lane.b?.line, `lane ${lane.id} carries the right place`).toBe(2);
			}
			expect(lanes[3]?.a?.line, "the mismatch carries the side it has").toBe(2);
			expect(lanes[3]?.b, "the mismatch has no right place").toBeUndefined();

			// No caption anywhere in the pair's lanes carries a state word.
			const captions = [
				...(pair.connections ?? []),
				...(pair.structureConnections ?? []),
				...(pair.controlFlowConnections ?? []),
			].map((lane) => String(lane.label ?? ""));
			for (const caption of captions) {
				expect(caption, "no caption prints a state word").not.toContain("same");
				expect(caption, "no caption prints a state word").not.toContain("differs");
			}
		} finally {
			fs.rmSync(".scratch/ast-tab-fixture", { recursive: true, force: true });
		}
	});

	it("draws the call mark under the real callee, never the keyword in front", () => {
		fs.mkdirSync(".scratch/call-keyword-fixture", { recursive: true });
		const leftFile = ".scratch/call-keyword-fixture/a.ts";
		const rightFile = ".scratch/call-keyword-fixture/b.ts";
		// The task's body, as the pair's three lines: one `if` with a call inside
		// its test (`list.includes(x)`), one `while` with two calls (`go(x)`,
		// `step(x)`), one `return`. The old call pattern matched the `if` keyword
		// as a call target; the fix binds every call observation to a real callee.
		const leftLines = [
			"if (list.includes(x)) return \"a\";",
			"while (go(x)) { step(x) }",
			"return \"b\";",
		];
		const rightLines = [
			"if (items.includes(y)) return \"a\";",
			"while (run(y)) { walk(y) }",
			"return \"b\";",
		];
		fs.writeFileSync(leftFile, `${leftLines.join("\n")}\n`);
		fs.writeFileSync(rightFile, `${rightLines.join("\n")}\n`);

		try {
			const appMeta = metaOf(1, "check", leftFile, 1, 3);
			const canonMeta = metaOf(2, "check", rightFile, 1, 3);
			// One observation per construct the tab must draw: the `if`, the
			// `while`, the three calls (`includes`, `go`, `step`) and the `return`,
			// each carrying its real source place.
			const observations: readonly Observation[] = [
				{ category: "structure", rule: "BRANCH{if}", state: "match", x: 1, a: { line: 0, column: 0, columnEnd: 2 }, b: { line: 0, column: 0, columnEnd: 2 } },
				{ category: "structure", rule: "LOOP{while}", state: "match", x: 1, a: { line: 1, column: 0, columnEnd: 5 }, b: { line: 1, column: 0, columnEnd: 5 } },
				{ category: "structure", rule: "CALL", state: "match", x: 1, a: { line: 0, column: 9, columnEnd: 17 }, b: { line: 0, column: 10, columnEnd: 18 } },
				{ category: "structure", rule: "CALL", state: "match", x: 1, a: { line: 1, column: 7, columnEnd: 9 }, b: { line: 1, column: 7, columnEnd: 10 } },
				{ category: "structure", rule: "CALL", state: "match", x: 1, a: { line: 1, column: 16, columnEnd: 20 }, b: { line: 1, column: 17, columnEnd: 21 } },
				{ category: "structure", rule: "RETURN", state: "match", x: 1, a: { line: 0, column: 22, columnEnd: 28 }, b: { line: 0, column: 23, columnEnd: 29 } },
			];
			const formOf = (name: string): UuRecordForm => ({
				localKey: name,
				name,
				lineStart: 1,
				lineEnd: 3,
				lines: { start: 1, end: 3 },
				signature: { declaredName: name, paramTypes: [], returnType: "void" },
				structure: { "BRANCH{if}": 1, "LOOP{while}": 1, CALL: 3, RETURN: 1 },
				returnExits: [1],
				ast: { calls: {}, operators: {}, literals: {}, identifiers: {} },
				controlFlow: { steps: [], varKeywords: {} },
			});
			const stream = {
				rootDir: process.cwd(),
				indexedFileCount: 2,
				recordCount: 2,
				recordMeta: (id: number) => (id === 1 ? appMeta : id === 2 ? canonMeta : null),
				config: config(),
				readBlob: (id: number) => (id === 1 ? formOf("check") : formOf("check")),
				readCachedMatches: () => encodeMatchBlob(observations),
			};
			const finding: UuFinding = {
				kind: "duplicate",
				recordA: 1,
				recordB: 2,
				score: 0.62,
				tier: 2,
				severity: "error",
				category: "structure",
				groupId: null,
				members: [],
				verdict: { duplicate: true, score: 0.62 },
				categories: { structure: 0.62 },
				metaBlob: new Uint8Array(0),
			};
			const fresh = new Map<string, Uint8Array>([["1:2", encodeMatchBlob(observations)]]);
			const { htmlPayload } = formatUuReport(stream, [finding], fresh);
			const pair = htmlPayload.pairs[0] as ReportPair | undefined;

			expect(pair, "the run carries one pair").toBeDefined();
			if (pair === undefined) return;

			const wordOf = (link: { readonly label?: string }): string => String(link.label ?? "").split(" · ")[0] ?? "";
			const textOf = (end: { readonly line?: number; readonly from?: number; readonly to?: number } | null | undefined, lines: readonly string[]): string =>
				end === null || end === undefined || end.line === undefined ? "" : (lines[end.line - 1] ?? "").slice(end.from ?? 0, end.to ?? 0);
			const structureLinks = pair.links?.structure ?? [];

			// The first row carries exactly `if`, `call`, `return` — and the
			// `call` is `includes`, never the `if` keyword in front of it.
			const firstRow = structureLinks.filter((link) => link.left?.line === 1);
			expect(firstRow.map(wordOf).sort(), "row 1 carries exactly if, call, return").toEqual(
				["call", "if", "return"],
			);
			const firstCall = firstRow.find((link) => wordOf(link) === "call");
			expect(firstCall, "row 1 carries the call").toBeDefined();
			expect(textOf(firstCall?.left, leftLines), "the call marks `includes`, not `if`").toBe("includes");
			expect(textOf(firstCall?.right, rightLines), "the right call marks `includes`").toBe("includes");

			// The second row carries the loop word and the two calls, each at
			// its own range (`go`, `step`) — never a keyword.
			const secondRow = structureLinks.filter((link) => link.left?.line === 2);
			expect(secondRow.map(wordOf).sort(), "row 2 carries while and the two calls").toEqual(
				["call", "call", "while"],
			);
			const secondCalls = secondRow.filter((link) => wordOf(link) === "call");
			expect(secondCalls.map((link) => textOf(link.left, leftLines)).sort(), "the two calls are `go` and `step`").toEqual(
				["go", "step"],
			);
			expect(textOf(secondRow.find((link) => wordOf(link) === "while")?.left, leftLines), "the loop word is `while`").toBe("while");

			// NO arc of the Structure tab marks a keyword as a call.
			for (const link of structureLinks) {
				if (wordOf(link) !== "call") continue;
				const leftText = textOf(link.left, leftLines);
				const rightText = textOf(link.right, rightLines);
				expect(leftText, "the call target is not a keyword").not.toBe("if");
				expect(leftText, "the call target is not a keyword").not.toBe("while");
				expect(rightText, "the right call target is not a keyword").not.toBe("if");
				expect(rightText, "the right call target is not a keyword").not.toBe("while");
			}
		} finally {
			fs.rmSync(".scratch/call-keyword-fixture", { recursive: true, force: true });
		}
	});
});
