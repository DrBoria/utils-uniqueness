"use strict";

// THE INDEX: options, the one pair loop, and the rule's two answers. `comparePairs`
// is the single funnel — the build feeds it the whole corpus, the editor adds the
// live file — so a saved file and a dirty one cannot drift apart. Store.ts is every
// line of SQL; worker.ts is the thread entry that walks the phases in order.

import * as path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import { DEFAULTS } from "@md-code/utils-uniqueness/config/defaults";
import { inUtilsFolder, isKnownDuplicate } from "@md-code/utils-uniqueness/config/paths";
import { DIST_EXTENSIONS, ESLINT_SCRIPT, HASH_CHARS, RECORD_VERSION, STATE } from "@md-code/utils-uniqueness/constants";
import type { EnsureState } from "@md-code/utils-uniqueness/constants";

import { corpusOf, entityRecords } from "@md-code/utils-uniqueness/corpus";
import type { Entity } from "@md-code/utils-uniqueness/corpus";
import { dedupPairs, matchPairs, verdictOf } from "@md-code/utils-uniqueness/decision-maker";
import type { CompareConfig, Match } from "@md-code/utils-uniqueness/decision-maker";
import { applyFilters } from "@md-code/utils-uniqueness/filter/index";
import { descriptorOf, findingsOf } from "@md-code/utils-uniqueness/findings";
// The manifest, through the package self-reference the compiled output uses.
import * as pkg from "@md-code/utils-uniqueness/package.json";
import { digest, hashSnapshot } from "@md-code/utils/hash/node";
import { walk } from "@md-code/utils/fs";
import { isCliEntry } from "@md-code/utils/process";
import { createChain } from "@md-code/utils/chain";
import type { Chain, Json, Outcome } from "@md-code/utils/chain";
import { SCORING_VERSION } from "@md-code/utils/evidence/scoring";

import * as store from "./store";
import { resolveOptions } from "./options";
import type { Input, Options } from "./options";
import { inWorkerThread, nodeAdapter } from "@md-code/utils/chain/node";

/** The matcher the pairing asks: the engine's config is handed straight through. */
const signalsOf = (a: Entity, b: Entity, config: CompareConfig) => {
	const outcome = verdictOf(a, b, config.scoring);

	return outcome.pruned ? { pruned: true } : { pruned: false, decision: outcome.decision };
};

// What the index was built with: the TOOL'S OWN VERSION, then the options the
// verdict reads. An upgraded build must never answer from rows an older build
// wrote, so the version is the fingerprint's first word. The three engine keys
// come from the RESOLVED rubric, so a merged default and an explicit option that
// say the same thing fingerprint the same. The SCORING ENGINE'S VERSION is part
// of it too: the engine lives in another package, so a new arithmetic must make
// the index rebuild even though this tool's own version did not move.
const FINGERPRINT_KEYS = ["categories", "confidence", "decision"] as const;
const fingerprintOf = (o: Options): string => {
	const engine: Record<string, unknown> = {
		categories: o.scoring.categories,
		confidence: o.scoring.confidence,
		decision: { threshold: o.scoring.threshold },
	};
	const picked = Object.fromEntries(FINGERPRINT_KEYS.map((key) => [key, engine[key]]));
	const rest = {
		knownDuplicates: o.knownDuplicates,
		utilsFolder: o.utilsFolder,
		groupMinMembers: o.groupMinMembers,
		tsconfig: o.tsconfig,
		// WHERE the index lives is part of what the index is built with: a user who
		// moves it (or renames its file) must not be served rows written for another
		// place. Relative to the root, so a copied cache (CI) still fingerprints the
		// same.
		indexPath: path.relative(o.root, o.indexPath),
		indexFile: o.indexFile,
	};

	return `${pkg.version}:${RECORD_VERSION}:${SCORING_VERSION}:${digest(JSON.stringify({ ...picked, ...rest }), HASH_CHARS)}:${codeHash()}`;
};

// The tool's OWN build output: a rebuilt rule must never answer from rows an older
// build wrote, so its code is part of the fingerprint the index checks.
const DIST_DIR = path.resolve(
	path.dirname(createRequire(__filename).resolve("@md-code/utils-uniqueness/package.json")),
	"dist",
);

const codeHash = (): string =>
	hashSnapshot({
		dirs: [DIST_DIR],
		exts: DIST_EXTENSIONS,
		skipDirs: [],
		walk,
		platform: process.platform,
		chars: HASH_CHARS,
	});

/** The worker that runs the phases lives beside this file, in the build too. */
const WORKER_URL = new URL("./worker.js", pathToFileURL(__filename));

type Session = {
	file: string;
	handle: ReturnType<typeof store.open>;
	chain: Chain<unknown> | null;
	close(): void;
};

let session: Session | null = null;

