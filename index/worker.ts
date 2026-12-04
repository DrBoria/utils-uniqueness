"use strict";

// The build, phase by phase, and the worker entry that runs it: private, the rule only
// knows `ensure()`.
//
// Scope → normalize (facts, one transaction per chunk) → features → compare (the shared
// funnel) → findings → report → ready. A failure leaves the index marked `failed` with
// one line of why, and the rule says that instead of pretending the workspace is clean.

import * as path from "node:path";

import { inUtilsFolder } from "@md-code/utils-uniqueness/config/paths";
import { DEFAULTS } from "@md-code/utils-uniqueness/config/defaults";
import { HASH_CHARS, PHASE, STATE, TOOL } from "@md-code/utils-uniqueness/constants";
import { corpusOf, featureRowsOf, groupByTsConfig, scanScope } from "@md-code/utils-uniqueness/corpus";
import { findingsOf } from "@md-code/utils-uniqueness/findings";
import { indexScope, indexSummary } from "@md-code/utils-uniqueness/report/notices";
import { writeReports, say, terminalSummary } from "@md-code/utils-uniqueness/report/write";
import { chunkRanges } from "@md-code/utils/parallelism";
import { heapBudget, memoryWatch } from "@md-code/utils/process";
import { readSource } from "@md-code/utils/fs";
import { digest } from "@md-code/utils/hash/node";
import { stmt, tx } from "@md-code/utils/index";
import { inWorkerThread, workerEntry } from "@md-code/utils/chain/node";
import {
	allFacts,
	clearFindings,
	clearPairs,
	clearStale,
	diffManifest,
	dropFacts,
	getMeta,
	getState,
	putFacts,
	putFeatures,
	putFindings,
	putPairs,
	setHeartbeat,
	setMeta,
	setProgress,
	setState,
	type Db,
} from "./store";
import { claimBuild, comparePairs, entityRecords, fingerprintOf, openDb, resolveOptions, type Options } from "./workflow";
type Beat = (done: number, total: number, stage: string) => void;

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** One stored table's row count: the numbers a build reports, without reading a row. */
const rowsIn = (db: Db, table: string): number => Number(stmt(db, `SELECT COUNT(*) AS n FROM ${table}`).get()?.n ?? 0);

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
	const budgetMb = heapBudget(options.memory.budgetMb);
	const watch = memoryWatch(options.memory.budgetMb, DEFAULTS.memoryWatchSteps);
	const noteMemory = (phase: string): void => {
		for (const step of watch.note()) process.stderr.write(`${TOOL}: ${Math.round(step * 100)} % of ${budgetMb} MB · phase ${phase}\n`);
	};
	try {
		const entries = await scanScope(options);
		const diff = diffManifest(db, entries);
		// NOTHING CHANGED AND THE LAST BUILD FINISHED WITH THESE OPTIONS: the stored
		// pairs and findings are still the answer, so the worker answers at once instead
		// of re-running the compare and the report over the same corpus. The diff has
		// just run, so a changed or deleted file is never behind this gate.
		const fresh =
			diff.added.length === 0 &&
			diff.stale.length === 0 &&
			diff.removed.length === 0 &&
			prior === STATE.Ready &&
			getMeta(db, "fingerprint") === fingerprintOf(options);
		if (fresh) {
			tx(db, () => {
				setState(db, STATE.Ready);
				setHeartbeat(db, Date.now());
				setProgress(db, { stage: STATE.Ready, done: 1, total: 1 });
			});
			beat(1, 1, STATE.Ready);
			if (options.progress) process.stderr.write(`${indexScope(entries.length, 0)}\n`);

			return { files: entries.length, findings: rowsIn(db, "utils_findings"), pairs: rowsIn(db, "utils_pairs"), catalog: options.catalogFile };
		}
		const todo = [...diff.added, ...diff.stale];
		const stale = new Set(todo);
		if (options.progress) process.stderr.write(`${indexScope(entries.length, todo.length)}\n`);
		setProgress(db, { stage: PHASE.Normalize, done: 0, total: todo.length });
		beat(0, todo.length, PHASE.Normalize);
		let done = 0;
		// Files that share a tsconfig are parsed together: a project switch throws the
		// ts-morph project away, so alternating configs would re-read both programs.
		for (const group of groupByTsConfig(entries.filter((entry) => stale.has(entry.rel)))) {
			for (const range of chunkRanges(group.length, options.memory.chunkFiles)) {
				const slice = group.slice(range.from, range.to);
				// One transaction per chunk: a crash loses the chunk, the files stay stale.
				tx(db, () => {
					for (const { rel } of slice) {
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
					clearStale(db, slice.map(({ rel }) => rel));
				});
				done += slice.length;
				setHeartbeat(db, Date.now());
				setProgress(db, { stage: PHASE.Normalize, done, total: todo.length });
				beat(done, todo.length, PHASE.Normalize);
				noteMemory(PHASE.Normalize);
			}
		}

		setProgress(db, { stage: PHASE.Compare, done: 0, total: 1 });
		const facts = allFacts(db).map((row) => ({ path: row.path, entities: JSON.parse(row.blob) as unknown[] }));
		const everything = corpusOf(facts, "");
		const canon = options.utilsFolder.length === 0
			? everything
			: everything.filter((entity) => inUtilsFolder(entity.path, options.utilsFolder));
		const compared = comparePairs(everything, canon, options);
		const matches = [...compared.remaining, ...compared.layerMatches];
		const findings = findingsOf(matches);
		beat(1, 1, PHASE.Compare);

		setProgress(db, { stage: PHASE.Findings, done: 0, total: 1 });
		tx(db, () => {
			clearPairs(db);
			clearFindings(db);
			putFindings(db, findings);
			putPairs(
				db,
				matches.map((match) => ({
					a: `${match.app.path}#${match.app.name}`,
					b: `${match.canon.path}#${match.canon.name}`,
					filter: "kept",
					signals: JSON.stringify(match.decision.signals ?? {}),
					confidence: match.decision.confidence,
					tier: match.decision.tier,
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
			findings,
			dropped: compared.dropped,
			missingClusters: compared.missingClusters,
			appClusters: compared.appClusters,
			trashClusters: compared.trashClusters,
			parts: [],
		};
		const written = writeReports(
			{ root: options.root, catalogFile: options.catalogFile, overviewPath: options.overviewPath },
			reportResult,
		);
		beat(1, 1, PHASE.Report);
		// The markdown report is the page in a terminal: printed once, after the
		// catalog and the page exist, through a synchronous fd-2 write so a worker's
		// teardown cannot drop it. The one-line build summary follows it.
		if (options.progress)
			say(indexSummary(terminalSummary({ root: options.root, catalogFile: options.catalogFile, overviewPath: options.overviewPath }, reportResult, written)));

		tx(db, () => {
			setMeta(db, "builtAt", String(Date.now()));
			setMeta(db, "fingerprint", fingerprintOf(options));
			setMeta(db, "files", String(entries.length));
			setMeta(db, "findings", String(findings.length));
			setHeartbeat(db, Date.now());
			setProgress(db, { stage: STATE.Ready, done: 1, total: 1 });
			setState(db, STATE.Ready);
		});

		return { files: entries.length, findings: findings.length, pairs: matches.length, catalog: written.catalogPath };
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
	const options = resolveOptions(raw as Record<string, unknown>);

	// The same handle the rule uses, so the reader does not reopen (or discover a closed) db.
	return runPhases(openDb(options), options, beat);
};

// Only inside a `node:worker_threads` worker: importing this module from a
// normal process (the tests do) must not answer a message that never came. The
// entry awaits a promise, which is what makes the ESLint probe possible here.
if (inWorkerThread()) workerEntry((data, beat) => build(data, beat));

export { build, runPhases };
