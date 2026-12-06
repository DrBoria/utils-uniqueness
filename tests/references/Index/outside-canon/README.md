# outside-canon

What this sheet proves: a canon folder that is not under the lint root is its own
ESLint root.

`project/` and `shared/` are two folders with two configs. `project/a.ts`
duplicates `shared/b.ts`, and `project/eslint.config.cjs` names
`utilsFolder: ["../shared"]` — a path that leaves the lint root, so the canon
files can only come from `shared/`'s own ESLint config.

`no-ts/` is the same shape with a `shared/eslint.config.cjs` that lists no
TypeScript: the run must fail with `utilsFolder names no file ESLint would lint`
instead of reporting a clean workspace.

Each half is linted from inside its own `project/` folder (the canon path is
relative to it), so there is no `expected.json`: this sheet is driven by
`tests/output.test.ts`.
