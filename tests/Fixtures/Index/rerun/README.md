# Index/rerun

Source: the UU sheet `Duplicates/duplicates/signature/escapeRegExp` — the two
functions `escapeRegExp` (`a.ts`, parameter `string`) and `escapeRegExp`
(`b.ts`, parameter `value`), copied byte for byte.

What this sheet proves: the sheet is linted twice in the SAME working folder on
the second pass (the runner's `rerun` hook); the second pass reports exactly the
same findings as the first — the first pass wrote the index, the second reuses
it (`CACHE_HIT`).

Document line: §1.4 step 3 (`CACHE_HIT`), §3.2 (`planNamespaceInvalidation`).

This sheet covers the `CACHE_HIT` increment only; add, edit and version-change are covered by `packages/eslint-plugin/tests/index-increment.test.ts`.
