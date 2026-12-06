"use strict";

// THE WARM RUN'S PAGE. Nothing changed since the last build, so the compare is
// not re-run — but the page still has to be written (a run with `overviewPath`
// set writes it every time). Its data is rebuilt from what the index already
// holds: the facts table (every entity, with the trees the boards draw) and the
// pairs table (the engine's own answer, stored as it was decided).

import { inUtilsFolder } from "@md-code/utils-uniqueness/config/paths";
import { corpusOf } from "@md-code/utils-uniqueness/corpus";
import type { Entity } from "@md-code/utils-uniqueness/corpus";
import type { Match } from "@md-code/utils-uniqueness/decision-maker";
import { findingsOf } from "@md-code/utils-uniqueness/findings";
import type { ReportResult } from "@md-code/utils-uniqueness/report/write";

import type { Options } from "./options";
import { allFacts, allGroups, allPairs, getMeta } from "./store";
import type { Db, PairRecord } from "./store";

/** `path#name` — the id the pairs table stores for one entity. */
const idOf = (entity: Entity): string => `${entity.path}#${entity.name}`;

/** The entity index a stored pair is resolved against; the first spelling wins. */
const indexOf = (entities: readonly Entity[]): Map<string, Entity> => {
	const index = new Map<string, Entity>();
	for (const entity of entities) {
		const id = idOf(entity);
		if (!index.has(id)) index.set(id, entity);
	}

	return index;
};

/** One stored pair, resolved back into the engine's `Match` shape. */
const matchOf = (row: PairRecord, index: ReadonlyMap<string, Entity>): Match | null => {
	const app = index.get(row.a);
	const canon = index.get(row.b);
	if (app === undefined || canon === undefined) return null;

	// The `tier` COLUMN holds the finding kind (`duplicate`), not a severity: the
	// engine's verdict carries no tier of its own, and the page reads the severity
	// from the finding row — the same way the build's page does.
	return { app, canon, decision: JSON.parse(row.signals) as Match["decision"], tier: null, reason: row.reason };
};

/** The report a warm run renders from the index, in the shape the build hands it. */
const storedReport = (db: Db, options: Options): ReportResult => {
	const facts = allFacts(db).map((row) => ({ path: row.path, entities: JSON.parse(row.blob) as unknown[] }));
	const everything = corpusOf(facts, "");
	const canon = options.utilsFolder.length === 0
		? everything
		: everything.filter((entity) => inUtilsFolder(entity.path, options.utilsFolder));
	const index = indexOf(everything);
	const matches = allPairs(db).flatMap((row) => {
		const match = matchOf(row, index);

		return match === null ? [] : [match];
	});
	const files = Number(getMeta(db, "files") ?? facts.length);

	return {
		files,
		appCount: everything.length,
		canonCount: canon.length,
		layerFolders: options.utilsFolder,
		appUtils: everything,
		canonUtils: canon,
		matches,
		// Every stored pair is drawn: a copy outside the lint root is a file ESLint
		// visits like any other.
		findings: findingsOf(matches),
		groups: allGroups(db).map((row) => ({
			members: JSON.parse(row.members) as string[],
			anchor: row.anchor,
		})),
		// The filters' rejects are not stored: a warm run reports what the index kept.
		dropped: [],
		// The retired conclusions have no producer any more, and the page reads the keys.
		missingClusters: [],
		appClusters: [],
		trashClusters: [],
		parts: [],
	};
};

export { storedReport };
