"use strict";

// THE PAGE: uu's own panels, written through the one page writer of the shared
// plugin. The data collector builds the payload from the normalized functions
// and the matches; `report/html` owns the shell, the inlined bundle and the
// atomic write.

import * as path from "node:path";

import { logError } from "@md-code/eslint-plugin/report/cli";
import { writePage as writeHtmlPage } from "@md-code/eslint-plugin/report/html";
import type { Match } from "@md-code/utils-uniqueness/decision-maker";
import type { Candidate } from "@md-code/utils-uniqueness/normalizer/candidate";
import type { NormalizedFileData } from "@md-code/utils-uniqueness/normalizer/record";
import type { GroupRecord } from "./match";
import { getBundle } from "./user-report/build/bundle";
import { collectOverviewData } from "./user-report/data/collect";

/** Everything one page needs: the corpus, the matches and the groups. */
export interface PageInput {
	readonly root: string;
	readonly overviewPath: string | false | null;
	readonly files: readonly NormalizedFileData[];
	readonly functions: readonly Candidate[];
	readonly canonical: readonly Candidate[];
	readonly matches: readonly Match[];
	/** The pairs the filter set aside, in the page's catalog shape. */
	readonly dropped: readonly Record<string, unknown>[];
	readonly groups: readonly GroupRecord[];
}

/** The object the page's data collector reads. */
const pageDataOf = (input: PageInput, findings: readonly unknown[]) => ({
	generatedAt: new Date().toISOString(),
	root: input.root,
	files: input.files.length,
	appCount: input.functions.length,
	canonCount: input.canonical.length,
	layerFolders: [],
	appUtils: input.functions,
	canonUtils: input.canonical,
	sourceFiles: input.files,
	findings,
	matches: input.matches,
	groups: input.groups,
	dropped: input.dropped,
	missingClusters: [],
	appClusters: [],
	trashClusters: [],
	parts: [],
});

/** Write the page when a path is configured; a page that cannot be written is one line on stderr. */
export const writePage = (input: PageInput, findings: readonly unknown[]): string | null => {
	const overviewPath = input.overviewPath;
	if (overviewPath === false || overviewPath === null || overviewPath === "") return null;
	const data = collectOverviewData({
		comp: pageDataOf(input, findings),
		repoRoot: input.root,
		config: { utilsFolder: [], overviewPath },
		catalogPath: null,
	});
	const title = `Utils uniqueness — ${String((data as { meta?: { repoName?: unknown } }).meta?.repoName ?? "")}`;
	try {
		return writeHtmlPage(path.resolve(input.root, String(overviewPath)), { data, bundle: getBundle(), title, payloadId: "utils-data" }).path;
	} catch (error) {
		logError(`the overview page could not be written (${String(overviewPath)}): ${error instanceof Error ? error.message : String(error)}`);

		return null;
	}
};