// One handle per process; a caller may have closed the one it got (a test, a worker).
const openDb = (o: Options) => {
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
const builderAlive = (builder: Builder | null, livenessMs: number = DEFAULTS.builderLivenessMs, now: number = Date.now()): boolean =>
	builder !== null && processAlive(builder.pid) && now - builder.heartbeat <= livenessMs;

/** The builder's own claim, written before the first phase: pid, then the beat. */
const claimBuild = (set: (key: string, value: string) => void): void => {
	set("pid", String(process.pid));
	set("heartbeat", String(Date.now()));
};

/** What the worker reported, as the word the rule answers with. */
const reportedState = (outcome: Outcome<unknown>): EnsureState =>
	outcome.state === "ready" ? STATE.Ready : outcome.state === "failed" ? STATE.Failed : STATE.Building;

const outcomeOf = (db: ReturnType<typeof store.open>["db"]) => {
	const state = store.getState(db);

	return state === STATE.Ready || state === STATE.Failed ? { state, db } : { state: STATE.Building, db };
};

/** The `meta` reader the builder facts come from. */
const metaOf = (db: ReturnType<typeof store.open>["db"]): Meta => (key: string) => store.getMeta(db, key);

/** Ready / building / failed. */
const ensure = (raw: Input | null | undefined) => {
	const options = resolveOptions(raw);
	let db: ReturnType<typeof store.open>["db"];
	try {
		db = openDb(options);
	} catch (error) {
		return { state: STATE.Failed, db: null, message: error instanceof Error ? error.message : String(error) };
	}
	if (inWorkerThread()) return outcomeOf(db);
	if (session === null) return { state: STATE.Failed, db };
	const state = store.getState(db);
	const chain = chainOf(session, options);
	const fresh = state === STATE.Ready && !store.hasStale(db) && store.getMeta(db, "fingerprint") === fingerprintOf(options);
	if (!isCliEntry(process.argv[1], ESLINT_SCRIPT)) {
		if (fresh) return { state: STATE.Ready, db };
		const live = builderAlive(builderOf(metaOf(db)), options.builderLivenessMs);
		if (state === STATE.Building && (chain.state() === "running" || live)) return { state: STATE.Building, db };
		if (state === STATE.Failed) return { state: STATE.Failed, db };
		void chain.run();

		return { state: STATE.Building, db };
	}
	const outcome = chain.run();
	if (outcome instanceof Promise) return { state: STATE.Failed, db };
	if (outcome.state === STATE.Failed) {
		if (outcome.message) {
			try {
				store.setMeta(openDb(options), "message", outcome.message);
			} catch {
				// Nothing to write to: the rule reports "could not be opened" instead.
			}
		}

		return { state: STATE.Failed, db };
	}

	return { state: reportedState(outcome), db };
};

const failureReason = (db: ReturnType<typeof store.open>["db"]): string => store.getMeta(db, "message") ?? "";
const progressOf = (db: ReturnType<typeof store.open>["db"]) => store.getProgress(db);

// THE FUNNEL: filter → verdict, for the build and the live buffer alike. A declared
// known-duplicate pair is never reported; the same function may still duplicate
// something outside the pair — that must survive.
const comparePairs = (apps: Entity[], canon: Entity[], config: Options) => {
	const { kept, dropped } = applyFilters(matchPairs(apps, canon, config, signalsOf));
	const declared = (row: Match) => isKnownDuplicate(row.app.path, row.canon.path, config.knownDuplicates);
	const deduped = dedupPairs(kept.filter((row) => !declared(row)));
	const inLayer = (entity: Entity) => inUtilsFolder(entity.path, config.utilsFolder);

	return {
		remaining: deduped.filter((row) => !inLayer(row.app)),
		layerMatches: deduped.filter((row) => inLayer(row.app)),
		dropped,
	};
};

/** The findings already stored for one file, as the rule prints them. */
const findingsFor = (db: ReturnType<typeof store.open>["db"], rel: string) => store.findingsFor(db, rel).map((row) => descriptorOf(row));

// WHAT IS ON SCREEN: the buffer against the stored entities, through the same funnel.
const findingsLive = (raw: Input | null | undefined, db: ReturnType<typeof store.open>["db"], rel: string, text: string) => {
	const options = resolveOptions(raw);
	const live = entityRecords(path.resolve(options.root, rel), rel, options, text);
	const pool = corpusOf(store.entitiesOf(db, store.allFacts(db).map((row) => row.path)), rel);
	const rows = findingsOf(dedupPairs(applyFilters(matchPairs(live, pool, options, signalsOf)).kept));

	return rows.filter((row) => row.path === rel).map((row) => descriptorOf(row));
};

export { claimBuild, comparePairs, ensure, entityRecords, failureReason, findingsFor, findingsLive, fingerprintOf, openDb, progressOf };
export { resolveOptions, type Options } from "./options";
