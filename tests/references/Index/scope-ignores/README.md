# scope-ignores

What this sheet proves: the rule reads exactly the files ESLint lints.

The sheet holds five TypeScript files and two configs. `ignored.config.cjs`
ignores `**/dist/**` and `**/tests/**`; `open.config.cjs` does not. Passing one
or the other as the ESLint config of the same sources must change the linted set
and the messages — `src/a.ts` duplicates `canon/b.ts` either way, but nothing
under `dist/` or `tests/` may be read while they are ignored.

There is no `expected.json`: this sheet is driven by `tests/output.test.ts`, not
by the reference runner (it has no `a.ts` + `canon/b.ts` pair at the root).
