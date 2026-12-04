export const publishReplaceChange = (ctx: SearchBridge, replace: string): void => {
	if (!ctx.connected) return
	const next = { replace }
	ctx.postMessage("values:replace", next)
	if (ctx.isRoot) ctx.commitValues(next)
	for (const row of ctx.levels) row.applyValues(next)
}
