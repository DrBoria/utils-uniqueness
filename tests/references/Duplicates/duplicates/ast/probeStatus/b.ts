export async function checkExtensionStatus(timeoutMs = POLL_INTERVAL_MS): Promise<boolean> {
	try {
		const res = await fetch(`http://127.0.0.1:${HTTP_STATUS_PORT}/status`, {
			signal: AbortSignal.timeout(timeoutMs),
		})
		return res.ok
	} catch {
		return false
	}
}
