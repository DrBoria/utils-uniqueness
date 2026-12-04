"use strict";

// THE INDEX: options, the one pair loop, and the rule's two answers. `comparePairs` is
// the single funnel — the build feeds it the whole corpus, the editor adds the live
// file — so a saved file and a dirty one cannot drift apart. Store.ts is every line
// of SQL; worker.ts is the thread entry that walks the phases in order.

import * as path from "node:path";
import { pathToFileURL } from "node:url";

import { DEFAULT_MEMORY, DEFAULTS } from "@md-code/utils-uniqueness/config/defaults";
import { inUtilsFolder, isKnownDuplicate, normalizeFolders } from "@md-code/utils-uniqueness/config/paths";
import { CATALOG_FILE, ESLINT_SCRIPT, HASH_CHARS, INDEX_DIR, INDEX_FILE, PHASE, REPORTS_DIR, STATE, TOOL } from "@md-code/utils-uniqueness/constants";
import type { EnsureState } from "@md-code/utils-uniqueness/constants";

import { corpusOf, entityRecords, type Entity } from "@md-code/utils-uniqueness/corpus";
import { capSimilarFanout, dedupPairs, isTrash, matchAppPairs, matchPairs } from "@md-code/utils-uniqueness/decision-maker";
import { applyFilters } from "@md-code/utils-uniqueness/filter/index";
import { clusterAppPairs } from "@md-code/utils-uniqueness/filter/app-pairs";
import { findMissingUtils } from "@md-code/utils-uniqueness/filter/missing-util";
import { collectTrashClusters, mergeClusters, splitTrashClusters } from "@md-code/utils-uniqueness/filter/trash";
import { descriptorOf, findingsOf } from "@md-code/utils-uniqueness/findings";
import { matchSignals } from "@md-code/utils-uniqueness/matcher/index";
import { canonicalRoot } from "@md-code/utils/fs";
import { digest } from "@md-code/utils/hash/node";
import { isCliEntry } from "@md-code/utils/process";
import { createChain } from "@md-code/utils/chain";
import type { Chain, Json, Outcome } from "@md-code/utils/chain";

import * as store from "./store";
import { inWorkerThread, nodeAdapter } from "@md-code/utils/chain/node";

const strings = (value) => (Array.isArray(value) ? value.map(String) : []);
const bagOf = (value) => (value && typeof value === "object" ? value : {});

type Options = ReturnType<typeof resolveOptions>;

/** The rule's options, once: read by the rule to open the index, re-read by the worker. */
const resolveOptions = (input) => {
	const s = input ?? {};
	const root = canonicalRoot(String(s.root ?? process.cwd()));
	const indexPath = path.resolve(root, INDEX_DIR);
	const catalogFile = path.join(path.resolve(root, REPORTS_DIR), CATALOG_FILE);
	const memory = s.memory ?? {};
	const overview = s.overviewPath;

	return {
		root,
		utilsFolder: normalizeFolders(strings(s.utilsFolder)),
		weights: { ...DEFAULTS.weights, ...bagOf(s.weights) },
		thresholds: { ...DEFAULTS.thresholds, ...bagOf(s.thresholds) },
		limits: { ...DEFAULTS.limits, ...bagOf(s.limits) },
		knownDuplicates: Array.isArray(s.knownDuplicates) ? s.knownDuplicates : [],
		tsconfig: s.tsconfig ? path.resolve(root, String(s.tsconfig)) : null,
		// Resolved: the worker re-resolves; the paths below are what both sides compare.
		indexPath,
		indexDir: indexPath,
		dbFile: path.join(indexPath, INDEX_FILE),
		exportPath: path.dirname(catalogFile),
		catalogFile,
		overviewPath: overview ?? false ? path.resolve(root, String(overview)) : null,
		memory: {
			budgetMb: Number(memory.budgetMb ?? DEFAULT_MEMORY.budgetMb),
			chunkFiles: Math.max(1, Number(memory.chunkFiles ?? DEFAULT_MEMORY.chunkFiles)),
		},
		progress: s.progress !== false,
		parts: s.parts === true,
		minCluster: typeof s.minCluster === "number" ? s.minCluster : DEFAULTS.minCluster,
		proposeUtils: s.proposeUtils === true,
		builderLivenessMs: Math.max(1, Number(s.builderLivenessMs ?? DEFAULTS.builderLivenessMs)),
	};
};

/** The matcher the pairing asks, wired to the SAME knobs `decide` reads. */
const signalsOf = (a: Entity, b: Entity, config: Options): { pruned?: boolean; signals?: unknown } =>
	matchSignals(a, b, {
		reliability: (config.weights as { evidence?: Record<string, number> }).evidence,
		limits: config.limits,
		weights: config.weights,
		thresholds: config.thresholds,
	}) as { pruned?: boolean; signals?: unknown };

