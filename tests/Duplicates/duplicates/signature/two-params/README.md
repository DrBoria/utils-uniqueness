# signature · two-params

Not a duplicate under the name rules (§5 «Шаг 2»): the parameters/variables are named differently.

Synthetic sheet. What it proves: two functions with the **same interface** — two
`string` parameters, a `string` return — and the same body up to local renames are
one function, so the `signature` category is what carries the verdict.

- `a.ts` — `joinPath(root, name)`, builds `` `${base}/${name}` ``.
- `canon/b.ts` — `combinePath(dir, file)`, the same body with renamed locals.

Both sides have the same parameter types, the same declared return type, the same
returned value type and the same words of a name (`path`), so the engine's score
clears the configured cut and `a.ts` is reported as `duplicate`.
