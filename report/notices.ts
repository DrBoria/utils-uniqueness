"use strict";

// Everything the run could NOT read, parse or write. A notice is not a finding
// — a finding is a demand on the code, a notice is a caveat about the analysis
// that produced the findings ("this file was skipped, so the answer is
// partial"). It is collected here and printed by the report, exactly once, at
// the end of the run. No module in the engine calls `console.warn` directly:
// a warning the report never shows is a warning the reader never sees.

import { render } from "./errorTypes/codes";
import { CODE } from "@md-code/utils-uniqueness/constants";

const NOTICES = [];

const severity = (text) => String(text ?? "").trim();

const notice = (text) => {
	const line = severity(text);
	if (!line) return line;
	NOTICES.push(line);
	return line;
};

// `noticed(fn, message)` — run `fn`, and if it throws, record the message with
// the error's own words appended. Returns `null` on failure so callers keep a
// plain value instead of an exception they would have to swallow silently.
const noticed = (fn, message) => {
	try {
		return fn();
	} catch (err) {
		notice(render(CODE.NoticeDetail, { message, reason: err && err.message ? err.message : String(err) }));
		return null;
	}
};

const takeNotices = () => NOTICES.splice(0, NOTICES.length);

// --- the index is not ready, and why ----------------------------------------
// The rule reports one of these instead of findings: an index that is still being
// built is not an empty workspace, and saying nothing would read as "clean".
const indexBuilding = (progress?: { done?: number; total?: number } | null): string =>
	progress && (progress.total ?? 0) > 0 ? `index is being built — ${progress.done} of ${progress.total}` : "index is being built";

const indexBuildFailed = (reason?: string | null): string =>
	`index build failed — ${reason || "see the eslint output"}; this file is not checked until it is built`;

const indexMisconfigured = (problem: string, tool: string): string =>
	`${tool}: the index is not usable — ${problem}; this file is not checked until it is rebuilt`;

// A canon folder that names no file at all: the compare would filter the corpus to
// nothing and the run would read as a clean workspace. ESLint decides what a
// folder holds, so the sentence names the config that answered "nothing".
const canonNamesNoFile = (folders: readonly string[], option: string): string =>
	`${option} names no file ESLint would lint: ${folders.join(", ")} — the ESLint config that applies to it lists nothing; fix that config or the folder`;

const peekNotices = () => [...NOTICES];

const resetNotices = () => {
	NOTICES.length = 0;
};

export {
	canonNamesNoFile,
	indexBuildFailed,
	indexBuilding,
	indexMisconfigured,
	notice,
	noticed,
	peekNotices,
	resetNotices,
	takeNotices,
};
