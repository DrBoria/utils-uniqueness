# @md-code/utils-uniqueness

An ESLint rule that reports utility functions which duplicate a canonical util you already
have in your shared utils folder. The package is an ordinary npm module: one dependency
(`@md-code/utils`) and one optional peer (`@md-code/sections`, only for the HTML overview).

```mermaid
flowchart LR
    A["Canonical<br/>utils"] --> M
    B["App code<br/>functions · blocks"] --> M
    M["Match<br/>signature · structure · AST · control flow"] --> F["Filter<br/>usages · no-structure"]
    F --> R["Finding"]
```

A candidate is compared against every canonical util on four groups of criteria, only after
the function has been fully normalized and inlined:

| Group            | What is compared                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| **Signature**    | Canonical signature, a shape-hash of the parameter types, and the role of each parameter           |
| **Structure**    | The inlined/unrolled body plus a side-effect fingerprint                                           |
| **AST**          | Subtree multiset hashing + Jaccard similarity, and a structural sequence compared with Levenshtein |
| **Control flow** | The control-flow graph and a def-use summary                                                       |

Each group produces a score in `0..1`; the four are combined into a single confidence with
configurable weights, then cut into two tiers: `error` and `warn`. A _tier_ decides the
wording of the finding; the ESLint severity is whatever the consumer configures for the
rule.

## Install

```sh
pnpm add -D @md-code/utils-uniqueness
```

| Package             | Where it comes from | Why                                                              |
| ------------------- | ------------------- | ---------------------------------------------------------------- |
| `@md-code/utils`    | `dependencies`      | the shared file walk, sqlite helpers and the worker channel       |
| `eslint` `>=8.40.0` | `peerDependencies`  | the rule is an ESLint rule; bring your own ESLint                |
| `@md-code/sections` | **optional** peer   | only the overview page (`overviewPath`) needs it                 |

Node `>=22.13.0`: the package stores its index in SQLite through `node:sqlite`.

## Use

```js
// eslint.config.cjs
const { plugin } = require("@md-code/utils-uniqueness");

module.exports = [
	{
		files: ["src/**/*.ts"],
		plugins: { "md-code-utils": plugin },
		rules: {
			"md-code-utils/utils-uniqueness": [
				"error",
				{
					utilsFolder: ["src/utils/"],
					tsconfig: "tsconfig.json",
				},
			],
		},
	},
];
```

The rule id is `md-code-utils/utils-uniqueness`. `plugin` is the whole ESLint plugin;
`rule` is the same object without the plugin wrapper, and `@md-code/utils-uniqueness/rule`
exports it on its own. The workspace root is the directory ESLint runs in.

## Options

All keys are optional; the object below is the rule's options object. Defaults are the ones in
`@md-code/utils-uniqueness/config/defaults`. Which files are read is not among these
keys: the index is exactly what ESLint lints for this rule (`files` / `ignores` in the
config), so the scope of the lint is the scope of the tool.

| Key               | Default                                                                   | What it does                                                                                                             |
| ----------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `utilsFolder`     | `[]`                                                                       | Folders holding the canonical utils, relative to the project root. Empty means "every file is a candidate and a canon".   |
| `weights`         | `{ signature: 0.2, structure: 0.3, ast: 0.35, controlFlow: 0.25 }`        | Weight of each of the four comparison groups in the combined confidence.                                                   |
| `thresholds`      | `{ error: 0.75, warn: 0.65 }`                                              | Confidence floor of each tier.                                                                            |
| `limits`          | the gates and evidence table                                              | The engine's numeric gates (smallest body that may be a duplicate, AST veto floors, rarity decay …).                       |
| `knownDuplicates` | `[]`                                                                       | `[globA, globB]` pairs that are allowed to look alike. Symmetric, per pair, not transitive.                               |
| `tsconfig`        | `null`                                                                     | `tsconfig.json` used to resolve paths and aliases while parsing.                                                          |
| `overviewPath`    | `false`                                                                  | **Off by default — no page is written.** Name a path to turn the HTML overview on (needs the optional `@md-code/sections` peer). |
| `memory`          | `{ budgetMb: 512, chunkFiles: 50 }`                                        | Parsing budget: how many MB may be in flight and how many files one transaction holds.                                    |
| `memoryWatchSteps` | `[0.7, 0.8, 0.9]` | The heap fractions a run reports as it grows; the shared watchdog answers which steps a measurement crossed. |
| `builderLivenessMs` | `1800000` | How old a builder's heartbeat may get before a waiter treats the build as dead and starts its own. |
| `queryBatch`      | `400`                                                                      | How many paths or keys one SQL `IN (...)` batch carries while reading the index.                                           |
| `progress`        | `true`                                                                     | Print one line per build phase to stderr.                                                                                 |
| `parts`           | `false`                                                                    | Also report blocks inside a big function that could be a canonical util ("this block could be `x`").                       |
| `minCluster`      | `3`                                                                        | How many separate findings must repeat one canonical util before they become one "missing util" cluster.                  |
| `proposeUtils`    | `false`                                                                    | Also cluster app code that copies itself with no canonical anchor ("these two functions should move to utils").            |

