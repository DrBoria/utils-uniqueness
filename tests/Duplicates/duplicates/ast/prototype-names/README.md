# ast · prototype-names (synthetic)

Synthetic sheet. What it proves: the AST leaves of a function body may carry
names that exist on `Object.prototype` — a call `uri.toString()`, a call
`obj.valueOf()`, and local declarations `const constructor = …`,
`const hasOwnProperty = …`. The tap must count them in its null-prototype
counters, project them to stream-2 keys and hand the pair to the matcher without
throwing.

- `a.ts` — `readUri(document, obj)` with the four prototype-named leaves.
- `b.ts` — `readValue(document, obj)`, the same body with a renamed function.

Both bodies are the same function, so the rule reports one `duplicate` on the
pair's first record (`a.ts:1`) instead of failing the run.

Document line: §1.2 (the index keys are built from the parser's vocabulary —
every name counts, whatever it spells), §2.6 (stream-2 keys are read by every
product).
