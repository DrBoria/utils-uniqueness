// The route → screen map. One switch, no state: the hash says which screen is
// open and what it focuses, the sections draw it.

import {
	FindingsTable,
	FolderBrowser,
	PairBrowser,
	SummaryBoard,
	buildHref,
	type ReportData,
} from "@md-code/sections/report";
import { lensesEngine } from "@md-code/sections/report/pair-lenses";
import { KIND_LIST } from "@md-code/utils-uniqueness/constants";
import { KIND_TILES } from "@md-code/utils-uniqueness/report/errorTypes/vocabulary/labels";
import React from "react";

import { FilteredTable, GroupsTable, PartialsTable } from "./tables";
import { MODES, comparedNote, concludedNote, copiesNote, statsOf, statusOf, verdictNote } from "./vocabulary";

export interface ReportScreenProps {
	/** The tab the address bar names (already validated by the router). */
	tab: string;
	/** The tab's query parameters: `folder`, `id`, `group`. */
	params: Readonly<Record<string, string>>;
	data: ReportData;
}

/** The open tab's screen, with this report's vocabulary installed on it. */
export const ReportScreen = ({ tab, params, data }: ReportScreenProps) => {
	const hrefOf = (id: string) => buildHref("pair", { id });

	switch (tab) {
		case "folders":
			return <FolderBrowser data={data} params={params} statusOf={statusOf} modes={MODES} engine={lensesEngine} />;
		// The rule prints one row per pair it did not filter out. Both tiers are here:
		// an `error` row is a copy, a `warn` row is the same shape below the error
		// threshold — dropping the warns would leave 19 findings with no table at all,
		// and the split is written above them instead.
		case "duplicates":
			return (
				<FindingsTable
					data={data}
					statusOf={statusOf}
					kinds={KIND_LIST}
					localLabel="Local util"
					note={
						<>
							of {data.findings.filter((finding) => !finding.clusterPair).length} · {copiesNote(data)} · click a row for the
							diff and the full decision
						</>
					}
					clusters
				/>
			);
		case "groups":
			return <GroupsTable data={data} statusOf={statusOf} hrefOf={hrefOf} />;
		case "partials":
			return <PartialsTable data={data} statusOf={statusOf} hrefOf={hrefOf} />;
		case "filtered":
			return <FilteredTable data={data} statusOf={statusOf} hrefOf={hrefOf} />;
		case "pair":
			return (
				<PairBrowser
					data={data}
					selected={params.id}
					modes={MODES}
					statusOf={statusOf}
					engine={lensesEngine}
					hrefOf={(id) => buildHref("pair", { id })}
				/>
			);
		default:
			return (
				<SummaryBoard
					data={data}
					statusOf={statusOf}
					stats={statsOf(data)}
					tiles={KIND_TILES}
					note={
						<>
							{comparedNote(data.meta)} {concludedNote(data)}
						</>
					}
					thresholds={verdictNote(data)}
					memberWord="util(s)"
				/>
			);
	}
};
