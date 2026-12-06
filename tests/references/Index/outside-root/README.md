# outside-root

What this sheet proves: a canon folder OUTSIDE the folder ESLint was started
from is processed, never dropped, when the config states it.

`app/` is the lint root. Its `eslint.config.cjs` names the sibling canon folder
(`utilsFolder: ["../ext/utils"]`), so `ext/utils/canon.ts` is the util the copy
in `app/a.ts` must be held against. `ext/node_modules/x.ts` and
`ext/dist/y.ts` are copies of the same util under the machine folders — they sit
under the ignores and must not be reported.

Expected: ONE `duplicate` finding, on the copy in `app/a.ts` at its declaration
line; nothing on `ext/utils/canon.ts`, nothing under `ext/node_modules` or
`ext/dist`. Driven by `tests/references.test.ts` (the run starts in `app/`).
