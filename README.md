# @md-code/utils-uniqueness

An ESLint rule that reports utility functions which duplicate a canonical util you already
have in your shared utils folder. The package is an ordinary ESLint plugin: one dependency
(`@md-code/utils`) and one optional peer (`@md-code/sections`, only for the HTML page).

```mermaid
flowchart LR
    A["Canonical<br/>utils"] --> M
    B["App code<br/>functions · blocks"] --> M
    M["Match<br/>signature · structure · AST · control flow"] --> F["Filter<br/>usages · known pairs"]
    F --> R["Finding"]
```

A candidate is compared against every canonical util on four categories, only after the
function has been fully normalized and inlined:

| Category         | What is compared                                                         |
| ---------------- | ------------------------------------------------------------------------ |
| **Signature**    | Parameter and return types, the returned value, the declared name         |
| **Structure**    | Which constructs the inlined body holds and how many                      |
| **AST**          | Call targets, literals, operators, object keys, JSX names, template text |
| **Control flow** | The ordered steps of the body and the declaration keywords                |

Each category produces a score in `0..1`; the weighted scores are summed with the
confidence of the evidence into one score, and a pair is a finding when that score reaches
`decision.threshold`. The severity of every message is the severity the consumer
configures for the rule — the rule has no severity of its own.

## Install

```sh
pnpm add -D @md-code/utils-uniqueness
```

| Package             | Where it comes from | Why                                                                           |
| ------------------- | ------------------- | ------------------------------------------------------------------------------ |
| `@md-code/utils`    | `dependencies`      | the shared file walk, sqlite helpers, the scoring engine and the worker channel |
| `eslint` `>=8.40.0` | `peerDependencies`  | the rule is an ESLint rule; bring your own ESLint                               |
| `@md-code/sections` | **optional** peer   | only the HTML page (`overviewPath`) needs it                                    |

Node `>=22.13.0`: the package stores its index in SQLite through `node:sqlite`.

## Use

```js
// eslint.config.cjs
const { plugin } = require("@md-code/utils-uniqueness");

module.exports = [
	{
		files: ["**/*.ts", "**/*.tsx"],
		plugins: { "md-code-utils": plugin },
		rules: {
			"md-code-utils/utils-uniqueness": [
				"error",
				{
					utilsFolder: ["src/utils/"],
					tsconfig: "tsconfig.json",
					overviewPath: "reports/utils-overview.html",
				},
			],
		},
	},
];
```

The rule id is `md-code-utils/utils-uniqueness`. `plugin` is the whole ESLint plugin;
`rule` is the same object without the plugin wrapper, and `@md-code/utils-uniqueness/rule`
exports it on its own. The lint root is the directory ESLint runs in.

There is no other interface: no CLI, no flags, no config file of its own. `eslint .` is
the command, and the rule's output is the standard ESLint output — nothing else is written
to `stdout` or `stderr`.

### Files outside the lint root

A folder may leave the project (`utilsFolder: ["../../packages/utils"]`). Its files are
indexed and compared like any other, and every path — in the index, in the page and in a
message — is spelled relative to the lint root
(`../../packages/utils/chain/adapter.ts`); no absolute machine path is ever printed. A
canonical folder that names no file is a configuration error, not a clean run: the build
fails and every file gets `indexFailed` naming the folder.

## Options

All keys are optional; the object below is the rule's options object. `SCHEMA` is built
from `DEFAULTS` in `config/defaults.ts`, so the table is the schema: an unknown key is a
configuration error. A nested object deep-merges over the defaults — one rule weight is
enough to override, the rest of the category survives. Which files are read is not among
these keys: the index is exactly what ESLint lints for this rule (`files` / `ignores` in
the config) plus the configured `utilsFolder`, so the scope of the lint is the scope of
the tool.

