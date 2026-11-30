"use strict";

// Where the per-file parser facts live between runs: on the shared repo index,
// one section per file, instead of being recomputed by every run.
//
// WHAT IS STORED: the parser descriptor minus `rawText` (the function's own
// source text, read only by the producer and by `slimRecord`, which drops it).
// Everything else a candidate carries — signature, tree, controlFlow, ast, names,
// sideEffects, calls, nodes, structure, partial — is a pure function of that
// descriptor and is rebuilt by `buildCandidate` on load, exactly the way the rule
// path rebuilds candidates from a catalog record. So a warm run builds the same
// candidates a cold run builds, key for key.
//
// WHAT MAKES A RECORD STALE: the stat stored in the section no longer matching
// the file (the value is stamped with the stat taken before it was read, so a
// record whose header another tool refreshed is still stale), the section schema
// version, and this tool's fingerprint — package version, the config that changes
// facts (the tsconfig option and the repo's tsconfig files, which decide how types
// resolve), and a hash of this package's own code. Thresholds, weights, parts,
// folders and the catalog path are NOT in it: they change verdicts, never the
// facts.
//
// ANY PROBLEM FALLS BACK TO PARSING: no index, a foreign header root, an
// unreadable file, a lock somebody else holds. Nothing here throws.

import * as path from "node:path";

import * as pkg from "@md-code/utils-uniqueness/package.json";
import {
	compactionReason,
	hashJson,
	hashSnapshot,
	hashTsConfigs,
	openIndexSection,
	planSection,
	pruneSection,
	toolFingerprint,
	writeSection,
} from "@md-code/utils/node/index-cache";
import type { FileStamp, Json, SectionEntry } from "@md-code/utils/node/index-cache";

import { parseFunctions, refreshFromDisk } from "./playgrounds/typescript";
import { render } from "./report/errorTypes/codes";
import { CODE } from "./constants";

const SECTION_NAME = "utils";
// Bump when the stored facts change meaning (a new descriptor field, a renamed
// key): every record then reads as stale and is rebuilt on the next run.
const SECTION_VERSION = 1;

type Facts = Json;

// The compiled package is flat under `dist/` (rootDir "."), so `__dirname` is the
// directory holding the parser, the matcher and this module: hashing it is a hash
// of the code the facts come from. A source run (vitest) hashes the .ts files
// instead and gets a DIFFERENT fingerprint on purpose — facts built by one are not
// claimed to be valid for the other, and neither mode silently reads the other's.
let codeHash: string | null = null;

const codeSnapshot = (): string => {
	if (codeHash === null) codeHash = hashSnapshot([__dirname], [".js", ".ts"]);

	return codeHash;
};

// Fingerprint per root + tsconfig: the CLI and the rule path share one process, and
// they must agree, or every run would invalidate the other's facts.
const fingerprints = new Map<string, string>();

const fingerprintFor = (config): string => {
	const tsconfig = config.tsconfig ? String(config.tsconfig) : null;
	const key = `${config.root}\u0000${tsconfig ?? "-"}`;
	const known = fingerprints.get(key);
	if (known !== undefined) return known;

	const configHash = hashJson({ tsconfig, tsconfigs: hashTsConfigs(config.root) });
	const value = toolFingerprint({ version: pkg.version, configHash, codeHash: codeSnapshot() });
	fingerprints.set(key, value);

	return value;
};

// One rendered warning per index file per process, PER KIND: a lock held elsewhere must
// not print once per parsed file, and neither must a compaction that keeps being
// deferred. The two are different sentences about different things — the records landed
// or they did not — so one must never silence the other.
type WarningKind = "write" | "compaction";
const warned = new Set<string>();

// True the first time this process reports `kind` about `file`.
const first = (kind: WarningKind, file: string): boolean => {
	const key = `${kind}\u0000${file}`;
	if (warned.has(key)) return false;
	warned.add(key);

	return true;
};

const absOf = (config, entry): string =>
	path.isAbsolute(entry.file) ? entry.file : path.resolve(config.root, entry.file);

