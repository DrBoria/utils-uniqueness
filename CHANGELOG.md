# Changelog

All notable changes to `@md-code/utils-uniqueness` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0] - 2026-12-23

### Fixed

- Report links are oriented to the pair's own record order (`readPairMatch`/`swapObservations`)
  so the right side never paints with left coordinates when a cached match was stored reversed;
  links are sorted by (left line, right line) so ribbons stay parallel.
- Report `groupId` only emits a key that exists in `data.groups` (no dead group links).
- Report link building is oriented the same way as EU/CU for consistent right-side anchors.

### Changed

- Decision-maker grouping of duplicate verdicts builds class groups in one pass instead of
  filtering the verdict list per class; structure alignment uses typed-array flags and
  single-pass leftover collection.

## [0.3.10] - 2026-12-22

### Fixed

- Re-released against `@md-code/eslint-plugin` `^0.0.4` so fresh installs receive the
  corrected published manifest (`@md-code/utils` `^0.0.5`, no workspace protocol).

## [0.3.9] - 2026-12-22

### Fixed

- Restored canonical `utilsFolder` option: pairs are oriented app → canon, inner/outer layers are respected, and folders outside the lint root are scanned.
- Restored `tsconfig` option and made `reportHtmlPath` explicitly opt-in (accepts `false`).
- README rewritten for `uuPlugin` + `createEslintPlugin`/`createSagaRule` wiring and current options.
- Shared shell fixes included: ESLint `ConfigArray` scope, default settings and opt-in HTML report (`@md-code/eslint-plugin` `^0.0.3`).

## [0.3.8] - 2026-12-22

### Changed

- Analyzer architecture and report updates.
- `@md-code/components` `^0.0.5`, `@md-code/sections` `^0.0.6`, `@md-code/utils` `^0.0.5`, new `@md-code/eslint-plugin` `^0.0.2` dependency.

## [0.3.7] - 2026-12-06

### Changed

- Peer range `eslint` `>=8.40.0` → `>=9.30.0`: ESLint reads the canon folders for this rule, so a consumer config that uses flat-config `basePath` needs `@eslint/config-array` 0.21, i.e. ESLint 9.30 — older versions reject the key with `Unexpected key "basePath" found`.

## [0.3.6] - 2026-12-06

### Fixed

- Republished after `0.3.5` got stuck in the npm staged-publish queue (`E409 Cannot publish over previously staged version "0.3.5"`); no code change versus 0.3.5.

## [0.3.5] - 2026-12-06

### Fixed

- `@md-code/sections` is a real dependency, not an optional peer. The report data layer (`report/user-report/data/{collect,lanes/*}.js`) requires `@md-code/sections/code-diff/model` at runtime whenever `overviewPath` is set, but the package declared it as an optional peer: pnpm did not install it and ESLint died with `MODULE_NOT_FOUND` on a clean consumer install.

## [0.3.4] - 2026-12-06

### Changed

- The build left `index/workflow.ts`: the module is now `resolveOptions`, the index lifecycle
  (`ensure`/`waitReady`), `comparePairs` and the readers; the phases and their order live in
  `index/worker.ts`, the corpus in `corpus.ts`, pairing in `matcher/compare.ts`.
- Index states, phases, the rule id and the artifact names moved to `constants.ts`; every
  number and text that decides behavior moved to `config/defaults.ts` and `report/notices.ts`.
- The rule reports `indexTimeout` next to `indexBuilding`/`indexFailed`; `meta.messages` are
  placeholders the notices render.
- `ignoreDirs` is gone: the scope is what ESLint lints, so an `ignores` block replaces it.

## [0.3.3] - 2026-11-29

### Changed

- `@md-code/utils` `^0.0.3` (the Windows `EPERM` fix in the file index), `@md-code/sections` `^0.0.4`.
## [0.3.2] - 2026-11-29

### Added

- Evidence mass: a finding carries the weight it matched on, and the report's column-merge law
  groups rows by that evidence instead of by kind name.
- Report filters and pagination; the summary and the tables stay in sync with the active filter.
- Self-import handling and the ignored-files sync of the self-catalog; a per-file cache keeps the
  catalog refresh inside its time budget.
- Index record values are stamped with the stat of the content they were computed from
  (mtime, size, hash), so a value written by an older run is re-parsed once.
- Report band: one scroll, synchronous ribbon repaint, Algorithm A grouping, generic fact ribbons
  and similarity ordering.

### Changed

- The report UI is now a section from `@md-code/sections` and its atoms are components from
  `@md-code/components`: this package keeps the data payload, the routes and the vocabulary.
- Report screens render on the design system's components; one `zIndex` contract, the CSS laws
  moved into `architecture.yaml`.
- Import specifiers no longer carry the `.js` extension.
- The README is written as a standalone npm module (`pnpm add -D`) and is tested against the
  built package.
- Performance: memoized catalog and per-file caches.

### Fixed

- Per-name hover narrowing; values whose text differs are unique (browser-verified).
- Ignored files no longer sync into the catalog; every finding gets its error/warn tier.

## [0.3.0] - 2026-11-24

### Changed

- Rebalanced the default signal weights to signature `0.2`, structure `0.3`,
  AST `0.35` and control flow `0.25` (normalised over `Σ = 1.1`).
- Replaced the per-matcher kind vocabularies, fact walks and pairing rules with a
  single `INTERCHANGEABLE_KINDS` vocabulary, one fact walk and one pairing rule.
- Unified the control-flow walk across signals.
- AST scoring now pairs nodes of the same form regardless of subtree similarity;
  `IDENTITY_FLOOR` gates cross-kind pairing only.
- Report: segments glue by visible adjacency (fold-aware); return marks attach to
  the head line only; captions no longer dump types; the legend reflects the
  signals actually used.

### Added

- `oneSidedPieces` — structural members present on only one side are reported as
  one-sided pieces instead of being dropped.
