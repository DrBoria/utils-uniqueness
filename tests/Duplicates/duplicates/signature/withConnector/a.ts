function withConnector(json: string, connector?: string): string {
	try {
		const obj = JSON.parse(json) as Record<string, unknown>
		if (obj && typeof obj === "object" && !Array.isArray(obj)) {
			return JSON.stringify({ ...obj, connector: connector ?? null })
		}
	} catch {
		/* fall through */
	}
	return json
}
