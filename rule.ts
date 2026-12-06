"use strict";

// The rule. One file, one job: ask `ensure()` whether the index is ready, then
// print the findings it stored (or say why there are none). No parsing of the
// workspace happens here — a rule hook must return immediately.

import { SCHEMA, DEFAULTS } from "@md-code/utils-uniqueness/config/defaults";
import type { UtilsUniquenessOptions } from "@md-code/utils-uniqueness/config/defaults";
import { PLUGIN, RULE_ID, ESLINT_SCRIPT, STATE, TOOL } from "@md-code/utils-uniqueness/constants";
import type { Descriptor } from "@md-code/utils-uniqueness/findings";
import { indexBuildFailed, indexBuilding } from "@md-code/utils-uniqueness/report/notices";
import { canonicalRoot, relativePathOf } from "@md-code/utils/fs";
import { isCliEntry } from "@md-code/utils/process";
import { installFailureHandler } from "@md-code/utils/errors";

import { ensure, failureReason, findingsFor, findingsLive, progressOf } from "@md-code/utils-uniqueness/index/workflow";

type Location = { line: number; column: number };

// The one global failure handler of this workspace is installed as soon as the
// plugin loads: anything that escapes the rule ends in one announced line.
installFailureHandler();

type NoticeId = "indexBuilding" | "indexFailed";

type ReportDescriptor = {
	loc: { start: Location; end: Location };
	messageId: Descriptor["messageId"] | NoticeId;
	data?: Record<string, string>;
};

type RuleContext = {
	options?: readonly unknown[];
	cwd?: string;
	filename?: string;
	getFilename?: () => string;
	sourceCode?: { text?: string };
	getSourceCode?: () => { text?: string };
	report: (descriptor: ReportDescriptor) => void;
};

type Listener = (node?: { loc?: { start?: Location } }) => void;

const textOf = (context: RuleContext): string =>
	context.sourceCode?.text ?? context.getSourceCode?.()?.text ?? "";

const reportAll = (context: RuleContext, findings: readonly Descriptor[]): void => {
	for (const finding of findings) {
		context.report({
			loc: {
				start: { line: finding.line, column: finding.column },
				end: { line: finding.endLine, column: finding.endColumn },
			},
			// One or the other: ESLint refuses a descriptor that carries both.
			messageId: finding.messageId,
			data: finding.data,
		});
	}
};

const create = (context: RuleContext) => {
	const options = (context.options?.[0] ?? {}) as UtilsUniquenessOptions;
	const root = canonicalRoot(String(context.cwd ?? process.cwd()));
	const filename = canonicalRoot(String(context.filename ?? context.getFilename?.() ?? ""));
	// A file OUTSIDE the lint root is processed like one inside it: one root-relative
	// POSIX spelling, and its findings print in that file.
	const rel = relativePathOf(root, filename);
	const outcome = ensure({ ...options, root } as UtilsUniquenessOptions);
	if (outcome.state !== STATE.Ready || !outcome.db) {
		// Same three sentences the notices table builds, but reported through
		// `meta.messages`, so every lint message of this rule is a `messageId`.
		const notice: { messageId: NoticeId; data: Record<string, string> } = outcome.state === STATE.Failed
			? {
				messageId: "indexFailed",
				data: { reason: indexBuildFailed(outcome.db ? failureReason(outcome.db) : "the index could not be opened") },
			}
			: { messageId: "indexBuilding", data: { progress: indexBuilding(outcome.db ? progressOf(outcome.db) : null) } };

		return {
			"Program:exit": ((node) => {
				const start = node?.loc?.start ?? { line: 1, column: 0 };
				context.report({ loc: { start, end: start }, ...notice });
			}) as Listener,
		};
	}

	return {
		"Program:exit": (() => {
			// A CLI run gets what the build stored; an editor gets the buffer on
			// screen judged against the same stored canon. Both severities are
			// reported: the rule has one form, so the severity is the one the
			// consumer configured, and the tier (error/warn) stays in the message.
			const findings = isCliEntry(process.argv[1], ESLINT_SCRIPT)
				? findingsFor(outcome.db, rel)
				: findingsLive(options, outcome.db, rel, textOf(context));
			reportAll(context, findings);
		}) as Listener,
	};
};

const meta = {
	type: "problem" as const,
	docs: {
		description: "Report application utils that duplicate a canonical util.",
	},
	schema: [SCHEMA],
	messages: {
		// One message id per finding KIND: the geometry, never a severity. ESLint's
		// configured severity is the only severity a reader sees.
		duplicate: "{{reason}}",
		duplicatedPart: "{{reason}}",
		groupOfDuplicates: "{{reason}}",
		// The same sentences `report/notices` builds for the same two states.
		indexBuilding: "{{progress}}",
		indexFailed: "{{reason}}",
	},
	defaultOptions: [DEFAULTS],
};

const rule = { meta, create };
// The rule map is what a consumer hands to ESLint as the plugin (its own
// `plugins: { "md-code-utils": require("@md-code/utils-uniqueness") }` entry), so
// the package exports it next to the plugin object that wraps it.
const rules = Object.freeze({ [TOOL]: rule });
const plugin = { meta: { name: PLUGIN }, rules };

export { RULE_ID, create, meta, plugin, rule, rules };
