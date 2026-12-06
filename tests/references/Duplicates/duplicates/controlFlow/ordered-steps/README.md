# controlFlow · ordered-steps

Synthetic sheet. What it proves: the `controlFlow` category compares the ORDERED
steps of a body — declaration, arithmetic, call, return — not just the bag of
constructs. Both sides walk the same steps in the same order, so the sequence
aligns one-to-one and every step is a `match`.

- `a.ts` — `applyDiscount(price, rate)`: declare, multiply, `Math.round`, return.
- `canon/b.ts` — `netTotal(amount, ratio)`: the same four steps with renamed
  locals.

The declaration KEYWORDS also agree (`const` on both), so `controlFlow.varKeyword`
is a match as well.
