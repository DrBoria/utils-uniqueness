export function filterActions(params: FilterActionParams, backendStore: BackendStore | undefined): string {
	return handleBackendAction(params, backendStore, (source, cursor, limit) => {
		const allActions = extractActions(source)
		const pattern = params.pattern.toLowerCase()
		const filtered = allActions.filter((a) => a.key.toLowerCase().includes(pattern))
		const paginated = paginate(filtered, cursor, limit)
		return JSON.stringify({ actions: paginated, totalActions: filtered.length, cursor: cursor + paginated.length })
	})
}
