async function probeStatus(record: TargetRecord): Promise<boolean> {
	if (!record.statusPort) return true
	try {
		const response = await fetch(`http://127.0.0.1:${record.statusPort}/status`, {
			signal: AbortSignal.timeout(STATUS_PROBE_TIMEOUT_MS),
		})
		return response.ok
	} catch {
		return false
	}
}
