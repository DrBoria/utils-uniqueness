import path from "node:path";
import { fileURLToPath } from "node:url";

import { findingsOfReport, referenceSheets, runReferenceSheet, type ReportFormat } from "@md-code/utils/tests";
import { expect, it } from "vitest";

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(packageDir, "tests/references");

// The headings and the totals sentence THIS report writes.
const REPORT: ReportFormat = {
	headings: { error: /^##\s+Error\b/, warning: /^##\s+Warning\b/ },
	summary: /Found (?<duplicate>\d+) error util\(s\) and (?<similar>\d+) warning util\(s\)/,
};

// The kind a row's id prints in front of `:` → the code the sheet speaks.
const CODES = { duplicate: "duplicate", similar: "similar", part: "partDuplicate" } as const;

const input = {
	packageDir,
	plugin: "md-code-utils",
	rule: "utils-uniqueness",
	catalog: "utils-catalog.json",
	folder,
	catalogKeys: { groups: ["appClusters"], partials: ["parts"] },
	readFindings: (stderr: string) => findingsOfReport(stderr, REPORT),
	codes: CODES,
};

for (const sheet of referenceSheets(folder)) {
	it(sheet, async () => {
		const run = await runReferenceSheet({ ...input, sheet });

		expect({ missing: run.comparison.onlyLeft, unexpected: run.comparison.onlyRight }).toEqual({ missing: [], unexpected: [] });
	}, 1_800_000);
}
