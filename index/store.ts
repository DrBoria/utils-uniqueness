"use strict";

// The index: one SQLite file per workspace, written by the build and read by the
// rule. This module is DDL and SQL only — no engine decisions, no file system
// walk, no options. Everything here takes a connection and plain rows.

import { rmSync } from "node:fs";
import * as path from "node:path";
import type { DatabaseSync } from "node:sqlite";

import { DEFAULTS } from "@md-code/utils-uniqueness/config/defaults";
import { STATE_COLD, isIndexState, type IndexState } from "@md-code/utils-uniqueness/constants";
import { ensureDir } from "@md-code/utils/fs";
import { closeQuiet, databaseExists, ensureSchema, insertMany, openSqlite, stmt, tx, userVersion } from "@md-code/utils/index";

type Db = DatabaseSync;

type FactRow = ManifestEntry & { fingerprint: string; blob: string };
type FeatureRow = { key: string; entity: string; count: number };
// What SQLite hands back: the same rows, in the column spelling of the DDL.
type FactDbRow = { path: string; mtime_ms: number; size: number; fingerprint: string; blob: string };

type PairRecord = {
	a: string;
	b: string;
	filter: string;
	signals: string;
	confidence: number;
	tier: string;
	reason: string;
};

type FindingRecord = {
	path: string;
	line: number;
	column: number;
	endLine: number;
	endColumn: number;
	severity: number;
	rule: string;
	message: string;
	/** What the row IS (`duplicate` | `duplicatedPart` | `groupOfDuplicates`). */
	kind?: string | null;
	pairA?: string | null;
	pairB?: string | null;
};

/** One stored group of duplicates: its members and the anchor the row sits at. */
type GroupRecord = {
	id: string;
	members: string;
	anchor: string;
};

type ManifestEntry = { path: string; mtimeMs: number; size: number };

// Bumped when a stored row's shape changes: an older file is discarded whole.
const VERSION = 2;

// `stale = 1` on a fresh row: a file that is new has never been parsed either.
const DDL = `
CREATE TABLE IF NOT EXISTS manifest (
	path TEXT PRIMARY KEY,
	mtime_ms INTEGER NOT NULL,
	size INTEGER NOT NULL,
	stale INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS facts (
	path TEXT PRIMARY KEY,
	mtime_ms INTEGER NOT NULL,
	size INTEGER NOT NULL,
	fingerprint TEXT NOT NULL,
	blob TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS utils_features (
	path TEXT NOT NULL,
	key TEXT NOT NULL,
	entity TEXT NOT NULL,
	count INTEGER NOT NULL,
	PRIMARY KEY (path, key, entity)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS utils_features_by_key ON utils_features (key);
CREATE TABLE IF NOT EXISTS utils_pairs (
	a TEXT,
	b TEXT,
	filter TEXT,
	signals TEXT,
	confidence REAL,
	tier TEXT,
	reason TEXT,
	PRIMARY KEY (a, b)
);
CREATE TABLE IF NOT EXISTS utils_findings (
	id INTEGER PRIMARY KEY,
	path TEXT,
	line INTEGER,
	"column" INTEGER,
	end_line INTEGER,
	end_column INTEGER,
	severity INTEGER,
	rule TEXT,
	message TEXT,
	kind TEXT,
	pair_a TEXT,
	pair_b TEXT
);
CREATE INDEX IF NOT EXISTS utils_findings_by_file ON utils_findings (path);
CREATE TABLE IF NOT EXISTS utils_groups (
	id TEXT PRIMARY KEY,
	members TEXT NOT NULL,
	anchor TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
	key TEXT PRIMARY KEY,
	value TEXT
);
`;

/** An index written by another schema is DISCARDED, not migrated: every table is
 *  a cache of a build, and `ensureSchema` cannot add a column in place. */
const discardForeign = (file: string): void => {
	if (!databaseExists(file)) return;
	const probe = openSqlite({ file });
	const version = userVersion(probe.db);
	closeQuiet(probe);
	if (version === VERSION) return;
	for (const suffix of ["", "-wal", "-shm"]) rmSync(`${file}${suffix}`, { force: true });
};