// The descriptor without the one field that is only ever dropped.
const strip = (descriptor: Facts): Facts => {
	if (typeof descriptor !== "object" || descriptor === null || Array.isArray(descriptor)) return descriptor;
	const copy: { [key: string]: Facts } = {};
	for (const [key, value] of Object.entries(descriptor)) {
		if (key === "rawText") continue;
		copy[key] = value;
	}

	return copy;
};

export type FactsBatch = {
	// Repo-relative file (the caller's own `rel`) → its facts, an array of
	// descriptors; a file without functions maps to an empty array.
	descriptors: Map<string, Facts>;
	// Repo-relative file → the parser's message, reported like a cold failure.
	failures: Map<string, string>;
	// One already-rendered line when the index could not be written, else null.
	warning: string | null;
	written: number;
	// Bytes of section values written by this call — what a run costs the index.
	bytes: number;
	// Padding the index file carried before and after this write, and whether the
	// flush that landed it compacted the file (file-index, AUTO COMPACTION).
	// Diagnostics only: nothing in the run depends on them.
	blankBytesBefore: number;
	blankBytesAfter: number;
	compacted: boolean;
};

// `null` means "no index for this run": the caller parses everything, as before.
const factsFor = (files, config): FactsBatch | null => {
	const opened = openIndexSection({ root: config.root, option: config.index });
	if (opened === null) return null;

	const tool = fingerprintFor(config);
	const plan = planSection<Facts>({
		index: opened.handle,
		name: SECTION_NAME,
		v: SECTION_VERSION,
		tool,
		files: files.map((entry) => absOf(config, entry)),
	});

	const descriptors = new Map<string, Facts>();
	const failures = new Map<string, string>();
	const entries: SectionEntry[] = [];
	for (const entry of files) {
		const abs = absOf(config, entry);
		const cached = plan.cached.get(abs);
		if (cached !== undefined) {
			descriptors.set(entry.rel, cached);
			continue;
		}
		let parsed;
		try {
			// The index says this file changed since the cached facts were written:
			// re-read it, or ts-morph hands back the SourceFile from the first parse.
			refreshFromDisk(abs);
			parsed = parseFunctions(abs).map(strip);
		} catch (err) {
			// Not written back: the next run retries the file instead of caching a
			// partial answer, and the caller reports it the way it always has.
			failures.set(entry.rel, err && err.message ? err.message : String(err));
			continue;
		}
		descriptors.set(entry.rel, parsed);
		// Stamped with the stat the plan took BEFORE this file was read: the facts
		// describe those bytes, not whatever the file holds when the write lands (and a
		// file that is gone has no stamp at all, which keeps its record stale).
		entries.push({ path: abs, facts: parsed, stamp: plan.stamps.get(abs) });
	}

	const write = writeSection<Facts>({
		index: opened.handle,
		file: opened.file,
		name: SECTION_NAME,
		v: SECTION_VERSION,
		tool,
		entries,
		// A file that vanished leaves a tombstone this tool's facts describe nothing
		// about any more, so the SECTION OWNER drops them here. It is the owner's call
		// and nobody else's: follow-architecture keeps the `deps` of a vanished file,
		// which still describe something.
		drop: opened.handle.tombstones(),
	});

	let warning: string | null = null;
	if (write.warning !== null) {
		if (first("write", opened.file)) {
			warning = render(CODE.IndexWriteFailed, { path: opened.file, reason: write.warning });
		}
	} else if (write.compactionWarning !== null && first("compaction", opened.file)) {
		// The records landed, so this is not a failed write: only the padding they left
		// behind was not reclaimed. A flush that threw has no compaction result at all,
		// which is why the two can never both be set.
		warning = render(CODE.IndexCompactionDeferred, { path: opened.file, reason: write.compactionWarning });
	}

	return {
		descriptors,
		failures,
		warning,
		written: write.written,
		bytes: write.bytes,
		blankBytesBefore: write.blankBytesBefore,
		blankBytesAfter: write.blankBytesAfter,
		compacted: write.compacted,
	};
};

