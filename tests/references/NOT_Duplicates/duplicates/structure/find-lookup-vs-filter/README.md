# structure · find-lookup-vs-filter

Synthetic sheet on the owner's "find vs filter" false positive. What it proves: a
lookup and a filter built from the same chain (`Object.keys(...)`, one predicate,
one comparison) share most CONSTRUCTS — the same calls, the same property access,
the same operator — so `structure` and `controlFlow` stay high. What refutes the
pair is the identity of the terminal call (`find` vs `filter`, an `ast` leaf), the
declared return (`string | undefined` vs `string[]`) and the body around it (a
lookup hands the found value straight back; a filter materialises the matches and
returns them).

- `a.ts` — `findKey(record, value)`, a `find` lookup as a single expression.
- `canon/b.ts` — `filterKeys(record, value)`, a `filter` that returns the hits.

Expected: no finding.
