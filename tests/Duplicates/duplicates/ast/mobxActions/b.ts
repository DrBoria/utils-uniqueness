export function searchActions(params: SearchActionParams, backendStore: BackendStore | undefined): string {
	return handleBackendAction(params, backendStore, (source, cursor, limit) => {
		const allActions = extractActions(source)
		const query = params.query.toLowerCase()
		const results = allActions.filter(
			(a) => a.key.toLowerCase().includes(query) || a.value.toLowerCase().includes(query),
		)
		const paginated = paginate(results, cursor, limit)
		return JSON.stringify({ actions: paginated, totalActions: results.length, cursor: cursor + paginated.length })
	})
}
