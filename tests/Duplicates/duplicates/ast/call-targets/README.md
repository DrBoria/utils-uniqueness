# ast · call-targets

Synthetic sheet. What it proves: the `ast` category compares the NAMED LEAVES of
the body, and a call target is one of them. A renamed local does not change a
call target, so a copy that only renamed its parameters still reads as a copy.

- `a.ts` — `loadKeys(path)` → `Object.keys(require(path)).sort()`.
- `canon/b.ts` — `allFields(file)` → the same chain with a renamed parameter.

Every call target (`keys`, `require`, `sort`) and every identifier position
agrees, so the body categories all reach their ceiling.
