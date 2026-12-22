# structure · if-and-loop

Synthetic sheet. What it proves: the `structure` category counts CONSTRUCTS — one
`if`, one `for-of`, one declaration, the assignments, the returns — and a body
built from the same constructs is the same shape even when every name inside it
changed.

- `a.ts` — `pickFirst(items, wanted)` with a `for-of` around an `if`.
- `canon/b.ts` — `chooseMatch(values, target)`, the same loop around the same
  branch with renamed locals.

The counts agree on both sides, so `structure` (and the two body categories that
read the same tree) carry `a.ts` past the cut; its interface is identical too.
