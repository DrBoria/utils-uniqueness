function withConnector(json: string, connector?: string): string {
	try {
		const parsed = JSON.parse(json) as { [key: string]: unknown }
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
			return JSON.stringify({ ...parsed, connector: connector ?? null })
		}
	} catch {
		/* fall through */
	}
	return json
}
