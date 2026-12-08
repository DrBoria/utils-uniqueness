"use strict";

// The build, phase by phase, and the worker entry that runs it: private, the rule only
// knows `ensure()`.
//
// Scope → normalize (facts, one transaction per chunk) → features → compare (the shared
// funnel) → findings → report → ready. A failure leaves the index marked `failed` with
// one line of why, and the rule says that instead of pretending the workspace is clean.

import * as path from "node:path";

import { groupsOf } from "@md-code/utils/algos";

import { inUtilsFolder } from "@md-code/utils-uniqueness/config/paths";
import { DEFAULT_SEVERITY, DEFAULTS } from "@md-code/utils-uniqueness/config/defaults";
import { HASH_CHARS, KIND, PHASE, RECORD_VERSION, STATE, TOOL, recordVersionOf } from "@md-code/utils-uniqueness/constants";
import { corpusOf, featureRowsOf, groupByTsConfig, scopeOfBuild } from "@md-code/utils-uniqueness/corpus";
import { folderEntriesOf } from "@md-code/eslint-plugin/scope";
import { RULE_ID, findingsOf } from "@md-code/utils-uniqueness/findings";
import { groupConnectionsOf, groupMessageOf, linksOfAnalysis } from "@md-code/utils-uniqueness/report/group-message";
import { planGroup } from "@md-code/utils-uniqueness/report/user-report/data/group-plan";
import type { GroupPlan, PlanFinding } from "@md-code/utils-uniqueness/report/user-report/data/group-plan";
import { canonNamesNoFile } from "@md-code/utils-uniqueness/report/notices";
import { analyze } from "@md-code/utils-uniqueness/report/matchers/index";
import { writeReport } from "@md-code/utils-uniqueness/report/write";
import { ensureGraph, planBatchesFor } from "@md-code/utils/import-graph";
import { setAliases, setTsConfig } from "@md-code/utils-uniqueness/playgrounds/typescript";
import { memoryWatch } from "@md-code/utils/process";
import { readSource } from "@md-code/utils/fs";
import { digest } from "@md-code/utils/hash/node";
import { stmt, tx } from "@md-code/utils/index";
import { inWorkerThread, workerEntry } from "@md-code/utils/chain/node";
import { createProgress } from "@md-code/eslint-plugin/progress";
import {
	allFacts,
	clearFindings,
	clearPairs,
	clearStale,
	diffManifest,
	dropFacts,
	getMeta,
	getState,
	markAllStale,
	putFacts,
	putFeatures,
	putFindings,
	putPairs,
	setHeartbeat,
	setMeta,
	setProgress,
	setState,
} from "./store";
import type { Db } from "./store";
import { clearGroups, putGroups } from "./store";
import { idName } from "@md-code/utils-uniqueness/report/errorTypes/index";
import type { Match } from "@md-code/utils-uniqueness/decision-maker";
import { claimBuild, comparePairs, entityRecords, fingerprintOf, openDb } from "./workflow";
import type { Options } from "./workflow";
import { optionsFromJson } from "./options";
import { storedReport } from "./warm";
type Beat = (done: number, total: number, stage: string) => void;

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** One stored table's row count: the numbers a build reports, without reading a row. */
const rowsIn = (db: Db, table: string): number => Number(stmt(db, `SELECT COUNT(*) AS n FROM ${table}`).get()?.n ?? 0);

/** `path#name` split at the last `#`: the two parts a page place names. */
const splitId = (id: string): { path: string; name: string } => {
	const at = id.lastIndexOf("#");

	return at < 0 ? { path: id, name: "" } : { path: id.slice(0, at), name: id.slice(at + 1) };
};

/** One entity as the page names it: `path#name`, the raw spelling. */
const entityIdOf = (entity: { path: string; name: string }): string => `${entity.path}#${entity.name}`;

/** The page's own identity of one pair finding — the key the page's plan folds. */
const pagePairIdOf = (match: Match): string =>
	`duplicate:${match.app.path}#${idName(match.app.name)}=>${match.canon.path}#${idName(match.canon.name)}`;

