// The route → screen map. One switch, no state: the hash says which screen is
// open and what it focuses, the sections draw it.

import { Stack } from "@md-code/components/stack";
import {
	FRAME_WORDS,
	FindingsTable,
	FolderBrowser,
	Meta,
	PairBrowser,
	SummaryBoard,
	VerdictPanel,
	buildHref,
	pairDecisionOf,
	type ReportData,
} from "@md-code/sections/report";
import { lensesEngine } from "@md-code/sections/report/pair-lenses";
import { EXCLUDED_USAGE } from "@md-code/utils-uniqueness/constants";
import React from "react";

import { CLI_NOTE, MODES, NOUN, comparedNote, memberWord, statsOf, statusOf } from "./vocabulary";

export interface ReportScreenProps {
	/** The tab the address bar names (already validated by the router). */
	tab: string;
	/** The tab's query parameters: `folder`, `id`. */
	params: Readonly<Record<string, string>>;
	data: ReportData;
}

/** The shared declarations the open pair was compared WITHOUT. */
const excludedOf = (data: ReportData, id: string | undefined): readonly string[] => {
	if (id === undefined) return [];
	const row = data.findings.find((finding) => finding.id === id);
	const pairId = row?.pairId ?? id;
	const pair = data.pairs.find((entry) => entry.findingId === pairId);
	const value: unknown = pair?.excluded;

	return Array.isArray(value) ? (value as readonly unknown[]).filter((item): item is string => typeof item === "string") : [];
};

/** The open tab's screen, with this report's vocabulary installed on it. */
export const ReportScreen = ({ tab, params, data }: ReportScreenProps) => {
	switch (tab) {
		case "folders":
			return (
				<FolderBrowser
					data={data}
					params={params}
					statusOf={statusOf}
					modes={MODES}
					engine={lensesEngine}
					cliNote={CLI_NOTE}
				/>
			);
		case "findings":
			return (
				<FindingsTable
					data={data}
					statusOf={statusOf}
					kinds={data.kinds}
					localLabel={`Local ${NOUN}`}
					canonicalLabel={`Canonical ${NOUN}`}
					note={<>of {data.stats.findings} · click a row for the diff and the full decision</>}
				/>
			);
		case "pair": {
			const excluded = excludedOf(data, params.id);

			return (
				<Stack as="div">
					<PairBrowser
						data={data}
						selected={params.id}
						modes={MODES}
						statusOf={statusOf}
						engine={lensesEngine}
						hrefOf={(id) => buildHref("pair", { id })}
						cliNote={CLI_NOTE}
						localLabel={`Local ${NOUN}`}
						canonicalLabel={`Canonical ${NOUN}`}
						membersLabel={FRAME_WORDS.otherMembers}
					/>
					<VerdictPanel config={data.config} decision={pairDecisionOf(data, params.id)} />
					{excluded.length > 0 && (
						<Meta>
							{EXCLUDED_USAGE.Page}
							{excluded.join(", ")}
						</Meta>
					)}
				</Stack>
			);
		}
		default:
			return (
				<SummaryBoard
					data={data}
					statusOf={statusOf}
					stats={statsOf(data)}
					note={comparedNote(data.meta)}
					memberWord={memberWord}
				/>
			);
	}
};
