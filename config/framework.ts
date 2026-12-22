"use strict";

// packages/utils-uniqueness/config/framework.ts — the framework resolver choice (§1.6).
//
// UU does not read markup and has no framework of its own: the shared resolver
// of a single framework (react / vue / angular) exists only for CU and FA, and
// UU returns an empty list. No other product's framework-specific indexes are
// created here.

/**
 * The framework resolvers the product uses (§1.6). UU has none — it reads
 * neither JSX markup nor Vue templates; therefore an empty list.
 */
export const uuFrameworkResolvers = (): readonly Record<string, unknown>[] => [];