/** The findings a plan reads: the same fields the page builds from its pair rows. */
const planFindingsOf = (matches: readonly Match[]): PlanFinding[] =>
	matches.map((match) => ({
		id: pagePairIdOf(match),
		kind: KIND.Duplicate,
		score: match.decision.score,
		left: { path: match.app.path, name: match.app.name },
		right: { path: match.canon.path, name: match.canon.name },
	}));

/** The line each entity id sits at, so a group can place its members. */
const entityLinesOf = (matches: readonly Match[]): Map<string, number> => {
	const lines = new Map<string, number>();
	for (const match of matches) {
		lines.set(entityIdOf(match.app), match.app.line ?? 1);
		lines.set(entityIdOf(match.canon), match.canon.line ?? 1);
	}

	return lines;
};

/** One engine group as the `utils_groups` row: members and anchor as JSON. */
const groupRecords = (groups: readonly { members: readonly string[]; anchor: string }[]) =>
	groups.map((group, at) => ({
		id: `group:${String(at + 1)}`,
		members: JSON.stringify(group.members),
		anchor: group.anchor,
	}));

// A CANON FOLDER THAT NAMES NO FILE IS A CONFIG ERROR, NOT A CLEAN WORKSPACE. The
// compare phase filters the corpus down to `canon`; a folder nothing matches leaves
// that filter empty, the run reports zero findings and exits "successfully" — the
// one answer a user cannot tell from "no duplicates". Fail the build instead: the
// rule prints these words on every linted file.
const requireCanon = (missing: readonly string[]): void => {
	if (missing.length === 0) return;

	throw new Error(canonNamesNoFile(missing, "utilsFolder"));
};