// What the index was built with: editing a threshold must not leave a stale verdict.
// `version` is bumped when the SHAPE of a build changes (v3: clusters are built
// always, are a GROUP only at 3+ members, and no longer gated by `proposeUtils`),
// so an old index is rebuilt instead of answering with an empty `appClusters`.
const FINGERPRINT_KEYS = ["weights", "thresholds", "limits", "knownDuplicates", "utilsFolder"];
const FINGERPRINT_REST = ["tsconfig", "parts", "minCluster", "proposeUtils"];
const fingerprintOf = (o) => {
	const keys = [...FINGERPRINT_KEYS, ...FINGERPRINT_REST];

	return digest(JSON.stringify({ version: 3, ...Object.fromEntries(keys.map((key) => [key, o[key]])) }), HASH_CHARS);
};

/** The worker that runs the phases lives beside this file, in the build too. */
const WORKER_URL = new URL("./worker.js", pathToFileURL(__filename));

// ONE CHAIN PER PROCESS, ONE HANDLE BESIDE IT. The rule is called once per file —
// twice, for the plain and the `-warn` id — so the chain makes every later call
// free: the first one builds (in the CLI it blocks until the worker signals) and
// the rest get that same answer. An editor never blocks: the build runs in the
// background and the file answers "building" until the index is ready.
type Session = {
	file: string;
	handle: ReturnType<typeof store.open>;
	chain: Chain<unknown> | null;
	close(): void;
};

let session: Session | null = null;

// One handle per process; a caller may have closed the one it got (a test, a worker).
const openDb = (o) => {
	if (session !== null && (!session.handle.db.isOpen || session.file !== o.dbFile)) {
		session.close();
		session = null;
	}
	if (session === null) {
		const handle = store.open(o.dbFile);
		session = {
			file: o.dbFile,
			handle,
			chain: null,
			close: () => {
				if (handle.db.isOpen) handle.db.close();
			},
		};
	}

	return session.handle.db;
};

const chainOf = (o: Session, options: Options): Chain<unknown> => {
	if (o.chain === null) {
		o.chain = createChain<unknown>({
			mode: isCliEntry(process.argv[1], ESLINT_SCRIPT) ? "sync" : "async",
			adapter: nodeAdapter,
			job: { workerUrl: WORKER_URL, data: () => JSON.parse(JSON.stringify(options)) as Json },
		});
	}

	return o.chain;
};

// ═══ THE BUILDER: WHO OWNS THE BUILD, AND IS THAT PROCESS STILL THERE ═══════
// The index says `building` and the worker writes a heartbeat while it works. A
// waiter must tell a live builder from one whose process died with the index
// still marked `building` — a fact, not a clock: the builder's pid, whether that
// pid is a running process, and the age of its last beat. A dead builder's
// `building` index will never finish, so the waiter starts its own build; a live
// one is left alone and waited for.
//
// `builderLivenessMs` is a knob, not a limit on the build: it only ages a
// heartbeat that stopped. A build that is still running keeps writing one, and a
// builder whose PROCESS is gone is caught at once — the window exists for a pid
// that a different process has since taken over.

/** One `meta` value of the index database, or null when the key was never written. */
type Meta = (key: string) => string | null;
/** The build the index names: which process owns it, and when it last beat. */
type Builder = { pid: number; heartbeat: number };

/** The `code` of a thrown system error, or "" when it carries none. */
const codeOf = (error: unknown): string =>
	typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";

/** Is this pid a living process? `EPERM` means it exists and belongs to someone else. */
const processAlive = (pid: number): boolean => {
	try {
		process.kill(pid, 0);

		return true;
	} catch (error) {
		return codeOf(error) === "EPERM";
	}
};

/** The builder the index names, or null when no worker ever claimed the build. */
const builderOf = (meta: Meta): Builder | null => {
	const pid = Number(meta("pid") ?? "");
	const heartbeat = Number(meta("heartbeat") ?? "");

	return Number.isInteger(pid) && pid > 0 && Number.isFinite(heartbeat) && heartbeat > 0 ? { pid, heartbeat } : null;
};

/** A build whose process is gone, or whose heartbeat stopped, will never finish. */
const builderAlive = (
	builder: Builder | null,
	livenessMs: number = DEFAULTS.builderLivenessMs,
	now: number = Date.now(),
): boolean => builder !== null && processAlive(builder.pid) && now - builder.heartbeat <= livenessMs;

/** The builder's own claim, written before the first phase: pid, then the beat. */
const claimBuild = (set: (key: string, value: string) => void): void => {
	set("pid", String(process.pid));
	set("heartbeat", String(Date.now()));
};

/** What the worker reported, as the word the rule answers with. */
const reportedState = (outcome: Outcome<unknown>): EnsureState =>
	outcome.state === "ready" ? STATE.Ready : outcome.state === "failed" ? STATE.Failed : STATE.Building;

const outcomeOf = (db) => {
	const state = store.getState(db);

	return state === STATE.Ready || state === STATE.Failed ? { state, db } : { state: STATE.Building, db };
};

