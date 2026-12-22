# signature · parse-vs-format

Synthetic sheet built on the owner's "inverse operations" rule. What it proves:
a `try`/`catch` guard with two returns is a coarse skeleton any parser and any
formatter share, but the INTERFACE refutes — one takes a `string` and hands back a
`Date`, the other takes a `Date` and hands back a `string`. The parameter type,
the declared return type and both returned values are mismatches, and the `ast`
leaves (a constructor against a method) differ too.

- `a.ts` — `parseDay(text: string): Date`.
- `canon/b.ts` — `formatDay(date: Date): string`.

Expected: no finding.
