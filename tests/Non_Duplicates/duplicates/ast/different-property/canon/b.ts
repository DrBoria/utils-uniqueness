export const hasModifier = (ts: any, node: any, kind: any) =>
	ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier: any) => modifier.kind === kind);