Thresholds accept a single number as shorthand: `{ error: 0.8 }`, `{ warn: 0.5 }`.

## Messages

The rule reports one diagnostic per finding, at the first line of the duplicated function:

| Message id      | Text                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `duplicateUtil` | `` `name` repeats the canonical `canonName` — 0.91 (91%) confidence that this is the same logic. ``                 |
| `similarUtil`   | `` `name` looks like the canonical `canonName`, but not closely enough to call it a copy — 0.68 (68%). ``           |
| `indexBuilding` | `index is being built — 12 of 480` (or `index is being built` while the scope is still unknown)                     |
| `indexTimeout`  | `index build timed out — this file is not checked until it is built`                                               |
| `indexFailed`   | `index build failed — <reason>; this file is not checked until it is built`                                        |

Until the index is ready the rule reports `indexBuilding`, `indexTimeout` or `indexFailed` once per file
instead of pretending the file is clean.

## The index

There is no command to run. The first lint of the workspace starts a build in a worker
thread and stores the result; later runs only parse the files whose `mtime` or size changed.
The comparison happens in the build, so an editor and a batch run read the same rows.

| What                | Where                                                    |
| ------------------- | -------------------------------------------------------- |
| database            | `node_modules/.cache/md-code/utils-uniqueness/utils.sqlite` |
| catalog (JSON)      | `reports/utils-catalog.json`                              |
| one file per pair   | `reports/pairs/`                                          |
| overview page (opt) | `overviewPath` (`reports/utils-overview.html` by default) |

A batch run (`eslint .`) waits for the build, because there is nothing else to do with the
half-built index; an editor gets `indexBuilding` on the first keystroke and the real answer
as soon as the worker is done. Findings for the file on screen are computed from the buffer
text against the stored canon, so an unsaved edit is judged by what is on screen.

The build writes: the scope (which files exist and their `mtime`), the normalized facts of
every stale file, the features the matcher reads, the pairs and finally the findings — each
chunk of files in its own transaction, with a heartbeat and a progress row in `meta`.

## Layout

| Path                     | What it holds                                                          |
| ------------------------ | ---------------------------------------------------------------------- |
| `index.ts`               | the plugin barrel                                                      |
| `rule.ts`                | the ESLint rule: `schema`, `defaultOptions`, `messages`, `create`      |
| `findings.ts`            | a matched pair → one reportable line (message id, location, severity)  |
| `config/defaults.ts`     | `DEFAULTS` and the JSON schema, built from it                          |
| `config/paths.ts`        | path matchers, folder normalisation, layer rules                        |
| `constants.ts`           | the dictionaries: rule id, file names, index states, codes, phases      |
| `corpus.ts`              | the scope walk, the parse of a file, the stored corpus readers          |
| `decision-maker.ts`      | the confidence, the tier and the reasons, per pair                      |
| `index/store.ts`         | the SQLite schema and every SQL statement                              |
| `index/workflow.ts`      | `resolveOptions`, `ensure`, `comparePairs`, the readers                |
| `index/worker.ts`        | the build phases, run inside the worker thread                         |
| `matcher/compare.ts`     | pairing, dedup, fan-out cap                                            |
| `matcher/parts.ts`       | blocks inside a function that could be a canon                         |
| `report/write.ts`        | catalog, per-pair JSON and the optional page, written by the worker    |
| `report/notices.ts`      | every sentence the rule prints about the index                         |
| `normalize/`, `matcher/`, `filter/`                      | the comparison engine                    |

## The page is opt-in

`overviewPath` is `false` by default: a run writes the CLI report only. Name a path
(`overviewPath: "reports/utils-overview.html"`) to also write the HTML page.

The catalog the run writes now carries the parsed utils (`appUtils` / `canonUtils`)
beside the pairs. Those are the trees the page rebuilds its panels from: without them
the AST and control-flow tabs have no middle column to draw and every `analysis`
group comes back `null`.
