# ast · different-property

The owner's real case, copied byte for byte. What it proves: a single-expression
lookup (`modes.find(mode => mode.slug === slug)`) and a modifier guard
(`ts.canHaveModifiers(node) && … .some(m => m.kind === kind)`) share a coarse
skeleton — a call, a member access, a comparison — but their NAMED LEAVES differ:
the call targets, the property names and the operator chain are not the same
leaves. The `ast` category therefore refutes, and the pair is not a finding.

- `a.ts` — `isMode`, the lookup on the application side.
- `canon/b.ts` — `hasModifier`, the guard it must not be called a copy of.

Expected: no finding.