| Key                 | Default                                                                       | What it does                                                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `categories`        | `signature 0.2, structure 0.3, ast 0.3, controlFlow 0.2`, each with its rules | The four categories of the verdict: the weight of each, and what one agreement of each rule is worth (`scoreWeight`, `evidenceWeight`).             |
| `confidence`        | `{ alpha: 1, beta: 1, m: 5, penaltyExponent: 1, decay: 0.5 }`                  | How agreement turns into confidence: small evidence is trusted less than a large one.                                                               |
| `decision`          | `{ threshold: 0.41 }`                                                         | The one cut: a pair is a finding when its score reaches it.                                                                                        |
| `utilsFolder`       | `[]`                                                                          | Folders holding the canonical utils, relative to the lint root; a folder may leave it (`../../packages/utils`). Empty means every file is a candidate and a canon. |
| `knownDuplicates`   | `[]`                                                                          | Pairs that must never be reported. The schema accepts a list of strings; see the note below.                                                       |
| `groupMinMembers`   | `3`                                                                           | How many owners of one duplicate make a group of duplicates. Two is the floor: two functions are an ordinary pair.                                  |
| `tsconfig`          | `null`                                                                        | `tsconfig.json` used to resolve paths and aliases while parsing; `null` is ts-morph's default.                                                    |
| `overviewPath`      | `false`                                                                       | **Off by default — no page is written.** Name a path to turn the HTML page on (needs the optional `@md-code/sections` peer).                        |
| `indexPath`         | `node_modules/.cache/md-code/utils-uniqueness`                                | The folder the index is stored in, relative to the lint root.                                                                                      |
| `indexFile`         | `utils.sqlite`                                                                 | The index's file name inside `indexPath`.                                                                                                           |
| `bundleFile`        | `bundle.prebuilt.js`                                                           | The file name of the prebuilt page bundle inside the package's own build folder.                                                                   |
| `progress`          | `true`                                                                         | Accepted; the rule writes nothing to the streams, so it changes no output.                                                                          |
| `memory`            | `{ budgetMb: 512, chunkFiles: 50 }`                                            | Parsing budget: how many MB may be in flight and how many files one transaction holds.                                                              |
| `memoryWatchSteps`  | `[0.7, 0.8, 0.9]`                                                             | The heap fractions the shared watchdog measures a run against.                                                                                     |
| `queryBatch`        | `400`                                                                         | How many paths or keys one SQL `IN (...)` batch carries while reading the index.                                                                    |
| `builderLivenessMs` | `1800000`                                                                     | How old a builder's heartbeat may get before a waiter treats the build as dead and starts its own.                                                 |

An unknown category or rule id inside `categories` is a configuration error too, never a
silently ignored weight.

> **`knownDuplicates` — known gap.** The matcher (`config/paths.ts`) reads
> `[globA, globB]` pairs, but the schema declares the list as a list of strings, so a
> pair cannot be written through the ESLint config. Leave the list empty until the two
> agree.

### The verdict, in the option's own terms

```js
{
	categories: { signature: { weight: 0.3 } },
	decision: { threshold: 0.5 },
}
```

`categories.signature.weight` alone changes one weight; the other three categories and
every rule of `signature` keep their default.

## Messages

Every message of the rule is one of five message ids. The three finding ids carry the same
sentence in the terminal and on the page; the two index ids are what a file gets while the
index cannot answer.

| Message id          | Text                                                                                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `duplicate`         | `` `findCliPackageRoot` repeats `workspaceRootOf` — score 0.56 (signature 0.14, structure 0.79, ast 0.52, controlFlow 0.72) ``                       |
| `duplicatedPart`    | `` `name` repeats a block of `canonName` — score 0.43 (…) `` — a block inside a function repeats a canonical body                                     |
| `groupOfDuplicates` | `Group of duplicates:` followed by one block per pair of files — the format is below                                                               |
| `indexBuilding`     | `index is being built — 12 of 480` (or `index is being built` while the scope is still unknown)                                                     |
| `indexFailed`       | `index build failed — <reason>; this file is not checked until it is built`                                                                         |

A pair is reported once, on the first line of the application function. When both sides
only use a declaration they share — a component, a helper import — it was removed from
both before the comparison, and the sentence says so:
`… — compared without shared usage: OutputManager, PromptManager`.

A score is printed as a plain number with two decimals and the four category scores that
produced it — never a percentage.

### A group is one message

Three or more owners of one duplicate (`groupMinMembers`) are one finding: one multi-line
message, filed once. A pair folded into a group prints nothing of its own.

```text
  160:1  error  Group of duplicates:
  apps/cli/src/commands/cli/list.ts ↔ ../../packages/utils/chain/adapter.ts
    Signature — finish list.ts:160 ↔ adapter.ts:31
  apps/cli/src/commands/cli/run.ts ↔ ../../packages/utils/chain/adapter.ts
    Signature — finish run.ts:66 ↔ adapter.ts:31  md-code-utils/utils-uniqueness
```

One block per pair of files (`fileA ↔ fileB`); under it, one line per category, made of
the correspondences the page draws as lines between the two sides:
`name file:line ↔ file:line`. The first file of a block is the anchor — the member the
others duplicate — the same one the page keeps on the left.

