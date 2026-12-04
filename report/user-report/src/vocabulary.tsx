// This report's own vocabulary, in one place: which counters the summary strip
// shows, which status key paints a kind, how a pair's modes are named and what
// the two explanatory paragraphs say.
//
// The sections draw the screens; every word and every tone below belongs to the
// report. A tone is a KEY of the report zone's status map (README §3.4), never a
// colour — the payload still carries the hex the terminal report prints, and the
// page does not read it.

import { Stat } from "@md-code/components/stat";
import { Tone } from "@md-code/sections/report";
import type { PairMode, ReportData, ReportMeta } from "@md-code/sections/report";
import { fixed } from "@md-code/utils/format";
import { SIGNALS } from "@md-code/utils-uniqueness/report/errorTypes/vocabulary/labels";
import React from "react";

/** The status key of a vocabulary word the report zone does not name itself. */
const STATUS_OF: Readonly<Record<string, string>> = {
	// Kinds whose own key is not in the zone's status map.
	missing: "teal",
	cluster: "rose",
	dropped: "grey",
	unreadable: "grey",
	// The kind names the reports share: the zone names the MEANING, the report
	// keeps its own word for the kind.
	duplicate: "danger",
	part: "violet",
	trash: "indigo",
	// Severities.
	error: "danger",
	warn: "warn",
	off: "grey",
	// The comparison groups.
	signature: "accent",
	structure: "amber",
	ast: "violet",
	controlFlow: "teal",
	accent: "accent",
};

/** A finding kind, a severity or a signal key → a key of the report's status map. */
export const statusOf = (key: string): string | undefined => STATUS_OF[key] ?? key;

/** The pair screen's modes: one per comparison group the run scored. */
export const MODES: readonly PairMode[] = SIGNALS.map((signal) => ({
	key: signal.key,
	label: signal.label,
	what: signal.what,
	status: statusOf(signal.key),
}));

/** The counters across the top of the summary, in this report's own order. */
export const statsOf = (data: ReportData): React.ReactNode => (
	<>
		<Stat label="Findings" value={data.stats.findings} />
		<Stat label="Errors" value={data.stats.errors ?? 0} $status="danger" />
		<Stat label="Warnings" value={data.stats.warnings ?? 0} $status="warn" />
		<Stat label="Diffs" value={data.stats.pairs} $status="accent" />
		<Stat label="Groups" value={data.stats.groups} $status="violet" />
		<Stat label="Folders" value={data.stats.folders} $status="teal" />
	</>
);

/** A path as a reader needs it on a page: the last two segments carry the meaning. */
const shortPath = (file: string): string => {
	const parts = file.split("/").filter((part) => part !== "" && part !== "." && part !== "..");

	return parts.length <= 2 ? file : `…/${parts.slice(-2).join("/")}`;
};

/** What was compared, and against what: the paragraph under the kind tiles. */
export const comparedNote = (meta: ReportMeta): React.ReactNode => (
	<>
		Compared {meta.appCount} app util(s) against {meta.canonCount} canonical util(s) in {meta.filesScanned} file(s).
		{meta.catalogPath ? ` Catalog: ${shortPath(meta.catalogPath)}.` : " No catalog — only live pairs were compared."}
	</>
);

/**
 * The rest of the run's conclusions. They are COUNTS, not rows: the Findings list
 * holds exactly the findings ESLint printed, so the filtered pairs, missing utils
 * and other conclusions are named here instead of being smuggled into the table.
 * The words are the ones the kind tiles use — one vocabulary for one page.
 */
export const concludedNote = (data: ReportData): React.ReactNode => {
	const { stats } = data;

	return (
		<>
			The run also concluded — missing utils {stats.missing ?? 0}, partial duplicates {stats.parts ?? 0}, cross-file
			copies {stats.clusters ?? 0}, trash one-liners {stats.trash ?? 0}, filtered out {stats.dropped ?? 0} — counts
			without a row of their own: the table lists the {stats.findings} findings the rule printed.
		</>
	);
};

/**
 * The split inside the "Duplicates" table: a copy is an `error` row, the same
 * shape below the error threshold is a `warn` row. Both are findings of the run,
 * so both stay in the table and the split is written above them.
 */
export const copiesNote = (data: ReportData): React.ReactNode => {
	const { stats } = data;

	return (
		<>
			{stats.errors ?? 0} copies and {stats.warnings ?? 0} warnings the thresholds did not call copies
		</>
	);
};

/** How a pair crosses the two confidence thresholds of THIS run. */
export const verdictNote = (data: ReportData): React.ReactNode => (
	<>
		A pair becomes a <Tone $status="danger">duplicate</Tone> at {fixed(data.decisions?.thresholds?.error ?? Number.NaN)} and a{" "}
		<Tone $status="warn">warning</Tone> at {fixed(data.decisions?.thresholds?.warn ?? Number.NaN)}. Each comparison group below
		contributes its weight to that number, and the weights are the ones this run used.
	</>
);

/** The legend under the page: the two comparison tones, then one line per signal. */
export const legendOf = (data: ReportData): readonly { key: string; label: React.ReactNode; status?: string; title?: string }[] => [
	{ key: "same", label: "this group sees the two rows as the same", status: "same" },
	{ key: "differs", label: "this group sees them as different", status: "differs" },
	...(data.signals ?? []).map((signal) => ({
		key: signal.key,
		label: signal.label,
		status: statusOf(signal.key),
		title: signal.what ?? undefined,
	})),
];