const runPhases = async (db: Db, options: Options, beat: Beat): Promise<unknown> => {
	// What the last build left behind, before this one marks the index as building.
	const prior = getState(db);
	// Builder identity first: a waiter that sees `building` must be able to tell a
	// live build from one whose process died with the index still marked so.
	claimBuild((key, value) => setMeta(db, key, value));
	setState(db, STATE.Building);
	setMeta(db, "message", "");
	setProgress(db, { stage: PHASE.Scope, done: 0, total: 0 });
	beat(0, 0, PHASE.Scope);
	// The shared watchdog measures; the sentence a crossed step is reported in is
	// this tool's own.
	const watch = memoryWatch(options.memory.budgetMb, DEFAULTS.memoryWatchSteps);
	const noteMemory = (_phase: string): void => {
		for (const _step of watch.note()) {
			// The watchdog only measures: the rule's streams carry ESLint's output and
			// nothing else, so a crossed step is not printed here.
		}
	};
	try {
		const { linted, entries: scoped } = await scopeOfBuild(options);
		// The configured canon folders join the same manifest: a folder outside the
		// lint root is indexed on the same terms as one inside it.
		const folders = await folderEntriesOf({ cwd: options.root, folders: options.utilsFolder, linted });
		requireCanon(folders.missing);
		const byPath = new Map(scoped.map((entry) => [entry.rel, entry]));
		for (const entry of folders.entries) {
			if (byPath.has(entry.path)) continue;
			byPath.set(entry.path, {
				file: path.resolve(options.root, entry.path),
				rel: entry.path,
				path: entry.path,
				mtimeMs: entry.mtimeMs,
				size: entry.size,
			});
		}
		const entries = [...byPath.values()].sort((left, right) => left.rel.localeCompare(right.rel));
		// AN INDEX WRITTEN UNDER ANOTHER RECORD SHAPE IS OBSOLETE WHOLE: every stored
		// fact came from a record this build does not produce, so the manifest must call
		// every file dirty even though no source changed. A change of OPTIONS alone keeps
		// the record version, so it does not mark anything.
		if (recordVersionOf(getMeta(db, "fingerprint")) !== String(RECORD_VERSION)) markAllStale(db);
		const diff = diffManifest(db, entries);
		// NOTHING CHANGED AND THE LAST BUILD FINISHED WITH THESE OPTIONS: the stored
		// pairs and findings are still the answer, so the worker answers at once instead
		// of re-running the compare over the same corpus (the page is still written).
		// The diff has just run, so a changed or deleted file is never behind this gate.
		const fresh =
			diff.added.length === 0 &&
			diff.stale.length === 0 &&
			diff.removed.length === 0 &&
			prior === STATE.Ready &&
			getMeta(db, "fingerprint") === fingerprintOf(options);
		if (fresh) {
			// THE PAGE IS WRITTEN ON EVERY RUN, warm or not: an `overviewPath` a reader
			// configured is a demand, not a side effect of a rebuild.
			writeReport({ root: options.root, overviewPath: options.overviewPath }, storedReport(db, options));
			tx(db, () => {
				setState(db, STATE.Ready);
				setHeartbeat(db, Date.now());
				setProgress(db, { stage: STATE.Ready, done: 1, total: 1 });
			});
			beat(1, 1, STATE.Ready);

			return { files: entries.length, findings: rowsIn(db, "utils_findings"), pairs: rowsIn(db, "utils_pairs") };
		}
		const todo = [...diff.added, ...diff.stale];
		const stale = new Set(todo);

		setProgress(db, { stage: PHASE.Normalize, done: 0, total: todo.length });
		beat(0, todo.length, PHASE.Normalize);
		let done = 0;
		// THE BATCHES ARE ISLANDS OF THE SHARED IMPORT GRAPH: files that import one
		// another are parsed together, leaves first; the batch is the one the config
		// names (`memory.chunkFiles`), about 50.
		// The config the rule was given is the config every file resolves under, and the aliases of a project without a tsconfig.
		setTsConfig(options.tsconfig);
		setAliases(options.aliases, options.root);
		const graph = ensureGraph({ file: path.join(options.indexDir, "..", "shared", "imports.sqlite"), root: options.root, files: entries.map((entry) => path.resolve(options.root, entry.rel)), tsconfig: options.tsconfig, aliases: options.aliases });
		// The tsconfig grouping is kept: a project switch throws the ts-morph project away,
		// so files of one config are parsed together — each group in its OWN island batches,
		// planned from that group's files while the graph is still open.
		try {
			for (const group of groupByTsConfig(entries.filter((entry) => stale.has(entry.rel)))) {
				const inGroup = new Set(group.map((entry) => entry.rel));
				const slices: string[][] = planBatchesFor(graph, group.map((entry) => entry.rel), Math.max(1, options.memory.chunkFiles)).flatMap((island) => island.parts);
				// A file the graph does not know (it could not be read) is still parsed: its own batch.
				const planned = new Set(slices.flat());
				for (const rel of inGroup) if (!planned.has(rel)) slices.push([rel]);
				for (const slice of slices) {
					// One transaction per chunk: a crash loses the chunk, the files stay stale.
					tx(db, () => {
						for (const rel of slice) {
							const abs = path.resolve(options.root, rel);
							const source = readSource(abs);
							if (!source) {
								dropFacts(db, [rel]);
								continue;
							}
							const entities = entityRecords(abs, rel, options, source.text);
							const blob = JSON.stringify(entities);
							const mtimeMs = Math.round(source.mtimeMs);
							putFacts(db, [{ path: rel, mtimeMs, size: source.size, fingerprint: digest(blob, HASH_CHARS), blob }]);
							putFeatures(db, rel, featureRowsOf(rel, entities));
						}
						clearStale(db, slice);
					});
					done += slice.length;
					setHeartbeat(db, Date.now());
					setProgress(db, { stage: PHASE.Normalize, done, total: todo.length });
					beat(done, todo.length, PHASE.Normalize);
					noteMemory(PHASE.Normalize);
				}
			}
		} finally {
			graph.close();
		}

		setProgress(db, { stage: PHASE.Compare, done: 0, total: 1 });
		const facts = allFacts(db).map((row) => ({ path: row.path, entities: JSON.parse(row.blob) as unknown[] }));
		const everything = corpusOf(facts, "");
		const canon = options.utilsFolder.length === 0
			? everything
			: everything.filter((entity) => inUtilsFolder(entity.path, options.utilsFolder));
		const compared = comparePairs(everything, canon, options);
		const matches = [...compared.remaining, ...compared.layerMatches];
		// GROUPS: the shared component rule over the DUPLICATE pairs. The canonical
		// util is the hub (joined to every copy), so it is the group's anchor.
		const engineGroups = groupsOf(
			matches
				.filter((match) => match.decision.kind === KIND.Duplicate)
				.map((match) => ({ a: entityIdOf(match.canon), b: entityIdOf(match.app), score: match.decision.score ?? 0 })),
			options.groupMinMembers,
		);
		// THE PAGE'S OWN PLAN: which pairs a group folds and which pair its sentence
		// describes; the rule reads the same plan.
		const planFindings = planFindingsOf(matches);
		const lines = entityLinesOf(matches);
		// THE GROUP'S MESSAGE IS FILED AT ITS ANCHOR. A file outside the lint root is
		// a file like any other: the rule prints there when the linter visits it.
		// A MESSAGE NEEDS A FILE ESLINT VISITS: the group is one row of the page only
		// when one of its members is a file the linter hands this rule — the anchor
		// when it is linted, else the first tab that is. A group with no such member
		// has nowhere to print, so it is not stored and the page does not draw it.
		const reportable = new Set(scoped.map((entry) => entry.rel));
		const placed: { group: (typeof engineGroups)[number]; plan: GroupPlan; place: string }[] = [];
		for (const group of engineGroups) {
			const plan = planGroup({ members: group.members, canonical: group.anchor }, planFindings);
			if (plan === null) continue;
			// A GROUP PRINTS AT ITS ANCHOR WHEN ESLINT VISITS IT, ELSE AT THE FIRST
			// MEMBER IT DOES VISIT. The canonical side may sit outside the lint root;
			// the group still owes one message in a copy's section.
			const place = [plan.anchor, ...plan.tabs.map((tab) => tab.member)].find((member) => reportable.has(splitId(member).path));
			if (place !== undefined) placed.push({ group, plan, place });
		}
		const plans = placed.map((entry) => entry.plan);
		const groups = placed.map((entry) => entry.group);
		const folded = new Set(plans.flatMap((plan) => plan.foldedIds));
		const groupRows = placed.map(({ plan, place }) => {
			const sources = plan.tabs.flatMap((tab) => {
				const match = matches.find((entry) => pagePairIdOf(entry) === tab.pairId);
				if (match === undefined) return [];
				// THE GROUP'S ANCHOR IS THE LEFT SIDE OF EVERY CONNECTION: the page
				// prints it on the left of every tab, so the message states the same
				// file first. The candidates are handed over too, so the message names
				// the functions themselves (`finish`), never an inner `fn` parameter.
				const anchorLeft = entityIdOf(match.app) === plan.anchor;
				const left = anchorLeft ? match.app : match.canon;
				const right = anchorLeft ? match.canon : match.app;

				return [{ leftPath: left.path, rightPath: right.path, links: linksOfAnalysis(analyze(left, right), left, right) }];
			});
			const message = groupMessageOf({ connections: groupConnectionsOf(sources) });
			const at = splitId(place);
			const line = lines.get(place) ?? 1;

			return { path: at.path, line, column: 1, endLine: line, endColumn: 1, severity: DEFAULT_SEVERITY, rule: RULE_ID, message, kind: KIND.GroupOfDuplicates };
		});
		// THE PAGE DRAWS THE PAIRS THE LINTER CAN REPORT: a copy the linter never
		// visits has no message, so the page must not draw it either.
		const pairFindings = findingsOf(matches.filter((match) => reportable.has(match.app.path)));
		const storedFindings = [
			...findingsOf(
				matches.filter((match) => reportable.has(match.app.path) && !folded.has(pagePairIdOf(match))),
			),
			...groupRows,
		];
		beat(1, 1, PHASE.Compare);

		setProgress(db, { stage: PHASE.Findings, done: 0, total: 1 });
		tx(db, () => {
			clearPairs(db);
			clearFindings(db);
			clearGroups(db);
			putFindings(db, storedFindings);
			putGroups(db, groupRecords(groups));
			putPairs(
				db,
				matches.map((match) => ({
					a: `${match.app.path}#${match.app.name}`,
					b: `${match.canon.path}#${match.canon.name}`,
					filter: "kept",
					// The engine's own answer: similarity, the four categories, mass, n, k,
					// validity, volume, confidence, score and threshold.
					signals: JSON.stringify(match.decision),
					confidence: match.decision.confidence,
					tier: match.decision.kind,
					reason: match.reason ?? match.decision.reason ?? "",
				})),
			);
		});
		beat(1, 1, PHASE.Findings);

		setProgress(db, { stage: PHASE.Report, done: 0, total: 1 });
		const reportResult = {
			files: entries.length,
			appCount: everything.length,
			canonCount: canon.length,
			layerFolders: options.utilsFolder,
			// THE EVIDENCE THE PAGE REBUILDS ITS PANELS FROM: every parsed util keeps its
			// own tree, so the AST and control-flow boards can draw their middle columns.
			// Without these the page has places only, and a place cannot become a tree.
			appUtils: everything,
			canonUtils: canon,
			matches,
			// The PAGE receives every pair: it draws the group's diffs and tabs from
			// them, with the stored groups as their skeleton.
			findings: pairFindings,
			// The engine's groups the rule can attach, stored with the pairs: the page
			// reads them through the same plan the rule used, so both sides list the
			// same groups.
			groups,
			dropped: compared.dropped,
			// The retired recommendations (missing-util clusters, cross-file groups,
			// trash one-liners) have no producer any more; the report layer still reads
			// the keys, so they are empty lists.
			missingClusters: [],
			appClusters: [],
			trashClusters: [],
			parts: [],
		};
		const written = writeReport(
			{ root: options.root, overviewPath: options.overviewPath },
			reportResult,
		);
		beat(1, 1, PHASE.Report);
			void written;

		tx(db, () => {
			setMeta(db, "builtAt", String(Date.now()));
			setMeta(db, "fingerprint", fingerprintOf(options));
			setMeta(db, "files", String(entries.length));
			setMeta(db, "findings", String(storedFindings.length));
			setHeartbeat(db, Date.now());
			setProgress(db, { stage: STATE.Ready, done: 1, total: 1 });
			setState(db, STATE.Ready);
		});

		return { files: entries.length, findings: storedFindings.length, pairs: matches.length };
	} catch (error) {
		tx(db, () => {
			setMeta(db, "message", textOf(error));
			setState(db, STATE.Failed);
			setHeartbeat(db, Date.now());
		});
		throw error;
	}
};

const build = async (raw: unknown, beat: Beat): Promise<unknown> => {
	// The options arrive RESOLVED: the rule resolved them once, and a second pass
	// here would see `scoring` instead of `categories` and silently restore the
	// defaults. `optionsFromJson` only checks what it was handed.
	const options = optionsFromJson(raw);

	// The same handle the rule uses, so the reader does not reopen (or discover a closed) db.
	// THE COLD BUILD SAYS IT RUNS: one line on stderr while there is something
	// to build (`progress: false` turns it off); closed when the build is over,
	// whether it ended well or threw.
	const progress = createProgress({ tool: TOOL, enabled: options.progress !== false });
	const beating = (done: number, total: number, stage: string): void => {
		progress({ stage, done, total });
		beat(done, total, stage);
	};

	try {
		return await runPhases(openDb(options), options, beating);
	} finally {
		progress.end();
	}
};

// Only inside a `node:worker_threads` worker: importing this module from a
// normal process (the tests do) must not answer a message that never came. The
// entry awaits a promise, which is what makes ESLint's own file list possible.
if (inWorkerThread()) workerEntry((data, beat) => build(data, beat), TOOL);

export { build, runPhases };