/** The `meta` reader the builder facts come from: one key, one stored value. */
const metaOf = (db) => (key: string) => store.getMeta(db, key);

/** Ready / building / failed. In the CLI the chain builds once and this call waits
 * for its worker's signal; outside the CLI the build runs in the background and
 * the answer is "building". A build a LIVING process owns is answered at once; an
 * index left `building` by a builder that is gone is rebuilt by this process. */
const ensure = (raw) => {
	const options = resolveOptions(raw);
	let db;
	try {
		db = openDb(options);
	} catch {
		return { state: STATE.Failed, db: null };
	}
	if (inWorkerThread()) return outcomeOf(db);
	if (session === null) return { state: STATE.Failed, db };
	const state = store.getState(db);
	const chain = chainOf(session, options);
	// The index is usable as it stands: ready, nothing queued, built with these options.
	const fresh = state === STATE.Ready && !store.hasStale(db) && store.getMeta(db, "fingerprint") === fingerprintOf(options);
	if (!isCliEntry(process.argv[1], ESLINT_SCRIPT)) {
		if (fresh) return { state: STATE.Ready, db };
		// A build this process started, or one a living process owns, is the one to
		// wait for. An index left `building` by a builder that is gone will never
		// become ready by waiting, so this process builds it itself.
		const live = builderAlive(builderOf(metaOf(db)), options.builderLivenessMs);
		if (state === STATE.Building && (chain.state() === "running" || live)) return { state: STATE.Building, db };
		if (state === STATE.Failed) return { state: STATE.Failed, db };
		void chain.run();

		return { state: STATE.Building, db };
	}
	// The CLI does not answer from the database on its own: only the worker's diff
	// knows whether a file was changed or deleted, so the chain always runs and the
	// worker decides. It is one chain per process, so this is one start, not one per rule.
	const outcome = chain.run();
	if (outcome instanceof Promise) return { state: STATE.Failed, db };
	if (outcome.state === STATE.Failed) {
		// A worker that never started leaves no trace in the database, so the side
		// that saw the failure writes it down.
		if (outcome.message) {
			try {
				store.setMeta(openDb(options), "message", outcome.message);
			} catch {
				// Nothing to write to: the rule reports "could not be opened" instead.
			}
		}

		return { state: STATE.Failed, db };
	}

	// The worker reported the index it left behind: that answer is the rule's, not a
	// re-mapping of whatever the database happened to say after the wait.
	return { state: reportedState(outcome), db };
};

const failureReason = (db) => store.getMeta(db, "message") ?? "";
const progressOf = (db) => store.getProgress(db);
// THE FUNNEL: filter → matcher → decision-maker, for the build and the live buffer alike. A
// declared known-duplicate pair is never reported, but the same function may still duplicate
// something outside the pair — that must survive.
const comparePairs = (apps: Entity[], canon: Entity[], config: Options, args: { minCluster?: number } = {}) => {
	const trashSet = new Set(apps.filter((entity) => isTrash(entity)));
	const { kept, dropped } = applyFilters(matchPairs(apps, canon, config, signalsOf));
	const declared = (row) => isKnownDuplicate(row.app.path, row.canon.path, config.knownDuplicates);
	const deduped = dedupPairs(kept.filter((row) => !declared(row)));
	const inLayer = (entity) => inUtilsFolder(entity.path, config.utilsFolder);
	const layerMatches = capSimilarFanout(deduped.filter((row) => inLayer(row.app)));
	const capped = capSimilarFanout(deduped.filter((row) => !inLayer(row.app)));
	const { clusters, remaining } = findMissingUtils(capped, { minCluster: args.minCluster ?? config.minCluster });
	// A GROUP is a grouping of findings and must exist always: `proposeUtils` only
	// adds its extra proposal (the trash clusters), it never gates the grouping.
	const paired = splitTrashClusters(clusterAppPairs(matchAppPairs(apps, config, trashSet, signalsOf)));
	const trashClusters = config.proposeUtils ? mergeClusters([...paired.trash, ...collectTrashClusters(apps)]) : [];

	return { remaining, layerMatches, appClusters: paired.keep, trashClusters, dropped, missingClusters: clusters };
};

const findingsFor = (db, rel) => store.findingsFor(db, rel).map((row) => descriptorOf(row));

// WHAT IS ON SCREEN: the buffer against the stored entities, through the same funnel.
const findingsLive = (raw, db, rel, text) => {
	const options = resolveOptions(raw);
	const live = entityRecords(path.resolve(options.root, rel), rel, options, text);
	const pool = corpusOf(store.entitiesOf(db, store.allFacts(db).map((row) => row.path)), rel);
	const rows = findingsOf(dedupPairs(applyFilters(matchPairs(live, pool, options, signalsOf)).kept));

	return rows.filter((row) => row.path === rel).map((row) => descriptorOf(row));
};

export { claimBuild, comparePairs, ensure, entityRecords, failureReason, findingsFor, findingsLive, fingerprintOf, openDb, progressOf, resolveOptions, type Options };
