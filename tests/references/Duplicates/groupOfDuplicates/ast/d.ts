export const publishExcludeChange = (bus: SearchBridge, exclude: string): void => {
	if (!bus.connected) return
	const body = { exclude }
	bus.postMessage("values:exclude", body)
	if (bus.isRoot) bus.commitValues(body)
	for (const entry of bus.levels) entry.applyValues(body)
}
