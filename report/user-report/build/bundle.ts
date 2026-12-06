"use strict";

// The React overview bundle.
//
// `scripts/build-report-bundle.mjs` compiles `src/` with esbuild at PACKAGE BUILD
// time and writes the minified IIFE into the package's dist report folder. This
// module reads that asset and nothing else: a published package needs neither
// esbuild nor React at runtime, and nothing is compiled or cached here.
//
// The FILE NAME is an option (`bundleFile`, from `config/defaults.ts`); only the
// FOLDERS around it are this package's own layout (`BUNDLE_LAYOUT`). The one
// sentence a missing asset prints names the script that writes it
// (`BUNDLE_BUILD_SCRIPT`) — never a hand-written path.
//
// When the asset is missing, `getBundle` throws that sentence; `report/write.ts`
// prints it on stderr and the page is "not written" — never a silent fallback and
// never a write outside the requested artifact.
//
// Required LAZILY from `./html/shell.js`: loading the ESLint rule must never pull
// in a bundle read.

import * as fs from "node:fs";
import * as path from "node:path";

import { DEFAULTS } from "@md-code/utils-uniqueness/config/defaults";
import { BUNDLE_BUILD_SCRIPT, BUNDLE_LAYOUT } from "@md-code/utils-uniqueness/constants";

// The React source lives at report/user-report/src. When this module runs from the
// compiled dist/ tree, __dirname is dist/report/user-report/build (four levels
// below the package root); from source it is report/user-report/build (three
// levels). Try both so the asset is found in either layout.
const candidateRoots = [path.resolve(__dirname, "..", "..", "..", ".."), path.resolve(__dirname, "..", "..", "..")];
const PKG_ROOT =
	candidateRoots.find((root) => fs.existsSync(path.join(root, BUNDLE_LAYOUT.report, BUNDLE_LAYOUT.userReport, BUNDLE_LAYOUT.source))) ??
	candidateRoots[0];

/**
 * The prebuilt asset: beside this module in the compiled tree, or in the package's
 * dist/ when running from source. Both places are the same folder chain, so the
 * layout words are joined once.
 */
const candidatesOf = (bundleFile: string): readonly string[] => [
	path.join(__dirname, bundleFile),
	path.join(PKG_ROOT, BUNDLE_LAYOUT.dist, BUNDLE_LAYOUT.report, BUNDLE_LAYOUT.userReport, BUNDLE_LAYOUT.build, bundleFile),
];

/** The published bundle: a string read from disk, or null when no build ran. */
const readPrebuiltBundle = (bundleFile: string = DEFAULTS.bundleFile): string | null => {
	for (const file of candidatesOf(bundleFile)) {
		try {
			return fs.readFileSync(file, "utf8");
		} catch {
			// Try the next layout.
		}
	}

	return null;
};

let memoryCache: string | null = null;
let memoryFile: string | null = null;

/**
 * The bundle, read once per process per file name. A missing asset is a sentence
 * the report can print — the page is the only thing that needs it.
 */
const getBundle = (bundleFile: string = DEFAULTS.bundleFile): string => {
	if (memoryCache === null || memoryFile !== bundleFile) {
		const prebuilt = readPrebuiltBundle(bundleFile);
		if (prebuilt === null) {
			throw new Error(`the overview bundle is missing (expected ${candidatesOf(bundleFile).join(" or ")}); run ${BUNDLE_BUILD_SCRIPT}`);
		}
		memoryCache = prebuilt;
		memoryFile = bundleFile;
	}

	return memoryCache;
};

export { getBundle, readPrebuiltBundle };
