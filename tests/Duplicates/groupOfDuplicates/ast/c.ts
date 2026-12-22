export const publishIncludeChange = (channel: SearchBridge, include: string): void => {
	if (!channel.connected) return
	const message = { include }
	channel.postMessage("values:include", message)
	if (channel.isRoot) channel.commitValues(message)
	for (const slot of channel.levels) slot.applyValues(message)
}
