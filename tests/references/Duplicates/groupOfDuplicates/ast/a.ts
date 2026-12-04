export const publishFindChange = (bridge: SearchBridge, find: string): void => {
	if (!bridge.connected) return
	const payload = { find }
	bridge.postMessage("values", payload)
	if (bridge.isRoot) bridge.commitValues(payload)
	for (const level of bridge.levels) level.applyValues(payload)
}
