"use strict";

// THE ONE ARTIFACT: the page.
//
// The page is rendered from an IN-MEMORY data object — there is no JSON catalog
// to write, and no folder of ours to fill. `overviewPath` is the only output
// switch: `false`/absent writes nothing, a path writes the page. The page is
// written on EVERY run with a path configured, warm runs included (the warm run
// builds the same object from the index, see `index/warm.ts`).
//
// A page that cannot be rendered is ONE sentence on stderr: the lint result is
// the rule's job, the page is a courtesy.

import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";

import { ensureDir } from "@md-code/utils/fs";

import type { Match } from "@md-code/utils-uniqueness/decision-maker";

type ReportConfig = {
	root: string;
	overviewPath: string | null;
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
	matches: readonly Match[];
	findings: readonly unknown[];
	/** The engine's groups of duplicates: the page's only source of group rows. */
	groups?: readonly unknown[];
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

/** The object the page's data collector reads — the build result, nothing written. */
const pageDataOf = (config: ReportConfig, result: ReportResult) => ({
	generatedAt: new Date().toISOString(),
	root: config.root,
	files: result.files,
	appCount: result.appCount,
	canonCount: result.canonCount,
	layerFolders: result.layerFolders,
	// Every panel is rebuilt from these two lists: a pair's PLACES are not enough
	// for an AST board, it needs the parsed trees themselves.
	appUtils: result.appUtils ?? [],
	canonUtils: result.canonUtils ?? [],
	findings: result.findings,
	matches: result.matches,
	groups: result.groups ?? [],
	dropped: result.dropped,
	missingClusters: result.missingClusters,
	appClusters: result.appClusters,
	trashClusters: result.trashClusters,
	parts: result.parts,
});

/** The page, when a path is configured: collected, rendered and moved into place.
 *  A failure leaves no page and no console line: the rule's streams carry
 *  ESLint's output only. */
const writePage = (config: ReportConfig, result: ReportResult): string | null => {
	if (!config.overviewPath) return null;
	try {
		const layer = loadLayer();
		const data = layer.collectOverviewData({
			comp: pageDataOf(config, result),
			repoRoot: config.root,
			config: { utilsFolder: result.layerFolders, overviewPath: config.overviewPath },
			// There is no catalog any more, and the page must not name one.
			catalogPath: null,
		});
		ensureDir(path.dirname(config.overviewPath));
		const tmp = `${config.overviewPath}.tmp`;
		layer.writeOverview(data, tmp);
		fs.renameSync(tmp, config.overviewPath);

		return config.overviewPath;
	} catch {
		return null;
	}
};

/** What one run wrote: the page, or nothing. */
const writeReport = (config: ReportConfig, result: ReportResult): { overviewPath: string | null } => ({
	overviewPath: writePage(config, result),
});

export { pageDataOf, writePage, writeReport, type ReportConfig, type ReportResult };