const open = (file: string): { db: Db; file: string; close: () => void } => {
	ensureDir(path.dirname(file));
	discardForeign(file);
	const handle = openSqlite({ file });
	ensureSchema(handle.db, { version: VERSION, ddl: DDL });

	return handle;
};

const getMeta = (db: Db, key: string): string | null => {
	const row = stmt(db, "SELECT value FROM meta WHERE key = ?").get(key) as { value?: string } | undefined;

	return row && typeof row.value === "string" ? row.value : null;
};

const setMeta = (db: Db, key: string, value: string): void => {
	stmt(db, "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)").run(key, value);
};

// A state that was never written (a fresh file, an older version) is `cold`, not an
// empty string: every reader compares against the dictionary, and `""` silently
// matched none of them.
const getState = (db: Db): IndexState | typeof STATE_COLD => {
	const raw = getMeta(db, "state") ?? "";

	return isIndexState(raw) ? raw : STATE_COLD;
};

const setState = (db: Db, state: IndexState): void => setMeta(db, "state", state);

const setHeartbeat = (db: Db, at: number): void => setMeta(db, "heartbeat", String(at));

const setProgress = (db: Db, progress: { stage: string; done: number; total: number }): void =>
	setMeta(db, "progress", JSON.stringify(progress));

const getProgress = (db: Db): { stage: string; done: number; total: number } | null => {
	const raw = getMeta(db, "progress");
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw) as { stage?: unknown; done?: unknown; total?: unknown };

		return {
			stage: typeof parsed.stage === "string" ? parsed.stage : "",
			done: typeof parsed.done === "number" ? parsed.done : 0,
			total: typeof parsed.total === "number" ? parsed.total : 0,
		};
	} catch {
		return null;
	}
};

const forget = (db: Db, file: string): void => {
	stmt(db, "DELETE FROM manifest WHERE path = ?").run(file);
	stmt(db, "DELETE FROM facts WHERE path = ?").run(file);
	stmt(db, "DELETE FROM utils_features WHERE path = ?").run(file);
};

// `added` needs a parse, `stale` changed, `removed` is gone from the walk. One
// transaction: a manifest half-updated would make the next run re-parse files it
// just parsed or trust rows whose facts were dropped.
const diffManifest = (db: Db, entries: readonly ManifestEntry[]): { added: string[]; stale: string[]; removed: string[] } => {
	return tx(db, () => {
		const select = stmt(db, "SELECT mtime_ms, size, stale FROM manifest WHERE path = ?");
		const insert = stmt(db, "INSERT INTO manifest (path, mtime_ms, size, stale) VALUES (?, ?, ?, 1)");
		const update = stmt(db, "UPDATE manifest SET mtime_ms = ?, size = ?, stale = 1 WHERE path = ?");
		const added: string[] = [];
		const stale: string[] = [];
		const seen = new Set<string>();
		for (const entry of entries) {
			seen.add(entry.path);
			const mtimeMs = Math.round(entry.mtimeMs);
			const prev = select.get(entry.path) as { mtime_ms?: number; size?: number; stale?: number } | undefined;
			if (!prev) {
				insert.run(entry.path, mtimeMs, entry.size);
				added.push(entry.path);
				continue;
			}
			if (prev.stale === 1 || prev.mtime_ms !== mtimeMs || prev.size !== entry.size) {
				update.run(mtimeMs, entry.size, entry.path);
				stale.push(entry.path);
			}
		}
		const removed: string[] = [];
		for (const row of stmt(db, "SELECT path FROM manifest").all() as { path: string }[]) {
			if (seen.has(row.path)) continue;
			forget(db, row.path);
			removed.push(row.path);
		}

		return { added, stale, removed };
	});
};

const hasStale = (db: Db): boolean => stmt(db, "SELECT 1 AS one FROM manifest WHERE stale = 1 LIMIT 1").get() !== undefined;

const clearStale = (db: Db, files: readonly string[]): void => {
	if (files.length === 0) return;
	const mark = stmt(db, "UPDATE manifest SET stale = 0 WHERE path = ?");
	tx(db, () => {
		for (const file of files) mark.run(file);
	});
};

/** Mark EVERY manifest row stale: the index was written under another record
 *  shape, so no stored fact may be reused. `stale = 1` is exactly what
 *  `diffManifest` reads as "re-parse", so the next build parses every file even
 *  though none of them changed. Blobs stay where they are until they are replaced. */
