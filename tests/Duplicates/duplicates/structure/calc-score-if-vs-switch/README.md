# structure · calc-score-if-vs-switch

Both functions are from `duplicates.md` (the `<!-- Utils -->` block), copied byte for byte.

| sheet file | source | entity |
| --- | --- | --- |
| `a.ts` | `duplicates.md:71-85` | `calcScore` — an `if / else` chain and ternaries |
| `canon/b.ts` | `duplicates.md:88-145` | `calcScore` — `switch (true)` and temporary variables |

What the sheet proves: the same logic written two ways. `A` folds a branch into a
ternary, `B` expands it into `if / else` with an intermediate variable; only `switch` /
`if` / ternary swapped places — the calls, operators and literals are the same, the
signature is the same. This is a duplicate, and the rule must name it.

Expected: `a.ts:1:duplicate` (severity `error`), confidence **0.70** — the number the
CLI prints (two decimal places). One match — one record: `b.ts` is the reference, it is
not flagged on its own line.
