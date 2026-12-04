"use strict";

// The report artifacts, written once at the end of a build: the catalog (plain
// JSON a script can diff), the pairs (one file per matched pair) and, when an
// overview path is configured, the page. The worker is the only writer — the
// rule never formats anything, it prints stored rows.

import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";

import { ensureDir, writeFileAtomic } from "@md-code/utils/fs";
import { renderUtilsReport } from "./cli-report";

type ReportConfig = {
	root: string;
	catalogFile: string;
	overviewPath: string | null;
};

// The engine hands its own `Match` objects (`app`/`canon`); the catalog is the
// artifact other tools read, so it carries a flat, self-describing pair shape:
// file + line per side and numeric signal scores (no evidence blobs).
type EngineEntity = { path: string; name: string; line: number; endLine?: number };

type EngineMatch = {
	app: EngineEntity;
	canon: EngineEntity;
	decision: { confidence: number; tier: string; reason?: string; signals?: unknown };
	reason?: string;
};

type ReportResult = {
	files: number;
	appCount: number;
	canonCount: number;
	layerFolders: readonly string[];
	/** The parsed utils the page rebuilds its panels from (their trees are the
	 *  evidence an AST or control-flow board draws). */
	appUtils?: readonly unknown[];
	canonUtils?: readonly unknown[];
	matches: readonly EngineMatch[];
	findings: readonly unknown[];
	dropped: readonly unknown[];
	missingClusters: readonly unknown[];
	appClusters: readonly unknown[];
	trashClusters: readonly unknown[];
	parts: readonly unknown[];
};

type Layer = {
	collectOverviewData: (input: Record<string, unknown>) => unknown;
	writeOverview: (data: unknown, file: string) => void;
};

const loadLayer = (): Layer => {
	const require = createRequire(__filename);

	return require("./user-report") as Layer;
};

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const matchSide = (entity: EngineEntity) => ({
	name: entity.name,
	sourceFile: entity.path,
	line: entity.line || 1,
	endLine: entity.endLine ?? entity.line ?? 1,
});

type Catalog = ReturnType<typeof catalogOf>;

const signalScores = (signals: unknown): Record<string, number> => {
	if (!signals || typeof signals !== "object") return {};
	const scores: Record<string, number> = {};
	for (const [sign, value] of Object.entries(signals)) {
		if (value && typeof value === "object" && "score" in value) {
			const score = (value as { score?: unknown }).score;
			if (typeof score === "number") scores[sign] = score;
		}
	}

	return scores;
};

const pairRecord = (match: EngineMatch) => ({
	a: matchSide(match.app),
	b: matchSide(match.canon),
	confidence: match.decision.confidence,
	tier: match.decision.tier,
	reason: match.reason ?? match.decision.reason ?? "",
	signals: signalScores(match.decision.signals),
});

const catalogOf = (config: ReportConfig, result: ReportResult) => ({
	generatedAt: new Date().toISOString(),
	root: config.root,
	files: result.files,
	appCount: result.appCount,
	canonCount: result.canonCount,
	layerFolders: result.layerFolders,
	// The page rebuilds every panel from these two lists: a pair's PLACES are not
	// enough for an AST board, it needs the parsed trees themselves.
	appUtils: result.appUtils ?? [],
	canonUtils: result.canonUtils ?? [],
	findings: result.findings,
	matches: result.matches.map(pairRecord),
	dropped: result.dropped,
	missingClusters: result.missingClusters,
	appClusters: result.appClusters,
	trashClusters: result.trashClusters,
	parts: result.parts,
});

const writeCatalog = (config: ReportConfig, catalog: Catalog): string => {
	ensureDir(path.dirname(config.catalogFile));
	writeFileAtomic(config.catalogFile, `${JSON.stringify(catalog, null, "\t")}\n`);

	return config.catalogFile;
};

const writePairs = (config: ReportConfig, result: ReportResult): string[] => {
	const dir = path.join(path.dirname(config.catalogFile), "pairs");
	if (result.matches.length === 0) return [];
	ensureDir(dir);
	const written: string[] = [];
	result.matches.forEach((pair, index) => {
		const file = path.join(dir, `pair-${String(index + 1).padStart(4, "0")}.json`);
		writeFileAtomic(file, `${JSON.stringify(pair, null, "\t")}\n`);
		written.push(file);
	});

	return written;
};

// The page needs `@md-code/sections`, an optional peer. A missing one is a note on
// stderr, not a failed build: the findings are already in the database.
//
// The page reads THE CATALOG — the same object that was just written, not the live
// result. One artifact, one answer: what the browser shows and what a script greps
// out of `utils-catalog.json` cannot drift apart.
const writePage = (config: ReportConfig, catalog: Catalog): string | null => {
	if (!config.overviewPath) return null;
	try {
		const layer = loadLayer();
		const data = layer.collectOverviewData({
			comp: catalog,
			repoRoot: config.root,
			config: { utilsFolder: catalog.layerFolders, exportPath: config.catalogFile, overviewPath: config.overviewPath },
			catalogPath: config.catalogFile,
		});
		ensureDir(path.dirname(config.overviewPath));
		const tmp = `${config.overviewPath}.tmp`;
		layer.writeOverview(data, tmp);
		fs.renameSync(tmp, config.overviewPath);

		return config.overviewPath;
	} catch (error) {
		process.stderr.write(`[utils-uniqueness] overview not written: ${textOf(error)}\n`);

		return null;
	}
};

const writeReports = (
	config: ReportConfig,
	result: ReportResult,
): { catalogPath: string; overviewPath: string | null; pairs: string[] } => {
	// ONE catalog for both readers: the file and the page.
	const catalog = catalogOf(config, result);

	return {
		catalogPath: writeCatalog(config, catalog),
		overviewPath: writePage(config, catalog),
		pairs: writePairs(config, result),
	};
};

// A line to the real stderr, SYNCHRONOUSLY. A worker's `process.stderr.write` is
// piped to the parent and the worker is torn down before it drains, so the report
// would never reach the terminal; fd 2 is process-wide and a `writeSync` is a
// syscall, not a queued chunk.
const say = (text: string): void => {
	fs.writeSync(2, text.endsWith("\n") ? text : `${text}\n`);
};

// The terminal summary: the markdown report the page draws, to stderr, followed by
// the one-line build summary. `result.findings` is the stored row list, not the
// report shape, so the report is rendered from the pairs/clusters themselves.
const terminalSummary = (config: ReportConfig, result: ReportResult, written: { catalogPath: string }): string => {
	try {
		const text = renderUtilsReport(
			{
				files: result.files,
				appCount: result.appCount,
				canonCount: result.canonCount,
				layerFolders: result.layerFolders,
				matches: result.matches,
				dropped: result.dropped,
				missingClusters: result.missingClusters,
				appClusters: result.appClusters,
				trashClusters: result.trashClusters,
				parts: result.parts,
			},
			false,
		);
		if (text) say(text);
	} catch {
		// A report is a courtesy; the catalog and the findings are the answer.
	}
	const files = `${result.files} file(s)`;
	const pairs = `${result.matches.length} pair(s)`;

	return `${files}, ${pairs}; catalog → ${path.relative(config.root, written.catalogPath) || written.catalogPath}`;
};

export { catalogOf, say, terminalSummary, writeCatalog, writePage, writePairs, writeReports, type ReportConfig, type ReportResult };