const markAllStale = (db: Db): number => Number(stmt(db, "UPDATE manifest SET stale = 1").run().changes);

const putFacts = (db: Db, rows: readonly FactRow[]): void => {
	insertMany(
		db,
		"INSERT OR REPLACE INTO facts (path, mtime_ms, size, fingerprint, blob) VALUES (?, ?, ?, ?, ?)",
		rows.map((row) => [row.path, row.mtimeMs, row.size, row.fingerprint, row.blob]),
	);
};

const factsOf = (db: Db, files: readonly string[]): FactRow[] => {
	const out: FactRow[] = [];
	const select = stmt(db, "SELECT path, mtime_ms, size, fingerprint, blob FROM facts WHERE path IN (SELECT value FROM json_each(?))");
	for (let from = 0; from < files.length; from += DEFAULTS.queryBatch) {
		const chunk = files.slice(from, from + DEFAULTS.queryBatch).map((file) => JSON.stringify(file));
		const rows = select.all(`[${chunk.join(",")}]`) as FactDbRow[];
		for (const row of rows) {
			out.push({ path: row.path, mtimeMs: row.mtime_ms, size: row.size, fingerprint: row.fingerprint, blob: row.blob });
		}
	}

	return out;
};

const allFacts = (db: Db): FactRow[] => {
	const rows = stmt(db, "SELECT path, mtime_ms, size, fingerprint, blob FROM facts ORDER BY path").all() as FactDbRow[];

	return rows.map((row) => ({ path: row.path, mtimeMs: row.mtime_ms, size: row.size, fingerprint: row.fingerprint, blob: row.blob }));
};

const dropFacts = (db: Db, files: readonly string[]): void => {
	tx(db, () => {
		for (const file of files) forget(db, file);
	});
};

const putFeatures = (db: Db, file: string, rows: readonly FeatureRow[]): void => {
	tx(db, () => {
		stmt(db, "DELETE FROM utils_features WHERE path = ?").run(file);
		insertMany(
			db,
			"INSERT OR REPLACE INTO utils_features (path, key, entity, count) VALUES (?, ?, ?, ?)",
			rows.map((row) => [file, row.key, row.entity, row.count]),
		);
	});
};

const featuresOf = (db: Db, keys: readonly string[]): string[] => {
	const out: string[] = [];
	const select = stmt(db, "SELECT DISTINCT path FROM utils_features WHERE key IN (SELECT value FROM json_each(?))");
	for (let from = 0; from < keys.length; from += DEFAULTS.queryBatch) {
		const chunk = keys.slice(from, from + DEFAULTS.queryBatch).map((key) => JSON.stringify(key));
		for (const row of select.all(`[${chunk.join(",")}]`) as { path: string }[]) out.push(row.path);
	}

	return [...new Set(out)];
};

const featureRows = (db: Db, keys: readonly string[]): { key: string; entity: string; count: number }[] => {
	const out: { key: string; entity: string; count: number }[] = [];
	const select = stmt(
		db,
		"SELECT key, entity, count FROM utils_features WHERE key IN (SELECT value FROM json_each(?)) ORDER BY key, entity",
	);
	for (let from = 0; from < keys.length; from += DEFAULTS.queryBatch) {
		const chunk = keys.slice(from, from + DEFAULTS.queryBatch).map((key) => JSON.stringify(key));
		for (const row of select.all(`[${chunk.join(",")}]`) as { key: string; entity: string; count: number }[]) out.push(row);
	}

	return out;
};

const allFeatureKeys = (db: Db): string[] =>
	(stmt(db, "SELECT DISTINCT key FROM utils_features ORDER BY key").all() as { key: string }[]).map((row) => row.key);

const pathsOf = (db: Db): string[] => (stmt(db, "SELECT path FROM facts ORDER BY path").all() as { path: string }[]).map((row) => row.path);

const entitiesOf = (db: Db, files: readonly string[]): { path: string; entities: unknown[] }[] =>
	factsOf(db, files).map((row) => ({ path: row.path, entities: JSON.parse(row.blob) as unknown[] }));