// A full run walks the whole tree, so it can answer what a single linted file
// cannot: which records THIS tool wrote in an earlier run describe files that are
// gone. A moved or renamed file leaves its old record behind, and only the tool that
// owns the section may drop it. Called at the end of a full run — never from the
// ESLint rule path, where one file is not a file list and several linters running at
// once must not open the index to tidy up.
const pruneFacts = (
	config,
	files: { file: string }[],
): { marked: number; dropped: number; warning: string | null } | null => {
	const opened = openIndexSection({ root: config.root, option: config.index });
	if (opened === null) return null;
	const pruned = pruneSection({ index: opened.handle, name: SECTION_NAME, keep: files.map((entry) => entry.file) });
	let warning: string | null = null;
	if (pruned.marked > 0 || pruned.dropped > 0) {
		try {
			// The result used to be dropped on the floor, so a prune whose flush left the padding
			// in place said nothing: the one flush in this module that kept quiet about it.
			const flushed = opened.handle.flush();
			if (flushed.compactionWarning !== null && first("compaction", opened.file)) {
				warning = render(CODE.IndexCompactionDeferred, {
					path: opened.file,
					reason: compactionReason(opened.file, flushed),
				});
			}
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			warning = first("write", opened.file) ? render(CODE.IndexWriteFailed, { path: opened.file, reason }) : null;
		}
	}

	return { marked: pruned.marked, dropped: pruned.dropped, warning };
};

// ONE FILE AT A TIME. `factsFor` above answers for a whole list at once, so a warm run
// of a 10 000-file workspace decodes 10 000 records into a Map and keeps every freshly
// parsed descriptor in it until the last file — the shape that took a 1.2 GB heap on the
// corpus run. This is the same section asked per file: the caller parses a file, hands
// its facts over, and both the descriptor and the cached copy die with the iteration;
// the writes land in batches, so a batch is the most this ever holds. Semantics are
// `factsFor`'s: same staleness test, same stamps, same tombstones, same warnings.
const FLUSH_FILES = 250;

type FactsStream = {
	// The facts stored for this file and still good (`facts: null` means parse it), and
	// the stamp they must be written with — the plan's stat, taken before the read.
	lookup: (abs: string) => { facts: Facts | null; stamp: FileStamp | undefined };
	put: (abs: string, facts: Facts, stamp: FileStamp | undefined) => void;
	pending: () => number;
	flush: () => { written: number; bytes: number; warning: string | null };
	// The last flush, with the tombstone prune `factsFor` also does.
	finish: () => { written: number; bytes: number; warning: string | null };
};

// `null` means "no index for this run": the caller parses everything, as before.
const factsStream = (config): FactsStream | null => {
	const opened = openIndexSection({ root: config.root, option: config.index });
	if (opened === null) return null;

	const tool = fingerprintFor(config);
	let entries: SectionEntry[] = [];
	const totals = { written: 0, bytes: 0 };

	const write = (drop: readonly string[]) => {
		const result = writeSection<Facts>({
			index: opened.handle,
			file: opened.file,
			name: SECTION_NAME,
			v: SECTION_VERSION,
			tool,
			entries,
			drop,
		});
		entries = [];
		totals.written += result.written;
		totals.bytes += result.bytes;
		let warning: string | null = null;
		if (result.warning !== null) {
			if (first("write", opened.file)) {
				warning = render(CODE.IndexWriteFailed, { path: opened.file, reason: result.warning });
			}
		} else if (result.compactionWarning !== null && first("compaction", opened.file)) {
			warning = render(CODE.IndexCompactionDeferred, { path: opened.file, reason: result.compactionWarning });
		}

		return warning;
	};

	return {
		lookup: (abs) => {
			const plan = planSection<Facts>({
				index: opened.handle,
				name: SECTION_NAME,
				v: SECTION_VERSION,
				tool,
				files: [abs],
			});

			return { facts: (plan.cached.get(abs) as Facts | undefined) ?? null, stamp: plan.stamps.get(abs) };
		},
		put: (abs, facts, stamp) => {
			entries.push({ path: abs, facts, stamp });
		},
		pending: () => entries.length,
		flush: () => {
			const warning = entries.length === 0 ? null : write([]);

			return { written: totals.written, bytes: totals.bytes, warning };
		},
		finish: () => {
			const warning = write(opened.handle.tombstones());

			return { written: totals.written, bytes: totals.bytes, warning };
		},
	};
};

export { factsFor, factsStream, FLUSH_FILES, fingerprintFor, pruneFacts, SECTION_NAME, SECTION_VERSION, strip as stripFacts };