The message is filed at the anchor when ESLint visits it, else at the first member it does
visit. A group with no member among the files ESLint hands this rule has nowhere to print,
so it is neither stored nor drawn.

## The index

There is no command to run. The first lint of the workspace starts a build in a worker
thread and stores the result; later runs only parse the files whose `mtime` or size changed.
The comparison happens in the build, so an editor and a batch run read the same rows.

| What          | Where                                                                         |
| ------------- | ----------------------------------------------------------------------------- |
| index (SQLite)| `indexPath` / `indexFile` — `node_modules/.cache/md-code/utils-uniqueness/utils.sqlite` |
| page (opt-in) | `overviewPath`                                                                |

The index is a cache: deleting it costs one build and changes no verdict. It is rebuilt
when the tool's own version, its code, the scoring engine's version, the options the
verdict reads, the scope or a source file changes.

- **In the ESLint CLI** the rule waits for the build and reports what it stored.
- **In an editor** the rule never waits: the first files get `indexBuilding`, the build
  runs in the background, and the file on screen is judged live — its buffer text against
  the stored canon — so an unsaved edit shows or clears a finding before the file is saved.

A build that fails (`indexFailed`) names its reason; the file is not checked until the
next successful build.

## The page is opt-in

`overviewPath` is `false` by default: a run prints the CLI report only. Name a path
(`overviewPath: "reports/utils-overview.html"`) and the same run also writes a
self-contained HTML page; nothing else is written — no catalog, no folder of files. It is
rewritten on every run, warm or not.

- **Summary, By folder, Findings** — what the run concluded, where, and one row per
  finding: a pair is one row, a group is one row with the badge `Group of duplicates`.
- **A row opens two sides, never more** — the application function on the left and one
  canonical util on the right, with the code of both and a line between every compared
  member. Category tabs (`Signature`, `Structure`, `AST`, `Control flow`) switch which
  lines are drawn.
- **A group has tabs** — under `other:` one tab per other member (`A = B`, `A = C`,
  `A = D`). A tab changes the right side only; the left side, the badge and the selected
  row stay. A group always has two or more tabs; two functions are an ordinary pair and
  have none.
- **CLI Output** — under the code, the message ESLint printed for this finding, byte for
  byte; a group's message stays multi-line.

The page is built from what the run decided: the count of rows is the count of the rule's
messages, and the file, line and score of a row are those of its message.

## Layout

| Path                       | What it holds                                                                    |
| -------------------------- | -------------------------------------------------------------------------------- |
| `index.ts`                 | the plugin barrel: `plugin`, `rule`, `rules`                                     |
| `rules/index.ts`           | what this rule hands to the shared shell: the finding ids, how the options resolve, what the index answers for a file (`createSharedRule` builds the ESLint rule) |
| `config/defaults.ts`       | `DEFAULTS` and `SCHEMA` built from them; the evidence rubric                     |
| `config/paths.ts`          | the canonical folders, the layers, the `knownDuplicates` matcher                  |
| `constants.ts`             | the vocabulary: rule id, categories, rules, kinds, states                         |
| `index/options.ts`         | `resolveOptions`: the options resolved once per process                          |
| `index/workflow.ts`        | `ensure`, `findingsFor`, `findingsLive`, the one pair loop                       |
| `index/worker.ts`          | the build phases, run inside the worker thread                                   |
| `index/store.ts`           | the SQLite schema and every SQL statement                                        |
| `decision-maker.ts`        | the pairing and the one sentence of a pair                                       |
| `findings.ts`              | a decided pair → one reportable message                                          |
| `report/group-message.ts`  | the message of a group, built from the same connections the page draws           |
| `report/write.ts`          | the page, written by the worker                                                  |
| `scope/`                   | which files ESLint lints for this rule                                           |
| `normalize/`, `matcher/`, `filter/` | the comparison engine                                                    |

## Scripts

| Script        | Runs                                                     |
| ------------- | -------------------------------------------------------- |
| `build`       | `clean` → `tsc -p tsconfig.json` → `prebuild:report`      |
| `typecheck`   | `tsc -p tsconfig.json --noEmit`                           |
| `test`        | `vitest run`                                              |
| `lint`        | `eslint .`                                                |
| `format`      | Prettier over the package's `ts/tsx/js/jsx/css/json`       |
| `clean`       | Removes `dist/`                                           |

## License

Apache License 2.0 — see [LICENSE](./LICENSE).