const putPairs = (db: Db, rows: readonly PairRecord[]): void => {
	insertMany(
		db,
		"INSERT OR REPLACE INTO utils_pairs (a, b, filter, signals, confidence, tier, reason) VALUES (?, ?, ?, ?, ?, ?, ?)",
		rows.map((row) => [row.a, row.b, row.filter, row.signals, row.confidence, row.tier, row.reason]),
	);
};

const clearPairs = (db: Db): void => {
	stmt(db, "DELETE FROM utils_pairs").run();
};

// The pairs the last build kept, as it stored them: two entity ids (`path#name`),
// the engine's answer and the sentence. The warm run rebuilds the page's data
// from this table instead of re-running the compare.
const allPairs = (db: Db): PairRecord[] => {
	const rows = stmt(db, "SELECT a, b, filter, signals, confidence, tier, reason FROM utils_pairs ORDER BY a, b").all() as {
		a: string;
		b: string;
		filter: string;
		signals: string;
		confidence: number;
		tier: string;
		reason: string;
	}[];

	return rows.map((row) => ({
		a: row.a,
		b: row.b,
		filter: row.filter,
		signals: row.signals,
		confidence: row.confidence,
		tier: row.tier,
		reason: row.reason,
	}));
};

const putFindings = (db: Db, rows: readonly FindingRecord[]): void => {
	insertMany(
		db,
		'INSERT INTO utils_findings (path, line, "column", end_line, end_column, severity, rule, message, kind, pair_a, pair_b) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
		rows.map((row) => [
			row.path,
			row.line,
			row.column,
			row.endLine,
			row.endColumn,
			row.severity,
			row.rule,
			row.message,
			row.kind ?? null,
			row.pairA ?? null,
			row.pairB ?? null,
		]),
	);
};

const findingsFor = (db: Db, file: string): FindingRecord[] => {
	const rows = stmt(
		db,
		'SELECT path, line, "column", end_line, end_column, severity, rule, message, kind, pair_a, pair_b FROM utils_findings WHERE path = ? ORDER BY line, "column", message',
	).all(file) as {
		path: string;
		line: number;
		column: number;
		end_line: number;
		end_column: number;
		severity: number;
		rule: string;
		message: string;
		kind: string | null;
		pair_a: string | null;
		pair_b: string | null;
	}[];

	return rows.map((row) => ({
		path: row.path,
		line: row.line,
		column: row.column,
		endLine: row.end_line,
		endColumn: row.end_column,
		severity: row.severity,
		rule: row.rule,
		message: row.message,
		kind: row.kind,
		pairA: row.pair_a,
		pairB: row.pair_b,
	}));
};

const clearFindings = (db: Db): void => {
	stmt(db, "DELETE FROM utils_findings").run();
};

const putGroups = (db: Db, rows: readonly GroupRecord[]): void => {
	insertMany(
		db,
		"INSERT OR REPLACE INTO utils_groups (id, members, anchor) VALUES (?, ?, ?)",
		rows.map((row) => [row.id, row.members, row.anchor]),
	);
};

const clearGroups = (db: Db): void => {
	stmt(db, "DELETE FROM utils_groups").run();
};

/** The groups of the last build, in the order the build wrote them. */
const allGroups = (db: Db): GroupRecord[] =>
	(stmt(db, "SELECT id, members, anchor FROM utils_groups ORDER BY id").all() as {
		id: string;
		members: string;
		anchor: string;
	}[]).map((row) => ({ id: row.id, members: row.members, anchor: row.anchor }));

export {
	DDL,
	VERSION,
	allFacts,
	allFeatureKeys,
	allGroups,
	allPairs,
	clearFindings,
	clearGroups,
	clearPairs,
	clearStale,
	diffManifest,
	dropFacts,
	entitiesOf,
	factsOf,
	featureRows,
	featuresOf,
	findingsFor,
	getMeta,
	getProgress,
	getState,
	hasStale,
	markAllStale,
	open,
	pathsOf,
	putFacts,
	putFeatures,
	putFindings,
	putGroups,
	putPairs,
	setHeartbeat,
	setMeta,
	setProgress,
	setState,
	type Db,
	type FactRow,
	type FeatureRow,
	type FindingRecord,
	type GroupRecord,
	type ManifestEntry,
	type PairRecord,
};
